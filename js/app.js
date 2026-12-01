/* AQUA CARAVAN QUEST — アクアリンク株式会社 人材育成・評価・組織マネジメントシステム
   保存先は js/config.js で切り替え（ローカル／Firebase）。
   マスターはすべて管理画面から編集可能で、プログラムの修正は不要です。 */
'use strict';

/* ============ 定数（マスター未投入時のフォールバックのみ） ============ */
const PATH = {
  M:'m',                 // マスター（read:view / write:admin）
  STAFF:'staff',         // スタッフ（write:admin）
  APPS:'apps',           // 認定申請（write:interact）
  EVALS:'evals',         // 正式認定（write:admin）
  XP:'xp', BP:'bp',      // 台帳（write:admin）
  REPORTS:'reports',     // 気づき・改善（write:interact）
  THANKS:'thanks',       // 感謝（write:interact）
  PERIODS:'periods',     // 評価期間（write:admin）
  PAYROLL:'payroll',     // 賞与確定（read/write:admin）
  AUDIT:'audit'          // 監査ログ
};
const LVNAME = ['未習得','学習済み','練習中','認定済み','指導認定'];
const BPCAT  = ['skill','quality','recovery','people','business'];

/* ============ 状態 ============ */
const St = {
  mode:'local', email:'',
  me:null, uid:null, isAdmin:false, canWrite:null,
  ready:false, seeded:false,
  M:{cats:[],skills:[],ranks:[],titles:[],quests:[],manuals:[],config:null},
  staff:[], apps:[], evals:[], xp:[], bp:[], reports:[], thanks:[], periods:[],
  my:null, viewStaffId:null,
  tab:'home', adminTab:'approve', gmSort:'level', skillFilter:{cat:'',rarity:'',q:'',only:''},
  locked:false, openCats:{}
};

/* ============ ユーティリティ ============ */
const $  = (s,r)=> (r||document).querySelector(s);
const $$ = (s,r)=> Array.from((r||document).querySelectorAll(s));
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = p => (p||'x')+'_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const yen = n => '¥'+Math.round(n||0).toLocaleString('ja-JP');
const num = n => (n||0).toLocaleString('ja-JP');
const stars = r => '★'.repeat(r)+'☆'.repeat(5-r);
const todayISO = () => new Date().toISOString().slice(0,10);
const clamp = (v,a,b)=> Math.max(a,Math.min(b,v));

function toast(msg,kind){
  const w=$('#toast'); const d=document.createElement('div');
  d.className='tst '+(kind||''); d.textContent=msg; w.appendChild(d);
  setTimeout(()=>{d.style.opacity='0';d.style.transform='translateY(10px)';d.style.transition='.3s';
    setTimeout(()=>d.remove(),320);},2600);
}
function fx(kicker,title,sub){
  const f=$('#fx');
  f.innerHTML='<div class="ring"></div><div class="ring" style="animation-delay:.35s"></div>'+
    '<div class="fxc"><div class="fxk">'+esc(kicker)+'</div><div class="fxt">'+esc(title)+'</div>'+
    '<div class="fxs">'+esc(sub||'')+'</div></div>';
  f.classList.add('on');
  setTimeout(()=>f.classList.remove('on'),1900);
}
function icon(n){
  const P={
    home:'M3 11.2 12 4l9 7.2V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    skill:'M12 3 4 7v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V7z',
    quest:'M4 5h16v4H4zM4 11h10v8H4zM16 11h4v8h-4z',
    report:'M12 2 2 20h20zM12 9v5M12 17v.5',
    me:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    admin:'M12 2 3 6v6c0 5 3.8 9.3 9 10 5.2-.7 9-5 9-10V6zM9.5 12.5l1.8 1.8 3.4-3.6',
    lib:'M4 4h7v16H4zM13 4h7v16h-7zM6.5 8h2M15.5 8h2',
    gm:'M4 6h6v5H4zM14 6h6v5h-6zM4 13h6v5H4zM14 13h6v5h-6z',
    biz:'M4 19V9M10 19V5M16 19v-7M22 19H2',
    more:'M5 12h.01M12 12h.01M19 12h.01',
    sheet:'M4 4h16v16H4zM4 9h16M4 14h16M10 4v16'
  };
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+P[n]+'"/></svg>';
}

/* ============ レベル計算 ============ */
function lvFromXP(x){
  const c=St.M.config||{}; const base=c.levelBase||120, step=c.levelStep||60;
  let lv=1, need=base, acc=0;
  while(x>=acc+need && lv<99){ acc+=need; lv++; need=base+step*(lv-1); }
  return {lv, into:x-acc, need, next:acc+need, pct: need? Math.round((x-acc)/need*100):0};
}

/* ============ 集計 ============ */
function evalsOf(sid){ return St.evals.filter(e=>e.staffId===sid); }
function skillLevel(sid, skillId){
  const list=St.evals.filter(e=>e.staffId===sid && e.skillId===skillId);
  if(!list.length) return -1;                     // -1 = 未評価
  list.sort((a,b)=>(b.approvedAt||'').localeCompare(a.approvedAt||''));
  return list[0].level;
}
function xpOf(sid){ return St.xp.filter(e=>e.staffId===sid).reduce((s,e)=>s+(+e.amount||0),0); }
function bpOf(sid,periodId,cat){
  return St.bp.filter(e=>e.staffId===sid && (!periodId||e.periodId===periodId) && (!cat||e.cat===cat))
              .reduce((s,e)=>s+(+e.amount||0),0);
}
function certifiedCount(sid,minLv){
  const m=minLv==null?3:minLv; let n=0;
  const seen={};
  St.evals.filter(e=>e.staffId===sid).forEach(e=>{
    if(seen[e.skillId]==null||((e.approvedAt||'')>(seen[e.skillId].at||''))) seen[e.skillId]={lv:e.level,at:e.approvedAt};
  });
  Object.keys(seen).forEach(k=>{ if(seen[k].lv>=m) n++; });
  return n;
}
function curPeriod(){
  const open=St.periods.filter(p=>p.status==='open');
  if(open.length) return open.sort((a,b)=>(b.start||'').localeCompare(a.start||''))[0];
  return St.periods[0]||null;
}
function rankOf(sid,route){
  const st=St.staff.find(s=>s.id===sid); if(!st) return null;
  const id = route==='S'? st.rankS : st.rankM;
  return St.M.ranks.find(r=>r.id===id)||null;
}
function nextRank(sid,route){
  const cur=rankOf(sid,route); const lv=cur?cur.level:0;
  return St.M.ranks.find(r=>r.route===route && r.level===lv+1)||null;
}
function rankReady(sid,rank){
  if(!rank) return {ok:false,items:[]};
  const cert=certifiedCount(sid,rank.needSkillLevel||3);
  const L=lvFromXP(xpOf(sid)).lv;
  const items=[
    {t:'認定スキル（習得度'+(rank.needSkillLevel||3)+'以上）', now:cert, need:rank.needCertified||0},
    {t:'総合レベル', now:L, need:rank.needLevel||0}
  ];
  (rank.needCats||[]).forEach(c=>{
    const cat=St.M.cats.find(x=>x.id===c);
    const ids=St.M.skills.filter(s=>s.cat===c).map(s=>s.id);
    const n=ids.filter(i=>skillLevel(sid,i)>=3).length;
    items.push({t:(cat?cat.name:c)+' の認定', now:n, need:Math.ceil(ids.length*0.5)});
  });
  return {ok:items.every(i=>i.now>=i.need), items};
}

/* ============ 半期評価・賞与計算 ============ */
function evaluate(sid, periodId){
  const c=St.M.config||{}; const w=c.weights||{skill:30,quality:25,recovery:20,people:15,business:10};
  const tg=c.targetBP||{};
  const st=St.staff.find(s=>s.id===sid)||{};
  const per=St.periods.find(p=>p.id===periodId)||{};
  const ratio=(st.workRatio==null?100:+st.workRatio)/100;
  const coef=(per.coef==null?1:+per.coef);
  const rows=BPCAT.map(k=>{
    const target=Math.max(1, Math.round((+tg[k]||100) * (st.targetScale==null?1:+st.targetScale)));
    const got=bpOf(sid,periodId,k);
    const score=clamp(Math.round(got/target*100),0,120);
    return {k, label:(c.catLabels||{})[k]||k, weight:+w[k]||0, target, got, score};
  });
  const total = rows.reduce((s,r)=>s+r.score*r.weight,0)/100;
  // 標準支給額：ランク（高い方のルート）の bonusStd
  const rs=rankOf(sid,'S'), rm=rankOf(sid,'M');
  const std = Math.max(rs?(+rs.bonusStd||0):0, rm?(+rm.bonusStd||0):0) || 20000;
  const amount = Math.round(std * (total/100) * coef * ratio /100)*100;
  return {rows,total:Math.round(total*10)/10,std,coef,ratio,amount};
}
function allowanceOf(sid){
  const rs=rankOf(sid,'S'), rm=rankOf(sid,'M');
  const a=rs?(+rs.allowance||0):0, b=rm?(+rm.allowance||0):0;
  const hi=Math.max(a,b), lo=Math.min(a,b);
  return Math.round(hi+lo*0.5);
}
function poolUsage(){
  const c=St.M.config||{}; const pool=(c.pool||{}).annual||0;
  const active=St.staff.filter(s=>s.active!==false && s.payTarget!==false);
  const allowance = active.reduce((s,x)=>s+allowanceOf(x.id),0)*12;
  const per=curPeriod();
  const bonus = per? payAdjust(per.id).total*2 : 0;
  const spot = St.reports.filter(r=>r.stage>=5 && r.status==='approved').length *
               ((c.spot||{}).recoveryStandardized||0);
  return {pool, allowance, bonus, spot, used:allowance+bonus+spot, rest:pool-(allowance+bonus+spot)};
}

/* --- 原資と個人支給額の整合：超えるときは全員に同じ調整係数 --- */
function bonusCap(per){
  const c=St.M.config||{}; const pc=c.pool||{};
  const share=(per&&per.poolShare!=null)?+per.poolShare:(pc.periodShare==null?0.5:+pc.periodShare);
  // 利益連動は管理者が明示的に有効にしたときだけ使います（初期は育成予算基準）
  if(window.Keiei && pc.linkProfit===true){
    try{ const p=Keiei.pool();
      if(p && p.amountApproved>0)
        return {cap:Math.round(p.amountApproved*share), src:'profit',
          label:'利益連動原資 '+yen(p.amountApproved)+' × この期の配分 '+Math.round(share*100)+'％'};
      if(p && p.amountApproved===0 && (p.mode||'')!=='trial')
        return {cap:0, src:'profit', label:'利益が最低ラインに届いていないため、利益連動の原資は0円です'};
    }catch(e){}
  }
  const pool=+pc.annual||0;
  const act=St.staff.filter(s=>s.active!==false&&s.payTarget!==false);
  const allowance=act.reduce((s,x)=>s+allowanceOf(x.id),0)*12;
  const spot=St.reports.filter(r=>r.stage>=5&&r.status==='approved').length*((c.spot||{}).recoveryStandardized||0);
  const left=Math.max(0,pool-allowance-spot);
  return {cap:Math.round(left*share), src:'budget',
    label:'育成予算 '+yen(pool)+' − 役割手当 '+yen(allowance)+' − スポット '+yen(spot)+' の残りを期で配分'};
}
function payAdjust(periodId){
  const pc=(St.M.config||{}).pool||{};
  const per=periodId?St.periods.find(p=>p.id===periodId):curPeriod();
  const act=St.staff.filter(s=>s.active!==false&&s.payTarget!==false);
  const base=per?act.map(s=>({s,e:evaluate(s.id,per.id)})):[];
  const raw=base.reduce((a,b)=>a+b.e.amount,0);
  const cp=per?bonusCap(per):{cap:0,src:'',label:''};
  let coef=1,on=false;
  if(pc.autoAdjust!==false && raw>0 && cp.cap>=0 && raw>cp.cap){ coef=cp.cap/raw; on=true; }
  const rows=base.map(r=>({s:r.s,e:r.e,amount:Math.floor(r.e.amount*coef/100)*100}));
  return {per,rows,raw,cap:cp.cap,capLabel:cp.label,capSrc:cp.src,coef,on,
          total:rows.reduce((a,b)=>a+b.amount,0)};
}
function payFinal(sid,periodId){
  const a=payAdjust(periodId); const f=a.rows.find(r=>r.s.id===sid);
  return {coef:a.coef,on:a.on,amount:f?f.amount:0,raw:f?f.e.amount:0,cap:a.cap,capLabel:a.capLabel};
}

/* ============ データ層（Store 経由：local / cloud 共通） ============ */
async function colGet(p){ return Store.colGet(p); }
async function docGet(p){ return Store.docGet(p); }
async function docSet(p,o){ return Store.docSet(p,o); }
async function docDel(p){ return Store.docDel(p); }

async function audit(action,target,detail){
  try{ const id=uid('a'); await docSet(PATH.AUDIT+'/'+id,
      {id,at:new Date().toISOString(),by:St.uid||'',byName:(St.my&&St.my.name)||'',action,target:target||'',detail:detail||''}); }
  catch(e){}
}

/* --- マスターのチャンク保存（1チャンク25件） --- */
const CHUNK=25;
function skillChunks(list){
  const out=[]; for(let i=0;i<list.length;i+=CHUNK) out.push(list.slice(i,i+CHUNK)); return out;
}
async function saveSkills(){
  const ch=skillChunks(St.M.skills);
  for(let i=0;i<ch.length;i++) await docSet(PATH.M+'/sk'+i,{id:'sk'+i,kind:'skills',items:ch[i]});
  // 余分なチャンクを掃除
  for(let i=ch.length;i<40;i++){ try{ await docDel(PATH.M+'/sk'+i); }catch(e){ break; } }
}
async function saveMaster(key){
  const map={cats:'cats',ranks:'ranks',titles:'titles',quests:'quests',manuals:'manuals'};
  if(key==='skills') return saveSkills();
  if(key==='config') return docSet(PATH.M+'/config',{id:'config',kind:'config',data:St.M.config});
  return docSet(PATH.M+'/'+map[key],{id:map[key],kind:key,items:St.M[key]});
}

async function loadMaster(){
  const docs=await colGet(PATH.M);
  const M={cats:[],skills:[],ranks:[],titles:[],quests:[],manuals:[],config:null};
  const sk=[];
  docs.forEach(d=>{
    if(!d||!d.id) return;
    if(d.id==='config') M.config=d.data||null;
    else if(/^sk\d+$/.test(d.id)) sk.push([parseInt(d.id.slice(2),10), d.items||[]]);
    else if(M[d.kind]!==undefined && Array.isArray(d.items)) M[d.kind]=d.items;
  });
  sk.sort((a,b)=>a[0]-b[0]); sk.forEach(x=>M.skills.push.apply(M.skills,x[1]));
  St.M=M;
  return !!(M.config && M.skills.length);
}

async function loadAll(){
  const [staff,apps,evals,xp,bp,reports,thanks,periods]=await Promise.all([
    colGet(PATH.STAFF),colGet(PATH.APPS),colGet(PATH.EVALS),colGet(PATH.XP),
    colGet(PATH.BP),colGet(PATH.REPORTS),colGet(PATH.THANKS),colGet(PATH.PERIODS)
  ]);
  St.staff=staff; St.apps=apps; St.evals=evals; St.xp=xp; St.bp=bp;
  St.reports=reports; St.thanks=thanks; St.periods=periods;
  St.my = St.staff.find(s=>s.userId && s.userId===St.uid) || null;
  if(!St.viewStaffId) St.viewStaffId = St.my? St.my.id : (St.staff[0]?St.staff[0].id:null);
}

/* --- 初期セットアップ（管理者のみ） --- */
async function runSetup(){
  const seed = window.AQQ_SEED;
  if(!seed) throw new Error('data/seed.js が読み込まれていません');
  if(St.mode==='cloud' && !St.isAdmin){
    // 初回セットアップを実行した人を管理者として登録する（2回目以降は不可）
    await docSet('admins/'+St.uid,{uid:St.uid,email:St.email||'',
      at:new Date().toISOString(),note:'初期セットアップ実行者'});
    St.isAdmin=true; Store.state.isAdmin=true;
  }
  St.M.cats=seed.cats; St.M.skills=seed.skills; St.M.ranks=seed.ranks;
  St.M.titles=seed.titles; St.M.quests=seed.quests; St.M.manuals=seed.manuals;
  St.M.config=seed.config;
  await saveMaster('cats'); await saveMaster('ranks'); await saveMaster('titles');
  await saveMaster('quests'); await saveMaster('manuals'); await saveMaster('config');
  await saveSkills();
  // 既定の評価期間
  const y=new Date().getFullYear(), m=new Date().getMonth()+1;
  const first = m<=3 || m>=10;
  const pid='P'+y+(m>=4&&m<=9?'H1':'H2');
  if(!St.periods.length){
    const p={id:pid,name:(m>=4&&m<=9?y+'年度 上期':y+'年度 下期'),
      start:(m>=4&&m<=9? y+'-04-01' : (m<4?(y-1):y)+'-10-01'),
      end:(m>=4&&m<=9? y+'-09-30' : (m<4?y:y+1)+'-03-31'),
      status:'open',mode:'trial',coef:1};
    await docSet(PATH.PERIODS+'/'+p.id,p); St.periods=[p];
  }
  await audit('setup','master','初期マスター投入（200スキル）');
  return true;
}

/* ============ 書き込みアクション ============ */
async function submitApplication(skillId, selfLv, checks, note){
  if(!St.my) throw new Error('スタッフ登録がありません');
  const id=uid('ap');
  const o={id,staffId:St.my.id,skillId,selfLevel:selfLv,checks,note:note||'',
    status:'pending',createdAt:new Date().toISOString(),createdBy:St.uid};
  await docSet(PATH.APPS+'/'+id,o); St.apps.push(o);
  await audit('apply','skill:'+skillId,'習得度'+selfLv+'で申請');
  return o;
}
async function approveApplication(app, level, comment, checks){
  const sk=St.M.skills.find(s=>s.id===app.skillId);
  const st=St.staff.find(s=>s.id===app.staffId);
  if(!sk||!st) throw new Error('対象が見つかりません');
  if(st.userId && st.userId===St.uid) throw new Error('自己承認はできません');
  const per=curPeriod();
  const eid=uid('ev');
  const ev={id:eid,staffId:app.staffId,skillId:app.skillId,level,checks:checks||app.checks||{},
    evaluatorId:St.uid,evaluatorName:(St.my&&St.my.name)||'管理者',comment:comment||'',
    approvedAt:new Date().toISOString(),periodId:per?per.id:'',version:sk.version||1,appId:app.id};
  await docSet(PATH.EVALS+'/'+eid,ev); St.evals.push(ev);

  const prev=St.evals.filter(e=>e.staffId===app.staffId&&e.skillId===app.skillId&&e.id!==eid)
                     .reduce((m,e)=>Math.max(m,e.level),-1);
  let gained=0,gainedBP=0;
  if(level>=3 && prev<3){ gained=+sk.xp||0; gainedBP=+sk.bp||0; }
  else if(level===4 && prev===3){ gained=Math.round((+sk.xp||0)*0.5); gainedBP=Math.round((+sk.bp||0)*0.5); }
  if(gained){
    const xid=uid('xp');
    const x={id:xid,staffId:app.staffId,amount:gained,reason:'スキル認定：'+sk.name,
      refType:'eval',refId:eid,periodId:per?per.id:'',at:new Date().toISOString(),by:St.uid};
    await docSet(PATH.XP+'/'+xid,x); St.xp.push(x);
  }
  if(gainedBP){
    const bid=uid('bp');
    const b={id:bid,staffId:app.staffId,amount:gainedBP,cat:'skill',reason:'スキル認定：'+sk.name,
      refType:'eval',refId:eid,periodId:per?per.id:'',at:new Date().toISOString(),by:St.uid};
    await docSet(PATH.BP+'/'+bid,b); St.bp.push(b);
  }
  const upd=Object.assign({},app,{status:'approved',level,decidedAt:new Date().toISOString(),decidedBy:St.uid});
  await docSet(PATH.APPS+'/'+app.id,upd);
  const i=St.apps.findIndex(a=>a.id===app.id); if(i>=0) St.apps[i]=upd;
  await audit('approve','skill:'+sk.id,st.name+' 習得度'+level+' XP+'+gained+' BP+'+gainedBP);
  if(window.Sheets) await Sheets.quiet(()=>Sheets.append('認定履歴',{
    日付:(ev.approvedAt||'').slice(0,10), スタッフ:st.name||'', スキルID:sk.id, スキル名:sk.name,
    分野:(St.M.cats.find(c=>c.id===sk.cat)||{}).name||'', 習得度:level,
    評価者:ev.evaluatorName||'', コメント:ev.comment||'',
    評価期間:ev.periodId||'', 基準バージョン:sk.version||1 }));
  return {gained,gainedBP};
}
async function rejectApplication(app,comment){
  const upd=Object.assign({},app,{status:'rejected',comment:comment||'',
    decidedAt:new Date().toISOString(),decidedBy:St.uid});
  await docSet(PATH.APPS+'/'+app.id,upd);
  const i=St.apps.findIndex(a=>a.id===app.id); if(i>=0) St.apps[i]=upd;
  await audit('reject','app:'+app.id,comment||'');
}
async function grantPoints(staffId,xpAmt,bpAmt,cat,reason,refType,refId){
  const per=curPeriod();
  if(xpAmt){ const id=uid('xp'); const o={id,staffId,amount:+xpAmt,reason,refType:refType||'manual',
      refId:refId||'',periodId:per?per.id:'',at:new Date().toISOString(),by:St.uid};
    await docSet(PATH.XP+'/'+id,o); St.xp.push(o); }
  if(bpAmt){ const id=uid('bp'); const o={id,staffId,amount:+bpAmt,cat:cat||'quality',reason,
      refType:refType||'manual',refId:refId||'',periodId:per?per.id:'',at:new Date().toISOString(),by:St.uid};
    await docSet(PATH.BP+'/'+id,o); St.bp.push(o); }
  await audit('grant',staffId,reason+' XP+'+(xpAmt||0)+' BP+'+(bpAmt||0));
  if(window.Sheets){
    const nm=(St.staff.find(s=>s.id===staffId)||{}).name||'';
    const now=new Date().toISOString().slice(0,16).replace('T',' ');
    if(xpAmt) await Sheets.quiet(()=>Sheets.append('XP台帳',
      {日時:now,スタッフ:nm,XP:+xpAmt,理由:reason,種別:refType||'manual',評価期間:per?per.id:''}));
    if(bpAmt) await Sheets.quiet(()=>Sheets.append('BP台帳',
      {日時:now,スタッフ:nm,評価分野:((St.M.config||{}).catLabels||{})[cat||'quality']||cat||'',
       BP:+bpAmt,理由:reason,種別:refType||'manual',評価期間:per?per.id:''}));
  }
}
async function saveReport(o){ await docSet(PATH.REPORTS+'/'+o.id,o);
  const i=St.reports.findIndex(r=>r.id===o.id); if(i>=0) St.reports[i]=o; else St.reports.push(o); }
async function saveThanks(o){ await docSet(PATH.THANKS+'/'+o.id,o);
  const i=St.thanks.findIndex(r=>r.id===o.id); if(i>=0) St.thanks[i]=o; else St.thanks.push(o); }
async function saveStaff(o){ await docSet(PATH.STAFF+'/'+o.id,o);
  const i=St.staff.findIndex(r=>r.id===o.id); if(i>=0) St.staff[i]=o; else St.staff.push(o);
  if(o.userId===St.uid) St.my=o; }
async function savePeriod(o){ await docSet(PATH.PERIODS+'/'+o.id,o);
  const i=St.periods.findIndex(r=>r.id===o.id); if(i>=0) St.periods[i]=o; else St.periods.push(o); }

