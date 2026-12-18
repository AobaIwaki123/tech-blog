---
title: "HCP Terraform 侵害を踏まえた State 設計のベストプラクティス：Token・設定値露出の実機検証と対策"
description: "HCP Terraform のインシデント（HCSEC-2026-64）を踏まえ、State に書かない設計（ephemeral / _wo / 外部切り出し）と保管層暗号化を実機検証ベースで整理。"
pubDate: 2026-12-18
tags: ["terraform", "gcp", "security", "iac", "sre"]
unlisted: false
draft: false
---

## はじめに

本記事は、HCP Terraform のセキュリティインシデント（HCSEC-2026-64）をきっかけに、「**HashiCorp Terraform を使い続ける前提で、State ファイル（`terraform.tfstate`）の漏洩リスクをどう設計で抑えるか**」を実機検証ベースで整理したベストプラクティス集です。

### 本記事の問いと回答

- **問い**: HCP Terraform 等を利用する中で State ファイルの漏洩を想定したとき、Token やインフラ設定値の露出リスクをどこまで State 設計で防げるのか？
- **回答**: 「State に書かない工夫（`ephemeral` / Write-Only 引数 `_wo`、`data` ソース排除、設定ファイルの外部切り出し）」と「保管層の暗号化（HCP Terraform Premium の HYOK、または自前 Backend の GCS CMEK / S3 SSE-KMS）＋鍵権限分離」を組み合わせることで、State 単体漏洩時の直接リスクは大幅に抑えられます。一方で、HCP Terraform の実行基盤そのものが侵害されるラインを超えた場合はユーザー側の State 設計だけでは防ぎ切れないため、侵害レベルに応じた割り切りと自前 Backend 移行の判断基準を持つことが重要です。詳細は各章を参照してください。

---

## 0. 用語集

| 用語 | 意味・本記事での文脈 |
| :--- | :--- |
| **Ephemeral Values (v1.10+)** | 実行時のメモリ上のみで値を扱い、`terraform.tfstate` や `tfplan` ファイルに一切書き出さない Terraform の言語機能 |
| **Write-Only Arguments (`_wo`, v1.11+)** | Provider へ値を渡した直後に破棄し、State には `null` として残す専用引数（例: `secret_data_wo`）。変更検知用の `*_wo_version` と対で使う |
| **`data` ソース** | 既存の外部リソースやシークレットを読み取るブロック。取得した値は実行一貫性のため State および Plan に平文キャッシュされる |
| **サーバーサイド暗号化（CMEK / SSE-KMS）** | GCS や S3 側で State ファイルを暗号化保存する仕組み。顧客管理の KMS 鍵（CMEK / SSE-KMS）を使い、ストレージ権限と鍵の復号権限を分離できる |
| **HYOK (Hold Your Own Key)** | HCP Terraform Premium プラン向けの機能。自社環境に配置した HCP Terraform Agent 側で自社 KMS（GCP KMS / AWS KMS / Azure Key Vault / Vault Transit）を使って State・Plan を暗号化してから HCP へアップロードする仕組み |
| **クライアントサイド暗号化** | State を Backend へ送る前に実行クライアント側で暗号化する方式。HashiCorp Terraform 本体にはなく、OpenTofu (v1.7+) が `encryption {}` ブロックとして実装している |

---

## 1. State 漏洩のリスク論点と対策マップ

### 1.1 リスク論点とパッとわかる対策一覧

