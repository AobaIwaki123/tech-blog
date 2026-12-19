---
title: "taite-board 開発記（構成編）: システム全体構成とデータ経路の可視化"
description: "taite-board のシステム全体構成（L1-L5）、Kubernetes Pod・バッチ配置、GCS 中心のデータ読み書きと排他制御、収集パイプラインを図と表で可視化する構成リファレンス。"
pubDate: 2026-12-19
tags: ["taite-board", "architecture", "kubernetes", "gcs"]
unlisted: false
draft: false
---

`taite-board` の連載を読むうえでの地図として、現在のシステム全体構成、プロセス配置、データ読み書き経路、収集パイプラインを1ページにまとめて可視化する。各構成図はリポジトリ内の定義ファイル（`system-graph.yaml` / `architecture.manifest.json`）から D2 で自動生成している（画像クリックで原寸表示）。

## 1. システム全体構成（L1 - L5）

[![taite-board System Overview](/images/taite-board/graph-overview.svg)](/images/taite-board/graph-overview.svg)

システム全体は大きく5つのレイヤーに分かれている。

| レイヤー | 主なコンポーネント | 役割 |
|---|---|---|
| Edge / Client | Web SPA（Preact + TypeScript）、Service Worker、Nginx Reverse Proxy | モバイル向けスケジュール表示、オフラインキャッシュ、静的配信と API プロキシ |
| Application / API Pod | Sync & RBAC API（`:8083`）、Monitor / Admin API、Access Log Tailer、Prometheus Metrics（`:9090`） | 認証・ユーザー同期、管理系インテーク、匿名アクセスログ集計 |
| Ingestion / Batch | TimeTree Sync、TicketDive Sync、Playwright Crawler、AI Timetable Parser、Reconcile Batch | 外部ソースからの定期同期、告知解析、GCS 正本への統合 |
| Browser Extension | Chrome 拡張機能（Manifest V3 / Vanilla JS） | X プロフィール閲覧時の新着告知 URL パッシブ収集とインテーク送信 |
| State / Storage | Google Cloud Storage（GCS）、Browser `localStorage`、Local PVC | スケジュール JSON 正本、認証・同期状態、監視状態、クライアントキャッシュ |

## 2. 実行環境と同居境界（Pod / プロセス構成）

自宅 Kubernetes クラスタ（ArgoCD GitOps）と Google Cloud（GCS / Cloud Run Job / Identity Platform）を組み合わせて運用している。常駐ワークロードはメモリフットプリントを抑えるため、Web と監視・管理 API を同一 Pod に同居させている。

| 実行単位 | 構成・リソース上限 | 同居・担当する処理 |
|---|---|---|
| K8s Rollout Pod | `web`（Nginx）+ `monitor`（Go バイナリ、64Mi 上限） | Nginx が静的配信とアクセスログ出力を担い、同一 Pod 内の単一 Go プロセスが `:8083`（Sync/RBAC API）、`:9090`（Prometheus Metrics）、内部 Admin API、ログ Tailer を共有 |
| K8s CronJob | `timetree-sync` / `ticketdive-sync`（各 128Mi） | 外部カレンダー・チケットサイトからの定期取得と GCS 正本の更新 |
| Cloud Run Job | `reconcile` バッチ | 収集・解析済みデータの突合とスケジュール正本の再整合 |
| Chrome 拡張（MV3） | `content.js` + `background.js`（Service Worker） | `x.com` の DOM から告知 URL を抽出し、バックエンドのインテーク API へ送信 |

## 3. データ読み書き経路と排他制御

[![taite-board Data Concurrency Flow](/images/taite-board/graph-dataflow.svg)](/images/taite-board/graph-dataflow.svg)

複数のバッチ・管理 API・CLI が同時にスケジュール JSON を更新し得るため、GCS の `schedule.json` への書き込みには原則として世代番号ベースの楽観ロック（`generation_lock`）を適用している。

| ストア | アクタ（書き込み元） | 操作 | 排他制御 | 主な対象パス |
|---|---|---|---|---|
| Browser `localStorage` | Web SPA（Preact） | `rw` | `client_local` | `<group>_schedule_cache`, `<group>_attendance_records` |
| Local PVC | Nginx Reverse Proxy | `write` | `shared_pvc_single` | `/var/log/ribonclock/access.log` |
| GCS（Group Schedules） | Monitor / Admin API | `write` | `generation_lock` | `data/groups/<group>/schedule.json` |
| GCS（Group Schedules） | TimeTree Sync（CronJob） | `rw` | `generation_lock` | `data/groups/<group>/schedule.json` |
| GCS（Group Schedules） | TicketDive Sync（CronJob） | `rw` | `generation_lock` | `data/groups/<group>/schedule.json` |
| GCS（Group Schedules） | Reconcile Batch（Cloud Run Job） | `rw` | `generation_lock` | `data/groups/<group>/schedule.json` |
| GCS（Group Schedules） | `taite` CLI（手動 resync / push） | `rw` | `generation_lock` / `none_put` | `data/groups/<group>/schedule.json`, `data/groups.json` |
| GCS（Monitor & Scrape） | Access Log Tailer / Monitor API | `rw` | `none_put` / `generation_lock` | `intakes.json`, `pipeline_state.json`, `scrape/state.json` |
| GCS（Auth & User Sync） | Sync & RBAC API（`:8083`） | `rw` | `none_put` | `auth/roles.json`, `users/<sha256(uid)>/sync.json` |

## 4. 収集・取り込みパイプライン

[![taite-board Ingestion Pipelines](/images/taite-board/pipelines.svg)](/images/taite-board/pipelines.svg)

外部ソースごとに取得の性質が異なるため、単一のクローラーにまとめず経路を分離している。

- **構造化ソース（TimeTree / TicketDive）**: Kubernetes 上の CronJob が定期的に取得し、そのまま GCS のグループ別スケジュール JSON へ反映する。
- **非構造化ソース（X の告知ポスト・フライヤー画像）**: ブラウザ拡張（MV3）やスクレイプ基盤経由でインテークへ流し、AI Timetable Parser による抽出と Reconcile バッチでの突合を経て確定データへ統合する。

各コンポーネントやデータ経路を選んだ背景・運用上の転換点については、連載の各回でテーマを絞って掘り下げていく。
