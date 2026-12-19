---
title: "LLM Wiki・Agent Memory・OKF — エージェントの知識とコンテキスト設計の現在地"
description: "Karpathy 氏の LLM Wiki、Anthropic の Agent Memory (Dreaming)、Google Cloud の OKF v0.3、Thoughtworks の Context Development Lifecycle の一次情報を横断し、エージェント時代の知識基盤の設計論点を整理する。"
pubDate: 2026-12-19
tags: ["llm-wiki", "agent-memory", "context-engineering", "ai-agents"]
unlisted: false
draft: false
---

AI エージェントを継続的に使い込むほど、「毎回ゼロから検索して答えを組み立てる RAG」だけでは知識が積み上がっていかない壁にぶつかる。2026年に入り、個人の知識管理からエンタープライズ向けのフォーマット・運用ライフサイクルまで、エージェントが読む・育てる知識基盤の設計論が各所から出揃ってきた。

ここでは5つの一次情報を横断しながら、LLM Wiki・Agent Memory・OKF・Context Development Lifecycle がそれぞれどのレイヤーの課題を解こうとしているのかを整理する。

## 1. 原点としての LLM Wiki：知識コンパイラと「繋げる力」

2026年4月に Andrej Karpathy 氏が公開した [LLM Wiki (Gist)](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) は、LLM を単発の質問応答器ではなく「知識をコンパイルし続ける共同編集者」として使う設計パターンを示した。

- **3層構造**: 生の元資料を置く `raw/`、LLM が構造化・相互リンクして育てる `wiki/`、運用ルールを定義する指示ファイル（Schema）
- **3つの操作サイクル**: 新資料を既存 Wiki へ統合する **Ingest**、整理済み Wiki から出典付きで引く **Query**、矛盾・陳腐化・孤立ページを点検する **Lint**

このパターンを1ヶ月間実運用した記録である tsurubee 氏の記事（[Andrej Karpathy氏のLLM Wikiを1ヶ月運用してわかった、LLMの知識を『繋げる力』](https://zenn.dev/tsurubee/articles/llm-wiki-connecting-knowledge)）では、LLM の真価は単なる要約ではなく複数の資料や概念を横断して結びつける「**繋げる力**」にあることが示されている。同時に、知識が育つほど「人間が読んで理解すること自体がボトルネックになる」という実運用上の限界も挙げられている。

## 2. エージェント記憶の階層と Dreaming

個人向け Markdown Wiki の発想を、エージェント基盤のメモリ設計として体系化したのが Anthropic Research の [The components of agent memory](https://www.anthropic.com/research/components-of-agent-memory)（2026年11月）である。

ここでは、エージェントの記憶を「モデルの重み更新」や「単一セッション内の履歴圧縮」とは明確に区別し、セッションをまたいで参照可能な4層構造として整理している。

| 層 | 役割 |
|---|---|
| Transcripts（イベントログ） | エージェントの行動をそのまま残す検索可能な生ログ |
| Memory Notes | セッション中に抽出された重要な観察メモ |
| Memory Representations | メモから構築された Wiki や知識グラフなどの構造化表現 |
| Injected Context | セッション開始時にプロンプトへ自動注入される軽量な中核コンテキスト |

この論文が指摘する最大のジレンマは、「**実行中のエージェントは、将来のセッションで本当に何が必要になるかをその場では判断できない**」という点である。その解決策として提示されているのが、アイドル時間にログを振り返り、誤りの修正・Wiki への再構造化・中核コンテキストへの昇格・肥大化の圧縮を行うオフライン処理 **Dreaming** である。

## 3. 相互運用とライフサイクル：OKF v0.3 と Context Development Lifecycle

知識を Markdown で蓄積できるようになると、次に「特定ツールに閉じ込めずどう流通させるか」「どう劣化を防ぎ続けるか」が課題になる。

- **Google Cloud — [Introducing OKF v0.3](https://cloud.google.com/blog/products/data-analytics/introducing-okf-v0-3)**:
  YAML 1.2 + CommonMark（Markdown）+ RFC 3339 という標準ファイル形式をベースにしたオープン知識フォーマット（Open Knowledge Format）。v0.3 ではツール間の解釈ブレを防ぐ厳密な適合性ルールに加え、エージェントによる編集・更新に連動して来歴と信頼度を管理する **Trust Tiers** や、ライセンスを内包する自己記述型バンドルが整備された。
- **Thoughtworks — [Understanding the context development lifecycle](https://www.thoughtworks.com/insights/blog/generative-ai/understanding-context-development-lifecycle)**:
  コンテキストを一度きりのプロンプトではなく継続運用する資産とみなし、**Design & Create → Discover & Retrieve → Manage at Runtime → Evaluate & Improve** の4段階ライフサイクルとして整理している。すべてを最初から詰め込むとコンテキスト劣化（Context Rot）を起こすため、`AGENTS.md` などは薄く保ち、詳細ドキュメントへ段階的に辿らせる **Progressive Disclosure** が重要とされる。

## 4. 5本を並べて見えてくる共通の論点

5つの一次情報を並べてみると、扱っているレイヤーは異なっても、突き当たっている課題は共通している。

1. **「全部入れる」からの脱却**: 生ログ（`raw/`・`Transcripts`）、構造化知識（`wiki/`・`Memory Representations`）、常時注入する最小コンテキスト（`Injected Context`・薄い `AGENTS.md`）を分離し、必要なときだけ辿る設計へ収束している。
2. **書きっぱなしでは劣化する**: Karpathy の `Lint`、Anthropic の `Dreaming`、Google Cloud の `Trust Tiers`、Thoughtworks の `Evaluate & Improve` は、いずれも「蓄積した知識を事後的に点検・昇格・廃棄する仕組み」が不可欠であることを示している。
3. **人間側の読解・検証コスト**: エージェントが高速に知識を繋いで構造化できるようになるほど、最終的にそれを人間がどう読み、どこまで信頼するかが新しいボトルネックとして浮上する。

## 参考リンク

- [LLM Wiki - Andrej Karpathy (GitHub Gist)](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)
- [Andrej Karpathy氏のLLM Wikiを1ヶ月運用してわかった、LLMの知識を『繋げる力』 - Zenn (tsurubee)](https://zenn.dev/tsurubee/articles/llm-wiki-connecting-knowledge)
- [The components of agent memory - Anthropic Research](https://www.anthropic.com/research/components-of-agent-memory)
- [Introducing OKF v0.3 - Google Cloud Blog](https://cloud.google.com/blog/products/data-analytics/introducing-okf-v0-3)
- [Understanding the context development lifecycle - Thoughtworks](https://www.thoughtworks.com/insights/blog/generative-ai/understanding-context-development-lifecycle)
