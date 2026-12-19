---
title: "taite-board 開発記（構成編）: システム全体構成とデータ経路の可視化"
description: "taite-board のシステム全体構成、Kubernetes Pod・バッチ配置、GCS 中心のデータ読み書きと排他制御、収集パイプラインを抽象化した構成図と表で整理する。"
pubDate: 2026-12-19
tags: ["taite-board", "architecture", "kubernetes", "gcs"]
unlisted: false
draft: false
---

`taite-board` の連載を読むうえでの地図として、現在のシステム全体構成、プロセス配置、データ読み書き経路、収集パイプラインを1ページにまとめた。構成図は細部のノードを間引いて責務単位に抽象化している（各図の `EXPAND` または図クリックでズーム・ドラッグ表示が可能）。

## 1. システム全体構成

```mermaid
flowchart TD
  subgraph Client["Client & Extension"]
    SPA["Web SPA (Preact + Service Worker)"]
    Ext["Chrome Extension (MV3 / x.com)"]
  end

  subgraph K8s["Home Kubernetes (ArgoCD GitOps)"]
    Nginx["Nginx Reverse Proxy (:8080)"]
    Monitor["Go Monitor / Sync / Admin API (64Mi)"]
    Cron["CronJobs (TimeTree / TicketDive Sync)"]
  end

  subgraph GCP["Google Cloud"]
    GCS["Cloud Storage (schedule.json / state)"]
    Reconcile["Cloud Run Job (Reconcile Batch)"]
    IdP["Identity Platform (Auth)"]
  end

  SPA -->|"HTTPS (Cloudflare Tunnel)"| Nginx
  Nginx -->|"Static / Proxy"| Monitor
  Monitor -->|"Verify Token"| IdP
  Monitor -->|"Read / Write"| GCS
  Ext -->|"POST Intake URL"| Nginx
  Cron -->|"Scheduled Sync"| GCS
  Reconcile -->|"Merge & Reconcile"| GCS
```

システム全体は大きく5つの責務レイヤーに分かれている。

| レイヤー | 主なコンポーネント | 役割 |
|---|---|---|
| Edge / Client | Web SPA（Preact + TypeScript）、Service Worker、Nginx | モバイル向けスケジュール表示、オフライン画像キャッシュ、静的配信とプロキシ |
| Application / API Pod | Go バイナリ（Sync/RBAC API・Monitor/Admin API・Log Tailer） | 認証・ユーザー同期、管理インテーク、匿名アクセスログ集計、Prometheus 公開 |
| Ingestion / Batch | TimeTree Sync、TicketDive Sync、AI Parser、Reconcile Batch | 外部ソースからの定期同期、告知解析、GCS 正本への統合 |
| Browser Extension | Chrome 拡張機能（Manifest V3 / Vanilla JS） | X プロフィール閲覧時の新着告知 URL パッシブ収集とインテーク送信 |
| State / Storage | Google Cloud Storage（GCS）、Browser `localStorage`、Local PVC | スケジュール JSON 正本、認証・同期状態、監視状態、クライアントキャッシュ |

## 2. 実行環境と同居境界（Pod / プロセス構成）

自宅 Kubernetes クラスタ（ArgoCD GitOps）と Google Cloud（GCS / Cloud Run Job / Identity Platform）を組み合わせて運用している。常駐ワークロードはメモリフットプリントを抑えるため、Web と監視・管理 API を同一 Pod に同居させている。

| 実行単位 | 構成・リソース上限 | 担当する処理 |
|---|---|---|
| K8s Rollout Pod | `web`（Nginx）+ `monitor`（Go、64Mi 上限） | Nginx が静的配信とアクセスログ出力を担い、単一 Go プロセスが `:8083`（Sync/RBAC）、`:9090`（Metrics）、内部 Admin API、ログ Tailer を共有 |
| K8s CronJob | `timetree-sync` / `ticketdive-sync`（各 128Mi） | 外部カレンダー・チケットサイトからの定期取得と GCS 正本の更新 |
| Cloud Run Job | `reconcile` バッチ | 収集・解析済みデータの突合とスケジュール正本の再整合 |
| Chrome 拡張（MV3） | `content.js` + `background.js` | `x.com` の DOM から告知 URL を抽出し、バックエンドのインテーク API へ送信 |

## 3. データ読み書き経路と排他制御

複数のバッチ・管理 API・CLI が同時にスケジュール JSON を更新し得るため、GCS の `schedule.json` への書き込みには原則として世代番号ベースの楽観ロック（`generation_lock`）を適用している。

```mermaid
flowchart LR
  subgraph Writers["Schedule Writers"]
    Admin["Monitor / Admin API"]
    Cron["TimeTree / TicketDive CronJob"]
    Reconcile["Reconcile Batch"]
    CLI["taite CLI"]
  end

  Lock{"GCS generation_lock"}
  Sched["GCS: data/groups/{group}/schedule.json"]
  Auth["GCS: auth & user sync"]
  PVC["Local PVC: access.log"]

  Admin --> Lock
  Cron --> Lock
  Reconcile --> Lock
  CLI --> Lock
  Lock --> Sched

  SyncAPI["Sync & RBAC API (:8083)"] -->|"none_put"| Auth
  Nginx["Nginx Proxy"] -->|"shared_pvc_single"| PVC
```

| ストア | 主な書き込み元 | 排他制御 | 対象パス |
|---|---|---|---|
| Browser `localStorage` | Web SPA（Preact） | `client_local` | `<group>_schedule_cache`, `<group>_attendance_records` |
| Local PVC | Nginx Reverse Proxy | `shared_pvc_single` | `/var/log/ribonclock/access.log` |
| GCS（Group Schedules） | Admin API / CronJob / Reconcile / CLI | `generation_lock` | `data/groups/<group>/schedule.json` |
| GCS（Monitor & Scrape） | Log Tailer / Monitor API | `none_put` / `generation_lock` | `intakes.json`, `pipeline_state.json`, `scrape/state.json` |
| GCS（Auth & User Sync） | Sync & RBAC API（`:8083`） | `none_put` | `auth/roles.json`, `users/<sha256(uid)>/sync.json` |

## 4. 収集・取り込みパイプライン

外部ソースごとに取得の性質が異なるため、単一のクローラーにまとめず「構造化ソースの定期同期」と「非構造化ソース（X）のインテーク解析」に経路を分離している。

```mermaid
flowchart LR
  subgraph Structured["Structured Sources"]
    TT["TimeTree"] -->|"CronJob"| TTJob["timetree-sync"]
    TD["TicketDive"] -->|"CronJob"| TDJob["ticketdive-sync"]
  end

  subgraph Unstructured["Unstructured Source (X)"]
    X["X Official Posts"] -->|"MV3 Extension"| Intake["Admin Intake API"]
    Intake --> Parser["AI Timetable Parser"]
    Parser --> Rec["Reconcile Batch"]
  end

  GCS["GCS: schedule.json (Canonical)"]

  TTJob -->|"generation_lock"| GCS
  TDJob -->|"generation_lock"| GCS
  Rec -->|"generation_lock"| GCS
```

各コンポーネントやデータ経路を選んだ背景・運用上の転換点については、連載の各回でテーマを絞って掘り下げていく。
