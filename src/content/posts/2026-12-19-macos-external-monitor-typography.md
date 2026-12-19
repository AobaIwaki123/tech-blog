---
title: "macOS + 外部モニターで文字がガビガビに見える理由と Web タイポグラフィの整理"
description: "macOS と非Retina 外部モニターの組み合わせで文字の輪郭が荒く見える原因を、OS・ブラウザ・視覚研究の「事実」と、Web 設計における「判断（トレードオフ）」に明確に分けて整理する。"
pubDate: 2026-12-19
tags: ["ui-ux", "typography", "macos", "css"]
unlisted: false
draft: false
---

macOS に外部モニター（非Retina / 低DPI）を接続して Web ページを開いたとき、内蔵の Retina ディスプレイではきれいに見えていた文字が急にガビガビ・かすれたように見えることがある。自分のブログでも同じ現象が気になったため、過去から現在までの一次情報をたどりながら原因と対策を整理した。

タイポグラフィや UI 設計の話は、OS や仕様で決まっている「事実」と、人間の視覚特性やプロダクト方針に依存する「判断」が混ざりやすい。本記事では両者を明確に分けて整理する。

---

## 1. 事実として押さえる技術仕様と歴史的変遷

まずは、Web 側の工夫では変えられない OS・ディスプレイ・ブラウザ・視覚研究の事実を確認する。

### macOS のフォントレンダリング変遷（2018年〜現在）

| 時期・バージョン | 変更内容（事実） |
|---|---|
| macOS High Sierra（10.13）以前 | 液晶の RGB サブピクセル配列を利用した **サブピクセルアンチエイリアス（LCD Font Smoothing）** により、非Retina 画面でも横方向の解像度を補って文字を描画していた。 |
| macOS Mojave（10.14 / 2018年） | ハードウェアの Retina 移行に伴い、サブピクセルアンチエイリアスが廃止され、グレースケールアンチエイリアス前提の描画へ切り替わった。 |
| macOS Big Sur（11.0 / 2020年）以降 | システム環境設定からフォントスムージングのオン／オフを切り替える UI 自体が削除された。 |

サブピクセル描画の仕組み自体が OS から外れているため、現在の macOS に 1x 密度の外部モニター（24インチ FHD や 27インチ WQHD 等）を繋ぐと、グレースケールのみで細線を描画することになり、Retina 画面に比べて輪郭の荒さや細さが目立ちやすくなる。

### macOS のピクセル密度設計（110 PPI / 220 PPI）とスケーリング