/* ============ CSV ============ */
function toCSV(rows){
  if(!rows.length) return '';
  const cols=Object.keys(rows[0]);
  const q=v=>{ const s=(v==null?'':typeof v==='object'?JSON.stringify(v):String(v));
    return /[",\n]/.test(s)? '"'+s.replace(/"/g,'""')+'"' : s; };
  return '﻿'+cols.join(',')+'\n'+rows.map(r=>cols.map(c=>q(r[c])).join(',')).join('\n');
}
function parseCSV(text){
  const t=text.replace(/^﻿/,''); const rows=[]; let f='',row=[],q=false;
  for(let i=0;i<t.length;i++){ const c=t[i];
    if(q){ if(c==='"'){ if(t[i+1]==='"'){f+='"';i++;} else q=false; } else f+=c; }
    else if(c==='"') q=true;
    else if(c===','){ row.push(f); f=''; }
    else if(c==='\n'){ row.push(f); rows.push(row); row=[]; f=''; }
    else if(c!=='\r') f+=c;
  }
  if(f.length||row.length){ row.push(f); rows.push(row); }
  if(!rows.length) return [];
  const head=rows.shift();
  return rows.filter(r=>r.some(x=>x!=='')).map(r=>{ const o={}; head.forEach((h,i)=>o[h.trim()]=r[i]==null?'':r[i]); return o; });
}
async function download(filename,data,mime){
  try{
    const b=new Blob([data],{type:(mime||'text/csv')+';charset=utf-8'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=filename;
    document.body.appendChild(a); a.click(); a.remove();
    toast('書き出しました：'+filename,'ok');
  }catch(e){ toast('書き出しに失敗しました','bad'); }
}

/* ============ モーダル ============ */
function closeModal(){ $('#modal').innerHTML=''; }
function openModal(kicker,title,body,onOpen){
  $('#modal').innerHTML=
   '<div class="mask" data-close="1"><div class="modal"><div class="mhd">'+
   '<div class="t"><div class="k">'+esc(kicker)+'</div><h3>'+esc(title)+'</h3></div>'+
   '<button class="x" data-close="1">✕</button></div><div class="mbd">'+body+'</div></div></div>';
  const mask=$('#modal .mask');
  mask.addEventListener('click',e=>{ if(e.target.dataset.close) closeModal(); });
  if(onOpen) onOpen($('#modal .mbd'));
}

/* ============ 画面枠 ============ */
const TABS=[
  {k:'home',  n:'ホーム', i:'home'},
  {k:'skills',n:'スキル', i:'skill'},
  {k:'quests',n:'クエスト',i:'quest'},
  {k:'report',n:'報告',   i:'report'},
  {k:'mypage',n:'マイページ',i:'me'}
];
function pendingCount(){ return St.apps.filter(a=>a.status==='pending').length
  + St.reports.filter(r=>r.status==='pending').length
  + St.thanks.filter(t=>t.status==='pending').length; }

function render(){
  if(St.locked) return renderLock();
  const c=St.M.config||{};
  const keieiOn = window.Keiei && (St.isAdmin || (((St.M.config||{}).keiei||{}).openToStaff!==false));
  const extra = (keieiOn?[{k:'keiei',n:'経営',i:'biz'}]:[])
    .concat(St.isAdmin?[{k:'gm',n:'GM',i:'gm'},{k:'admin',n:'管理',i:'admin'}]:[]);
  const tabs=TABS.concat(extra);
  const nav=tabs.map(t=>{
    const b=((t.k==='admin'||t.k==='gm')&&pendingCount())?'<span class="bdg">'+pendingCount()+'</span>':'';
    return '<div class="snav'+(St.tab===t.k?' on':'')+'" data-tab="'+t.k+'">'+icon(t.i)+'<span>'+t.n+'</span>'+b+'</div>';
  }).join('');
  const barTabs = TABS.concat(extra.length?[{k:'__more',n:'その他',i:'more'}]:[]);
  const tabbar=barTabs.map(t=>{
    const b=(t.k==='__more'&&pendingCount())?'<span class="bdg">'+pendingCount()+'</span>':'';
    const on = t.k==='__more' ? extra.some(x=>x.k===St.tab) : St.tab===t.k;
    return '<div class="tab'+(on?' on':'')+'" data-tab="'+t.k+'">'+icon(t.i)+'<span>'+t.n+'</span>'+b+'</div>';
  }).join('');
  const modeOfficial=(c.mode==='official');
  $('#app').innerHTML=
  '<div class="topbar"><div class="in">'+
    '<div class="brand"><div class="crest"><svg viewBox="0 0 24 24" fill="none" stroke="#fde68a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M12 4c2.6 1.4 4 3.4 4 5.5S14.6 13 12 14c-2.6-1-4-2.4-4-4.5S9.4 5.4 12 4z"/></svg></div>'+
    '<div><div class="bname">AQUA CARAVAN</div><div class="bsub">QUEST</div></div></div>'+
    '<div class="spacer"></div>'+
    '<span class="modetag'+(modeOfficial?' official':'')+'">'+(modeOfficial?'正式運用':'試験評価モード')+'</span>'+
    '<span class="modetag '+(St.mode==='cloud'?'cloud':'localtag')+'">'+(St.mode==='cloud'?'共有':'この端末のみ')+'</span>'+
    '<div class="whoami"><b>'+esc(St.my?St.my.name:'未登録')+'</b>'+esc(St.isAdmin?'管理者／評価者':'スタッフ')+'</div>'+
    (St.mode==='cloud'?'<button class="btn sm" id="signout">ログアウト</button>':'')+
  '</div></div>'+
  '<div class="shell"><div class="layout">'+
    '<nav class="sidenav">'+nav+'</nav>'+
    '<main id="view"></main>'+
  '</div></div>'+
  '<div class="tabbar">'+tabbar+'</div>';
  $$('[data-tab]').forEach(e=>e.onclick=()=>{
    if(e.dataset.tab==='__more') return openMore(extra);
    St.tab=e.dataset.tab; render(); window.scrollTo(0,0); });
  const so=$('#signout');
  if(so) so.onclick=async()=>{ await Store.signOut(); location.reload(); };
  const v=$('#view');
  if(St.tab==='home') viewHome(v);
  else if(St.tab==='skills') viewSkills(v);
  else if(St.tab==='quests') viewQuests(v);
  else if(St.tab==='report') viewReport(v);
  else if(St.tab==='mypage') viewMypage(v);
  else if(St.tab==='keiei'){ if(window.Keiei) Keiei.view(v); else v.innerHTML='<div class="card"><div class="empty">経営管理モジュールが読み込まれていません</div></div>'; }
  else if(St.tab==='gm') viewGM(v);
  else if(St.tab==='admin') viewAdmin(v);
}

function openMore(extra){
  const body='<div class="grid">'+extra.map(t=>
    '<button class="card tight" data-more="'+t.k+'" style="text-align:left;cursor:pointer;display:flex;'+
    'align-items:center;gap:11px">'+icon(t.i)+'<b style="font-size:14px">'+esc(t.n)+'</b>'+
    ((t.k==='admin'||t.k==='gm')&&pendingCount()?'<span class="bdg" style="margin-left:auto">'+pendingCount()+'</span>':'')+
    '</button>').join('')+'</div>';
  openModal('MENU','その他の画面',body,root=>{
    $$('[data-more]',root).forEach(b=>b.onclick=()=>{
      St.tab=b.dataset.more; closeModal(); render(); window.scrollTo(0,0); });
  });
}

/* ============ PINロック ============ */
function renderLock(){
  $('#app').innerHTML='<div class="center"><div style="width:100%;max-width:360px">'+
    '<div class="crest" style="margin:0 auto 14px;width:52px;height:52px"><svg viewBox="0 0 24 24" fill="none" stroke="#fde68a" stroke-width="1.7"><path d="M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M12 4c2.6 1.4 4 3.4 4 5.5S14.6 13 12 14c-2.6-1-4-2.4-4-4.5S9.4 5.4 12 4z"/></svg></div>'+
    '<div class="bname" style="font-size:15px">AQUA CARAVAN</div><div class="bsub" style="margin-bottom:6px">QUEST SYSTEM</div>'+
    '<h3 style="font-size:15px;margin:16px 0 0">PINコードを入力</h3>'+
    '<div class="pdots" id="pd"></div>'+
    '<div class="pinpad" id="pp"></div>'+
    '<div class="tiny" style="margin-top:18px">この端末だけのアプリロックです。アカウントのログインとは別の仕組みです。</div>'+
    '<button class="btn sm" id="pinreset" style="margin-top:12px">PINを再設定</button>'+
  '</div></div>';
  let buf='';
  const saved=localStorage.getItem('acq_pin');
  const draw=()=>{ $('#pd').innerHTML=[0,1,2,3,4,5].map(i=>'<div class="pdot'+(i<buf.length?' f':'')+'"></div>').join(''); };
  const keys=['1','2','3','4','5','6','7','8','9','','0','⌫'];
  $('#pp').innerHTML=keys.map(k=>k?'<button class="pk" data-k="'+k+'">'+k+'</button>':'<div></div>').join('');
  draw();
  $$('#pp .pk').forEach(b=>b.onclick=()=>{
    const k=b.dataset.k;
    if(k==='⌫'){ buf=buf.slice(0,-1); draw(); return; }
    if(buf.length>=6) return; buf+=k; draw();
    if(buf.length===6){
      setTimeout(()=>{
        if(!saved){ localStorage.setItem('acq_pin',buf); toast('PINを設定しました','ok'); St.locked=false; render(); }
        else if(saved===buf){ St.locked=false; render(); }
        else { toast('PINが違います','bad'); buf=''; draw(); }
      },160);
    }
  });
  $('#pinreset').onclick=()=>{ localStorage.removeItem('acq_pin'); buf=''; toast('PINを再設定します'); renderLock(); };
}

/* ============ ホーム ============ */
function viewHome(v){
  const st=St.my;
  if(!st){ v.innerHTML=noStaffCard(); bindNoStaff(); return; }
  const sid=st.id, X=xpOf(sid), L=lvFromXP(X);
  const per=curPeriod();
  const bpTot=per?bpOf(sid,per.id):0;
  const cert=certifiedCount(sid,3);
  const rs=rankOf(sid,'S'), rm=rankOf(sid,'M');
  const ev=per?evaluate(sid,per.id):null;
  const q=nextQuestFor(sid);
  const c=St.M.config||{};
  v.innerHTML=
  '<div class="hero"><div class="top">'+
    '<div class="avatar">'+esc((st.name||'?').slice(0,1))+'</div>'+
    '<div style="flex:1;min-width:0">'+
      '<div class="lvwrap"><span class="lvnum">Lv.'+L.lv+'</span><span class="lvlab">'+esc(st.title||'ADVENTURER')+'</span></div>'+
      '<div class="pname">'+esc(st.name)+'</div>'+
      '<div class="prole">'+esc(st.role||'アクアエデュケーター')+'</div>'+
    '</div></div>'+
    '<div class="xpbar"><i style="width:'+L.pct+'%"></i></div>'+
    '<div class="tiny" style="margin-top:5px">次のレベルまで '+num(L.need-L.into)+' XP ／ 累計 '+num(X)+' XP</div>'+
    '<div class="hstats">'+
      '<div class="hstat"><div class="k">認定スキル</div><div class="v">'+cert+'</div><div class="u">/ '+St.M.skills.length+'</div></div>'+
      '<div class="hstat"><div class="k">今期のBP</div><div class="v">'+num(bpTot)+'</div><div class="u">'+esc(per?per.name:'期間未設定')+'</div></div>'+
      '<div class="hstat"><div class="k">今期の評価</div><div class="v">'+(ev?ev.total:0)+'</div><div class="u">点 / 100</div></div>'+
    '</div></div>'+

  '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">CAREER RANK</div><h2>キャリアランク</h2></div></div>'+
    '<div class="rankbox">'+
      '<div class="rankcell s"><div class="k">SPECIALIST</div><div class="v">'+esc(rs?rs.id:'—')+'</div><div class="n">'+esc(rs?rs.name:'未認定')+'</div></div>'+
      '<div class="rankcell m"><div class="k">MANAGEMENT</div><div class="v">'+esc(rm?rm.id:'—')+'</div><div class="n">'+esc(rm?rm.name:'未認定')+'</div></div>'+
    '</div>'+
    '<div class="tiny" style="margin-top:9px">役割手当（仮）：<b style="color:var(--gold)">'+yen(allowanceOf(sid))+' / 月</b>　専門職ランクが管理職ランクの下位になることはありません。</div>'+
  '</div>'+

  (q? '<div class="card" style="margin-top:12px;border-color:rgba(245,192,74,.3)">'+
    '<div class="hd"><div><div class="eyebrow">NEXT QUEST</div><h2>'+esc(q.name)+'</h2></div></div>'+
    '<div class="muted" style="font-size:12.5px">'+esc(q.desc)+'</div>'+
    '<div class="qbar"><i style="width:'+q.pct+'%"></i></div>'+
    '<div class="row"><span class="pill info">'+q.done+' / '+q.total+' 項目クリア</span>'+
      '<span class="pill gold">+'+num(q.xp)+' XP</span><span class="pill gold">+'+num(q.bp)+' BP</span>'+
      '<div class="spacer" style="flex:1"></div><button class="btn sm pri" data-go="quests">クエストを見る</button></div>'+
  '</div>':'')+

  '<div class="grid g3" style="margin-top:12px">'+
    '<button class="card tight" style="text-align:left;cursor:pointer" data-lib="1">'+
      '<div class="eyebrow">LIBRARY</div><div style="font-weight:800;font-size:14px;margin:3px 0">マニュアル図書館</div>'+
      '<div class="tiny">生き物図鑑・安全・設営・接客・改善事例。読んでそのまま認定に挑戦できます。</div></button>'+
    '<button class="card tight" style="text-align:left;cursor:pointer" data-go="report">'+
      '<div class="eyebrow">RECOVERY QUEST</div><div style="font-weight:800;font-size:14px;margin:3px 0">気づき・改善を報告</div>'+
      '<div class="tiny">失敗も、次の成長につなげよう。報告・分析・対策・効果・標準化で最大 '+
      num((c.recoverySteps||[]).reduce((s,x)=>s+(+x.bp||0),0))+' BP。</div></button>'+
    '<button class="card tight" style="text-align:left;cursor:pointer" data-go="skills">'+
      '<div class="eyebrow">SKILL TREE</div><div style="font-weight:800;font-size:14px;margin:3px 0">スキルを認定申請</div>'+
      '<div class="tiny">'+St.M.skills.length+'項目のスキルマスター。自己評価を出すと評価者が実技確認します。</div></button>'+
  '</div>'+
  (window.Keiei? Keiei.homeCard() : '')+
  sixKeysCard()+
  '<div class="tiny" style="margin-top:14px;text-align:center">'+
    (c.mode==='official'?'正式運用モードです。':'試験評価モードです。XP・BP・賞与試算はすべて仮の数値であり、正式な報酬・職位・権限には連動しません。')+
  '</div>';
  $$('[data-go]').forEach(b=>b.onclick=()=>{St.tab=b.dataset.go;render();window.scrollTo(0,0);});
  $$('[data-lib]').forEach(b=>b.onclick=()=>openLibrary());
}

/* ============ マニュアル図書館 ============ */
function openLibrary(){
  const pub=St.M.manuals.filter(m=>m.published||St.isAdmin);
  const cats=[];
  pub.forEach(m=>{ if(cats.indexOf(m.cat)<0) cats.push(m.cat); });
  const body='<input type="text" id="lq" placeholder="生体名・作業・マニュアルを検索">'+
    '<div id="lb" style="margin-top:12px"></div>';
  openModal('AQUA CARAVAN LIBRARY','アクアキャラバン図書館',body,root=>{
    const draw=q=>{
      const list=pub.filter(m=>!q||(m.title+m.body+m.cat).indexOf(q)>=0);
      $('#lb',root).innerHTML= cats.map(c=>{
        const g=list.filter(m=>m.cat===c); if(!g.length) return '';
        return '<div class="sect" style="margin-top:14px">'+esc(c)+'</div>'+g.map(m=>
          '<div class="card tight" style="margin-top:8px;cursor:pointer" data-man="'+esc(m.id)+'">'+
          '<div class="row"><b style="font-size:13.5px">'+esc(m.title)+'</b>'+
          (m.published?'':'<span class="pill warn">下書き</span>')+
          '<div style="flex:1"></div><span class="tiny">v'+(m.version||1)+'</span></div>'+
          '<div class="tiny" style="white-space:pre-wrap;margin-top:5px">'+esc((m.body||'').slice(0,90))+'…</div></div>'
        ).join('');
      }).join('') || '<div class="empty">該当するマニュアルがありません</div>';
      $$('[data-man]',root).forEach(e=>e.onclick=()=>openManualView(e.dataset.man));
    };
    draw(''); $('#lq',root).oninput=e=>draw(e.target.value);
  });
}
function openManualView(id){
  const m=St.M.manuals.find(x=>x.id===id); if(!m) return;
  const rel=(m.relatedSkills||[]).map(i=>St.M.skills.find(s=>s.id===i)).filter(Boolean);
  const body='<div class="row"><span class="pill info">'+esc(m.cat||'')+'</span>'+
    '<span class="pill">v'+(m.version||1)+'</span>'+(m.published?'<span class="pill ok">公開中</span>':'<span class="pill warn">下書き</span>')+'</div>'+
    '<div style="white-space:pre-wrap;margin-top:12px;font-size:13.5px;line-height:1.85">'+esc(m.body||'')+'</div>'+
    (rel.length?'<div class="sect">関連スキル（読んだらそのまま挑戦できます）</div>'+rel.map(s=>
      '<div class="sk" data-skill3="'+esc(s.id)+'"><div class="nm">'+esc(s.name)+
      '<em><span class="stars r'+s.rarity+'">'+stars(s.rarity)+'</span> +'+s.xp+' XP</em></div>'+
      '<span class="pill">挑戦</span></div>').join(''):'')+
    (St.isAdmin?'<button class="btn sm" id="medit" style="margin-top:13px">このマニュアルを編集</button>':'');
  openModal('MANUAL '+m.id,m.title,body,root=>{
    $$('[data-skill3]',root).forEach(e=>e.onclick=()=>{closeModal();openSkill(e.dataset.skill3,St.my?St.my.id:null);});
    const b=$('#medit',root); if(b) b.onclick=()=>{closeModal();editManual(m);};
  });
}
function sixKeysCard(){
  const c=St.M.config||{}; const ks=c.sixKeys||[];
  if(!ks.length) return '';
  return '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">AQUALINK SIX KEYS</div>'+
   '<h2>迷ったときの判断順序</h2></div></div>'+
   '<div class="grid g3">'+ks.map(k=>
     '<div style="display:flex;gap:9px;align-items:flex-start;padding:7px 0">'+
     '<div style="width:22px;height:22px;border-radius:7px;flex:0 0 auto;display:grid;place-items:center;'+
     'background:rgba(245,192,74,.14);border:1px solid rgba(245,192,74,.4);color:#fcd34d;font-size:11px;font-weight:900">'+k.n+'</div>'+
     '<div><b style="font-size:12.5px">'+esc(k.ja)+'</b> <span class="tiny">'+esc(k.en)+'</span>'+
     '<div class="tiny">'+esc(k.d)+'</div></div></div>').join('')+'</div>'+
   '<div class="tiny" style="margin-top:8px">法令遵守・人権尊重はすべての判断の前提です。</div></div>';
}
function noStaffCard(){
  const open = St.staff.filter(s=>!s.userId && s.active!==false);
  return '<div class="card"><div class="hd"><div><div class="eyebrow">WELCOME</div><h2>スタッフ登録が必要です</h2></div></div>'+
   '<div class="muted">このアカウントはまだスタッフとして登録されていません。'+
   (open.length?'下の一覧からご自身の名前を選んでください。':'管理者に招待を依頼してください。')+'</div>'+
   (open.length?'<div class="row" style="margin-top:12px">'+
     '<select id="claimsel" style="flex:1;min-width:170px">'+
       open.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('')+'</select>'+
     '<button class="btn pri" id="claimbtn">このアカウントと紐づける</button></div>'+
     '<div class="tiny" style="margin-top:7px">紐づけは一度だけです。名前がない場合は管理者に追加を依頼してください。</div>':'')+
   (St.isAdmin?'<div class="sect">管理者の方</div>'+
    '<div class="row"><input type="text" id="selfname" placeholder="お名前（例：山縣 裕太）" style="flex:1;min-width:170px">'+
    '<button class="btn" id="selfreg">新しく自分を登録する</button></div>':'')+
   '</div>';
}
function bindNoStaff(){
  const cb=$('#claimbtn');
  if(cb) cb.onclick=async()=>{
    const id=$('#claimsel').value;
    const st=St.staff.find(x=>x.id===id); if(!st) return;
    if(st.userId) return toast('このスタッフは既に紐づけ済みです','bad');
    cb.disabled=true;
    try{
      const upd=Object.assign({},st,{userId:St.uid});
      await docSet(PATH.STAFF+'/'+id,upd);
      const i=St.staff.findIndex(x=>x.id===id); if(i>=0) St.staff[i]=upd;
      St.my=upd; St.viewStaffId=id;
      toast('紐づけました','ok'); render();
    }catch(e){ toast('紐づけに失敗しました：'+e.message,'bad'); cb.disabled=false; }
  };
  const b=$('#selfreg'); if(!b) return;
  b.onclick=async()=>{
    const n=$('#selfname').value.trim(); if(!n) return toast('お名前を入力してください','bad');
    const id=uid('st');
    await saveStaff({id,userId:St.uid,name:n,role:'アクアエデュケーター',title:'ADVENTURER',
      rankS:'',rankM:'',titles:[],joined:todayISO(),active:true,payTarget:true,workRatio:100,targetScale:1,isEvaluator:true});
    toast('登録しました','ok'); render();
  };
}
function nextQuestFor(sid){
  const list=(St.M.quests||[]).filter(q=>q.active!==false && q.type!=='recovery');
  for(const q of list){
    const ids=q.skillIds||[]; if(!ids.length) continue;
    const done=ids.filter(i=>skillLevel(sid,i)>=3).length;
    if(done<ids.length) return {name:q.name,desc:q.desc,done,total:ids.length,
      pct:Math.round(done/ids.length*100),xp:q.xp,bp:q.bp,id:q.id};
  }
  return null;
}

/* ============ スキルツリー ============ */
function viewSkills(v){
  const sid=St.viewStaffId||(St.my&&St.my.id);
  const f=St.skillFilter;
  const total=St.M.skills.length;
  const cert=sid?certifiedCount(sid,3):0;
  const staffSel = St.isAdmin && St.staff.length>1 ?
    '<select id="vstaff" style="max-width:190px">'+St.staff.map(s=>
      '<option value="'+esc(s.id)+'"'+(s.id===sid?' selected':'')+'>'+esc(s.name)+'</option>').join('')+'</select>' : '';
  v.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">SKILL MASTER</div><h2>スキルツリー</h2></div>'+
     '<div class="spacer" style="flex:1"></div><div style="text-align:right"><div class="bigmoney" style="font-size:24px">'+cert+' / '+total+'</div>'+
     '<div class="tiny">認定済み（習得度3以上）</div></div></div>'+
     '<div class="row">'+staffSel+
       '<input type="text" id="sq" placeholder="スキル名で検索" value="'+esc(f.q)+'" style="flex:1;min-width:150px">'+
       '<select id="sr" style="max-width:120px"><option value="">難易度すべて</option>'+
         [1,2,3,4,5].map(r=>'<option value="'+r+'"'+(f.rarity==String(r)?' selected':'')+'>★'+r+'</option>').join('')+'</select>'+
       '<select id="so" style="max-width:150px">'+
         ['','mine','todo','required'].map(k=>'<option value="'+k+'"'+(f.only===k?' selected':'')+'>'+
          ({'':'すべて表示','mine':'認定済みのみ','todo':'未認定のみ','required':'必須安全のみ'}[k])+'</option>').join('')+'</select>'+
       (St.isAdmin?'<button class="btn sm" id="skexp">CSV書出</button><button class="btn sm" id="skadd">＋追加</button>':'')+
     '</div></div>'+
   '<div style="margin-top:12px" id="cats"></div>';

  const draw=()=>{
    const wrap=$('#cats'); wrap.innerHTML=St.M.cats.map(cat=>{
      let list=St.M.skills.filter(s=>s.cat===cat.id && s.active!==false);
      if(f.q) list=list.filter(s=>s.name.indexOf(f.q)>=0);
      if(f.rarity) list=list.filter(s=>String(s.rarity)===f.rarity);
      if(f.only==='required') list=list.filter(s=>s.required);
      const all=St.M.skills.filter(s=>s.cat===cat.id && s.active!==false);
      const done=sid?all.filter(s=>skillLevel(sid,s.id)>=3).length:0;
      if(f.only==='mine') list=list.filter(s=>skillLevel(sid,s.id)>=3);
      if(f.only==='todo') list=list.filter(s=>skillLevel(sid,s.id)<3);
      const open=St.openCats[cat.id];
      return '<div class="cat'+(open?' open':'')+'" data-cat="'+esc(cat.id)+'">'+
       '<div class="cathd"><span class="catdot" style="color:'+esc(cat.color)+';background:'+esc(cat.color)+'"></span>'+
       '<div class="catname">'+esc(cat.name)+'<small>'+esc(cat.sub||'')+'</small></div>'+
       '<div class="catcnt">'+done+' / '+all.length+'</div></div>'+
       '<div class="catbar"><i style="width:'+(all.length?Math.round(done/all.length*100):0)+'%"></i></div>'+
       '<div class="catbody">'+(list.length?list.map(s=>{
          const d=sid?skillLevel(sid,s.id):-1;
          const pend=St.apps.some(a=>a.staffId===sid&&a.skillId===s.id&&a.status==='pending');
          return '<div class="sk" data-skill="'+esc(s.id)+'">'+
            '<span class="no">'+String(s.no).padStart(3,'0')+'</span>'+
            '<div class="nm">'+esc(s.name)+
              '<em><span class="stars r'+s.rarity+'">'+stars(s.rarity)+'</span> +'+s.xp+' XP / +'+s.bp+' BP'+
              (s.required?' ・<span style="color:#fca5a5">必須安全</span>':'')+
              (pend?' ・<span style="color:#fcd34d">申請中</span>':'')+'</em></div>'+
            '<div class="dlv'+(d>0?' d'+d:'')+'">'+(d<0?'–':d)+'</div></div>';
        }).join(''):'<div class="empty">該当するスキルがありません</div>')+'</div></div>';
    }).join('');
    $$('.cathd').forEach(h=>h.onclick=()=>{ const id=h.parentElement.dataset.cat;
      St.openCats[id]=!St.openCats[id]; draw(); });
    $$('[data-skill]').forEach(e=>e.onclick=ev=>{ ev.stopPropagation(); openSkill(e.dataset.skill,sid); });
  };
  draw();
  $('#sq').oninput=e=>{f.q=e.target.value;draw();};
  $('#sr').onchange=e=>{f.rarity=e.target.value;draw();};
  $('#so').onchange=e=>{f.only=e.target.value;draw();};
  if($('#vstaff')) $('#vstaff').onchange=e=>{St.viewStaffId=e.target.value;viewSkills(v);};
  if($('#skexp')) $('#skexp').onclick=()=>download('skill_master.csv',toCSV(St.M.skills.map(s=>({
    id:s.id,cat:s.cat,no:s.no,name:s.name,rarity:s.rarity,type:s.typeLabel,required:s.required?1:0,
    xp:s.xp,bp:s.bp,checks:(s.checks||[]).map(c=>(c.required?'*':'')+c.text).join(' / '),version:s.version
  }))));
  if($('#skadd')) $('#skadd').onclick=()=>editSkill(null);
}

/* --- スキル詳細 / 自己評価申請 --- */
function openSkill(skillId,sid){
  const s=St.M.skills.find(x=>x.id===skillId); if(!s) return;
  const cat=St.M.cats.find(c=>c.id===s.cat)||{};
  const cur=sid?skillLevel(sid,skillId):-1;
  const mine = St.my && sid===St.my.id;
  const hist=St.evals.filter(e=>e.staffId===sid&&e.skillId===skillId)
                     .sort((a,b)=>(b.approvedAt||'').localeCompare(a.approvedAt||''));
  const pend=St.apps.find(a=>a.staffId===sid&&a.skillId===skillId&&a.status==='pending');
  const man=St.M.manuals.find(m=>(m.relatedSkills||[]).indexOf(skillId)>=0);
  const body=
   '<div class="row" style="margin-bottom:10px"><span class="pill" style="border-color:'+esc(cat.color||'#888')+';color:'+esc(cat.color||'#888')+'">'+esc(cat.name||'')+'</span>'+
     '<span class="pill gold">'+stars(s.rarity)+'</span>'+
     '<span class="pill">'+esc(s.typeLabel||'')+'</span>'+
     (s.required?'<span class="pill bad">必須安全スキル</span>':'')+
     '<span class="pill info">+'+s.xp+' XP / +'+s.bp+' BP</span></div>'+
   (s.purpose?'<div class="muted" style="margin-bottom:10px">'+esc(s.purpose)+'</div>':'')+
   '<div class="sect" style="margin-top:4px">現在の習得度</div>'+
   '<div class="row">'+(St.M.config.levels||[]).map(l=>
      '<span class="pill'+(cur===l.d?' ok':'')+'">'+l.d+' '+esc(l.n)+'</span>').join('')+'</div>'+
   '<div class="tiny" style="margin-top:6px">'+(cur<0?'まだ評価機会がありません（未評価）。能力不足とは区別されます。':esc((St.M.config.levels||[])[cur]?St.M.config.levels[cur].x:''))+'</div>'+
   (man?'<div class="sect">関連マニュアル</div><div class="card tight"><b style="font-size:13px">'+esc(man.title)+'</b>'+
     '<div class="tiny" style="white-space:pre-wrap;margin-top:5px">'+esc(man.body)+'</div></div>':'')+
   '<div class="sect">評価チェックリスト</div>'+
   '<div id="chks">'+(s.checks||[]).map((c,i)=>
     '<div class="chk"><div class="ct">'+(c.required?'<span class="pill bad" style="margin-right:5px">必須</span>':'')+esc(c.text)+'</div>'+
     '<div class="seg" data-i="'+i+'">'+
       '<button data-v="3">できた</button><button data-v="2">補助あり</button>'+
       '<button data-v="1">要練習</button><button data-v="0">未確認</button></div></div>').join('')+'</div>'+
   (pend?'<div class="card tight" style="margin-top:12px;border-color:rgba(251,191,36,.4)">'+
      '<b style="font-size:13px;color:#fcd34d">申請中です</b><div class="tiny">'+esc(pend.createdAt||'').slice(0,10)+
      ' に習得度'+pend.selfLevel+'で申請済み。評価者の実技確認をお待ちください。</div></div>':'')+
   (mine&&!pend?'<div class="fld" style="margin-top:12px"><label class="fl">自己評価コメント（任意）</label>'+
      '<textarea id="snote" placeholder="どこまでできるようになったか、証拠（実技記録・写真・成果物）を書いてください"></textarea></div>'+
      '<button class="btn pri" id="sapply" style="width:100%">この内容で認定申請する</button>'+
      '<div class="tiny" style="margin-top:7px">自己評価と正式認定は分かれています。本人による自己承認はできません。'+
      (s.required?'必須安全スキルは全チェック合格が認定条件です。':'')+'</div>':'')+
   (St.isAdmin?'<div class="row" style="margin-top:12px"><button class="btn sm" id="sedit">マスターを編集</button>'+
      (sid&&!mine?'<button class="btn sm pri" id="sdirect">この場で認定する</button>':'')+'</div>':'')+
   (hist.length?'<div class="sect">認定履歴</div><div class="scroll"><table><tr><th>日</th><th>習得度</th><th>評価者</th><th>コメント</th></tr>'+
     hist.map(h=>'<tr><td>'+esc((h.approvedAt||'').slice(0,10))+'</td><td>'+h.level+' '+esc(LVNAME[h.level]||'')+'</td>'+
     '<td>'+esc(h.evaluatorName||'')+'</td><td>'+esc(h.comment||'')+'</td></tr>').join('')+'</table></div>':'');

  openModal('SKILL '+s.id, s.name, body, root=>{
    const vals={};
    $$('.seg',root).forEach(seg=>{
      seg.querySelectorAll('button').forEach(b=>b.onclick=()=>{
        seg.querySelectorAll('button').forEach(x=>x.className='');
        const vv=+b.dataset.v; b.className='on'+(vv===0?' no':vv<3?' mid':'');
        vals[seg.dataset.i]=vv; updateSummary();
      });
    });
    const sum=document.createElement('div'); sum.className='tiny'; sum.style.marginTop='8px';
    const chks=$('#chks',root); if(chks) chks.appendChild(sum);
    function reqOK(){ return (s.checks||[]).every((c,i)=>!c.required || vals[i]===3); }
    function updateSummary(){
      const n=(s.checks||[]).filter((c,i)=>vals[i]===3).length;
      sum.innerHTML='合格項目数 <b style="color:var(--gold)">'+n+' / '+(s.checks||[]).length+'</b>'+
        (reqOK()?' ・必須項目はすべて確認済み':' ・必須項目が未確認です');
    }
    updateSummary();
    const ap=$('#sapply',root);
    if(ap) ap.onclick=async()=>{
      const n=(s.checks||[]).filter((c,i)=>vals[i]===3).length, t=(s.checks||[]).length;
      let lv = n===0?1 : (n===t? 3 : 2);
      if(!reqOK()) lv=Math.min(lv,2);
      ap.disabled=true; ap.textContent='送信中…';
      try{ await submitApplication(skillId,lv,vals,$('#snote',root)?$('#snote',root).value:'');
        closeModal(); toast('認定申請を送信しました','ok'); render(); }
      catch(e){ toast('申請に失敗しました：'+e.message,'bad'); ap.disabled=false; ap.textContent='この内容で認定申請する'; }
    };
    const se=$('#sedit',root); if(se) se.onclick=()=>{closeModal();editSkill(s);};
    const sd=$('#sdirect',root); if(sd) sd.onclick=async()=>{
      const n=(s.checks||[]).filter((c,i)=>vals[i]===3).length, t=(s.checks||[]).length;
      if(s.required && !reqOK()) return toast('必須項目をすべて確認してください','bad');
      const lv = n===t? 3 : 2;
      const fake={id:uid('ap'),staffId:sid,skillId,selfLevel:lv,checks:vals,status:'pending',
        createdAt:new Date().toISOString()};
      await docSet(PATH.APPS+'/'+fake.id,fake); St.apps.push(fake);
      try{ const g=await approveApplication(fake,lv,'現場で直接認定',vals);
        closeModal(); fx('SKILL UNLOCKED', s.name, '+'+g.gained+' XP　+'+g.gainedBP+' BP'); render(); }
      catch(e){ toast(e.message,'bad'); }
    };
  });
}

/* ============ クエスト ============ */
function viewQuests(v){
  const sid=St.viewStaffId||(St.my&&St.my.id);
  const qs=(St.M.quests||[]).filter(q=>q.active!==false);
  const prog=q=>{ const ids=q.skillIds||[]; if(!ids.length) return null;
    const done=ids.filter(i=>skillLevel(sid,i)>=3).length;
    return {done,total:ids.length,pct:Math.round(done/ids.length*100)}; };
  v.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">QUEST BOARD</div><h2>クエスト</h2></div>'+
    (St.isAdmin?'<div class="spacer" style="flex:1"></div><button class="btn sm" id="qadd">＋追加</button>':'')+'</div>'+
    '<div class="muted" style="font-size:12.5px">挑戦したいクエストを選び、必要なスキルを認定していくと達成になります。難しいクエストほど報酬が大きくなります。</div></div>'+
   '<div class="grid g2" style="margin-top:12px">'+qs.map(q=>{
     const p=prog(q);
     const done=p&&p.done===p.total;
     return '<div class="quest'+(done?' done':'')+'" data-q="'+esc(q.id)+'" style="cursor:pointer">'+
      '<div class="row"><span class="pill gold">'+stars(q.rarity||3)+'</span>'+
        '<span class="pill info">'+esc(({skill:'スキル認定',safety:'安全',field:'現場運営',recovery:'リカバリー',team:'チーム',spec:'専門'})[q.type]||q.type)+'</span>'+
        (done?'<span class="pill ok">達成</span>':'')+'</div>'+
      '<div class="qt">'+esc(q.name)+'</div>'+
      '<div class="tiny">'+esc(q.desc||'')+'</div>'+
      (p?'<div class="qbar"><i style="width:'+p.pct+'%"></i></div><div class="tiny">'+p.done+' / '+p.total+' 項目クリア</div>':
         '<div class="qbar"><i style="width:0%"></i></div><div class="tiny">報告画面から進めます</div>')+
      '<div class="row" style="margin-top:7px"><span class="pill gold">+'+num(q.xp)+' XP</span><span class="pill gold">+'+num(q.bp)+' BP</span></div>'+
     '</div>';
   }).join('')+'</div>'+
   recoveryCard();
  $$('[data-q]').forEach(e=>e.onclick=()=>openQuest(e.dataset.q,sid));
  if($('#qadd')) $('#qadd').onclick=()=>editQuest(null);
  const rb=$('#gorep'); if(rb) rb.onclick=()=>{St.tab='report';render();};
}
function recoveryCard(){
  const steps=(St.M.config||{}).recoverySteps||[];
  const max=steps.reduce((s,x)=>s+(+x.bp||0),0);
  return '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">RECOVERY QUEST</div>'+
   '<h2>失敗を成長に変えるクエスト</h2></div></div>'+
   '<div class="steps">'+steps.map(s=>
     '<div class="stp"><div class="n">'+s.step+'</div><div class="b"><b>'+esc(s.name)+'</b>'+
     '<div class="tiny">'+esc(s.desc)+'</div></div>'+
     '<span class="pill gold" style="align-self:flex-start">+'+s.bp+' BP</span></div>').join('')+'</div>'+
   '<div class="row" style="margin-top:4px"><div class="tiny" style="flex:1">一連の改善を完遂した場合の最大報酬（仮）</div>'+
   '<div class="bigmoney" style="font-size:26px">'+max+' BP</div></div>'+
   '<div class="tiny" style="margin-top:8px">問題を発生させたことではなく、発見し、正直に報告し、解決し、再発を防止したことを評価します。'+
   '報告ポイントには期間上限があり、同一原因の重複加点は行いません。安全上の問題は、ポイント申請より緊急対応・報告が優先です。</div>'+
   '<button class="btn pri" id="gorep" style="width:100%;margin-top:11px">気づき・改善を報告する</button></div>';
}
function openQuest(qid,sid){
  const q=(St.M.quests||[]).find(x=>x.id===qid); if(!q) return;
  const ids=q.skillIds||[];
  const body='<div class="muted">'+esc(q.desc||'')+'</div>'+
   '<div class="row" style="margin-top:10px"><span class="pill gold">'+stars(q.rarity||3)+'</span>'+
   '<span class="pill gold">+'+num(q.xp)+' XP</span><span class="pill gold">+'+num(q.bp)+' BP</span></div>'+
   (ids.length?'<div class="sect">達成に必要なスキル</div>'+ids.map(i=>{
     const s=St.M.skills.find(x=>x.id===i); if(!s) return '';
     const d=skillLevel(sid,i);
     return '<div class="sk" data-skill2="'+esc(i)+'"><div class="nm">'+esc(s.name)+
       '<em><span class="stars r'+s.rarity+'">'+stars(s.rarity)+'</span></em></div>'+
       '<div class="dlv'+(d>0?' d'+d:'')+'">'+(d<0?'–':d)+'</div></div>';
   }).join(''):'<div class="sect">進め方</div><div class="tiny">報告画面からリカバリークエストを起票してください。</div>')+
   (St.isAdmin?'<button class="btn sm" id="qedit" style="margin-top:14px">クエストを編集</button>':'');
  openModal('QUEST '+q.id,q.name,body,root=>{
    $$('[data-skill2]',root).forEach(e=>e.onclick=()=>{closeModal();openSkill(e.dataset.skill2,sid);});
    const qe=$('#qedit',root); if(qe) qe.onclick=()=>{closeModal();editQuest(q);};
  });
}

/* ============ 報告（リカバリークエスト・感謝） ============ */
const RKIND=['ヒヤリハット','お客様からのご指摘','自分のミス','生体の異常','機材の故障・不足','知識不足','その他の気づき'];
function viewReport(v){
  const sid=St.my?St.my.id:null;
  const mine=St.reports.filter(r=>r.staffId===sid).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
  const per=curPeriod();
  const cap=((St.M.config||{}).reportCap||{}).perPeriod||10;
  const used=St.reports.filter(r=>r.staffId===sid&&r.periodId===(per?per.id:'')).length;
  v.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">RECOVERY QUEST</div><h2>気づき・改善を報告</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">問題を起こしたことは評価を下げません。発見して報告したこと、原因を調べたこと、再発しない仕組みにしたことを評価します。</div>'+
   '<div class="row" style="margin-top:10px"><span class="pill '+(used>=cap?'bad':'info')+'">今期の報告 '+used+' / '+cap+' 件</span>'+
    '<span class="pill">'+esc(per?per.name:'期間未設定')+'</span></div>'+
   '<button class="btn pri" id="newrep" style="width:100%;margin-top:11px"'+(sid?'':' disabled')+'>新しい報告を起票する</button>'+
   '<div class="tiny" style="margin-top:7px">安全上の問題がある場合は、アプリ入力より先に緊急対応・口頭報告を行ってください。</div></div>'+

   '<div class="sect">自分の改善クエスト</div>'+
   (mine.length? mine.map(r=>reportRow(r)).join('') : '<div class="card"><div class="empty">まだ報告はありません</div></div>')+

   '<div class="sect">仲間への感謝</div>'+
   '<div class="card"><div class="muted" style="font-size:12.5px">助けてもらったこと、教えてもらったことを記録します。具体的な貢献内容を評価者が承認したものがBP加点の対象です。自動加点はしません。</div>'+
   '<button class="btn" id="newthx" style="width:100%;margin-top:10px"'+(sid?'':' disabled')+'>感謝を送る</button></div>'+
   (St.thanks.filter(t=>t.toId===sid||t.fromId===sid).length?
     '<div class="card" style="margin-top:10px"><div class="scroll"><table><tr><th>日</th><th>From</th><th>To</th><th>内容</th><th>状態</th></tr>'+
     St.thanks.filter(t=>t.toId===sid||t.fromId===sid).map(t=>{
       const f=St.staff.find(s=>s.id===t.fromId),g=St.staff.find(s=>s.id===t.toId);
       return '<tr><td>'+esc((t.at||'').slice(0,10))+'</td><td>'+esc(f?f.name:'')+'</td><td>'+esc(g?g.name:'')+'</td>'+
        '<td>'+esc(t.detail||'')+'</td><td>'+statusPill(t.status)+'</td></tr>';}).join('')+'</table></div></div>':'');
  if($('#newrep')) $('#newrep').onclick=()=>editReport(null);
  if($('#newthx')) $('#newthx').onclick=()=>editThanks();
  $$('[data-rep]').forEach(e=>e.onclick=()=>editReport(St.reports.find(r=>r.id===e.dataset.rep)));
}
function statusPill(s){
  if(s==='approved') return '<span class="pill ok">承認</span>';
  if(s==='rejected') return '<span class="pill bad">差戻し</span>';
  return '<span class="pill warn">確認待ち</span>';
}
function reportRow(r){
  const steps=(St.M.config||{}).recoverySteps||[];
  const got=steps.filter(s=>s.step<=(r.stageApproved||0)).reduce((a,b)=>a+(+b.bp||0),0);
  return '<div class="card tight" data-rep="'+esc(r.id)+'" style="cursor:pointer;margin-top:9px">'+
   '<div class="row"><span class="pill">'+esc(r.kind||'')+'</span>'+statusPill(r.status)+
   '<span class="pill gold">段階 '+(r.stageApproved||0)+' / 5</span>'+
   (got?'<span class="pill gold">+'+got+' BP</span>':'')+
   '<div style="flex:1"></div><span class="tiny">'+esc((r.createdAt||'').slice(0,10))+'</span></div>'+
   '<div style="font-weight:800;font-size:13.5px;margin-top:5px">'+esc(r.title||'（無題）')+'</div>'+
   '<div class="qbar"><i style="width:'+((r.stageApproved||0)/5*100)+'%"></i></div>'+
   '<div class="tiny">'+esc((r.situation||'').slice(0,70))+'</div></div>';
}
function editReport(r){
  const isNew=!r; const steps=(St.M.config||{}).recoverySteps||[];
  const per=curPeriod();
  r=r||{id:uid('rp'),staffId:St.my?St.my.id:'',kind:RKIND[0],title:'',situation:'',cause:'',action:'',
    effect:'',standard:'',stage:1,stageApproved:0,status:'pending',caseId:'',
    periodId:per?per.id:'',createdAt:new Date().toISOString()};
  const own = St.my && r.staffId===St.my.id;
  const ro = !own && !St.isAdmin;
  const F=(k,label,ph,hint)=>'<div class="fld"><label class="fl">'+label+'</label>'+
    '<textarea id="r_'+k+'" placeholder="'+esc(ph)+'"'+(ro?' disabled':'')+'>'+esc(r[k]||'')+'</textarea>'+
    (hint?'<div class="tiny">'+esc(hint)+'</div>':'')+'</div>';
  const body=
   '<div class="fld"><label class="fl">種類</label><select id="r_kind"'+(ro?' disabled':'')+'>'+
     RKIND.map(k=>'<option'+(r.kind===k?' selected':'')+'>'+esc(k)+'</option>').join('')+'</select></div>'+
   '<div class="fld"><label class="fl">件名</label><input type="text" id="r_title" value="'+esc(r.title||'')+'" placeholder="例：タッチプール横の床が濡れて滑りやすかった"'+(ro?' disabled':'')+'></div>'+
   F('situation','① 問題・現状','何が、いつ、どの程度起きているか')+
   F('cause','② 原因と証拠','現物・記録で確認した原因は何か','原因を個人の注意不足で終わらせないでください。')+
   F('action','③ 対策・担当・期限','誰が、何を、いつまでに実施するか')+
   F('effect','④ 効果測定','改善前の値／改善後の値／品質・安全の確認')+
   F('standard','⑤ 標準化・横展開','誰でも再現できる方法／見直し日')+
   '<div class="sect">承認された段階</div>'+
   '<div class="steps">'+steps.map(s=>
     '<div class="stp'+((r.stageApproved||0)>=s.step?' on':'')+'"><div class="n">'+s.step+'</div>'+
     '<div class="b"><b>'+esc(s.name)+'</b><div class="tiny">'+esc(s.desc)+'</div></div>'+
     '<span class="pill'+((r.stageApproved||0)>=s.step?' ok':'')+'">+'+s.bp+' BP</span></div>').join('')+'</div>'+
   (St.isAdmin?'<div class="card tight" style="margin-top:12px;border-color:rgba(245,192,74,.35)">'+
     '<div class="eyebrow">評価者</div>'+
     '<div class="fld" style="margin-top:6px"><label class="fl">承認する段階</label>'+
       '<select id="r_app">'+[0,1,2,3,4,5].map(n=>'<option value="'+n+'"'+((r.stageApproved||0)===n?' selected':'')+'>'+n+' 段階まで承認</option>').join('')+'</select></div>'+
     '<div class="fld"><label class="fl">案件ID（同一原因の重複加点防止）</label>'+
       '<input type="text" id="r_case" value="'+esc(r.caseId||'')+'" placeholder="例：CASE-2027-013"></div>'+
     '<div class="row"><button class="btn pri sm" id="r_ok">承認して加点</button>'+
       '<button class="btn sm danger" id="r_ng">差し戻す</button></div></div>':'')+
   (!ro?'<button class="btn pri" id="r_save" style="width:100%;margin-top:13px">保存する</button>':'');
  openModal(isNew?'NEW RECOVERY QUEST':'RECOVERY QUEST', isNew?'気づき・改善の報告':(r.title||'改善クエスト'), body, root=>{
    const read=()=>{ ['kind','title','situation','cause','action','effect','standard'].forEach(k=>{
        const el=$('#r_'+k,root); if(el) r[k]=el.value; });
      r.stage = r.standard?5 : r.effect?4 : r.action?3 : r.cause?2 : 1; };
    const sv=$('#r_save',root);
    if(sv) sv.onclick=async()=>{ read(); if(!r.title) return toast('件名を入力してください','bad');
      sv.disabled=true; try{ await saveReport(r); closeModal(); toast('保存しました','ok'); render(); }
      catch(e){ toast('保存に失敗しました','bad'); sv.disabled=false; } };
    const ok=$('#r_ok',root);
    if(ok) ok.onclick=async()=>{
      read();
      const to=+$('#r_app',root).value, from=r.stageApproved||0;
      r.caseId=$('#r_case',root).value;
      if(to<=from && to!==0) return toast('すでにその段階まで承認済みです','bad');
      const add=steps.filter(s=>s.step>from&&s.step<=to).reduce((a,b)=>a+(+b.bp||0),0);
      r.stageApproved=to; r.status= to>0?'approved':'pending';
      r.approvedBy=St.uid; r.approvedAt=new Date().toISOString();
      try{
        await saveReport(r);
        if(add) await grantPoints(r.staffId,Math.round(add*1.5),add,'recovery','改善クエスト：'+r.title,'report',r.id);
        if(to>=5){ const sp=((St.M.config||{}).spot||{}).recoveryStandardized||0;
          if(sp) toast('標準化達成：スポット報酬 '+yen(sp)+' の対象です'); }
        closeModal(); fx('RECOVERY','+'+add+' BP',r.title); render();
      }catch(e){ toast('承認に失敗しました：'+e.message,'bad'); }
    };
    const ng=$('#r_ng',root);
    if(ng) ng.onclick=async()=>{ read(); r.status='rejected'; await saveReport(r); closeModal(); toast('差し戻しました'); render(); };
  });
}
function editThanks(){
  const others=St.staff.filter(s=>s.active!==false && (!St.my||s.id!==St.my.id));
  const body='<div class="fld"><label class="fl">だれに</label><select id="t_to">'+
     others.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('')+'</select></div>'+
   '<div class="fld"><label class="fl">具体的な貢献内容</label>'+
     '<textarea id="t_detail" placeholder="例：クラゲ水槽の設営で手順を教えてもらい、次回から自分でできるようになった"></textarea>'+
     '<div class="tiny">「ありがとう」だけでは加点対象になりません。何をしてもらい、何ができるようになったかを書いてください。</div></div>'+
   '<button class="btn pri" id="t_save" style="width:100%">送る</button>';
  openModal('THANKS','仲間への感謝',body,root=>{
    $('#t_save',root).onclick=async()=>{
      const d=$('#t_detail',root).value.trim(); if(d.length<10) return toast('貢献内容を具体的に書いてください','bad');
      const per=curPeriod();
      const o={id:uid('th'),fromId:St.my.id,toId:$('#t_to',root).value,detail:d,status:'pending',
        at:new Date().toISOString(),periodId:per?per.id:'',bp:0};
      try{ await saveThanks(o); closeModal(); toast('送りました。評価者の承認後に加点されます','ok'); render(); }
      catch(e){ toast('送信に失敗しました','bad'); }
    };
  });
}

/* ============ マイページ ============ */
function viewMypage(v){
  const st=St.my; if(!st){ v.innerHTML=noStaffCard(); bindNoStaff(); return; }
  const sid=st.id, X=xpOf(sid), L=lvFromXP(X), per=curPeriod();
  const ev=per?evaluate(sid,per.id):null;
  const myTitles=(st.titles||[]).map(t=>St.M.titles.find(x=>x.id===t)).filter(Boolean);
  const nS=nextRank(sid,'S'), nM=nextRank(sid,'M');
  const rdS=rankReady(sid,nS), rdM=rankReady(sid,nM);
  const c=St.M.config||{};
  const hist=St.xp.filter(e=>e.staffId===sid).sort((a,b)=>(b.at||'').localeCompare(a.at||'')).slice(0,30);
  v.innerHTML=
   '<div class="card"><div class="hd"><div class="avatar" style="width:48px;height:48px;font-size:17px;border-radius:14px">'+esc(st.name.slice(0,1))+'</div>'+
     '<div><div class="eyebrow">PLAYER</div><h2>'+esc(st.name)+'</h2>'+
     '<div class="tiny">'+esc(st.role||'')+' ／ Lv.'+L.lv+' ／ 累計 '+num(X)+' XP</div></div></div>'+
     '<div class="rankbox" style="margin-top:4px">'+
      '<div class="rankcell s"><div class="k">SPECIALIST</div><div class="v">'+esc((rankOf(sid,'S')||{}).id||'—')+'</div><div class="n">'+esc((rankOf(sid,'S')||{}).name||'未認定')+'</div></div>'+
      '<div class="rankcell m"><div class="k">MANAGEMENT</div><div class="v">'+esc((rankOf(sid,'M')||{}).id||'—')+'</div><div class="n">'+esc((rankOf(sid,'M')||{}).name||'未認定')+'</div></div></div>'+
   '</div>'+

   '<div class="sect">次のランクまで</div><div class="grid g2">'+
   [[nS,rdS,'SPECIALIST'],[nM,rdM,'MANAGEMENT']].map(([r,rd,k])=>
    !r?'<div class="card tight"><div class="eyebrow">'+k+'</div><div class="empty">最上位ランクです</div></div>':
    '<div class="card tight"><div class="eyebrow">'+k+'</div>'+
     '<div style="font-weight:800;font-size:14px;margin:3px 0">'+esc(r.id)+' '+esc(r.name)+'</div>'+
     '<div class="tiny">'+esc(r.desc||'')+'</div>'+
     rd.items.map(i=>'<div class="bfield"><div class="lb">'+esc(i.t)+
       '<em>'+i.now+' / '+i.need+'</em><div class="meter"><i style="width:'+clamp(i.need?i.now/i.need*100:100,0,100)+'%"></i></div></div></div>').join('')+
     '<div class="row" style="margin-top:7px"><span class="pill'+(rd.ok?' ok':'')+'">'+(rd.ok?'昇格条件を満たしています':'育成中')+'</span>'+
      '<span class="pill gold">役割手当 '+yen(r.allowance)+'/月</span></div>'+
     '<div class="tiny" style="margin-top:6px">昇格には評価者の承認が必要です。</div></div>').join('')+'</div>'+

   '<div class="sect">特別称号・資格</div><div class="card">'+
    (myTitles.length? '<div class="grid g2">'+myTitles.map(t=>
      '<div style="border:1px solid rgba(245,192,74,.35);border-radius:12px;padding:11px;background:rgba(245,192,74,.06)">'+
      '<div class="eyebrow">'+esc(t.code)+'</div><b style="font-size:13.5px">'+esc(t.name)+'</b>'+
      '<div class="tiny">'+esc(t.desc)+'</div><div class="pill gold" style="margin-top:6px">+'+t.xp+' XP</div></div>').join('')+'</div>'
     :'<div class="empty">登録された称号はありません。資格・職歴は管理者が確認のうえ登録します。</div>')+'</div>'+

   bonusCard(sid,per,ev)+

   '<div class="sect">XP獲得履歴</div><div class="card"><div class="scroll"><table>'+
   '<tr><th>日</th><th>内容</th><th style="text-align:right">XP</th></tr>'+
   (hist.length?hist.map(h=>'<tr><td>'+esc((h.at||'').slice(0,10))+'</td><td>'+esc(h.reason||'')+'</td>'+
     '<td style="text-align:right;color:var(--gold);font-weight:800">+'+num(h.amount)+'</td></tr>').join('')
     :'<tr><td colspan="3"><div class="empty">まだ履歴はありません</div></td></tr>')+'</table></div></div>'+
   '<div class="sect">設定</div><div class="card">'+
   '<div class="row"><div style="flex:1"><b style="font-size:13px">アプリロック（PINコード）</b>'+
   '<div class="tiny">この端末でアプリを開くときに6桁のPINを求めます。端末を共有する場合に有効です。</div></div>'+
   '<label class="pill" style="cursor:pointer"><input type="checkbox" id="pintoggle"'+
   (localStorage.getItem('acq_pinon')==='1'?' checked':'')+' style="width:auto;margin-right:5px">有効</label></div>'+
   '<div class="tiny" style="margin-top:9px">生体認証（Face ID・Touch ID）に対応した端末では、ブラウザのパスキー機能と'+
   '組み合わせた運用を想定しています。顔画像や指紋データをアプリに保存することはありません。</div></div>'+
   '<div class="tiny" style="margin-top:14px">'+esc(c.orgName||'')+' '+esc(c.deptName||'')+' ／ '+
   (c.mode==='official'?'正式運用':'試験評価モード（仮運用）')+'</div>';
  const pt=$('#pintoggle');
  if(pt) pt.onchange=()=>{
    if(pt.checked){ localStorage.setItem('acq_pinon','1'); localStorage.removeItem('acq_pin');
      toast('次回起動時にPINを設定します','ok'); }
    else { localStorage.removeItem('acq_pinon'); localStorage.removeItem('acq_pin'); toast('アプリロックを解除しました'); }
  };
}
function bonusCard(sid,per,ev){
  if(!ev) return '<div class="sect">ボーナス試算</div><div class="card"><div class="empty">評価期間が設定されていません</div></div>';
  const c=St.M.config||{};
  const allowance=allowanceOf(sid);
  const pf=payFinal(sid,per.id);
  const payAmt=pf.on?pf.amount:ev.amount;
  return '<div class="sect">半期評価とボーナス試算</div>'+
   '<div class="card"><div class="hd"><div><div class="eyebrow">'+esc(per.name)+'</div><h2>5つの柱</h2></div></div>'+
   ev.rows.map(r=>'<div class="bfield"><div class="lb">'+esc(r.label)+
     '<em>'+r.weight+'％　実績 '+num(r.got)+' BP / 目標 '+num(r.target)+' BP</em>'+
     '<div class="meter"><i style="width:'+clamp(r.score/120*100,0,100)+'%"></i></div></div>'+
     '<b style="font-size:15px;color:'+(r.score>=100?'#6ee7b7':r.score>=70?'#fcd34d':'#9fb6d4')+'">'+r.score+'</b></div>').join('')+
   '<div class="row" style="margin-top:13px;align-items:flex-end">'+
     '<div style="flex:1"><div class="tiny">総合評価</div><div class="bigmoney" style="font-size:28px">'+ev.total+'<span style="font-size:14px">点</span></div></div>'+
     '<div style="text-align:right"><div class="tiny">ボーナス試算額（仮）</div><div class="bigmoney">'+yen(pf.on?pf.amount:ev.amount)+'</div></div></div>'+
   (pf.on?'<div class="card tight" style="margin-top:10px;border-color:rgba(252,211,77,.35)">'+
     '<b style="font-size:12.5px;color:#fcd34d">原資に合わせた調整が入っています</b>'+
     '<div class="tiny" style="margin-top:4px">評価どおりの試算は '+yen(ev.raw||ev.amount)+' ですが、'+
     'この期に使える原資 '+yen(pf.cap)+' に収めるため、全員に同じ係数 '+pf.coef.toFixed(3)+' 倍をかけています。'+
     '誰かの点数が上がって他の人が下がる仕組みではありません。</div>'+
     '<div class="tiny" style="margin-top:4px;opacity:.75">'+esc(pf.capLabel||'')+'</div></div>':'')+
   '<div class="kv"><span>標準支給額（ランク基準）</span><b>'+yen(ev.std)+'</b></div>'+
   '<div class="kv"><span>業績による支給調整係数</span><b>'+ev.coef.toFixed(2)+' 倍</b></div>'+
   '<div class="kv"><span>対象勤務・担当割合</span><b>'+Math.round(ev.ratio*100)+'％</b></div>'+
   '<div class="kv"><span>役割手当（月額・ランク連動）</span><b>'+yen(allowance)+' / 月</b></div>'+
   '<div class="kv"><span>年間換算（手当12ヶ月＋賞与2回）</span><b>'+yen(allowance*12+payAmt*2)+'</b></div>'+
   '<div class="tiny" style="margin-top:9px">全数値は制度設計のための仮設定です。正式な賞与額・算定式ではありません。'+
   '原資は'+esc((c.pool||{}).label||'')+' '+yen((c.pool||{}).annual||0)+'（年）を前提にしています。</div></div>';
}

/* ============ 管理者モード ============ */
const ATABS=[['approve','承認待ち'],['org','組織の育成状況'],['staff','スタッフ'],['master','マスター編集'],
             ['bonus','評価・賞与'],['pool','報酬原資'],['keiei','経営管理'],['sheets','シート連携'],
             ['data','データ'],['log','操作履歴']];
function viewAdmin(v){
  v.innerHTML='<div class="subnav">'+ATABS.map(([k,n])=>{
    const b=(k==='approve'&&pendingCount())?' ('+pendingCount()+')':'';
    return '<button data-at="'+k+'" class="'+(St.adminTab===k?'on':'')+'">'+n+b+'</button>';}).join('')+'</div><div id="ab"></div>';
  $$('[data-at]').forEach(b=>b.onclick=()=>{St.adminTab=b.dataset.at;viewAdmin(v);});
  const ab=$('#ab');
  ({approve:adApprove,org:adOrg,staff:adStaff,master:adMaster,bonus:adBonus,pool:adPool,
    keiei:(e)=>window.Keiei?Keiei.admin(e):e.innerHTML='<div class="card"><div class="empty">未読込</div></div>',
    sheets:adSheets,data:adData,log:adLog}[St.adminTab]||adApprove)(ab);
}

function adApprove(h){
  const apps=St.apps.filter(a=>a.status==='pending');
  const reps=St.reports.filter(r=>r.status==='pending');
  const ths=St.thanks.filter(t=>t.status==='pending');
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">APPROVAL</div><h2>スキル認定申請　'+apps.length+'件</h2></div></div>'+
   (apps.length?'<div class="scroll"><table><tr><th>申請日</th><th>スタッフ</th><th>スキル</th><th>自己評価</th><th></th></tr>'+
    apps.map(a=>{ const s=St.M.skills.find(x=>x.id===a.skillId)||{}; const st=St.staff.find(x=>x.id===a.staffId)||{};
     return '<tr><td>'+esc((a.createdAt||'').slice(0,10))+'</td><td>'+esc(st.name||'')+'</td>'+
      '<td>'+esc(s.name||a.skillId)+' <span class="stars r'+(s.rarity||1)+'">'+stars(s.rarity||1)+'</span>'+
      (s.required?' <span class="pill bad">必須安全</span>':'')+'</td>'+
      '<td>'+a.selfLevel+' '+esc(LVNAME[a.selfLevel]||'')+'</td>'+
      '<td style="text-align:right"><button class="btn sm pri" data-ap="'+esc(a.id)+'">確認する</button></td></tr>';
    }).join('')+'</table></div>':'<div class="empty">承認待ちはありません</div>')+'</div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">RECOVERY</div><h2>改善クエスト　'+reps.length+'件</h2></div></div>'+
   (reps.length?reps.map(r=>{const st=St.staff.find(x=>x.id===r.staffId)||{};
     return '<div class="card tight" data-rep="'+esc(r.id)+'" style="cursor:pointer;margin-top:8px">'+
      '<div class="row"><span class="pill">'+esc(st.name||'')+'</span><span class="pill">'+esc(r.kind||'')+'</span>'+
      '<span class="pill warn">段階 '+(r.stage||1)+' まで記入</span></div>'+
      '<div style="font-weight:800;font-size:13.5px;margin-top:5px">'+esc(r.title||'')+'</div></div>';}).join('')
    :'<div class="empty">承認待ちはありません</div>')+'</div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">THANKS</div><h2>仲間への感謝　'+ths.length+'件</h2></div></div>'+
   (ths.length?'<div class="scroll"><table><tr><th>日</th><th>From</th><th>To</th><th>内容</th><th>BP</th><th></th></tr>'+
    ths.map(t=>{const f=St.staff.find(s=>s.id===t.fromId)||{},g=St.staff.find(s=>s.id===t.toId)||{};
     return '<tr><td>'+esc((t.at||'').slice(0,10))+'</td><td>'+esc(f.name||'')+'</td><td>'+esc(g.name||'')+'</td>'+
      '<td>'+esc(t.detail||'')+'</td><td><input type="number" value="10" style="width:64px" data-thbp="'+esc(t.id)+'"></td>'+
      '<td style="text-align:right;white-space:nowrap"><button class="btn sm pri" data-thok="'+esc(t.id)+'">承認</button> '+
      '<button class="btn sm danger" data-thng="'+esc(t.id)+'">却下</button></td></tr>';}).join('')+'</table></div>'
    :'<div class="empty">承認待ちはありません</div>')+'</div>';
  $$('[data-ap]').forEach(b=>b.onclick=()=>openApprove(St.apps.find(a=>a.id===b.dataset.ap)));
  $$('[data-rep]').forEach(e=>e.onclick=()=>editReport(St.reports.find(r=>r.id===e.dataset.rep)));
  $$('[data-thok]').forEach(b=>b.onclick=async()=>{
    const t=St.thanks.find(x=>x.id===b.dataset.thok);
    const bp=+($('[data-thbp="'+t.id+'"]').value||0);
    t.status='approved'; t.bp=bp; t.approvedBy=St.uid;
    await saveThanks(t);
    if(bp) await grantPoints(t.toId,Math.round(bp*2),bp,'people','仲間への感謝：'+t.detail.slice(0,24),'thanks',t.id);
    toast('承認しました','ok'); viewAdmin($('#view'));
  });
  $$('[data-thng]').forEach(b=>b.onclick=async()=>{
    const t=St.thanks.find(x=>x.id===b.dataset.thng); t.status='rejected';
    await saveThanks(t); toast('却下しました'); viewAdmin($('#view'));
  });
}
function openApprove(a){
  if(!a) return;
  const s=St.M.skills.find(x=>x.id===a.skillId)||{};
  const st=St.staff.find(x=>x.id===a.staffId)||{};
  const self=a.checks||{};
  const body=
   '<div class="row" style="margin-bottom:10px"><span class="pill">'+esc(st.name||'')+'</span>'+
   '<span class="pill gold">'+stars(s.rarity||1)+'</span>'+(s.required?'<span class="pill bad">必須安全</span>':'')+
   '<span class="pill info">+'+(s.xp||0)+' XP / +'+(s.bp||0)+' BP</span></div>'+
   '<div class="tiny">本人の自己評価：習得度 '+a.selfLevel+'（'+esc(LVNAME[a.selfLevel]||'')+'）'+
   (a.note?'<br>コメント：'+esc(a.note):'')+'</div>'+
   '<div class="sect">評価チェック（評価者が確認）</div>'+
   '<div id="chks">'+(s.checks||[]).map((c,i)=>
     '<div class="chk"><div class="ct">'+(c.required?'<span class="pill bad" style="margin-right:5px">必須</span>':'')+esc(c.text)+
     '<div class="tiny">本人：'+({3:'できた',2:'補助あり',1:'要練習',0:'未確認'}[self[i]]||'未回答')+'</div></div>'+
     '<div class="seg" data-i="'+i+'">'+['3,できた','2,補助あり','1,要練習','0,未確認'].map(x=>{
        const [vv,lab]=x.split(','); const on=String(self[i])===vv;
        return '<button data-v="'+vv+'" class="'+(on?'on'+(vv==='0'?' no':vv<'3'?' mid':''):'')+'">'+lab+'</button>';}).join('')+
     '</div></div>').join('')+'</div>'+
   '<div class="fld" style="margin-top:12px"><label class="fl">評価者コメント・改善点</label><textarea id="acom"></textarea></div>'+
   '<div class="fld"><label class="fl">認定する習得度</label><select id="alv">'+
     (St.M.config.levels||[]).map(l=>'<option value="'+l.d+'"'+(l.d===3?' selected':'')+'>'+l.d+' '+esc(l.n)+'（'+esc(l.x)+'）</option>').join('')+
   '</select></div>'+
   '<div class="row"><button class="btn pri" id="aok" style="flex:1">認定する</button>'+
   '<button class="btn danger" id="ang">差し戻す</button></div>'+
   '<div class="tiny" style="margin-top:8px">必須項目がすべて「できた」でない場合、認定済み（3）以上にはできません。'+
   '自分自身の申請は承認できません。</div>';
  openModal('APPROVE', s.name||a.skillId, body, root=>{
    const vals=Object.assign({},self);
    $$('.seg',root).forEach(seg=>seg.querySelectorAll('button').forEach(b=>b.onclick=()=>{
      seg.querySelectorAll('button').forEach(x=>x.className='');
      const vv=+b.dataset.v; b.className='on'+(vv===0?' no':vv<3?' mid':'');
      vals[seg.dataset.i]=vv;}));
    $('#aok',root).onclick=async()=>{
      const lv=+$('#alv',root).value;
      const reqOK=(s.checks||[]).every((c,i)=>!c.required||vals[i]===3);
      if(lv>=3 && !reqOK) return toast('必須項目がすべて「できた」になっていません','bad');
      const btn=$('#aok',root); btn.disabled=true; btn.textContent='処理中…';
      try{ const g=await approveApplication(a,lv,$('#acom',root).value,vals);
        closeModal();
        if(g.gained) fx('SKILL UNLOCKED', s.name, '+'+g.gained+' XP　+'+g.gainedBP+' BP');
        else toast('認定を記録しました','ok');
        render();
      }catch(e){ toast(e.message,'bad'); btn.disabled=false; btn.textContent='認定する'; }
    };
    $('#ang',root).onclick=async()=>{ await rejectApplication(a,$('#acom',root).value);
      closeModal(); toast('差し戻しました'); render(); };
  });
}

function adOrg(h){
  const act=St.staff.filter(s=>s.active!==false);
  const teams=act.filter(s=>certifiedCount(s.id,3)>=20).length;
  const cats=St.M.cats.map(c=>{
    const ids=St.M.skills.filter(s=>s.cat===c.id&&s.active!==false).map(s=>s.id);
    const need=Math.max(1,Math.ceil(act.length*0.6));
    const have=act.filter(s=>ids.filter(i=>skillLevel(s.id,i)>=3).length>=Math.ceil(ids.length*0.5)).length;
    return {c,pct:Math.round(have/need*100),have,need};
  });
  const weak=cats.filter(x=>x.pct<60).sort((a,b)=>a.pct-b.pct);
  const solo=St.M.skills.filter(s=>s.rarity>=4).map(s=>({s,n:act.filter(x=>skillLevel(x.id,s.id)>=3).length}))
    .filter(x=>x.n<=1);
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">MANAGEMENT DASHBOARD</div><h2>組織の育成状況</h2></div></div>'+
   '<div class="hstats" style="grid-template-columns:repeat(2,1fr)">'+
     '<div class="hstat"><div class="k">登録スタッフ</div><div class="v">'+act.length+'</div><div class="u">名</div></div>'+
     '<div class="hstat"><div class="k">独立運営可能</div><div class="v">'+teams+'</div><div class="u">名</div></div>'+
     '<div class="hstat"><div class="k">認定申請・承認待ち</div><div class="v">'+St.apps.filter(a=>a.status==='pending').length+'</div><div class="u">件</div></div>'+
     '<div class="hstat"><div class="k">進行中の改善</div><div class="v">'+St.reports.filter(r=>r.status!=='approved'||r.stageApproved<5).length+'</div><div class="u">件</div></div>'+
   '</div></div>'+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">COVERAGE</div><h2>組織の能力充足率</h2></div></div>'+
   cats.map(x=>'<div class="bfield"><div class="lb">'+esc(x.c.name)+'<em>'+x.have+' / '+x.need+' 名</em>'+
     '<div class="meter"><i style="width:'+clamp(x.pct,0,100)+'%;background:'+(x.pct>=80?'linear-gradient(90deg,#34d399,#6ee7b7)':x.pct>=60?'linear-gradient(90deg,#f59e0b,#fcd34d)':'linear-gradient(90deg,#dc2626,#f87171)')+'"></i></div></div>'+
     '<b style="font-size:14px">'+x.pct+'％</b></div>').join('')+
   '<div class="tiny" style="margin-top:8px">充足率＝必要認定人数（在籍の60％）に対する現在の有効認定人数。</div></div>'+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">RISK</div><h2>組織の課題</h2></div></div>'+
   (weak.length?'<div class="muted" style="font-size:12.5px">'+esc(weak.slice(0,2).map(w=>w.c.name).join('・'))+
     ' の認定人数が不足しています。次の育成クエストをこの分野に設定してください。</div>':'<div class="muted" style="font-size:12.5px">充足率に大きな偏りはありません。</div>')+
   (solo.length?'<div class="sect">属人化しているスキル（★4以上で認定者1名以下）</div>'+
     '<div class="scroll"><table><tr><th>スキル</th><th>分野</th><th>認定者</th></tr>'+
     solo.slice(0,16).map(x=>'<tr><td>'+esc(x.s.name)+'</td><td>'+esc((St.M.cats.find(c=>c.id===x.s.cat)||{}).name||'')+'</td>'+
      '<td style="color:'+(x.n===0?'#f87171':'#fbbf24')+';font-weight:800">'+x.n+'名</td></tr>').join('')+'</table></div>':'')+
   '</div>'+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">TEAM SKILL MAP</div><h2>スタッフ別スキルマップ</h2></div></div>'+
   '<div class="scroll"><table><tr><th>スタッフ</th><th>Lv</th>'+St.M.cats.map(c=>'<th title="'+esc(c.name)+'">'+esc(c.short||c.name.slice(0,3))+'</th>').join('')+'<th>S</th><th>M</th></tr>'+
   act.map(s=>{const L=lvFromXP(xpOf(s.id)).lv;
     return '<tr><td><b>'+esc(s.name)+'</b></td><td>'+L+'</td>'+St.M.cats.map(c=>{
       const ids=St.M.skills.filter(x=>x.cat===c.id).map(x=>x.id);
       const n=ids.filter(i=>skillLevel(s.id,i)>=3).length;
       const p=Math.round(n/Math.max(1,ids.length)*100);
       return '<td style="color:'+(p>=70?'#6ee7b7':p>=40?'#fcd34d':'#6f88a8')+'">'+n+'</td>';}).join('')+
     '<td>'+esc((rankOf(s.id,'S')||{}).id||'—')+'</td><td>'+esc((rankOf(s.id,'M')||{}).id||'—')+'</td></tr>';}).join('')+
   '</table></div></div>';
}

function adStaff(h){
  h.innerHTML='<div class="card"><div class="hd"><div><div class="eyebrow">STAFF</div><h2>スタッフ管理</h2></div>'+
   '<div class="spacer" style="flex:1"></div><button class="btn sm pri" id="stadd">＋スタッフを追加</button></div>'+
   '<div class="scroll"><table><tr><th>名前</th><th>Lv</th><th>認定</th><th>S</th><th>M</th><th>手当/月</th><th>アカウント</th><th></th></tr>'+
   St.staff.map(s=>'<tr><td><b>'+esc(s.name)+'</b><div class="tiny">'+esc(s.role||'')+'</div></td>'+
     '<td>'+lvFromXP(xpOf(s.id)).lv+'</td><td>'+certifiedCount(s.id,3)+'</td>'+
     '<td>'+esc(s.rankS||'—')+'</td><td>'+esc(s.rankM||'—')+'</td>'+
     '<td>'+yen(allowanceOf(s.id))+'</td>'+
     '<td>'+(s.userId?'<span class="pill ok">連携済</span>':'<span class="pill warn">未連携</span>')+
       (s.active===false?' <span class="pill bad">停止</span>':'')+'</td>'+
     '<td style="text-align:right"><button class="btn sm" data-st="'+esc(s.id)+'">編集</button></td></tr>').join('')+
   '</table></div>'+
   '<div class="tiny" style="margin-top:9px">アカウント連携：そのスタッフ本人がこのアプリを開いた状態で「このアカウントを紐づける」を押すと連携されます。'+
   '退職・異動時は「利用停止」にするとアプリの自分のデータが表示されなくなります。</div></div>';
  $('#stadd').onclick=()=>editStaff(null);
  $$('[data-st]').forEach(b=>b.onclick=()=>editStaff(St.staff.find(s=>s.id===b.dataset.st)));
}
function editStaff(s){
  const isNew=!s;
  s=s||{id:uid('st'),name:'',role:'アクアエデュケーター',title:'ADVENTURER',rankS:'',rankM:'',titles:[],
    joined:todayISO(),active:true,payTarget:true,workRatio:100,targetScale:1,isEvaluator:false,userId:''};
  const rk=r=>'<option value="">未認定</option>'+St.M.ranks.filter(x=>x.route===r).map(x=>
    '<option value="'+esc(x.id)+'"'+((r==='S'?s.rankS:s.rankM)===x.id?' selected':'')+'>'+esc(x.id)+' '+esc(x.name)+'</option>').join('');
  const body=
   '<div class="fld"><label class="fl">名前</label><input type="text" id="s_name" value="'+esc(s.name)+'"></div>'+
   '<div class="fld"><label class="fl">役割・肩書</label><input type="text" id="s_role" value="'+esc(s.role||'')+'"></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">専門職ランク</label><select id="s_rs">'+rk('S')+'</select></div>'+
   '<div class="fld"><label class="fl">マネジメントランク</label><select id="s_rm">'+rk('M')+'</select></div></div>'+
   '<div class="fld"><label class="fl">特別称号・資格</label><div class="row">'+
     St.M.titles.map(t=>'<label class="pill" style="cursor:pointer"><input type="checkbox" data-title="'+esc(t.id)+'"'+
       ((s.titles||[]).indexOf(t.id)>=0?' checked':'')+' style="width:auto;margin-right:4px">'+esc(t.name)+'</label>').join('')+'</div>'+
     '<div class="tiny">チェックすると初回確認XPが付与対象になります（付与は保存時に1回のみ）。</div></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">対象勤務・担当割合（％）</label><input type="number" id="s_ratio" value="'+(s.workRatio==null?100:s.workRatio)+'"></div>'+
   '<div class="fld"><label class="fl">評価目標の倍率（兼務調整）</label><input type="number" step="0.1" id="s_scale" value="'+(s.targetScale==null?1:s.targetScale)+'"></div></div>'+
   '<div class="row"><label class="pill" style="cursor:pointer"><input type="checkbox" id="s_act"'+(s.active!==false?' checked':'')+' style="width:auto;margin-right:5px">利用中</label>'+
   '<label class="pill" style="cursor:pointer"><input type="checkbox" id="s_pay"'+(s.payTarget!==false?' checked':'')+' style="width:auto;margin-right:5px">報酬原資の対象</label>'+
   '<label class="pill" style="cursor:pointer"><input type="checkbox" id="s_ev"'+(s.isEvaluator?' checked':'')+' style="width:auto;margin-right:5px">評価者</label></div>'+
   '<div class="tiny" style="margin-top:6px">「評価者」にすると、認定の承認とXP・BPの加点ができるようになります。'+
   'アカウント連携が済んでいる人にだけ設定できます。</div>'+
   '<div class="card tight" style="margin-top:12px"><div class="eyebrow">ACCOUNT</div>'+
     '<div class="tiny" style="margin-top:4px">'+(s.userId?'このスタッフはアカウント連携済みです。':'未連携です。本人がこの画面を開いて下のボタンを押すと連携されます。')+'</div>'+
     '<div class="row" style="margin-top:8px"><button class="btn sm" id="s_bind">このアカウントを紐づける</button>'+
     (s.userId?'<button class="btn sm danger" id="s_unbind">連携を解除</button>':'')+'</div></div>'+
   '<button class="btn pri" id="s_save" style="width:100%;margin-top:13px">保存する</button>';
  openModal(isNew?'NEW STAFF':'STAFF', isNew?'スタッフを追加':s.name, body, root=>{
    $('#s_bind',root).onclick=()=>{ s.userId=St.uid; toast('このアカウントを紐づけます（保存で確定）'); };
    const ub=$('#s_unbind',root); if(ub) ub.onclick=()=>{ s.userId=''; toast('連携を解除します（保存で確定）'); };
    $('#s_save',root).onclick=async()=>{
      const before=(s.titles||[]).slice();
      s.name=$('#s_name',root).value.trim(); if(!s.name) return toast('名前を入力してください','bad');
      s.role=$('#s_role',root).value; s.rankS=$('#s_rs',root).value; s.rankM=$('#s_rm',root).value;
      s.workRatio=+$('#s_ratio',root).value||100; s.targetScale=+$('#s_scale',root).value||1;
      s.active=$('#s_act',root).checked; s.payTarget=$('#s_pay',root).checked; s.isEvaluator=$('#s_ev',root).checked;
      s.titles=$$('[data-title]',root).filter(c=>c.checked).map(c=>c.dataset.title);
      const added=s.titles.filter(t=>before.indexOf(t)<0);
      try{
        await saveStaff(s);
        if(St.mode==='cloud' && St.isAdmin && s.userId){
          try{
            if(s.isEvaluator) await docSet('admins/'+s.userId,
              {uid:s.userId,name:s.name,at:new Date().toISOString(),note:'評価者'});
            else if(s.userId!==St.uid) await docDel('admins/'+s.userId);
          }catch(e){ toast('評価者権限の反映に失敗しました：'+e.message,'bad'); }
        }
        for(const t of added){ const T=St.M.titles.find(x=>x.id===t);
          if(T&&T.xp) await grantPoints(s.id,T.xp,0,'skill','特別称号：'+T.name,'title',T.id); }
        closeModal(); toast('保存しました','ok');
        if(added.length) fx('TITLE ACQUIRED',(St.M.titles.find(x=>x.id===added[0])||{}).name||'','特別称号を獲得しました');
        render();
      }catch(e){ toast('保存に失敗しました：'+e.message,'bad'); }
    };
  });
}

function adMaster(h){
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">MASTER</div><h2>マスター編集</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">評価基準はすべてここから変更できます。プログラムの修正は不要です。'+
   '評価期間中の配点変更は、原則として次期から適用してください。</div>'+
   '<div class="grid g2" style="margin-top:12px">'+
    [['skills','スキルマスター',St.M.skills.length+' 項目'],
     ['quests','クエスト',St.M.quests.length+' 件'],
     ['ranks','キャリアランク',St.M.ranks.length+' 段階'],
     ['titles','特別称号・資格',St.M.titles.length+' 種'],
     ['manuals','マニュアル図書館',St.M.manuals.length+' 件'],
     ['config','配点・評価配分','XP/BP・5つの柱']].map(([k,n,d])=>
     '<button class="card tight" data-mk="'+k+'" style="text-align:left;cursor:pointer">'+
     '<div style="font-weight:800;font-size:13.5px">'+n+'</div><div class="tiny">'+d+'</div></button>').join('')+
   '</div></div><div id="mbody" style="margin-top:12px"></div>';
  $$('[data-mk]').forEach(b=>b.onclick=()=>drawMaster(b.dataset.mk));
  drawMaster('skills');
}
function drawMaster(k){
  const b=$('#mbody'); if(!b) return;
  if(k==='skills'){
    b.innerHTML='<div class="card"><div class="hd"><div><h2>スキルマスター</h2></div><div class="spacer" style="flex:1"></div>'+
      '<button class="btn sm pri" id="mskadd">＋追加</button></div>'+
      '<div class="tiny">一覧から項目を選ぶと、名称・難易度・配点・評価チェックリスト・必須安全を編集できます。'+
      '削除せず「無効化」すると、過去の評価履歴を保ったまま出題から外せます。</div>'+
      '<div class="row" style="margin-top:9px"><input type="text" id="mskq" placeholder="検索" style="flex:1"></div>'+
      '<div id="msklist" style="margin-top:8px;max-height:460px;overflow:auto"></div></div>';
    const draw=q=>{ $('#msklist').innerHTML=St.M.skills.filter(s=>!q||s.name.indexOf(q)>=0).map(s=>
      '<div class="sk" data-mse="'+esc(s.id)+'"><span class="no">'+esc(s.id)+'</span>'+
      '<div class="nm">'+esc(s.name)+'<em><span class="stars r'+s.rarity+'">'+stars(s.rarity)+'</span> +'+s.xp+'XP/+'+s.bp+'BP'+
      (s.required?' ・必須安全':'')+(s.active===false?' ・無効':'')+'</em></div>'+
      '<span class="pill">'+esc(s.typeLabel||'')+'</span></div>').join('');
      $$('[data-mse]').forEach(e=>e.onclick=()=>editSkill(St.M.skills.find(s=>s.id===e.dataset.mse))); };
    draw(''); $('#mskq').oninput=e=>draw(e.target.value);
    $('#mskadd').onclick=()=>editSkill(null);
  } else if(k==='quests'){
    b.innerHTML='<div class="card"><div class="hd"><div><h2>クエスト</h2></div><div class="spacer" style="flex:1"></div>'+
      '<button class="btn sm pri" id="mqadd">＋追加</button></div><div class="scroll"><table>'+
      '<tr><th>ID</th><th>名称</th><th>種別</th><th>難易度</th><th>XP</th><th>BP</th><th></th></tr>'+
      St.M.quests.map(q=>'<tr><td>'+esc(q.id)+'</td><td>'+esc(q.name)+'</td><td>'+esc(q.type)+'</td>'+
      '<td><span class="stars">'+stars(q.rarity||3)+'</span></td><td>'+q.xp+'</td><td>'+q.bp+'</td>'+
      '<td style="text-align:right"><button class="btn sm" data-mqe="'+esc(q.id)+'">編集</button></td></tr>').join('')+
      '</table></div></div>';
    $('#mqadd').onclick=()=>editQuest(null);
    $$('[data-mqe]').forEach(e=>e.onclick=()=>editQuest(St.M.quests.find(q=>q.id===e.dataset.mqe)));
  } else if(k==='ranks'){
    b.innerHTML='<div class="card"><div class="hd"><div><h2>キャリアランク</h2></div></div>'+
      '<div class="tiny">昇格条件（必要認定数・必要レベル）と、役割手当・賞与標準額を設定します。専門職と管理職は対等です。</div>'+
      '<div class="scroll" style="margin-top:9px"><table><tr><th>ID</th><th>名称</th><th>必要認定</th><th>習得度</th><th>必要Lv</th><th>手当/月</th><th>賞与標準</th></tr>'+
      St.M.ranks.map((r,i)=>'<tr><td><b>'+esc(r.id)+'</b></td><td>'+esc(r.name)+'</td>'+
       ['needCertified','needSkillLevel','needLevel','allowance','bonusStd'].map(f=>
        '<td><input type="number" data-rk="'+i+'" data-f="'+f+'" value="'+(r[f]||0)+'" style="width:78px"></td>').join('')+
       '</tr>').join('')+'</table></div>'+
      '<button class="btn pri sm" id="rksave" style="margin-top:11px">保存する</button></div>';
    $('#rksave').onclick=async()=>{
      $$('[data-rk]').forEach(i=>{ St.M.ranks[+i.dataset.rk][i.dataset.f]=+i.value||0; });
      await saveMaster('ranks'); await audit('master','ranks','ランク条件を更新'); toast('保存しました','ok'); render();
    };
  } else if(k==='titles'){
    b.innerHTML='<div class="card"><div class="hd"><div><h2>特別称号・資格</h2></div></div>'+
      '<div class="tiny">社外で培った能力を会社の資産として評価します。資格証明・職務経歴を確認してからスタッフに付与してください。</div>'+
      '<div class="scroll" style="margin-top:9px"><table><tr><th>コード</th><th>名称</th><th>内容</th><th>初回XP</th><th>保有者</th></tr>'+
      St.M.titles.map((t,i)=>'<tr><td>'+esc(t.code)+'</td><td>'+esc(t.name)+'</td><td class="tiny">'+esc(t.desc)+'</td>'+
      '<td><input type="number" data-tt="'+i+'" value="'+(t.xp||0)+'" style="width:76px"></td>'+
      '<td>'+St.staff.filter(s=>(s.titles||[]).indexOf(t.id)>=0).length+'名</td></tr>').join('')+'</table></div>'+
      '<button class="btn pri sm" id="ttsave" style="margin-top:11px">保存する</button></div>';
    $('#ttsave').onclick=async()=>{ $$('[data-tt]').forEach(i=>St.M.titles[+i.dataset.tt].xp=+i.value||0);
      await saveMaster('titles'); toast('保存しました','ok'); };
  } else if(k==='manuals'){
    b.innerHTML='<div class="card"><div class="hd"><div><h2>マニュアル図書館</h2></div><div class="spacer" style="flex:1"></div>'+
      '<button class="btn sm pri" id="mnadd">＋追加</button></div>'+
      St.M.manuals.map(m=>'<div class="card tight" style="margin-top:8px"><div class="row">'+
       '<span class="pill info">'+esc(m.cat||'')+'</span><b style="font-size:13.5px">'+esc(m.title)+'</b>'+
       '<div style="flex:1"></div><span class="pill'+(m.published?' ok':' warn')+'">'+(m.published?'公開中':'下書き')+'</span>'+
       '<button class="btn sm" data-mne="'+esc(m.id)+'">編集</button></div>'+
       '<div class="tiny" style="white-space:pre-wrap;margin-top:6px">'+esc((m.body||'').slice(0,160))+'</div></div>').join('')+
      '</div>';
    $('#mnadd').onclick=()=>editManual(null);
    $$('[data-mne]').forEach(e=>e.onclick=()=>editManual(St.M.manuals.find(m=>m.id===e.dataset.mne)));
  } else if(k==='config'){
    const c=St.M.config; const R=c.rarity||{};
    b.innerHTML='<div class="card"><div class="hd"><div><h2>難易度ごとの配点</h2></div></div>'+
      '<div class="scroll"><table><tr><th>難易度</th><th>XP</th><th>BP</th></tr>'+
      [1,2,3,4,5].map(r=>'<tr><td><span class="stars r'+r+'">'+stars(r)+'</span></td>'+
       '<td><input type="number" data-cr="'+r+'" data-f="xp" value="'+((R[r]||{}).xp||0)+'" style="width:84px"></td>'+
       '<td><input type="number" data-cr="'+r+'" data-f="bp" value="'+((R[r]||{}).bp||0)+'" style="width:84px"></td></tr>').join('')+
      '</table></div>'+
      '<div class="sect">半期評価の5つの柱（重み％と目標BP）</div><div class="scroll"><table>'+
      '<tr><th>評価分野</th><th>重み％</th><th>目標BP</th></tr>'+
      BPCAT.map(k2=>'<tr><td>'+esc((c.catLabels||{})[k2]||k2)+'</td>'+
       '<td><input type="number" data-cw="'+k2+'" value="'+((c.weights||{})[k2]||0)+'" style="width:84px"></td>'+
       '<td><input type="number" data-ct="'+k2+'" value="'+((c.targetBP||{})[k2]||0)+'" style="width:94px"></td></tr>').join('')+
      '</table></div>'+
      '<div class="sect">運用モード</div>'+
      '<div class="row"><label class="pill" style="cursor:pointer"><input type="radio" name="md" value="trial"'+(c.mode!=='official'?' checked':'')+' style="width:auto;margin-right:5px">試験評価モード</label>'+
      '<label class="pill" style="cursor:pointer"><input type="radio" name="md" value="official"'+(c.mode==='official'?' checked':'')+' style="width:auto;margin-right:5px">正式運用</label></div>'+
      '<div class="tiny" style="margin-top:6px">正式運用への切り替えは、評価・賞与制度の社内承認後に行ってください。</div>'+
      '<div class="sect">報告ポイントの期間上限</div>'+
      '<input type="number" id="cfgcap" value="'+((c.reportCap||{}).perPeriod||10)+'" style="width:110px"> 件／半期'+
      '<div><button class="btn pri sm" id="cfgsave" style="margin-top:14px">保存する</button></div></div>';
    $('#cfgsave').onclick=async()=>{
      $$('[data-cr]').forEach(i=>{ const r=i.dataset.cr; c.rarity[r]=c.rarity[r]||{}; c.rarity[r][i.dataset.f]=+i.value||0; });
      $$('[data-cw]').forEach(i=>c.weights[i.dataset.cw]=+i.value||0);
      $$('[data-ct]').forEach(i=>c.targetBP[i.dataset.ct]=+i.value||0);
      c.mode=($$('input[name=md]').find(x=>x.checked)||{}).value||'trial';
      c.reportCap=c.reportCap||{}; c.reportCap.perPeriod=+$('#cfgcap').value||10;
      const sum=BPCAT.reduce((s,k2)=>s+(+c.weights[k2]||0),0);
      if(sum!==100) toast('重みの合計が '+sum+'％ です（100％推奨）','bad');
      await saveMaster('config'); await audit('master','config','配点・モードを更新'); toast('保存しました','ok'); render();
    };
  }
}

/* --- マスター編集フォーム --- */
function editSkill(s){
  const isNew=!s;
  const c=St.M.config||{};
  s=s?JSON.parse(JSON.stringify(s)):{id:'',cat:(St.M.cats[0]||{}).id||'',no:0,name:'',rarity:2,type:'c',
    typeLabel:'共通',required:false,prereq:[],manualId:'',purpose:'',checks:[{text:'',required:true}],
    evidence:'実技確認／記録・写真',xp:25,bp:10,grants:[],evaluators:['evaluator','admin'],
    validMonths:0,version:1,active:true};
  const body=
   '<div class="grid g2"><div class="fld"><label class="fl">分野</label><select id="k_cat">'+
     St.M.cats.map(x=>'<option value="'+esc(x.id)+'"'+(s.cat===x.id?' selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></div>'+
   '<div class="fld"><label class="fl">難易度</label><select id="k_rar">'+[1,2,3,4,5].map(r=>
     '<option value="'+r+'"'+(s.rarity==r?' selected':'')+'>'+stars(r)+'</option>').join('')+'</select></div></div>'+
   '<div class="fld"><label class="fl">スキル名</label><input type="text" id="k_name" value="'+esc(s.name)+'"></div>'+
   '<div class="fld"><label class="fl">評価するポイント（任意）</label><textarea id="k_pur">'+esc(s.purpose||'')+'</textarea></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">スキルタイプ</label><select id="k_type">'+
     [['c','共通'],['s','専門'],['m','管理'],['k','改善']].map(([v,n])=>
     '<option value="'+v+'"'+(s.type===v?' selected':'')+'>'+n+'</option>').join('')+'</select></div>'+
   '<div class="fld"><label class="fl">再認定期限（ヶ月／0=なし）</label><input type="number" id="k_val" value="'+(s.validMonths||0)+'"></div></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">XP</label><input type="number" id="k_xp" value="'+s.xp+'"></div>'+
   '<div class="fld"><label class="fl">BP</label><input type="number" id="k_bp" value="'+s.bp+'"></div></div>'+
   '<div class="tiny" style="margin-top:-6px;margin-bottom:9px">難易度を変えると配点マスターの値を自動入力します（個別に上書き可）。</div>'+
   '<div class="row"><label class="pill" style="cursor:pointer"><input type="checkbox" id="k_req"'+(s.required?' checked':'')+' style="width:auto;margin-right:5px">必須安全スキル</label>'+
   '<label class="pill" style="cursor:pointer"><input type="checkbox" id="k_act"'+(s.active!==false?' checked':'')+' style="width:auto;margin-right:5px">有効</label></div>'+
   '<div class="sect">評価チェックリスト</div><div id="k_chks"></div>'+
   '<button class="btn sm" id="k_add" style="margin-top:7px">＋チェック項目を追加</button>'+
   '<div class="tiny" style="margin-top:7px">簡単なスキルは1〜2項目、安全や高度な技術は3〜10項目を目安にしてください。'+
   '必須にした項目は、すべて「できた」でなければ認定済み（3）にできません。</div>'+
   '<button class="btn pri" id="k_save" style="width:100%;margin-top:14px">保存する</button>'+
   (isNew?'':'<button class="btn danger" id="k_del" style="width:100%;margin-top:8px">このスキルを削除</button>');
  openModal(isNew?'NEW SKILL':'EDIT SKILL '+s.id, isNew?'スキルを追加':s.name, body, root=>{
    const drawChecks=()=>{ $('#k_chks',root).innerHTML=s.checks.map((c2,i)=>
      '<div class="chk"><div class="ct" style="flex:1"><input type="text" data-ck="'+i+'" value="'+esc(c2.text)+'" placeholder="確認する内容"></div>'+
      '<label class="pill" style="cursor:pointer"><input type="checkbox" data-cr2="'+i+'"'+(c2.required?' checked':'')+' style="width:auto;margin-right:4px">必須</label>'+
      '<button class="btn sm danger" data-cd="'+i+'">削除</button></div>').join('');
      $$('[data-cd]',root).forEach(b=>b.onclick=()=>{ sync(); s.checks.splice(+b.dataset.cd,1); drawChecks(); }); };
    const sync=()=>{ $$('[data-ck]',root).forEach(i=>s.checks[+i.dataset.ck].text=i.value);
      $$('[data-cr2]',root).forEach(i=>s.checks[+i.dataset.cr2].required=i.checked); };
    drawChecks();
    $('#k_add',root).onclick=()=>{ sync(); s.checks.push({text:'',required:false}); drawChecks(); };
    $('#k_rar',root).onchange=e=>{ const R=(c.rarity||{})[e.target.value]||{};
      if(R.xp!=null) $('#k_xp',root).value=R.xp; if(R.bp!=null) $('#k_bp',root).value=R.bp; };
    $('#k_save',root).onclick=async()=>{
      sync();
      s.cat=$('#k_cat',root).value; s.rarity=+$('#k_rar',root).value;
      s.name=$('#k_name',root).value.trim(); if(!s.name) return toast('スキル名を入力してください','bad');
      s.purpose=$('#k_pur',root).value; s.type=$('#k_type',root).value;
      s.typeLabel=({c:'共通',s:'専門',m:'管理',k:'改善'})[s.type];
      s.validMonths=+$('#k_val',root).value||0;
      s.xp=+$('#k_xp',root).value||0; s.bp=+$('#k_bp',root).value||0;
      s.required=$('#k_req',root).checked; s.active=$('#k_act',root).checked;
      s.checks=s.checks.filter(x=>x.text.trim());
      if(isNew){ const same=St.M.skills.filter(x=>x.cat===s.cat);
        s.no=same.reduce((m,x)=>Math.max(m,x.no||0),0)+1;
        s.id=s.cat+'-'+String(s.no).padStart(3,'0'); St.M.skills.push(s); }
      else { s.version=(s.version||1)+1; const i=St.M.skills.findIndex(x=>x.id===s.id); St.M.skills[i]=s; }
      try{ await saveSkills(); await audit('master','skill:'+s.id,(isNew?'追加':'更新')+'：'+s.name);
        closeModal(); toast('保存しました','ok'); render(); }
      catch(e){ toast('保存に失敗しました：'+e.message,'bad'); }
    };
    const dl=$('#k_del',root);
    if(dl) dl.onclick=async()=>{
      if(!confirm('削除すると一覧から消えます。過去の評価履歴は残ります。よろしいですか？')) return;
      St.M.skills=St.M.skills.filter(x=>x.id!==s.id);
      await saveSkills(); await audit('master','skill:'+s.id,'削除'); closeModal(); toast('削除しました'); render();
    };
  });
}
function editQuest(q){
  const isNew=!q;
  q=q?JSON.parse(JSON.stringify(q)):{id:'',type:'skill',name:'',desc:'',rarity:3,skillIds:[],xp:150,bp:50,active:true};
  const body=
   '<div class="fld"><label class="fl">クエスト名</label><input type="text" id="q_name" value="'+esc(q.name)+'"></div>'+
   '<div class="fld"><label class="fl">説明</label><textarea id="q_desc">'+esc(q.desc||'')+'</textarea></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">種別</label><select id="q_type">'+
    [['skill','スキル認定'],['safety','安全'],['field','現場運営'],['recovery','リカバリー'],['team','チーム'],['spec','専門']]
    .map(([v,n])=>'<option value="'+v+'"'+(q.type===v?' selected':'')+'>'+n+'</option>').join('')+'</select></div>'+
   '<div class="fld"><label class="fl">難易度</label><select id="q_rar">'+[1,2,3,4,5].map(r=>
     '<option value="'+r+'"'+(q.rarity==r?' selected':'')+'>'+stars(r)+'</option>').join('')+'</select></div></div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">XP</label><input type="number" id="q_xp" value="'+q.xp+'"></div>'+
   '<div class="fld"><label class="fl">BP</label><input type="number" id="q_bp" value="'+q.bp+'"></div></div>'+
   '<div class="fld"><label class="fl">達成に必要なスキル（カンマ区切りのID）</label>'+
     '<input type="text" id="q_sk" value="'+esc((q.skillIds||[]).join(','))+'" placeholder="例：C02-012,C02-013">'+
     '<div class="tiny">空欄にすると報告・承認で進める運用クエストになります。</div></div>'+
   '<label class="pill" style="cursor:pointer"><input type="checkbox" id="q_act"'+(q.active!==false?' checked':'')+' style="width:auto;margin-right:5px">有効</label>'+
   '<button class="btn pri" id="q_save" style="width:100%;margin-top:13px">保存する</button>'+
   (isNew?'':'<button class="btn danger" id="q_del" style="width:100%;margin-top:8px">削除</button>');
  openModal(isNew?'NEW QUEST':'EDIT QUEST', isNew?'クエストを追加':q.name, body, root=>{
    $('#q_save',root).onclick=async()=>{
      q.name=$('#q_name',root).value.trim(); if(!q.name) return toast('名称を入力してください','bad');
      q.desc=$('#q_desc',root).value; q.type=$('#q_type',root).value; q.rarity=+$('#q_rar',root).value;
      q.xp=+$('#q_xp',root).value||0; q.bp=+$('#q_bp',root).value||0; q.active=$('#q_act',root).checked;
      q.skillIds=$('#q_sk',root).value.split(',').map(x=>x.trim()).filter(Boolean);
      if(isNew){ q.id='Q'+String(St.M.quests.length+1).padStart(2,'0'); St.M.quests.push(q); }
      else { const i=St.M.quests.findIndex(x=>x.id===q.id); St.M.quests[i]=q; }
      await saveMaster('quests'); await audit('master','quest:'+q.id,(isNew?'追加':'更新')+'：'+q.name);
      closeModal(); toast('保存しました','ok'); render();
    };
    const d=$('#q_del',root); if(d) d.onclick=async()=>{
      St.M.quests=St.M.quests.filter(x=>x.id!==q.id); await saveMaster('quests');
      closeModal(); toast('削除しました'); render(); };
  });
}
function editManual(m){
  const isNew=!m;
  m=m?JSON.parse(JSON.stringify(m)):{id:'',cat:'安全',title:'',body:'',relatedSkills:[],version:1,published:false};
  const body=
   '<div class="grid g2"><div class="fld"><label class="fl">カテゴリ</label><select id="n_cat">'+
    ['安全','図鑑','設営','接客・教育','飼育・生体','衛生','現場運営','判断','改善'].map(x=>
     '<option'+(m.cat===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></div>'+
   '<div class="fld"><label class="fl">バージョン</label><input type="number" id="n_ver" value="'+(m.version||1)+'"></div></div>'+
   '<div class="fld"><label class="fl">タイトル</label><input type="text" id="n_title" value="'+esc(m.title)+'"></div>'+
   '<div class="fld"><label class="fl">本文</label><textarea id="n_body" style="min-height:200px">'+esc(m.body||'')+'</textarea></div>'+
   '<div class="fld"><label class="fl">関連スキルID（カンマ区切り）</label>'+
     '<input type="text" id="n_sk" value="'+esc((m.relatedSkills||[]).join(','))+'"></div>'+
   '<label class="pill" style="cursor:pointer"><input type="checkbox" id="n_pub"'+(m.published?' checked':'')+' style="width:auto;margin-right:5px">公開する</label>'+
   '<div class="tiny" style="margin-top:7px">生体別の取り扱い基準は、専門スタッフの確認を受けてから公開してください。</div>'+
   '<button class="btn pri" id="n_save" style="width:100%;margin-top:13px">保存する</button>';
  openModal(isNew?'NEW MANUAL':'EDIT MANUAL', isNew?'マニュアルを追加':m.title, body, root=>{
    $('#n_save',root).onclick=async()=>{
      m.cat=$('#n_cat',root).value; m.version=+$('#n_ver',root).value||1;
      m.title=$('#n_title',root).value.trim(); if(!m.title) return toast('タイトルを入力してください','bad');
      m.body=$('#n_body',root).value; m.published=$('#n_pub',root).checked;
      m.relatedSkills=$('#n_sk',root).value.split(',').map(x=>x.trim()).filter(Boolean);
      if(isNew){ m.id='M'+String(St.M.manuals.length+1).padStart(2,'0'); St.M.manuals.push(m); }
      else { const i=St.M.manuals.findIndex(x=>x.id===m.id); St.M.manuals[i]=m; }
      await saveMaster('manuals'); closeModal(); toast('保存しました','ok'); render();
    };
  });
}

/* --- 評価・賞与 --- */
function adBonus(h){
  const per=curPeriod();
  const act=St.staff.filter(s=>s.active!==false);
  const adjB=payAdjust(per?per.id:null);
  const rows=per?act.map(s=>({s,e:evaluate(s.id,per.id),
      amount:(adjB.rows.find(r=>r.s.id===s.id)||{}).amount}))
    .map(r=>(r.amount==null?Object.assign(r,{amount:r.e.amount}):r)):[];
  const total=rows.reduce((a,b)=>a+b.amount,0);
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">PERIOD</div><h2>評価期間</h2></div>'+
    '<div class="spacer" style="flex:1"></div><button class="btn sm" id="peradd">＋期間を追加</button></div>'+
    '<div class="scroll"><table><tr><th>期間</th><th>開始</th><th>終了</th><th>状態</th><th>業績係数</th><th></th></tr>'+
    St.periods.map((p,i)=>'<tr><td><b>'+esc(p.name)+'</b></td><td>'+esc(p.start||'')+'</td><td>'+esc(p.end||'')+'</td>'+
     '<td>'+(p.status==='open'?'<span class="pill ok">進行中</span>':'<span class="pill">締め済</span>')+'</td>'+
     '<td><input type="number" step="0.05" data-pc="'+esc(p.id)+'" value="'+(p.coef==null?1:p.coef)+'" style="width:76px"></td>'+
     '<td style="text-align:right;white-space:nowrap"><button class="btn sm" data-ps="'+esc(p.id)+'">保存</button> '+
     (p.status==='open'?'<button class="btn sm danger" data-pcl="'+esc(p.id)+'">締める</button>':'')+'</td></tr>').join('')+
    '</table></div></div>'+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">SIMULATION</div>'+
    '<h2>'+esc(per?per.name:'期間未設定')+' の賞与試算</h2></div>'+
    '<div class="spacer" style="flex:1"></div><button class="btn sm" id="bexp">CSV書出</button></div>'+
   (rows.length?'<div class="scroll"><table><tr><th>スタッフ</th>'+
     BPCAT.map(k=>'<th>'+esc(((St.M.config||{}).catLabels||{})[k]||k).slice(0,6)+'</th>').join('')+
     '<th>総合</th><th>標準額</th><th>'+(adjB.on?'調整後':'試算額')+'</th></tr>'+
    rows.map(r=>'<tr><td><b>'+esc(r.s.name)+'</b></td>'+
      r.e.rows.map(x=>'<td>'+x.score+'</td>').join('')+
      '<td><b>'+r.e.total+'</b></td><td>'+yen(r.e.std)+'</td>'+
      '<td style="color:var(--gold);font-weight:800">'+yen(r.amount)+'</td></tr>').join('')+
    '<tr><td colspan="'+(BPCAT.length+3)+'" style="text-align:right">合計</td>'+
    '<td style="color:var(--gold);font-weight:900">'+yen(total)+'</td></tr>'+
    '</table></div>':'<div class="empty">評価期間を作成してください</div>')+
   (adjB.on?'<div class="card tight" style="margin-top:10px;border-color:rgba(252,211,77,.35)">'+
     '<b style="font-size:12.5px;color:#fcd34d">原資調整係数 '+adjB.coef.toFixed(3)+' 倍を全員に適用中</b>'+
     '<div class="tiny" style="margin-top:4px">評価どおりの合計 '+yen(adjB.raw)+' → 原資 '+yen(adjB.cap)+' に収めました。'+
     esc(adjB.capLabel||'')+'</div></div>':'')+
   '<div class="tiny" style="margin-top:9px">試算額＝標準支給額 × 総合評価 ÷ 100 × 業績係数 × 対象勤務割合。'+
   '全数値は制度設計のための仮設定であり、正式な賞与額・算定式ではありません。確定・支給には会社の正式承認が必要です。</div></div>';
  $('#peradd').onclick=async()=>{
    const y=new Date().getFullYear();
    const p={id:'P'+y+'_'+Date.now().toString(36).slice(-4),name:y+'年度 新規期間',
      start:todayISO(),end:todayISO(),status:'open',coef:1};
    await savePeriod(p); toast('追加しました。期間名・日付は表から編集してください','ok'); viewAdmin($('#view'));
  };
  $$('[data-ps]').forEach(b=>b.onclick=async()=>{
    const p=St.periods.find(x=>x.id===b.dataset.ps);
    p.coef=+$('[data-pc="'+p.id+'"]').value||1; await savePeriod(p); toast('保存しました','ok'); viewAdmin($('#view'));
  });
  $$('[data-pcl]').forEach(b=>b.onclick=async()=>{
    if(!confirm('この評価期間を締めます。BPの集計が確定し、次の期間が開始できます。よろしいですか？')) return;
    const p=St.periods.find(x=>x.id===b.dataset.pcl); p.status='closed'; p.closedAt=new Date().toISOString();
    await savePeriod(p); await audit('period',p.id,'締め処理'); toast('締めました','ok'); viewAdmin($('#view'));
  });
  $('#bexp').onclick=()=>download('bonus_'+(per?per.id:'na')+'.csv',toCSV(rows.map(r=>{
    const o={staff:r.s.name,rankS:r.s.rankS||'',rankM:r.s.rankM||''};
    r.e.rows.forEach(x=>{o[x.k+'_target']=x.target;o[x.k+'_got']=x.got;o[x.k+'_score']=x.score;});
    o.total=r.e.total; o.std=r.e.std; o.coef=r.e.coef; o.ratio=r.e.ratio;
    o.allowanceMonthly=allowanceOf(r.s.id); o.bonus=(r.amount==null?r.e.amount:r.amount); return o;
  })));
}

/* --- 報酬原資 --- */
function adPool(h){
  const c=St.M.config||{}; const u=poolUsage(); const p=c.pool||{};
  const act=St.staff.filter(s=>s.active!==false&&s.payTarget!==false);
  const pc=n=>u.pool?clamp(n/u.pool*100,0,100):0;
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">REWARD BUDGET</div><h2>報酬原資</h2></div></div>'+
   '<div class="tiny">FY2027事業計画の原価「人材育成・役割手当」を原資として管理します。この枠内に収まるよう配点・標準額を調整してください。</div>'+
   '<div class="row" style="margin:14px 0 6px;align-items:flex-end"><div style="flex:1"><div class="tiny">年間原資</div>'+
     '<div class="bigmoney">'+yen(u.pool)+'</div></div>'+
     '<div style="text-align:right"><div class="tiny">残り</div>'+
     '<div class="bigmoney" style="font-size:24px;'+(u.rest<0?'background:linear-gradient(180deg,#fca5a5,#f87171);-webkit-background-clip:text;background-clip:text':'')+'">'+yen(u.rest)+'</div></div></div>'+
   '<div class="poolbar"><i style="width:'+pc(u.allowance)+'%;background:linear-gradient(90deg,#2563eb,#60a5fa)"></i>'+
     '<i style="width:'+pc(u.bonus)+'%;background:linear-gradient(90deg,#0e7490,#22d3ee)"></i>'+
     '<i style="width:'+pc(u.spot)+'%;background:linear-gradient(90deg,#b4810f,#f5c04a)"></i></div>'+
   '<div class="lg" style="margin-top:8px"><span><i style="background:#60a5fa"></i>役割手当（年）'+yen(u.allowance)+'</span>'+
     '<span><i style="background:#22d3ee"></i>半期賞与×2 '+yen(u.bonus)+'</span>'+
     '<span><i style="background:#f5c04a"></i>スポット '+yen(u.spot)+'</span></div>'+
   '<div class="fld" style="margin-top:14px"><label class="fl">年間原資（円）</label><input type="number" id="poolv" value="'+(p.annual||0)+'"></div>'+
   '<div class="row"><div class="fld" style="flex:1"><label class="fl">1期あたりの配分率（％）</label>'+
     '<input type="number" id="poolshare" value="'+(p.periodShare==null?50:Math.round(p.periodShare*100))+'"></div>'+
     '<div class="fld" style="flex:1"><label class="fl">原資を超えたとき</label>'+
     '<select id="pooladj"><option value="1"'+(p.autoAdjust!==false?' selected':'')+'>全員に同じ係数をかけて収める</option>'+
     '<option value="0"'+(p.autoAdjust===false?' selected':'')+'>調整しない（超過を表示するだけ）</option></select></div></div>'+
   '<div class="fld"><label class="fl">原資の決め方</label>'+
     '<select id="poollink"><option value="0"'+(p.linkProfit!==true?' selected':'')+'>育成予算から（手当・スポットを差し引いた残り）</option>'+
     '<option value="1"'+(p.linkProfit===true?' selected':'')+'>利益連動（経営管理の原資を使う／正式制度の承認後）</option></select></div>'+
   '<div class="tiny">いま適用されている上限：<b>'+yen(bonusCap(curPeriod()).cap)+'</b>（'+esc(bonusCap(curPeriod()).label)+'）</div>'+
   '<button class="btn pri sm" id="poolsave" style="margin-top:11px">保存する</button></div>'+

   poolModelCard()+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">PER STAFF</div><h2>スタッフ別の年間報酬（仮）</h2></div></div>'+
   '<div class="scroll"><table><tr><th>スタッフ</th><th>ランク</th><th>役割手当/月</th><th>手当 年間</th><th>賞与 1回</th><th>年間合計</th></tr>'+
   act.map(s=>{ const per=curPeriod(); const pf=per?payFinal(s.id,per.id):{amount:0,on:false};
     const amt=pf.amount||0; const a=allowanceOf(s.id);
     return '<tr><td><b>'+esc(s.name)+'</b></td><td>'+esc(s.rankS||'—')+' / '+esc(s.rankM||'—')+'</td>'+
      '<td>'+yen(a)+'</td><td>'+yen(a*12)+'</td><td>'+yen(amt)+'</td>'+
      '<td style="color:var(--gold);font-weight:800">'+yen(a*12+amt*2)+'</td></tr>';}).join('')+
   '</table></div></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">SPOT REWARD</div><h2>スポット報酬（仮）</h2></div></div>'+
   '<div class="scroll"><table><tr><th>対象</th><th>金額</th><th>今期の該当</th></tr>'+
   [['recoveryStandardized','改善を標準化まで完遂（1件）',St.reports.filter(r=>r.stageApproved>=5).length],
    ['newcomerIndependent','新人1名を独り立ちまで導いた',0],
    ['manualPublished','マニュアル・図鑑を公開承認',St.M.manuals.filter(m=>m.published).length],
    ['fieldChief','現場責任者として単独で1組を統括',0]].map(([k,n,cnt])=>
    '<tr><td>'+esc(n)+'</td><td><input type="number" data-sp="'+k+'" value="'+((c.spot||{})[k]||0)+'" style="width:100px"></td>'+
    '<td>'+cnt+' 件</td></tr>').join('')+'</table></div>'+
   '<button class="btn pri sm" id="spsave" style="margin-top:11px">保存する</button>'+
   '<div class="tiny" style="margin-top:8px">スポット報酬は、評価者が承認した時点で該当します。'+
   '同一原因・同一成果への重複支給は行いません。支給は会社の正式承認後です。</div></div>';
  $('#poolsave').onclick=async()=>{ c.pool=c.pool||{}; c.pool.annual=+$('#poolv').value||0;
    c.pool.periodShare=clamp((+$('#poolshare').value||0)/100,0,1);
    c.pool.autoAdjust=$('#pooladj').value==='1';
    c.pool.linkProfit=$('#poollink').value==='1';
    await saveMaster('config'); toast('保存しました','ok'); viewAdmin($('#view')); };
  $('#spsave').onclick=async()=>{ c.spot=c.spot||{};
    $$('[data-sp]').forEach(i=>c.spot[i.dataset.sp]=+i.value||0);
    await saveMaster('config'); toast('保存しました','ok'); viewAdmin($('#view')); };
}

/* --- 原資の配分モデル（FY2027 4名2組体制を前提とした仮案） --- */
function poolModelCard(){
  const c=St.M.config||{}; const pool=(c.pool||{}).annual||0;
  const R=id=>St.M.ranks.find(x=>x.id===id)||{allowance:0,bonusStd:0};
  const s1=R('S1'), s2=R('S2');
  const mix=[{n:2,r:s2,id:'S2'},{n:2,r:s1,id:'S1'}];          // 事業計画の「現場4名（2組）」
  const rate=0.8;                                              // 総合評価80点を標準とした場合
  const allowance=mix.reduce((a,m)=>a+m.n*(+m.r.allowance||0),0)*12;
  const bonusPer =mix.reduce((a,m)=>a+m.n*(+m.r.bonusStd ||0),0);
  const bonus=Math.round(bonusPer*rate)*2;
  const sp=c.spot||{};
  const spot=(+sp.recoveryStandardized||0)*4+(+sp.manualPublished||0)*6+(+sp.newcomerIndependent||0)*2;
  const rest=pool-(allowance+bonus+spot);
  const row=(a,b,d)=>'<tr><td><b>'+esc(a)+'</b><div class="tiny">'+esc(d)+'</div></td>'+
    '<td style="text-align:right;font-weight:800;white-space:nowrap">'+yen(b)+'</td></tr>';
  return '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">ALLOCATION MODEL</div>'+
   '<h2>原資 '+yen(pool)+' の配分モデル（仮）</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">FY2027事業計画の「イベント現場4名・2組体制」を前提に、'+
   '役割手当・半期ボーナス・スポット報酬へ配分した場合の年額です。ランクや配点を編集すると自動で再計算されます。</div>'+
   '<div class="scroll" style="margin-top:10px"><table>'+
   row('役割手当（毎月）',allowance,'S2 '+yen(s2.allowance)+'×2名 ＋ S1 '+yen(s1.allowance)+'×2名 ＝ '+yen(allowance/12)+'／月 × 12ヶ月')+
   row('半期ボーナス（年2回）',bonus,'標準額合計 '+yen(bonusPer)+'／回 × 総合評価80点 × 2回')+
   row('スポット報酬',spot,'改善の標準化4件・マニュアル公開6件・独り立ち支援2件を想定')+
   row('予備（昇格・増員・特別成果）',rest,'S3以上への昇格や5人目の加入に備えた枠')+
   '<tr><td style="text-align:right">合計</td><td style="text-align:right"><span class="bigmoney" style="font-size:19px">'+yen(allowance+bonus+spot+rest)+'</span></td></tr>'+
   '</table></div>'+
   '<div class="sect">1人あたりの年間イメージ</div><div class="scroll"><table>'+
   '<tr><th>ランク</th><th>役割手当（年）</th><th>賞与（年2回）</th><th>年間合計</th><th>月あたり</th></tr>'+
   mix.map(m=>{const al=(+m.r.allowance||0)*12, bo=Math.round((+m.r.bonusStd||0)*rate)*2;
     return '<tr><td><b>'+esc(m.id)+' '+esc(m.r.name||'')+'</b></td><td>'+yen(al)+'</td><td>'+yen(bo)+'</td>'+
     '<td style="color:var(--gold);font-weight:800">'+yen(al+bo)+'</td><td>'+yen((al+bo)/12)+'</td></tr>';}).join('')+
   '</table></div>'+
   '<div class="tiny" style="margin-top:9px">仮の数字です。社員（山縣・赤羽）の賞与は会社の既存制度によるため、この原資には含めていません。'+
   '正式な金額・算定式・支給条件は、中川さんの承認を得てから確定します。</div></div>';
}

/* --- データ（CSV入出力・バックアップ） --- */
function adData(h){
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">EXPORT</div><h2>CSV書き出し</h2></div></div>'+
   '<div class="grid g2">'+
   [['skills','スキルマスター'],['staff','スタッフ'],['evals','認定履歴'],['xp','XP台帳'],
    ['bp','BP台帳'],['reports','改善・報告'],['audit','操作履歴']].map(([k,n])=>
    '<button class="btn" data-ex="'+k+'">'+n+'</button>').join('')+'</div></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">IMPORT</div><h2>CSV取り込み</h2></div></div>'+
   '<div class="fld"><label class="fl">取り込む対象</label><select id="imk">'+
    '<option value="skills">スキルマスター（id,cat,no,name,rarity,type,required,xp,bp,checks）</option>'+
    '<option value="staff">スタッフ（id,name,role,rankS,rankM,workRatio）</option></select></div>'+
   '<input type="file" id="imf" accept=".csv,text/csv">'+
   '<div class="tiny" style="margin-top:7px">同じidがある場合は上書きし、ない場合は追加します。'+
   'checks列は「/」区切り、先頭に * を付けると必須項目になります。取り込み前にCSVを書き出してバックアップしてください。</div>'+
   '<button class="btn pri" id="imrun" style="width:100%;margin-top:11px" disabled>取り込む</button></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">BACKUP</div><h2>バックアップ</h2></div></div>'+
   '<div class="row"><button class="btn" id="bkall">全データをJSONで書き出す</button>'+
   (St.mode!=='cloud'?'<button class="btn" id="bkrestore">バックアップから復元</button>':'')+
   '<button class="btn danger" id="reseed">マスターを初期値に戻す</button></div>'+
   (St.mode!=='cloud'?'<input type="file" id="bkfile" accept=".json,application/json" class="hide">':'')+
   '<div class="tiny" style="margin-top:8px">「初期値に戻す」はマスター（スキル・クエスト・ランク・配点）のみを置き換えます。'+
   'スタッフ・評価履歴・XP/BP台帳は消えません。'+
   (St.mode!=='cloud'?'<br><b style="color:#fcd34d">この端末のブラウザにのみ保存されています。</b>'+
     '端末を変える前、ブラウザの履歴を消す前には必ず書き出してください。':'')+
   '</div></div>'+
   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">SYSTEM</div><h2>接続情報</h2></div></div>'+
   '<div class="kv"><span>保存先</span><b>'+(St.mode==='cloud'?'Firebase（複数スタッフで共有）':'この端末のブラウザ（共有なし）')+'</b></div>'+
   (St.mode==='cloud'?'<div class="kv"><span>ログイン中のアカウント</span><b>'+esc(St.email||'—')+'</b></div>'+
     '<div class="kv"><span>アカウントID</span><b style="font-size:11px;word-break:break-all">'+esc(St.uid)+'</b></div>':'')+
   '<div class="tiny" style="margin-top:8px">保存先の切り替えは js/config.js の mode で行います。'+
   'ローカルからクラウドへ移す場合は、先にJSONで書き出してから切り替え、CSVで取り込み直してください。</div></div>';
  const EX={skills:()=>St.M.skills.map(s=>({id:s.id,cat:s.cat,no:s.no,name:s.name,rarity:s.rarity,
      type:s.typeLabel,required:s.required?1:0,xp:s.xp,bp:s.bp,
      checks:(s.checks||[]).map(c=>(c.required?'*':'')+c.text).join(' / '),version:s.version,active:s.active===false?0:1})),
    staff:()=>St.staff.map(s=>({id:s.id,name:s.name,role:s.role,rankS:s.rankS,rankM:s.rankM,
      workRatio:s.workRatio,level:lvFromXP(xpOf(s.id)).lv,certified:certifiedCount(s.id,3),
      allowance:allowanceOf(s.id),active:s.active===false?0:1})),
    evals:()=>St.evals.map(e=>({date:(e.approvedAt||'').slice(0,10),staff:(St.staff.find(s=>s.id===e.staffId)||{}).name||'',
      skillId:e.skillId,skill:(St.M.skills.find(s=>s.id===e.skillId)||{}).name||'',level:e.level,
      evaluator:e.evaluatorName||'',comment:e.comment||'',period:e.periodId||''})),
    xp:()=>St.xp.map(e=>({date:(e.at||'').slice(0,10),staff:(St.staff.find(s=>s.id===e.staffId)||{}).name||'',
      amount:e.amount,reason:e.reason,refType:e.refType,period:e.periodId})),
    bp:()=>St.bp.map(e=>({date:(e.at||'').slice(0,10),staff:(St.staff.find(s=>s.id===e.staffId)||{}).name||'',
      cat:e.cat,amount:e.amount,reason:e.reason,period:e.periodId})),
    reports:()=>St.reports.map(r=>({date:(r.createdAt||'').slice(0,10),staff:(St.staff.find(s=>s.id===r.staffId)||{}).name||'',
      kind:r.kind,title:r.title,situation:r.situation,cause:r.cause,action:r.action,effect:r.effect,
      standard:r.standard,stage:r.stageApproved||0,status:r.status,caseId:r.caseId||''})),
    audit:()=>[]};
  $$('[data-ex]').forEach(b=>b.onclick=async()=>{
    const k=b.dataset.ex;
    let rows = k==='audit' ? await colGet(PATH.AUDIT) : EX[k]();
    if(k==='audit') rows=rows.map(a=>({date:(a.at||'').slice(0,19),by:a.byName||a.by,action:a.action,target:a.target,detail:a.detail}));
    if(!rows.length) return toast('書き出すデータがありません','bad');
    download(k+'_'+todayISO()+'.csv',toCSV(rows));
  });
  let parsed=null;
  $('#imf').onchange=e=>{ const f=e.target.files[0]; if(!f) return;
    const rd=new FileReader(); rd.onload=()=>{ try{ parsed=parseCSV(rd.result);
      toast(parsed.length+'行を読み込みました','ok'); $('#imrun').disabled=false;
    }catch(err){ toast('CSVを読めませんでした','bad'); } }; rd.readAsText(f,'utf-8'); };
  $('#imrun').onclick=async()=>{
    if(!parsed) return;
    const k=$('#imk').value;
    try{
      if(k==='skills'){
        parsed.forEach(r=>{
          const o={id:r.id||((r.cat||'C01')+'-'+String(r.no||1).padStart(3,'0')),
            cat:r.cat||'C01',no:+r.no||1,name:r.name||'',rarity:+r.rarity||2,
            type:({'共通':'c','専門':'s','管理':'m','改善':'k'})[r.type]||r.type||'c',
            typeLabel:r.type||'共通',required:String(r.required)==='1',
            xp:+r.xp||0,bp:+r.bp||0,
            checks:(r.checks||'').split('/').map(x=>x.trim()).filter(Boolean)
                   .map(x=>({text:x.replace(/^\*/,'').trim(),required:x.trim().charAt(0)==='*'})),
            evidence:'実技確認／記録・写真',prereq:[],grants:[],evaluators:['evaluator','admin'],
            validMonths:0,version:+r.version||1,active:String(r.active)!=='0'};
          if(!o.name) return;
          const i=St.M.skills.findIndex(s=>s.id===o.id);
          if(i>=0) St.M.skills[i]=Object.assign(St.M.skills[i],o); else St.M.skills.push(o);
        });
        await saveSkills();
      } else {
        for(const r of parsed){ if(!r.name) continue;
          const ex=St.staff.find(s=>s.id===r.id)||{};
          await saveStaff(Object.assign({id:r.id||uid('st'),titles:[],active:true,payTarget:true,targetScale:1},ex,
            {name:r.name,role:r.role||'',rankS:r.rankS||'',rankM:r.rankM||'',workRatio:+r.workRatio||100}));
        }
      }
      await audit('import',k,parsed.length+'行');
      toast('取り込みました','ok'); render();
    }catch(e){ toast('取り込みに失敗しました：'+e.message,'bad'); }
  };
  $('#bkall').onclick=async()=>{
    const raw = Store.dumpLocal();
    const all={exportedAt:new Date().toISOString(),mode:St.mode,
      master:St.M,staff:St.staff,evals:St.evals,
      xp:St.xp,bp:St.bp,apps:St.apps,reports:St.reports,thanks:St.thanks,periods:St.periods,
      _raw: raw||undefined};
    download('aqua_caravan_quest_backup_'+todayISO()+'.json',JSON.stringify(all,null,1),'application/json');
  };
  const br=$('#bkrestore');
  if(br) br.onclick=()=>$('#bkfile').click();
  const bf=$('#bkfile');
  if(bf) bf.onchange=e=>{
    const f=e.target.files[0]; if(!f) return;
    const rd=new FileReader();
    rd.onload=async()=>{
      try{
        const o=JSON.parse(rd.result);
        if(!o._raw) return toast('この端末で書き出したバックアップではありません','bad');
        if(!confirm('現在のデータをバックアップの内容で置き換えます。よろしいですか？')) return;
        Store.restoreLocal(o._raw);
        toast('復元しました。読み込み直します','ok');
        setTimeout(()=>location.reload(),900);
      }catch(err){ toast('復元に失敗しました：'+err.message,'bad'); }
    };
    rd.readAsText(f,'utf-8');
  };
  $('#reseed').onclick=async()=>{
    if(!confirm('マスターを初期値に戻します。スキル・クエスト・配点の編集内容は失われます。よろしいですか？')) return;
    try{ await runSetup(); await loadMaster(); toast('初期値に戻しました','ok'); render(); }
    catch(e){ toast('失敗しました：'+e.message,'bad'); }
  };
}
function adLog(h){
  h.innerHTML='<div class="card"><div class="hd"><div><div class="eyebrow">AUDIT LOG</div><h2>操作履歴</h2></div></div>'+
   '<div id="logb"><div class="empty">読み込み中…</div></div></div>';
  colGet(PATH.AUDIT).then(rows=>{
    rows.sort((a,b)=>(b.at||'').localeCompare(a.at||''));
    $('#logb').innerHTML= rows.length?'<div class="scroll"><table><tr><th>日時</th><th>実行者</th><th>操作</th><th>対象</th><th>内容</th></tr>'+
      rows.slice(0,200).map(a=>'<tr><td>'+esc((a.at||'').slice(0,16).replace('T',' '))+'</td>'+
      '<td>'+esc(a.byName||'—')+'</td><td>'+esc(a.action)+'</td><td>'+esc(a.target||'')+'</td>'+
      '<td>'+esc(a.detail||'')+'</td></tr>').join('')+'</table></div>':'<div class="empty">履歴はまだありません</div>';
  });
}


/* ============================================================
   スプレッドシートへ書き出す内容の定義
   CSV書き出しとスプレッドシート連携で共通に使います
   ============================================================ */
const SHEETS = {
  staff:{ name:'スタッフ状況', label:'スタッフ状況',
    rows:()=>St.staff.map(s=>{
      const per=curPeriod(), e=per?evaluate(s.id,per.id):null;
      return { id:s.id, 名前:s.name, 役割:s.role||'',
        レベル:lvFromXP(xpOf(s.id)).lv, 累計XP:xpOf(s.id),
        認定スキル数:certifiedCount(s.id,3), 指導認定数:certifiedCount(s.id,4),
        専門職ランク:s.rankS||'', マネジメントランク:s.rankM||'',
        役割手当月額:allowanceOf(s.id),
        今期BP:per?bpOf(s.id,per.id):0,
        総合評価:e?e.total:'', 賞与試算:e?payFinal(s.id,per.id).amount:'',
        担当割合:s.workRatio==null?100:s.workRatio,
        状態:s.active===false?'停止':'利用中',
        評価者:s.isEvaluator?'○':'' };
    })},
  evals:{ name:'認定履歴', label:'認定履歴',
    rows:()=>St.evals.slice().sort((a,b)=>(b.approvedAt||'').localeCompare(a.approvedAt||'')).map(e=>({
      日付:(e.approvedAt||'').slice(0,10),
      スタッフ:(St.staff.find(s=>s.id===e.staffId)||{}).name||'',
      スキルID:e.skillId,
      スキル名:(St.M.skills.find(s=>s.id===e.skillId)||{}).name||'',
      分野:(St.M.cats.find(c=>c.id===((St.M.skills.find(s=>s.id===e.skillId)||{}).cat))||{}).name||'',
      習得度:e.level, 評価者:e.evaluatorName||'', コメント:e.comment||'',
      評価期間:e.periodId||'', 基準バージョン:e.version||1 }))},
  xp:{ name:'XP台帳', label:'XP台帳',
    rows:()=>St.xp.slice().sort((a,b)=>(b.at||'').localeCompare(a.at||'')).map(e=>({
      日時:(e.at||'').slice(0,16).replace('T',' '),
      スタッフ:(St.staff.find(s=>s.id===e.staffId)||{}).name||'',
      XP:e.amount, 理由:e.reason||'', 種別:e.refType||'', 評価期間:e.periodId||'' }))},
  bp:{ name:'BP台帳', label:'BP台帳',
    rows:()=>St.bp.slice().sort((a,b)=>(b.at||'').localeCompare(a.at||'')).map(e=>({
      日時:(e.at||'').slice(0,16).replace('T',' '),
      スタッフ:(St.staff.find(s=>s.id===e.staffId)||{}).name||'',
      評価分野:((St.M.config||{}).catLabels||{})[e.cat]||e.cat||'',
      BP:e.amount, 理由:e.reason||'', 種別:e.refType||'', 評価期間:e.periodId||'' }))},
  reports:{ name:'改善クエスト', label:'改善クエスト',
    rows:()=>St.reports.slice().sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).map(r=>({
      起票日:(r.createdAt||'').slice(0,10),
      スタッフ:(St.staff.find(s=>s.id===r.staffId)||{}).name||'',
      種類:r.kind||'', 件名:r.title||'',
      問題現状:r.situation||'', 原因と証拠:r.cause||'', 対策:r.action||'',
      効果測定:r.effect||'', 標準化:r.standard||'',
      承認段階:r.stageApproved||0, 状態:r.status||'', 案件ID:r.caseId||'' }))},
  bonus:{ name:'賞与試算', label:'賞与試算',
    rows:()=>{
      const per=curPeriod(); if(!per) return [];
      const lab=(St.M.config||{}).catLabels||{};
      return St.staff.filter(s=>s.active!==false).map(s=>{
        const e=evaluate(s.id,per.id); const o={ 評価期間:per.name, スタッフ:s.name,
          専門職:s.rankS||'', マネジメント:s.rankM||'' };
        e.rows.forEach(r=>{ o[(lab[r.k]||r.k)+'_目標BP']=r.target;
          o[(lab[r.k]||r.k)+'_実績BP']=r.got; o[(lab[r.k]||r.k)+'_点']=r.score; });
        o.総合評価=e.total; o.標準支給額=e.std; o.業績係数=e.coef; o.担当割合=Math.round(e.ratio*100);
        o.原資調整係数=Math.round(payFinal(s.id,per.id).coef*1000)/1000;
        const fa=payFinal(s.id,per.id).amount;
        o.役割手当月額=allowanceOf(s.id); o.賞与試算額=fa;
        o.年間合計=allowanceOf(s.id)*12+fa*2;
        return o; });
    }},
  skills:{ name:'スキルマスター', label:'スキルマスター',
    rows:()=>St.M.skills.map(s=>({
      id:s.id, cat:s.cat, 分野:(St.M.cats.find(c=>c.id===s.cat)||{}).name||'',
      no:s.no, name:s.name, rarity:s.rarity, type:s.typeLabel||'',
      required:s.required?1:0, xp:s.xp, bp:s.bp,
      checks:(s.checks||[]).map(c=>(c.required?'*':'')+c.text).join(' / '),
      version:s.version||1, active:s.active===false?0:1 }))}
};

/* シートへ書き出す */
async function pushSheet(key){
  const d=SHEETS[key]; if(!d) return;
  await Sheets.write(d.name, d.rows());
}
async function pushBonusSheet(per,rows){
  await pushSheet('bonus');
}
async function gmPushAll(){
  if(!window.Sheets||!Sheets.enabled()) return toast('スプレッドシートが未設定です','bad');
  toast('スプレッドシートへ書き出しています…');
  const keys=['staff','evals','xp','bp','reports','bonus'];
  try{
    for(const k of keys) await pushSheet(k);
    await audit('sheets','push',keys.join(','));
    toast('書き出しました','ok');
  }catch(e){ toast('書き出しに失敗しました：'+e.message,'bad'); }
}

/* ============ 管理：シート連携 ============ */
function adSheets(h){
  const cfg=St.M.config||{};
  const sc=cfg.sheets||{};
  h.innerHTML=
   '<div class="card"><div class="hd"><div><div class="eyebrow">GOOGLE SHEETS</div><h2>スプレッドシート連携</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">Googleスプレッドシートへ、スタッフの状況・認定履歴・台帳・賞与試算を書き出せます。'+
   'スキルマスターはシート側で編集して取り込むこともできます。</div>'+
   '<div class="fld" style="margin-top:12px"><label class="fl">ウェブアプリのURL</label>'+
     '<input type="text" id="shurl" value="'+esc(sc.url||'')+'" placeholder="https://script.google.com/macros/s/…/exec"></div>'+
   '<div class="fld"><label class="fl">合言葉（スクリプト内の TOKEN と同じ文字列）</label>'+
     '<input type="text" id="shtok" value="'+esc(sc.token||'')+'" placeholder="aqua-caravan"></div>'+
   '<label class="pill" style="cursor:pointer"><input type="checkbox" id="shauto"'+(sc.autoPush?' checked':'')+
     ' style="width:auto;margin-right:5px">承認のたびに自動で追記する</label>'+
   '<div class="row" style="margin-top:12px"><button class="btn pri" id="shsave">保存する</button>'+
     '<button class="btn" id="shtest">接続テスト</button></div>'+
   '<div id="shinfo" class="tiny" style="margin-top:10px"></div>'+
   '<div class="tiny" style="margin-top:10px">設定手順は配布フォルダの <b>gas/Code.gs</b> の冒頭、または README の第5章にあります。</div>'+
   '</div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">EXPORT</div><h2>シートへ書き出す</h2></div></div>'+
   '<div class="scroll"><table><tr><th>シート名</th><th>件数</th><th></th></tr>'+
   Object.keys(SHEETS).map(k=>'<tr><td><b>'+esc(SHEETS[k].name)+'</b></td>'+
     '<td>'+SHEETS[k].rows().length+' 行</td>'+
     '<td style="text-align:right"><button class="btn sm" data-push="'+k+'">書き出す</button></td></tr>').join('')+
   '</table></div>'+
   '<button class="btn pri" id="shall" style="width:100%;margin-top:11px">すべて書き出す</button></div>'+

   '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">IMPORT</div>'+
   '<h2>スキルマスターを取り込む</h2></div></div>'+
   '<div class="muted" style="font-size:12.5px">スプレッドシートの「スキルマスター」シートを読み込み、'+
   'id が一致する行は上書き、無い行は追加します。取り込み前に書き出してバックアップを取ってください。</div>'+
   '<button class="btn" id="shpull" style="width:100%;margin-top:11px">シートから取り込む</button>'+
   '<div id="shpullinfo" class="tiny" style="margin-top:9px"></div></div>';

  const info=(m,bad)=>{ const el=$('#shinfo'); el.textContent=m||''; el.style.color=bad?'#fca5a5':'#6ee7b7'; };

  $('#shsave').onclick=async()=>{
    cfg.sheets={ url:$('#shurl').value.trim(), token:$('#shtok').value.trim(), autoPush:$('#shauto').checked };
    try{ await saveMaster('config'); Sheets.configure(cfg.sheets);
      await audit('sheets','config','接続設定を更新'); toast('保存しました','ok'); viewAdmin($('#view')); }
    catch(e){ toast('保存に失敗しました：'+e.message,'bad'); }
  };
  $('#shtest').onclick=async()=>{
    Sheets.configure({url:$('#shurl').value.trim(), token:$('#shtok').value.trim(), autoPush:$('#shauto').checked});
    const b=$('#shtest'); b.disabled=true; b.textContent='確認中…'; info('');
    try{ const r=await Sheets.ping();
      info('接続できました：「'+(r.title||'')+'」　既存シート '+((r.sheets||[]).length)+' 枚');
    }catch(e){ info(e.message,true); }
    b.disabled=false; b.textContent='接続テスト';
  };
  $$('[data-push]').forEach(b=>b.onclick=async()=>{
    if(!Sheets.enabled()) return toast('先にURLを保存してください','bad');
    b.disabled=true; b.textContent='書き出し中…';
    try{ await pushSheet(b.dataset.push); toast(SHEETS[b.dataset.push].name+' を書き出しました','ok'); }
    catch(e){ toast('失敗しました：'+e.message,'bad'); }
    b.disabled=false; b.textContent='書き出す';
  });
  $('#shall').onclick=async()=>{ const b=$('#shall'); b.disabled=true; b.textContent='書き出し中…';
    await gmPushAll(); b.disabled=false; b.textContent='すべて書き出す'; };
  $('#shpull').onclick=async()=>{
    if(!Sheets.enabled()) return toast('先にURLを保存してください','bad');
    if(!confirm('スプレッドシートの内容でスキルマスターを更新します。よろしいですか？')) return;
    const b=$('#shpull'); b.disabled=true; b.textContent='取り込み中…';
    try{
      const rows=await Sheets.read(SHEETS.skills.name);
      let upd=0, add=0;
      rows.forEach(r=>{
        if(!r.name) return;
        const o={ id:r.id||((r.cat||'C01')+'-'+String(r.no||1).padStart(3,'0')),
          cat:r.cat||'C01', no:+r.no||1, name:r.name, rarity:+r.rarity||2,
          type:({'共通':'c','専門':'s','管理':'m','改善':'k'})[r.type]||r.type||'c',
          typeLabel:r.type||'共通', required:String(r.required)==='1',
          xp:+r.xp||0, bp:+r.bp||0,
          checks:(r.checks||'').split('/').map(x=>x.trim()).filter(Boolean)
                 .map(x=>({text:x.replace(/^\*/,'').trim(),required:x.trim().charAt(0)==='*'})),
          evidence:'実技確認／記録・写真', prereq:[], grants:[], evaluators:['evaluator','admin'],
          validMonths:0, version:+r.version||1, active:String(r.active)!=='0' };
        const i=St.M.skills.findIndex(x=>x.id===o.id);
        if(i>=0){ St.M.skills[i]=Object.assign(St.M.skills[i],o); upd++; }
        else { St.M.skills.push(o); add++; }
      });
      await saveSkills();
      await audit('sheets','pull','更新'+upd+'件 追加'+add+'件');
      $('#shpullinfo').textContent='更新 '+upd+' 件 / 追加 '+add+' 件を反映しました';
      toast('取り込みました','ok'); render();
    }catch(e){ $('#shpullinfo').textContent=e.message; toast('取り込みに失敗しました','bad'); }
    b.disabled=false; b.textContent='シートから取り込む';
  };
}

/* ============================================================
   ゲームマスター画面 ── 全員の状況を1枚で管理するボード
   ============================================================ */
function gmEvents(limit){
  const ev=[];
  St.evals.forEach(e=>{
    const s=St.staff.find(x=>x.id===e.staffId)||{}, k=St.M.skills.find(x=>x.id===e.skillId)||{};
    ev.push({at:e.approvedAt,tag:'認定',cls:'c1',who:s.name||'',
      what:(k.name||e.skillId)+'　習得度'+e.level});
  });
  St.reports.forEach(r=>{
    const s=St.staff.find(x=>x.id===r.staffId)||{};
    ev.push({at:r.approvedAt||r.createdAt,tag:(r.stageApproved>=5?'標準化':'改善'),cls:'c2',
      who:s.name||'',what:r.title||''});
  });
  St.thanks.filter(t=>t.status==='approved').forEach(t=>{
    const f=St.staff.find(x=>x.id===t.fromId)||{}, g=St.staff.find(x=>x.id===t.toId)||{};
    ev.push({at:t.at,tag:'感謝',cls:'c3',who:(f.name||'')+' → '+(g.name||''),what:t.detail||''});
  });
  St.staff.forEach(s=>{
    (s.titles||[]).forEach(()=>{});
  });
  return ev.filter(e=>e.at).sort((a,b)=>(b.at||'').localeCompare(a.at||'')).slice(0,limit||30);
}
function gmPending(sid){
  return St.apps.filter(a=>a.staffId===sid&&a.status==='pending').length
       + St.reports.filter(r=>r.staffId===sid&&r.status==='pending').length;
}
function viewGM(v){
  const per=curPeriod();
  const act=St.staff.filter(s=>s.active!==false);
  const u=poolUsage();
  const avgLv = act.length? Math.round(act.reduce((a,s)=>a+lvFromXP(xpOf(s.id)).lv,0)/act.length*10)/10 : 0;
  const sort=St.gmSort;
  const scored=act.map(s=>{
    const X=xpOf(s.id), L=lvFromXP(X), e=per?evaluate(s.id,per.id):null;
    const pay=per?payFinal(s.id,per.id).amount:0;
    return {s,X,L,e,pay,cert:certifiedCount(s.id,3),bp:per?bpOf(s.id,per.id):0,pend:gmPending(s.id)};
  });
  scored.sort((a,b)=>{
    if(sort==='level') return b.L.lv-a.L.lv;
    if(sort==='bp') return b.bp-a.bp;
    if(sort==='cert') return b.cert-a.cert;
    if(sort==='pend') return b.pend-a.pend;
    return (a.s.name||'').localeCompare(b.s.name||'','ja');
  });
  const pc=n=>u.pool?clamp(n/u.pool*100,0,100):0;

  v.innerHTML=
  '<div class="card gmhero"><div class="hd"><div><div class="eyebrow">GAME MASTER</div>'+
    '<h2>'+esc(per?per.name:'評価期間が未設定')+' の状況</h2></div>'+
    '<div class="spacer" style="flex:1"></div>'+
    (per?'<span class="pill '+(per.status==='open'?'ok':'')+'">'+(per.status==='open'?'進行中':'締め済')+'</span>':'')+
  '</div>'+
  '<div class="hstats" style="grid-template-columns:repeat(4,1fr)">'+
    '<div class="hstat"><div class="k">パーティ</div><div class="v">'+act.length+'</div><div class="u">名</div></div>'+
    '<div class="hstat"><div class="k">平均レベル</div><div class="v">'+avgLv+'</div><div class="u">Lv</div></div>'+
    '<div class="hstat"><div class="k">承認待ち</div><div class="v" style="'+(pendingCount()?'':'opacity:.5')+'">'+pendingCount()+'</div><div class="u">件</div></div>'+
    '<div class="hstat"><div class="k">進行中の改善</div><div class="v">'+St.reports.filter(r=>(r.stageApproved||0)<5).length+'</div><div class="u">件</div></div>'+
  '</div>'+
  '<div class="sect" style="margin-top:16px">報酬原資の消化</div>'+
  '<div class="poolbar"><i style="width:'+pc(u.allowance)+'%;background:linear-gradient(90deg,#2563eb,#60a5fa)"></i>'+
    '<i style="width:'+pc(u.bonus)+'%;background:linear-gradient(90deg,#0e7490,#22d3ee)"></i>'+
    '<i style="width:'+pc(u.spot)+'%;background:linear-gradient(90deg,#b4810f,#f5c04a)"></i></div>'+
  '<div class="row" style="margin-top:8px"><div class="tiny" style="flex:1">'+
    '年間原資 '+yen(u.pool)+' ／ 使用 '+yen(u.used)+'</div>'+
    '<b style="color:'+(u.rest<0?'#fca5a5':'var(--gold)')+'">残り '+yen(u.rest)+'</b></div>'+
  '</div>'+

  '<div class="row" style="margin-top:14px">'+
    '<div class="sect" style="margin:0;flex:1">パーティ</div>'+
    '<select id="gmsort" style="max-width:150px">'+
      [['level','レベル順'],['bp','今期BP順'],['cert','認定数順'],['pend','承認待ち順'],['name','名前順']]
      .map(([k,n])=>'<option value="'+k+'"'+(sort===k?' selected':'')+'>'+n+'</option>').join('')+
    '</select></div>'+
  (scored.length?'<div class="pgrid">'+scored.map(x=>gmCard(x,per)).join('')+'</div>'
    :'<div class="card"><div class="empty">スタッフが登録されていません。管理 → スタッフ から追加してください。</div></div>')+

  gmHeatCard(act)+
  gmTimelineCard()+

  '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">ACTIONS</div><h2>一括操作</h2></div></div>'+
   '<div class="row">'+
     '<button class="btn pri" id="gmapprove">承認待ちを処理する（'+pendingCount()+'）</button>'+
     '<button class="btn" id="gmbonus">今期の賞与を確定する</button>'+
     (window.Sheets&&Sheets.enabled()?'<button class="btn gold" id="gmsheet">スプレッドシートへ書き出す</button>'
       :'<button class="btn" id="gmsheetset">スプレッドシートと連携する</button>')+
   '</div>'+
   '<div class="tiny" style="margin-top:8px">賞与の確定は試算を保存するだけです。実際の支給は会社の正式承認が必要です。</div></div>';

  $('#gmsort').onchange=e=>{ St.gmSort=e.target.value; viewGM(v); };
  $$('[data-gms]').forEach(e=>e.onclick=()=>openGMStaff(e.dataset.gms));
  $('#gmapprove').onclick=()=>{ St.tab='admin'; St.adminTab='approve'; render(); window.scrollTo(0,0); };
  $('#gmbonus').onclick=()=>gmConfirmBonus();
  const gs=$('#gmsheet'); if(gs) gs.onclick=()=>gmPushAll();
  const gss=$('#gmsheetset'); if(gss) gss.onclick=()=>{ St.tab='admin'; St.adminTab='sheets'; render(); window.scrollTo(0,0); };
}

function gmCard(x,per){
  const s=x.s, L=x.L;
  const rs=rankOf(s.id,'S'), rm=rankOf(s.id,'M');
  const rows=x.e?x.e.rows:[];
  return '<div class="pcard" data-gms="'+esc(s.id)+'">'+
   (x.pend?'<span class="pcbadge">'+x.pend+'</span>':'')+
   '<div class="pctop">'+
     '<div class="pcav">'+esc((s.name||'?').slice(0,1))+'</div>'+
     '<div style="flex:1;min-width:0">'+
       '<div class="pcname">'+esc(s.name)+'</div>'+
       '<div class="tiny">'+esc(s.role||'')+'</div>'+
     '</div>'+
     '<div class="pclv"><b>'+L.lv+'</b><span>Lv</span></div>'+
   '</div>'+
   '<div class="xpbar" style="height:6px;margin-top:9px"><i style="width:'+L.pct+'%"></i></div>'+
   '<div class="row" style="margin-top:8px;gap:5px">'+
     '<span class="pill'+(rs?' info':'')+'">'+esc(rs?rs.id:'S—')+'</span>'+
     '<span class="pill'+(rm?' gold':'')+'">'+esc(rm?rm.id:'M—')+'</span>'+
     '<span class="pill">認定 '+x.cert+'</span>'+
   '</div>'+
   (rows.length?'<div class="minibars">'+rows.map(r=>
     '<div class="mb" title="'+esc(r.label)+' '+r.score+'点"><i style="height:'+clamp(r.score/120*100,4,100)+'%;'+
     'background:'+(r.score>=100?'#34d399':r.score>=60?'#fbbf24':'#3b82f6')+'"></i></div>').join('')+'</div>':'')+
   '<div class="pcfoot">'+
     '<div><div class="tiny">今期BP</div><b>'+num(x.bp)+'</b></div>'+
     '<div style="text-align:right"><div class="tiny">賞与試算</div>'+
     '<b style="color:var(--gold)">'+yen(x.pay||0)+'</b></div>'+
   '</div></div>';
}

function gmHeatCard(act){
  if(!act.length) return '';
  const cats=St.M.cats;
  const cell=(s,c)=>{
    const ids=St.M.skills.filter(x=>x.cat===c.id&&x.active!==false).map(x=>x.id);
    const n=ids.filter(i=>skillLevel(s.id,i)>=3).length;
    const p=ids.length? n/ids.length : 0;
    const bg = p>=0.8?'rgba(52,211,153,.75)' : p>=0.5?'rgba(45,212,191,.55)' :
               p>=0.25?'rgba(251,191,36,.5)' : p>0?'rgba(59,130,246,.35)' : 'rgba(255,255,255,.05)';
    return '<td class="heat" style="background:'+bg+'" title="'+esc(c.name)+' '+n+'/'+ids.length+'">'+(n||'')+'</td>';
  };
  return '<div class="card" style="margin-top:14px"><div class="hd"><div><div class="eyebrow">SKILL MAP</div>'+
   '<h2>分野別の到達状況</h2></div></div>'+
   '<div class="scroll"><table class="heatt"><tr><th>スタッフ</th>'+
   cats.map(c=>'<th title="'+esc(c.name)+'">'+esc(c.short||c.name.slice(0,2))+'</th>').join('')+'</tr>'+
   act.map(s=>'<tr><td class="hname">'+esc(s.name)+'</td>'+cats.map(c=>cell(s,c)).join('')+'</tr>').join('')+
   '</table></div>'+
   '<div class="lg" style="margin-top:9px">'+
     '<span><i style="background:rgba(255,255,255,.08)"></i>未着手</span>'+
     '<span><i style="background:rgba(59,130,246,.35)"></i>25%未満</span>'+
     '<span><i style="background:rgba(251,191,36,.5)"></i>50%未満</span>'+
     '<span><i style="background:rgba(45,212,191,.55)"></i>80%未満</span>'+
     '<span><i style="background:rgba(52,211,153,.75)"></i>80%以上</span></div>'+
   '<div class="tiny" style="margin-top:6px">数字は認定済み（習得度3以上）の項目数です。空白の列が、その分野の担い手がいないところです。</div></div>';
}

function gmTimelineCard(){
  const ev=gmEvents(25);
  return '<div class="card" style="margin-top:12px"><div class="hd"><div><div class="eyebrow">TIMELINE</div>'+
   '<h2>最近の動き</h2></div></div>'+
   (ev.length?'<div class="tl">'+ev.map(e=>
     '<div class="tlrow"><span class="tldot '+e.cls+'"></span>'+
     '<span class="tldate">'+esc((e.at||'').slice(5,10).replace('-','/'))+'</span>'+
     '<span class="pill '+(e.cls==='c1'?'info':e.cls==='c2'?'gold':'')+'">'+esc(e.tag)+'</span>'+
     '<span class="tlwho">'+esc(e.who)+'</span>'+
     '<span class="tlwhat">'+esc(e.what)+'</span></div>').join('')+'</div>'
    :'<div class="empty">まだ記録がありません</div>')+'</div>';
}

/* --- スタッフ1人の詳細（GMの操作盤） --- */
function openGMStaff(sid){
  const s=St.staff.find(x=>x.id===sid); if(!s) return;
  const per=curPeriod();
  const X=xpOf(sid), L=lvFromXP(X), e=per?evaluate(sid,per.id):null;
  const nS=nextRank(sid,'S'), nM=nextRank(sid,'M');
  const rdS=rankReady(sid,nS), rdM=rankReady(sid,nM);
  const cats=St.M.cats.map(c=>{
    const ids=St.M.skills.filter(x=>x.cat===c.id&&x.active!==false).map(x=>x.id);
    const n=ids.filter(i=>skillLevel(sid,i)>=3).length;
    return {c,n,t:ids.length,p:ids.length?Math.round(n/ids.length*100):0};
  });
  const recent=St.xp.filter(x=>x.staffId===sid).sort((a,b)=>(b.at||'').localeCompare(a.at||'')).slice(0,8);
  const body=
   '<div class="row"><span class="pill info">Lv.'+L.lv+'</span><span class="pill">累計 '+num(X)+' XP</span>'+
     '<span class="pill">認定 '+certifiedCount(sid,3)+' / '+St.M.skills.length+'</span>'+
     '<span class="pill gold">役割手当 '+yen(allowanceOf(sid))+'/月</span></div>'+
   '<div class="xpbar" style="margin-top:10px"><i style="width:'+L.pct+'%"></i></div>'+
   '<div class="tiny" style="margin-top:4px">次のレベルまで '+num(L.need-L.into)+' XP</div>'+

   (e?'<div class="sect">今期の評価（'+esc(per.name)+'）</div>'+
     e.rows.map(r=>'<div class="bfield"><div class="lb">'+esc(r.label)+
       '<em>'+num(r.got)+' / '+num(r.target)+' BP</em>'+
       '<div class="meter"><i style="width:'+clamp(r.score/120*100,0,100)+'%"></i></div></div>'+
       '<b>'+r.score+'</b></div>').join('')+
     '<div class="row" style="margin-top:10px"><div style="flex:1"><div class="tiny">総合</div>'+
       '<b style="font-size:19px">'+e.total+' 点</b></div>'+
       '<div style="text-align:right"><div class="tiny">賞与試算</div>'+
       '<div class="bigmoney" style="font-size:24px">'+yen(payFinal(s.id,per.id).amount)+'</div></div></div>':'')+

   '<div class="sect">分野別の到達</div>'+
   cats.map(c=>'<div class="bfield"><div class="lb">'+esc(c.c.name)+'<em>'+c.n+' / '+c.t+'</em>'+
     '<div class="meter"><i style="width:'+c.p+'%;background:'+esc(c.c.color)+'"></i></div></div>'+
     '<b style="font-size:12px">'+c.p+'%</b></div>').join('')+

   '<div class="sect">ランク</div>'+
   [[nS,rdS,'S','専門職'],[nM,rdM,'M','マネジメント']].map(([r,rd,route,label])=>
     !r? '<div class="kv"><span>'+label+'</span><b>最上位です</b></div>'
       : '<div class="card tight" style="margin-bottom:8px"><div class="row">'+
         '<div style="flex:1"><div class="tiny">'+label+' 次のランク</div>'+
         '<b>'+esc(r.id)+' '+esc(r.name)+'</b></div>'+
         (rd.ok?'<button class="btn sm pri" data-promote="'+route+'">昇格させる</button>'
               :'<span class="pill">条件未達</span>')+'</div>'+
         rd.items.map(i=>'<div class="tiny" style="margin-top:4px">'+esc(i.t)+'　'+
           '<b style="color:'+(i.now>=i.need?'#6ee7b7':'#fcd34d')+'">'+i.now+' / '+i.need+'</b></div>').join('')+
         '</div>').join('')+

   '<div class="sect">その場で加点する</div>'+
   '<div class="grid g2"><div class="fld"><label class="fl">XP</label><input type="number" id="gxp" value="0"></div>'+
   '<div class="fld"><label class="fl">BP</label><input type="number" id="gbp" value="0"></div></div>'+
   '<div class="fld"><label class="fl">評価分野</label><select id="gcat">'+
     BPCAT.map(k=>'<option value="'+k+'">'+esc(((St.M.config||{}).catLabels||{})[k]||k)+'</option>').join('')+'</select></div>'+
   '<div class="fld"><label class="fl">理由（記録に残ります）</label>'+
     '<input type="text" id="greason" placeholder="例：7/12 すみよし保育園での単独解説"></div>'+
   '<button class="btn pri" id="ggrant" style="width:100%">加点する</button>'+

   (recent.length?'<div class="sect">直近のXP</div><div class="scroll"><table>'+
     recent.map(h=>'<tr><td>'+esc((h.at||'').slice(0,10))+'</td><td>'+esc(h.reason||'')+'</td>'+
     '<td style="text-align:right;color:var(--gold);font-weight:800">+'+num(h.amount)+'</td></tr>').join('')+
     '</table></div>':'');

  openModal('GM / STAFF', s.name, body, root=>{
    $$('[data-promote]',root).forEach(b=>b.onclick=async()=>{
      const route=b.dataset.promote;
      const r=nextRank(sid,route); if(!r) return;
      if(!confirm(s.name+' さんを '+r.id+' '+r.name+' に昇格させます。よろしいですか？')) return;
      b.disabled=true;
      try{
        const upd=Object.assign({},s); if(route==='S') upd.rankS=r.id; else upd.rankM=r.id;
        await saveStaff(upd);
        await grantPoints(sid, 100, 0, 'skill', 'ランク昇格：'+r.id+' '+r.name, 'rank', r.id);
        await audit('promote',sid,r.id+' '+r.name);
        closeModal(); fx('RANK UP', r.id+' '+r.name, s.name+' さんが昇格しました'); render();
      }catch(err){ toast('昇格に失敗しました：'+err.message,'bad'); b.disabled=false; }
    });
    $('#ggrant',root).onclick=async()=>{
      const xp=+$('#gxp',root).value||0, bp=+$('#gbp',root).value||0;
      const reason=$('#greason',root).value.trim();
      if(!xp&&!bp) return toast('XPかBPを入力してください','bad');
      if(!reason) return toast('理由を入力してください','bad');
      const b=$('#ggrant',root); b.disabled=true;
      try{
        await grantPoints(sid,xp,bp,$('#gcat',root).value,reason,'gm','');
        closeModal(); toast('加点しました','ok');
        if(xp>=100||bp>=50) fx('REWARD','+'+num(xp)+' XP　+'+num(bp)+' BP',s.name);
        render();
      }catch(err){ toast('加点に失敗しました：'+err.message,'bad'); b.disabled=false; }
    };
  });
}

/* --- 賞与の確定 --- */
async function gmConfirmBonus(){
  const per=curPeriod();
  if(!per) return toast('評価期間がありません','bad');
  const adj=payAdjust(per.id);
  const rows=adj.rows;
  const total=adj.total;
  const u=poolUsage();
  const body=
   '<div class="muted" style="font-size:12.5px">'+esc(per.name)+' の賞与試算を確定し、記録として保存します。'+
   '保存後も金額は再計算できます。実際の支給は会社の正式承認が必要です。</div>'+
   '<div class="scroll" style="margin-top:12px"><table><tr><th>スタッフ</th><th>総合</th><th>標準額</th>'+
   (adj.on?'<th>評価どおり</th>':'')+'<th>支給額</th></tr>'+
   rows.map(r=>'<tr><td><b>'+esc(r.s.name)+'</b></td><td>'+r.e.total+'</td><td>'+yen(r.e.std)+'</td>'+
     (adj.on?'<td class="muted">'+yen(r.e.amount)+'</td>':'')+
     '<td style="color:var(--gold);font-weight:800">'+yen(r.amount)+'</td></tr>').join('')+
   '<tr><td colspan="'+(adj.on?4:3)+'" style="text-align:right">合計</td>'+
   '<td style="color:var(--gold);font-weight:900">'+yen(total)+'</td></tr></table></div>'+
   (adj.on?'<div class="card tight" style="margin-top:10px;border-color:rgba(252,211,77,.35)">'+
     '<b style="font-size:12.5px;color:#fcd34d">原資に収めるため調整係数 '+adj.coef.toFixed(3)+' 倍を全員にかけています</b>'+
     '<div class="tiny" style="margin-top:4px">評価どおりの合計 '+yen(adj.raw)+' が、この期に使える原資 '+yen(adj.cap)+
     ' を超えています。'+esc(adj.capLabel||'')+'</div></div>'
    :'<div class="kv" style="margin-top:10px"><span>この期に使える原資</span><b>'+yen(adj.cap)+'</b></div>')+
   '<div class="kv"><span>年間原資（育成予算）</span><b>'+yen(u.pool)+'</b></div>'+
   '<div class="kv"><span>この確定を含めた年間見込み</span><b style="color:'+(u.rest<0?'#fca5a5':'inherit')+'">'+yen(u.used)+'</b></div>'+
   '<div class="row" style="margin-top:14px"><button class="btn pri" id="bcok" style="flex:1">確定して保存する</button>'+
   (window.Sheets&&Sheets.enabled()?'<button class="btn gold" id="bcsheet">確定してシートにも書き出す</button>':'')+'</div>';
  openModal('BONUS','賞与の確定',body,root=>{
    const run=async(push)=>{
      const b=push?$('#bcsheet',root):$('#bcok',root); b.disabled=true; b.textContent='保存中…';
      try{
        for(const r of rows){
          await docSet(PATH.PAYROLL+'/'+per.id+'_'+r.s.id,{
            id:per.id+'_'+r.s.id, periodId:per.id, staffId:r.s.id, staffName:r.s.name,
            total:r.e.total, std:r.e.std, coef:r.e.coef, ratio:r.e.ratio,
            rawAmount:r.e.amount, poolCoef:Math.round(adj.coef*10000)/10000, amount:r.amount,
            poolCap:adj.cap, poolSrc:adj.capSrc,
            allowanceMonthly:allowanceOf(r.s.id),
            rows:r.e.rows.map(x=>({cat:x.k,target:x.target,got:x.got,score:x.score})),
            confirmedAt:new Date().toISOString(), confirmedBy:St.uid, mode:(St.M.config||{}).mode||'trial'
          });
        }
        await audit('bonus',per.id,rows.length+'名 合計'+yen(total));
        if(push) await pushBonusSheet(per,rows);
        closeModal(); fx('BONUS FIXED', yen(total), per.name+' の試算を保存しました'); render();
      }catch(e){ toast('保存に失敗しました：'+e.message,'bad'); b.disabled=false; b.textContent='確定して保存する'; }
    };
    $('#bcok',root).onclick=()=>run(false);
    const bs=$('#bcsheet',root); if(bs) bs.onclick=()=>run(true);
  });
}

/* ============ セットアップ画面 ============ */
function renderSetup(canSetup){
  $('#app').innerHTML='<div class="center"><div class="card" style="max-width:480px;text-align:left">'+
   '<div class="eyebrow">AQUA CARAVAN QUEST</div><h2 style="margin:4px 0 10px;font-size:18px">初期セットアップ</h2>'+
   '<div class="muted" style="font-size:13px">スキルマスター200項目・キャリアランク・クエスト・配点・マニュアルの初期データを投入します。'+
   '投入後はすべて管理画面から編集でき、プログラムの修正は不要です。</div>'+
   (canSetup?'<button class="btn pri" id="dosetup" style="width:100%;margin-top:16px">初期マスターを投入する</button>'
    :'<div class="card tight" style="margin-top:14px"><b style="font-size:13px;color:#fcd34d">管理者の初期設定待ちです</b>'+
     '<div class="tiny" style="margin-top:4px">このアプリはまだ初期設定が完了していません。管理者（編集権限をお持ちの方）が'+
     'セットアップを実行すると利用できるようになります。</div></div>')+
   '<div class="tiny" style="margin-top:12px">初期状態は<b>試験評価モード</b>です。正式な評価・報酬・権限の運用開始には社内承認が必要です。</div>'+
   '</div></div>';
  const b=$('#dosetup');
  if(b) b.onclick=async()=>{
    b.disabled=true; b.textContent='投入しています…';
    try{ await runSetup(); await loadMaster(); await loadAll(); toast('セットアップが完了しました','ok');
      fx('SYSTEM READY','AQUA CARAVAN QUEST','スキルマスター200項目を投入しました'); render(); }
    catch(e){ toast('失敗しました：'+e.message,'bad'); b.disabled=false; b.textContent='初期マスターを投入する'; }
  };
}
function renderFatal(msg){
  $('#app').innerHTML='<div class="center"><div class="card" style="max-width:480px;text-align:left">'+
   '<div class="eyebrow">AQUA CARAVAN QUEST</div><h2 style="margin:4px 0 10px;font-size:17px">起動できませんでした</h2>'+
   '<div class="muted" style="font-size:13px">'+esc(msg||'原因が特定できませんでした。')+'</div>'+
   '<div class="tiny" style="margin-top:12px">クラウドモードでお使いの場合は、js/config.js の Firebase 設定と、'+
   'Firebase 側で Authentication（メール／パスワード）と Firestore が有効になっているかをご確認ください。</div>'+
   '</div></div>';
}

/* ============ ログイン画面（クラウドモードのみ） ============ */
function renderLogin(){
  const cfg = window.AQQ_CONFIG||{};
  $('#app').innerHTML='<div class="center"><div style="width:100%;max-width:400px">'+
   '<div class="crest" style="margin:0 auto 14px;width:54px;height:54px">'+
   '<svg viewBox="0 0 24 24" fill="none" stroke="#fde68a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+
   '<path d="M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>'+
   '<path d="M12 4c2.6 1.4 4 3.4 4 5.5S14.6 13 12 14c-2.6-1-4-2.4-4-4.5S9.4 5.4 12 4z"/></svg></div>'+
   '<div class="bname" style="font-size:16px;text-align:center">AQUA CARAVAN</div>'+
   '<div class="bsub" style="text-align:center;margin-bottom:18px">QUEST SYSTEM</div>'+
   '<div class="card" style="text-align:left">'+
     '<div id="lgmode" class="tiny" style="margin-bottom:10px">メールアドレスとパスワードでログインしてください。</div>'+
     '<div class="fld"><label class="fl">メールアドレス</label>'+
       '<input type="text" id="lgmail" autocomplete="username" placeholder="staff@example.com"></div>'+
     '<div class="fld"><label class="fl">パスワード</label>'+
       '<input type="password" id="lgpass" autocomplete="current-password" placeholder="6文字以上"></div>'+
     '<button class="btn pri" id="lgin" style="width:100%">ログイン</button>'+
     (cfg.allowSignUp!==false?'<button class="btn" id="lgup" style="width:100%;margin-top:8px">はじめての方：アカウントを作成</button>':'')+
     '<button class="btn sm" id="lgreset" style="width:100%;margin-top:8px">パスワードを忘れた</button>'+
     '<div id="lgerr" class="tiny" style="margin-top:10px;color:#fca5a5"></div>'+
   '</div>'+
   '<div class="tiny" style="margin-top:14px;text-align:center">'+esc(cfg.orgName||'')+'<br>'+esc(cfg.deptName||'')+'</div>'+
   '</div></div>';

  const err=m=>{ $('#lgerr').textContent=m||''; };
  const creds=()=>({e:$('#lgmail').value.trim(), p:$('#lgpass').value});
  const busy=(b,on,label)=>{ b.disabled=on; b.textContent = on? '処理中…' : label; };

  $('#lgin').onclick=async()=>{
    const {e,p}=creds(); err('');
    if(!e||!p) return err('メールアドレスとパスワードを入力してください');
    const b=$('#lgin'); busy(b,true);
    try{ await Store.signIn(e,p); location.reload(); }
    catch(ex){ err(Store.authMessage(ex)); busy(b,false,'ログイン'); }
  };
  const up=$('#lgup');
  if(up) up.onclick=async()=>{
    const {e,p}=creds(); err('');
    if(!e||!p) return err('メールアドレスとパスワードを入力してください');
    if(p.length<6) return err('パスワードは6文字以上にしてください');
    busy(up,true);
    try{ await Store.signUp(e,p); location.reload(); }
    catch(ex){ err(Store.authMessage(ex)); busy(up,false,'はじめての方：アカウントを作成'); }
  };
  $('#lgreset').onclick=async()=>{
    const {e}=creds(); err('');
    if(!e) return err('メールアドレスを入力してください');
    try{ await Store.resetPassword(e); err(''); toast('再設定メールを送りました','ok'); }
    catch(ex){ err(Store.authMessage(ex)); }
  };
  $('#lgpass').addEventListener('keydown',ev=>{ if(ev.key==='Enter') $('#lgin').click(); });
}

/* ============ 経営管理モジュールへの橋渡し ============ */
window.AQQ = {
  $:$, $$:$$, esc:esc, uid:uid, yen:yen, num:num, stars:stars, clamp:clamp, todayISO:todayISO,
  toast:toast, fx:fx, openModal:openModal, closeModal:closeModal, icon:icon,
  docGet:docGet, docSet:docSet, docDel:docDel, colGet:colGet, audit:audit,
  saveMaster:saveMaster, toCSV:toCSV, parseCSV:parseCSV, download:download,
  curPeriod:curPeriod, evaluate:evaluate, bpOf:bpOf, xpOf:xpOf, lvFromXP:lvFromXP,
  allowanceOf:allowanceOf, certifiedCount:certifiedCount, grantPoints:grantPoints,
  BPCAT:BPCAT, PATH:PATH,
  state:function(){ return St; },
  render:function(){ render(); }
};

/* ============ 起動 ============ */
async function boot(){
  try{
    const st = await Store.init();
    St.mode = st.mode;
    if(st.mode==='error'){ renderFatal(st.error); return; }
    if(st.mode==='cloud' && !st.signedIn){ renderLogin(); return; }
    St.uid = st.uid; St.isAdmin = st.isAdmin; St.email = st.email;
    Store.state.onAuthChange = function(){ location.reload(); };

    const ok = await loadMaster();
    await loadAll();
    if(window.Sheets) Sheets.configure((St.M.config||{}).sheets||{});
    if(!ok){ renderSetup(St.isAdmin || St.mode==='local'); return; }
    if(window.Keiei){ try{ await Keiei.load(); Keiei.startAuto(); }catch(e){ console.warn('keiei',e); } }
    St.ready=true;
    if(localStorage.getItem('acq_pinon')==='1') St.locked=true;
    render();
  }catch(e){
    console.error(e);
    renderFatal('起動に失敗しました：'+(e&&e.message||e));
  }
}
(function(){
  let started=false;
  const go=()=>{ if(started) return; started=true; boot(); };
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',go);
  else go();
})();