| リスク論点 | State / Plan にどう漏れるか | 対策（設計ベストプラクティス） |
| :--- | :--- | :--- |
| **Token・パスワードの平文保存** | `sensitive = true` でも State には平文で残る（`random_password`, `secret_data` 等） | 1. 長命キーを廃止し **OIDC / Workload Identity** 化<br>2. **`ephemeral`** + **Write-Only (`_wo`)** を使う |
| **`data` ソースの平文コピー** | 「コード直書きを避けて Secret Manager を `data` ソースで読む」と State・Plan に平文コピーされる | `data` ソースでシークレットを引かない。**`ephemeral`** または **実行時フェッチ（ポインタ渡し）** に切り替える |
| **L7 設定・IP 制限の露出** | VM 起動スクリプト（`metadata_startup_script` / `user_data`）に直書きした Nginx 設定等が State に残る | 設定本文を **GCS `source` 引数** や **コンテナイメージ** へ外出しし、State には参照先ポインタだけ残す |
| **過去 State 履歴の残留** | `_wo` や外出しへ移行しても `.backup` や Backend の過去バージョンに旧値が残る | 移行後に **対象 Token をローテーション** し、不要な過去 State 履歴を整理する |
| **保管層（ストレージ）の露出** | Backend の誤公開や読み取り権限漏洩で State 全体が読まれる | **保管層の暗号化（HCP Terraform Premium の HYOK、または自前 Backend の GCS CMEK / S3 SSE-KMS）** を有効化し、鍵管理・復号権限を分離する |

### 1.2 実務で気づいた優先順位の逆転：「Write より Read がやばい」

一般的な権限設計では「データを壊せる Write が危険で、Read は比較的安全」と考えられがちですが、State や Token の漏洩対応を実務ベースで棚卸しすると、この優先度は逆転します。

- **Write 権限の実態**: 本番 DB の重要マスタ等への書き込み権限はもともと厳格に管理されていることが多く、State や設定周りで漏れやすい Write 権限は Slack Webhook やスプレッドシートへの書き込み、通知系などに偏りがちです。これらは悪用されても「情報を荒らす愉快犯レベル」に留まりやすく、異常もすぐ気づけて復旧も比較的容易です。
- **Read 権限の深刻さ**: 一方で、社内情報・顧客データ・ソースコード・内部設定は「重要度の高低に関わらず一律で外部へ漏洩してはならない」性質を持ちます。Read は静かに抜かれて検知が遅れやすく、IP 制限すら突破され得る前提に立つと、**Read 権限を持つ Token は例外なく一律で最優先対応（State 非永続化・ローテーション・短命化）が必要** になります。

---

## 2. Token 漏洩対策の実機検証（`_wo` / `ephemeral` / `data` ソース）

State の見え方（コードの差分と `terraform.tfstate` の差分）を確認するだけであれば、クラウド環境へ課金する必要はありません。本検証では、ローカルに軽量な Python モックサーバー（GCP Secret Manager v1 API 互換）を立て、本物の Terraform `v1.17.3` と `hashicorp/google v6.50.0` を使って実測しました。

### 2.1 Terraform コードの差分（NG パターン vs OK パターン）

#### NG パターン（従来の書き方：`sensitive` でも State に平文が残る）

```hcl
# 1. 通常の random_password -> result が State に平文保存される
resource "random_password" "legacy_token" {
  length  = 24
  special = false
}

# 2. 外部ファイルを data ソースで読む -> State と tfplan の両方に平文キャッシュされる
data "local_file" "legacy_external_token" {
  filename = "${path.module}/dummy_external_token.txt"
}

# 3. 通常引数 secret_data -> sensitive マークは付くが State には平文で残る
resource "google_secret_manager_secret_version" "legacy" {
  secret      = google_secret_manager_secret.legacy.id
  secret_data = random_password.legacy_token.result
}
```

#### OK パターン（Terraform v1.11+：`ephemeral` + `_wo` で State に書かない）

```hcl
# 1. ephemeral リソース -> 実行中メモリ上のみに存在し State / Plan に一切書かれない
ephemeral "random_password" "ephemeral_token" {
  length  = 24
  special = false
}

# 2. Write-Only 引数 (secret_data_wo + secret_data_wo_version) -> State 上は null
resource "google_secret_manager_secret_version" "secure" {
  secret                 = google_secret_manager_secret.secure.id
  secret_data_wo         = ephemeral.random_password.ephemeral_token.result
  secret_data_wo_version = 1
}
```