Bjango の [Mac external displays for designers and developers](https://bjango.com/articles/macexternaldisplays/) で詳しく整理されている通り、macOS の UI は歴史的に次の2つの基準密度を前提に設計されている。

- **非Retina 基準（1x）**: 約 **110 PPI**（例: 27インチ WQHD / 2560×1440 は約 109 PPI）
- **Retina 基準（2x）**: 約 **220 PPI**（例: 27インチ 5K / 5120×2880 は約 218 PPI）

この基準から外れた中間密度のモニター（例: 27インチ 4K / 約 163 PPI）でスケーリング設定を使うと、macOS は一度大きな仮想解像度へ描画してから物理パネルへ縮小（非整数スケーリング）するため、1:1 または 2:1 のネイティブ描画に比べてわずかな滲みや GPU 負荷が生じる。

### ブラウザ・CSS の仕様上の事実

- **`-webkit-font-smoothing` は非標準プロパティ**: [MDN Web Docs (`font-smooth`)](https://developer.mozilla.org/en-US/docs/Web/CSS/font-smooth) に明記されている通り、`-webkit-font-smoothing`（および Firefox の `-moz-osx-font-smoothing`）は標準仕様ではなく、主に macOS 上のブラウザでのみ挙動に影響する。`antialiased` を指定すると、デフォルト（`auto`）より文字が細く描画される。
- **WCAG のコントラスト基準は「下限」のみ**: [W3C WCAG 2.2 (1.4.3 Contrast Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) では、通常テキスト 4.5:1 以上・大きいテキスト 3:1 以上という下限が定められている。一方、コントラストが高すぎることによる滲みの上限値は規定されていない。

### 人間の視覚特性に関する研究知見

Nielsen Norman Group の [Dark Mode vs. Light Mode: Which Is Better?](https://www.nngroup.com/articles/dark-mode/) のレビューでは、視覚性能と配色極性について次の傾向が整理されている。

- 正常視力（または矯正視力）を持つユーザーを対象とした読書速度・視認性テストでは、一般的にライトモード（明背景・暗文字）の方が優位になりやすく、**文字サイズが小さくなるほどその差が開く**。
- ダーク背景に純白などの高コントラスト文字を置くと、暗い画面に対して瞳孔が開いた状態で強い光が網膜に届き、文字の輪郭が滲んで見える **ハレーション（Halation）** が起きやすい。特に乱視がある場合はぼやけが強く出やすい。
- 一方で、白内障など特定の視覚特性を持つ人や暗所での作業ではダークモードの方が負担が少ないケースもあり、すべての人にとって単一の正解があるわけではない。

---

## 2. 判断が絡むベストプラクティス（トレードオフの整理）

ここからは Web サイト側で取り得る対策である。デファクトとされる数値や手法は存在するものの、最終的な見え方はモニターの物理特性・照明環境・人間の目の個人差に依存するため、**「どれを優先し、何を許容するか」という設計判断**として扱う必要がある。

### 判断1: システムフォント維持 vs Web フォント導入

| 選択肢 | メリット | トレードオフ・留意点 |
|---|---|---|
| システムフォント（`Hiragino Sans` 等） | 転送量ゼロ、表示が最速、OS の標準体験に馴染む | 非Retina macOS や Windows 環境差（例: Windows の `Yu Gothic` weight 400 の細さ）の影響をそのまま受ける |
| Web フォント（`BIZ UDPGothic` / `Noto Sans JP` / `IBM Plex Sans JP` 等） | UD フォント等は懐が広く画線が均一なため、低DPI 環境でも輪郭が崩れにくい | フォントファイルの転送量増加、読み込み時のちらつき（FOUT/FOIT）対策が必要 |

### 判断2: 文字サイズ・最小サイズ・字間のライン引き

- **本文サイズ**: Web のデファクトは `16px` だが、低DPI 環境での日本語テキストは `17px`〜`18px` 程度へ引き上げ、わずかな字間（例: `letter-spacing: 0.02em`）を持たせると画線が潰れにくくなる。ただし1画面あたりの情報密度は下がる。
- **最小フォントサイズ**: `12px` 未満（`0.72rem` 等）の小さなラベルは 1x ディスプレイのピクセルグリッドに収まりきらずジャギーが目立ちやすい。デザイン上の引き締めより可読性を優先するなら、`13px` 前後を下限とする判断になる。

### 判断3: `-webkit-font-smoothing: antialiased` を適用するか

ダーク背景で文字が太って見えるのを抑える目的で `-webkit-font-smoothing: antialiased` が使われることは多いが、非Retina 外部モニターでは文字が細くなりすぎてかえって視認性が落ちる場合がある。

- 一律に `antialiased` を指定する
- デフォルト（`auto`）に任せる
- `@media (min-resolution: 2dppx)` のように高DPI（Retina）環境だけに限定して適用する

どの選択肢を取るかは、想定する閲覧環境とデザイン上のウェイト感のバランスで決まる。

### 判断4: ダークモードのコントラスト調整とテーマ切替

WCAG の下限（4.5:1）を満たしたうえで、純黒（`#000000`）×純白（`#FFFFFF`）を避け、チャコールグレー背景×オフホワイト文字にコントラストを抑えるのがハレーション対策の定石とされている。そのうえで、ライト／ダークのどちらを強制するのではなく、ユーザーが切り替えられるようにしておく判断が視覚特性の個人差に対して最も安全である。

---

## 参考リンク

- [Bjango: Mac external displays for designers and developers](https://bjango.com/articles/macexternaldisplays/)
- [MDN Web Docs: font-smooth](https://developer.mozilla.org/en-US/docs/Web/CSS/font-smooth)
- [Nielsen Norman Group: Dark Mode vs. Light Mode: Which Is Better?](https://www.nngroup.com/articles/dark-mode/)
- [W3C WCAG 2.2: Understanding Success Criterion 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
