/*************************************************************
 * AQUA CARAVAN QUEST  売上読み取りスクリプト（読み取り専用）
 * アクアリンク株式会社 移動水族館事業部
 *
 * 「_移動水族館_問い合わせ管理_Googleスプレッドシート用」に入れて使います。
 * このスクリプトはシートを読むだけで、書き換えは一切しません。
 *
 * 【使い方】
 *  1. 案件管理シートのあるスプレッドシートを開く
 *  2. メニュー「拡張機能」→「Apps Script」
 *  3. 新しいスクリプトファイルを作り、このファイルを貼り付ける
 *     （評価データ書き出し用の Code.gs とは別のスプレッドシートです。
 *       同じスプレッドシートに入れる場合は、doPost が重複しないよう
 *       どちらか一方だけにしてください）
 *  4. 下の TOKEN を、自分で決めた合言葉に書き換える
 *  5. 「デプロイ」→「新しいデプロイ」→ ウェブアプリ
 *       次のユーザーとして実行：自分
 *       アクセスできるユーザー：全員
 *  6. 表示された URL を、アプリの「管理 → 売上連携」に貼る
 *
 * 【安全について】
 *  ・電話番号、メールアドレス、先方ご担当者、問い合わせ本文、Gmailリンク、
 *    備考 は DENY に入れてあり、アプリへ一切渡しません。
 *  ・スプレッドシート自体を一般公開する必要はありません。
 *************************************************************/

// ★ 自分で決めた合言葉に書き換えてください（アプリ側と同じ文字列）
var TOKEN = 'aqua-caravan';

// 読み取るシート名
var SHEET_NAME = '案件管理';

// アプリへ渡さない列（ヘッダー名の一部一致で判定）
var DENY = ['電話', 'メール', '先方', '本文', 'Gmail', '備考', 'アドレス'];

var VERSION = '1.0';

function doGet() {
  return out({ ok: true, message: 'AQUA CARAVAN QUEST 売上読み取りスクリプトは動作しています。', version: VERSION });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    if (TOKEN && req.token !== TOKEN) return out({ ok: false, error: '合言葉が違います' });

    switch (req.action) {
      case 'ping':  return out(doPing());
      case 'sales': return out(doSales());
      default:      return out({ ok: false, error: '不明な操作です: ' + req.action });
    }
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  }
}

function doPing() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  return {
    ok: true, title: ss.getName(), version: VERSION,
    sheets: ss.getSheets().map(function (s) { return s.getName(); }),
    target: SHEET_NAME,
    found: !!sh,
    rows: sh ? Math.max(0, sh.getLastRow() - 1) : 0
  };
}

function doSales() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) return { ok: false, error: 'シートが見つかりません: ' + SHEET_NAME };

  var values = sh.getDataRange().getDisplayValues();
  if (values.length < 2) return { ok: true, headers: [], cases: [], meta: emptyMeta(ss) };

  var rawHeader = values[0];
  var keep = [], headers = [];
  for (var j = 0; j < rawHeader.length; j++) {
    var h = String(rawHeader[j]).replace(/\n/g, '').trim();
    if (isDenied(h)) continue;
    // A列はヘッダーにチェックボックスが入っていて名前が取れないため、案件番号として扱う
    if (j === 0 && (h === '' || h === 'FALSE' || h === 'TRUE')) h = '案件番号';
    if (h === '') continue;
    keep.push(j);
    headers.push(h);
  }

  var cases = [], seen = {}, dup = [], blank = 0;
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var o = {}, empty = true;
    for (var k = 0; k < keep.length; k++) {
      var v = String(row[keep[k]] == null ? '' : row[keep[k]]).trim();
      o[headers[k]] = v;
      if (v !== '') empty = false;
    }
    if (empty) continue;                 // 空白行は除外
    o._row = i + 1;
    var id = o['案件番号'] || '';
    if (id === '') { blank++; o._noId = true; }
    else if (seen[id]) { dup.push(id); }
    else { seen[id] = true; }
    cases.push(o);
  }

  return {
    ok: true,
    headers: headers,
    cases: cases,
    meta: {
      title: ss.getName(),
      sheet: SHEET_NAME,
      rows: cases.length,
      duplicateIds: dup,
      blankIdCount: blank,
      fetchedAt: Utilities.formatDate(new Date(), 'Asia/Tokyo', "yyyy-MM-dd'T'HH:mm:ss"),
      version: VERSION
    }
  };
}

function isDenied(h) {
  for (var i = 0; i < DENY.length; i++) if (h.indexOf(DENY[i]) >= 0) return true;
  return false;
}
function emptyMeta(ss) {
  return { title: ss.getName(), sheet: SHEET_NAME, rows: 0, duplicateIds: [], blankIdCount: 0,
    fetchedAt: Utilities.formatDate(new Date(), 'Asia/Tokyo', "yyyy-MM-dd'T'HH:mm:ss"), version: VERSION };
}
function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