### 2.2 実機での `terraform.tfstate` 出力差分

上記を `terraform plan -out=tfplan && terraform apply tfplan` で実行し、生成された `terraform.tfstate` を `jq` で抜き出した実測結果です。

```json
{
  "legacy_random_password": "fNjKA5NKwGZ9aAxc4dE2BZZ3",
  "legacy_data_source_content": "DUMMY_EXTERNAL_READ_TOKEN_EXAMPLE_ONLY_9999\n",
  "legacy_sm_secret_data": {
    "secret_data": "fNjKA5NKwGZ9aAxc4dE2BZZ3",
    "sensitive_attributes": [
      [
        {
          "type": "get_attr",
          "value": "secret_data"
        }
      ]
    ]
  },
  "secure_sm_secret_data_wo": {
    "secret_data": null,
    "secret_data_wo": null,
    "secret_data_wo_version": 1
  },
  "ephemeral_resources_in_state": []
}
```

また、`terraform show -json tfplan` を確認したところ、`data.local_file.legacy_external_token` の平文は `tfplan` の `prior_state` 側にも残っている一方、`secret_data_wo` は `tfplan` でも `null` でした。

なお、`secret_data` のような `sensitive` 属性は、普段の `terraform plan` / `apply` の画面出力や CI ログ上では `(sensitive value)` と伏せ字でマスクされます。そのため日常運用では安全に錯覚しやすいのですが、State ファイル自体が漏洩したり `terraform state pull` で JSON を直接開かれたりすると平文がそのまま露出します。`secret_data_wo` を使えば、その裏側の JSON からも平文を完全に消せます。

### 2.3 `data` ソースでシークレットを引いてしまう問題の解決策

外部の Secret Manager 等から `data` ソースで値を引くと State と `tfplan` に平文がキャッシュされますが、用途に応じて次の 2 パターンで解決できます。

1. **アプリやコンテナ（Cloud Run / GKE / VM 等）で使う値 → ポインタ渡し（実行時フェッチ）**:
   - Terraform 側で値を読まず、Secret Manager のシークレット名（ポインタ）だけを渡して実行時に直接フェッチさせます（例: Cloud Run の `value_source.secret_key_ref`）。State にはシークレット名しか残りません。
2. **Terraform 実行中（Provider 認証や `*_wo` 引数）に値が必要 → `ephemeral` リソースへ置換**:
   - GCP（`ephemeral "google_secret_manager_secret_version"`）や AWS（`ephemeral "aws_secretsmanager_secret_version"`）など、Provider が対応している場合は `data` の代わりに `ephemeral` ブロックを使うことで State に一切残さず読み出せます。

### 2.4 `_wo` 運用で押さえるべき 2 つの注意点

1. **ローテーション時は `*_wo_version` のインクリメントが必須**: State に値が残らないため、シークレットの値だけ変えても Terraform は差分を検知できません。更新時は必ず `secret_data_wo_version` を上げます。
2. **未対応リソースは「実行時フェッチ」へ逃がす**: すべての Provider / リソースが `_wo` に対応しているわけではありません。未対応リソースでは Terraform に値自体を通さず、シークレット名（ポインタ）だけを渡してアプリ起動時に Secret Manager から直接取得させます。

---

## 3. L7 設定値・IP 制限の露出対策

Token だけでなく、Nginx の IP 制限やリバースプロキシ設定のような L7 設定も、`metadata_startup_script` や `user_data` に直書きすると State に全文が残ります。GCP 実機環境および Vertex AI を用いたブラインド監査で別途検証した要点は次の通りです。

