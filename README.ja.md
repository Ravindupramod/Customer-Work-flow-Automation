# Customer Message Triage — AIが下書きを作成し、人が最終判断する

[English](README.md) | [日本語 (Japanese)](README.ja.md)

セキュアな Webhook 経由で顧客メッセージを受信・検証し、AI モデルで**カテゴリ・緊急度・感情**を分類して**返信下書き**を作成し、社内 **Slack** チャンネルにレビュー用通知を送信して、すべての履歴を**監査ログ**に記録する [n8n](https://n8n.io) ワークフローです。

> **基本原則：AI が顧客へ直接連絡することは一切ありません。** すべての返信は下書きに留まり、担当者が内容を確認した上で通常のカスタマーサポート手順から送信します。
> 本ワークフローにはメール・SMS・SNS・ヘルプデスク送信ノードは含まれていません（静的バリデータにより強制）。「approved（承認済み）」は内部ステータスのみを表します。

## 主な特徴

- **安全設計** — 顧客への自動送信機能なし、すべての下書きに人間による承認が必須、Webhook 応答に下書きを含めない、プロンプトインジェクション対策、Slack テキストの HTML エスケープ処理。
- **メッセージ損失ゼロ** — 不正な入力は `failed` として記録、AI 障害は `needs_human` へフォールバック、Slack 送信失敗も記録、予期しないクラッシュはアラート通知。
- **高い信頼性** — 一時的な AI エラーを自動リトライ（5秒・10秒・20秒）、重複メッセージ検出、1件ごとの独立実行。
- **監査対応** — ステータス、分類結果、下書き、理由、レビュアー、日時を1行単位でログ記録。

## クイックスタート

**1. リポジトリの検証**（Node.js 22+ が必要、追加インストール不要）:

```bash
npm test          # 同期チェック + 32個の安全ルール + 130個のユニットテスト
```

**2. ワークフローの導入** — [docs/SETUP.md](docs/SETUP.md) の手順に従ってください:
- ログ用 Data Table（[スキーマ](data-table/Customer_Message_Triage_Log.schema.json)）を作成
- 3つの認証情報（Slack、Webhook トークン、AI API キー）を設定
- [`workflow/customer_message_triage.workflow.json`](workflow/customer_message_triage.workflow.json) をインポートし、6つの Data Table ノードでテーブルを再選択
- `Config - Edit Me` ノードを編集して公開（Publish）

**3. E2E テストの実行**（初回のみ指定バージョンの n8n を自動取得）:

```bash
npm run test:e2e
```

## ドキュメント

| ドキュメント | 対象 |
|---|---|
| [PDF ドキュメント](docs/Customer_Message_Triage_Documentation.pdf) | 全員向け：概要、実例、14ステップ解説、運用、安全性、テスト、技術リファレンス |
| [docs/SETUP.md](docs/SETUP.md) | 管理者向けセットアップ手順 |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | サポートチーム向け運用ガイド |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 開発者向けアーキテクチャ解説 |
| [docs/API.md](docs/API.md) | 連携開発者向け Webhook API リファレンス |
| [docs/TESTING.md](docs/TESTING.md) | テスト仕様および検証範囲 |

## 作成者・ライセンス

- **作成者 (Author):** Ravindu Pramod Gajasinghe
- **貢献・セキュリティ・ライセンス:** [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md) · [MIT License](LICENSE)
