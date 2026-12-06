# COURTLOG — PracPlanner

バスケットボールの自主練を計画し、スマホで実施を記録するアプリです。ダッシュボードで週間・月間・通期の達成率と練習時間を振り返れます。

[公開アプリを開く](https://murajun620-crypto.github.io/PracPlanner/)

ドリブル、ハンドリング、筋トレ（上半身・下半身）、ランニング、ラダー、シュート、TipOff（貸しコート）、縄跳びを記録できます。種目だけで保存でき、練習内容を詳しく残したい日はメニュー名も入力できます。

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

## 部活・クラブチームのカレンダーを表示する

「カレンダー」画面の「チームの予定」から「カレンダーを連携」を開き、参照したいチームの Google カレンダー ID を入力して保存します。部活とクラブチームは片方だけでも登録でき、後から「連携設定」で変更できます。非公開の予定は、共有先の Google アカウントでログインして閲覧します。

ID を登録する前から、自主練の計画・記録機能を使えます。自主練はアプリ内のカレンダーに表示されます。

## GitHub Pages に公開する

1. 公開先の GitHub リポジトリで **Settings → Pages → Build and deployment → Source** を **GitHub Actions** に設定します。
2. このフォルダーのアプリと `.github/workflows/pages.yml` を、そのリポジトリの `main` ブランチにコミットしてプッシュします。
3. **Actions → Deploy to GitHub Pages** を開き、`deploy` の完了を確認します。既にコミット済みなら **Run workflow** から `main` を選んで開始できます。
4. **Settings → Pages → Visit site** で表示された URL をスマホで開きます。以降、`main` にプッシュするたびにアプリが更新されます。

ビルドや API キーの設定は不要です。[GitHub Pages の公開元設定](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