- **NG（インライン記述）**: `metadata_startup_script` に Nginx 設定を直書きすると、元の HCL を見ない完全ブラックボックス条件でも State 単体から IP 制限のバイパス条件まで特定される。
- **OK（外部ファイル化・ポインタ化）**: Nginx 設定を Git 管理下のローカルファイルに切り出し、`google_storage_bucket_object` の `content` ではなく **`source` 引数** で GCS へ配置（またはコンテナイメージへ焼き込み）すると、State には参照先パスと MD5 ハッシュだけが残り、本文は `null` になる。
- **IaC の責務分離としても合理的**: 手動配置に落とすのはアンチパターンだが、Git 管理下のアーティファクトとして分離すれば「設定変更で VM が再作成されない」運用メリットと「State からの設定分離」を両立できる。

---

## 4. HCP Terraform の侵害レベル別整理と暗号化の選び方

### 4.1 HCP Terraform を便利に使い続けたい前提での境界線

「HCP Terraform の運用利便性は維持しつつ、どこまでをユーザー側の設計で守れるか」を侵害度合い別に整理すると、以下の 3 段階になります。

| 侵害レベル | 想定される影響範囲 | ユーザー側の対策と限界 |
| :--- | :--- | :--- |
| **Level 1: State 単体のみ漏洩** | State ファイルの読み取り（Read）のみ | **本記事の対策が最も効く領域**。`_wo` / `ephemeral`、`data` ソース排除、L7 設定の `source` 外出し、Read 系 Token 排除で直接被害をほぼゼロに近づけられる |
| **Level 2: Workspace 変数・VCS トークンまで漏洩** | State ＋ クラウド認証変数 / Git 連携トークン | 長命キーを廃止して **短命 OIDC** にする。Terraform 実行用 SA からデータプレーンの Read 権限を分離する |
| **Level 3: 実行ランナー・プラットフォーム権限の完全侵害** | 任意の `apply` 実行・権限昇格・全データ取得 | **一定のラインを超えるとユーザー側の State 設計だけでは防御不能**。このリスクを許容できない重要環境は、HCP Terraform から離れて **自前 CI ランナー＋自前 Backend（GCS / S3）** へ移行する以外に根本解がない |

### 4.2 保管層の暗号化：構成別の仕組みと現実解

社内インフラでは、公式サポートや互換性・ガバナンスの安心感から HashiCorp Terraform を使い続けるケースが大半です。その前提で保管層を守る選択肢を整理すると、以下の 3 パターンになります。

| 構成 | 暗号化の仕組み | ユーザー側でコントロールできること・前提 |
| :--- | :--- | :--- |
| **HCP Terraform 継続（Free / Standard / Plus）** | HCP Terraform 側が保管時にサーバーサイド自動暗号化（鍵も HashiCorp 管理） | 保管時暗号化は自動だが、鍵の無効化や復号ログの監視はユーザー側ではできない |
| **HCP Terraform 継続（Premium: HYOK）** | 自社プライベート環境に配置した **HCP Terraform Agent 側で、自社クラウドの KMS 鍵（GCP KMS / AWS KMS 等）を使って暗号化してからアップロードする（Agent サイド暗号化）** | 平文の State・Plan や鍵が HCP サーバー側へ渡らず、緊急時に自社 KMS 側で鍵を無効化・監査できる（※Premium プランおよび Self-hosted Agent の運用が必須） |
| **自前 Backend（GCS / S3）** | GCS の **CMEK** や S3 の **SSE-KMS** による自社ストレージ側のサーバーサイド暗号化 | ストレージ読み取り権限と KMS 復号権限を自社 IAM で分離でき、かつ HCP Terraform の侵害リスク（Level 3）自体から切り離せる |

- **限界**: 自前 Backend のサーバーサイド暗号化ではストレージ権限と KMS 復号権限の両方を持つ実行ランナーが侵害された場合に透過的に復号されます。また HYOK でも自社側の Agent 自体が侵害されれば同様です。そのため、2章・3章の「そもそも State に書かない」対策と組み合わせることが前提になります。

