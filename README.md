# Tech Blog

Astro 製の個人テックブログ（静的サイト + nginx コンテナ + Kubernetes）。

## ローカル開発

```bash
npm install
npm run dev
```

## 記事の作成

```bash
# 公開記事
npm run new-post -- "記事タイトル"

# 限定共有記事（24桁ランダムスラッグ + unlisted: true + noindex）
npm run new-post -- --unlisted "限定共有メモ"
```

## ビルド

```bash
npm run build
```
