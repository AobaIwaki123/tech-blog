---
title: "プロンプトからハーネスへ — Anthropic のエージェント運用とスケーリングから考える開発者の役割"
description: "Anthropic の「Rethinking Claude Code best practices」と「Evidence from scaling agents at Anthropic」を踏まえ、プロンプト制御からハーネス設計・自動検証・並列運用へ移る開発者の役割を整理する。"
pubDate: 2026-12-19
tags: ["ai-agents", "claude-code", "harness", "engineering"]
unlisted: false
draft: false
---

AI コーディングエージェントの能力が上がるにつれ、人間の開発スタイルも「1ステップごとにプロンプトで細かく指示し、コマンド承認を押し続ける運用」から、「実行環境と検証の仕組みを設計して任せる運用」へと変わりつつある。

Anthropic が公開した2つの記事――個人開発の運用見直しを扱った [Rethinking Claude Code best practices](https://claude.dev/blog/rethinking-claude-code-best-practices/) と、社内での大規模並列稼働を実測した [Evidence from scaling agents at Anthropic](https://www.anthropic.com/institute/scaling-agents) ――を並べて読むと、個人と組織のスケールを超えて同じ構造が見えてくる。

## 1. 個人レベルの変化：プロンプトからセットアップ（ハーネス）へ

[Rethinking Claude Code best practices](https://claude.dev/blog/rethinking-claude-code-best-practices/) では、開発者の役割が「Inline Operator（常時張り付きで操作する人）」から「Manager（自律稼働する仕組みを設計する人）」へ移ったことが示されている。具体的な見直しは次の3点に集約される。

### 指示ファイル（`CLAUDE.md`）を削る

以前のモデルでは、失敗を防ぐために `CLAUDE.md` へ大量のルールや `IMPORTANT:` のような強い警告を追記する運用が一般的だった。しかし現行モデルでは、コードベースから推測できる冗長な指示や過剰な警告がノイズになり、かえって過剰補正を起こしやすい。コードから読み取れない固有の前提だけを残し、指示ファイルを薄く保つ方が安定する。

### 手動承認からハーネス制御へ

コマンドごとに人間が手動承認するか、あるいは逆に安全装置をすべて外すかという二択ではなく、実行環境（ハーネス）側で安全境界を設計する。

- **Auto Mode**: 通常の安全なコマンドは自律実行に任せる
- **Deny Rules**: 取り返しのつかない操作（特定ファイルの変更や本番破壊操作など）を明示的にブロックする
- **Sandboxing**: OS レベルのサンドボックスやコンテナで副作用の範囲を物理的に閉じる

### 検証をテスト・Hooks・CI へ委譲する

人間が差分を1行ずつ見張り続けるのではなく、エージェント自身が完了を証明できる検証レイヤー（ビルド・単体テスト・E2E・Hooks・CI）を事前に用意する。開発者の仕事は「完了の定義」を機械検証可能な形で渡すことへ移っていく。

## 2. 組織・並列レベルの実測：43,000体稼働と「官僚化の罠」

個人単位のベストプラクティスを極限までスケールさせた実例が、2026年12月に公開された [Evidence from scaling agents at Anthropic](https://www.anthropic.com/institute/scaling-agents) である。

| 指標・項目 | レポートで示された実測値・傾向 |
|---|---|
| 常時並列稼働数（2026年10月時点） | 社員約 5,300 人に対し、社内プラットフォーム上で約 **43,000 体** のエージェントが並列稼働 |
| チーム協働の比率 | 約 **72%** が 10 体以上のチームでタスクを分割・連携 |
| 長期タスクの比率 | 人間換算で1週間以上かかるタスクの割合が、2026年3月の **4%** から10月には約 **70%** へ拡大 |
| Team Scaling Factor | 100体チームは10体チーム比で約 **10倍速く** 95% スコアへ到達（出力トークン増は約 **14%**） |

注目すべき点は2つある。

1. **並列化が買うのは主に「スピード」**: 100体チームは到達時間を大きく圧縮するが、小規模チームでも時間をかければ近い到達点には達する。エージェント数の増加は「不可能なことを可能にする魔法」というより、時間圧縮のレバーとして機能している。
2. **大規模化に伴う「官僚化の罠（bureaucracy traps）」**: エージェントのチームが大きくなるほど、人間の仕事は実装から「厳密な仕様記述」「権限管理」「引き継ぎの追跡」「エージェント間の調整」へと移り、運用・統制そのもののコストが新しいボトルネックになる。

## 3. 2本を重ねて見える構造：人間の仕事はどこへ移るのか

個人の `CLAUDE.md` 運用と、43,000体規模の並列運用を重ねると、人間の役割の変化は一貫している。

- **機械的に検証できる領域（実装・ビルド・E2E・CI）** は、ハーネスと自動チェックを整備してエージェントへ委譲するほど速く安定して回る。
- **一方で、何を「完了」とみなすか、どの制約を守るか、どの仕様を削るかという設計・判断の領域** は、エージェントが増えるほどむしろ重くなる。

指示を細かく書き足してエージェントを縛るのではなく、「どこまでをハーネスと自動テストに任せ、どこに人間の判断を残すか」という境界設計そのものが、AI 時代の開発プロセスにおける中心課題になっている。

## 参考リンク

- [Rethinking Claude Code best practices - claude.dev](https://claude.dev/blog/rethinking-claude-code-best-practices/)
- [Evidence from scaling agents at Anthropic - The Anthropic Institute](https://www.anthropic.com/institute/scaling-agents)
