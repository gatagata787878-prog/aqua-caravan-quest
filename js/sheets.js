/* ============================================================
   AQUA CARAVAN QUEST  スプレッドシート連携
   Google Apps Script のウェブアプリを経由して、
   Googleスプレッドシートへ書き出し／取り込みを行います。
   接続先URLは「管理 → シート連携」から設定できます。
   ============================================================ */
'use strict';

window.Sheets = (function(){

var CFG = window.AQQ_CONFIG || {};
var state = { url:'', token:'', autoPush:false, lastError:'' };

/* アプリ側から設定を流し込む（マスターの config が優先） */
function configure(o){
  o = o || {};
  state.url      = (o.url      != null ? o.url      : (CFG.sheets||{}).url     ) || '';
  state.token    = (o.token    != null ? o.token    : (CFG.sheets||{}).token   ) || '';
  state.autoPush = (o.autoPush != null ? o.autoPush : (CFG.sheets||{}).autoPush) || false;
}
function enabled(){ return !!state.url; }
function settings(){ return { url:state.url, token:state.token, autoPush:state.autoPush }; }

/* Apps Script への送信
   Content-Type を text/plain にして、ブラウザの事前確認通信（preflight）を避けます。 */
async function call(payload, timeoutMs){
  if(!state.url) throw new Error('スプレッドシートのURLが設定されていません');
  var ctl = new AbortController();
  var t = setTimeout(function(){ ctl.abort(); }, timeoutMs||20000);
  try{
    var res = await fetch(state.url, {
      method:'POST',
      headers:{'Content-Type':'text/plain;charset=utf-8'},
      body: JSON.stringify(Object.assign({token:state.token}, payload)),
      redirect:'follow',
      signal: ctl.signal
    });
    var text = await res.text();
    var json;
    try{ json = JSON.parse(text); }
    catch(e){
      throw new Error('スプレッドシートから想定外の応答が返りました。ウェブアプリの公開設定（アクセスできるユーザー＝全員）をご確認ください。');
    }
    if(!json.ok) throw new Error(json.error || 'スプレッドシート側でエラーが発生しました');
    return json;
  } catch(e){
    if(e.name==='AbortError') throw new Error('スプレッドシートへの接続がタイムアウトしました');
    state.lastError = e.message;
    throw e;
  } finally { clearTimeout(t); }
}

/* 接続テスト */
async function ping(){
  var r = await call({action:'ping'}, 15000);
  return r; // { ok:true, title:"…", sheets:[…], version:"…" }
}

/* シートを丸ごと置き換える（ヘッダー＋全行） */
async function write(sheet, rows){
  var cols = rows.length ? Object.keys(rows[0]) : [];
  var body = rows.map(function(r){
    return cols.map(function(c){
      var v = r[c];
      if(v==null) return '';
      if(typeof v==='object') return JSON.stringify(v);
      return v;
    });
  });
  return call({action:'write', sheet:sheet, header:cols, rows:body}, 40000);
}

/* 1行だけ追記する（シートが無ければヘッダー付きで作る） */
async function append(sheet, obj){
  var cols = Object.keys(obj);
  var row  = cols.map(function(c){
    var v=obj[c];
    if(v==null) return '';
    if(typeof v==='object') return JSON.stringify(v);
    return v;
  });
  return call({action:'append', sheet:sheet, header:cols, row:row}, 20000);
}

/* シートを読み込んでオブジェクトの配列にする */
async function read(sheet){
  var r = await call({action:'read', sheet:sheet}, 30000);
  return r.rows || [];
}

/* 失敗しても処理を止めない書き込み（自動同期用） */
async function quiet(fn){
  if(!state.url || !state.autoPush) return false;
  try{ await fn(); return true; }
  catch(e){ console.warn('シート同期に失敗:', e.message); return false; }
}

return {
  configure:configure, enabled:enabled, settings:settings,
  ping:ping, write:write, append:append, read:read, quiet:quiet,
  state:state
};
})();