### 4.3 コラム：なぜ HashiCorp Terraform にはネイティブなクライアントサイド暗号化がないのか

技術的に実装できないわけではなく、実際にフォーク元の OpenTofu（v1.7+）は HCL の `encryption {}` ブロックによるネイティブなクライアントサイド暗号化を提供しています。HashiCorp Terraform がこれを見送り、`ephemeral` / `_wo` へ舵を切った主な理由は次の 3 点です。

1. **設計思想（「暗号化して隠す」より「そもそも書かない」）**: 暗号化しても実行時展開や下流の output・ログへシークレットが拡散する根本原因は解消しないため。
2. **HCP Terraform の機能とのトレードオフ**: クライアント側だけで完全に暗号化すると、HCP Terraform の強みである UI 閲覧・Drift Detection・Policy Check・コスト見積もりが機能しなくなるため。
3. **鍵管理ミスによる永久復号不能リスク**: 暗号化と鍵管理の責務をストレージ Backend 側へ委任する設計を選んだため。

ツール乗り換えコストを許容でき、自前 Backend で個別対策の抜け漏れを構造的にゼロにしたい場合は OpenTofu のクライアントサイド暗号化も有力な選択肢になります。一方、HashiCorp Terraform を使い続ける場合は「**State に書かない（`_wo` / `ephemeral` / `source` 外出し）**」と「**保管層の暗号化（HCP Premium の HYOK、または自前 Backend の CMEK / SSE-KMS）**」の 2 本柱が現実的なベストプラクティスになります。

---

## 5. まとめ（実務チェックリスト）

HCP Terraform を含む Terraform 運用で、State 漏洩リスクを抑えるための優先チェックリストです。

1. **Read 権限の棚卸しを最優先で行う**: State や Workspace 変数に社内情報・DB・ソースコードの Read 権限を持つ長命 Token が残っていないか確認し、OIDC 化またはローテーションする。
2. **`data` ソースでシークレットを引かない**: `ephemeral` リソース、またはアプリ起動時の実行時フェッチ（ポインタ渡し）へ置き換える。
3. **Terraform v1.11+ の Write-Only (`_wo`) を活用する**: どうしても Terraform から渡すシークレットは `*_wo` + `*_wo_version` を使い、移行後に旧 Token をローテーションする。
4. **L7 設定は State から切り出す**: `metadata_startup_script` / `user_data` への直書きをやめ、Git 管理下の外部ファイル（GCS `source` 引数）やコンテナイメージへ分離する。
5. **保管層の暗号化＋侵害ラインの割り切りを行う**: HCP Premium の HYOK や自前 Backend の CMEK / SSE-KMS で鍵管理を分離しつつ、Level 3（外部実行基盤の完全侵害）を許容できない重要環境だけは自前 Backend への分離を検討する。

---

## 参考資料・一次情報リンク

- [HashiCorp Security Advisory HCSEC-2026-64 (HashiCorp Discuss)](https://discuss.hashicorp.com/t/hcsec-2026-64-security-update-regarding-hashicorp-ci-systems/78844)
- [Terraform Documentation: Sensitive Data in State](https://developer.hashicorp.com/terraform/language/state/sensitive-data)
- [Terraform Documentation: Ephemeral Values](https://developer.hashicorp.com/terraform/language/expressions/ephemeral)
- [Terraform Documentation: Write-Only Arguments](https://developer.hashicorp.com/terraform/language/resources/write-only-arguments)
- [Terraform Registry: `google_secret_manager_secret_version` (`secret_data_wo`)](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/secret_manager_secret_version)
- [HCP Terraform Documentation: Hold Your Own Key (HYOK)](https://developer.hashicorp.com/terraform/cloud-docs/workspaces/settings/hyok)
- [OpenTofu Documentation: State and Plan Encryption](https://opentofu.org/docs/language/state/encryption/)
