/* ============================================================
   AQUA CARAVAN QUEST  保存層
   local  : ブラウザの localStorage に保存（単独端末）
   cloud  : Firebase Firestore に保存（複数スタッフ・権限管理）
   どちらでもアプリ側は同じ呼び出し方で使えます。
   ============================================================ */
'use strict';

window.Store = (function(){

const CFG = window.AQQ_CONFIG || {};
const LS_KEY = 'aqq_db_v1';
const LS_UID = 'aqq_uid_v1';

const S = {
  mode:'local', ready:false, error:'',
  uid:'', email:'', isAdmin:false, signedIn:false,
  fb:null, db:null, auth:null,
  onAuthChange:null
};

/* ---------- 共通ユーティリティ ---------- */
function newId(p){ return (p||'x')+'_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8); }
function loadScript(src){
  return new Promise(function(res,rej){
    var s=document.createElement('script'); s.src=src; s.async=false;
    s.onload=function(){res();}; s.onerror=function(){rej(new Error('読み込み失敗: '+src));};
    document.head.appendChild(s);
  });
}

/* ============================================================
   ローカルモード
   ============================================================ */
var L = {
  all:null,
  read:function(){
    if(this.all) return this.all;
    try{ this.all = JSON.parse(localStorage.getItem(LS_KEY)||'{}'); }
    catch(e){ this.all = {}; }
    return this.all;
  },
  save:function(){
    try{ localStorage.setItem(LS_KEY, JSON.stringify(this.all)); }
    catch(e){
      throw new Error('この端末の保存領域がいっぱいです。管理画面の「データ」からバックアップを取り、不要な履歴を整理してください。');
    }
  },
  colGet:function(p){
    var all=this.read(), out=[], pre=p+'/';
    for(var k in all){ if(k.indexOf(pre)===0) out.push(all[k]); }
    return out;
  },
  docGet:function(p){ return this.read()[p]||null; },
  docSet:function(p,o){ this.read(); this.all[p]=o; this.save(); },
  docDel:function(p){ this.read(); delete this.all[p]; this.save(); },
  wipe:function(){ this.all={}; this.save(); }
};

/* ============================================================
   クラウドモード（Firebase compat SDK）
   ============================================================ */
var FBVER = '10.14.1';
var C = {
  init:async function(cfg){
    var base='https://www.gstatic.com/firebasejs/'+FBVER+'/';
    await loadScript(base+'firebase-app-compat.js');
    await Promise.all([
      loadScript(base+'firebase-auth-compat.js'),
      loadScript(base+'firebase-firestore-compat.js')
    ]);
    if(!window.firebase) throw new Error('Firebase の読み込みに失敗しました');
    S.fb = window.firebase.initializeApp(cfg);
    S.db = window.firebase.firestore();
    S.auth = window.firebase.auth();
    await S.auth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL).catch(function(){});
  },
  colGet:async function(p){
    var snap = await S.db.collection(p).get();
    var out=[]; snap.forEach(function(d){ out.push(Object.assign({id:d.id}, d.data())); });
    return out;
  },
  docGet:async function(p){
    var parts=p.split('/');
    var d = await S.db.collection(parts[0]).doc(parts.slice(1).join('/')).get();
    return d.exists ? Object.assign({id:d.id}, d.data()) : null;
  },
  docSet:async function(p,o){
    var parts=p.split('/');
    await S.db.collection(parts[0]).doc(parts.slice(1).join('/')).set(JSON.parse(JSON.stringify(o)));
  },
  docDel:async function(p){
    var parts=p.split('/');
    await S.db.collection(parts[0]).doc(parts.slice(1).join('/')).delete();
  }
};

/* ============================================================
   公開 API
   ============================================================ */
async function init(){
  var wantCloud = (CFG.mode==='cloud') && CFG.firebase && CFG.firebase.projectId;
  if(!wantCloud){
    S.mode='local';
    var u = localStorage.getItem(LS_UID);
    if(!u){ u = newId('u'); localStorage.setItem(LS_UID,u); }
    S.uid=u; S.isAdmin=true; S.signedIn=true; S.ready=true;
    return S;
  }
  S.mode='cloud';
  try{ await C.init(CFG.firebase); }
  catch(e){ S.error = e.message || 'Firebase に接続できませんでした'; S.mode='error'; S.ready=true; return S; }

  await new Promise(function(res){
    var first=true;
    S.auth.onAuthStateChanged(async function(user){
      if(user){
        S.uid=user.uid; S.email=user.email||''; S.signedIn=true;
        try{
          var a = await S.db.collection('admins').doc(user.uid).get();
          S.isAdmin = a.exists;
        }catch(e){ S.isAdmin=false; }
      } else {
        S.uid=''; S.email=''; S.signedIn=false; S.isAdmin=false;
      }
      if(first){ first=false; S.ready=true; res(); }
      else if(S.onAuthChange) S.onAuthChange(S);
    });
  });
  return S;
}

async function colGet(p){
  try{ return S.mode==='cloud' ? await C.colGet(p) : L.colGet(p); }
  catch(e){ console.warn('colGet',p,e); return []; }
}
async function docGet(p){
  try{ return S.mode==='cloud' ? await C.docGet(p) : L.docGet(p); }
  catch(e){ return null; }
}
async function docSet(p,o){
  if(S.mode==='cloud') return C.docSet(p,o);
  return L.docSet(p,o);
}
async function docDel(p){
  if(S.mode==='cloud') return C.docDel(p);
  return L.docDel(p);
}

/* 認証（クラウドモードのみ） */
async function signIn(email,pass){
  if(S.mode!=='cloud') throw new Error('ローカルモードではログインは不要です');
  await S.auth.signInWithEmailAndPassword(email,pass);
}
async function signUp(email,pass){
  if(S.mode!=='cloud') throw new Error('ローカルモードではログインは不要です');
  await S.auth.createUserWithEmailAndPassword(email,pass);
}
async function resetPassword(email){
  if(S.mode!=='cloud') throw new Error('ローカルモードではログインは不要です');
  await S.auth.sendPasswordResetEmail(email);
}
async function signOut(){
  if(S.mode==='cloud' && S.auth) await S.auth.signOut();
}

/* エラーメッセージの日本語化 */
function authMessage(e){
  var c = (e && e.code) || '';
  var m = {
    'auth/invalid-email':'メールアドレスの形式が正しくありません',
    'auth/user-not-found':'このメールアドレスは登録されていません',
    'auth/wrong-password':'パスワードが違います',
    'auth/invalid-credential':'メールアドレスまたはパスワードが違います',
    'auth/email-already-in-use':'このメールアドレスは既に登録されています',
    'auth/weak-password':'パスワードは6文字以上にしてください',
    'auth/too-many-requests':'試行回数が多すぎます。しばらく待ってからお試しください',
    'auth/network-request-failed':'ネットワークに接続できません',
    'auth/operation-not-allowed':'Firebase 側でメール／パスワード認証が有効になっていません'
  };
  return m[c] || (e && e.message) || '処理に失敗しました';
}

/* ローカルデータの全消去（管理画面から使用） */
function wipeLocal(){ if(S.mode!=='cloud') L.wipe(); }

/* バックアップ用：ローカル保存の中身をそのまま書き出す */
function dumpLocal(){ return S.mode!=='cloud' ? L.read() : null; }
function restoreLocal(obj){
  if(S.mode==='cloud') throw new Error('クラウドモードでは使用できません');
  L.all = obj || {}; L.save();
}

return {
  state:S, init:init,
  colGet:colGet, docGet:docGet, docSet:docSet, docDel:docDel,
  signIn:signIn, signUp:signUp, signOut:signOut, resetPassword:resetPassword,
  authMessage:authMessage, wipeLocal:wipeLocal, dumpLocal:dumpLocal, restoreLocal:restoreLocal,
  newId:newId
};
})();
