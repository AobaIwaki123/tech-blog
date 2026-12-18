---
title: "自分専用のテックブログを立ち上げた"
description: "AIと壁打ちして整理した技術メモを気兼ねなく蓄積するための個人ブログ環境。"
pubDate: 2026-12-18
tags: ["astro", "kubernetes", "blog"]
unlisted: false
draft: false
---

AIと壁打ちして整理した技術メモや調査ログを、共有プラットフォームへの気兼ねなく、かつGitHubの生Markdownより快適に読み返せるようにするため、自分専用のテックブログを立ち上げた。

## 構成

- **フレームワーク**: Astro（静的出力、外部CSSフレームワークなしの素のCSS）
- **ホスティング**: 自宅 Kubernetes + Cloudflare Tunnel Ingress
- **限定共有**: Frontmatter の `unlisted: true` と桁数多めのスラッグ URL により、記事一覧と検索エンジン（`noindex`）から除外

## 記事の作成

```bash
# 通常の公開記事
npm run new-post -- "記事タイトル"

# 限定共有記事（24文字のランダムスラッグを自動生成）
npm run new-post -- --unlisted "限定共有メモ"
```
