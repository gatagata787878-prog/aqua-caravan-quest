/*************************************************************
 * AQUA CARAVAN QUEST  スプレッドシート連携スクリプト
 * アクアリンク株式会社 移動水族館事業部
 *
 * 【使い方】
 *  1. 連携したい Google スプレッドシートを開く
 *  2. メニュー「拡張機能」→「Apps Script」
 *  3. 出てきたエディタの中身をすべて消して、このファイルを貼り付ける
 *  4. 下の TOKEN を、自分で決めた合言葉に書き換える
 *  5. 右上「デプロイ」→「新しいデプロイ」
 *       種類：ウェブアプリ
 *       次のユーザーとして実行：自分
 *       アクセスできるユーザー：全員
 *     →「デプロイ」→ 表示された「ウェブアプリのURL」をコピー
 *  6. アプリの「管理 → シート連携」に、そのURLと合言葉を貼って保存
 *
 * ※ スクリプトを書き換えたときは、必ず「デプロイを管理」から
 *    バージョンを「新バージョン」にして更新してください。
 *************************************************************/

// ★ ここを自分で決めた合言葉に書き換えてください（アプリ側と同じ文字列）
var TOKEN = 'aqua-caravan';

var VERSION = '1.0';

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);

    if (TOKEN && req.token !== TOKEN) {
      return out({ ok: false, error: '合言葉が違います' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();

    switch (req.action) {
      case 'ping':   return out(doPing(ss));
      case 'write':  return out(doWrite(ss, req));
      case 'append': return out(doAppend(ss, req));
      case 'read':   return out(doRead(ss, req));
      default:       return out({ ok: false, error: '不明な操作です: ' + req.action });
    }
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return out({
    ok: true,
    message: 'AQUA CARAVAN QUEST 連携スクリプトは動作しています。アプリの「管理 → シート連携」にこのURLを貼ってください。',
    version: VERSION
  });
}

/* ---------- 接続テスト ---------- */
function doPing(ss) {
  var names = ss.getSheets().map(function (s) { return s.getName(); });
  return { ok: true, title: ss.getName(), url: ss.getUrl(), sheets: names, version: VERSION };
}

/* ---------- シートを丸ごと書き換える ---------- */
function doWrite(ss, req) {
  var sh = getOrCreate(ss, req.sheet);
  sh.clear();

  var header = req.header || [];
  var rows   = req.rows || [];

  if (header.length) {
    sh.getRange(1, 1, 1, header.length).setValues([header]);
    var h = sh.getRange(1, 1, 1, header.length);
    h.setFontWeight('bold')
     .setBackground('#0b1b38')
     .setFontColor('#e8f3ff');
    sh.setFrozenRows(1);
  }
  if (rows.length && header.length) {
    sh.getRange(2, 1, rows.length, header.length).setValues(rows);
  }
  if (header.length) {
    try { sh.autoResizeColumns(1, Math.min(header.length, 26)); } catch (e) {}
  }
  var stamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm');
  sh.getRange(1, header.length + 2).setValue('最終更新 ' + stamp).setFontColor('#888888');

  return { ok: true, sheet: req.sheet, rows: rows.length, at: stamp };
}

/* ---------- 1行追記する ---------- */
function doAppend(ss, req) {
  var sh = getOrCreate(ss, req.sheet);
  var header = req.header || [];

  if (sh.getLastRow() === 0 && header.length) {
    sh.getRange(1, 1, 1, header.length).setValues([header]);
    sh.getRange(1, 1, 1, header.length)
      .setFontWeight('bold').setBackground('#0b1b38').setFontColor('#e8f3ff');
    sh.setFrozenRows(1);
  }
  sh.appendRow(req.row || []);
  return { ok: true, sheet: req.sheet, row: sh.getLastRow() };
}

/* ---------- シートを読み込む ---------- */
function doRead(ss, req) {
  var sh = ss.getSheetByName(req.sheet);
  if (!sh) return { ok: false, error: 'シートが見つかりません: ' + req.sheet };

  var values = sh.getDataRange().getValues();
  if (values.length < 2) return { ok: true, rows: [] };

  var header = values[0].map(function (h) { return String(h).trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var o = {}, empty = true;
    for (var j = 0; j < header.length; j++) {
      if (!header[j]) continue;
      var v = values[i][j];
      o[header[j]] = (v === null || v === undefined) ? '' : String(v);
      if (o[header[j]] !== '') empty = false;
    }
    if (!empty) rows.push(o);
  }
  return { ok: true, rows: rows, count: rows.length };
}

/* ---------- 補助 ---------- */
function getOrCreate(ss, name) {
  if (!name) throw new Error('シート名が指定されていません');
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  return sh;
}

function out(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
