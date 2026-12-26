# Jelly Puzzle Game

2D見下ろし型のゼリー裁断・合体パズルゲームです。PC・iPhone・Android のブラウザで動作し、GitHub Pages で公開できます。

## ローカル起動

```bash
npm install
npm run dev
```

- **ゲーム本体**：`http://localhost:5173/`
- **開発者専用 GUI ステージエディター & ソルバー**：`http://localhost:5173/editor.html`
  - 本番ビルド（`npm run build`）には `index.html` のみが出力され、エディターは GitHub Pages に公開されません。

## テスト・ビルド

```bash
# コアロジック & 全ステージのクリア可能性テスト
npm test

# TypeScript 型チェック + 本番ビルド（dist/ に出力）
npm run build
```

## ゲームタイトルの変更

`src/config.ts` の `GAME_CONFIG.title` を書き換えるだけで、タイトル画面やブラウザタブの表示に反映されます。

## GitHub Pages 公開手順

1. GitHub で新しいリポジトリを作成し、このプロジェクトを `main` ブランチへプッシュします。
2. リポジトリの **Settings → Pages → Build and deployment → Source** で **GitHub Actions** を選択します。
3. `.github/workflows/deploy.yml` が自動でテスト・ビルド・公開を行います（`vite.config.ts` で相対パス設定済みのため、任意のリポジトリ名でそのまま動作します）。
