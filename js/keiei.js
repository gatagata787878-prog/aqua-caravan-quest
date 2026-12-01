/* ============================================================
   AQUA CARAVAN QUEST  経営管理モジュール
   売上はGoogleスプレッドシートから読み取り専用で取り込み、
   原価・経費はアプリに登録し、利益とボーナス原資を計算します。
   既存のスキル・XP・BP・評価の仕組みには一切手を入れません。
   ============================================================ */
'use strict';

window.Keiei = (function(){
const A = window.AQQ;
const $=A.$, $$=A.$$, esc=A.esc, uid=A.uid, yen=A.yen, num=A.num, clamp=A.clamp;
const toast=A.toast, fx=A.fx, openModal=A.openModal, closeModal=A.closeModal;
const todayISO=A.todayISO;

/* ---------- 保存先 ---------- */
const P = { CASES:'cases', SYNC:'sync', EXP:'exp' };

/* ---------- 既定の設定（すべて管理画面から変更可。ハードコードしない） ---------- */
function defaults(){
  return {
    sales:{ url:'', token:'', autoMin:15, lastSyncAt:'', lastOkAt:'', lastError:'', lastMeta:null },
    map:{ id:'案件番号', date:'問い合わせ日付', owner:'担当者', customer:'お客様名',
          genre:'お客様ジャンル', pref:'都道府県', city:'市区町村', route:'問い合わせ経路',
          status:'ステータス', heldAt:'実施日', lostReason:'失注理由', plan:'受注プラン内容',
          net:'税別合計（自動計算）', gross:'売上（税込総額）',
          orderedAt:'受注日', paidAt:'入金日', paid:'入金額（税込）' },
    statusWords:{ order:'受注', lost:'失注', open:'検討中' },
    years:[{ id:'FY2026', name:'初年度 2025年12月〜2026年11月',
              start:'2025-12-01', end:'2026-11-30', target:30000000, basis:'inquiry' }],
    currentYear:'FY2026',
    expCats:[ {id:'E01',name:'生体関連費'},{id:'E02',name:'設備・機材費'},{id:'E03',name:'人件費'},
              {id:'E04',name:'交通費・宿泊費'},{id:'E05',name:'広告宣伝費'},{id:'E06',name:'展示会・イベント出展費'},
              {id:'E07',name:'制作・デザイン費'},{id:'E08',name:'消耗品費'},{id:'E09',name:'管理・システム費'},
              {id:'E10',name:'その他'} ],
    depreciationYears:5,
    pool:{ rate:15, annualCap:600000, capBasis:'bonus', burdenRate:15, minProfit:0,
           halfCapAuto:true, mode:'trial' },
    milestones:[
      { profit:4000000,  title:'STARTER',   label:'年間利益400万円' },
      { profit:6000000,  title:'VOYAGER',   label:'年間利益600万円' },
      { profit:8000000,  title:'NAVIGATOR', label:'年間利益800万円' },
      { profit:10000000, title:'CAPTAIN',   label:'年間利益1,000万円' },
      { profit:15000000, title:'ADMIRAL',   label:'年間利益1,500万円' },
      { profit:20000000, title:'LEGEND',    label:'年間利益2,000万円' }
    ],
    openToStaff:true,
    note:'経営管理上の試算であり、正式な会計帳簿ではありません。'
  };
}
function cfg(){
  const M = A.state().M;
  M.config = M.config || {};
  if(!M.config.keiei) M.config.keiei = defaults();
  const k = M.config.keiei, d = defaults();
  for(const key in d) if(k[key]===undefined) k[key]=d[key];
  return k;
}
async function saveCfg(){ await A.saveMaster('config'); }

/* ---------- 状態 ---------- */
const K = { cases:[], syncLog:[], exp:[], loaded:false, timer:null, tab:'dash', admTab:'conn' };

async function load(){
  const [cases, log, exp] = await Promise.all([
    A.colGet(P.CASES), A.colGet(P.SYNC), A.colGet(P.EXP)
  ]);
  K.cases=cases; K.syncLog=log; K.exp=exp; K.loaded=true;
}

/* ============================================================
   正規化
   ============================================================ */
function toNum(v){
  if(v==null) return null;
  const t=String(v).replace(/[,¥￥\s]/g,'');
  if(t==='') return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : null;
}
function toDate(v){
  if(!v) return null;
  const t=String(v).trim();
  let m=t.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if(m) return m[1]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[3]).slice(-2);
  m=t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m? m[0] : null;
}
function normalizeCase(raw, c){
  const g=f=>{ const h=c.map[f]; return h&&raw[h]!=null? String(raw[h]).trim() : ''; };
  const issues=[];
  const id=g('id');
  if(!id) issues.push('案件番号なし');
  const dateRaw=g('date'), date=toDate(dateRaw);
  if(dateRaw && !date) issues.push('問い合わせ日付が日付でない：'+dateRaw);
  const heldRaw=g('heldAt'), heldAt=toDate(heldRaw);
  if(heldRaw && !heldAt) issues.push('実施日が日付でない：'+heldRaw);
  const net=toNum(g('net')), gross=toNum(g('gross'));
  const st=g('status');
  const sw=c.statusWords;
  const status = st===sw.order?'order' : st===sw.lost?'lost' : st===sw.open?'open' : 'other';
  return { id:id||('row'+(raw._row||'')), rawId:id, row:raw._row||null,
    date, dateRaw, owner:g('owner'), customer:g('customer'), genre:g('genre'),
    pref:g('pref'), city:g('city'), route:g('route'),
    statusWord:st, status, heldAt, heldRaw, lostReason:g('lostReason'), plan:g('plan'),
    net:net, gross:gross,
    orderedAt:toDate(g('orderedAt')), paidAt:toDate(g('paidAt')), paid:toNum(g('paid')),
    issues };
}

/* ============================================================
   同期（読み取り専用）
   ============================================================ */
async function callSales(action){
  const c=cfg();
  if(!c.sales.url) throw new Error('売上スプレッドシートのURLが設定されていません');
  const ctl=new AbortController();
  const t=setTimeout(()=>ctl.abort(), 30000);
  try{
    const res=await fetch(c.sales.url,{
      method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'},
      body:JSON.stringify({token:c.sales.token, action:action}),
      redirect:'follow', signal:ctl.signal });
    const text=await res.text();
    let json; try{ json=JSON.parse(text); }
    catch(e){ throw new Error('想定外の応答が返りました。ウェブアプリの公開設定（アクセスできるユーザー＝全員）を確認してください。'); }
    if(!json.ok) throw new Error(json.error||'スプレッドシート側でエラーが発生しました');
    return json;
  }catch(e){
    if(e.name==='AbortError') throw new Error('スプレッドシートへの接続がタイムアウトしました');
    throw e;
  }finally{ clearTimeout(t); }
}
async function ping(){ return callSales('ping'); }

/* 同期本体。失敗しても既存データは保持する。 */
async function sync(manual){
  const c=cfg();
  const started=new Date().toISOString();
  let entry={ id:uid('sy'), at:started, by:A.state().uid||'', manual:!!manual,
    ok:false, added:0, updated:0, unchanged:0, removed:0, rows:0, error:'', warn:[] };
  try{
    const r=await callSales('sales');
    const list=(r.cases||[]).map(x=>normalizeCase(x,c));
    const before=K.cases.slice();
    const byId={}; before.forEach(x=>byId[x.id]=x);
    const seen={};
    let added=0, updated=0, unchanged=0;

    for(const n of list){
      if(seen[n.id]){ entry.warn.push('案件番号の重複：'+n.id); continue; }
      seen[n.id]=true;
      const old=byId[n.id];
      const doc=Object.assign({}, n, {syncedAt:started});
      if(!old){ await A.docSet(P.CASES+'/'+n.id, doc); added++; }
      else if(JSON.stringify(stripMeta(old))!==JSON.stringify(stripMeta(doc))){
        await A.docSet(P.CASES+'/'+n.id, doc); updated++;
      } else unchanged++;
    }
    // シートから消えた案件は削除せず印をつける（誤削除を防ぐ）
    let removed=0;
    for(const o of before){
      if(!seen[o.id] && !o.goneAt){
        await A.docSet(P.CASES+'/'+o.id, Object.assign({},o,{goneAt:started}));
        removed++;
      }
    }
    const meta=r.meta||{};
    if(meta.blankIdCount) entry.warn.push('案件番号が空欄の行：'+meta.blankIdCount+'件');
    (meta.duplicateIds||[]).forEach(d=>entry.warn.push('案件番号の重複：'+d));

    entry.ok=true; entry.added=added; entry.updated=updated;
    entry.unchanged=unchanged; entry.removed=removed; entry.rows=list.length;
    c.sales.lastOkAt=started; c.sales.lastError=''; c.sales.lastMeta=meta;
    await load();
  }catch(e){
    entry.error=e.message||String(e);
    c.sales.lastError=entry.error;
  }
  c.sales.lastSyncAt=started;
  try{ await A.docSet(P.SYNC+'/'+entry.id, entry); }catch(e){}
  try{ await saveCfg(); }catch(e){}
  K.syncLog.push(entry);
  return entry;
}
function stripMeta(o){ const x=Object.assign({},o); delete x.syncedAt; delete x.goneAt; return x; }

function startAuto(){
  const c=cfg();
  if(K.timer) clearInterval(K.timer);
  const min=Math.max(1, +c.sales.autoMin||15);
  if(!c.sales.url) return;
  K.timer=setInterval(()=>{ if(A.state().isAdmin) sync(false); }, min*60*1000);
}

/* ============================================================
   集計
   ============================================================ */
function year(id){
  const c=cfg();
  return c.years.find(y=>y.id===(id||c.currentYear)) || c.years[0] || null;
}
function inYear(cs, y){
  if(!y) return true;
  const basis=y.basis||'inquiry';
  const d = basis==='held' ? cs.heldAt : basis==='order' ? (cs.orderedAt||cs.date) : cs.date;
  if(!d) return false;
  return d>=y.start && d<=y.end;
}
function liveCases(){ return K.cases.filter(c=>!c.goneAt); }

function sales(yid){
  const y=year(yid), today=todayISO();
  const all=liveCases().filter(c=>inYear(c,y));
  const ord=all.filter(c=>c.status==='order');
  const lost=all.filter(c=>c.status==='lost');
  const open=all.filter(c=>c.status==='open');
  const sum=(L,f)=>L.reduce((a,b)=>a+(+b[f]||0),0);

  const held=ord.filter(c=>c.heldAt && c.heldAt<=today);
  const future=ord.filter(c=>c.heldAt && c.heldAt>today);
  const undated=ord.filter(c=>!c.heldAt);
  const paid=ord.filter(c=>c.paid!=null);

  return {
    year:y, all, ord, lost, open, held, future, undated,
    inquiries:all.length, orders:ord.length, lostN:lost.length, openN:open.length,
    orderNet:sum(ord,'net'), orderGross:sum(ord,'gross'),
    heldNet:sum(held,'net'), heldN:held.length,
    futureNet:sum(future,'net'), futureN:future.length,
    undatedNet:sum(undated,'net'), undatedN:undated.length,
    openNet:sum(open,'net'),
    paidGross:sum(paid,'paid'), paidN:paid.length, hasPaid:paid.length>0,
    winRate: (ord.length+lost.length)? ord.length/(ord.length+lost.length)*100 : null,
    winRateAll: all.length? ord.length/all.length*100 : null,
    avgNet: ord.length? sum(ord,'net')/ord.length : 0,
    target: +((y&&y.target)||0),
    achieve: (y&&y.target)? sum(ord,'net')/y.target*100 : null
  };
}

/* 経費 */
function expOf(yid, approvedOnly){
  const y=year(yid);
  return K.exp.filter(e=>{
    if(e.status==='void') return false;
    if(approvedOnly && e.status!=='approved') return false;
    const d=e.occurredAt||e.paidAt;
    return d && y && d>=y.start && d<=y.end;
  });
}
function expSum(list, kind){
  return list.filter(e=>!kind||e.kind===kind).reduce((a,b)=>a+(+b.net||0),0);
}
/* 設備投資は耐用年数で割って当期分だけ計上 */
function depreciation(list){
  const c=cfg(), yrs=Math.max(1,+c.depreciationYears||5);
  return list.filter(e=>e.kind==='capex').reduce((a,b)=>a+(+b.net||0)/yrs,0);
}
function costs(yid, approvedOnly){
  const list=expOf(yid, approvedOnly);
  const variable=expSum(list,'variable');
  const fixed=expSum(list,'fixed');
  const dep=depreciation(list);
  const capex=expSum(list,'capex');
  const cash=expSum(list,'cash');
  return { list, variable, fixed, dep, capex, cash,
    total: variable+fixed+dep,
    byCat: catBreak(list) };
}
function catBreak(list){
  const c=cfg(), out={};
  c.expCats.forEach(x=>out[x.id]={name:x.name, net:0, n:0});
  list.forEach(e=>{
    if(e.kind==='cash') return;
    const k=out[e.catId]||(out[e.catId]={name:e.catId||'未分類',net:0,n:0});
    k.net+=(e.kind==='capex'? (+e.net||0)/Math.max(1,+c.depreciationYears||5) : (+e.net||0));
    k.n++;
  });
  return out;
}

/* 利益 */
function profit(yid, approvedOnly){
  const s=sales(yid), k=costs(yid, approvedOnly);
  const rev=s.heldNet;
  const op=rev - k.total;
  return { sales:s, cost:k, revenue:rev, profit:op,
    rate: rev>0? op/rev*100 : null,
    hasRevenue: rev>0 };
}

/* ボーナス原資 */
function pool(yid){
  const c=cfg(), p=c.pool;
  const approved=profit(yid,true), estimate=profit(yid,false);
  const calc=v=>{
    if(v<=0) return 0;
    if(p.minProfit && v<+p.minProfit) return 0;
    return Math.floor(v*(+p.rate||0)/100);
  };
  const rawA=calc(approved.profit), rawE=calc(estimate.profit);
  const cap=+p.annualCap||0;
  const burden=(+p.burdenRate||0)/100;
  const capForBonus = p.capBasis==='company' && cap? Math.floor(cap/(1+burden)) : cap;
  const apply=v=> capForBonus? Math.min(v, capForBonus) : v;
  return {
    rate:+p.rate||0, cap, capBasis:p.capBasis, burdenRate:+p.burdenRate||0,
    capForBonus,
    approvedProfit:approved.profit, estimateProfit:estimate.profit,
    rawApproved:rawA, rawEstimate:rawE,
    amountApproved:apply(rawA), amountEstimate:apply(rawE),
    capped: capForBonus>0 && rawA>capForBonus,
    mode:p.mode||'trial'
  };
}

/* 既に確定済みの支給額 */
async function paidOut(yid){
  try{
    const rows=await A.colGet('payroll');
    const y=year(yid);
    const inY=rows.filter(r=>r.confirmedAt && y && r.confirmedAt.slice(0,10)>=y.start && r.confirmedAt.slice(0,10)<=y.end);
    const total=inY.reduce((a,b)=>a+(+b.amount||0),0);
    return { rows:inY, total };
  }catch(e){ return { rows:[], total:0 }; }
}

/* マイルストーン */
function milestones(yid){
  const c=cfg(), pf=profit(yid,true).profit;
  const rate=(+c.pool.rate||0)/100;
  const list=(c.milestones||[]).slice().sort((a,b)=>a.profit-b.profit);
  let cur=null, next=null;
  list.forEach(m=>{ if(pf>=m.profit) cur=m; else if(!next) next=m; });
  return { profit:pf, list:list.map(m=>({ ...m, reached:pf>=m.profit,
    reward:Math.floor(m.profit*rate) })), cur, next,
    toNext: next? next.profit-pf : 0,
    nextPct: next? clamp(pf/next.profit*100,0,100) : 100 };
}

/* ============================================================
   画面：経営ダッシュボード（全スタッフ）
   ============================================================ */
const SUB=[['dash','経営サマリー'],['exp','経費'],['quest','チームクエスト']];

function view(el){
  const c=cfg();
  if(!c.openToStaff && !A.state().isAdmin){
    el.innerHTML='<div class="card"><div class="empty">経営数値の公開はまだ有効になっていません。管理者にご確認ください。</div></div>';
    return;
  }
  el.innerHTML='<div class="subnav">'+SUB.map(([k,n])=>
    '<button data-kt="'+k+'" class="'+(K.tab===k?'on':'')+'">'+n+'</button>').join('')+
    '</div><div id="kbody"></div>';
  $$('[data-kt]').forEach(b=>b.onclick=()=>{K.tab=b.dataset.kt;view(el);});
  const body=$('#kbody');
  if(K.tab==='exp') return viewExp(body);
  if(K.tab==='quest') return viewQuest(body);
  viewDash(body);
}

function money(n){ return yen(Math.round(n||0)); }
function man(n){ return (Math.round((n||0)/10000)).toLocaleString('ja-JP')+'万円'; }
function bar(pct,color){
  return '<div class="meter" style="height:10px"><i style="width:'+clamp(pct||0,0,100)+'%;'+
    (color?'background:'+color:'')+'"></i></div>';
}
function syncLine(){
  const c=cfg();
  if(!c.sales.url) return '<div class="tiny">売上スプレッドシートが未接続です。</div>';
  const t=c.sales.lastOkAt? c.sales.lastOkAt.slice(0,16).replace('T',' ') : 'まだ同期していません';
  const err=c.sales.lastError;
  return '<div class="tiny">最終同期 '+esc(t)+
    (err?' ／ <span style="color:#fca5a5">直近の同期に失敗：'+esc(err)+'（表示は前回の取得データ）</span>':'')+'</div>';
}

function viewDash(el){
  const c=cfg(), y=year(), s=sales(), pf=profit(null,true), pe=profit(null,false);
  const pl=pool(), ms=milestones();
  const ys=c.years;
  el.innerHTML=
  '<div class="card gmhero"><div class="hd"><div><div class="eyebrow">BUSINESS</div>'+
    '<h2>'+esc(y?y.name:'事業年度が未設定')+'</h2></div>'+
    '<div class="spacer" style="flex:1"></div>'+
    (ys.length>1?'<select id="kyear" style="max-width:190px">'+ys.map(x=>
      '<option value="'+esc(x.id)+'"'+(x.id===c.currentYear?' selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select>':'')+
  '</div>'+
  /* 1. 売上目標と達成率 */
  '<div class="tiny" style="margin-top:4px">年間売上目標</div>'+
  '<div class="row" style="align-items:flex-end"><div class="bigmoney" style="font-size:30px">'+money(s.orderNet)+'</div>'+
    '<div class="tiny" style="flex:1">／ 目標 '+money(s.target)+'（税別）</div>'+
    '<b style="font-size:20px;color:var(--gold)">'+(s.achieve!=null?s.achieve.toFixed(1)+'％':'—')+'</b></div>'+
  bar(s.achieve||0)+
  '<div class="hstats" style="grid-template-columns:repeat(4,1fr);margin-top:14px">'+
    '<div class="hstat"><div class="k">問い合わせ</div><div class="v">'+s.inquiries+'</div><div class="u">件</div></div>'+
    '<div class="hstat"><div class="k">受注</div><div class="v">'+s.orders+'</div><div class="u">件</div></div>'+
    '<div class="hstat"><div class="k">成約率</div><div class="v">'+(s.winRate!=null?s.winRate.toFixed(1):'—')+'</div><div class="u">％</div></div>'+
    '<div class="hstat"><div class="k">平均単価</div><div class="v">'+(s.orders?Math.round(s.avgNet/1000):0)+'</div><div class="u">千円</div></div>'+
  '</div>'+syncLine()+'</div>'+

  /* 2. 売上の内訳 */
  '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">SALES</div><h2>売上の内訳</h2></div></div>'+
  kv('受注売上（税別）', money(s.orderNet), s.orders+'件')+
  kv('　うち実施済み', money(s.heldNet), s.heldN+'件')+
  kv('　うち実施予定', money(s.futureNet), s.futureN+'件')+
  (s.undatedN? '<div class="kv"><span style="color:#fcd34d">　うち実施日が未入力</span>'+
    '<b style="color:#fcd34d">'+money(s.undatedNet)+'（'+s.undatedN+'件）</b></div>':'')+
  kv('入金済み（税込）', s.hasPaid? money(s.paidGross) : '未集計', s.hasPaid? s.paidN+'件' : '入金列なし')+
  kv('検討中パイプライン', money(s.openNet), s.openN+'件')+
  (s.undatedN?'<div class="tiny" style="margin-top:8px;color:#fcd34d">実施日が未入力の案件は、実施売上にも受注残にも入れていません。'+
    'スプレッドシートの実施日を埋めると自動で振り分けられます。</div>':'')+
  '</div>'+

  /* 3-4. 原価と利益 */
  '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">COST &amp; PROFIT</div>'+
    '<h2>原価・経費と事業利益</h2></div></div>'+
  kv('案件変動費', money(pf.cost.variable))+
  kv('事業固定費', money(pf.cost.fixed))+
  kv('減価償却費（設備投資 ÷ '+(cfg().depreciationYears)+'年）', money(pf.cost.dep))+
  '<div class="kv"><span><b>原価・経費 合計</b></span><b>'+money(pf.cost.total)+'</b></div>'+
  '<div class="row" style="margin-top:13px;align-items:flex-end">'+
    '<div style="flex:1"><div class="tiny">事業管理利益（承認済み経費のみ）</div>'+
    '<div class="bigmoney" style="font-size:28px;'+(pf.profit<0?'background:linear-gradient(180deg,#fca5a5,#f87171);-webkit-background-clip:text;background-clip:text':'')+'">'+money(pf.profit)+'</div></div>'+
    '<div style="text-align:right"><div class="tiny">利益率</div>'+
    '<b style="font-size:22px">'+(pf.rate!=null?pf.rate.toFixed(1)+'％':'対象外')+'</b></div></div>'+
  (Math.round(pe.profit)!==Math.round(pf.profit)?
    '<div class="kv" style="margin-top:8px"><span>未承認の経費を含めた見込み</span><b>'+money(pe.profit)+'</b></div>':'')+
  (!pf.hasRevenue?'<div class="tiny" style="margin-top:8px">実施売上がゼロのため利益率は算出していません。</div>':'')+
  '<div class="tiny" style="margin-top:8px">'+esc(cfg().note)+'</div></div>'+

  /* 5. ボーナス原資 */
  '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">REWARD POOL</div>'+
    '<h2>ボーナス原資の見込み</h2></div>'+
    '<div class="spacer" style="flex:1"></div>'+
    '<span class="modetag'+(pl.mode==='official'?' official':'')+'">'+(pl.mode==='official'?'正式':'試験')+'</span></div>'+
  kv('利益還元率', pl.rate+'％')+
  kv('計算値（利益 × 還元率）', money(pl.rawApproved))+
  kv('年間上限', pl.cap? money(pl.cap)+(pl.capBasis==='company'?'（会社負担総額）':'（賞与総額）') : '設定なし')+
  (pl.capBasis==='company'&&pl.cap? kv('　上限を賞与総額に換算', money(pl.capForBonus)+'（会社負担率'+pl.burdenRate+'％）'):'')+
  '<div class="row" style="margin-top:12px;align-items:flex-end"><div style="flex:1">'+
    '<div class="tiny">採用される原資</div><div class="bigmoney">'+money(pl.amountApproved)+'</div></div>'+
    (pl.capped?'<span class="pill warn">上限により頭打ち</span>':'')+'</div>'+
  (pl.amountApproved===0?'<div class="tiny" style="margin-top:8px">'+
    (pl.approvedProfit<=0?'利益がゼロ以下のため、業績連動分の原資はゼロです。':'条件を満たしていません。')+'</div>':'')+
  '<div class="tiny" style="margin-top:8px">確定した金額ではありません。支給には会社の正式承認が必要です。</div></div>'+

  /* 6. 次のマイルストーン */
  msCard(ms)+
  /* 7. 月別推移 */
  monthCard(s)+
  /* 経路・ジャンル */
  breakCard(s);

  const ky=$('#kyear');
  if(ky) ky.onchange=async e=>{ cfg().currentYear=e.target.value; await saveCfg(); view($('#view')); };
}
function kv(k,v,sub){
  return '<div class="kv"><span>'+esc(k)+(sub?' <span class="tiny">'+esc(sub)+'</span>':'')+'</span><b>'+v+'</b></div>';
}
function msCard(ms){
  return '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">MILESTONE</div>'+
   '<h2>次の経営マイルストーン</h2></div></div>'+
   (ms.next?
     '<div class="row"><div style="flex:1"><b style="font-size:15px">'+esc(ms.next.title)+'</b>'+
     '<div class="tiny">'+esc(ms.next.label)+'　到達で原資 '+money(ms.next.reward)+'</div></div>'+
     '<b style="color:var(--gold)">あと '+man(ms.toNext)+'</b></div>'+
     bar(ms.nextPct)
    : '<div class="muted">すべてのマイルストーンに到達しています。</div>')+
   '<div class="row" style="margin-top:12px;gap:6px;flex-wrap:wrap">'+ms.list.map(m=>
     '<span class="pill'+(m.reached?' gold':'')+'">'+esc(m.title)+'　'+man(m.profit)+'</span>').join('')+'</div>'+
   '<div class="tiny" style="margin-top:8px">原資は累計です。マイルストーンごとに重ねて支給するものではありません。'+
   '原価削減のために安全・生体の健康・接客品質を犠牲にすることは認めません（SIX KEYS の順序は経営判断にも適用します）。</div></div>';
}
function monthCard(s){
  const by={}, y=s.year;
  if(!y) return '';
  let d=new Date(y.start+'T00:00:00');
  const end=new Date(y.end+'T00:00:00');
  while(d<=end){ by[d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)]={net:0,n:0}; d.setMonth(d.getMonth()+1); }
  const basis=(y.basis||'inquiry');
  s.ord.forEach(c=>{
    const dt = basis==='held'? c.heldAt : (basis==='order'? (c.orderedAt||c.date) : c.date);
    if(!dt) return; const k=dt.slice(0,7);
    if(by[k]){ by[k].net+=(+c.net||0); by[k].n++; }
  });
  const keys=Object.keys(by);
  const max=Math.max(1,...keys.map(k=>by[k].net));
  let acc=0;
  const rows=keys.map(k=>{ acc+=by[k].net; return {k,v:by[k].net,n:by[k].n,acc}; });
  return '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">MONTHLY</div>'+
   '<h2>月別の受注売上</h2></div></div>'+
   '<div class="mbars">'+rows.map(r=>
     '<div class="mb2" title="'+r.k+' '+money(r.v)+'">'+
     '<i style="height:'+Math.round(r.v/max*100)+'%"></i>'+
     '<span>'+r.k.slice(5)+'</span></div>').join('')+'</div>'+
   '<div class="tiny" style="margin-top:8px">集計基準：'+
   ({inquiry:'問い合わせ月',held:'実施月',order:'受注月'}[basis])+
   '　／　累計 '+money(acc)+(s.target?'　目標まで '+money(Math.max(0,s.target-acc)):'')+'</div></div>';
}
function breakCard(s){
  const g=(f)=>{ const m={}; s.ord.forEach(c=>{const k=c[f]||'未設定'; m[k]=(m[k]||0)+(+c.net||0);});
    return Object.entries(m).sort((a,b)=>b[1]-a[1]); };
  const tbl=(title,rows)=>{ const t=rows.reduce((a,b)=>a+b[1],0)||1;
    return '<div class="card tight" style="margin-top:10px"><div class="eyebrow">'+title+'</div>'+
      rows.slice(0,8).map(([k,v])=>'<div class="bfield"><div class="lb">'+esc(k)+
        '<em>'+money(v)+'</em>'+bar(v/t*100)+'</div><b style="font-size:12px">'+Math.round(v/t*100)+'%</b></div>').join('')+
      '</div>'; };
  return '<div class="grid g2" style="margin-top:12px">'+
    tbl('顧客ジャンル別', g('genre'))+tbl('集客経路別', g('route'))+'</div>'+
    '<div class="grid g2" style="margin-top:12px">'+
    tbl('プラン別', g('plan'))+tbl('担当者別', g('owner'))+'</div>';
}

/* ============================================================
   画面：経費
   ============================================================ */
const KINDS=[['variable','案件変動費'],['fixed','事業固定費'],['capex','設備投資'],['cash','資金支出のみ']];
const KIND_HELP={ variable:'その案件の実施月に全額を利益計算へ', fixed:'発生月に全額を利益計算へ',
  capex:'耐用年数で割って毎月すこしずつ計上', cash:'利益計算には入れない（資金繰りの記録）' };
const ST=[['draft','下書き'],['pending','承認待ち'],['approved','承認済み'],['rejected','差し戻し'],['void','取消']];
const stName=s=>(ST.find(x=>x[0]===s)||['','—'])[1];
function stPill(s){
  const m={approved:'ok',pending:'warn',rejected:'bad',void:'',draft:''};
  return '<span class="pill '+(m[s]||'')+'">'+stName(s)+'</span>';
}
function viewExp(el){
  const st=A.state(), me=st.my, isAdmin=st.isAdmin;
  const mine=K.exp.filter(e=>isAdmin||e.by===(me&&me.id)).sort((a,b)=>(b.occurredAt||'').localeCompare(a.occurredAt||''));
  const y=year(), c=costs(null,true);
  el.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">EXPENSE</div><h2>原価・経費の登録</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">現場で使ったお金をその場で記録します。レシートの写真も添付できます。'+
   '承認された経費だけが正式な利益計算に反映されます。</div>'+
   '<button class="btn pri" id="expnew" style="width:100%;margin-top:11px"'+(me?'':' disabled')+'>経費を登録する</button>'+
   (me?'':'<div class="tiny" style="margin-top:7px">スタッフ登録が済むと登録できます。</div>')+
   '</div>'+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">THIS YEAR</div>'+
     '<h2>'+esc(y?y.name:'')+' の経費（承認済み）</h2></div></div>'+
   Object.values(c.byCat).filter(x=>x.n).sort((a,b)=>b.net-a.net).map(x=>
     '<div class="bfield"><div class="lb">'+esc(x.name)+'<em>'+x.n+'件</em>'+
     bar(x.net/Math.max(1,c.total)*100)+'</div><b style="font-size:12.5px">'+money(x.net)+'</b></div>').join('')+
   (Object.values(c.byCat).every(x=>!x.n)?'<div class="empty">まだ承認済みの経費がありません</div>':
     '<div class="kv" style="margin-top:8px"><span><b>合計（利益計算に入る分）</b></span><b>'+money(c.total)+'</b></div>')+
   (c.cash?'<div class="kv"><span>資金支出のみ（利益計算外）</span><b>'+money(c.cash)+'</b></div>':'')+
   '</div>'+
   '<div class="sect">'+(isAdmin?'すべての経費':'自分が登録した経費')+'</div>'+
   (mine.length?'<div class="card"><div class="scroll"><table>'+
     '<tr><th>発生日</th><th>分類</th><th>内容</th><th>区分</th><th style="text-align:right">税別</th><th>状態</th></tr>'+
     mine.slice(0,60).map(e=>'<tr style="cursor:pointer" data-exp="'+esc(e.id)+'">'+
       '<td>'+esc(e.occurredAt||'')+'</td><td>'+esc(catName(e.catId))+'</td>'+
       '<td>'+esc((e.item||'').slice(0,22))+(e.photo?' 📎':'')+'</td>'+
       '<td class="tiny">'+esc((KINDS.find(k=>k[0]===e.kind)||['','']) [1])+'</td>'+
       '<td style="text-align:right">'+money(e.net)+'</td><td>'+stPill(e.status)+'</td></tr>').join('')+
     '</table></div></div>':'<div class="card"><div class="empty">まだ登録がありません</div></div>');
  const nb=$('#expnew'); if(nb) nb.onclick=()=>editExp(null);
  $$('[data-exp]').forEach(t=>t.onclick=()=>editExp(K.exp.find(x=>x.id===t.dataset.exp)));
}
function catName(id){ const c=cfg().expCats.find(x=>x.id===id); return c?c.name:(id||'未分類'); }

function editExp(e){
  const st=A.state(), isNew=!e, isAdmin=st.isAdmin, me=st.my;
  const c=cfg();
  e = e? JSON.parse(JSON.stringify(e)) : { id:uid('ex'), occurredAt:todayISO(), paidAt:'',
    by:(me&&me.id)||'', byUid:st.uid||'', byName:(me&&me.name)||'', catId:(c.expCats[0]||{}).id||'',
    item:'', vendor:'', net:0, tax:0, gross:0, caseId:'', dept:'移動水族館',
    kind:'variable', shared:false, photo:'', note:'', status:'draft',
    approvedBy:'', approvedAt:'', history:[], createdAt:new Date().toISOString() };
  const own = me && e.by===me.id;
  const ro = !own && !isAdmin;
  const locked = e.status==='approved' && !isAdmin;
  const dis = (ro||locked)?' disabled':'';
  const openCases=liveCases().filter(x=>x.status==='order').slice().sort((a,b)=>(b.date||'').localeCompare(a.date||''));

  const body=
   '<div class="grid g2"><div class="fld"><label class="fl">発生日</label>'+
     '<input type="date" id="x_occ" value="'+esc(e.occurredAt||'')+'"'+dis+'></div>'+
   '<div class="fld"><label class="fl">支払日（任意）</label>'+
     '<input type="date" id="x_pay" value="'+esc(e.paidAt||'')+'"'+dis+'></div></div>'+
   '<div class="fld"><label class="fl">経費分類</label><select id="x_cat"'+dis+'>'+
     c.expCats.map(x=>'<option value="'+esc(x.id)+'"'+(e.catId===x.id?' selected':'')+'>'+esc(x.name)+'</option>').join('')+
     '</select></div>'+
   '<div class="fld"><label class="fl">購入内容</label>'+
     '<input type="text" id="x_item" value="'+esc(e.item||'')+'" placeholder="例：ヒトデ・ウニ 追加分"'+dis+'></div>'+
   '<div class="fld"><label class="fl">購入先</label>'+
     '<input type="text" id="x_ven" value="'+esc(e.vendor||'')+'" placeholder="例：〇〇水産"'+dis+'></div>'+
   '<div class="grid g3"><div class="fld"><label class="fl">税別金額</label>'+
     '<input type="number" id="x_net" value="'+(+e.net||0)+'"'+dis+'></div>'+
   '<div class="fld"><label class="fl">消費税</label><input type="number" id="x_tax" value="'+(+e.tax||0)+'"'+dis+'></div>'+
   '<div class="fld"><label class="fl">税込</label><input type="number" id="x_gro" value="'+(+e.gross||0)+'"'+dis+'></div></div>'+
   '<div class="tiny" style="margin-top:-6px;margin-bottom:10px">税別を入れると税込を自動計算します（10％）。軽減税率などは手で直してください。</div>'+
   '<div class="fld"><label class="fl">費用区分</label><select id="x_kind"'+dis+'>'+
     KINDS.map(([v,n])=>'<option value="'+v+'"'+(e.kind===v?' selected':'')+'>'+n+'</option>').join('')+
     '</select><div class="tiny" id="x_kindhelp">'+esc(KIND_HELP[e.kind]||'')+'</div></div>'+
   '<div class="fld"><label class="fl">対象案件（案件変動費のとき）</label><select id="x_case"'+dis+'>'+
     '<option value="">共通経費（案件に紐づけない）</option>'+
     openCases.map(x=>'<option value="'+esc(x.id)+'"'+(e.caseId===x.id?' selected':'')+'>'+
       esc(x.id+'　'+(x.customer||'').slice(0,24))+'</option>').join('')+'</select></div>'+
   '<div class="fld"><label class="fl">備考</label><textarea id="x_note"'+dis+'>'+esc(e.note||'')+'</textarea></div>'+
   '<div class="fld"><label class="fl">領収書・レシート</label>'+
     (e.photo?'<img src="'+esc(e.photo)+'" style="max-width:100%;border-radius:10px;border:1px solid var(--line)">':'')+
     ((ro||locked)?'':'<input type="file" id="x_photo" accept="image/*" capture="environment" style="margin-top:8px">')+
     '<div class="tiny">写真は縮小して保存します。読み取りは行いません（金額はご自身で入力してください）。</div></div>'+
   '<div class="kv"><span>登録者</span><b>'+esc(e.byName||'')+'</b></div>'+
   '<div class="kv"><span>状態</span><b>'+stName(e.status)+(e.approvedAt?'（'+esc(e.approvedAt.slice(0,10))+'）':'')+'</b></div>'+
   ((ro||locked)?'':
     '<div class="row" style="margin-top:13px">'+
     '<button class="btn" id="x_draft">下書き保存</button>'+
     '<button class="btn pri" id="x_send" style="flex:1">承認に出す</button></div>')+
   (isAdmin?'<div class="card tight" style="margin-top:12px;border-color:rgba(245,192,74,.35)">'+
     '<div class="eyebrow">評価者・管理者</div>'+
     '<div class="row" style="margin-top:8px"><button class="btn sm pri" id="x_ok">承認する</button>'+
     '<button class="btn sm danger" id="x_ng">差し戻す</button>'+
     '<button class="btn sm" id="x_void">取消にする</button></div></div>':'')+
   (isNew?'':'<div class="tiny" style="margin-top:10px">経費ID '+esc(e.id)+'</div>');

  openModal(isNew?'NEW EXPENSE':'EXPENSE', isNew?'経費を登録':(e.item||'経費'), body, root=>{
    const g=id=>$('#'+id,root);
    const sync=()=>{ const n=+g('x_net').value||0; if(!e._taxTouched) g('x_tax').value=Math.round(n*0.1);
      g('x_gro').value=(+g('x_net').value||0)+(+g('x_tax').value||0); };
    if(g('x_net')) g('x_net').oninput=sync;
    if(g('x_tax')) g('x_tax').oninput=()=>{ e._taxTouched=true;
      g('x_gro').value=(+g('x_net').value||0)+(+g('x_tax').value||0); };
    if(g('x_kind')) g('x_kind').onchange=ev=>{ g('x_kindhelp').textContent=KIND_HELP[ev.target.value]||''; };
    const ph=g('x_photo');
    if(ph) ph.onchange=ev=>{
      const f=ev.target.files[0]; if(!f) return;
      shrink(f).then(d=>{ e.photo=d; toast('写真を添付しました','ok'); })
        .catch(()=>toast('写真を読み込めませんでした','bad'));
    };
    const read=()=>{
      e.occurredAt=g('x_occ').value; e.paidAt=g('x_pay').value; e.catId=g('x_cat').value;
      e.item=g('x_item').value.trim(); e.vendor=g('x_ven').value.trim();
      e.net=+g('x_net').value||0; e.tax=+g('x_tax').value||0; e.gross=+g('x_gro').value||0;
      e.kind=g('x_kind').value; e.caseId=g('x_case').value; e.shared=!e.caseId;
      e.note=g('x_note').value; delete e._taxTouched;
    };
    const dup=()=>K.exp.find(x=>x.id!==e.id && x.status!=='void' &&
      x.occurredAt===e.occurredAt && (+x.net||0)===(+e.net||0) && (x.vendor||'')===(e.vendor||''));
    const save=async(status)=>{
      read();
      if(!e.item) return toast('購入内容を入力してください','bad');
      if(!e.net) return toast('税別金額を入力してください','bad');
      if(e.kind==='variable' && !e.caseId)
        if(!confirm('案件変動費ですが対象案件が選ばれていません。共通経費として登録しますか？')) return;
      const d=dup();
      if(d && status!=='draft' && !confirm('同じ日付・金額・購入先の経費がすでにあります（'+esc(d.item)+'）。それでも登録しますか？')) return;
      e.status=status;
      e.history=(e.history||[]).concat([{at:new Date().toISOString(),by:A.state().uid,to:status}]);
      try{
        await A.docSet(P.EXP+'/'+e.id, e);
        const i=K.exp.findIndex(x=>x.id===e.id); if(i>=0) K.exp[i]=e; else K.exp.push(e);
        await A.audit('expense', e.id, status+'：'+e.item+' '+money(e.net));
        closeModal(); toast(status==='draft'?'下書き保存しました':'承認に出しました','ok'); A.render();
      }catch(err){ toast('保存に失敗しました：'+err.message,'bad'); }
    };
    if(g('x_draft')) g('x_draft').onclick=()=>save('draft');
    if(g('x_send'))  g('x_send').onclick=()=>save('pending');
    const decide=async(status,msg)=>{
      e.status=status; e.approvedBy=A.state().uid; e.approvedAt=new Date().toISOString();
      e.history=(e.history||[]).concat([{at:e.approvedAt,by:e.approvedBy,to:status}]);
      await A.docSet(P.EXP+'/'+e.id, e);
      const i=K.exp.findIndex(x=>x.id===e.id); if(i>=0) K.exp[i]=e; else K.exp.push(e);
      await A.audit('expense', e.id, status);
      closeModal(); toast(msg,'ok'); A.render();
    };
    if(g('x_ok'))   g('x_ok').onclick=()=>decide('approved','承認しました');
    if(g('x_ng'))   g('x_ng').onclick=()=>decide('rejected','差し戻しました');
    if(g('x_void')) g('x_void').onclick=()=>{ if(confirm('この経費を取消にします。よろしいですか？')) decide('void','取消にしました'); };
  });
}
function shrink(file){
  return new Promise((res,rej)=>{
    const fr=new FileReader();
    fr.onload=()=>{ const img=new Image();
      img.onload=()=>{ const max=900, sc=Math.min(1,max/Math.max(img.width,img.height));
        const cv=document.createElement('canvas');
        cv.width=Math.round(img.width*sc); cv.height=Math.round(img.height*sc);
        cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
        res(cv.toDataURL('image/jpeg',0.6)); };
      img.onerror=rej; img.src=fr.result; };
    fr.onerror=rej; fr.readAsDataURL(file);
  });
}

/* ============================================================
   画面：チームクエスト
   ============================================================ */
function viewQuest(el){
  const s=sales(), ms=milestones(), pl=pool(), y=year();
  const st=A.state();
  const staff=st.staff.filter(x=>x.active!==false);
  el.innerHTML=
   '<div class="card gmhero"><div class="hd"><div><div class="eyebrow">MAIN QUEST</div>'+
     '<h2>年間売上 '+man(s.target)+'</h2></div></div>'+
   '<div class="row" style="align-items:flex-end"><div class="bigmoney" style="font-size:30px">'+
     (s.achieve!=null?s.achieve.toFixed(1):'—')+'<span style="font-size:15px">％</span></div>'+
     '<div class="tiny" style="flex:1">'+money(s.orderNet)+' / '+money(s.target)+'</div>'+
     '<b class="tiny">あと '+money(Math.max(0,s.target-s.orderNet))+'</b></div>'+
   bar(s.achieve||0)+
   '<div class="tiny" style="margin-top:9px">'+esc(y?y.name:'')+'　全員で追いかける目標です。'+
   '受注が増えれば利益が増え、利益が増えればボーナス原資が増えます。</div></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">PROFIT MILESTONE</div>'+
     '<h2>利益マイルストーン</h2></div></div>'+
   '<div class="steps">'+ms.list.map(m=>
     '<div class="stp'+(m.reached?' on':'')+'"><div class="n">'+(m.reached?'✓':'')+'</div>'+
     '<div class="b"><b>'+esc(m.title)+'</b><div class="tiny">'+esc(m.label)+'</div></div>'+
     '<span class="pill'+(m.reached?' gold':'')+'">原資 '+man(m.reward)+'</span></div>').join('')+'</div>'+
   '<div class="row" style="margin-top:6px"><div class="tiny" style="flex:1">現在の事業利益</div>'+
   '<b style="color:var(--gold)">'+money(ms.profit)+'</b></div>'+
   (pl.cap?'<div class="tiny" style="margin-top:8px">年間上限 '+money(pl.cap)+
     ' が設定されているため、マイルストーンに到達しても原資はこの額で頭打ちになります。</div>':'')+
   '</div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">PARTY</div>'+
     '<h2>今期の全員の積み上げ</h2></div></div>'+
   (staff.length?'<div class="scroll"><table><tr><th>スタッフ</th><th>Lv</th><th>認定</th><th>今期BP</th></tr>'+
     staff.map(x=>{ const per=A.curPeriod();
       return '<tr><td><b>'+esc(x.name)+'</b></td><td>'+A.lvFromXP(A.xpOf(x.id)).lv+'</td>'+
       '<td>'+A.certifiedCount(x.id,3)+'</td><td>'+num(per?A.bpOf(x.id,per.id):0)+'</td></tr>';}).join('')+
     '</table></div>':'<div class="empty">スタッフが登録されていません</div>')+
   '<div class="tiny" style="margin-top:8px">個人の賞与額はここには出しません。自分の試算はマイページで確認できます。</div></div>';
}

/* ============================================================
   画面：管理者（経営管理）
   ============================================================ */
const ATAB=[['conn','売上連携'],['sync','同期状況'],['approve','経費承認'],
            ['case','案件別採算'],['year','年度'],['pool','原資設定'],['cat','経費分類']];
function admin(el){
  el.innerHTML='<div class="subnav">'+ATAB.map(([k,n])=>{
    const b=(k==='approve'&&pendingExp())?' ('+pendingExp()+')':'';
    return '<button data-ka="'+k+'" class="'+(K.admTab===k?'on':'')+'">'+n+b+'</button>';}).join('')+
    '</div><div id="kab"></div>';
  $$('[data-ka]').forEach(b=>b.onclick=()=>{K.admTab=b.dataset.ka;admin(el);});
  ({conn:admConn,sync:admSync,approve:admApprove,case:admCase,year:admYear,pool:admPool,cat:admCat}
    [K.admTab]||admConn)($('#kab'));
}
function pendingExp(){ return K.exp.filter(e=>e.status==='pending').length; }

function admConn(h){
  const c=cfg();
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">SALES SHEET</div><h2>売上スプレッドシート連携</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">既存の「_移動水族館_問い合わせ管理_Googleスプレッドシート用」から、案件情報を'+
   '<b>読み取り専用</b>で取り込みます。アプリ側からシートを書き換えることはありません。</div>'+
   '<div class="fld" style="margin-top:12px"><label class="fl">ウェブアプリのURL（SalesSync.gs をデプロイしたもの）</label>'+
     '<input type="text" id="s_url" value="'+esc(c.sales.url)+'" placeholder="https://script.google.com/macros/s/…/exec"></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">合言葉</label>'+
     '<input type="text" id="s_tok" value="'+esc(c.sales.token)+'"></div>'+
   '<div class="fld"><label class="fl">自動同期の間隔（分）</label>'+
     '<input type="number" id="s_min" value="'+(+c.sales.autoMin||15)+'"></div></div>'+
   '<div class="row"><button class="btn pri" id="s_save">保存する</button>'+
     '<button class="btn" id="s_test">接続テスト</button>'+
     '<button class="btn gold" id="s_sync">いま同期する</button></div>'+
   '<div id="s_info" class="tiny" style="margin-top:10px"></div>'+
   '<div class="tiny" style="margin-top:10px">設定手順は配布フォルダの <b>gas/SalesSync.gs</b> の冒頭、または README の第6章にあります。'+
   '電話番号・メールアドレス・問い合わせ本文などの個人情報は、スクリプト側でアプリに渡さない設定になっています。</div></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">FIELD MAPPING</div>'+
     '<h2>項目マッピング</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">列の位置ではなく、ヘッダー名で対応づけます。シートの列名を変えたときはここを直してください。</div>'+
   '<div class="scroll" style="margin-top:10px"><table><tr><th>アプリ側</th><th>シートのヘッダー名</th></tr>'+
   [['id','案件番号（一意キー）'],['date','問い合わせ日付'],['orderedAt','受注日'],['heldAt','実施日'],
    ['owner','担当者'],['customer','お客様名'],['genre','お客様ジャンル'],['pref','都道府県'],['city','市区町村'],
    ['route','問い合わせ経路'],['status','ステータス'],['lostReason','失注理由'],['plan','受注プラン内容'],
    ['net','税別合計'],['gross','税込総額'],['paidAt','入金日'],['paid','入金額']].map(([k,n])=>
     '<tr><td>'+esc(n)+'</td><td><input type="text" data-map="'+k+'" value="'+esc(c.map[k]||'')+'" style="min-width:200px"></td></tr>').join('')+
   '</table></div>'+
   '<div class="grid g3" style="margin-top:10px">'+
     ['order','lost','open'].map(k=>'<div class="fld"><label class="fl">'+
       ({order:'受注の表記',lost:'失注の表記',open:'検討中の表記'}[k])+'</label>'+
       '<input type="text" data-sw="'+k+'" value="'+esc(c.statusWords[k]||'')+'"></div>').join('')+'</div>'+
   '<button class="btn pri sm" id="s_map">マッピングを保存</button></div>';

  const info=(m,bad)=>{ const el2=$('#s_info'); el2.innerHTML=m||''; el2.style.color=bad?'#fca5a5':'#6ee7b7'; };
  $('#s_save').onclick=async()=>{
    c.sales.url=$('#s_url').value.trim(); c.sales.token=$('#s_tok').value.trim();
    c.sales.autoMin=Math.max(1,+$('#s_min').value||15);
    await saveCfg(); startAuto(); toast('保存しました','ok'); admin($('#kab').parentElement);
  };
  $('#s_test').onclick=async()=>{
    c.sales.url=$('#s_url').value.trim(); c.sales.token=$('#s_tok').value.trim();
    const b=$('#s_test'); b.disabled=true; b.textContent='確認中…'; info('');
    try{ const r=await ping();
      info('接続できました：「'+esc(r.title||'')+'」　対象シート '+esc(r.target||'')+
        (r.found?'（'+r.rows+'行）':'<span style="color:#fca5a5">が見つかりません</span>'));
    }catch(e){ info(esc(e.message),true); }
    b.disabled=false; b.textContent='接続テスト';
  };
  $('#s_sync').onclick=async()=>{
    const b=$('#s_sync'); b.disabled=true; b.textContent='同期中…'; info('');
    const r=await sync(true);
    if(r.ok){ info('同期しました：追加'+r.added+'件 / 更新'+r.updated+'件 / 変更なし'+r.unchanged+'件'+
      (r.removed?' / シートから消えた'+r.removed+'件':'')); toast('同期しました','ok'); }
    else info('同期に失敗しました：'+esc(r.error)+'　表示は前回の取得データのままです',true);
    b.disabled=false; b.textContent='いま同期する'; A.render();
  };
  $('#s_map').onclick=async()=>{
    $$('[data-map]').forEach(i=>c.map[i.dataset.map]=i.value.trim());
    $$('[data-sw]').forEach(i=>c.statusWords[i.dataset.sw]=i.value.trim());
    await saveCfg(); await A.audit('keiei','map','項目マッピングを更新');
    toast('保存しました。次の同期から反映されます','ok');
  };
}

function admSync(h){
  const c=cfg(), logs=K.syncLog.slice().sort((a,b)=>(b.at||'').localeCompare(a.at||''));
  const issues=liveCases().filter(x=>(x.issues||[]).length);
  const gone=K.cases.filter(x=>x.goneAt);
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">STATUS</div><h2>同期状況</h2></div></div>'+
   '<div class="kv"><span>最終同期</span><b>'+esc(c.sales.lastSyncAt? c.sales.lastSyncAt.slice(0,16).replace('T',' '):'—')+'</b></div>'+
   '<div class="kv"><span>最後に成功した同期</span><b>'+esc(c.sales.lastOkAt? c.sales.lastOkAt.slice(0,16).replace('T',' '):'—')+'</b></div>'+
   '<div class="kv"><span>取り込み済み案件</span><b>'+liveCases().length+' 件</b></div>'+
   '<div class="kv"><span>自動同期</span><b>'+(c.sales.url? (c.sales.autoMin+'分ごと（アプリを開いている間）'):'未設定')+'</b></div>'+
   (c.sales.lastError?'<div class="tiny" style="color:#fca5a5;margin-top:8px">直近のエラー：'+esc(c.sales.lastError)+
     '<br>前回取得できたデータを保持しているため、売上がゼロになることはありません。</div>':'')+
   '</div>'+
   (issues.length?'<div class="card" style="margin-top:12px;border-color:rgba(251,191,36,.4)">'+
     '<div class="hd"><div><div class="eyebrow">CHECK</div><h2>要確認データ '+issues.length+'件</h2></div></div>'+
     '<div class="scroll"><table><tr><th>案件</th><th>お客様</th><th>内容</th></tr>'+
     issues.map(x=>'<tr><td>'+esc(x.rawId||'（番号なし）')+'</td><td>'+esc((x.customer||'').slice(0,20))+'</td>'+
       '<td class="tiny" style="color:#fcd34d">'+esc(x.issues.join(' / '))+'</td></tr>').join('')+
     '</table></div><div class="tiny" style="margin-top:8px">スプレッドシート側を直すと、次の同期で解消されます。</div></div>':'')+
   (gone.length?'<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">REMOVED</div>'+
     '<h2>シートから消えた案件 '+gone.length+'件</h2></div></div>'+
     '<div class="tiny">誤削除を防ぐため、アプリ側では消さずに印だけ付けています。集計には入りません。</div>'+
     '<div class="scroll" style="margin-top:8px"><table>'+gone.map(x=>'<tr><td>'+esc(x.rawId||'')+'</td>'+
       '<td>'+esc((x.customer||'').slice(0,24))+'</td><td class="tiny">'+esc((x.goneAt||'').slice(0,10))+'</td></tr>').join('')+
     '</table></div></div>':'')+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">HISTORY</div><h2>同期の履歴</h2></div></div>'+
   (logs.length?'<div class="scroll"><table><tr><th>日時</th><th>種別</th><th>結果</th><th>追加</th><th>更新</th></tr>'+
     logs.slice(0,40).map(l=>'<tr><td>'+esc((l.at||'').slice(0,16).replace('T',' '))+'</td>'+
       '<td class="tiny">'+(l.manual?'手動':'自動')+'</td>'+
       '<td>'+(l.ok?'<span class="pill ok">成功</span>':'<span class="pill bad">失敗</span>')+'</td>'+
       '<td>'+(l.ok?l.added:'—')+'</td><td>'+(l.ok?l.updated:'—')+'</td></tr>'+
       (l.error?'<tr><td colspan="5" class="tiny" style="color:#fca5a5">'+esc(l.error)+'</td></tr>':'')+
       ((l.warn||[]).length?'<tr><td colspan="5" class="tiny" style="color:#fcd34d">'+esc(l.warn.join(' / '))+'</td></tr>':'')
     ).join('')+'</table></div>':'<div class="empty">まだ同期していません</div>')+'</div>';
}

function admApprove(h){
  const pend=K.exp.filter(e=>e.status==='pending').sort((a,b)=>(a.occurredAt||'').localeCompare(b.occurredAt||''));
  const all=K.exp.filter(e=>e.status!=='void');
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">APPROVAL</div><h2>経費の承認待ち　'+pend.length+'件</h2></div></div>'+
   (pend.length?'<div class="scroll"><table><tr><th>発生日</th><th>登録者</th><th>分類</th><th>内容</th>'+
     '<th style="text-align:right">税別</th><th></th></tr>'+
     pend.map(e=>'<tr><td>'+esc(e.occurredAt||'')+'</td><td>'+esc(e.byName||'')+'</td>'+
       '<td>'+esc(catName(e.catId))+'</td><td>'+esc((e.item||'').slice(0,26))+(e.photo?' 📎':'')+'</td>'+
       '<td style="text-align:right">'+money(e.net)+'</td>'+
       '<td style="text-align:right"><button class="btn sm pri" data-ea="'+esc(e.id)+'">確認する</button></td></tr>').join('')+
     '<tr><td colspan="4" style="text-align:right">合計</td><td style="text-align:right;color:var(--gold);font-weight:800">'+
       money(pend.reduce((a,b)=>a+(+b.net||0),0))+'</td><td></td></tr>'+
     '</table></div>':'<div class="empty">承認待ちはありません</div>')+'</div>'+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">ALL</div><h2>すべての経費</h2></div>'+
     '<div class="spacer" style="flex:1"></div><button class="btn sm" id="e_csv">CSV書出</button></div>'+
   '<div class="scroll"><table><tr><th>発生日</th><th>登録者</th><th>分類</th><th>区分</th><th>内容</th>'+
     '<th style="text-align:right">税別</th><th>状態</th></tr>'+
     all.slice().sort((a,b)=>(b.occurredAt||'').localeCompare(a.occurredAt||'')).slice(0,80).map(e=>
     '<tr style="cursor:pointer" data-ee="'+esc(e.id)+'"><td>'+esc(e.occurredAt||'')+'</td>'+
     '<td>'+esc(e.byName||'')+'</td><td>'+esc(catName(e.catId))+'</td>'+
     '<td class="tiny">'+esc((KINDS.find(k=>k[0]===e.kind)||['',''])[1])+'</td>'+
     '<td>'+esc((e.item||'').slice(0,24))+'</td><td style="text-align:right">'+money(e.net)+'</td>'+
     '<td>'+stPill(e.status)+'</td></tr>').join('')+'</table></div></div>';
  $$('[data-ea]').forEach(b=>b.onclick=()=>editExp(K.exp.find(x=>x.id===b.dataset.ea)));
  $$('[data-ee]').forEach(b=>b.onclick=()=>editExp(K.exp.find(x=>x.id===b.dataset.ee)));
  $('#e_csv').onclick=()=>A.download('expenses_'+todayISO()+'.csv', A.toCSV(all.map(e=>({
    経費ID:e.id, 発生日:e.occurredAt, 支払日:e.paidAt, 登録者:e.byName, 分類:catName(e.catId),
    区分:(KINDS.find(k=>k[0]===e.kind)||['',''])[1], 購入内容:e.item, 購入先:e.vendor,
    税別:e.net, 消費税:e.tax, 税込:e.gross, 対象案件:e.caseId, 状態:stName(e.status),
    承認日:(e.approvedAt||'').slice(0,10), 備考:e.note }))));
}

function admCase(h){
  const s=sales(), approved=K.exp.filter(e=>e.status==='approved');
  const byCase={}; approved.forEach(e=>{ if(e.caseId&&e.kind!=='cash'){ byCase[e.caseId]=(byCase[e.caseId]||0)+(+e.net||0); } });
  const rows=s.ord.slice().sort((a,b)=>(b.heldAt||b.date||'').localeCompare(a.heldAt||a.date||''));
  h.innerHTML='<div class="card"><div class="hd"><div><div class="eyebrow">BY CASE</div><h2>案件別採算</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">案件に紐づけた承認済み経費だけを引いています。共通経費は含みません。</div>'+
   '<div class="scroll" style="margin-top:10px"><table><tr><th>案件</th><th>お客様</th><th>実施日</th>'+
   '<th style="text-align:right">売上(税別)</th><th style="text-align:right">直課経費</th><th style="text-align:right">利益</th></tr>'+
   rows.map(c=>{ const cost=byCase[c.id]||0, pr=(+c.net||0)-cost;
     return '<tr><td>'+esc(c.rawId||'')+'</td><td>'+esc((c.customer||'').slice(0,22))+'</td>'+
     '<td class="tiny">'+esc(c.heldAt||'<span style="color:#fcd34d">未入力</span>')+'</td>'+
     '<td style="text-align:right">'+money(c.net)+'</td>'+
     '<td style="text-align:right">'+(cost?money(cost):'—')+'</td>'+
     '<td style="text-align:right;font-weight:800;color:'+(pr<0?'#fca5a5':'var(--gold)')+'">'+money(pr)+'</td></tr>';
   }).join('')+'</table></div></div>';
}

function admYear(h){
  const c=cfg();
  h.innerHTML='<div class="card"><div class="hd"><div><div class="eyebrow">FISCAL YEAR</div><h2>事業年度</h2></div>'+
   '<div class="spacer" style="flex:1"></div><button class="btn sm" id="y_add">＋年度を追加</button></div>'+
   '<div class="scroll"><table><tr><th>ID</th><th>名称</th><th>開始</th><th>終了</th><th>売上目標(税別)</th>'+
   '<th>集計基準</th><th>現在</th></tr>'+
   c.years.map((y,i)=>'<tr>'+
     '<td><input type="text" data-y="'+i+'" data-f="id" value="'+esc(y.id)+'" style="width:80px"></td>'+
     '<td><input type="text" data-y="'+i+'" data-f="name" value="'+esc(y.name)+'" style="min-width:170px"></td>'+
     '<td><input type="date" data-y="'+i+'" data-f="start" value="'+esc(y.start)+'"></td>'+
     '<td><input type="date" data-y="'+i+'" data-f="end" value="'+esc(y.end)+'"></td>'+
     '<td><input type="number" data-y="'+i+'" data-f="target" value="'+(+y.target||0)+'" style="width:120px"></td>'+
     '<td><select data-y="'+i+'" data-f="basis">'+
       [['inquiry','問い合わせ月'],['order','受注月'],['held','実施月']].map(([v,n])=>
       '<option value="'+v+'"'+((y.basis||'inquiry')===v?' selected':'')+'>'+n+'</option>').join('')+'</select></td>'+
     '<td style="text-align:center"><input type="radio" name="cury" data-cur="'+esc(y.id)+'"'+
       (c.currentYear===y.id?' checked':'')+' style="width:auto"></td></tr>').join('')+
   '</table></div>'+
   '<button class="btn pri sm" id="y_save" style="margin-top:11px">保存する</button>'+
   '<div class="tiny" style="margin-top:8px">年度が変わっても過去のデータは消しません。'+
   '確定済みの評価期間は、ここを変えても書き換わりません。</div></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">DEPRECIATION</div>'+
     '<h2>設備投資の耐用年数</h2></div></div>'+
   '<div class="row"><input type="number" id="y_dep" value="'+(+c.depreciationYears||5)+'" style="width:110px"> 年'+
   '<button class="btn pri sm" id="y_depsave">保存</button></div>'+
   '<div class="tiny" style="margin-top:8px">「設備投資」区分で登録された経費を、この年数で割って毎月すこしずつ利益計算に入れます。'+
   '購入した月に利益が大きく落ち込むことを防ぎます。</div></div>';
  $('#y_add').onclick=async()=>{
    const n=new Date().getFullYear();
    c.years.push({id:'FY'+n, name:n+'年度', start:n+'-12-01', end:(n+1)+'-11-30', target:0, basis:'inquiry'});
    await saveCfg(); admin($('#kab').parentElement);
  };
  $('#y_save').onclick=async()=>{
    $$('[data-y]').forEach(i=>{ const y=c.years[+i.dataset.y], f=i.dataset.f;
      y[f]= f==='target'? (+i.value||0) : i.value; });
    const cur=$$('[data-cur]').find(x=>x.checked);
    if(cur) c.currentYear=cur.dataset.cur;
    await saveCfg(); await A.audit('keiei','year','年度設定を更新'); toast('保存しました','ok'); A.render();
  };
  $('#y_depsave').onclick=async()=>{ c.depreciationYears=Math.max(1,+$('#y_dep').value||5);
    await saveCfg(); toast('保存しました','ok'); A.render(); };
}

function admPool(h){
  const c=cfg(), p=c.pool, pl=pool(), pf=profit(null,true);
  h.innerHTML='<div class="card"><div class="hd"><div><div class="eyebrow">REWARD POOL</div>'+
    '<h2>ボーナス原資の設定</h2></div></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">利益還元率（％）</label>'+
     '<input type="number" id="p_rate" value="'+(+p.rate||0)+'"></div>'+
   '<div class="fld"><label class="fl">最低必要利益（これ未満なら原資ゼロ）</label>'+
     '<input type="number" id="p_min" value="'+(+p.minProfit||0)+'"></div></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">年間上限（円）</label>'+
     '<input type="number" id="p_cap" value="'+(+p.annualCap||0)+'"></div>'+
   '<div class="fld"><label class="fl">上限の意味</label><select id="p_basis">'+
     '<option value="bonus"'+(p.capBasis==='bonus'?' selected':'')+'>スタッフへの賞与総額</option>'+
     '<option value="company"'+(p.capBasis==='company'?' selected':'')+'>会社負担総額（社保等を含む）</option>'+
     '</select></div></div>'+
   '<div class="fld"><label class="fl">会社負担率（％・社会保険料等）</label>'+
     '<input type="number" id="p_burden" value="'+(+p.burdenRate||0)+'"></div>'+
   '<div class="fld"><label class="fl">運用モード</label><select id="p_mode">'+
     '<option value="trial"'+(p.mode!=='official'?' selected':'')+'>試験運用（支給に連動しない）</option>'+
     '<option value="official"'+(p.mode==='official'?' selected':'')+'>正式運用</option></select></div>'+
   '<label class="pill" style="cursor:pointer"><input type="checkbox" id="p_open"'+
     (c.openToStaff?' checked':'')+' style="width:auto;margin-right:5px">経営数値を全スタッフに公開する</label>'+
   '<div class="row" style="margin-top:12px"><button class="btn pri" id="p_save">保存する</button></div>'+
   '<div class="tiny" style="margin-top:9px">利益還元率15％は検討案です。正式設定は中川さんの承認後に行ってください。</div></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">SIMULATION</div>'+
     '<h2>いまの設定での原資</h2></div></div>'+
   kv('事業管理利益（承認済み経費のみ）', money(pf.profit))+
   kv('× 還元率 '+pl.rate+'％', money(pl.rawApproved))+
   kv('年間上限', pl.cap? money(pl.cap)+(pl.capBasis==='company'?'（会社負担）':'（賞与総額）'):'なし')+
   (pl.capBasis==='company'&&pl.cap? kv('　賞与総額に換算した上限', money(pl.capForBonus)):'')+
   '<div class="row" style="margin-top:12px;align-items:flex-end"><div style="flex:1">'+
     '<div class="tiny">採用される原資</div><div class="bigmoney">'+money(pl.amountApproved)+'</div></div>'+
     (pl.capped?'<span class="pill warn">上限で頭打ち</span>':'')+'</div>'+
   '<div id="p_paid" class="tiny" style="margin-top:10px">支給済み額を確認しています…</div></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">MILESTONE</div>'+
     '<h2>利益マイルストーン</h2></div></div>'+
   '<div class="scroll"><table><tr><th>称号</th><th>到達利益</th><th>原資（還元率適用）</th></tr>'+
   (c.milestones||[]).map((m,i)=>'<tr>'+
     '<td><input type="text" data-ms="'+i+'" data-f="title" value="'+esc(m.title)+'" style="width:120px"></td>'+
     '<td><input type="number" data-ms="'+i+'" data-f="profit" value="'+(+m.profit||0)+'" style="width:130px"></td>'+
     '<td>'+money(m.profit*(+p.rate||0)/100)+'</td></tr>').join('')+'</table></div>'+
   '<button class="btn pri sm" id="p_ms" style="margin-top:11px">保存する</button></div>';

  $('#p_save').onclick=async()=>{
    p.rate=+$('#p_rate').value||0; p.minProfit=+$('#p_min').value||0;
    p.annualCap=+$('#p_cap').value||0; p.capBasis=$('#p_basis').value;
    p.burdenRate=+$('#p_burden').value||0; p.mode=$('#p_mode').value;
    c.openToStaff=$('#p_open').checked;
    await saveCfg(); await A.audit('keiei','pool','原資設定を更新'); toast('保存しました','ok'); A.render();
  };
  $('#p_ms').onclick=async()=>{
    $$('[data-ms]').forEach(i=>{ const m=c.milestones[+i.dataset.ms];
      m[i.dataset.f]= i.dataset.f==='profit'? (+i.value||0) : i.value;
      m.label='年間利益'+Math.round((+m.profit||0)/10000).toLocaleString('ja-JP')+'万円'; });
    await saveCfg(); toast('保存しました','ok'); A.render();
  };
  paidOut().then(r=>{ const el=$('#p_paid'); if(!el) return;
    const rest=Math.max(0, pl.amountApproved - r.total);
    el.innerHTML='今年度の確定済み支給額 <b>'+money(r.total)+'</b>（'+r.rows.length+'件）／ 残りの枠 <b>'+money(rest)+'</b>'; });
}

function admCat(h){
  const c=cfg();
  h.innerHTML='<div class="card"><div class="hd"><div><div class="eyebrow">CATEGORY</div><h2>経費分類</h2></div>'+
   '<div class="spacer" style="flex:1"></div><button class="btn sm" id="c_add">＋追加</button></div>'+
   '<div class="scroll"><table><tr><th>ID</th><th>名称</th><th>今年度の件数</th></tr>'+
   c.expCats.map((x,i)=>{ const n=expOf(null,false).filter(e=>e.catId===x.id).length;
     return '<tr><td>'+esc(x.id)+'</td>'+
     '<td><input type="text" data-cc="'+i+'" value="'+esc(x.name)+'" style="min-width:200px"></td>'+
     '<td>'+n+'</td></tr>';}).join('')+'</table></div>'+
   '<button class="btn pri sm" id="c_save" style="margin-top:11px">保存する</button>'+
   '<div class="tiny" style="margin-top:8px">使われている分類の名称を変えても、登録済みの経費はIDで紐づいているので壊れません。</div></div>';
  $('#c_add').onclick=async()=>{
    const n='E'+String(c.expCats.length+1).padStart(2,'0');
    c.expCats.push({id:n,name:'新しい分類'}); await saveCfg(); admin($('#kab').parentElement);
  };
  $('#c_save').onclick=async()=>{
    $$('[data-cc]').forEach(i=>c.expCats[+i.dataset.cc].name=i.value);
    await saveCfg(); toast('保存しました','ok'); A.render();
  };
}

/* ============================================================
   ホーム画面に出す要約
   ============================================================ */
function homeCard(){
  const c=cfg();
  if(!c.openToStaff && !A.state().isAdmin) return '';
  if(!K.loaded) return '';
  const s=sales(), pf=profit(null,true), pl=pool();
  if(!s.all.length && !K.exp.length) return '';
  return '<div class="card" style="margin-top:12px;border-color:rgba(45,212,191,.28);cursor:pointer" data-go="keiei">'+
   '<div class="hd"><div><div class="eyebrow">BUSINESS</div><h2>'+esc((s.year&&s.year.name)||'経営')+'</h2></div>'+
   '<div class="spacer" style="flex:1"></div>'+
   '<b style="color:var(--gold);font-size:17px">'+(s.achieve!=null?s.achieve.toFixed(0)+'％':'—')+'</b></div>'+
   bar(s.achieve||0)+
   '<div class="hstats" style="grid-template-columns:repeat(3,1fr);margin-top:11px">'+
     '<div class="hstat"><div class="k">受注売上</div><div class="v" style="font-size:16px">'+man(s.orderNet)+'</div></div>'+
     '<div class="hstat"><div class="k">事業利益</div><div class="v" style="font-size:16px">'+man(pf.profit)+'</div></div>'+
     '<div class="hstat"><div class="k">原資見込み</div><div class="v" style="font-size:16px">'+man(pl.amountApproved)+'</div></div>'+
   '</div></div>';
}

return { load, cfg, saveCfg, view, admin, homeCard, sync, ping, startAuto,
         sales, profit, pool, milestones, costs, paidOut, state:K, defaults };
})();
