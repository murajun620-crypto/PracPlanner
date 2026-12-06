# COURTLOG — PracPlanner

バスケットボールの自主練を計画し、スマホで実施を記録するアプリです。ダッシュボードで週間・月間・通期の達成率と練習時間を振り返れます。

[公開アプリを開く](https://murajun620-crypto.github.io/PracPlanner/)

ドリブル、ハンドリング、筋トレ（上半身・下半身）、ランニング、ラダー、シュート、TipOff（貸しコート）、縄跳びを記録できます。種目だけで保存でき、練習内容を詳しく残したい日はメニュー名も入力できます。

練習の追加・編集で「YouTubeリンク」に動画の共有リンクを貼り付けると、メニューの「練習動画」からアプリ内で再生できます。家族で共有を設定している場合はリンクも同期されます。埋め込みが制限されている動画は、再生画面の「YouTubeで開く」から確認できます。[YouTubeの埋め込みについて](https://support.google.com/youtube/answer/171780?hl=ja)

繰り返すメニューは、練習の追加・編集画面で「テンプレートに保存」を押します。「テンプレートから追加」でメニューを選び、日付を指定すると同じ種目・開始時刻・練習時間・YouTubeリンクで新しい練習を登録できます。家族共有を使う場合は、両方の端末を更新するとテンプレートも共有されます。

バッジには種目別・月間・通期の3つの棚があります。獲得したときに名前と絵柄が明かされ、コレクションで条件を読み返せます。月間の棚は月を切り替えて見返せます。連続実施は練習を予定した日を単位とし、休養日を挟んでも続きます。

## 手元で開く

Windows で Python が使える場合は、プロジェクトのフォルダーで次のコマンドを実行し、ブラウザーで [ローカル版](http://localhost:8000/) を開きます。

```powershell
py -m http.server 8000 --bind 127.0.0.1
```

練習記録は利用中のブラウザーに保存されます。家族共有を設定すると、練習計画・実施記録・獲得バッジを非公開の保存先に同期し、両方の端末で利用できます。端末だけに保存した記録は、ブラウザーのサイトデータを削除すると消去されます。

## 家族のスマホで同じ記録を使う

アプリの配布先は GitHub Pages、記録の共有先は家族データ用の非公開リポジトリです。

1. 家族データ用リポジトリ `murajun620-crypto/PracPlanner-family` のページを開き、名前の横に **Private** と表示されていることを確認します。保存先には README がある `main` ブランチを使用します。
2. リポジトリ所有者の GitHub アカウントで、**Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token** を開きます。端末を識別できる名前と有効期限を設定します。[GitHub のトークン作成手順](https://docs.github.com/ja/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
3. **Resource owner** に `murajun620-crypto`、**Repository access** に **Only select repositories** を選び、`PracPlanner-family` 一つを指定します。**Permissions → Repository permissions → Contents** を **Read and write** にして発行します。[GitHub のファイル更新に必要な権限](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents)
4. 1台目で公開アプリの「家族で共有」を開きます。共有先には `murajun620-crypto/PracPlanner-family` が設定済みです。発行したトークンを、その端末のアプリのトークン欄へ直接入力して接続します。
5. もう1台でも同じ公開アプリを開きます。端末用に手順2・3で発行したトークンをアプリに直接入力し、同じ保存先に接続します。同期後に両端末で同じ練習計画が表示されることを確認します。

部活・クラブチームの Google カレンダー ID は各端末で個別に設定します。

## Googleカレンダーを読み取るための初期設定

「カレンダー」→「カレンダーを連携」で、部活・クラブチームのカレンダーIDまたは共有URLを登録します。片方だけでも使えます。登録済みのIDは引き継がれます。読み取り方法はGoogle側の共有設定に合わせて選んでください。

Googleの元の予定表には、そのブラウザーでGoogleにログインして見える予定が表示されます。部員や家族だけに共有されている場合は、アプリの「非公開カレンダーを接続」から設定を開けます。登録済みのIDをそのまま使い、アプリにも予定の閲覧を許可してください。

- **公開カレンダー**。Google CloudでプロジェクトのGoogle Calendar APIを有効にし、APIキーを作成します。キーの「アプリケーションの制限」は「ウェブサイト」で `https://murajun620-crypto.github.io/*` を許可し、「APIの制限」はGoogle Calendar APIに限定します。アプリで「公開カレンダーを読む」を選び、キーを入力して保存します。[Google Cloudの認証情報](https://console.cloud.google.com/apis/credentials) · [ウェブサイト用キーの制限](https://docs.cloud.google.com/api-keys/docs/add-restrictions-api-keys)
- **特定のアカウントに共有されたカレンダー**。Google CloudでGoogle Calendar APIを有効にし、Google Auth Platformの同意画面を設定します。「ウェブ アプリケーション」のOAuthクライアントを作成し、承認済みのJavaScript生成元に `https://murajun620-crypto.github.io` を指定します。テスト公開の場合は利用するGoogleアカウントをテストユーザーに登録します。アプリで「Googleにログインして読む」を選び、クライアントIDを保存し、「Googleに接続」を押します。Googleの同意画面で予定の閲覧を許可してください。接続が期限切れになったら、もう一度「Googleに接続」を押します。[Googleの初期設定手順](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) · [カレンダーの閲覧権限](https://developers.google.com/workspace/calendar/api/auth)

月・週・日の各表示に、自主練・部活・クラブチームの予定が色分けされます。Googleの予定は画面を開いたとき、表示期間を移動したとき、画面を開いている間は約5分ごとに読み取ります。「予定を更新」で変更をすぐ確認できます。自主練の登録・編集はアプリ内で行い、達成率は自主練だけで算出します。Googleの予定とログイン用トークンはメモリ内で扱い、家族用リポジトリには送信しません。

両端末で同じGoogle Cloud設定を使う場合は、公開アプリのリポジトリで **Settings → Secrets and variables → Actions → Variables** に `GOOGLE_CALENDAR_BROWSER_API_KEY` または `GOOGLE_CALENDAR_WEB_CLIENT_ID` を登録し、Pagesを再デプロイできます。配信されるのはウェブサイト制限付きブラウザーAPIキーと公開クライアントIDです。クライアントシークレットは使用しません。各端末は対象のカレンダーIDを登録し、非公開の場合はそれぞれ閲覧権限のあるアカウントで接続します。

### 家族用の閲覧キーで非公開カレンダーを表示する

Cloudflare Workers Free の中継を用意すると、各端末で初回に閲覧キーを保存するだけで、以後は部活・クラブの予定を読み込めます。独自ドメインや課金設定は不要です。[Workers Free](https://developers.cloudflare.com/workers/platform/pricing/) · [Google Calendar APIのStandard Tier](https://developers.google.com/workspace/calendar/api/guides/quotas)

1. Google Calendar API を有効にした Google Cloud プロジェクトで、専用のサービスアカウントを作成します。プロジェクトの IAM ロールは空欄にします。[サービスアカウントの作成手順](https://docs.cloud.google.com/iam/docs/service-accounts-create)
2. パソコン版Googleカレンダーで、対象の予定表の「設定と共有」→「共有する相手」→「ユーザーやグループを追加」を開きます。サービスアカウントのメールアドレスを入れ、**「予定の詳細の表示」** を選んで「送信」を押します。部活とクラブの予定表それぞれで行います。「一般公開して誰でも利用できるようにする」はオフの状態で使えます。[Googleカレンダーの共有手順](https://support.google.com/calendar/answer/37082?hl=ja)
3. `cloudflare-calendar` のWorkerを **Workers Free** でデプロイします。Workerの **Settings → Variables and Secrets** で、サービスアカウントの鍵JSONを `GOOGLE_SERVICE_ACCOUNT_JSON`、予定表IDを `SCHOOL_CALENDAR_ID` と `CLUB_CALENDAR_ID` にSecretとして登録します。使う予定表が一つなら、一方のIDだけで使えます。鍵JSONとカレンダーIDは作業フォルダー外で管理します。[Googleの鍵作成手順](https://docs.cloud.google.com/iam/docs/keys-create-delete) · [Workerの秘密情報設定](https://developers.cloudflare.com/workers/configuration/secrets/)
4. 各端末の閲覧キーには暗号学的にランダムな32バイトをパディングなしのbase64urlにした文字列を使います。各キーの文字列をSHA-256でハッシュ化し、その16進文字列のJSON配列を `FAMILY_READ_KEY_HASHES` のSecretに登録します。端末ごとにキーを分けると、不要になった端末のハッシュだけを外せます。
5. GitHubの公開リポジトリで **Settings → Secrets and variables → Actions → Variables** に `CALENDAR_WORKER_ORIGIN` を登録し、Pagesを再デプロイします。値は `https://<worker>.<account>.workers.dev` の形式です。公開されるのはこのURLだけです。
6. 各端末の「カレンダー」で「家族用の閲覧キーを登録」を押し、その端末のキーを直接アプリに入力して設定を保存します。共有先側の設定が済むと、月・週・日に予定が表示されます。

中継APIが返すのは、指定した予定表の予定名と開始・終了日時の表示に必要な項目です。各端末の閲覧キーはその端末のブラウザーに保存されます。Googleの秘密鍵はWorker側で管理し、家族の練習記録は既存の非公開リポジトリで同期します。

## アプリの更新

画面の「v1.0.0」のような表示で、使用中のバージョンを確認できます。「アプリを更新」を押すと最新の公開版を確認し、更新があれば開いている画面を読み込み直します。練習記録と連携設定は引き継がれます。Googleカレンダーの予定だけを読み直すときは、カレンダー画面の「予定を更新」を使います。

## GitHub Pages に公開する

1. 公開先の GitHub リポジトリで **Settings → Pages → Build and deployment → Source** を **GitHub Actions** に設定します。
2. このフォルダーのアプリと `.github/workflows/pages.yml` を、そのリポジトリの `main` ブランチにコミットしてプッシュします。
3. **Actions → Deploy to GitHub Pages** を開き、`deploy` の完了を確認します。既にコミット済みなら **Run workflow** から `main` を選んで開始できます。
4. **Settings → Pages → Visit site** で表示された URL をスマホで開きます。以降、`main` にプッシュするたびにアプリが更新されます。

公開用ファイルはワークフローが生成します。バージョン番号は `version.json` で管理し、ローカル表示用に `index.html` の `app-version` にも同じ番号を指定します。Googleカレンダーの初期設定前から、自主練の計画と記録を利用できます。[GitHub Pages の公開元設定](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
