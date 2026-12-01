/* ============================================================
   AQUA CARAVAN QUEST  設定ファイル
   アクアリンク株式会社 移動水族館事業部

   ■ まずはこのままアップロードしてください。
     mode が "local" の間は、データはその端末のブラウザの中だけに
     保存されます。設定不要ですぐ動きます（お試し・単独利用向け）。

   ■ 複数のスタッフで共有する場合
     1. Firebase で無料プロジェクトを作る
     2. 下の firebase の中身を貼り替える
     3. mode を "cloud" に変える
     手順は README.md に書いてあります。
   ============================================================ */

window.AQQ_CONFIG = {

  // "local" = この端末だけに保存（設定不要）
  // "cloud" = Firebase に保存（複数スタッフで共有・権限管理あり）
  mode: "local",

  // mode を "cloud" にする場合だけ、ここを Firebase の値に貼り替えます。
  firebase: {
    apiKey:            "",
    authDomain:        "",
    projectId:         "",
    storageBucket:     "",
    messagingSenderId: "",
    appId:             ""
  },

  // cloud モードで、新しいスタッフが自分でアカウントを作れるようにするか。
  // false にすると、Firebase の管理画面で作ったアカウントだけがログインできます。
  allowSignUp: true,

  // 画面に出す組織名（アプリ内の管理画面からも変更できます）
  orgName:  "アクアリンク株式会社",
  deptName: "移動水族館事業部 アクアキャラバン"
};
