# 作品投稿の設置

作家用の投稿ページは既存のGitHub Pagesで配信します。招待URLは投稿の受付だけに使い、主催者の一覧や画像は公開しません。投稿受付APIは、既存のGitHubログイン用Vercelプロジェクトの `auth-server` に追加します。投稿は公開リポジトリと別のPostgreSQLデータベースに保管します。

1. 主催者の管理下で、投稿専用の非公開Neonデータベースを作ります。SQL Editorで [artwork-intake.sql](../auth-server/artwork-intake.sql) を実行します。接続文字列は、作ったデータベースのものを使用します。
2. 既存のVercelプロジェクトのProduction環境変数に `MA_INTAKE_DATABASE_URL`（Neonの接続文字列）と `MA_INTAKE_ORGANIZER_IDS`（管理を許可するGitHubの数値ユーザーIDをカンマ区切りで列挙）を追加します。数値IDは、対象のアカウントで `gh api user --jq .id` を実行して確認できます。既存のGitHubログイン設定も必要です。接続文字列や秘密の値はVercel側だけに登録します。
3. `auth-server` で `vercel deploy --prod` を実行してAPIを更新します。アプリの公開は通常どおりGitHub Pagesで行います。既存の `MA_GITHUB_AUTH_URL` を使用します。
4. 主催者としてアプリにログインし、受付を作成して、発行されたURLをシークレットウィンドウで開きます。テスト用画像で投稿・確認・追加を一通り試します。

受付と追加済みの作品は、対象のプロジェクトの保存データに紐付きます。最初に受付を作成したら、対象のプロジェクトをブラウザー保存またはJSONで保管してください。主催者が別の端末で作業する場合は、追加済みの作品を含む最新版のプロジェクトを使います。未確認一覧は、そのプロジェクトでまだ追加されていない投稿を表示します。

作家はJPEG・PNG・WebPを1作品につき1枚（元画像30 MBまで）選べます。トリミング後にブラウザーで縮小・圧縮したJPEGだけが送られます。サーバーで画像を検証し、メタデータを除去します。受付につき200件までです。受付停止後も主催者は受信済みの投稿を確認できます。「招待URLを作り直す」で、すでに受け取った投稿を残したまま古いURLを無効にできます。

未確認画像は主催者だけが取得できます。追加後にプロジェクトを既存の公開GitHub保存へ書き込むと、作品情報・画像とその履歴も公開されます。未公開のまま扱う展覧会は、ブラウザーの保存データか、非公開で管理するJSONを使ってください。

ローカル検証はリポジトリ直下で `npm ci`、`npm --prefix auth-server ci`、`npm run test:intake` を実行します。分離したブラウザーで作家と主催者を操作します。GitHubログインの応答は模擬し、作品投稿APIとSQLはテスト用のPostgreSQL環境で動かします。ローカルのポート5173とChromeを使います。

[既存のGitHubログイン設定](GITHUB-SIGN-IN.md) · [Neonの接続手順](https://neon.com/docs/connect/connect-from-any-app) · [Vercelの環境変数](https://vercel.com/docs/environment-variables)
