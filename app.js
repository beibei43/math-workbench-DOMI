/* 数学学习工作台 · 纯前端 / 无后端 / 数据全本地 */
(function(){
'use strict';

/* ---------------- 基础工具 ---------------- */
const $  = s => document.querySelector(s);
const $$ = s => Array.prototype.slice.call(document.querySelectorAll(s));
const D  = window.APP_DATA;
const APP_VER = 'v40';   /* 界面上可见的版本号：更新后数字变了，说明新文件已生效 */
const GUIDE = window.TOPIC_GUIDE || {};
const CALC = window.CALC_GUIDE || {};
const TASKS = D.tasks;
const TASKMAP = Object.fromEntries(TASKS.map(t=>[t.id,t]));
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => 'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const ISO = d => { const x=new Date(d); return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
const TODAY = () => ISO(new Date());
const addDays = (iso,n) => { const d=new Date(iso+'T00:00:00'); d.setDate(d.getDate()+n); return ISO(d); };
const cnDate = iso => iso ? iso.slice(5).replace('-','月')+'日' : '';
const gcd = (a,b) => { a=Math.abs(a); b=Math.abs(b); while(b){ const t=a%b; a=b; b=t; } return a||1; };
const F = (n,d) => { if(!d) return '0'; const g=gcd(n,d); n/=g; d/=g; if(d<0){n=-n;d=-d;} return d===1?String(n):n+'/'+d; };
const coprimeN = d => { const a=[]; for(let i=1;i<d;i++) if(gcd(i,d)===1) a.push(i); return a.length?a[Math.floor(Math.random()*a.length)]:1; };
const NUM = n => String(Math.round(n*1e6)/1e6);
const R = (a,b) => a + Math.floor(Math.random()*(b-a+1));
const pick = a => a[R(0,a.length-1)];
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));

let toastTimer;
function toast(msg){
  const t=$('#toast'); t.textContent=msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.add('hidden'),2400);
}
function download(name, text, mime){
  const blob = new Blob([text], {type:mime||'application/json;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name;
  document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},400);
}

/* ---------------- 状态 ---------------- */
const KEY='mxwb.v1';
const DEF_SETTINGS = { oralCount:15, writtenCount:10, calcThreshold:90, wordThreshold:80,
                       requireWord:true, allowSkip:false, notify:false,
                       aiEnabled:false, aiEndpoint:'', aiModel:'', aiKey:'' };
function blank(){ return { settings:Object.assign({},DEF_SETTINGS), completed:{}, currentId:null,
                           calcSessions:[], wordItems:[], mistakes:[], library:[], progress:{}, masteryLog:[],
                           pathDone:{}, week:null }; }
function load(){
  try{
    const raw=localStorage.getItem(KEY);
    if(!raw) return blank();
    const s=JSON.parse(raw);
    const b=blank();
    s.settings=Object.assign({},b.settings,s.settings||{});
    ['completed','progress','pathDone'].forEach(k=>{ if(!s[k]||typeof s[k]!=='object') s[k]=b[k]; });
    ['calcSessions','wordItems','mistakes','library','masteryLog'].forEach(k=>{ if(!Array.isArray(s[k])) s[k]=[]; });
    return s;
  }catch(e){ return blank(); }
}
let S=load();
let storageFull=false;           // 网页存储配额是否已满（与磁盘剩余空间无关）
function save(){
  try{ localStorage.setItem(KEY, JSON.stringify(S)); storageFull=false; save._alerted=false; }
  catch(e){
    storageFull=true;
    const msg='⚠ 本次改动没有保存成功！\n\n这是「浏览器分给本网页的存储空间」满了（通常 5–10MB），不是 C 盘磁盘满。\n备份功能不受影响，请现在就到「家长设置 → 导出备份文件」保存一份，再清理旧题目照片。';
    toast('⚠ 本次未保存：网页存储已满，请到家长设置导出备份');
    if(!save._alerted){ save._alerted=true; try{ alert(msg); }catch(_){} }
    updateStorageInfo();
  }
  scheduleSync();
}

/* ---------------- 跨设备同步（GitHub 文件同步，见 sync.js） ---------------- */
var SYNC_META_KEY='mxwb-sync-meta';
function syncMeta(){ try{ return JSON.parse(localStorage.getItem(SYNC_META_KEY))||{updatedAt:0}; }catch(e){ return {updatedAt:0}; } }
function setSyncMeta(m){ try{ localStorage.setItem(SYNC_META_KEY, JSON.stringify(m)); }catch(e){} }
var _syncTimer=null;
function scheduleSync(){
  if(!window.SYNC) return;
  if(_syncTimer) clearTimeout(_syncTimer);
  _syncTimer=setTimeout(doSyncPush, 800);   // 合并连续改动，避免每次保存都请求
}
function doSyncPush(){
  if(!window.SYNC) return;
  if(!SYNC.getToken()){ updateSyncChip('未配置同步'); return; }
  var payload={updatedAt:Date.now(), data: safeParse(localStorage.getItem(KEY))};
  SYNC.push(payload).then(function(r){
    if(r.ok){ setSyncMeta({updatedAt:payload.updatedAt}); SYNC.setLastSync({at:Date.now(),from:'push',updatedAt:payload.updatedAt}); updateSyncChip('已同步'); }
    else { updateSyncChip(r.reason==='no-token'?'未配置同步':'同步失败'); }
  }).catch(function(){ updateSyncChip('同步失败'); });
}
function updateSyncChip(text){
  var el=document.getElementById('syncChip'); if(!el) return;
  if(!window.SYNC){ el.textContent='同步未加载'; return; }
  var label=text||'';
  if(!label){ var ls=SYNC.lastSync();
    if(ls){ var d=new Date(ls.at), hh=('0'+d.getHours()).slice(-2), mm=('0'+d.getMinutes()).slice(-2);
      label='上次'+(ls.from==='pull'?'拉取':'同步')+' '+hh+':'+mm; }
    else label=SYNC.getToken()?'待同步':'未配置同步';
  }
  el.textContent=label;
}
function safeParse(s){ try{ return JSON.parse(s); }catch(e){ return null; } }

// 启动时：先渲染本地，再后台合并云端最新
function boot(){
  var local=localStorage.getItem(KEY);
  var localUpdatedAt=syncMeta().updatedAt||0;
  if(local){ try{ S=load(); }catch(e){} }   /* 走 load() 补齐老版本数据里没有的字段 */
  renderAll();
  if(!window.SYNC || !SYNC.getToken()){ updateSyncChip('未配置同步'); return Promise.resolve(); }
  return SYNC.reconcile(localUpdatedAt, function(d){ S=d; try{ localStorage.setItem(KEY, JSON.stringify(S)); }catch(e){} })
    .then(function(res){ if(res.applied){ renderAll(); toast('已从云端同步最新数据'); } updateSyncChip(res.applied?'已同步':'已是最新'); })
    .catch(function(){ updateSyncChip('同步异常'); });
}
function doSyncNow(){
  if(!window.SYNC){ toast('同步模块未加载'); return; }
  if(!SYNC.getToken()){ toast('请先在「家长设置」填入 GitHub 访问令牌'); var t=$('#setToken'); if(t) t.focus(); return; }
  var localUpdatedAt=syncMeta().updatedAt||0;
  return SYNC.reconcile(localUpdatedAt, function(d){ S=d; try{ localStorage.setItem(KEY, JSON.stringify(S)); }catch(e){} })
    .then(function(res){
      if(res.applied){ renderAll(); }
      var payload={updatedAt:Date.now(), data:safeParse(localStorage.getItem(KEY))};
      return SYNC.push(payload).then(function(r){
        if(r.ok){ setSyncMeta({updatedAt:payload.updatedAt}); SYNC.setLastSync({at:Date.now(),from:'push',updatedAt:payload.updatedAt}); updateSyncChip('已同步'); toast(res.applied?'已从云端合并并同步成功':'已同步到云端'); }
        else { updateSyncChip('同步失败'); toast('同步失败：'+(r.detail||r.status||r.reason||'未知错误')); }
      });
    })
    .catch(function(e){ updateSyncChip('同步异常'); toast('同步异常：'+(e&&e.message||e)); });
}
function testSync(){
  if(!window.SYNC){ toast('同步模块未加载'); return; }
  if(!SYNC.getToken()){ toast('请先填入 GitHub 访问令牌'); return; }
  SYNC.pull().then(function(r){
    if(r.exists && !r.error){ toast('✅ 连接成功：已读到仓库中的 sync.json'); }
    else if(r.error){ toast('读到但出错：'+r.error); }
    else { toast('✅ 连接成功（仓库里还没有 sync.json，首次同步会创建）'); }
  }).catch(function(e){ toast('连接失败：'+(e&&e.message||e)); });
}

/* ---------------- 图片仓库：IndexedDB 优先，file:// 下自动降级到 localStorage ---------------- */
const IMG={
  _db:null, _idbOK:true, P:'mxwb:img:',
  open(){ return new Promise((res,rej)=>{
    if(this._db) return res(this._db);
    if(!this._idbOK||!window.indexedDB) return rej(new Error('no-idb'));
    let q;
    try{ q=indexedDB.open('mxwb-images',1); }catch(e){ this._idbOK=false; return rej(e); }
    q.onupgradeneeded=()=>{ if(!q.result.objectStoreNames.contains('imgs')) q.result.createObjectStore('imgs'); };
    q.onsuccess=()=>{ this._db=q.result; res(q.result); };
    q.onerror=()=>{ this._idbOK=false; rej(q.error); };
  });},
  lsKeys(){ try{ return Object.keys(localStorage).filter(k=>k.indexOf(this.P)===0); }catch(e){ return []; } },
  lsGet(k){ try{ return localStorage.getItem(this.P+k)||''; }catch(e){ return ''; } },
  async put(k,v){
    try{
      const db=await this.open();
      await new Promise((res,rej)=>{ const t=db.transaction('imgs','readwrite');
        t.objectStore('imgs').put(v,k); t.oncomplete=()=>res(); t.onerror=()=>rej(t.error); });
    }catch(e){
      try{ localStorage.setItem(this.P+k,v); }
      catch(err){ throw new Error('网页存储空间不足：题目照片存不下。请先到「家长设置」导出备份，再用「启动工作台.bat」以 http 方式打开（照片容量大得多），或删掉几张旧题目图片'); }
    }
  },
  async get(k){
    try{ const db=await this.open(); return await new Promise((res,rej)=>{
      const q=db.transaction('imgs','readonly').objectStore('imgs').get(k);
      q.onsuccess=()=>res(q.result||''); q.onerror=()=>rej(q.error); }); }
    catch(e){ return this.lsGet(k); }
  },
  async all(){
    const out={};
    try{ const db=await this.open(); Object.assign(out, await new Promise((res,rej)=>{
      const o={}, q=db.transaction('imgs','readonly').objectStore('imgs').openCursor();
      q.onsuccess=e=>{ const c=e.target.result; if(c){ o[c.key]=c.value; c.continue(); } else res(o); };
      q.onerror=()=>rej(q.error); })); }catch(e){}
    this.lsKeys().forEach(k=>{ out[k.slice(this.P.length)]=localStorage.getItem(k)||''; });
    return out;
  },
  async del(k){
    try{ const db=await this.open(); await new Promise(res=>{
      const t=db.transaction('imgs','readwrite'); t.objectStore('imgs').delete(k);
      t.oncomplete=()=>res(); t.onerror=()=>res(); }); }catch(e){}
    try{ localStorage.removeItem(this.P+k); }catch(e){}
  },
  async clear(){
    try{ const db=await this.open(); await new Promise(res=>{
      const t=db.transaction('imgs','readwrite'); t.objectStore('imgs').clear();
      t.oncomplete=()=>res(); t.onerror=()=>res(); }); }catch(e){}
    this.lsKeys().forEach(k=>{ try{ localStorage.removeItem(k); }catch(e){} });
  }
};
async function compress(file){
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; });
    const max=1100, sc=Math.min(1,max/Math.max(img.width,img.height));
    const c=document.createElement('canvas'); c.width=Math.round(img.width*sc); c.height=Math.round(img.height*sc);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',0.72);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------------- 计算题自动生成 ---------------- */
const GEN={
  decadd(kind){
    if(kind==='oral'){
      const A=R(11,89),B=R(11,89);
      if(Math.random()<.5) return {stem:`${NUM(A/10)} + ${NUM(B/10)} =`, ans:NUM((A+B)/10)};
      const x=Math.max(A,B),y=Math.min(A,B);
      return {stem:`${NUM(x/10)} − ${NUM(y/10)} =`, ans:NUM((x-y)/10)};
    }
    const A=R(101,989),B=R(101,989);
    if(Math.random()<.5) return {stem:`${NUM(A/100)} + ${NUM(B/100)} =`, ans:NUM((A+B)/100)};
    const x=Math.max(A,B),y=Math.min(A,B);
    return {stem:`${NUM(x/100)} − ${NUM(y/100)} =`, ans:NUM((x-y)/100)};
  },
  decmul(kind){
    if(kind==='oral'){
      if(Math.random()<.5){ const a=R(2,9),b=R(11,49); return {stem:`${a} × ${NUM(b/10)} =`, ans:NUM(a*b/10)}; }
      const a=R(11,99),k=pick([10,100,1000]); return {stem:`${NUM(a/10)} × ${k} =`, ans:NUM(a/10*k)};
    }
    const A=R(11,99),B=R(11,99);
    return {stem:`${NUM(A/10)} × ${NUM(B/10)} =`, ans:NUM(A*B/100)};
  },
  decdiv(kind){
    if(kind==='oral'){ const d=R(2,9),q=R(11,99); return {stem:`${NUM(q*d/10)} ÷ ${d} =`, ans:NUM(q/10)}; }
    const b=R(2,9),q=R(2,12),A=b*q;
    return {stem:`${NUM(A/10)} ÷ ${NUM(b/10)} =`, ans:String(q)};
  },
  decmix(kind){
    if(kind==='written'&&Math.random()<.5){
      const A=R(11,59),b=R(2,9),C=R(11,49);
      return {stem:`${NUM(A/10)} + ${b} × ${NUM(C/10)} =`, ans:NUM((A+b*C)/10)};
    }
    return pick([GEN.decadd,GEN.decmul,GEN.decdiv])(kind);
  },
  eq(kind){
    if(kind==='oral'){ const x=R(2,9),a=R(2,9),b=R(1,20); return {stem:`当 x = ${x} 时，${a}x + ${b} =`, ans:String(a*x+b)}; }
    if(Math.random()<.4){ const x=R(2,9),a=R(2,6),b=R(2,6); return {stem:`解方程 ${a}x + ${b}x = ${(a+b)*x}，x =`, ans:String(x)}; }
    const x=R(2,12),a=R(2,9),b=R(1,20);
    return {stem:`解方程 ${a}x + ${b} = ${a*x+b}，x =`, ans:String(x)};
  },
  numth(kind){
    const countDiv=n=>{let c=0;for(let i=1;i<=n;i++)if(n%i===0)c++;return c;};
    if(kind==='oral'){
      if(Math.random()<.5){ const a=R(4,60),b=R(4,60); return {stem:`${a} 和 ${b} 的最大公约数是`, ans:String(gcd(a,b))}; }
      const n=R(10,99); return {stem:`${n} 各位数字之和是`, ans:String(String(n).split('').reduce((s,c)=>s+Number(c),0))};
    }
    const a=R(4,60),b=R(4,60);
    if(Math.random()<.5) return {stem:`${a} 和 ${b} 的最小公倍数是`, ans:String(a*b/gcd(a,b))};
    const n=R(12,96); return {stem:`${n} 一共有几个因数？（填个数）`, ans:String(countDiv(n))};
  },
  fracbase(kind){
    if(kind==='oral'){
      const d=R(2,12),k=R(2,9),n=coprimeN(d);
      return {stem:`约分：${n*k}/${d*k} =（填最简分数，如 3/4）`, ans:F(n,d)};
    }
    const d1=R(2,9),d2=R(2,9),n1=coprimeN(d1),n2=coprimeN(d2),l=d1*d2/gcd(d1,d2);
    const a=n1*l/d1,b=n2*l/d2;
    return {stem:`比较大小：${n1}/${d1} ○ ${n2}/${d2}，○ 里填 > 或 < 或 =`, ans:a>b?'>':(a<b?'<':'=')};
  },
  fracadd(kind){
    const d1=R(2,9),d2=kind==='oral'?d1:R(2,9),n1=coprimeN(d1),n2=coprimeN(d2);
    const A=n1*d2,B=n2*d1,den=d1*d2;
    if(Math.random()<.5||A===B) return {stem:`${n1}/${d1} + ${n2}/${d2} =（填最简分数）`, ans:F(A+B,den)};
    const x=Math.max(A,B),y=Math.min(A,B);
    const big=x===A?`${n1}/${d1}`:`${n2}/${d2}`, small=x===A?`${n2}/${d2}`:`${n1}/${d1}`;
    return {stem:`${big} − ${small} =（填最简分数）`, ans:F(x-y,den)};
  },
  fracmul(kind){
    const d1=R(2,9),d2=R(2,9),n1=coprimeN(d1),n2=coprimeN(d2),k=R(2,9);
    const t=kind==='oral'?R(0,1):R(0,2);
    if(t===0) return {stem:`${n1}/${d1} × ${k} =（填最简分数）`, ans:F(n1*k,d1)};
    if(t===1) return {stem:`${n1}/${d1} × ${n2}/${d2} =（填最简分数）`, ans:F(n1*n2,d1*d2)};
    return {stem:`${n1}/${d1} ÷ ${n2}/${d2} =（填最简分数）`, ans:F(n1*d2,d1*n2)};
  },
  ratio(kind){
    if(kind==='oral'){ const k=R(2,9),a=R(1,9),b=R(1,9),g=gcd(a,b);
      return {stem:`化简比：${a*k} : ${b*k} =（写成 2:3 的形式）`, ans:`${a/g}:${b/g}`}; }
    const a=R(2,9),b=R(2,9),k=R(2,9);
    return {stem:`解比例：${a} : ${b} = x : ${b*k}，x =`, ans:String(a*k)};
  },
  percent(kind){
    if(kind==='oral'){ const p=pick([10,20,25,50,75]),n=pick([20,40,60,80,120]);
      return {stem:`${n} 的 ${p}% 是`, ans:NUM(n*p/100)}; }
    const price=pick([100,200,250,300,400]),off=pick([7,8,9]);
    return {stem:`原价 ${price} 元，打 ${off} 折后是（元）`, ans:NUM(price*off/10)};
  },
  junior(kind){
    if(kind==='oral'){
      if(Math.random()<.3){ const x=R(-15,15); return {stem:`|${x}| =`, ans:String(Math.abs(x))}; }
      const a=R(-12,12),b=R(-12,12);
      return {stem:`(${a}) + (${b}) =`, ans:String(a+b)};
    }
    const a=R(-9,9),b=R(2,9),c=R(-10,10);
    return {stem:`(${a}) × ${b} + (${c}) =`, ans:String(a*b+c)};
  },
  mixed(kind){
    const t=R(0,3);
    if(t===0){ const a=R(12,99),b=R(12,99); return {stem:`${a} + ${b} =`, ans:String(a+b)}; }
    if(t===1){ const a=R(12,99),b=R(2,9); return {stem:`${a} × ${b} =`, ans:String(a*b)}; }
    if(t===2) return GEN.decadd(kind);
    return GEN.fracadd(kind);
  },
  /* —— 以下为补齐小学五年级/六年级与初中所需的计算类型 —— */
  fracdiv(kind){            /* 分数除法：除以一个数=乘它的倒数 */
    const d1=R(2,9),d2=R(2,9),n1=coprimeN(d1),n2=coprimeN(d2);
    if(kind==='oral'){
      const t=R(0,2);
      if(t===0){ const k=R(2,9); return {stem:`${n1}/${d1} ÷ ${k} =（填最简分数）`, ans:F(n1,d1*k)}; }
      if(t===1){ const k=R(2,9); return {stem:`${k} ÷ ${n1}/${d1} =（填整数或最简分数）`, ans:F(k*d1,n1)}; }
      return {stem:`${n1}/${d1} ÷ ${n2}/${d2} =（填最简分数）`, ans:F(n1*d2,d1*n2)};
    }
    return {stem:`${n1}/${d1} ÷ ${n2}/${d2} =（填最简分数）`, ans:F(n1*d2,d1*n2)};
  },
  circle(kind){            /* 圆与扇形：周长/面积/扇形 */
    const r=R(2,15), pi=3.14;
    if(kind==='oral'){
      if(Math.random()<.5) return {stem:`一个圆半径为 ${r} cm，周长是（cm，π 取 3.14）`, ans:NUM(2*pi*r)};
      return {stem:`一个圆半径为 ${r} cm，面积是（cm²，π 取 3.14）`, ans:NUM(pi*r*r)};
    }
    if(Math.random()<.5){ const deg=R(2,6)*30; return {stem:`一个圆半径 ${r} cm，其中 ${deg}° 的扇形面积是（cm²，π 取 3.14）`, ans:NUM(pi*r*r*deg/360)}; }
    return {stem:`一个圆直径 ${2*r} cm，周长是（cm，π 取 3.14）`, ans:NUM(2*pi*r)};
  },
  cyl(kind){              /* 圆柱与圆锥：体积/侧面积/圆锥体积 */
    const r=R(2,10), h=R(2,15), pi=3.14, t=R(0,2);
    if(t===0) return {stem:`圆柱底面半径 ${r} cm、高 ${h} cm，体积是（cm³，π 取 3.14）`, ans:NUM(pi*r*r*h)};
    if(t===1) return {stem:`圆柱底面半径 ${r} cm、高 ${h} cm，侧面积是（cm²，π 取 3.14）`, ans:NUM(2*pi*r*h)};
    return {stem:`圆锥底面半径 ${r} cm、高 ${h} cm，体积是（cm³，π 取 3.14）`, ans:NUM(pi*r*r*h/3)};
  },
  trap(kind){             /* 梯形/平行四边形/三角形面积 */
    if(kind==='oral'){ const a=R(3,20),b=R(3,20),h=R(2,12); return {stem:`梯形上底 ${a} cm、下底 ${b} cm、高 ${h} cm，面积是（cm²）`, ans:String((a+b)*h/2)}; }
    if(Math.random()<.5){ const a=R(3,20),b=R(3,20); return {stem:`平行四边形底 ${a} cm、高 ${b} cm，面积是（cm²）`, ans:String(a*b)}; }
    const base=R(3,20),h=R(2,12); return {stem:`三角形底 ${base} cm、高 ${h} cm，面积是（cm²）`, ans:String(base*h/2)};
  },
  solid(kind){            /* 长方体/正方体：体积/表面积 */
    const a=R(2,12),b=R(2,12),c=R(2,12);
    if(kind==='oral') return {stem:`长方体长 ${a} cm、宽 ${b} cm、高 ${c} cm，体积是（cm³）`, ans:String(a*b*c)};
    if(Math.random()<.5) return {stem:`正方体棱长 ${a} cm，表面积是（cm²）`, ans:String(6*a*a)};
    return {stem:`长方体长 ${a} cm、宽 ${b} cm、高 ${c} cm，表面积是（cm²）`, ans:String(2*(a*b+b*c+a*c))};
  },
  real(kind){             /* 初中：实数与二次根式 */
    if(kind==='oral'){ const a=R(2,12); return {stem:`√${a*a} =`, ans:String(a)}; }
    const k=R(2,9),a=R(2,9),b=R(2,9); return {stem:`计算 ${a}√${k} + ${b}√${k}（精确到整数）`, ans:String(Math.round((a+b)*Math.sqrt(k)))};
  },
  func(kind){             /* 初中：一次函数 / 正比例函数 */
    if(kind==='oral'){ const k=R(2,6); return {stem:`正比例函数 y = ${k}x，当 x = 3 时 y =`, ans:String(3*k)}; }
    const k=R(2,5), b=R(1,8), x=R(2,9); return {stem:`一次函数 y = ${k}x + ${b}，当 x = ${x} 时 y =`, ans:String(k*x+b)};
  },
  tri(kind){              /* 初中：三角形 / 全等 / 勾股定理 */
    if(kind==='oral'){ const a=R(3,12),b=R(3,12); return {stem:`直角三角形两直角边 ${a} 和 ${b}，斜边平方是`, ans:String(a*a+b*b)}; }
    const a=R(3,12),b=R(3,12); return {stem:`直角三角形两直角边 ${a} 和 ${b}，斜边 ≈（保留整数）`, ans:String(Math.round(Math.sqrt(a*a+b*b)))};
  },
  quad(kind){             /* 初中：四边形角度性质 */
    if(kind==='oral'){ const a=R(20,80); return {stem:`平行四边形一个角是 ${a}°，相邻另一个角是（度）`, ans:String(180-a)}; }
    const a=R(30,80); return {stem:`等腰梯形一个底角是 ${a}°，另一个底角是（度）`, ans:String(a)};
  },
  eq2(kind){              /* 初中：二元一次方程组代入求值 */
    const x=R(1,6), y=R(1,6), a=R(1,4), b=R(1,4);
    if(kind==='oral') return {stem:`已知 x=${x}, y=${y}，则 ${a}x + ${b}y =`, ans:String(a*x+b*y)};
    const c=R(1,5); return {stem:`已知 x=${x}, y=${y}，则 ${a}x − ${c}y =`, ans:String(a*x-c*y)};
  },
  ineq(kind){             /* 初中：一元一次不等式 */
    if(kind==='oral'){ const x=R(1,10); return {stem:`不等式 2x > ${2*x-1}，x 可取的最小整数是`, ans:String(x)}; }
    const a=R(2,6), x=R(1,10), b=R(0,10), rhs=a*x+b; return {stem:`不等式 ${a}x + ${b} > ${rhs-1}（${a}>0），解集起点是 x >（填整数）`, ans:String(x-1)};
  }
};
/* 保温类任务（mixed / decmix）按阶段从已学知识点里随机抽，讲解页会把这个池子列出来 */
function poolForStage(s){
  if(s<=1) return ['decadd','decmul','decdiv'];
  if(s===2) return ['decadd','decmul','decdiv','eq'];
  if(s===3) return ['decadd','fracbase','fracadd','fracdiv','numth'];
  if(s===4) return ['fracadd','fracmul','decdiv','eq','circle'];
  if(s===5) return ['ratio','percent','fracmul','fracdiv','trap','solid'];
  if(s===6) return ['fracmul','ratio','percent','numth','circle','trap','solid','cyl'];
  if(s===7) return ['fracmul','ratio','percent','numth','circle','trap','solid','cyl','real'];
  if(s===8) return ['decadd','fracbase','fracadd','fracdiv','ratio','percent','circle','trap','solid','cyl']; /* 四年级暑假·小学总复习 */
  return ['junior','real','func','tri','quad','eq2','ineq','fracmul']; /* 初中 S9/S10 */
}
function effectiveTag(task){
  const tag=task.calcTag;
  if(tag!=='mixed'&&tag!=='decmix') return tag;
  const s=parseInt(task.stage.slice(1),10)||1;
  return pick(poolForStage(s));
}
function makePaper(task, oralN, writtenN, fixedTag){
  const tag=fixedTag||effectiveTag(task), fn=GEN[tag]||GEN.mixed, items=[];
  for(let i=0;i<oralN;i++)  items.push(Object.assign({kind:'口算',tag:tag,key:uid()},fn('oral')));
  for(let i=0;i<writtenN;i++)items.push(Object.assign({kind:'笔算',tag:tag,key:uid()},fn('written')));
  return {tag:tag,fixedTag:fixedTag||'',items:items,at:new Date().toISOString()};
}
function norm(a){
  let s=String(a==null?'':a).trim()
    .replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0))
    .replace(/[．｡]/g,'.').replace(/[，,\s]/g,'')
    .replace(/[−–—]/g,'-').replace(/：/g,':')
    .replace(/[＞]/g,'>').replace(/[＜]/g,'<').replace(/[＝]/g,'=')
    .replace(/。$/,'');
  if(/^-?\d+(\.\d+)?$/.test(s)) return 'N:'+String(Number(s));
  if(/^-?\d+\/\d+$/.test(s)){ const p=s.split('/').map(Number), f=F(p[0],p[1]);
    return /^-?\d+$/.test(f)?'N:'+String(Number(f)):'F:'+f; }
  if(/^-?\d+:-?\d+$/.test(s)){ const p=s.split(':').map(Number),g=gcd(p[0],p[1]); return 'R:'+(p[0]/g)+':'+(p[1]/g); }
  return 'S:'+s;
}
const isRight=(given,ans)=>norm(given)===norm(ans);

/* ---------------- 错题与复习节奏 ----------------
   v30：家长周末统一录上周错题，复习改成按周——第 1 / 2 / 4 周的周末重做一次，连对 2 次毕业。
   老数据（day=1/3/7 天）原样保留，只给新错题用新的按周节奏。 */
const RV_INTERVALS=[1,2,4];   /* 单位：周 */
function reviewWeekLabel(r){ return r&&r.unit==='week'?`第 ${r.week} 周`:`第 ${r.day} 天`; }
/* 复习日统一对齐到周末（周日）：录入当天若是周日就当天起算，否则顺延到本周日；再按 1/2/4 周排。这样所有重做都落在周末。 */
function reviewAnchor(d){
  const day=new Date(d+'T00:00:00').getDay();   /* 0=周日 */
  return addDays(d,(7-day)%7);
}
function mkReviews(d){
  const base=reviewAnchor(d||TODAY());
  return RV_INTERVALS.map(w=>({unit:'week',week:w,day:w*7,due:addDays(base,w*7),done:null,ok:null}));
}
/* 计算题的 tag 是「小数加减」这类知识点名，筛「所属专题」时要归回对应专题 */
const CALC2TOPIC = { '小数加减':'小数计算','小数乘法':'小数计算','小数除法与四则':'小数计算','小数综合':'小数计算',
  '式与方程':'方程','数论基础':'数论','分数意义与约分通分':'分数计算','分数加减':'分数计算','分数乘除与混合':'分数计算',
  '比与比例':'比与比例','百分数':'百分数与浓度','有理数与初中计算':'有理数','综合保温':'综合' };
function topicTagOf(m){
  if(!m) return '综合';
  if(m.topicTag && D.keyPoints[m.topicTag]) return m.topicTag;
  const t=m.tag||'';
  if(D.keyPoints[t]) return t;
  if(CALC2TOPIC[t]) return CALC2TOPIC[t];
  return '综合';
}
function addMistake(o){
  const d=o.date||TODAY();   /* 补录：按家长选的那天记错题；周末录入上周的题时，这里填实际做题日，复习从那天顺延 1/2/4 周 */
  const m={ id:uid(), date:d, taskId:o.taskId||'', stage:o.stage||'', tag:o.tag||'综合',
    topicTag:topicTagOf({tag:o.tag,topicTag:o.topicTag}), source:o.source||'', type:o.type||'calc',
    question:o.question||'', imageKey:o.imageKey||'', fileKey:o.fileKey||'', fileName:o.fileName||'', fileType:o.fileType||'',
    /* v22：整份文件合集 —— 一条记录代表某个专题的一整份文件，fileSeq 是该专题下按上传顺序的编号 */
    fileBatch:!!o.fileBatch, fileSeq:o.fileSeq||0,
    childAnswer:o.childAnswer||'', correctAnswer:o.correctAnswer||'',
    reason:o.reason||'思路错误', note:o.note||'', cycleStart:d, reviews:mkReviews(activeDate()), streak:0, status:'active', history:[] };
  S.mistakes.unshift(m); save(); return m;
}
/* 当场选错因：判分 / 判错的那一刻就把下拉摆出来，选完即时写回错题本，
   不用事后再去错题本里逐条「编辑错因」。 */
function reasonBarHTML(m){
  if(!m) return '';
  const cur=D.reasons.indexOf(m.reason)>=0?m.reason:D.reasons[0];
  return `<div class="reason-bar">
    <span class="rb-label">错因</span>
    <select class="paper-reason" data-id="${esc(m.id)}" aria-label="选择错因">
      ${D.reasons.map(r=>`<option value="${esc(r)}" ${cur===r?'selected':''}>${esc(r)}</option>`).join('')}
    </select>
    <input class="paper-note" data-id="${esc(m.id)}" type="text" value="${esc(m.note||'')}" placeholder="补一句具体原因（可不填）" aria-label="补充错因">
  </div>`;
}
function setMistakeField(id,field,value){
  const m=S.mistakes.find(x=>x.id===id); if(!m) return;
  m[field]=value; save(); renderAll();
  toast(field==='reason'?'✓ 已记下错因：'+value:'✓ 已记下备注');
}
function dueOf(m){ const r=(m.reviews||[]).find(x=>!x.done); return r?r.due:null; }
function isDue(m){ const d=dueOf(m); return m.status==='active' && !!d && d<=TODAY(); }
function reviewMistake(id,ok){
  const m=S.mistakes.find(x=>x.id===id); if(!m||m.status!=='active') return;
  const r=(m.reviews||[]).find(x=>!x.done); if(!r) return;
  r.done=TODAY(); r.ok=!!ok;
  if(ok){
    m.streak=(m.streak||0)+1;
    if(m.streak>=2){ m.status='graduated'; m.graduatedAt=TODAY(); }
  }else{
    m.streak=0; m.cycleStart=TODAY();
    m.history=(m.history||[]).concat([{at:TODAY(),reviews:m.reviews}]);
    m.reviews=mkReviews(TODAY());
  }
  save();
}
const activeMistakes = () => S.mistakes.filter(m=>m.status==='active');
const dueMistakes    = () => S.mistakes.filter(isDue);

/* ---------------- 任务与达标 ---------------- */
function currentTask(){
  if(S.currentId){ const t=TASKMAP[S.currentId]; if(t&&!S.completed[t.id]) return t; }
  const t=TASKS.find(x=>!S.completed[x.id]); S.currentId=t?t.id:null; save(); return t||null;
}
function canComplete(id){
  const s=S.settings;
  const sess=S.calcSessions.filter(x=>x.taskId===id);
  const last=sess[sess.length-1];
  const calcRate=last?last.rate:null;
  const calcOK=calcRate!==null && calcRate>=s.calcThreshold;
  const ws=S.wordItems.filter(x=>x.taskId===id&&x.verdict);
  const wordRate=ws.length?Math.round(ws.filter(w=>w.verdict==='correct').length/ws.length*100):null;
  const wordOK=!s.requireWord?true:(wordRate!==null&&wordRate>=s.wordThreshold);
  const passed=!!(S.progress[id]&&S.progress[id].passed);
  return {ok:passed||(calcOK&&wordOK),passed:passed,calcOK:calcOK,wordOK:wordOK,calcRate:calcRate,wordRate:wordRate,wordCount:ws.length};
}
function completeTask(id){
  const c=canComplete(id);
  if(!c.ok){ toast('还没达标，先完成练习'); return; }
  S.completed[id]={at:TODAY(),calcRate:c.calcRate,wordRate:c.wordRate};
  const next=TASKS.find(t=>!S.completed[t.id]);
  S.currentId=next?next.id:null; save(); renderAll();
  toast(next?`✓ ${id} 完成，已进入 ${next.id}`:'✓ 全部任务完成，太棒了！');
}
function typePill(t){
  const cls=t.type==='复盘节点'?'rev':(t.type==='阶段测试'||t.type==='套卷')?'test':'';
  return `<span class="pill ${cls}">${esc(t.type)}</span>`;
}
/* ---------------- 计算知识点讲解：和专题讲解并列，先学再练 ----------------
   计算类知识点也是「新学」内容，所以任务预览里必须能直接看到怎么算、例题、易错点，
   而不只是「生成题目」让孩子直接做。 */
function calcName(tag){ return (D.calcTagNames&&D.calcTagNames[tag])||tag||'计算'; }
function calcIsNew(t){
  if(t.calcTag==='mixed'||t.calcTag==='decmix') return false;  /* 保温节不标新学 */
  const first=TASKS.find(x=>x.calcTag===t.calcTag);
  return !!first&&first.id===t.id;
}
function calcStatus(t){
  return calcIsNew(t)?'<i class="calc-badge new">新学</i>':'<i class="calc-badge review">保温</i>';
}
function calcGuideHTML(tag,task){
  const g=CALC[tag]||{}, exs=g.examples||[];
  let related='';
  if((tag==='mixed'||tag==='decmix')&&task){
    const pool=poolForStage(parseInt(task.stage.slice(1),10)||1);
    related=`<div class="calc-related"><b>这套保温题会从下面这些已学知识点里随机抽，忘了哪个就点哪个回看：</b>
      <div class="chip-row">${pool.map(x=>`<button class="chip" data-action="calc-guide" data-id="${esc(x)}">${esc(calcName(x))} ›</button>`).join('')}</div></div>`;
  }
  return `<div class="guide calc-guide">
    ${g.intro?`<div class="guide-what"><b>计算 · ${esc(calcName(tag))}｜这次学什么</b><p>${esc(g.intro)}</p>${g.signal?`<p class="signal">什么时候用：${esc(g.signal)}</p>`:''}</div>`:''}
    ${(g.steps||[]).length?`<div class="keybox"><b>怎么算 · 分 ${g.steps.length} 步</b><ol class="calc-steps">${g.steps.map(x=>`<li>${esc(x)}</li>`).join('')}</ol></div>`:''}
    ${(g.traps||[]).length?`<div class="trapbox"><b>⚠ 最容易错</b><ul>${g.traps.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}
    ${exs.length?`<div class="guide-ex"><b>典型例题（先自己算，再点开对思路和答案）</b>`+
      exs.map((e,i)=>`<div class="ex-card"><div class="ex-q">例 ${i+1}：${esc(e.q)}</div>
        <details><summary>查看思路与答案</summary>
          <ol>${e.sol.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>
          <div class="ex-ans">答案：${esc(e.ans)}</div>
        </details></div>`).join('')+`</div>`:''}
    ${related}
  </div>`;
}
function calcLearnStrip(t){
  const g=CALC[t.calcTag]||{}, gt=GUIDE[t.topicTag]||{};
  return `<div class="learn-strip">
    <div class="learn-line"><span class="ln calc">① 计算</span><div class="lt"><b>${esc(calcName(t.calcTag))}</b>${calcStatus(t)}<small>${esc(g.intro||t.calcText)}</small></div></div>
    <div class="learn-line"><span class="ln topic">② 专题</span><div class="lt"><b>${esc(t.topicTag)}</b><small>${esc(gt.intro||t.topic)}</small></div></div>
  </div>`;
}
/* v17：怎么学提示条（看视频 / 家长教 / 直接练 + 看哪一节 + 培优对应 + 先测后跳） */
function learnModeStrip(t){
  if(!t || !t.mode) return '';
  const NAME={video:'看视频',teach:'家长教',drill:'直接练'};
  const label=NAME[t.mode]||'直接练';
  const preTag = t.pre===2 ? '<span class="lm-pre done">培优已学 · 先测后跳</span>'
               : t.pre===1 ? '<span class="lm-pre maybe">培优有对应讲 · 先测再定</span>' : '';
  const drillNote = t.mode==='drill' ? '<small>（保温 / 熟练度，不新增视频）</small>' : '';
  return `<div class="lm-strip lm-${t.mode}">
    <div class="lm-head"><span class="lm-badge">${label}</span><b>怎么学</b>${drillNote}${preTag}</div>
    <div class="lm-how">${esc(t.how||'')}</div>
    <details class="lm-more" ${t.mode==='video'?'open':''}><summary>看哪一节视频 / 培优对应讲 / 放行标准</summary>
      <div class="lm-row"><span>校内同步</span><div>${esc(t.videoRef||'—')}</div></div>
      <div class="lm-row"><span>培优 A</span><div>${esc(t.pyRef||'—')}</div></div>
      <div class="lm-row"><span>放行</span><div>${esc(t.gate||'达标测试 ≥80%')}</div></div>
    </details>
  </div>`;
}
/* v17：任务列表里的小徽章，一眼看出哪些是概念日 / 可先测后跳 */
function modeMini(t){
  if(!t || !t.mode) return '';
  const N={video:'看视频',teach:'家长教',drill:'直接练'};
  const cls={video:'v',teach:'t',drill:'d'}[t.mode]||'d';
  const pre=t.pre===2?'<span class="lm-mini-pre">先测后跳</span>':'';
  return `<span class="lm-mini lm-mini-${cls}">${N[t.mode]||'直接练'}</span>${pre}`;
}
function openCalcGuide(tag){
  if(!CALC[tag]){ toast('这个知识点还没有讲解'); return; }
  const canPractice=!!calcTagKey(tag);
  openSheet('计算讲解 · '+calcName(tag), `<div class="card"><h3>${esc(calcName(tag))}</h3>
    <p class="hint">知识点讲解，不影响任务进度；看完点左上「‹」返回。</p>
    ${canPractice?`<div class="btn-row"><button class="btn small" data-action="calc-practice" data-id="${esc(tag)}">✏️ 练一套这个知识点</button></div>`:''}</div>
    <div class="card">${calcGuideHTML(tag,null)}</div>`);
}
/* 家长想给某个旧知识点加练：单独出一套该知识点的题，仍记到当前选中日期 */
function practiceCalcTag(tag){
  const k=calcTagKey(tag), t=currentTask()||TASKS[0];
  if(!k||!GEN[k]||!t){ toast('这个知识点暂时不能单独出题'); return; }
  const o=Math.max(2,Math.round(clamp(S.settings.oralCount,0,60)*0.6));
  const w=Math.max(1,Math.round(clamp(S.settings.writtenCount,0,60)*0.6));
  const paper=makePaper(t,o,w,k); paper.isDaily=false;
  openCalc(t.id,paper);
  const box=$('#paperBox'); if(box&&box.scrollIntoView) box.scrollIntoView({behavior:'smooth',block:'start'});
}

/* 专题讲解：是什么 + 底层逻辑 + 解题要点 + 易错点 + 典型例题（答案默认折叠） */
function guideHTML(tag){
  const g=GUIDE[tag]||{}, kp=D.keyPoints[tag]||D.keyPoints['综合']||[], exs=g.examples||[];
  return `<div class="guide">
    ${g.intro?`<div class="guide-what"><b>这是什么题</b><p>${esc(g.intro)}</p>${g.signal?`<p class="signal">怎么认出它：${esc(g.signal)}</p>`:''}</div>`:''}
    ${g.logic?`<div class="guide-logic"><b>🧩 底层逻辑 · 这个专题在考什么</b><p>${esc(g.logic)}</p></div>`:''}
    <div class="keybox"><b>${esc(tag)} · 解题要点</b><ul>${kp.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>
    ${(g.traps||[]).length?`<div class="trapbox"><b>⚠ 最容易错（考前再看一遍）</b><ul>${g.traps.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}
    ${exs.length?`<div class="guide-ex"><b>典型例题（先自己想，再点开看解析）</b>`+
      exs.map((e,i)=>`<div class="ex-card"><div class="ex-q">例 ${i+1}：${esc(e.q)}</div>
        <details><summary>查看思路与答案</summary>
          <ol>${e.sol.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>
          <div class="ex-ans">答案：${esc(e.ans)}</div>
        </details></div>`).join('')+`</div>`:''}
    ${libraryHTML(tag)}
  </div>`;
}
/* 家长随手录入、判到本专题的应用题：和内置例题并列，答案默认藏起来 */
function libraryHTML(tag){
  const list=(S.library||[]).filter(x=>x.tag===tag);
  if(!list.length) return '';
  return `<div class="guide-lib"><b>家长随手录入的应用题（${list.length} 题）</b>`+
    list.slice().reverse().map(x=>`<div class="ex-card">
      <div class="ex-q">${esc(x.text||'（题目见图片）')}</div>
      ${x.imageKey?`<div data-img-key="${esc(x.imageKey)}"></div>`:''}
      <div class="guide-brief">${esc(x.at)} · ${esc(x.source||'随手录入')} · ${x.auto?'系统判别':'家长指定专题'}</div>
      <div class="btn-row">
        <button class="btn small ghost" data-action="lib-answer" data-id="${esc(x.id)}">👁 答案</button>
        <button class="btn small ghost" data-action="go-library">去专题题库</button>
      </div>
      <div class="lib-ans hidden"><b>答案：${esc(x.correctAnswer||'（未录入）')}</b>
        ${x.childAnswer?`<div>孩子答案：${esc(x.childAnswer)}</div>`:''}
        ${x.note?`<div>备注：${esc(x.note)}</div>`:''}</div>
    </div>`).join('')+`</div>`;
}
function guideBrief(tag){ const g=GUIDE[tag]; return g&&g.intro?`<small class="guide-brief">${esc(g.intro)}</small>`:''; }

function taskCardHTML(t,isCurrent){
  const c=canComplete(t.id), done=!!S.completed[t.id];
  const w=taskWeek(t.id), p=S.progress[t.id]||{};
  let gate='';
  if(done){ gate=`<div class="gate-msg ok">✓ 已于 ${esc(S.completed[t.id].at)} 达标完成</div>`; }
  else if(c.passed){ gate='<div class="gate-msg ok">✓ 已通过达标测试，可以标记完成了</div>'; }
  else if(c.ok){ gate='<div class="gate-msg ok">✓ 已达标，可以标记完成了</div>'; }
  else{
    const miss=[];
    if(!c.calcOK) miss.push(c.calcRate===null?'还没做计算练习':`计算正确率 ${c.calcRate}% ＜ ${S.settings.calcThreshold}%`);
    if(!c.wordOK) miss.push(c.wordCount===0?'还没做应用题练习':`应用题正确率 ${c.wordRate}% ＜ ${S.settings.wordThreshold}%`);
    gate=`<div class="gate-msg">还差：${esc(miss.join('；'))}。可反复练习，达标后自动放行。<br>或做「达标测试」≥80% 直接过关。</div>`;
  }
  return `<div class="task-card">
    <div class="tid"><b>${esc(t.id)}</b>${typePill(t)}<span class="pill ${done?'done':''}">${esc(t.stage)} · ${esc(t.stageName)}</span>${isCurrent?'<span class="pill">进行中</span>':''}</div>
    ${calcLearnStrip(t)}
    ${learnModeStrip(t)}
    <div class="info-row"><div class="k">计算练习</div><div class="v">${esc(t.calcText)}<small>知识点：${esc(calcName(t.calcTag))} · ${calcIsNew(t)?'新学':'保温'} ｜ 建议题量：${esc(t.calcCount)}</small></div></div>
    <div class="info-row"><div class="k">专题学习</div><div class="v">${esc(t.topic)}${guideBrief(t.topicTag)}</div></div>
    <div class="info-row"><div class="k">过关标准</div><div class="v">${esc(t.pass)}</div></div>
    ${t.reinforce&&t.reinforce!=='无（开篇任务）'?`<div class="info-row"><div class="k">配套巩固</div><div class="v">${esc(t.reinforce)}</div></div>`:''}
    ${t.note?`<div class="info-row"><div class="k">备注</div><div class="v"><small>${esc(t.note)}</small></div></div>`:''}
    ${w?`<div class="info-row"><div class="k">📅 建议周</div><div class="v">第 ${w.week} 周${w.hard?' · 难项(2周)':(w.light?' · 复盘周':(w.dense?' · 假期密集周':''))} ｜ ${w.start?cnDate(w.start)+'–'+cnDate(w.end):'复盘/总测'}${p.start?' ｜ 实际 '+cnDate(p.start)+(p.end?'~'+cnDate(p.end):'~进行中'):''}${p.passed?' ｜ ✅已通过达标测试':''}</div></div>`:''}
    <details class="learn-details" ${isCurrent?'open':''}><summary>📐 计算怎么学：${esc(calcName(t.calcTag))} · 步骤 / 例题 / 易错点</summary>${calcGuideHTML(t.calcTag,t)}</details>
    <details class="learn-details"><summary>📖 专题讲解：${esc(t.topicTag)} · 是什么 / 底层逻辑 / 要点 / 易错点 / 例题</summary>${guideHTML(t.topicTag)}</details>
    ${gate}
    ${!done?`<div class="btn-row">
      <button class="btn" data-action="open-calc" data-id="${t.id}">做计算练习</button>
      <button class="btn amber" data-action="open-word" data-id="${t.id}">做应用题</button>
    </div>
    <div class="btn-row"><button class="btn" data-action="open-mastery" data-id="${t.id}">📝 达标测试（≥80% 过关）</button></div>
    <div class="btn-row"><button class="btn ghost" data-action="complete-task" data-id="${t.id}" ${c.ok?'':'disabled'}>✓ 标记完成，进入下一任务</button></div>`:''}
  </div>`;
}

/* ---------------- 渲染：首页 ---------------- */
/* ============ 学习路径（v18 默认页）：规划展示 + 打钩 + 达标门 ============
   学习主阵地在学习机（看视频 / 做题），这里只负责：排顺序、标学法、记录达标、锁住下一块。 */
const LP = window.LEARN_PATH || {ver:'',stages:[]};
const PATH_BLOCKS = [];
LP.stages.forEach(s=>s.blocks.forEach(b=>PATH_BLOCKS.push(Object.assign({},b,{
  _stage:s.id,_stageName:s.name,_stageSpan:s.span,_stageGoal:s.goal,_stageGate:s.gate
}))));
const PATH_MODE={video:'看视频',teach:'家长讲',drill:'直接练',test:'达标测试'};
let PATH_OPEN=null;

/* v19：周末拔高映射（补拍培优A 六上/六下后排定），只作展示、不占主线打钩 */
const PATH_CATALOG = LP.catalog||[];
const PATH_BOOST = LP.boost||[];
const PATH_BOOST_RULE = LP.boostRule||'';
function pathBoostFor(id){
  const out=[];
  PATH_BOOST.forEach(g=>(g.items||[]).forEach(it=>{
    if((it.blocks||[]).indexOf(id)>=0) out.push(Object.assign({},it,{when:g.when}));
  }));
  return out;
}

function pathCurrentIndex(){
  const i=PATH_BLOCKS.findIndex(b=>!S.pathDone[b.id]);
  return i<0?PATH_BLOCKS.length:i;
}
function pathToggle(id){
  if(!PATH_OPEN) PATH_OPEN=new Set();
  if(PATH_OPEN.has(id)) PATH_OPEN.delete(id); else PATH_OPEN.add(id);
  renderPath();
}
function openPathGate(id){
  const b=PATH_BLOCKS.find(x=>x.id===id); if(!b) return;
  const idx=PATH_BLOCKS.findIndex(x=>x.id===id), cur=pathCurrentIndex();
  if(!S.settings.allowSkip && idx>cur){ toast('请先完成 '+PATH_BLOCKS[cur].id+' 并通过达标测试'); return; }
  const isDone=!!S.pathDone[id];
  const boosts=pathBoostFor(id);
  const rows=[
    ['学什么',b.know],['怎么学',PATH_MODE[b.mode]+' ｜ '+b.ref],
    b.teach?['家长讲',b.teach]:null,['练什么',b.practice],
    ['明确不做',b.drop],['达标标准',b.gate],
    boosts.length?['周末拔高（达标后·选做）',boosts.map(x=>x.ref).join(' ｜ ')+' ｜ 时机：'+boosts[0].when]:null
  ].filter(Boolean);
  openSheet(`${b.id} · ${isDone?'达标记录':'达标确认'}`,`
    <div class="card"><h3>${esc(b.title)}</h3>
      <p class="hint">${esc(b.from)} ｜ 建议 ${b.sessions} 次自学 ｜ ${esc(b._stageName)}</p></div>
    <div class="card"><h3>达标闸门</h3><p><b>${esc(b.gate)}</b></p>
      <p class="hint" style="margin-top:8px">按你家现有节奏确认三件事：① 当天练习完成 ② 晚上错题已讲解并订正 ③ 周末二刷全对，或达标测试 ≥80%。<br>题目来自学习机 / 纸笔，工作台只记录结果、不重复出题。</p></div>
    <div class="card"><h3>这一块怎么学</h3>
      ${rows.map(r=>`<div class="info-row"><div class="k">${esc(r[0])}</div><div class="v">${esc(r[1])}</div></div>`).join('')}
    </div>
    <div class="btn-row">
      ${isDone?`<button class="btn ghost" data-action="path-unpass" data-id="${esc(id)}">↩ 取消打钩</button>`
              :`<button class="btn" data-action="path-pass" data-id="${esc(id)}">✓ 已通过达标，打钩并开启下一块</button>`}
      <a class="btn ghost as-link" href="study-plan.html" target="_blank" rel="noopener">打开完整执行表</a>
    </div>`);
}
function renderPath(){
  const root=$('#pathRoot'); if(!root) return;
  if(!S.pathDone) S.pathDone={};
  const cur=pathCurrentIndex();
  if(!PATH_OPEN){ PATH_OPEN=new Set(); if(cur<PATH_BLOCKS.length) PATH_OPEN.add(PATH_BLOCKS[cur].id); }
  const doneN=PATH_BLOCKS.filter(b=>S.pathDone[b.id]).length;
  const pct=PATH_BLOCKS.length?Math.round(doneN/PATH_BLOCKS.length*100):0;
  const curB=PATH_BLOCKS[cur];
  let html=`<div class="page-head"><h2>学习路径 · 五年级开学前学完小学</h2>
    <p>按课标主线重排，不按年级册次。周一/三/五照当前块自学 → 晚上订正错题 → 周末二刷 + 达标测试 → 通过才打钩、才开下一块。</p></div>
    <div class="path-summary">
      <div class="ps-line"><b>${doneN} / ${PATH_BLOCKS.length} 块已达标</b><span>${pct}%</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <p class="ps-cur">当前块：<b>${curB?esc(curB.id)+' · '+esc(curB.title):'全部完成 ✓'}</b>${curB?`<span class="pill">${PATH_MODE[curB.mode]}</span>`:''}</p>
      <div class="btn-row">
        <a class="btn small as-link" href="study-plan.html" target="_blank" rel="noopener">📋 完整执行表</a>
        <button class="btn small ghost" data-action="go-overview">阶段总览</button>
        <button class="btn small ghost" data-action="open-inbox">随手录题</button>
      </div>
    </div>`;
  let lastStage='';
  PATH_BLOCKS.forEach((b,i)=>{
    if(b._stage!==lastStage){
      lastStage=b._stage;
      const st=LP.stages.find(s=>s.id===b._stage);
      html+=`<div class="path-stage"><h3>${esc(st.name)} <span>${esc(st.span)}</span></h3>
        <p>${esc(st.goal)}</p><div class="ps-gate">段末闸门：${esc(st.gate)}</div></div>`;
    }
    const isDone=!!S.pathDone[b.id], locked=!S.settings.allowSkip&&i>cur, isCur=i===cur, open=PATH_OPEN.has(b.id);
    const boosts=pathBoostFor(b.id);
    html+=`<div class="path-block ${isDone?'is-done':''} ${locked?'is-locked':''} ${isCur?'is-current':''}">
      <div class="pb-head">
        <button class="pb-check ${isDone?'on':''}" data-action="path-check" data-id="${esc(b.id)}" aria-label="达标确认">${isDone?'✓':(locked?'·':'○')}</button>
        <div class="pb-main" data-action="path-toggle" data-id="${esc(b.id)}">
          <div class="pb-title"><span class="pb-no">${esc(b.id)}</span><b>${esc(b.title)}</b>
            <span class="pb-mode pm-${b.mode}">${PATH_MODE[b.mode]}</span><span class="pb-src">${esc(b.src)} · ${b.sessions}次</span></div>
          <div class="pb-from">${esc(b.from)}</div>
          <div class="pb-gate">达标：${esc(b.gate)}</div>
        </div>
      </div>
      ${open?`<div class="pb-detail">
        <div class="info-row"><div class="k">学什么</div><div class="v">${esc(b.know)}</div></div>
        <div class="info-row"><div class="k">${b.mode==='teach'?'家长讲':'看什么'}</div><div class="v">${esc(b.ref)}${b.teach?'<br><b>'+esc(b.teach)+'</b>':''}</div></div>
        <div class="info-row"><div class="k">练什么</div><div class="v">${esc(b.practice)}</div></div>
        <div class="info-row"><div class="k">明确不做</div><div class="v">${esc(b.drop)}</div></div>
        ${boosts.length?`<div class="info-row"><div class="k">周末拔高<br><span class="pb-when">选做</span></div><div class="v">${boosts.map(x=>`<div class="pb-boost"><b>${esc(x.ref)}</b><span>${esc(x.note)}</span><i>时机：${esc(x.when)}（达标后）</i></div>`).join('')}</div></div>`:''}
        <div class="btn-row"><button class="btn small" data-action="path-check" data-id="${esc(b.id)}">${isDone?'查看达标记录':'✓ 达标确认 / 打钩'}</button></div>
      </div>`:''}
    </div>`;
  });
  html+=`<div class="card" style="margin-top:16px"><h3>每周节奏（沿用你家现在的安排）</h3>
    <p class="hint">周一 / 三 / 五：孩子按当前块自学 30–40 分钟（概念日看视频 ≤15 分钟，其余家长讲 2–3 分钟 + 动笔）。<br>
    每天晚上：看错题 → 讲解 → 订正。<br>
    周末：本周错题二刷 → 全对后做达标测试 → 通过打钩 → 开启下一块。<br>
    拔高（可选）：某块达标后，培优 A 有对应讲的，周末挑 1 讲做思维加餐，先准后巧、不追进度。</p></div>
    <div class="card"><p class="hint">顺序和学法的完整依据、被省略的拔高清单、家长讲解话术，都在<a href="study-plan.html" target="_blank" rel="noopener">完整执行表</a>里。设置里的「允许跳号」开启后，可不按顺序打钩。</p></div>`;
  html+=`<details class="cat-fold"><summary>📚 培优 A 已确认目录 · v19 补拍六上 / 六下（${(LP.confirmed||[]).length} 册）</summary>
    <div class="cat-body">
      <p class="hint">${esc(PATH_BOOST_RULE)}</p>
      ${(LP.confirmed||[]).map(x=>`<div class="cat-line">✓ ${esc(x)}</div>`).join('')}
      ${PATH_CATALOG.map(c=>`<div class="cat-book"><b>${esc(c.book)}</b><span>${esc(c.meta)}</span>
        <div class="cat-units">${(c.units||[]).map(u=>`<span>${esc(u)}</span>`).join('')}</div>
        <p class="hint">学与练：${esc(c.lessons)}</p>
        <p class="hint">${esc(c.note)}</p></div>`).join('')}
      <p class="hint" style="margin-top:10px">六上第 1–15 讲、培优 A 四下 / 五上 / 五下、校内同步五上 / 五下尚未拍到；按本方案整体后置，不影响主线。完整讲次与拔高映射见<a href="study-plan.html" target="_blank" rel="noopener">完整执行表</a>。</p>
    </div></details>`;
  root.innerHTML=html;
}

function renderHome(){
  const ws=weekState(), total=WPTASKS.length, done=WPTASKS.filter(t=>wpTaskDone(t,ws)).length;
  const rate=total?Math.round(done/total*100):0;
  const cur=currentTask(), ct=wpCurTask();
  $('#stCurrent').textContent=ct?wpSeq(ct.origNo||ct.no):'全部完成';
  $('#stDone').textContent=`${done} / ${total}`;
  $('#stRate').textContent=rate+'%';
  $('#stWrong').textContent=activeMistakes().length;
  $('#progressBar').style.width=rate+'%';
  if(!$('#page-week')||!$('#page-week').classList.contains('active'))
    $('#topStage').textContent=ct?`第 ${ct.w}/94 周 · 当前第 ${wpSeq(ct.origNo||ct.no)} 项`:'全部任务已完成';
  const due=dueMistakes().length;
  $('#reviewBanner').classList.toggle('hidden',due===0);
  $('#reviewCount').textContent=due+' 题';
  $('#wrongBadge').classList.toggle('hidden',due===0);
  $('#wrongBadge').textContent=due;
  $('#quickOverview').textContent=`${WPSTAGES.length} 个阶段 · ${WPW.length} 周 · ${total} 项主任务`;
  $('#quickWrong').textContent=`${activeMistakes().length} 题 · 可浏览 / 重做`;
  /* 统计栏始终显示「当前任务」；下面这张卡按家长选中的日期显示那天安排的任务 */
  const view=taskForDate(activeDate())||cur;
  $('#currentTask').innerHTML=view ? dailyPanelHTML(view) : `<div class="card"><h3>🎉 ${total} 项主任务全部完成</h3><p class="hint">可到「任务」页回看，或在「设置」里导出备份。</p></div>`;
}
/* ---------------- 今日学习面板（首页核心） ---------------- */
function prog(id){ if(!S.progress) S.progress={}; return S.progress[id]||(S.progress[id]={start:null,end:null,daily:[],passed:false}); }
function dayDiff(a,b){ return Math.round((new Date(b+'T00:00:00')-new Date(a+'T00:00:00'))/86400000); }
function logToday(id,patch,date){
  const p=prog(id), d=date||TODAY();
  let rec=p.daily.find(x=>x.date===d);
  if(!rec){ rec={date:d,calc:false,calcN:0,topicFocus:'',word:false,note:''}; p.daily.push(rec); }
  Object.assign(rec,patch);
  if(!p.start||d<p.start) p.start=d;
  save(); renderAll();
}
function dayRec(id,d){ const p=prog(id); return (p.daily||[]).find(x=>x.date===d)||null; }
function todayRec(id){ return dayRec(id,TODAY()); }

/* ---------------- 按日期回看 / 补录 ----------------
   家长可以点周节奏条上的任意一天、翻上一周下一周、或直接选日期：
   面板显示那天的任务与完成情况；当天做的计算 / 应用题 / 随手录题都记到那一天。
   ACTIVE_DATE 只是界面状态，不写进存储，也不参与跨设备同步。 */
let ACTIVE_DATE=TODAY();
function activeDate(){ return ACTIVE_DATE||TODAY(); }
function isActiveToday(){ return activeDate()===TODAY(); }
function setActiveDate(d){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d||'')) return;
  ACTIVE_DATE=d; renderHome();
}
function dowOf(d){ return new Date(d+'T00:00:00').getDay(); }
function dateLabel(d){ return `${cnDate(d)} · 周${['日','一','二','三','四','五','六'][dowOf(d)]}`; }
/* 周日为一周的第一天，和节奏条顺序一致 */
function weekDaysOf(d){ const sun=addDays(d,-dowOf(d)); return Array.from({length:7},(_,i)=>addDays(sun,i)); }
/* 这一天按周计划排了哪些任务（轻量/复盘任务没有具体周，自动跟随相邻周） */
function tasksForDate(d){
  const out=[];
  STAGES.forEach(st=>{
    const wp=weekPlan(st);
    TASKS.filter(t=>t.stage===st).forEach(t=>{
      const w=wp[t.id];
      if(w&&w.start&&w.end&&d>=w.start&&d<=w.end) out.push(t);
    });
  });
  return out;
}
function taskForDate(d){
  const cur=currentTask(), list=tasksForDate(d);
  if(!list.length) return cur;                       /* 开学前 / 假期空档：跟着当前任务补录 */
  if(cur&&list.some(t=>t.id===cur.id)) return cur;
  return list.find(t=>!S.completed[t.id])||list[0]||cur;
}
/* 这一天有没有留下过记录：节奏条上打一个小圆点 */
function dayHasLog(d){
  if((S.calcSessions||[]).some(x=>x.at===d)||(S.wordItems||[]).some(x=>x.at===d)||
     (S.mistakes||[]).some(x=>x.date===d)||(S.library||[]).some(x=>x.at===d)||
     (S.masteryLog||[]).some(x=>x.at===d)) return true;
  return Object.keys(S.progress||{}).some(id=>
    (((S.progress[id]||{}).daily)||[]).some(r=>r.date===d&&(r.calc||r.word||r.topicFocus||r.note)));
}
const clip = (s,n) => { const x=String(s||''); return x.length>n?x.slice(0,n)+'…':x; };
/* 某天完成情况明细：计算、应用题、随手录、附件、错题、达标测试 */
function dayDetailHTML(d,t){
  const sess=(S.calcSessions||[]).filter(x=>x.at===d);
  const words=(S.wordItems||[]).filter(x=>x.at===d);
  const wrongs=(S.mistakes||[]).filter(x=>x.date===d);
  const libs=(S.library||[]).filter(x=>x.at===d);
  const tests=(S.masteryLog||[]).filter(x=>x.at===d);
  const rec=dayRec(t.id,d);
  const rows=[];
  if(rec&&(rec.calc||rec.word||rec.topicFocus||rec.note)) rows.push(
    `<div class="dd-row"><span>📌 当日记录</span><div>${rec.calc?'✅ 已做计算':'⭕ 未记计算'} ｜ ${rec.word?'✅ 已做应用题':'⭕ 未记应用题'}${rec.topicFocus?'<br>小目标：'+esc(rec.topicFocus):''}${rec.note?'<br>备注：'+esc(rec.note):''}</div></div>`);
  if(sess.length) rows.push(`<div class="dd-row"><span>🧮 计算</span><div>${sess.map(x=>`${esc(D.calcTagNames[x.tag]||x.tag)} · ${x.total} 题 · 正确率 <b>${x.rate}%</b>`).join('<br>')}</div></div>`);
  if(words.length) rows.push(`<div class="dd-row"><span>📖 应用题</span><div>共 ${words.length} 题（对 ${words.filter(x=>x.verdict==='correct').length} / 错 ${words.filter(x=>x.verdict==='wrong').length}）<br>${words.slice(0,4).map(x=>esc(clip(x.text||'（见图片）',34))).join('<br>')}${words.length>4?'<br>…':''}</div></div>`);
  if(tests.length) rows.push(`<div class="dd-row"><span>📝 达标测试</span><div>${tests.map(x=>`${esc(x.taskId)} · ${x.rate}% · ${x.passed?'✅ 通过':'❌ 未通过'}`).join('<br>')}</div></div>`);
  if(libs.length) rows.push(`<div class="dd-row"><span>📥 录入题目</span><div>${libs.length} 题 / 附件<br>${libs.slice(0,4).map(x=>esc(clip(x.kind==='file'?x.fileName:x.text||'',34))).join('<br>')}${libs.length>4?'<br>…':''}</div></div>`);
  if(wrongs.length) rows.push(`<div class="dd-row"><span>✎ 当天错题</span><div>${wrongs.length} 道${wrongs.slice(0,3).map(m=>`<br>${esc(clip(m.question||'（见图片）',28))} <button class="linkbtn" data-action="view-wrong" data-id="${esc(m.id)}">查看 ›</button>`).join('')}${wrongs.length>3?'<br>…':''}</div></div>`);
  return `<div class="day-detail"><div class="dd-h">📋 ${esc(dateLabel(d))} 的完成情况<small>${rows.length?'点错题右侧「查看」可看原题与错因':'这天还没有记录，可用上面的按钮补录'}</small></div>
    ${rows.length?rows.join(''):'<p class="hint">这天还没有记录。选中日期后点「补录…」，题目和完成情况都会记到这一天。</p>'}</div>`;
}
function dailyPanelHTML(t){
  const d0=activeDate(), isT=isActiveToday(), wp=taskWeek(t.id), rec=dayRec(t.id,d0), p=prog(t.id);
  const passed=p.passed;
  const calcDone=rec&&rec.calc;
  const daySess=S.calcSessions.filter(x=>x.taskId===t.id&&x.at===d0);
  const dayRate=daySess.length?daySess[daySess.length-1].rate:null;
  const dow=dowOf(d0), sess=weeklySession(dow);
  const dayNames=['日','一','二','三','四','五','六'];
  const week=weekDaysOf(d0);
  const rhythm=week.map(ds=>{
    const dd=dowOf(ds), ty=weeklySession(dd).type;
    const cls=[ty,ds===TODAY()?'today':'',ds===d0?'sel':'',dayHasLog(ds)?'has-log':''].filter(Boolean).join(' ');
    return `<button type="button" class="rhythm-day ${cls}" data-action="pick-day" data-v="${ds}" title="查看 ${ds} 的任务"><b>周${dayNames[dd]}</b><small>${ds.slice(5).replace('-','/')}</small><span>${ty==='study'?'学新':(ty==='review'?'复习/错题':'弹性')}</span></button>`;
  }).join('');
  const weekText = wp ? `第 ${wp.week} 周${wp.dense?' · 假期密集周':(wp.light?' · 复盘周':(wp.hard&&!wp.compress?' · 难项(2周)':''))}` : '';
  const weekRange = wp&&wp.start ? `${cnDate(wp.start)}–${cnDate(wp.end)}` : '';
  const subIdx = (wp&&wp.hard&&!wp.compress&&wp.start) ? Math.min(2,Math.max(1,Math.floor(dayDiff(wp.start,d0)/7)+1)) : 1;
  const thisDay = isT?'今天':'这天';
  return `<div class="stage-head">任务 · 按日期查看 <span class="ver-tag">${APP_VER}</span><small>每周约 ${WEEKLY_HOURS} 小时 · 点任意一天回看 / 补录</small></div>
  <div class="day-nav">
    <button type="button" class="dn-arrow" data-action="day-shift" data-v="-1" aria-label="前一天">‹</button>
    <label class="dn-pick"><span>${isT?'今天':(d0<TODAY()?'回看':'预览')}</span><input type="date" id="dayPick" value="${d0}"></label>
    <button type="button" class="dn-arrow" data-action="day-shift" data-v="1" aria-label="后一天">›</button>
    ${isT?'':`<button type="button" class="dn-today" data-action="day-today">回到今天</button>`}
  </div>
  <div class="day-week"><button type="button" class="wk-btn" data-action="day-shift" data-v="-7">‹ 上一周</button>
    <span>${week[0].slice(5).replace('-','/')} – ${week[6].slice(5).replace('-','/')}</span>
    <button type="button" class="wk-btn" data-action="day-shift" data-v="7">下一周 ›</button></div>
  ${isT?'':`<div class="day-back-note">⏪ 正在${d0<TODAY()?'回看 / 补录':'预览'} <b>${esc(dateLabel(d0))}</b>：这天录入的计算、应用题、随手录题、附件都会记到这一天。${d0>TODAY()?'未来日期建议只用来看安排。':''}
    <div class="btn-row"><button class="btn small ghost" data-action="open-inbox">📥 补录这天的随手录题</button><button class="btn small ghost" data-action="open-attach">📎 补录整份附件</button></div></div>`}
  <div class="daily-card">
    <div class="dc-task">${isT?'当前任务':'这天安排的任务'} <b>${esc(t.id)}</b> · ${esc(t.stage)} ${esc(t.stageName)} <span class="pill ${passed?'done':''}">${passed?'已通过达标测试':'进行中'}</span></div>
    ${weekText?`<div class="dc-win">📅 ${esc(weekText)}${weekRange?(' · '+esc(weekRange)):''}</div>`:''}
    ${wp&&wp.dense?`<div class="dense-note">⚠ 假期密集周：本周与同阶段其他任务并行，无课可多学——每天带一点计算和巩固题即可，不必一天啃完。</div>`:''}
    <div class="rhythm-legend">点日期回看 / 补录 ｜ 深绿 = 正在看 · 绿框 = 今天 · • = 有记录</div>
    <div class="rhythm-strip">${rhythm}</div>
    <div class="dc-session ${sess.type}">${isT?'今天':esc(cnDate(d0))}（周${dayNames[dow]}）：${esc(sess.label)}</div>
    <div class="dc-grid">
      <div class="dc-block calc">
        <div class="dc-h">① 计算 <span class="dc-tag">每天必做</span></div>
        <p class="dc-sub">本任务：${esc(calcName(t.calcTag))} ${calcIsNew(t)?'· 新学':'· 保温'} ｜ 建议 ${esc(t.calcCount)}</p>
        <p class="dc-sub">${thisDay}：${calcDone?'✅ 已做':(dayRate!==null?'✅ 已做 · 正确率'+dayRate+'%':'⭕ 还没做')}</p>
        <p class="dc-sub">🔁 今日旧知识保温：${esc(reviewPool(t).slice(0,2).map(k=>calcName(k)).join(' · ')||'暂无')}</p>
        <div class="btn-row"><button class="btn" data-action="daily-calc" data-id="${esc(t.id)}">${isT?'做今日计算':'✚ 补录这天的计算'}</button></div>
      </div>
      <div class="dc-block topic">
        <div class="dc-h">② 专题 <span class="dc-tag">${thisDay}学哪一块</span></div>
        <p class="dc-sub">${esc(t.topicTag)}：${esc(t.topic)}</p>
        <div class="dc-focus">📌 本周学：${esc(weekFocus(t,subIdx))}</div>
        <label class="lbl">${thisDay}专题小目标（一个任务可分多天，每天选一块练）</label>
        <input type="text" id="dailyFocus" data-task="${esc(t.id)}" data-date="${d0}" value="${esc(rec?rec.topicFocus:'')}" placeholder="例：今天只练盈亏 / 盈盈+盈亏">
        <label class="switch"><input type="checkbox" id="dailyWord" data-task="${esc(t.id)}" data-date="${d0}" ${rec&&rec.word?'checked':''}> ${thisDay}做了应用题</label>
        <div class="btn-row"><button class="btn amber" data-action="daily-word" data-id="${esc(t.id)}">${isT?'做应用题':'✚ 补录这天的题'}</button></div>
      </div>
    </div>
    <div class="dc-block test">
      <div class="dc-h">③ 达标测试 <span class="dc-tag">≥80% 过关</span></div>
      <p class="dc-sub">${passed?'✅ 已通过，可标记完成进入下一任务':'测试覆盖本任务计算+应用题，优先从孩子错题库举一反三出题'}</p>
      <div class="btn-row"><button class="btn" data-action="open-mastery" data-id="${esc(t.id)}">📝 做达标测试</button>
        <button class="btn ghost" data-action="open-task" data-id="${esc(t.id)}">看完整任务卡 ›</button></div>
    </div>
    ${sess.type==='review'?`<div class="dc-foot">🗓 周末复习：把本周做错的题再练一遍 → <button class="linkbtn" data-action="week-review" data-id="${esc(t.id)}">看本周错题</button></div>`
      :`<div class="dc-foot">📝 ${isT?'今日小结':esc(cnDate(d0))+' 小结'}：${rec?esc((rec.calc?'已做计算':'未做计算')+' ｜ '+(rec.word?'已做应用':'未做应用')+(rec.topicFocus?' ｜ 专题：'+rec.topicFocus:'')):'这天还没记录，做完上面任意一项会自动记一笔'}</div>`}
  </div>
  ${dayDetailHTML(d0,t)}`;
}

/* ---------------- 渲染：任务序列（v21 · 94 周执行表全局序号） ---------------- */
function renderTasks(){
  const sf=$('#taskStageFilter').value, tf=$('#taskStateFilter').value;
  const sel=$('#taskStageFilter');
  if(sel.options.length===1) WPSTAGES.forEach(s=>{
    const a=WPW.filter(w=>w.stage===s);
    sel.add(new Option(s+'（第 '+a[0].w+'–'+a[a.length-1].w+' 周）',s));
  });
  const ws=weekState(), cursor=wpCursor(ws);
  const view=wpView();  /* v36：可能已按自定义顺序重排（t.no 已跟随新顺序） */
  const custom=wpOrderGet()?true:false;
  const nV=WPTASKS.filter(t=>t.kind==='video').length, nG=WPTASKS.length-nV;
  const nSkip=WPTASKS.filter(t=>wpTaskSkipped(t,ws)).length;
  let html=`<div class="card wptip"><p class="hint">执行表主任务共 <b>${WPTASKS.length}</b> 项（${nV} 个视频 + ${nG} 次阶段测）${custom?'，<b>当前按你排的顺序显示</b>':''}。<b>不强制按顺序</b>：任何一项都能直接打钩或跳过，先学哪个由你定。暂时不想学的点「跳过」并写下原因，会标记 <b>⏭ 已延后</b>，当前建议项自动往后走；以后到「待补清单」里找回。${nSkip?`目前有 <b>${nSkip}</b> 项延后。`:''}当天的计算 / 错题随时做，不排先后。</p>
    <div class="btn-row order-row">
      <button class="btn small" data-action="wp-order-suggest">↧ 套用建议顺序</button>
      <button class="btn small ghost" data-action="wp-order-reset">↺ 恢复默认顺序</button>
      <span class="hint">手机上<b>长按一项再拖动</b>到目标位置，或点右侧 <b>↓ ↑</b> 微调；电脑上可直接拖动。顺序只影响先学哪个，<b>打钩记录不会丢</b>；前面的编号是<b>执行表原始序号</b>，不会因拖动改变，方便你看这项本来排第几。</span>
    </div></div>`;
  if(custom){
    /* 自定义顺序：平铺按新序号显示，不再分阶段 */
    const list=view.filter(t=>!sf||t.stage===sf).filter(t=>!tf||(tf==='done'?wpTaskDone(t,ws):!wpTaskDone(t,ws)));
    if(!list.length){ $('#taskList').innerHTML=html+'<div class="card"><p class="hint">没有符合条件的任务。</p></div>'; return; }
    html+=`<div class="stage-head">我的顺序<small>共 ${WPTASKS.length} 项 ｜ 点 ↓↑ 调整，打钩记录不受影响</small></div>`;
    list.forEach(t=>{ html+=wpTaskRowHTML(t,ws,cursor); });
  } else {
    WPSTAGES.forEach(st=>{
      if(sf&&sf!==st) return;
      const all=WPTASKS.filter(t=>t.stage===st);
      const list=all.filter(t=>!tf||(tf==='done'?wpTaskDone(t,ws):!wpTaskDone(t,ws)));
      if(!list.length) return;
      const dn=all.filter(t=>wpTaskDone(t,ws)).length;
      const wks=WPW.filter(w=>w.stage===st);
      html+=`<div class="stage-head">${esc(st)}<small>第 ${wks[0].w}–${wks[wks.length-1].w} 周 ｜ ${dn}/${all.length} 已完成</small></div>`;
      list.forEach(t=>{ html+=wpTaskRowHTML(t,ws,cursor); });
    });
  }
  $('#taskList').innerHTML=html||'<div class="card"><p class="hint">没有符合条件的任务。</p></div>';
}
/* 单个主任务行（含 v36 上下移按钮） */
function wpTaskRowHTML(t,ws,cursor){
  const d=wpTaskDone(t,ws), isCur=(t.no-1===cursor), sk=wpTaskSkipped(t,ws);
  const raw=t.kind==='video'?ws.done[t.key]:((ws.gate&&ws.gate[`W${pad2(t.w)}`]&&ws.gate[`W${pad2(t.w)}`].at)||ws.done[t.key]);
  const skObj=sk?ws.skip[t.key]:null;
  return `<div class="task-item ${d?'is-done':''} ${isCur?'is-current':''} ${sk?'is-skipped':''}" data-action="wp-task" data-no="${t.no}" draggable="true" data-drag="wp">
    <button class="tick" data-action="wp-toggle" data-no="${t.no}">${d?'✓':(sk?'⏭':(isCur?'▶':'○'))}</button>
    <div class="body"><b>${wpSeq(t.origNo||t.no)}</b><span class="wk-pill ${t.kind==='gate'?'alt':''}">${t.kind==='gate'?'阶段测':'视频'}</span>
      <p>${esc(t.title)}</p>
      <p class="ti-calc">第 ${t.w} 周 · ${esc(t.main||'').slice(0,52)}</p>
      ${sk?`<p class="ti-skip">⏭ 已延后${skObj&&skObj.reason?' · '+esc(skObj.reason):''}</p>`:''}</div>
    <div class="meta">${d?esc(String(raw||'').slice(5)):(sk?'延后':(isCur?'建议当前':''))}</div>
    <div class="order-btns"><button class="ob" data-action="wp-order-up" data-no="${t.no}" title="上移">↑</button><button class="ob" data-action="wp-order-down" data-no="${t.no}" title="下移">↓</button></div>
  </div>`;
}
/* 任务页交互：已完成＝预览；已跳过＝预览可恢复；其余＝任意顺序都能确认完成或跳过 */
function wpToggleTask(no){
  const ws=weekState(), t=WPTASKS.find(x=>x.no===no); if(!t) return;
  if(wpTaskDone(t,ws)||wpTaskSkipped(t,ws)){ wpOpenTask(no); return; }  /* 已完成/已跳过：只预览 */
  if(t.kind==='video'){ wpConfirmDone(no); return; }
  WK_VIEW=t.w; weekOpenGate();   /* 阶段测：去填达标率 */
}
/* 打钩前先给家长看清楚是哪一项，避免「只想测试」就推进；同时提供「先跳过」入口 */
function wpConfirmDone(no){
  const ws=weekState(), t=WPTASKS.find(x=>x.no===no); if(!t) return;
  if(wpTaskDone(t,ws)||wpTaskSkipped(t,ws)){ wpOpenTask(no); return; }
  const wk=wkAt(t.w)||{};
  openSheet('处理第 '+wpDispSeq(no)+' 项', `<div class="card">
    <p class="hint">这一项没有先后限制，<b>现在做或先跳过都可以</b>。点确认才打钩；只是想看看点「返回」即可，进度不变。</p>
    <h3>${esc(t.title)}</h3>
    <p class="hint">${esc(t.stage)} · 第 ${t.w} 周 · ${t.kind==='gate'?'阶段达标测试':'培优A视频'}</p>
    ${wk.main?`<p class="hint">本周主线：${esc(wk.main)}</p>`:''}
    <div class="btn-row"><button class="btn" data-action="wp-done-yes" data-no="${no}">✓ 已完成，打钩</button>
      <button class="btn ghost" data-action="wp-skip-open" data-no="${no}">⏭ 先跳过，写原因</button></div>
    <div class="btn-row"><button class="btn ghost" data-action="close-sheet">返回，不改动</button></div>
  </div>`);
}
/* 真正确认打钩：只有这里写 ws.done；打钩同时清掉该项的延后标记 */
function wpDoneYes(no){
  const ws=weekState(), t=WPTASKS.find(x=>x.no===no); if(!t) return;
  if(wpTaskDone(t,ws)){ closeSheet(); return; }
  if(t.kind==='video') ws.done[t.key]=activeDate();
  else { if(!ws.gate) ws.gate={}; ws.gate[`W${pad2(t.w)}`]={rate:100,passed:true,at:TODAY(),byParent:true}; ws.done[t.key]=activeDate(); }
  if(ws.skip) delete ws.skip[t.key];
  WK_VIEW=null; save(); closeSheet(); renderAll();
  const nt=wpCurTask();
  toast('✓ 第 '+wpDispSeq(no)+' 项完成'+(nt?('，建议下一项：第 '+wpSeq(nt.origNo||nt.no)+' 项'):''));
}
/* 跳过/延后：留原因，游标自动越过这一项 */
function wpSkipOpen(no){
  const t=WPTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(), old=ws.skip&&ws.skip[t.key];
  openSheet('跳过第 '+wpDispSeq(no)+' 项 · 写原因', `<div class="card">
    <p class="hint">写一个以后看得懂的原因，比如「循环小数想等学完分数再学」。这项会标记 ⏭ 已延后，<b>不算完成</b>，当前建议项自动往后走；以后到「待补清单」一键找回。</p>
    <h3>${esc(t.title)}</h3>
    <label class="lbl">延后原因</label>
    <textarea id="wskReason" rows="3" placeholder="例如：循环小数放一开始不合适，想学完整个分数后再进行">${esc(old&&old.reason||'')}</textarea>
    <div class="btn-row"><button class="btn" data-action="wp-skip-save" data-no="${no}">⏭ 确认跳过</button>
      <button class="btn ghost" data-action="close-sheet">取消</button></div>
  </div>`);
}
function wpSkipSave(no){
  const t=WPTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(), el=$('#wskReason');
  const reason=(el&&el.value||'').trim();
  if(!reason){ toast('请写一下延后原因，方便以后找回'); if(el) el.focus(); return; }
  if(!ws.skip) ws.skip={};
  ws.skip[t.key]={reason, at:activeDate()};
  if(ws.done) delete ws.done[t.key];
  if(t.kind==='gate'&&ws.gate) delete ws.gate[`W${pad2(t.w)}`];
  save(); closeSheet(); renderAll();
  const nt=wpCurTask();
  toast('⏭ 第 '+wpDispSeq(no)+' 项已延后'+(nt?('，建议下一项：第 '+wpSeq(nt.origNo||nt.no)+' 项'):''));
}
/* 恢复待做：清掉延后标记，回到未完成池 */
function wpUnskip(no){
  const t=WPTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState();
  if(ws.skip) delete ws.skip[t.key];
  WK_VIEW=null; save(); closeSheet(); renderAll();
  toast('第 '+wpDispSeq(no)+' 项已恢复，当前建议项回到这里');
}
function wpDoneRaw(t,ws){
  if(t.kind==='video') return ws.done[t.key];
  const g=ws.gate&&ws.gate[`W${pad2(t.w)}`];
  return (g&&g.at)||ws.done[t.key];
}
/* 任务详情：这里是「预览」，点开不会改任何进度；撤销要单独确认 */
function wpOpenTask(no){
  const t=WPTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(), wk=wkAt(t.w)||{}, d=wpTaskDone(t,ws), sk=wpTaskSkipped(t,ws), isCur=((no-1)===wpCursor(ws));
  const raw=wpDoneRaw(t,ws), skObj=sk?ws.skip[t.key]:null;
  openSheet('第 '+wpDispSeq(no)+' 项 · '+(t.kind==='gate'?'阶段测试':'视频'), `<div class="card">
    <p class="hint">${esc(t.stage)} · 第 ${t.w} 周 · 计划 ${esc(wk.start||'')} ~ ${esc(wk.end||'')}</p>
    <h3>${esc(t.title)}</h3>
    <p class="hint">本周主线：${esc(t.main||'')}</p>
    <p class="hint">本周计算：${(wk.calc||[]).map(c=>esc(calcName(c.tag))+' '+c.n+' 题').join('、')||'按每日保温'}</p>
    ${wk.backup?`<p class="hint">校内兜底：${esc(wk.backup)}</p>`:''}
    <p class="hint">状态：${d?('✓ 已于 '+esc(String(raw||'').slice(0,16))+' 完成'):(sk?('⏭ 已延后 · '+esc(skObj&&skObj.reason||'')+'（'+esc(String(skObj&&skObj.at||'').slice(5))+'）'):(isCur?'▶ 建议当前这项':'○ 待做'))}</p>
    <div class="btn-row">
      ${d?`<button class="btn ghost danger" data-action="wp-undo" data-no="${no}">撤销这一项的打钩</button>`
        :sk?`<button class="btn" data-action="wp-unskip" data-no="${no}">↩ 恢复为待做</button><button class="btn ghost" data-action="wp-skip-open" data-no="${no}">改延后原因</button>`
        :`<button class="btn" data-action="wp-done-yes" data-no="${no}">✓ 打钩完成</button><button class="btn ghost" data-action="wp-skip-open" data-no="${no}">⏭ 先跳过</button>`}
      <button class="btn ghost" data-action="wp-add-rvq" data-no="${no}">↻ 加入回炉队列</button>
      <button class="btn ghost" data-action="wp-view-week" data-v="${t.w}">看这一周执行表</button>
      <button class="btn ghost" data-action="done-list">← 已完成清单</button>
      <button class="btn ghost" data-action="skip-list">待补清单</button></div>
  </div>`);
}
/* 已完成清单：家长预览 / 撤销已打钩的主任务 */
function openDoneList(){
  const ws=weekState();
  const done=WPTASKS.filter(t=>wpTaskDone(t,ws));
  if(!done.length){ toast('还没有已完成的主任务'); return; }
  openSheet('已完成的任务 · '+done.length+' 项', `<div class="card">
    <p class="hint">下面都是已打钩的主任务。<b>预览</b>只是看详情，不会改动进度；<b>撤销</b>会取消打钩，建议项回到这一项。撤销只改完成记录，错题和计算记录都保留。</p>
    <div class="done-list">${done.slice().reverse().map(t=>{
      const raw=wpDoneRaw(t,ws);
      return `<div class="done-item">
        <div class="done-main"><b>${wpSeq(t.origNo||t.no)}</b><span class="wk-pill ${t.kind==='gate'?'alt':''}">${t.kind==='gate'?'阶段测':'视频'}</span> ${esc(t.title)}
          <small>第 ${t.w} 周 · ${esc(String(raw||'').slice(0,16))} 完成</small></div>
        <div class="done-btns"><button class="btn tiny ghost" data-action="wp-preview" data-no="${t.no}">预览</button>
          <button class="btn tiny ghost danger" data-action="wp-undo" data-no="${t.no}">撤销</button></div>
      </div>`;
    }).join('')}</div>
    <div class="btn-row"><button class="btn ghost" data-action="close-sheet">关闭</button></div>
  </div>`);
}
/* 待补清单：所有「跳过/延后」的主任务，可按原因找回、恢复待做或直接完成 */
function openSkipList(){
  const ws=weekState();
  const list=WPTASKS.filter(t=>wpTaskSkipped(t,ws));
  if(!list.length){ toast('目前没有延后待补的任务'); return; }
  openSheet('待补清单 · '+list.length+' 项延后', `<div class="card">
    <p class="hint">这些是家长标记「暂时跳过」的项，按执行表顺序列出。<b>恢复待做</b>只取消延后标记、不改进的进度；<b>打钩完成</b>要先确认。原因都写在下面，回头一看就知道为什么留着。</p>
    <div class="done-list">${list.map(t=>{
      const s=ws.skip[t.key]||{};
      return `<div class="done-item">
        <div class="done-main"><b>${wpSeq(t.origNo||t.no)}</b><span class="wk-pill alt">延后</span> ${esc(t.title)}
          <small>第 ${t.w} 周 · ${esc(String(s.at||'').slice(0,16))} 标记 · 原因：${esc(s.reason||'未填')}</small></div>
        <div class="done-btns"><button class="btn tiny ghost" data-action="wp-preview" data-no="${t.no}">预览</button>
          <button class="btn tiny ghost" data-action="wp-unskip" data-no="${t.no}">恢复待做</button></div>
      </div>`;
    }).join('')}</div>
    <div class="btn-row"><button class="btn ghost" data-action="close-sheet">关闭</button></div>
  </div>`);
}
function wpUndoTask(no){
  const t=WPTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(), raw=wpDoneRaw(t,ws);
  openSheet('撤销第 '+wpDispSeq(no)+' 项的完成？', `<div class="card">
    <h3>${esc(t.title)}</h3>
    <p class="hint">第 ${t.w} 周 · ${esc(t.stage)} · ${esc(String(raw||'').slice(0,16))} 完成</p>
    <p class="hint">撤销后建议项回到第 ${wpDispSeq(no)} 项（不再强制按序，任一项仍可随时做）。<b>错题、每日计算、达标率记录都不受影响</b>——只是家长在改完成标记，孩子学过的内容不会消失。</p>
    <div class="btn-row"><button class="btn ghost danger" data-action="wp-undo-yes" data-no="${no}">✓ 确认撤销</button>
      <button class="btn ghost" data-action="done-list">返回，不改</button></div>
  </div>`);
}
function wpUndoYes(no){
  const ws=weekState(), t=WPTASKS.find(x=>x.no===no); if(!t) return;
  if(t.kind==='video') delete ws.done[t.key];
  else { delete ws.done[t.key]; if(ws.gate) delete ws.gate[`W${pad2(t.w)}`]; }
  WK_VIEW=null; save(); renderAll();
  toast('已撤销第 '+wpDispSeq(no)+' 项，当前任务回到这一项');
  openDoneList();
}
function wpViewWeek(v){
  v=parseInt(v,10); if(!(v>=1&&v<=WPW.length)) return;
  WK_VIEW=(v===wpCurWeek())?null:v; closeSheet();
  if(activePage()!=='week'){ NAV.page=['week']; applyPage('week'); }
  renderAll();
}

/* ---------------- 渲染：阶段总览（每阶段多少任务、分别是什么） ---------------- */
const STAGES=[...new Set(TASKS.map(t=>t.stage))];
/* 计算知识地图：按 94 周执行表第一次出现的顺序列出，点开看讲解 */
function renderCalcMap(){
  const el=$('#calcMap'); if(!el) return;
  const order=[];
  WPW.forEach(w=>(w.calc||[]).forEach(c=>{ if(order.indexOf(c.tag)<0) order.push(c.tag); }));
  el.innerHTML=`<div class="card"><h3>📐 计算知识点学习地图（94 周执行表顺序）</h3>
    <p class="hint">计算和专题一样要「先学再练」。下面是执行表里计算知识点第一次出现的周次，点任一个可看步骤、例题与易错点。</p>
    <div class="btn-row"><a class="btn small ghost as-link" href="study-plan.html" target="_blank" rel="noopener">打开完整执行表：顺序 / 看哪节视频 / 怎么学</a></div>
    <div class="chip-row">${order.map((tag,i)=>{
      const w=WPW.find(w=>(w.calc||[]).some(c=>c.tag===tag));
      return `<button class="chip" data-action="calc-guide" data-id="${esc(tag)}">${i+1}. ${esc(calcName(tag))}<small>第 ${w?w.w:'—'} 周</small> ›</button>`;
    }).join('')}</div></div>`;
}
function renderOverview(){
  const ws=weekState(), cursor=wpCursor(ws), cw=wpCurWeek();
  const total=WPTASKS.length, done=WPTASKS.filter(t=>wpTaskDone(t,ws)).length;
  $('#overviewSummary').innerHTML=`<span>阶段 <b>${WPSTAGES.length}</b></span><span>周 <b>${WPW.length}</b></span><span>主任务 <b>${total}</b></span><span>已完成 <b>${done}</b></span><span>完成率 <b>${total?Math.round(done/total*100):0}%</b></span>`;
  renderCalcMap();
  $('#overviewList').innerHTML=WPSTAGES.map(st=>{
    const weeks=WPW.filter(w=>w.stage===st), tasks=WPTASKS.filter(t=>t.stage===st);
    const dn=tasks.filter(t=>wpTaskDone(t,ws)).length;
    const pct=tasks.length?Math.round(dn/tasks.length*100):0;
    const isCur=weeks.some(w=>w.w===cw);
    return `<div class="ov-card ${isCur?'is-current':''}" data-stage="${esc(st)}">
      <div class="ov-head" data-action="toggle-stage" data-id="${esc(st)}">
        <div class="ov-title"><b>${esc(st)}</b>${isCur?' · 当前阶段':''}</div>
        <div class="ov-meta">第 ${weeks[0].w}–${weeks[weeks.length-1].w} 周 ｜ ${weeks.length} 周 ｜ 主任务 ${dn}/${tasks.length}${tasks.length&&dn===tasks.length?' ✓':''}</div>
        <div class="ov-newcalc">本阶段主线：${esc((weeks[0].main||'').slice(0,58))}${weeks.length>1?' …':''}</div>
        <div class="ov-bar"><i style="width:${pct}%"></i></div>
        <span class="ov-toggle">${isCur?'▾ 收起每周任务':'▸ 展开每周任务'}</span>
      </div>
      <div class="ov-list ${isCur?'':'hidden'}" id="ov-${esc(st)}">
        ${weeks.map(w=>{
          const wt=WPTASKS.filter(t=>t.w===w.w), wd=wt.filter(t=>wpTaskDone(t,ws)).length;
          return `<div class="ov-witem">
            <div class="ov-whead"><b>第 ${w.w} 周</b><span>${esc(w.start||'')} ~ ${esc(w.end||'')}</span><span>${wd}/${wt.length} 项</span>${w.test?'<span class="wk-pill alt">阶段测</span>':''}</div>
            <div class="ov-wmain">${esc(w.main||'')}</div>
            <div class="ov-wtasks">${wt.length?wt.map(t=>`<button class="ov-wtask ${wpTaskDone(t,ws)?'done':''} ${wpTaskSkipped(t,ws)?'skipped':''} ${((t.no-1)===cursor?'cur':'')}" data-action="wp-task" data-no="${t.no}"><em>${wpSeq(t.origNo||t.no)}</em>${esc((t.title||'').slice(0,36))}${wpTaskSkipped(t,ws)?' ⏭延后':((t.no-1)===cursor?' ← 建议':'')}</button>`).join(''):'<span class="hint">本周无新视频：计算 / 错题 / 阶段测</span>'}</div>
            <div class="ov-wcalc">计算：${(w.calc||[]).map(c=>esc(calcName(c.tag))+' '+c.n+'题').join('、')||'—'} ｜ 回炉：${esc((w.review||[]).join('、')||'—')}</div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');
}

/* ---------------- 渲染：错题本 ---------------- */
function val(id){ const e=$(id); return e?e.value:''; }
function monthRange(offset){
  const d=new Date();
  return {from:ISO(new Date(d.getFullYear(),d.getMonth()+offset,1)),
          to:ISO(new Date(d.getFullYear(),d.getMonth()+offset+1,0))};
}
/* 错题册多维筛选：阶段 / 所属专题 / 知识点 / 错因 / 题型 / 状态 / 日期 / 关键字 */
function filteredMistakes(){
  const st=val('#fStage'),tp=val('#fTopic'),tg=val('#fTag'),rs=val('#fReason'),ss=val('#fStatus'),
        ty=val('#fType'),kw=val('#fKeyword').trim(),sort=val('#fSort')||'due';
  let from=val('#fDateFrom'),to=val('#fDateTo');
  const q=val('#fDateQuick');
  if(q==='7'){ from=addDays(TODAY(),-6); to=TODAY(); }
  else if(q==='30'){ from=addDays(TODAY(),-29); to=TODAY(); }
  else if(q==='month'||q==='lastmonth'){ const r=monthRange(q==='month'?0:-1); from=r.from; to=r.to; }
  const list=S.mistakes.filter(m=>{
    if(st&&m.stage!==st) return false;
    if(tp&&topicTagOf(m)!==tp) return false;
    if(tg&&m.tag!==tg) return false;
    if(rs&&m.reason!==rs) return false;
    if(ss&&m.status!==ss) return false;
    if(ty&&m.type!==ty) return false;
    if(from&&(m.date||'')<from) return false;
    if(to&&(m.date||'')>to) return false;
    if(kw&&[m.question,m.childAnswer,m.correctAnswer,m.note,m.tag,m.taskId].join(' ').indexOf(kw)<0) return false;
    return true;
  });
  list.sort((a,b)=>{
    if(sort==='new') return (b.date||'').localeCompare(a.date||'');
    if(sort==='old') return (a.date||'').localeCompare(b.date||'');
    if(sort==='topic') return topicTagOf(a).localeCompare(topicTagOf(b))||(b.date||'').localeCompare(a.date||'');
    const da=isDue(a)?0:1, db=isDue(b)?0:1;
    if(da!==db) return da-db;
    return (b.date||'').localeCompare(a.date||'');
  });
  return list;
}
function fillSel(sel,label,values){
  const el=$(sel); if(!el) return;
  const cur=el.dataset.v||el.value||'';
  el.innerHTML='<option value="">'+label+'</option>'+values.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
  el.value=cur; el.dataset.v=el.value;
}
/* 错题册目录：跟着上面的筛选走，可按专题 / 日期 / 阶段 / 错因分组 */
function renderWrongDir(list){
  const box=$('#wrongDir'); if(!box) return;
  const g=val('#fGroup')||'topic';
  if(g==='none'){ box.innerHTML='<p class="dir-empty">已设为不分组，下面直接看筛选结果。</p>'; return; }
  const groups={};
  list.forEach(m=>{
    const k=g==='topic'?topicTagOf(m):g==='date'?(m.date||'未填日期'):g==='stage'?(m.stage||'未填阶段'):(m.reason||'未填错因');
    (groups[k]=groups[k]||[]).push(m);
  });
  const keys=Object.keys(groups).sort((a,b)=>g==='date'?b.localeCompare(a):a.localeCompare(b));
  if(!keys.length){ box.innerHTML='<p class="dir-empty">当前筛选下没有错题，换个条件试试。</p>'; return; }
  box.innerHTML=keys.map((k,i)=>`<div class="dir-group">
    <div class="dir-group-head" data-action="toggle-dir" data-id="${i}"><span>${esc(k)}</span><span class="cnt">${groups[k].length} 题 · 点标题收起/展开</span></div>
    <div class="dir-items" id="dir-${i}">${groups[k].map(m=>`<button class="dir-item" data-action="view-wrong" data-id="${esc(m.id)}">
      <span class="di-date">${esc(m.date)}</span><span class="di-tag">${esc(topicTagOf(m))}</span>${m.status==='graduated'?'<span class="di-date">已移出</span>':''}
      <span class="di-q">${esc((m.question||'（题目见图片）').replace(/\s+/g,' ').slice(0,70))}</span>
    </button>`).join('')}</div>
  </div>`).join('');
}
function wrongClearFilter(){
  const defaults={fStatus:'active',fSort:'due',fGroup:'topic'};
  ['fStage','fTopic','fTag','fReason','fStatus','fType','fDateQuick','fDateFrom','fDateTo','fKeyword','fSort','fGroup'].forEach(id=>{
    const e=document.getElementById(id); if(!e) return;
    e.value=defaults[id]||''; e.dataset.v=e.value;
  });
  renderWrong(); toast('筛选已清除');
}
function renderWrong(){
  const all=S.mistakes;
  fillSel('#fStage','全部阶段',[...new Set(all.map(m=>m.stage).filter(Boolean))].sort());
  fillSel('#fTopic','全部所属专题',Object.keys(D.keyPoints).filter(t=>all.some(m=>topicTagOf(m)===t)));
  fillSel('#fTag','全部知识点',[...new Set(all.map(m=>m.tag).filter(Boolean))].sort());
  fillSel('#fReason','全部错因',D.reasons);
  const list=filteredMistakes();
  $('#wrongSummary').innerHTML=`<span>在册 <b>${activeMistakes().length}</b></span><span>今日待复习 <b>${dueMistakes().length}</b></span><span>已移出 <b>${all.filter(m=>m.status==='graduated').length}</b></span><span>筛选结果 <b>${list.length}</b></span>`;
  renderWrongDir(list);
  if(!list.length){ $('#wrongList').innerHTML='<div class="card"><p class="hint">当前筛选下没有错题。练习中做错的题会自动进这里。</p></div>'; return; }
  $('#wrongList').innerHTML=list.map(m=>{
    const due=isDue(m), next=dueOf(m);
    const cyc=(m.reviews||[]).map(r=>{
      const cl=r.ok===true?'ok':(r.ok===false?'fail':(due&&r.due===next?'due':''));
      return `<i class="${cl}" title="${reviewWeekLabel(r)} ${r.due}">${r.unit==='week'?'W'+r.week:r.day}</i>`;
    }).join('');
    return `<div class="wrong-card ${m.status==='graduated'?'grad':''}" data-action="view-wrong" data-id="${esc(m.id)}">
      <div class="whead">
        <span class="tag">${esc(m.date)}</span><span class="tag">${esc(m.stage)}</span>
        <span class="tag">${esc(topicTagOf(m))}</span><span class="tag">${esc(m.tag)}</span><span class="tag">${esc(m.reason)}</span>
        <span class="tag">${m.type==='calc'?'计算题':'应用题'}</span>
        ${m.status==='graduated'?'<span class="tag">已移出</span>':(due?'<span class="tag" style="color:var(--amber)">待复习</span>':'')}
      </div>
      <div class="wq">${esc(m.question||'（题目见图片）')}</div>
      ${m.imageKey?`<div data-img-key="${esc(m.imageKey)}"></div>`:''}${attachHTML(m)}
      <div class="wans">孩子答案：<b>${esc(m.childAnswer||'—')}</b> ｜ 正确答案：${esc(m.correctAnswer||'—')}</div>
      ${m.note?`<div class="wans">补充：${esc(m.note)}</div>`:''}
      ${m.status==='active'?`<div class="cycle">${cyc}<span class="next">下次复习：${next?esc(cnDate(next)):'—'} ｜ 连对 ${m.streak||0}/2</span></div>`:''}
      <div class="wa">
        <button class="btn small ghost" data-action="view-wrong" data-id="${esc(m.id)}">🔍 查看详情</button>
        <button class="btn small ghost" data-action="variants" data-id="${esc(m.id)}">🧠 举一反三</button>
        ${m.status==='active'?`<button class="btn small" data-action="redo-one" data-id="${esc(m.id)}">🔁 重做这题</button>`:''}
        ${m.status==='active'?`<button class="btn small ghost" data-action="review-ok" data-id="${esc(m.id)}">✓ 做对了</button>
        <button class="btn small ghost" data-action="review-fail" data-id="${esc(m.id)}">✕ 又错了</button>`:''}
        <button class="btn small ghost" data-action="edit-wrong" data-id="${esc(m.id)}">编辑错因</button>
      </div>
    </div>`;
  }).join('');
  hydrateImages($('#wrongList'));
}

/* ---------------- 渲染：设置 ---------------- */
/* ---------------- 存储用量：说清「空间不足」到底指什么 ---------------- */
function localUsedBytes(){
  let n=0;
  try{ for(const k of Object.keys(localStorage)){
    const v=localStorage.getItem(k); n+=(k.length+(v?v.length:0))*2;   // UTF-16 近似
  } }catch(e){}
  return n;
}
async function updateStorageInfo(){
  const box=$('#storageInfo'); if(!box) return;
  const mb=localUsedBytes()/1048576;
  let photos=0;
  try{ const all=await IMG.all(); photos=Object.keys(all).length; }catch(e){}
  const isFile=location.protocol==='file:';
  const level=(storageFull||mb>4)?'danger':(mb>2.5?'warn':'ok');
  box.className='storage-box '+level;
  box.innerHTML=`
    <div class="storage-line"><b>网页存储用量</b><span>${mb.toFixed(2)} MB / 约 5 MB</span></div>
    <div class="storage-bar"><i style="width:${Math.min(100,mb/5*100).toFixed(1)}%"></i></div>
    <div class="storage-line"><span>题目照片</span><span>${photos} 张</span></div>
    <div class="storage-line"><span>当前打开方式</span><span>${isFile?'file:// 双击打开（照片挤在网页存储里，容易满）':'http 本地服务（照片存 IndexedDB，容量大，推荐）'}</span></div>
    <p class="hint">这里的容量是<b>浏览器分给单个网页的配额</b>，不是 C 盘磁盘空间；C 盘还剩十几个 GB 也可能出现这个提示。<b>导出备份是生成下载文件，不占这个配额，随时都能导出。</b></p>
    ${level==='danger'?`<div class="storage-alert">⚠ 存储接近或已经写满，刚才的改动可能没保存。请先导出备份${isFile?'，并改用「启动工作台.bat」打开':''}。</div>
      <div class="btn-row"><button class="btn" data-action="backup">立即导出备份</button></div>`:''}
  `;
}
function renderSettings(){
  $('#setCalc').value=S.settings.calcThreshold; $('#setWord').value=S.settings.wordThreshold;
  $('#setOral').value=S.settings.oralCount; $('#setWritten').value=S.settings.writtenCount;
  $('#setRequireWord').checked=!!S.settings.requireWord;
  $('#setAllowSkip').checked=!!S.settings.allowSkip;
  $('#setNotify').checked=!!S.settings.notify;
  const aiOn=$('#setAiEnabled'), ep=$('#setAiEndpoint'), md=$('#setAiModel'), ky=$('#setAiKey');
  if(aiOn) aiOn.checked=!!S.settings.aiEnabled;
  if(ep && document.activeElement!==ep) ep.value=S.settings.aiEndpoint||'';
  if(md && document.activeElement!==md) md.value=S.settings.aiModel||'';
  if(ky && document.activeElement!==ky) ky.value=S.settings.aiKey||'';
  const rep=$('#setRepo'); if(rep && document.activeElement!==rep) rep.value=window.SYNC?SYNC.getRepo():'';
  const tok=$('#setToken'); if(tok && document.activeElement!==tok) tok.value=window.SYNC?SYNC.getToken():'';
  updateSyncChip();
  updateStorageInfo();
}
function renderAll(){ renderWeek(); renderPath(); renderHome(); renderTasks(); renderReview(); renderOverview(); renderLibrary(); renderWrong(); renderSettings(); renderPlan(); maybeNotify(); hydrateImages(document); hydrateAttachments(document);
  const av=$('#appVer'); if(av) av.textContent=APP_VER;
}

/* ---------------- 导航：页面历史栈 + 弹层历史栈（全站「返回上一页」） ---------------- */
const NAV={ page:['week'], sheet:[] };
function activePage(){ const p=$('.page.active'); return p&&p.id?p.id.replace('page-',''):'home'; }
function applyPage(id){
  $$('.page').forEach(x=>x.classList.toggle('active',x.id==='page-'+id));
  $$('.tab').forEach(x=>x.classList.toggle('active',x.dataset.tab===id));
  const b=$('#backBtn'); if(b) b.classList.toggle('hidden',id==='week'||id==='path');
  window.scrollTo(0,0);
}
function goPage(id){
  if(!$('#page-'+id)||activePage()===id) return;
  NAV.page.push(id); applyPage(id);
}
function backPage(){
  if(NAV.page.length>1) NAV.page.pop();
  let p=NAV.page[NAV.page.length-1]||'week';
  if(p==='home') p='week';   /* 旧版首页已下线，返回时不再落回去 */
  NAV.page[NAV.page.length-1]=p;
  applyPage(p);
}
function sheetOpen(){ return !$('#sheet').classList.contains('hidden'); }
function openSheet(title,html,opts){
  const open=sheetOpen();
  if(open && !(opts&&opts.push===false)) NAV.sheet.push({title:$('#sheetTitle').textContent,html:$('#sheetBody').innerHTML});
  else if(!open) NAV.sheet=[];
  $('#sheetTitle').textContent=title;
  $('#sheetBody').innerHTML=html;
  $('#sheet').classList.remove('hidden');
  $('#sheetBody').scrollTop=0;
  hydrateImages($('#sheetBody'));
  hydrateAttachments($('#sheetBody'));
}
function refreshSheet(title,html){ openSheet(title,html,{push:false}); }
function closeSheet(){ $('#sheet').classList.add('hidden'); NAV.sheet=[]; }
function backSheet(){
  if(NAV.sheet.length){
    const p=NAV.sheet.pop();
    $('#sheetTitle').textContent=p.title;
    $('#sheetBody').innerHTML=p.html;
    $('#sheetBody').scrollTop=0;
    hydrateImages($('#sheetBody'));
    /* 回到在册错题列表时，按当前筛选状态重新渲染（勾选 / 毕业状态不会显示成旧的） */
    if($('#bfList')) renderBrowse();
  } else closeSheet();
}
function goBack(){ if(sheetOpen()) backSheet(); else backPage(); }
async function hydrateImages(root){
  const slots=(root||document).querySelectorAll('[data-img-key]');
  for(const s of slots){
    const k=s.dataset.imgKey;
    if(!k||s.dataset.imgLoaded==='1'||s.querySelector('img')) continue;
    const src=await IMG.get(k);
    if(src){ s.innerHTML=`<img class="thumb" src="${esc(src)}" alt="题目图片">`; s.dataset.imgLoaded='1'; }
  }
}

/* ---------------- 子页面 ---------------- */
let PAPER=null, PAPER_TASK=null, PAPER_DATE=null, WORD={taskId:null,date:null,imageKey:'',text:'',childAnswer:'',correctAnswer:''};
let INBOX={imageKey:'',guess:null};
let LIBFILTER={tag:'',kw:''};
let VARSTATE={tag:'',mistakeId:'',items:[],mode:'local'};
/* 拍照 / OCR 共用一套逻辑，按当前弹层里是哪一个表单自动选目标；
   逐级返回弹层后也能正确对上，不依赖全局变量记住「现在在哪个表单」。 */
function uploadCtx(){
  const body=$('#sheetBody');
  const inbox=!!(body&&body.querySelector('#inboxText'));
  return inbox
    ? {fileSel:'#inboxFile',imgSel:'#inboxImg',textSel:'#inboxText',state:INBOX,isInbox:true}
    : {fileSel:'#wordFile',imgSel:'#wordImg',textSel:'#wordText',state:WORD,isInbox:false};
}

/* 计算练习 */
function openCalc(id,preset){
  const t=TASKMAP[id]||currentTask(); if(!t) return;
  PAPER_TASK=t; PAPER_DATE=activeDate(); PAPER=preset||null;
  if(PAPER) PAPER.date=PAPER_DATE;
  openSheet(`${t.id} · 计算练习${PAPER_DATE!==TODAY()?'（补录 '+cnDate(PAPER_DATE)+'）':''}`, `
    <div class="card">
      <h3>${esc(t.calcText)}</h3>
      <p class="hint">知识点：${esc(calcName(t.calcTag))} · ${calcIsNew(t)?'新学（建议先看下面讲解再做题）':'保温复习'} ｜ ${esc(t.calcCount)}${(t.calcTag==='mixed'||t.calcTag==='decmix')?' ｜ 保温题会从本阶段已学知识点里随机抽':''}</p>
      ${PAPER&&PAPER.fixedTag?`<p class="hint">✏️ 专项练习：<b>${esc(calcName(PAPER.fixedTag))}</b>。本套及后面「换一组」都只出这个知识点，适合给忘了的旧知识加练。</p>`:''}
      ${PAPER_DATE!==TODAY()?`<p class="hint">⏪ 补录模式：这套练习和产生的错题都会记到 <b>${esc(cnDate(PAPER_DATE))}</b>。</p>`:''}
      <details class="learn-details" open><summary>📖 先学再练：${esc(calcName(t.calcTag))} 怎么算 · 例题 · 易错点</summary>${calcGuideHTML(t.calcTag,t)}</details>
      <div class="btn-row">
        <label class="field" style="flex:1;min-width:130px"><span>口算</span><input type="number" id="paperOral" min="0" max="60" value="${S.settings.oralCount}"></label>
        <label class="field" style="flex:1;min-width:130px"><span>笔算</span><input type="number" id="paperWritten" min="0" max="60" value="${S.settings.writtenCount}"></label>
      </div>
      <div class="btn-row"><button class="btn" data-action="gen-paper">生成题目</button></div>
    </div>
    <div id="paperBox"></div>
    <div id="calcHistory"></div>`);
  renderPaper(); renderCalcHistory(t.id);
}
function renderPaper(){
  const box=$('#paperBox'); if(!box) return;
  if(!PAPER){ box.innerHTML='<div class="card"><p class="hint">点上面「生成题目」开始。系统按本任务知识点自动出口算 + 笔算，提交后自动判分。</p></div>'; return; }
  const groups=['口算','笔算'];
  box.innerHTML=`<div class="card"><h3>本套 ${PAPER.items.length} 题 · ${esc(D.calcTagNames[PAPER.tag]||PAPER.tag)}</h3>
    ${groups.map(g=>{
      const arr=PAPER.items.filter(x=>x.kind===g); if(!arr.length) return '';
      return `<div class="q-group-title">${g}（${arr.length} 题）</div>`+arr.map(q=>{
        const i=PAPER.items.indexOf(q);
        return `<div class="q-item" id="q-${i}"><span class="qn">${i+1}</span><span class="qs">${esc(q.stem)}</span>${q.review?'<span class="q-tag">↺ 保温</span>':''}<input type="text" inputmode="decimal" data-qi="${i}" value="${esc(q.given||'')}" ${PAPER.submitted?'disabled':''}><span class="mark">${PAPER.submitted?(q.ok?'✅':'❌'):''}</span></div>`
          + (PAPER.submitted&&!q.ok?paperWrongHTML(q):'');
      }).join('');
    }).join('')}
    <div id="paperResult"></div>
    ${!PAPER.submitted?'<div class="btn-row"><button class="btn" data-action="submit-paper">提交判分</button></div>'
      :`<div class="btn-row"><button class="btn" data-action="regen-paper">再练一套（同知识点）</button><button class="btn ghost" data-action="gen-paper">换一组</button></div>`}
  </div>`;
  if(PAPER.submitted){
    const rate=PAPER.rate;
    $('#paperResult').innerHTML=`<div class="result-box ${rate>=S.settings.calcThreshold?'':'bad'}">本次正确率 <b>${rate}%</b>（${PAPER.correct}/${PAPER.items.length}）｜ 过关线 ${S.settings.calcThreshold}%${PAPER.wrongN?` ｜ ${PAPER.wrongN} 道错题已自动录入错题本`:''}</div>`
      + (PAPER.wrongN?`<p class="reason-tip">✎ 趁现在还记得，给每道错题选一下错因（默认已按题型填好，改一下更准），选完自动存进错题本；之后也能在错题本里改。
        <button class="btn small ghost" data-action="jump-first-wrong">↑ 去逐题选错因</button></p>`:'');
  }
}
/* 每道错题下方：正确答案 + 当场选错因 */
function paperWrongHTML(q){
  const m=(S.mistakes||[]).find(x=>x.id===q.mistakeId);
  return `<div class="q-wrong">
    <div class="q-ans">孩子答案：<b class="bad">${esc(q.given||'（未填）')}</b> ｜ 正确答案：<b class="good">${esc(q.ans)}</b></div>
    ${reasonBarHTML(m)}
  </div>`;
}
function renderCalcHistory(taskId){
  const el=$('#calcHistory'); if(!el) return;
  const list=S.calcSessions.filter(x=>x.taskId===taskId).slice(-5).reverse();
  el.innerHTML=list.length?`<div class="card"><h3>本任务最近练习</h3>${list.map(x=>`<div class="info-row"><div class="k">${esc(x.at.slice(5,10))}</div><div class="v">${esc(D.calcTagNames[x.tag]||x.tag)} · ${x.total} 题 · 正确率 <b>${x.rate}%</b></div></div>`).join('')}</div>`:'';
}
function genPaper(fixedTag){
  const o=clamp(parseInt($('#paperOral').value,10)||0,0,60), w=clamp(parseInt($('#paperWritten').value,10)||0,0,60);
  if(o+w===0){ toast('至少生成 1 道题'); return; }
  PAPER=makePaper(PAPER_TASK,o,w,fixedTag); PAPER.submitted=false; PAPER.date=PAPER_DATE||activeDate();
  renderPaper(); $('#paperBox').scrollIntoView({behavior:'smooth',block:'start'});
}
function submitPaper(){
  if(!PAPER||PAPER.submitted) return;
  let correct=0,wrongN=0;
  PAPER.items.forEach((q,i)=>{
    const el=document.querySelector(`[data-qi="${i}"]`);
    q.given=el?el.value.trim():'';
    q.ok=isRight(q.given,q.ans);
    if(q.ok) correct++; else{
      wrongN++;
      const m=addMistake({taskId:PAPER_TASK.id,stage:PAPER_TASK.stage,tag:D.calcTagNames[q.tag]||q.tag,type:'calc',
        date:PAPER.date||activeDate(),
        question:q.stem+' （'+q.kind+'）',childAnswer:q.given||'（未填）',correctAnswer:q.ans,reason:'计算失误'});
      q.mistakeId=m.id;
    }
  });
  PAPER.submitted=true; PAPER.correct=correct; PAPER.rate=Math.round(correct/PAPER.items.length*100); PAPER.wrongN=wrongN;
  /* 逐知识点留痕：保温题也要记，下次才能算「这个知识点多久没练、上次正确率多少」 */
  const byTag={};
  PAPER.items.forEach(q=>{
    const k=calcTagKey(q.tag)||'mixed';
    if(!byTag[k]) byTag[k]={tag:k,total:0,correct:0,review:!!q.review};
    byTag[k].total++; if(q.ok) byTag[k].correct++;
  });
  const tags=Object.keys(byTag).map(k=>Object.assign(byTag[k],
    {rate:Math.round(byTag[k].correct/Math.max(1,byTag[k].total)*100)}));
  S.calcSessions.push({id:uid(),taskId:PAPER_TASK.id,at:PAPER.date||activeDate(),tag:PAPER.tag,tags:tags,total:PAPER.items.length,correct:correct,rate:PAPER.rate});
  save(); renderPaper(); renderCalcHistory(PAPER_TASK.id); renderAll();
  toast(PAPER.rate>=S.settings.calcThreshold?'✓ 计算达标':'继续练，达标后才能标记完成');
}

/* 应用题 */
function openWord(id){
  const t=TASKMAP[id]||currentTask(); if(!t) return;
  WORD={taskId:t.id,date:activeDate(),imageKey:'',text:'',childAnswer:'',correctAnswer:''};
  openSheet(`${t.id} · 应用题${WORD.date!==TODAY()?'（补录 '+cnDate(WORD.date)+'）':''}`, `
    <div class="card"><h3>本任务专题：${esc(t.topicTag)}</h3>
      ${WORD.date!==TODAY()?`<p class="hint">⏪ 补录模式：下面录入的题和错题都会记到 <b>${esc(cnDate(WORD.date))}</b>。</p>`:''}
      <div class="info-row"><div class="v">${esc(t.topic)}</div></div>
      ${guideHTML(t.topicTag)}
      <div class="btn-row"><button class="btn ghost" data-action="open-inbox">📥 随手录题（不绑定本任务，自动归专题）</button></div>
    </div>
    <div class="card">
      <h3>录入一道题</h3>
      <div class="btn-row">
        <button class="btn ghost" data-action="word-photo">📷 拍照 / 选图</button>
        <button class="btn ghost" data-action="word-ocr">文字识别（需联网）</button>
      </div>
      <input type="file" id="wordFile" accept="image/*" hidden>
      <div id="wordImg"></div>
      <label class="lbl">题目文字（可拍照识别，也可直接输入 / 粘贴）</label>
      <textarea id="wordText" placeholder="例如：每人分 5 颗多 2 颗，每人分 7 颗少 6 颗，求人数。"></textarea>
      <label class="lbl">孩子的答案</label><input type="text" id="wordChild" placeholder="填孩子写的答案">
      <label class="lbl">正确答案</label><input type="text" id="wordCorrect" placeholder="填正确答案，供错题本留存">
      <div class="btn-row">
        <button class="btn" data-action="word-verdict" data-v="correct">✓ 家长判定：正确</button>
        <button class="btn amber" data-action="word-verdict" data-v="wrong">✕ 家长判定：错误</button>
      </div>
      <p class="hint">判错的题自动进错题本，保留原图 + 文字，并自动打上阶段、题型标签、错误日期；<b>判完可在下面当场选错因</b>。</p>
    </div>
    <div id="wordReason"></div>
    <div id="wordList"></div>`);
  renderWordList(t.id);
}
function renderWordList(taskId){
  const el=$('#wordList'); if(!el) return;
  const list=S.wordItems.filter(x=>x.taskId===taskId).slice().reverse();
  el.innerHTML=list.length?`<div class="card"><h3>本任务已录 ${list.length} 题</h3>${list.map(x=>{
    const m=x.mistakeId?(S.mistakes||[]).find(y=>y.id===x.mistakeId):null;
    return `<div class="info-row"><div class="k">${x.verdict==='correct'?'✓ 对':'✕ 错'}</div><div class="v">${esc(x.text||'（见图片）')}<small>${esc(x.at)} ${x.imageKey?'· 含图片':''}</small></div></div>`
      + (m?reasonBarHTML(m):'');
  }).join('')}</div>`:'';
}
async function handlePhoto(file){
  if(!file) return;
  const c=uploadCtx();
  try{
    const data=await compress(file), key='img_'+uid();
    await IMG.put(key,data); c.state.imageKey=key;
    const box=$(c.imgSel); if(box) box.innerHTML=`<img class="thumb" src="${data}" alt="题目图片">`;
    if(c.isInbox) updateGuess();
    toast('图片已保存到本机');
  }catch(e){ toast('图片读取失败，请改用手动输入文字'); }
}
async function runOCR(){
  const c=uploadCtx(), fEl=$(c.fileSel), f=fEl&&fEl.files[0];
  if(!f){ toast('请先拍照或选择图片'); return; }
  toast('正在加载识别组件，首次约需下载 10MB…');
  try{
    if(!window.Tesseract){
      await new Promise((res,rej)=>{ const s=document.createElement('script');
        s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
        s.onload=res; s.onerror=()=>rej(new Error('load-fail')); document.head.appendChild(s); });
    }
    const r=await window.Tesseract.recognize(f,'chi_sim+eng');
    const txt=(r.data&&r.data.text||'').trim();
    if(!txt){ toast('没识别出文字，请手动输入'); return; }
    const box=$(c.textSel); if(box) box.value=txt;
    if(c.isInbox) updateGuess();
    toast('识别完成，请核对后修改');
  }catch(e){ toast('当前设备离线或不支持识别，请手动输入文字（图片仍会保留）'); }
}
function saveWord(verdict){
  const t=TASKMAP[WORD.taskId]; if(!t) return;
  const text=$('#wordText').value.trim(), child=$('#wordChild').value.trim(), correct=$('#wordCorrect').value.trim();
  if(!text&&!WORD.imageKey){ toast('请先填题目文字或上传图片'); return; }
  const at=WORD.date||activeDate();
  let newM=null;
  if(verdict==='wrong') newM=addMistake({taskId:t.id,stage:t.stage,tag:t.topicTag,type:'word',date:at,
    question:text,imageKey:WORD.imageKey,childAnswer:child,correctAnswer:correct,reason:'思路错误'});
  S.wordItems.push({id:uid(),taskId:t.id,at:at,text:text,imageKey:WORD.imageKey,
    childAnswer:child,correctAnswer:correct,verdict:verdict,mistakeId:newM?newM.id:''});
  save();
  WORD={taskId:t.id,date:at,imageKey:'',text:'',childAnswer:'',correctAnswer:''};
  $('#wordText').value=''; $('#wordChild').value=''; $('#wordCorrect').value=''; $('#wordImg').innerHTML=''; $('#wordFile').value='';
  const rb=$('#wordReason');
  if(rb){
    rb.innerHTML=newM?`<div class="card reason-new"><h3>刚记下的错题 · 当场选一下错因</h3>
      <div class="wq">${esc(text||'（题目见图片）')}</div>
      <div class="q-ans">孩子答案：<b class="bad">${esc(child||'—')}</b> ｜ 正确答案：<b class="good">${esc(correct||'—')}</b></div>
      ${reasonBarHTML(newM)}
      <p class="hint">选完自动存进错题本，之后再改也可以。继续录下一题即可。</p></div>`:'';
    if(newM&&rb.scrollIntoView) rb.scrollIntoView({behavior:'smooth',block:'center'});
  }
  renderWordList(t.id); renderAll();
  toast(verdict==='wrong'?'已判错并录入错题本，顺手选一下错因':'✓ 记录完成');
}

/* ---------------- 随手录题：不绑定任务，自动判题型并归入专题 ---------------- */
const TOPIC_LIST = ()=>Object.keys(D.keyPoints);
function openInbox(){
  INBOX={imageKey:'',guess:null};
  openSheet('随手录题 · 自动归专题', `
    <div class="card">
      <h3>录一道题，不用管它是哪类</h3>
      <p class="hint">日常做过的、看到的好题都能随手录。工作台按题目里的特征词判断该归到哪个专题，判错了在下面改一下就行。<b>不绑定今天的任务，也不会影响任务达标。</b>补录昨天做过的题，把下面日期改成昨天即可。</p>
      <label class="lbl">做题 / 录入日期（补录旧题时改这里）</label>
      <input type="date" id="inboxDate" value="${activeDate()}">
      <div class="btn-row">
        <button class="btn ghost" data-action="inbox-photo">📷 拍照 / 选图</button>
        <button class="btn ghost" data-action="word-ocr">文字识别（需联网）</button>
      </div>
      <input type="file" id="inboxFile" accept="image/*" hidden>
      <div id="inboxImg"></div>
      <label class="lbl">题目文字（拍照识别，或直接输入 / 粘贴）</label>
      <textarea id="inboxText" placeholder="例如：每人分 5 颗多 2 颗，每人分 7 颗少 6 颗，求人数。"></textarea>
      <div id="inboxGuess"></div>
      <label class="lbl">归到哪个专题（系统判断完可改）</label>
      <select id="inboxTag">${TOPIC_LIST().map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>
      <label class="lbl">这道题从哪来</label>
      <select id="inboxSource">${['日常练习','试卷 / 作业','看到的好题','学习机题目','其他'].map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select>
      <label class="lbl">孩子的答案（可不填）</label><input type="text" id="inboxChild" placeholder="孩子写的答案">
      <label class="lbl">正确答案（可不填，给孩子核对用）</label><input type="text" id="inboxCorrect" placeholder="例如：7 人，43 颗糖">
      <label class="lbl">备注（可不填）</label><input type="text" id="inboxNote" placeholder="例如：两次分配的差算反了">
      <label class="switch"><input type="checkbox" id="inboxWrong"><span>这道题做错了，同时录入错题本</span></label>
      <div id="inboxReasonWrap" class="inbox-reason hidden">
        <label class="lbl">这道题错在哪（现在选一下，省得回头再翻）</label>
        <select id="inboxReason">${D.reasons.map(r=>`<option value="${esc(r)}" ${r==='思路错误'?'selected':''}>${esc(r)}</option>`).join('')}</select>
      </div>
      <div class="btn-row"><button class="btn" data-action="inbox-save">✓ 保存并归入专题</button></div>
    </div>
    <div class="card"><h3>存进去之后会怎样</h3>
      <p class="hint">题会进「专题题库」，学到对应专题时，出现在「专题讲解」的例题下面；答案默认藏起来，点「答案」才展开。随时能在专题题库里改判专题或删掉。</p>
    </div>`);
  updateGuess();
}
function updateGuess(){
  const box=$('#inboxGuess'); if(!box) return;
  const txt=$('#inboxText')?$('#inboxText').value:'';
  const r=window.classifyTopic?window.classifyTopic(txt)
    :{tag:'综合',confidence:'无',hits:[],alternatives:[],needConfirm:true,empty:true};
  INBOX.guess=r;
  const sel=$('#inboxTag'); if(sel) sel.value=r.tag;
  const low=r.confidence==='无'||r.confidence==='较低';
  box.innerHTML=`<div class="guess-box">
    <div class="g-line"><span>系统判断：</span><span class="g-tag">${esc(r.tag)}</span>
      <span class="g-conf ${low?'low':''}">把握${esc(r.confidence)}</span></div>
    ${r.empty?'<div class="g-note">把题目文字填进来，或点上面的「文字识别」，我就开始判断。</div>'
      :(r.hits&&r.hits.length?`<div class="g-hits">依据题目里出现的：${esc(r.hits.join('、'))}</div>`
        :'<div class="g-hits">没找到明显的题型特征词。</div>')}
    ${(r.alternatives&&r.alternatives.length)?`<div class="alt-row"><span class="g-note">也可能是：</span>${r.alternatives.map(a=>`<button class="alt-btn" data-action="pick-topic" data-id="${esc(a.tag)}">${esc(a.tag)}</button>`).join('')}</div>`:''}
    <div class="g-note">这是按题面特征词判断的，不是真能读懂题意；判得不对，在下面「归到哪个专题」里改一下，我会照你选的存。</div>
  </div>`;
}
function saveInbox(){
  const text=$('#inboxText')?$('#inboxText').value.trim():'';
  if(!text&&!INBOX.imageKey){ toast('请先填题目文字或上传图片'); return; }
  const tag=$('#inboxTag')?$('#inboxTag').value:'综合';
  const at=$('#inboxDate')?($('#inboxDate').value||activeDate()):activeDate();
  const g=INBOX.guess||{};
  const item={ id:uid(), at:at, tag:tag, text:text, imageKey:INBOX.imageKey,
    childAnswer:$('#inboxChild').value.trim(), correctAnswer:$('#inboxCorrect').value.trim(),
    note:$('#inboxNote').value.trim(), source:$('#inboxSource')?$('#inboxSource').value:'随手录入',
    auto:!!(text&&g.tag===tag&&!g.empty), confidence:g.confidence||'无' };
  S.library.push(item);
  if($('#inboxWrong')&&$('#inboxWrong').checked){
    const rs=$('#inboxReason');
    addMistake({taskId:'',stage:'随手录入',tag:tag,topicTag:tag,type:'word',source:'随手录入',date:at,
      question:text,imageKey:INBOX.imageKey,childAnswer:item.childAnswer,correctAnswer:item.correctAnswer,
      reason:rs?rs.value:'思路错误',note:item.note});
  }
  save(); closeSheet(); LIBFILTER.tag=tag; renderAll(); goPage('library');
  toast('✓ 已归入「'+tag+'」专题');
}

/* ---------------- 批量附件：整份错题归档一次上传 ----------------
   附件文件本体存 IndexedDB（跟题目照片一样，只在本设备）；
   文件名 / 专题 / 上传日期 / 关联错题等文字信息存在 S.library，会随同步走。 */
let ATTACH={file:null,dataURL:''};
const ATT_MAX=8*1024*1024;             // 单份附件上限 8MB
const ATT_URL={};                        // dataURL -> blobURL 缓存，避免反复创建
function openAttachSheet(){
  ATTACH={file:null,dataURL:''};
  openSheet('上传附件 · 整份错题归档', `
    <div class="card">
      <h3>一次上传一整份错题</h3>
      <p class="hint">试卷、错题合集、PDF、Word、图片都行。选好专题后存进「专题题库」，也可以同时放进错题本，按第 1 / 2 / 4 周的周末排重做。<b>不绑定当天任务，也不影响任务达标。</b></p>
      <div class="btn-row"><button class="btn ghost" data-action="attach-pick">📎 选择附件</button></div>
      <input type="file" id="attachFile" hidden>
      <div id="attachInfo" class="attach-info">还没选文件</div>
      <label class="lbl">归到哪个专题</label>
      <select id="attachTag"><option value="">— 请选择专题 —</option>${TOPIC_LIST().map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>
      <label class="lbl">上传 / 做题日期（补录旧卷子时改这里）</label>
      <input type="date" id="attachDate" value="${activeDate()}">
      <label class="lbl">这份附件里有几道题（填 1 就整份当一题）</label>
      <input type="number" id="attachCount" min="1" max="30" value="1">
      <label class="lbl">备注（可不填）</label>
      <input type="text" id="attachNote" placeholder="例如：三下第一单元测验卷，第 3、7 题错得多">
      <label class="switch"><input type="checkbox" id="attachToWrong" checked><span>同时加入错题本（按第 1/2/4 周周末重做）</span></label>
      <div id="attachReasonWrap">
        <label class="lbl">这批题主要错在哪</label>
        <select id="attachReason">${D.reasons.map(r=>`<option value="${esc(r)}" ${r==='思路错误'?'selected':''}>${esc(r)}</option>`).join('')}</select>
        <p class="hint">多道题按同一节奏排，周末集中重做；每题走第 1 / 2 / 4 周、连对 2 次移出的规则。</p>
      </div>
      <div class="btn-row"><button class="btn" data-action="attach-save">✓ 保存进专题题库</button></div>
      <p class="hint">📌 附件文件本身只存在<b>上传时用的这台设备</b>（和题目照片一样，不跨设备同步）；文件名、专题、上传日期、关联错题会同步到手机和电脑。</p>
    </div>`);
}
async function attachFilePicked(file){
  if(!file) return;
  if(file.size>ATT_MAX){ toast('文件超过 8MB，请压缩或拆成几份再传'); return; }
  let data;
  try{ data=await new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=()=>rej(r.error); r.readAsDataURL(file); }); }
  catch(e){ toast('读取文件失败，请换一个文件'); return; }
  ATTACH={file:file,dataURL:data};
  const info=$('#attachInfo');
  if(info) info.innerHTML=`<b>📎 ${esc(file.name)}</b><small>${(file.size/1024).toFixed(0)} KB ｜ ${esc(file.type||'未知格式')}</small>`;
}
function attachLabel(name,type){
  const t=String(type||''), n=String(name||'');
  if(t.indexOf('image/')===0 || /\.(png|jpe?g|gif|webp)$/i.test(n)) return '🖼 图片';
  if(t.indexOf('pdf')>=0 || /\.pdf$/i.test(n)) return '📄 PDF';
  if(/word|docx?/i.test(t) || /\.docx?$/i.test(n)) return '📝 Word';
  return '📎 附件';
}
/* 附件展示槽：先放占位，稍后由 hydrateAttachments 异步填出「打开/下载」 */
function attachHTML(m){
  if(!m||!m.fileKey) return '';
  return `<div class="att-slot" data-file-key="${esc(m.fileKey)}" data-file-name="${esc(m.fileName||'附件')}" data-file-type="${esc(m.fileType||'')}" data-file-label="${esc(attachLabel(m.fileName,m.fileType))}"></div>`;
}
function attBlobURL(key,src){
  if(ATT_URL[key]) return ATT_URL[key];
  try{
    if(!/^data:/.test(src)||!window.atob||!window.Blob||!URL.createObjectURL) return src;
    const comma=src.indexOf(','), head=src.slice(0,comma), b64=src.slice(comma+1);
    const mime=(head.match(/data:([^;]+)/)||[])[1]||'application/octet-stream';
    const bin=atob(b64), arr=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    const u=URL.createObjectURL(new Blob([arr],{type:mime}));
    ATT_URL[key]=u; return u;
  }catch(e){ return src; }
}
async function hydrateAttachments(root){
  const slots=(root||document).querySelectorAll('[data-file-key]');
  for(const s of slots){
    if(s.dataset.attLoaded==='1') continue;
    const key=s.dataset.fileKey, name=s.dataset.fileName||'附件', type=s.dataset.fileType||'', label=s.dataset.fileLabel||'📎 附件';
    const src=await IMG.get(key);
    if(!src){ s.innerHTML=`<div class="att-missing">${esc(label)} ${esc(name)}<small>文件在上传的那台设备上，本设备打不开（文字记录已同步）</small></div>`; s.dataset.attLoaded='1'; continue; }
    const isImg=type.indexOf('image/')===0 || /^data:image\//.test(src);
    const url=attBlobURL(key,src);
    s.innerHTML=`<div class="att-file">
      ${isImg?`<img class="thumb" src="${esc(src)}" alt="${esc(name)}">`:''}
      <div class="att-meta"><b>${esc(label)} ${esc(name)}</b>
        <div class="btn-row">
          <a class="btn small ghost" href="${esc(url)}" target="_blank" rel="noopener">👁 打开</a>
          <a class="btn small ghost" href="${esc(url)}" download="${esc(name)}">⬇ 下载</a>
        </div></div></div>`;
    s.dataset.attLoaded='1';
  }
}
async function saveAttach(){
  if(!ATTACH.file||!ATTACH.dataURL){ toast('请先选择附件'); return; }
  const tag=$('#attachTag')?$('#attachTag').value:'';
  if(!tag){ toast('请先选择这份附件属于哪个专题'); return; }
  const at=$('#attachDate')?($('#attachDate').value||TODAY()):TODAY();
  const n=Math.max(1,Math.min(30,parseInt($('#attachCount')?$('#attachCount').value:'1',10)||1));
  const note=$('#attachNote')?$('#attachNote').value.trim():'';
  const toWrong=!!($('#attachToWrong')&&$('#attachToWrong').checked);
  const reason=$('#attachReason')?$('#attachReason').value:'思路错误';
  const f=ATTACH.file, id=uid(), key='att:'+id;
  try{ await IMG.put(key,ATTACH.dataURL); }
  catch(e){ toast((e&&e.message)||'附件保存失败'); return; }
  const fileName=f.name||'附件', fileType=f.type||'', fileSize=f.size||0;
  S.library.push({ id, at, tag, kind:'file',
    text:`📎 附件《${fileName}》（共 ${n} 题，打开文件作答）`,
    fileName, fileType, fileSize, fileKey:key, questionCount:n,
    childAnswer:'', correctAnswer:'', note, source:'批量附件', auto:false, confidence:'无' });
  if(toWrong){
    for(let i=0;i<n;i++){
      const label=n>1?`附件《${fileName}》第 ${i+1} 题（打开文件作答）`:`附件《${fileName}》（打开文件作答）`;
      const m=addMistake({taskId:'',stage:'批量附件',tag,topicTag:tag,type:'word',source:'批量附件',
        question:label, fileKey:key, fileName, fileType,
        childAnswer:'', correctAnswer:'', reason, note });
      const base=addDays(at,i);                 // 多题错开：第 i 题整体后移 i 天
      m.date=at; m.cycleStart=base; m.reviews=mkReviews(base);
    }
  }
  save(); closeSheet(); LIBFILTER.tag=tag; renderAll(); goPage('library');
  toast(toWrong?`✓ 已存进「${tag}」，并加入错题本 ${n} 题`:`✓ 已存进「${tag}」专题题库`);
}
function attachCardHTML(x){
  return `<div class="lib-card att-card">
    <div class="lib-meta">${esc(x.at)} ｜ ${esc(x.tag)} ｜ 📎 批量附件 ｜ ${esc(x.questionCount||1)} 题</div>
    <div class="lib-q">${esc(x.fileName||'附件')} <small>${((x.fileSize||0)/1024).toFixed(0)} KB</small></div>
    ${attachHTML(x)}
    ${x.note?`<div class="lib-q"><small>备注：${esc(x.note)}</small></div>`:''}
    <div class="btn-row"><button class="btn small ghost" data-action="lib-delete" data-id="${esc(x.id)}">删除</button></div>
    <div class="lib-foot"><span style="font-size:12px;color:var(--faint)">改判专题：</span>
      <select class="lib-retag" data-id="${esc(x.id)}">${TOPIC_LIST().map(t=>`<option value="${esc(t)}" ${x.tag===t?'selected':''}>${esc(t)}</option>`).join('')}</select>
    </div>
  </div>`;
}
function renderLibrary(){
  const dir=$('#libraryDir'); if(!dir) return;
  const all=S.library||[], tags=TOPIC_LIST(), counts={};
  all.forEach(x=>{ counts[x.tag]=(counts[x.tag]||0)+1; });
  const extra=[...new Set(all.map(x=>x.tag))].filter(t=>tags.indexOf(t)<0);
  const dirTags=tags.filter(t=>counts[t]).concat(extra);
  const selTag=$('#libFilterTag');
  if(selTag){
    selTag.innerHTML='<option value="">全部专题</option>'+tags.map(t=>`<option value="${esc(t)}">${esc(t)}${counts[t]?'（'+counts[t]+'）':''}</option>`).join('');
    selTag.value=LIBFILTER.tag||'';
  }
  const kwEl=$('#libFilterKw'); if(kwEl&&kwEl.value!==LIBFILTER.kw) kwEl.value=LIBFILTER.kw;
  dir.innerHTML=dirTags.length?`<div class="lib-dir">`+
    `<button data-action="lib-filter" data-id="" class="${LIBFILTER.tag?'':'on'}">全部 ${all.length} 题</button>`+
    dirTags.map(t=>`<button data-action="lib-filter" data-id="${esc(t)}" class="${LIBFILTER.tag===t?'on':''}">${esc(t)} ${counts[t]||0}</button>`).join('')+`</div>`
    :'<p class="hint">还没有录入的题目。点上面「随手录一道题」开始，题会自动归到对应专题。</p>';
  const kw=(LIBFILTER.kw||'').trim();
  const list=all.filter(x=>(!LIBFILTER.tag||x.tag===LIBFILTER.tag)&&
    (!kw||(x.text||'').indexOf(kw)>=0||(x.note||'').indexOf(kw)>=0||(x.fileName||'').indexOf(kw)>=0)).slice().reverse();
  $('#librarySummary').innerHTML=`<span>累计录入 <b>${all.length}</b></span><span>有题的专题 <b>${dirTags.length}</b></span><span>当前显示 <b>${list.length}</b></span>`;
  const box=$('#libraryList');
  if(!list.length){ box.innerHTML='<div class="card"><p class="hint">没有符合条件的题目。</p></div>'; return; }
  box.innerHTML=list.map(x=>x.kind==='file'?attachCardHTML(x):`<div class="lib-card">
    <div class="lib-meta">${esc(x.at)} ｜ ${esc(x.tag)} ｜ ${esc(x.source||'随手录入')} ｜ ${x.auto?'系统判别 · 把握'+esc(x.confidence||'—'):'家长指定专题'}</div>
    <div class="lib-q">${esc(x.text||'（题目见图片）')}</div>
    ${x.imageKey?`<div data-img-key="${esc(x.imageKey)}"></div>`:''}
    <div class="btn-row">
      <button class="btn small ghost" data-action="lib-answer" data-id="${esc(x.id)}">👁 答案</button>
      <button class="btn small ghost" data-action="lib-delete" data-id="${esc(x.id)}">删除</button>
    </div>
    <div class="lib-ans hidden"><b>答案：${esc(x.correctAnswer||'（未录入）')}</b>
      ${x.childAnswer?`<div>孩子答案：${esc(x.childAnswer)}</div>`:''}
      ${x.note?`<div>备注：${esc(x.note)}</div>`:''}</div>
    <div class="lib-foot"><span style="font-size:12px;color:var(--faint)">改判专题：</span>
      <select class="lib-retag" data-id="${esc(x.id)}">${tags.map(t=>`<option value="${esc(t)}" ${x.tag===t?'selected':''}>${esc(t)}</option>`).join('')}</select>
    </div>
  </div>`).join('');
  hydrateImages(box);
  hydrateAttachments(box);
}
function libAnswer(el){
  const host=el.closest('.lib-card')||el.closest('.ex-card');
  const box=host?host.querySelector('.lib-ans'):null; if(!box) return;
  box.classList.toggle('hidden');
  el.textContent=box.classList.contains('hidden')?'👁 答案':'收起答案';
}

/* ---------------- 举一反三：本机变式题库 + 可选联网 AI ---------------- */
async function aiRequest(tag,question,correctAnswer,n){
  const s=S.settings;
  if(!s.aiEndpoint||!s.aiKey) return null;
  const ctrl=(typeof AbortController!=='undefined')?new AbortController():null;
  const timer=setTimeout(()=>{ if(ctrl) ctrl.abort(); },15000);
  try{
    const sys='你是小学数学（三到四年级、浅奥难度）出题老师。只输出严格 JSON 数组，不要解释文字、不要 Markdown 代码块。每个元素形如 {"q":"题目","ans":"最终答案","sol":["解题步骤1","解题步骤2"]}。';
    const usr='下面这道错题属于「'+tag+'」专题。请仿照它的题型与难度，出 '+n+' 道「换数字、换情境但解法相同」的新题，条件自洽、数据算得通、答案必须准确。\n错题原文：'+(question||'（无文字）')+'\n参考答案：'+(correctAnswer||'（未录入）')+'\n只输出 JSON 数组。';
    const opt={method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+s.aiKey},
      body:JSON.stringify({model:s.aiModel||'gpt-4o-mini',messages:[{role:'system',content:sys},{role:'user',content:usr}],temperature:0.7})};
    if(ctrl) opt.signal=ctrl.signal;
    const res=await fetch(s.aiEndpoint,opt);
    clearTimeout(timer);
    if(!res.ok) throw new Error('http-'+res.status);
    const data=await res.json();
    let txt=(data.choices&&data.choices[0]&&data.choices[0].message&&data.choices[0].message.content)||'';
    txt=String(txt).replace(/^```(?:json)?\s*/i,'').replace(/```\s*$/,'').trim();
    const arr=JSON.parse(txt);
    if(!Array.isArray(arr)) throw new Error('not-array');
    const out=arr.filter(x=>x&&x.q).slice(0,n).map(x=>({q:String(x.q),ans:String(x.ans==null?'':x.ans),
      sol:Array.isArray(x.sol)?x.sol.map(String):[],source:'ai',label:'AI 生成 · 请家长核对'}));
    return out.length?out:null;
  }catch(e){ clearTimeout(timer); return null; }
}
function aiVariants(tag,question,correctAnswer,n){
  const s=S.settings;
  if(!s.aiEnabled||!s.aiEndpoint||!s.aiKey) return null;
  return aiRequest(tag,question,correctAnswer,n);
}
async function testAI(){
  const s=S.settings;
  if(!s.aiEndpoint||!s.aiKey){ toast('请先填接口地址和 API Key'); return; }
  toast('正在测试联网出题…');
  const r=await aiRequest('综合','1 + 1 = ?','2',1);
  toast(r?'✓ 连接成功，可以联网出题了':'没连上（地址 / 密钥 / 浏览器跨域都可能），本机题库仍可正常用');
}
async function openVariants(id,replace){
  const m=S.mistakes.find(x=>x.id===id); if(!m) return;
  const tag=topicTagOf(m);
  if(replace) refreshSheet('举一反三 · '+tag,'<div class="card"><p class="hint">正在换一组新题…</p></div>');
  else openSheet('举一反三 · '+tag,'<div class="card"><p class="hint">正在准备同类型的新题…</p></div>');
  let items=null, mode='local';
  if(S.settings.aiEnabled&&S.settings.aiEndpoint&&S.settings.aiKey){
    items=await aiVariants(tag,m.question,m.correctAnswer,3);
    if(items&&items.length) mode='ai';
  }
  if(!items||!items.length) items=window.makeVariants?window.makeVariants(tag,3,GUIDE[tag]):[];
  VARSTATE={tag:tag,mistakeId:id,items:items,mode:mode};
  if(!sheetOpen()) return;
  refreshSheet('举一反三 · '+tag,variantsHTML(m,tag,items,mode));
}
function variantsHTML(m,tag,items,mode){
  const aiOn=S.settings.aiEnabled&&S.settings.aiEndpoint&&S.settings.aiKey;
  const brief=(m.question||'（见图片）').slice(0,90);
  return `<div class="card">
    <h3>同类型换着练 · ${esc(tag)}</h3>
    <span class="mode-pill ${mode==='ai'?'ai':''}">${mode==='ai'?'联网 AI 出题':'本机变式题库 · 离线可用'}</span>
    <p class="hint" style="margin-top:9px">原题（${esc(m.date)}）：${esc(brief)}${(m.question||'').length>90?'…':''}</p>
    <p class="hint">${mode==='ai'?'AI 生成的题目和答案请家长先核对一遍。':'题目按同一题型重新换数字生成，答案由程序现算。'}答案默认藏起来，做完再点「答案」。</p>
  </div>`+
  items.map((it,i)=>`<div class="var-card">
    <div class="var-head"><b>变式 ${i+1}</b><span class="pill">${esc(it.label||'')}</span></div>
    <div class="var-q">${esc(it.q)}</div>
    <div class="btn-row"><button class="btn small ghost" data-action="var-answer">👁 答案</button></div>
    <div class="var-ans hidden"><b>答案：${esc(it.ans)}</b>
      ${(it.sol&&it.sol.length)?`<ol>${it.sol.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:''}
      <div class="var-note">${it.source==='ai'?'⚠ AI 生成，请家长核对后再给孩子看。'
        :(it.source==='example'?'这道来自该专题的典型例题，答案是人工核对过的。'
        :(it.source==='none'?'这个专题暂无自动变式模板，去「专题讲解」里挑一道例题重做。':'答案由程序按题中数字算出。'))}</div>
    </div>
  </div>`).join('')+
  `<div class="card"><div class="btn-row">
    <button class="btn" data-action="var-again" data-id="${esc(m.id)}">🔄 再来一组</button>
    <button class="btn ghost" data-action="view-wrong" data-id="${esc(m.id)}">← 返回原题详情</button>
  </div>
  <p class="hint">${aiOn?'当前优先联网出题，联网失败会自动退回本机题库。':'想用 AI 联网出题：到「家长设置 → 举一反三」开启并填接口信息；不配也一直能用本机题库。'}</p></div>`;
}
function varAnswer(el){
  const card=el.closest('.var-card'); if(!card) return;
  const box=card.querySelector('.var-ans'); if(!box) return;
  box.classList.toggle('hidden');
  el.textContent=box.classList.contains('hidden')?'👁 答案':'收起答案';
}

/* 任务详情 / 错题编辑 */
function openTaskDetail(id){
  const t=TASKMAP[id]; if(!t) return;
  const cur=currentTask();
  openSheet(`${t.id} · 任务详情`, taskCardHTML(t,cur&&cur.id===t.id)+
    (S.settings.allowSkip&&!S.completed[t.id]?`<div class="btn-row"><button class="btn ghost" data-action="set-current" data-id="${t.id}">设为当前任务</button></div>`:'')+
    (!S.settings.allowSkip&&cur&&cur.id!==t.id?'<div class="card"><p class="hint">当前为严格线性推进，只有完成前置任务后才会顺延到这里。家长可在设置里开启「允许跳号」。</p></div>':''));
}
function openWrongEdit(id){
  const m=S.mistakes.find(x=>x.id===id); if(!m) return;
  openSheet('编辑错题', `<div class="card">
    <h3>${esc(m.date)} · ${esc(m.stage)} · ${esc(m.tag)}</h3>
    <div class="wq" style="white-space:pre-wrap">${esc(m.question||'（见图片）')}</div>
    <label class="lbl">错误原因</label>
    <select id="edReason">${D.reasons.map(r=>`<option value="${esc(r)}" ${m.reason===r?'selected':''}>${esc(r)}</option>`).join('')}</select>
    <label class="lbl">补充备注</label><textarea id="edNote" placeholder="例如：两次分配的差算反了">${esc(m.note)}</textarea>
    <label class="lbl">正确答案</label><input type="text" id="edCorrect" value="${esc(m.correctAnswer)}">
    <label class="lbl">孩子错误答案</label><input type="text" id="edChild" value="${esc(m.childAnswer)}">
    <div class="btn-row"><button class="btn" data-action="save-wrong-edit" data-id="${m.id}">保存</button></div>
  </div>`);
}

/* ---------------- 在册错题：筛选预览 · 详情 · 选择是否重做 ---------------- */
let REDO_QUEUE=[], REDO_IDX=0, REDO=null;
function inBook(){
  return activeMistakes().slice().sort((a,b)=>(isDue(b)?1:0)-(isDue(a)?1:0)||(b.date||'').localeCompare(a.date||''));
}
function resetSheet(title,html){ NAV.sheet=[]; openSheet(title,html,{push:false}); }
/* 弹层内的筛选状态：只存内存，重做 / 看详情回来后仍在，刷新页面恢复「全部」 */
const BF_DEFAULT={ quick:'', from:'', to:'', topic:'', stage:'', reason:'', type:'', keyword:'',
                   group:'topic', sort:'due', sel:{}, collapsed:{} };
let BROWSE=Object.assign({},BF_DEFAULT,{sel:{},collapsed:{}});
function bfReset(){
  BROWSE=Object.assign({},BF_DEFAULT,{sel:{},collapsed:{}});
}
const BF_QUICKS=[['','全部时间'],['7','最近 7 天'],['30','最近 30 天'],['month','本月'],['lastmonth','上月'],['custom','自定义区间']];
function bfRange(){
  const q=BROWSE.quick;
  if(q==='7') return {from:addDays(TODAY(),-6),to:TODAY()};
  if(q==='30') return {from:addDays(TODAY(),-29),to:TODAY()};
  if(q==='month'||q==='lastmonth') return monthRange(q==='month'?0:-1);
  return {from:BROWSE.from||'',to:BROWSE.to||''};
}
function bfMatch(m,skipTopic){
  const r=bfRange();
  if(r.from&&(m.date||'')<r.from) return false;
  if(r.to&&(m.date||'')>r.to) return false;
  if(!skipTopic&&BROWSE.topic&&topicTagOf(m)!==BROWSE.topic) return false;
  if(BROWSE.stage&&m.stage!==BROWSE.stage) return false;
  if(BROWSE.reason&&m.reason!==BROWSE.reason) return false;
  if(BROWSE.type&&m.type!==BROWSE.type) return false;
  if(BROWSE.keyword&&[m.question,m.childAnswer,m.correctAnswer,m.note,m.tag,m.taskId].join(' ').toLowerCase().indexOf(BROWSE.keyword.toLowerCase())<0) return false;
  return true;
}
function bfFiltered(){
  const list=activeMistakes().filter(m=>bfMatch(m));
  list.sort((a,b)=>{
    if(BROWSE.sort==='new') return (b.date||'').localeCompare(a.date||'');
    if(BROWSE.sort==='old') return (a.date||'').localeCompare(b.date||'');
    if(BROWSE.sort==='topic') return topicTagOf(a).localeCompare(topicTagOf(b),'zh')||(b.date||'').localeCompare(a.date||'');
    return (isDue(a)?0:1)-(isDue(b)?0:1)||(b.date||'').localeCompare(a.date||'');
  });
  return list;
}
function bfSelectedIds(list){ return list.filter(m=>BROWSE.sel[m.id]).map(m=>m.id); }
function bfConditionText(){
  const bits=[];
  const q=BF_QUICKS.find(x=>x[0]===BROWSE.quick);
  if(BROWSE.quick==='custom') bits.push([BROWSE.from||'…',BROWSE.to||'…'].join(' ~ '));
  else if(BROWSE.quick) bits.push(q?q[1]:BROWSE.quick);
  else if(BROWSE.from||BROWSE.to) bits.push([BROWSE.from||'…',BROWSE.to||'…'].join(' ~ '));
  if(BROWSE.topic) bits.push('专题：'+BROWSE.topic);
  if(BROWSE.stage) bits.push(BROWSE.stage);
  if(BROWSE.reason) bits.push(BROWSE.reason);
  if(BROWSE.type) bits.push(BROWSE.type==='calc'?'计算题':'应用题');
  if(BROWSE.keyword) bits.push('「'+BROWSE.keyword+'」');
  return bits.length?bits.join(' · '):'全部在册错题';
}
function browseCardHTML(m,no,picked){
  const due=isDue(m), next=dueOf(m);
  return `<div class="browse-card ${due?'due':''} ${picked?'picked':''}">
    <div class="bf-pickrow">
      <label class="bf-pick"><input type="checkbox" class="bf-check" data-id="${esc(m.id)}" ${picked?'checked':''}><span>选入重做</span></label>
      <span class="bf-no">第 ${no} 题</span>
      ${due?'<span class="tag" style="color:var(--amber)">今日待复习</span>':''}
    </div>
    <div class="whead">
      <span class="tag">${esc(m.date)}</span><span class="tag">${esc(m.stage)}</span>
      <span class="tag bf-topic">${esc(topicTagOf(m))}</span>
      ${topicTagOf(m)!==m.tag?`<span class="tag">${esc(m.tag)}</span>`:''}<span class="tag">${esc(m.reason)}</span>
      <span class="tag">${m.type==='calc'?'计算题':'应用题'}</span>
    </div>
    <div class="bt">${esc(m.question||'（题目见图片，点查看详情）')}</div>
    ${m.imageKey?`<div class="bf-img" data-img-key="${esc(m.imageKey)}"></div>`:''}${attachHTML(m)}
    <div class="wans">下次复习：${next?esc(cnDate(next)):'—'} ｜ 连对 ${m.streak||0}/2</div>
    <details class="bf-ans"><summary>👁 看正确答案（决定重做前先别点）</summary>
      <div>孩子当初答：<b style="color:var(--red)">${esc(m.childAnswer||'—')}</b> ｜ 正确答案：<b>${esc(m.correctAnswer||'—')}</b></div>
      ${m.note?`<div>补充：${esc(m.note)}</div>`:''}
    </details>
    <div class="wa">
      <button class="btn small ghost" data-action="view-wrong" data-id="${esc(m.id)}">🔍 查看详情</button>
      <button class="btn small" data-action="redo-one" data-id="${esc(m.id)}">🔁 重做这题</button>
      <button class="btn small ghost" data-action="variants" data-id="${esc(m.id)}">🧠 举一反三</button>
    </div>
  </div>`;
}
function bfGroupKey(m){
  return BROWSE.group==='date'?(m.date||'未填日期')
       : BROWSE.group==='stage'?(m.stage||'未填阶段')
       : BROWSE.group==='reason'?(m.reason||'未填错因')
       : topicTagOf(m);
}
function browseShellHTML(){
  const all=activeMistakes(), due=dueMistakes().length;
  const stages=[...new Set(all.map(m=>m.stage).filter(Boolean))].sort();
  return `<div class="card bf-panel">
    <h3>在册错题 ${all.length} 题</h3>
    <p class="hint">先按<b>时间段</b>或<b>专题</b>缩小范围，下面会按专题分组预览题目；勾选想重做的题，再点「重做选中」。只想看看也可以不勾，随时回来。</p>
    <p class="hint">今日待复习 <b>${due}</b> 题。连续重做会按「到期优先」带出下一题，答案在重做页是藏起来的。</p>
    <div class="bf-sec"><b>① 选时间段</b>
      <div class="chip-row" id="bfQuickChips"></div>
      <div class="filter-row bf-dates">
        <input type="date" id="bfFrom" title="起始日期" aria-label="起始日期">
        <span class="bf-to">至</span>
        <input type="date" id="bfTo" title="结束日期" aria-label="结束日期">
        <button class="btn small ghost" data-action="bf-clear-dates">清除日期</button>
      </div>
    </div>
    <div class="bf-sec"><b>② 选专题</b><p class="hint">括号里是<b>当前时间段</b>下该专题的在册错题数，点一下就只看这个专题。</p>
      <div class="chip-row" id="bfTopicChips"></div>
    </div>
    <details class="bf-more"><summary>⚙ 更多筛选与分组方式</summary>
      <div class="filter-row">
        <select id="bfStage"><option value="">全部阶段</option>${stages.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select>
        <select id="bfReason"><option value="">全部错因</option>${D.reasons.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select>
        <select id="bfType"><option value="">全部题型</option><option value="calc">计算题</option><option value="word">应用题</option></select>
      </div>
      <div class="filter-row">
        <input type="search" id="bfKeyword" placeholder="搜题目 / 答案关键字">
        <select id="bfGroup"><option value="topic">分组：按专题</option><option value="date">按日期</option><option value="stage">按阶段</option><option value="reason">按错因</option><option value="none">不分组（按排序平铺）</option></select>
        <select id="bfSort"><option value="due">排序：到期优先</option><option value="new">日期：新 → 旧</option><option value="old">日期：旧 → 新</option><option value="topic">按专题名称</option></select>
      </div>
    </details>
    <div class="bf-summary" id="bfSummary"></div>
    <div class="btn-row bf-main-actions">
      <button class="btn" id="bfRedoSel" data-action="bf-redo-selected">🔁 重做选中（0 题）</button>
      <button class="btn ghost" id="bfRedoAll" data-action="bf-redo-filtered">连续重做本结果</button>
    </div>
    <div class="btn-row">
      <button class="btn small ghost" data-action="bf-select-all">全选本结果</button>
      <button class="btn small ghost" data-action="bf-select-none">清空选择</button>
      <button class="btn small ghost" data-action="bf-clear">清除全部筛选</button>
    </div>
  </div>
  <div id="bfList"></div>`;
}
function renderBrowse(){
  const qbox=$('#bfQuickChips'); if(!qbox) return;   // 弹层已关
  const all=activeMistakes(), list=bfFiltered();
  /* 专题计数：只按除「专题」以外的条件过滤，这样切时间段时能立刻看到各专题有几题 */
  const base=all.filter(m=>bfMatch(m,true)), counts={};
  base.forEach(m=>{ const k=topicTagOf(m); counts[k]=(counts[k]||0)+1; });
  qbox.innerHTML=BF_QUICKS.map(([v,label])=>`<button class="chip ${BROWSE.quick===v?'on':''}" data-action="bf-quick" data-v="${v}">${label}</button>`).join('');
  const topics=Object.keys(counts).sort((a,b)=>a.localeCompare(b,'zh'));
  $('#bfTopicChips').innerHTML=`<button class="chip ${!BROWSE.topic?'on':''}" data-action="bf-topic" data-v="">全部专题 <small>${base.length} 题</small></button>`+
    (topics.length?topics.map(k=>`<button class="chip ${BROWSE.topic===k?'on':''}" data-action="bf-topic" data-v="${esc(k)}">${esc(k)} <small>${counts[k]} 题</small></button>`).join('')
      :'<span class="hint">这个时间段里还没有在册错题</span>');
  const from=$('#bfFrom'), to=$('#bfTo');
  if(from) from.value=BROWSE.from; if(to) to.value=BROWSE.to;
  const set=(id,v)=>{ const e=$(id); if(e&&e.value!==v) e.value=v; };
  set('#bfStage',BROWSE.stage); set('#bfReason',BROWSE.reason); set('#bfType',BROWSE.type);
  set('#bfGroup',BROWSE.group); set('#bfSort',BROWSE.sort);
  const kw=$('#bfKeyword'); if(kw&&document.activeElement!==kw&&kw.value!==BROWSE.keyword) kw.value=BROWSE.keyword;
  bfSyncSel(list,all.length);
  const box=$('#bfList');
  if(!list.length){
    box.innerHTML='<div class="card"><p class="hint">这个条件下没有在册错题。换个时间段或点「全部专题」试试。</p></div>';
    return;
  }
  if(BROWSE.group==='none'){
    box.innerHTML=list.map((m,i)=>browseCardHTML(m,i+1,!!BROWSE.sel[m.id])).join('');
  }else{
    const groups={};
    list.forEach(m=>{ const k=bfGroupKey(m); (groups[k]=groups[k]||[]).push(m); });
    const keys=Object.keys(groups).sort((a,b)=>BROWSE.group==='date'?b.localeCompare(a):a.localeCompare(b,'zh'));
    box.innerHTML=keys.map((k,gi)=>{
      const arr=groups[k], n=arr.filter(m=>BROWSE.sel[m.id]).length;
      const folded=BROWSE.collapsed[k]?'hidden':'';
      return `<div class="bf-group">
        <div class="bf-group-head" data-action="bf-toggle-group" data-g="${esc(k)}">
          <span>${folded?'▸':'▾'} ${esc(k)}</span><span class="cnt">${arr.length} 题 · 已选 ${n} · 点标题收起 / 展开</span>
        </div>
        <div class="bf-group-body ${folded}">
          <div class="btn-row"><button class="btn small ghost" data-action="bf-select-group" data-g="${esc(k)}">全选「${esc(k)}」</button>
          <button class="btn small" data-action="bf-redo-group" data-g="${esc(k)}">🔁 重做本组（${arr.length} 题）</button></div>
          ${arr.map((m,ix)=>browseCardHTML(m,ix+1,!!BROWSE.sel[m.id])).join('')}
        </div>
      </div>`;
    }).join('');
  }
  hydrateImages(box);
}
/* 勾选时只刷新计数，不重建题目卡片（免得收起答案、图片重载、页面跳动） */
function bfSyncSel(list,allN){
  list=list||bfFiltered(); if(allN==null) allN=activeMistakes().length;
  const n=bfSelectedIds(list).length, sum=$('#bfSummary');
  if(sum) sum.innerHTML=`当前条件：<b>${esc(bfConditionText())}</b><br>
    <span>筛出 <b>${list.length}</b> 题 ｜ 已勾选 <b>${n}</b> 题 ｜ 在册共 <b>${allN}</b> 题</span>`;
  const btn=$('#bfRedoSel');
  if(btn){ btn.textContent=`🔁 重做选中（${n} 题）`; btn.disabled=!n; }
  const allBtn=$('#bfRedoAll');
  if(allBtn){ allBtn.disabled=!list.length; allBtn.textContent=list.length?`连续重做本结果（${list.length} 题）`:'连续重做本结果'; }
  $$('.bf-group-head').forEach(h=>{
    const c=h.querySelector('.cnt'); if(!c) return;
    const k=h.dataset.g, arr=list.filter(m=>bfGroupKey(m)===k);
    c.textContent=`${arr.length} 题 · 已选 ${arr.filter(m=>BROWSE.sel[m.id]).length} · 点标题收起 / 展开`;
  });
  hydrateAttachments(document);
}
function openWrongBrowse(){
  resetSheet('在册错题 · 筛选预览与重做', browseShellHTML());
  renderBrowse();
}
function openWrongDetail(id){
  const m=S.mistakes.find(x=>x.id===id); if(!m) return;
  const next=dueOf(m), due=isDue(m);
  const cyc=(m.reviews||[]).map(r=>`<i class="${r.ok===true?'ok':(r.ok===false?'fail':(due&&r.due===next?'due':''))}" title="${reviewWeekLabel(r)} ${esc(r.due)}">${r.unit==='week'?'W'+r.week:r.day}</i>`).join('');
  openSheet(`${esc(m.stage)} · ${esc(m.tag)} · 错题详情`, `
    <div class="detail-box">
      <h3>错题详情</h3>
      <div class="bigq">${esc(m.question||'（题目见图片）')}</div>
      ${m.imageKey?`<div data-img-key="${esc(m.imageKey)}"></div>`:''}${attachHTML(m)}
      <div class="rowline"><div class="k">错题日期</div><div class="v">${esc(m.date)}</div></div>
      <div class="rowline"><div class="k">所属任务</div><div class="v">${esc(m.taskId||'—')} ｜ ${esc(m.stage)}</div></div>
      <div class="rowline"><div class="k">类型 / 标签</div><div class="v">${m.type==='calc'?'计算题':'应用题'} ｜ ${esc(m.tag)}</div></div>
      <div class="rowline"><div class="k">孩子答案</div><div class="v"><b style="color:var(--red)">${esc(m.childAnswer||'—')}</b></div></div>
      <div class="rowline"><div class="k">正确答案</div><div class="v">${esc(m.correctAnswer||'—')}</div></div>
      <div class="rowline"><div class="k">错误原因</div><div class="v">${esc(m.reason||'—')}${m.note?'（'+esc(m.note)+'）':''}</div></div>
      <div class="rowline"><div class="k">复习进度</div><div class="v">${m.status==='graduated'?'已移出（连对 2 次）':`在册 · 连对 ${m.streak||0}/2 · 下次 ${next?esc(cnDate(next)):'—'}`}</div></div>
    </div>
    ${m.status==='active'?`<div class="card"><h3>第 1 / 2 / 4 周复习（周末重做）</h3>
      <div class="cycle">${cyc}<span class="next">${due?'这周末该复习了':`下次 ${next?esc(cnDate(next)):'—'}`}</span></div>
      <p class="hint">周末录入上周错题后，第 1 / 2 / 4 周的周末各重做一次。家长判定：做对记一次，连对 2 次自动移出；做错重置，重新按第 1 / 2 / 4 周排。</p></div>`:''}
    <div class="btn-row">
      ${m.status==='active'?`<button class="btn" data-action="redo-one" data-id="${esc(m.id)}">🔁 重做这题</button>`:''}
      <button class="btn" data-action="variants" data-id="${esc(m.id)}">🧠 举一反三（换题再做）</button>
      <button class="btn ghost" data-action="edit-wrong" data-id="${esc(m.id)}">编辑错因</button>
    </div>
    <div class="btn-row"><button class="btn ghost" data-action="wrong-browse">← 返回在册列表</button></div>`);
}
function startRedoQueue(ids){
  REDO_QUEUE=(ids||[]).filter(id=>{ const m=S.mistakes.find(x=>x.id===id); return m&&m.status==='active'; });
  REDO_IDX=0;
  if(!REDO_QUEUE.length){ toast('没有可重做的在册错题'); return; }
  openRedo(REDO_QUEUE[0]);
}
function openRedo(id,replace){
  const m=S.mistakes.find(x=>x.id===id);
  if(!m||m.status!=='active'){ toast('这道题已移出在册，无需重做'); return; }
  REDO={id:id,submitted:false,verdict:null,answer:''};
  const html=redoHTML(m);
  if(replace) refreshSheet('重做错题',html); else openSheet('重做错题',html);
}
function redoHTML(m){
  const pos=REDO_QUEUE.length?`第 ${REDO_IDX+1} / ${REDO_QUEUE.length} 题`:'单题重做';
  return `<div class="card">
    <h3>${esc(m.stage)} · ${esc(m.tag)}（${esc(pos)}）</h3>
    <div class="redo-hide">先自己想，答案暂时藏起来了。写完再点「提交并对照答案」。</div>
    <div class="bigq">${esc(m.question||'（题目见图片）')}</div>
    ${m.imageKey?`<div data-img-key="${esc(m.imageKey)}"></div>`:''}${attachHTML(m)}
    <label class="lbl">这次的答案</label>
    <input type="text" id="redoAnswer" placeholder="把答案写在这里">
    <div id="redoResult"></div>
    <div class="btn-row"><button class="btn" data-action="redo-submit" data-id="${esc(m.id)}">提交并对照答案</button></div>
  </div>
  <div class="btn-row">
    <button class="btn ghost" data-action="next-redo">下一题 ›</button>
    <button class="btn ghost" data-action="wrong-browse">← 返回在册列表</button>
  </div>`;
}
function redoSubmit(id){
  const m=S.mistakes.find(x=>x.id===id); if(!m||!REDO||REDO.submitted) return;
  const v=$('#redoAnswer')?String($('#redoAnswer').value||'').trim():'';
  REDO.answer=v; REDO.submitted=true;
  const auto=m.correctAnswer?isRight(v,m.correctAnswer):null;
  const box=$('#redoResult');
  if(box) box.innerHTML=`<div class="detail-box" style="margin:10px 0 0">
      <div class="rowline"><div class="k">本次答案</div><div class="v"><b>${esc(v||'（未填）')}</b></div></div>
      <div class="rowline"><div class="k">正确答案</div><div class="v">${esc(m.correctAnswer||'（未录入，请家长判定）')}</div></div>
      <div class="rowline"><div class="k">当初错答</div><div class="v">${esc(m.childAnswer||'—')}</div></div>
      ${auto!==null?`<div class="rowline"><div class="k">系统参考</div><div class="v">${auto?'✓ 与正确答案一致':'✕ 与正确答案不一致'}（仅作参考，以家长判定为准）</div></div>`:''}
    </div>
    <p class="hint">请家长对照后判定这次做对没有：</p>
    <div class="btn-row">
      <button class="btn" data-action="redo-verdict" data-id="${esc(id)}" data-v="ok">✓ 这次做对了</button>
      <button class="btn amber" data-action="redo-verdict" data-id="${esc(id)}" data-v="fail">✕ 又错了</button>
    </div>`;
  const sb=document.querySelector('[data-action="redo-submit"]'); if(sb&&sb.remove) sb.remove();
}
function redoVerdict(id,ok){
  const m=S.mistakes.find(x=>x.id===id); if(!m||!REDO||REDO.verdict!==null) return;
  REDO.verdict=ok;
  reviewMistake(id,ok);
  const after=S.mistakes.find(x=>x.id===id);
  renderAll();
  const msg=after.status==='graduated'
    ? '<b>✓ 连对 2 次，已移出在册错题</b><br>这道题结案啦，可以从错题本里翻篇了。'
    : ok ? `<b>✓ 记一次做对（连对 ${after.streak||0}/2）</b><br>下次复习：${dueOf(after)?esc(cnDate(dueOf(after))):'—'}，再做对一次就结案。`
         : '<b>✕ 又错了，复习周期已重置</b><br>重新按第 1 / 2 / 4 周的周末排，下周末再来，不用急。';
  const box=$('#redoResult');
  if(box) box.innerHTML=`<div class="redo-result ${ok?'good':'bad'}">${msg}</div>
    <div class="btn-row"><button class="btn" data-action="next-redo">下一题 ›</button>
    <button class="btn ghost" data-action="wrong-browse">← 返回在册列表</button></div>`;
  toast(ok?'✓ 记一次做对':'已重置复习周期（第 1/2/4 周重新排）');
}
function nextRedo(){
  if(!REDO_QUEUE.length){ openWrongBrowse(); return; }
  let i=REDO_IDX+1;
  while(i<REDO_QUEUE.length){
    const m=S.mistakes.find(x=>x.id===REDO_QUEUE[i]);
    if(m&&m.status==='active'){ REDO_IDX=i; openRedo(m.id,true); return; }
    i++;
  }
  toast('这一批都做完啦');
  openWrongBrowse();
}

/* ---------------- 导出 ---------------- */
function exportCSV(){
  const list=filteredMistakes();
  const head=['错题日期','所属阶段','所属专题','知识点/题型','类型','题目内容','孩子答案','正确答案','错误原因','备注','状态','下次复习','连续做对'];
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""').replace(/\r?\n/g,' ')+'"';
  const rows=list.map(m=>[m.date,m.stage,topicTagOf(m),m.tag,m.type==='calc'?'计算题':'应用题',m.question,m.childAnswer,m.correctAnswer,m.reason,m.note,
    m.status==='graduated'?'已移出':'在册',dueOf(m)||'',m.streak||0].map(q).join(','));
  download('错题本_'+TODAY()+'.csv','\uFEFF'+[head.map(q).join(','),...rows].join('\r\n'),'text/csv;charset=utf-8');
}
async function exportPrint(){
  const list=filteredMistakes(), pics={};
  for(const m of list) if(m.imageKey) pics[m.id]=await IMG.get(m.imageKey);
  $('#printArea').innerHTML=`<h2 style="font-size:17px;margin:0 0 4px">错题本 · ${TODAY()}</h2>
    <p style="font-size:12px;color:#666;margin:0 0 12px">共 ${list.length} 题 ｜ 在册 ${activeMistakes().length} ｜ 第 1/2/4 周复习 · 连对 2 次移出</p>`+
    list.map((m,i)=>`<div class="wrong-card">
      <div style="font-size:12px;color:#666">${i+1}. ${esc(m.date)} ｜ ${esc(m.stage)} ｜ ${esc(m.tag)} ｜ ${esc(m.reason)} ｜ ${m.type==='calc'?'计算题':'应用题'}</div>
      <div style="font-size:14px;margin:6px 0">${esc(m.question||'（题目见图片）')}</div>
      ${pics[m.id]?`<img class="thumb" src="${pics[m.id]}" alt="题目图片" style="max-height:150px">`:''}
      ${m.fileName?`<div style="font-size:12px;color:#666">📎 见附件：${esc(m.fileName)}</div>`:''}
      <div style="font-size:12px;color:#666">孩子答案：${esc(m.childAnswer||'—')} ｜ 正确答案：${esc(m.correctAnswer||'—')}</div>
      ${m.note?`<div style="font-size:12px;color:#666">备注：${esc(m.note)}</div>`:''}
      <div style="border-top:1px dashed #ccc;margin-top:10px;padding-top:6px;font-size:12px;color:#999">重做区：____________________________________________</div>
    </div>`).join('');
  setTimeout(()=>window.print(),150);
}
async function backup(){
  const images=await IMG.all();
  download('数学工作台备份_'+TODAY()+'.json',JSON.stringify({app:'mxwb',version:1,exportedAt:new Date().toISOString(),state:S,images:images}));
  toast('备份已导出，请妥善保存');
}
async function restore(file){
  try{
    const data=JSON.parse(await file.text());
    if(data.app!=='mxwb'||!data.state) throw new Error('bad');
    if(!confirm('导入将覆盖当前设备上的全部进度与错题，确定继续？')) return;
    const b=blank(); S=Object.assign(b,data.state);
    S.settings=Object.assign({},DEF_SETTINGS,data.state.settings||{});
    ['calcSessions','wordItems','mistakes','library'].forEach(k=>{ if(!Array.isArray(S[k])) S[k]=[]; });
    await IMG.clear();
    const imgs=data.images||{};
    for(const k of Object.keys(imgs)) await IMG.put(k,imgs[k]);
    save(); renderAll(); toast('导入完成');
  }catch(e){
    if(e && /空间不足|Quota|quota/i.test(String(e.message||e)))
      toast('导入失败：本机网页存储不足。请先清理旧数据，或改用「启动工作台.bat」打开后重新导入');
    else toast('备份文件格式不对，导入失败');
  }
}

/* ---------------- 通知 ---------------- */
let notified=false;
function maybeNotify(){
  const n=dueMistakes().length;
  if(!S.settings.notify||!n||notified||!('Notification' in window)) return;
  if(Notification.permission==='default'){ Notification.requestPermission(); return; }
  if(Notification.permission==='granted'){ notified=true; try{ new Notification('数学学习工作台',{body:`今天有 ${n} 道错题到期复习，来做一遍吧`}); }catch(e){} }
}

/* ---------------- 事件 ---------------- */
/* ================= 阶段时间线 / 每日节奏 / 达标测试 ================= */
const CAL = window.SCHOOL_CAL || [];
let MT=null;                                   // 当前达标测试
function calOf(stage){ return CAL.find(c=>c.stage===stage); }
function isHoliday(date,cal){ return (cal.holidays||[]).some(h=>date>=h.from && date<=h.to); }
function stageStudyDays(cal){
  if(!cal) return 0; let n=0,d=cal.start;
  while(d<=cal.end){ if(!isHoliday(d,cal)) n++; d=addDays(d,1); }
  return n;
}
/* ---- 周计划：以「周」为单位排课 ----
   每个任务按难度赋权：难项(分数乘除/数论/行程/计数/工程/综合)=2 周，普通=1 周，复盘/总测/套卷=轻量(并入相邻周)。
   学期内(term)严格 1 任务/周；假期(break)任务多于周数，按比例压缩成「密集周」(每周多项)。
   每周节奏：约 2 小时，周一/三/五学新，周六日复习+本周错题（见 weeklySession）。 */
const WEEK_STUDY_DAYS=[1,3,5];    // 周一三五：学新（计算+专题）
const WEEK_REVIEW_DAYS=[6,0];    // 周六日：复习本周 + 本周错题
const WEEK_FLEX_DAYS=[2,4];      // 周二四：弹性日（可补做/复习，非必需）
const WEEKLY_HOURS=2;            // 每周自学约 2 小时
const CALC_W={decadd:1,decmul:1,decdiv:1,decmix:1,mixed:1,numth:2,fracbase:1,fracadd:1,fracmul:2,eq:1,ratio:1,percent:1,junior:1};
const TOPIC_W={行程:2,数论:2,计数:2,工程:2,综合:2};
function isLightTask(t){ return t.type==='复盘节点'||t.type==='阶段测试'||t.type==='套卷'||/复盘|总测|套卷/.test(t.topicTag||''); }
function taskWeight(t){
  const light=isLightTask(t);
  const hard=(CALC_W[t.calcTag]||1)===2 || (TOPIC_W[t.topicTag]||1)===2;
  return {w: light?0.5:(hard?2:1), hard, light};
}
/* 阶段第 1 周的周一：取「不早于阶段起点的第一个周一」，既对齐周节奏又不早于官方日期 */
function stageMonday(stage){
  const cal=calOf(stage); if(!cal) return null;
  const d=new Date(cal.start+'T00:00:00'); const dow=d.getDay();   // 0=周日..6=周六
  const add = dow===1?0:(dow===0?1:8-dow);                        // 距「当日或之后的周一」天数
  return addDays(cal.start, add);
}
/* 第 wk 周的具体日期区间（周一~周日） */
function weekDates(wk,stage){
  const mon=stageMonday(stage); if(!mon) return {mon:null,sun:null};
  const m=addDays(mon,(Math.max(1,wk)-1)*7); return {mon:m,sun:addDays(m,6)};
}
/* 核心：返回该阶段每任务的周计划 {week, span, start, end, hard, light, dense, compress} */
function weekPlan(stage){
  const cal=calOf(stage), list=TASKS.filter(t=>t.stage===stage);
  if(!cal||!list.length) return {};
  const W=Math.max(1,Math.floor(stageStudyDays(cal)/7));   // 阶段有效周数
  const wts=list.map(taskWeight);
  const total=wts.reduce((a,x)=>a+x.w,0);
  const compress = total>W;                                // 任务多于周数→假期密集排（保证不超出 W 周）
  const mon=stageMonday(stage), out={};
  if(!compress){
    // 学期内：严格顺序，难项占 2 周并把后续任务推后；轻量任务并入相邻周
    let cursor=1, prevStudy=1;
    list.forEach((t,i)=>{
      const x=wts[i];
      if(x.light){ out[t.id]={week:prevStudy,span:0,light:true,hard:false,dense:false,compress,start:null,end:null}; return; }
      const wk=Math.max(1, Math.floor(cursor-1e-9)+1), span=x.w;
      const m=addDays(mon,(wk-1)*7), e=addDays(m, Math.max(0,Math.round(span)*7-1));
      out[t.id]={week:wk,span,light:false,hard:x.hard,dense:false,compress,start:m,end:e};
      prevStudy=wk; cursor+=span;
    });
  } else {
    // 假期密集：把非轻量任务均匀铺到 W 周内，保证不超出 W 周
    const nlIdx=[]; list.forEach((t,i)=>{ if(!wts[i].light) nlIdx.push(i); });
    const weeksUsed=Math.min(W, nlIdx.length);
    const weekOf={}; nlIdx.forEach((idx,k)=>{ weekOf[idx] = weeksUsed===0?1:Math.floor(k*weeksUsed/nlIdx.length)+1; });
    let prevStudy=1;
    list.forEach((t,i)=>{
      const x=wts[i];
      if(x.light){ out[t.id]={week:prevStudy,span:0,light:true,hard:false,dense:false,compress,start:null,end:null}; return; }
      const wk=weekOf[i];
      const m=addDays(mon,(wk-1)*7), e=addDays(m,6);
      out[t.id]={week:wk,span:1,light:false,hard:x.hard,dense:false,compress,start:m,end:e};
      prevStudy=wk;
    });
  }
  const byWeek={};
  list.forEach(t=>{ const o=out[t.id]; if(o&&!o.light){(byWeek[o.week]=byWeek[o.week]||[]).push(t.id);} });
  Object.keys(byWeek).forEach(w=>{ if(byWeek[w].length>1) byWeek[w].forEach(id=>{ out[id].dense=true; }); });
  return out;
}
function taskWeek(id){ const t=TASKMAP[id]; return t?weekPlan(t.stage)[id]||null:null; }
/* 星期几→当日节奏 */
function weeklySession(dow){
  if(WEEK_STUDY_DAYS.indexOf(dow)>=0) return {type:'study',label:'学新：计算 + 专题'};
  if(WEEK_REVIEW_DAYS.indexOf(dow)>=0) return {type:'review',label:'复习本周 + 做本周错题'};
  return {type:'flex',label:'弹性日：可补做 / 复习（非必需）'};
}
/* 该任务本周学什么（分数/分数应用类难项 2 周给出分阶段提示） */
function weekFocus(t,subIdx){
  const base=`计算·${calcName(t.calcTag)}${calcIsNew(t)?'（新学）':'（保温）'} ｜ 专题·${t.topicTag}`;
  if(t.calcTag==='fracmul'||/分数/.test(t.topicTag||'')) return subIdx===2?base+'（第2周：综合+易错专练）':base+'（第1周：打基础）';
  return base;
}

/* ---- 每日计算：本任务新学/保温 + 按遗忘风险掺入旧知识点 ----
   旧数据里错题的 tag 记的是中文名（如「小数加减」），出题器用的是内部键（decadd）；
   calcTagKey 做双向归一，避免「错题优先」实际退化成综合题。 */
function shuffle(a){ a=a.slice(); for(let i=a.length-1;i>0;i--){ const j=R(0,i); const x=a[i]; a[i]=a[j]; a[j]=x; } return a; }
function calcTagKey(v){
  if(!v) return '';
  if(Object.prototype.hasOwnProperty.call(GEN,v)) return v;
  const names=D.calcTagNames||{};
  return Object.keys(names).find(k=>names[k]===v)||'';
}
function priorStageTags(t){
  const si=parseInt((t.stage||'S1').slice(1),10)||1;
  const set=[...new Set(TASKS.filter(x=>parseInt((x.stage||'S1').slice(1),10)<si).map(x=>x.calcTag))].filter(x=>x!=='mixed'&&x!=='decmix');
  return set.length?set:['decadd'];
}
/* 遗忘风险：距上次练的天数 + 当时正确率 + 在册错题数；越久没练、错得越多越先出现 */
function calcForgetRisk(k){
  const name=D.calcTagNames[k]||k;
  const sess=(S.calcSessions||[]).slice().sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  let last=null, lastRate=null;
  for(const s of sess){
    const hit=(s.tags||[]).find(x=>x.tag===k)||(s.tag===k?{rate:s.rate}:null);
    if(hit){ last=s.at; lastRate=hit.rate; break; }
  }
  const wrongs=(S.mistakes||[]).filter(m=>m.type==='calc'&&m.status==='active'&&(m.tag===k||m.tag===name)).length;
  const days=last?Math.max(0,dayDiff(last,activeDate())):45;
  const rate=(typeof lastRate==='number')?lastRate:70;
  return days + (100-rate)*0.4 + wrongs*15 + (last?0:10);
}
function reviewPool(t){
  const weak=(S.mistakes||[]).filter(m=>m.type==='calc'&&m.status==='active')
    .map(m=>calcTagKey(m.tag)).filter(Boolean);
  const all=[...new Set(priorStageTags(t).concat(weak))]
    .filter(k=>k!=='mixed'&&k!=='decmix'&&GEN[k]);
  const seed=parseInt(String(activeDate()).replace(/-/g,''),10)||0;
  return all.map((k,i)=>({k:k,s:calcForgetRisk(k)+((seed+i*3)%5)*0.6}))
    .sort((a,b)=>b.s-a.s||a.k.localeCompare(b.k)).map(x=>x.k);
}
function makeDailyCalc(t){
  const oral=clamp(S.settings.oralCount,0,60), wri=clamp(S.settings.writtenCount,0,60);
  const items=makePaper(t, Math.max(0,oral-2), Math.max(0,wri-1)).items;
  const picks=reviewPool(t).slice(0,2);
  picks.forEach(tg=>{ const fn=GEN[tg]||GEN.mixed;
    items.push(Object.assign({kind:'口算',tag:tg,key:uid(),review:true},fn('oral')));
    items.push(Object.assign({kind:'笔算',tag:tg,key:uid(),review:true},fn('written'))); });
  return {tag:effectiveTag(t), items:items, at:new Date().toISOString(), isDaily:true, reviewTags:picks};
}

/* ---- 达标测试：计算(自动判分) + 应用题(优先错题库举一反三，家长判分) ---- */
function buildMasteryTest(t){
  /* 6 道计算 = 4 道本任务 + 2 道跨阶段旧知识回测；总题量不变，≥80% 放行线不变 */
  const cp=makePaper(t, 3, 1);
  const calcItems=cp.items.map(q=>({kind:'calc',tag:q.tag,stem:q.stem,ans:q.ans,graded:'auto',given:'',ok:null}));
  const extras=reviewPool(t).slice(0,2).map(k=>({k:k,old:true}));
  /* S1 还没学过别的知识点时池子不足 2 个，用本任务知识点补足，保证 6 道计算 / 10 题不变 */
  const mainTag=effectiveTag(t);
  while(extras.length<2) extras.push({k:mainTag,old:false});
  extras.forEach(x=>{
    const fn=GEN[x.k]||GEN.mixed, q=fn('written');
    calcItems.push({kind:'calc',tag:x.k,stem:q.stem,ans:q.ans,graded:'auto',given:'',ok:null,review:x.old});
  });
  const tag=t.topicTag, wordItems=[];
  (S.mistakes||[]).filter(m=>m.status==='active'&&topicTagOf(m)===tag).slice(0,2)
    .forEach(m=>wordItems.push({kind:'word',cat:tag,src:'错题',stem:m.question,imgKey:m.imageKey,fileKey:m.fileKey||'',fileName:m.fileName||'',fileType:m.fileType||'',ans:m.correctAnswer,childAns:m.childAnswer,graded:'manual',verdict:null,reason:m.reason||''}));
  let need=Math.max(0,4-wordItems.length);
  if(need>0){ try{ (window.makeVariants?window.makeVariants(tag,need,GUIDE[tag]):[]).forEach(v=>wordItems.push({kind:'word',cat:tag,src:'变式',stem:v.q,ans:v.ans,sol:v.sol,graded:'manual',verdict:null,reason:''})); }catch(e){} need=Math.max(0,4-wordItems.length); }
  if(need>0){ (S.library||[]).filter(x=>x.tag===tag).slice(0,need).forEach(x=>wordItems.push({kind:'word',cat:tag,src:'题库',stem:x.text,imgKey:x.imageKey,fileKey:x.fileKey||'',fileName:x.fileName||'',fileType:x.fileType||'',ans:x.correctAnswer,graded:'manual',verdict:null,reason:''})); need=Math.max(0,4-wordItems.length); }
  if(need>0){ ((GUIDE[tag]||{}).examples||[]).slice(0,need).forEach(e=>wordItems.push({kind:'word',cat:tag,src:'例题',stem:e.q,ans:e.ans,sol:e.sol,graded:'manual',verdict:null,reason:''})); }
  return {taskId:t.id, items:calcItems.concat(wordItems), submitted:false, rate:null, passed:null, wrong:[]};
}
function openMasteryTest(id){ const t=TASKMAP[id]; if(!t) return; MT=buildMasteryTest(t); openSheet(`${t.id} · 达标测试`, `<div id="mtBox"></div>`); renderMastery(); }
function renderMastery(){
  const box=$('#mtBox'); if(!box||!MT) return;
  const calcN=MT.items.filter(i=>i.kind==='calc').length, wordN=MT.items.length-calcN;
  const oldN=MT.items.filter(i=>i.kind==='calc'&&i.review).length;
  if(!MT.submitted){
    box.innerHTML=`<div class="card"><p class="hint">共 ${MT.items.length} 题：计算 <b>${calcN}</b> 题${oldN?`（含 ${oldN} 道旧知识回测，填答案自动判分）`:'（填答案自动判分）'}+ 应用题 <b>${wordN}</b> 题（写完请家长点「对/错」）。提交后看是否 ≥80% 过关。</p>
      ${MT.items.map((it,i)=>it.kind==='calc'
        ? `<div class="q-item" id="mtq-${i}"><span class="qn">${i+1}</span><span class="qs">${esc(it.stem)}</span>${it.review?'<span class="q-tag">↺ 旧知识</span>':''}<input type="text" inputmode="decimal" data-mi="${i}" placeholder="答案"><span class="mark"></span></div>`
        : `<div class="q-item word" id="mtq-${i}"><span class="qn">${i+1}</span><div class="qw-body">
             <div class="qs">${it.imgKey?`<img class="thumb" data-img-key="${esc(it.imgKey)}">`:''}${esc(it.stem)}</div>
             ${attachHTML(it)}
             <details><summary>👁 看正确答案</summary><div class="ex-ans">答案：${esc(it.ans||'(请家长核对)')}</div>${it.sol?`<ol>${it.sol.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:''}</div></details>
             <div class="verdict-row"><span>孩子做：</span><button class="vbtn ${it.verdict===true?'on':''}" data-action="mt-verdict" data-i="${i}" data-v="1">✓ 对</button><button class="vbtn ${it.verdict===false?'on':''}" data-action="mt-verdict" data-i="${i}" data-v="0">✕ 错</button><small class="vsrc">来源：${esc(it.src)}</small></div>
           </div></div>`).join('')}
      <div class="btn-row"><button class="btn" data-action="submit-mastery">提交判分（≥80% 过关）</button></div></div>`;
    hydrateImages(box);
    hydrateAttachments(box);
  } else {
    const total=MT.items.length, correct=MT.items.filter(it=>it.kind==='calc'?it.ok:it.verdict===true).length;
    box.innerHTML=`<div class="result-box ${MT.passed?'':'bad'}">本次正确率 <b>${MT.rate}%</b>（${correct}/${total}）｜ 过关线 80% ｜ ${MT.passed?'✅ 通过':'❌ 未通过'}</div>`
      + (MT.passed
        ? `<div class="card"><p class="hint">已满足「达标测试通过」，可标记本任务完成并进入下一任务。</p><div class="btn-row"><button class="btn" data-action="complete-task" data-id="${MT.taskId}">✓ 标记完成，进入下一任务</button><button class="btn ghost" data-action="open-mastery" data-id="${MT.taskId}">再测一次</button></div></div>`
        : diagnosisHTML(MT));
  }
}
function diagnosisHTML(mt){
  const wrong=mt.items.filter(it=>it.kind==='calc'? !it.ok : it.verdict===false);
  const groups={};
  wrong.forEach(it=>{ const k=it.kind==='calc'?('计算·'+calcName(it.tag)):('专题·'+it.cat); (groups[k]=groups[k]||[]).push(it); });
  const cats=Object.keys(groups);
  let html=`<div class="card diag"><h3>🧩 错在哪？诊断与建议</h3><p class="hint">共错 ${wrong.length} 题，集中在下面 ${cats.length} 类。先把对应讲解和易错点过一遍，再点「再测一次」。</p>`;
  cats.forEach(k=>{
    const items=groups[k], catKey=k.replace(/^(计算|专题)·/,''), g=GUIDE[catKey]||{}, traps=(g.traps||[]).slice(0,2);
    html+=`<div class="diag-group"><div class="dg-h">${esc(k)} · 错 ${items.length} 题</div>`
      + (traps.length?`<div class="dg-tip">⚠ 易错点：${traps.map(esc).join('；')}</div>`:'')
      + `<div class="dg-adv">👉 建议：回到「${esc(catKey)}」讲解，重点看上面的易错点；${k.indexOf('计算')===0?'把这类计算再练 5–10 道':'把这类应用题的例题自己写一遍完整步骤'}。</div></div>`;
  });
  html+=`<div class="btn-row"><button class="btn" data-action="open-mastery" data-id="${mt.taskId}">🔁 再测一次</button><button class="btn ghost" data-action="open-task" data-id="${mt.taskId}">看讲解 ›</button></div></div>`;
  return html;
}
function submitMastery(){
  if(!MT||MT.submitted) return;
  MT.items.forEach((it,i)=>{
    if(it.kind==='calc'){
      const el=document.querySelector(`[data-mi="${i}"]`);
      it.given=el?el.value.trim():''; it.ok=isRight(it.given,it.ans);
      if(!it.ok && !S.mistakes.some(m=>m.status==='active'&&m.question===it.stem&&m.type==='calc'))
        addMistake({taskId:MT.taskId,stage:TASKMAP[MT.taskId].stage,tag:D.calcTagNames[it.tag]||it.tag,type:'calc',date:activeDate(),question:it.stem,childAnswer:it.given||'(未填)',correctAnswer:it.ans,reason:'计算失误'});
    }
  });
  const total=MT.items.length, correct=MT.items.filter(it=>it.kind==='calc'?it.ok:it.verdict===true).length;
  MT.rate=Math.round(correct/total*100); MT.submitted=true; MT.passed=MT.rate>=80;
  if(!Array.isArray(S.masteryLog)) S.masteryLog=[];
  S.masteryLog.push({id:uid(),at:activeDate(),taskId:MT.taskId,rate:MT.rate,passed:MT.passed});
  if(MT.passed) prog(MT.taskId).passed=true;
  save();
  renderMastery(); renderAll();
  toast(MT.passed?'✅ 通过！可标记完成进入下一任务':'未达 80%，看下面的诊断和薄弱点再测一次');
}

/* ---- 时间线页 ---- */
function renderPlan(){
  const el=$('#planList'); if(!el) return;
  let html=`<div class="card"><h3>📅 学校日历与每周节奏（南宁校历口径）</h3>
    <p class="hint">S1–S3 按家长提供日期；S4–S8 为推算的「预测」值，官方校历公布后改 calendar.js 即可。春节等假期自动不排新课。</p>
    <p class="hint">📌 每周约 <b>${WEEKLY_HOURS}</b> 小时：<b>周一/三/五</b>学新（计算+专题），<b>周六日</b>复习本周+做本周错题。学期内 1 任务/周（难项 2 周）；寒暑假密集排（无课可多学）。</p>
    <div class="cal-grid">${CAL.map(c=>{ const sd=stageStudyDays(c), tn=TASKS.filter(t=>t.stage===c.stage).length, W=Math.floor(sd/7);
      return `<div class="cal-card ${c.predicted?'pred':''}"><div class="cc-h">${esc(c.stage)} · ${esc(c.name)}${c.predicted?' <small>预测</small>':''}</div>
        <div class="cc-range">${cnDate(c.start)} – ${cnDate(c.end)}</div>
        <div class="cc-meta">共 ${dayDiff(c.start,c.end)+1} 天 ｜ 有效 ${sd} 天≈${W} 周 ｜ ${tn} 任务 ｜ <b>${c.mode==='break'?'假期·密集排':'学期·1项/周'}</b></div>
        ${c.holidays&&c.holidays.length?`<div class="cc-holi">🏮 ${c.holidays.map(h=>h.label+'（'+cnDate(h.from)+'–'+cnDate(h.to)+'）').join('；')}</div>`:''}
      </div>`; }).join('')}</div></div>`;
  html+=STAGES.map(st=>{
    const list=TASKS.filter(t=>t.stage===st), wins=weekPlan(st), cur=currentTask();
    const wkList=list.map(t=>wins[t.id]).filter(Boolean);
    const maxWeek=wkList.length?Math.max.apply(null,wkList.map(w=>w.week)):0;
    const surplus = Math.floor(stageStudyDays(calOf(st))/7) - maxWeek;
    const rows=list.map(t=>{ const w=wins[t.id], p=prog(t.id), done=!!S.completed[t.id];
      let status='', cls='';
      if(done){ status='✓ '+S.completed[t.id].at.slice(5); cls='done'; }
      else if(w&&w.start){ const diff=dayDiff(TODAY(),w.end); status=diff<0?('⏰ 滞后 '+Math.abs(diff)+' 天'):('剩 '+diff+' 天'); cls=diff<0?'late':(diff<=3?'soon':''); }
      const wr = w&&w.start ? `${cnDate(w.start)}–${cnDate(w.end)}` : '复盘周';
      const diffTag = w?(w.dense?'<span class="week-badge dense">密集</span>':(w.light?'<span class="week-badge light">复盘</span>':(w.hard&&!w.compress?'<span class="week-badge hard">难·2周</span>':'<span class="week-badge">1周</span>'))):'';
      return `<tr class="${cls} ${cur&&cur.id===t.id?'cur':''}">
        <td class="t-id"><b>${esc(t.id)}</b></td>
        <td class="wk">第 ${w?w.week:'—'} 周${diffTag}</td>
        <td>${esc(wr)}</td>
        <td>${p.start?cnDate(p.start):'<span class="muted">未开始</span>'}${p.end?' ~ '+cnDate(p.end):''}</td>
        <td class="${cls}">${esc(status)}</td>
        <td class="t-act"><input type="date" class="pa" data-pa="start" data-id="${esc(t.id)}" value="${p.start||''}" title="实际开始"><input type="date" class="pa" data-pa="end" data-id="${esc(t.id)}" value="${p.end||''}" title="实际结束"></td>
      </tr>`;
    }).join('');
    return `<div class="plan-stage"><div class="ps-h">${esc(st)} · ${esc(list[0].stageName)} ｜ 共 ${maxWeek} 教学周${surplus>0?(' ｜ 富余 '+surplus+' 周(弹性复习)')

  :''}</div>
      <table class="plan-table"><thead><tr><th>任务</th><th>第几周</th><th>建议周(月/日)</th><th>实际用时</th><th>状态</th><th>记录实际日期</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }).join('');
  el.innerHTML=html;
}

/* v37：手机触摸拖动刚结束时吞掉误触的 click（防止一拖就打开详情） */
let TOUCH_DRAG_SUPPRESS=0;
document.addEventListener('click',e=>{
  if(Date.now()<TOUCH_DRAG_SUPPRESS){ e.preventDefault(); e.stopPropagation(); return; }
  const tab=e.target.closest('.tab[data-tab]');
  if(tab){ goPage(tab.dataset.tab); return; }
  const el=e.target.closest('[data-action]'); if(!el) return;
  const a=el.dataset.action, id=el.dataset.id;
  switch(a){
    /* 日期回看 / 补录：切换只重画首页这张卡，不动数据 */
    case 'pick-day': setActiveDate(el.dataset.v); break;
    case 'day-shift': setActiveDate(addDays(activeDate(),parseInt(el.dataset.v,10)||0)); break;
    case 'day-today': setActiveDate(TODAY()); break;
    /* 任务页 / 规划页的快捷入口：直接跳到首页并切到那一天 */
    /* 学习路径：展开 / 达标确认 / 打钩 / 取消 */
    case 'path-toggle': pathToggle(id); break;
    case 'path-check': openPathGate(id); break;
    case 'path-pass': {
      S.pathDone[id]={at:activeDate()}; save();
      const ni=PATH_BLOCKS.findIndex(b=>!S.pathDone[b.id]);
      if(ni>=0&&PATH_OPEN) PATH_OPEN.add(PATH_BLOCKS[ni].id);
      closeSheet(); renderAll(); toast('✓ '+id+' 已达标，下一块已解锁');
      break; }
    case 'path-unpass': {
      delete S.pathDone[id]; save(); closeSheet(); renderAll(); toast('已取消 '+id+' 的打钩');
      break; }
    case 'go-day':                       /* 旧版按日回看入口已下线，统一回到新版本周打卡 */
    case 'go-week-cur': {
      WK_VIEW=null; setActiveDate(TODAY());
      NAV.page=['week']; applyPage('week'); renderAll();
      break;
    }
    case 'go-home': goPage('week'); break;
    /* ---- v20 本周打卡 ---- */
    case 'week-video': weekVideoToggle(parseInt(id,10)); break;
    case 'week-video-ok': weekVideoNone(); break;
    case 'week-calc': weekOpenCalc(); break;
    case 'week-calc-done': weekCalcDone(); break;
    case 'week-calc-undo': weekCalcUndo(); break;
    case 'week-calc-undo-yes': weekCalcUndoYes(); break;
    case 'calc-plan': openCalcPlan(); break;
    case 'week-review-done': weekReviewDone(); break;
    case 'week-calc-edit': openWeekCalcEdit(); break;
    case 'week-calcedit-save': weekCalcEditSave(); break;
    case 'week-upload': weekOpenUpload(); break;
    case 'week-up-mode': {
      const seg=el.parentNode; if(seg) Array.from(seg.children).forEach(b=>b.classList.toggle('on',b===el));
      WK_UP.mode=el.dataset.v;
      renderWeekUploadBody();   /* 渲染对应模式的内容（首次切到文件模式时下拉还没生成） */
      $('#wuSingle').classList.toggle('hidden',WK_UP.mode!=='single');
      $('#wuFileBody').classList.toggle('hidden',WK_UP.mode!=='file');
      break; }
    case 'week-up-photo': { const f=$('#wuFile'); if(f) f.click(); break; }
    case 'week-up-file-pick': { const f=$('#wuFFile'); if(f) f.click(); break; }
    case 'week-up-file-save': weekFileSave(); break;
    case 'week-up-kind': { WK_UP.kind=el.dataset.v;
      $$('#wuSeg .seg-b').forEach(x=>x.classList.toggle('on',x.dataset.v===WK_UP.kind)); renderWeekUploadCats(); break; }
    case 'week-up-save': weekUploadSave(); break;
    case 'week-gate': weekOpenGate(); break;
    case 'week-gate-copy': weekGateCopy(); break;
    case 'week-gate-save': weekGateSave(); break;
    case 'week-redo': { const ids=dueMistakes().map(m=>m.id); if(ids.length) startRedoQueue(ids); break; }
    case 'week-prev': weekViewShift(-1); break;
    case 'week-next': weekViewShift(1); break;
    case 'week-cur': weekViewCur(); break;
    case 'week-jump': weekJump(); break;
    case 'week-jump-go': weekJumpGo(); break;
    case 'week-unlock': weekUnlock(); break;
    case 'week-calcedit-add': WK_EDIT.push({tag:Object.keys(D.calcTagNames||{})[0]||'mixed',n:10}); renderCalcEditRows(Object.keys(D.calcTagNames||{})); break;
    case 'week-calcedit-del': if(WK_EDIT.length>1){ WK_EDIT.splice(parseInt(id,10),1); renderCalcEditRows(Object.keys(D.calcTagNames||{})); } break;
    case 'go-path': goPage('path'); break;
    case 'go-overview': goPage('overview'); break;
    case 'go-settings': goPage('settings'); break;
    case 'go-wrong': goPage('wrong'); break;
    case 'go-back': goBack(); break;
    case 'go-library': closeSheet(); goPage('library'); break;
    case 'open-inbox': openInbox(); break;
    case 'inbox-photo': { const f=$('#inboxFile'); if(f) f.click(); break; }
    case 'inbox-save': saveInbox(); break;
    case 'open-attach': openAttachSheet(); break;
    case 'attach-pick': { const f=$('#attachFile'); if(f) f.click(); break; }
    case 'attach-save': saveAttach(); break;
    case 'pick-topic': { const s=$('#inboxTag'); if(s){ s.value=id; toast('已改判为「'+id+'」'); } break; }
    case 'lib-filter': LIBFILTER.tag=id||''; renderLibrary(); break;
    case 'lib-answer': libAnswer(el); break;
    case 'lib-delete': {
      const it=(S.library||[]).find(x=>x.id===id);
      if(!confirm(it&&it.kind==='file'
        ? '删掉这份附件？（文件会从本机删除；关联的错题会保留文字，但附件链接会失效）'
        : '删掉这道随手录入的题？不影响任务进度和错题本。')) break;
      if(it&&it.fileKey){
        IMG.del(it.fileKey);
        (S.mistakes||[]).forEach(m=>{ if(m.fileKey===it.fileKey){ delete m.fileKey; delete m.fileName; delete m.fileType; } });
      }
      S.library=S.library.filter(x=>x.id!==id); save(); renderAll(); toast('已删除'); break; }
    case 'variants': openVariants(id); break;
    case 'var-answer': varAnswer(el); break;
    case 'var-again': openVariants(id,true); break;
    case 'toggle-dir': { const d=$('#dir-'+id); if(d) d.classList.toggle('hidden'); break; }
    case 'wrong-clear-filter': wrongClearFilter(); break;
    case 'test-ai': testAI(); break;
    case 'sync-now': doSyncNow(); break;
    case 'sync-test': testSync(); break;
    case 'close-sheet': closeSheet(); break;
    case 'toggle-stage': {
      const box=document.getElementById('ov-'+id); if(!box) break;
      box.classList.toggle('hidden');
      const tg=el.querySelector('.ov-toggle');
      if(tg) tg.textContent=box.classList.contains('hidden')?'▸ 展开每周任务':'▾ 收起每周任务';
      break; }
    case 'ov-expand': $$('.ov-list').forEach(x=>x.classList.remove('hidden'));
      $$('.ov-toggle').forEach(x=>x.textContent='▾ 收起每周任务'); break;
    case 'ov-collapse': $$('.ov-list').forEach(x=>x.classList.add('hidden'));
      $$('.ov-toggle').forEach(x=>x.textContent='▸ 展开每周任务'); break;
    /* v21 任务页 / 阶段总览：全局序号任务 */
    case 'wp-toggle': wpToggleTask(parseInt(el.dataset.no,10)); break;
    case 'wp-task': wpOpenTask(parseInt(el.dataset.no,10)); break;
    /* v36 · 自定义顺序 */
    case 'wp-order-up': wpOrderMove(parseInt(el.dataset.no,10),-1); break;
    case 'wp-order-down': wpOrderMove(parseInt(el.dataset.no,10),1); break;
    case 'wp-order-suggest': wpApplySuggest(); break;
    case 'wp-order-suggest-yes': {
      const seq=suggestWpOrder();
      if(Array.isArray(seq)&&seq.length===WPTASKS.length){ wpOrderSet(seq); closeSheet(); toast('✓ 已套用建议顺序，可继续点 ↓↑ 微调'); }
      break; }
    case 'wp-order-reset': wpOrderReset(); break;
    case 'rv-order-up': rvOrderMove(parseInt(el.dataset.no,10),-1); break;
    case 'rv-order-down': rvOrderMove(parseInt(el.dataset.no,10),1); break;
    case 'rv-order-reset': rvOrderReset(); break;
    case 'wp-view-week': wpViewWeek(el.dataset.v); break;
    /* v23 打钩确认 / 已完成预览与撤销 */
    case 'wp-done-yes': wpDoneYes(parseInt(el.dataset.no,10)); break;
    case 'wp-preview': wpOpenTask(parseInt(el.dataset.no,10)); break;
    case 'wp-undo': wpUndoTask(parseInt(el.dataset.no,10)); break;
    case 'wp-undo-yes': wpUndoYes(parseInt(el.dataset.no,10)); break;
    case 'done-list': openDoneList(); break;
    /* v25 跳过/延后 + 待补清单 */
    case 'wp-skip-open': wpSkipOpen(parseInt(el.dataset.no,10)); break;
    case 'wp-skip-save': wpSkipSave(parseInt(el.dataset.no,10)); break;
    case 'wp-unskip': wpUnskip(parseInt(el.dataset.no,10)); break;
    case 'skip-list': openSkipList(); break;
    /* v26 回炉卡：独立打钩，与本周回炉同步 */
    case 'task-card-tab': switchTaskCard(el.dataset.v); break;
    case 'rvq-done': rvqDone(el.dataset.mode); break;
    case 'rvq-done-open': rvqDoneOpen(el.dataset.k, el.dataset.mode); break;
    case 'rvq-done-save': rvqDoneSave(el.dataset.k, el.dataset.mode); break;
    case 'rvq-add-open': rvqAddOpen(); break;
    case 'rvq-add-save': rvqAddSave(); break;
    case 'rvq-grad-open': rvqGradOpen(); break;
    case 'rvq-grad-yes': rvqGradYes(el.dataset.k); break;
    case 'rvq-ungrad': rvqUngrad(el.dataset.k); break;
    case 'rvq-pin': rvqPin(el.dataset.k); break;
    case 'rvq-preview': rvqPreview(el.dataset.k); break;
    case 'rvq-questions': rvqQuestions(el.dataset.k); break;
    case 'rvq-togglegrad': RVQ_SHOW_GRAD=!RVQ_SHOW_GRAD; renderReview(); break;
    case 'rvq-per': rvqPer((rvqState().per%3)+1); break;
    case 'wp-add-rvq': rvqAddFromTask(parseInt(el.dataset.no,10)); break;
    case 'rv-toggle': rvToggle(parseInt(el.dataset.no,10)); break;
    case 'rv-questions': rvQuestions(parseInt(el.dataset.no,10)); break;
    case 'rv-done-yes': rvDoneYes(parseInt(el.dataset.no,10)); break;
    case 'rv-preview': rvPreview(parseInt(el.dataset.no,10)); break;
    case 'rv-undo': rvUndo(parseInt(el.dataset.no,10)); break;
    case 'rv-undo-yes': rvUndoYes(parseInt(el.dataset.no,10)); break;
    case 'rv-skip-open': rvSkipOpen(parseInt(el.dataset.no,10)); break;
    case 'rv-skip-save': rvSkipSave(parseInt(el.dataset.no,10)); break;
    case 'rv-unskip': rvUnskip(parseInt(el.dataset.no,10)); break;
    case 'rv-done-list': rvDoneList(); break;
    case 'rv-skip-list': rvSkipList(); break;
    case 'rv-view-week': rvViewWeek(el.dataset.v); break;
    case 'clear-cache': clearCacheAndReload(); break;
    case 'open-wrong-browse': openWrongBrowse(); break;
    case 'wrong-browse': openWrongBrowse(); break;
    case 'bf-quick': {
      BROWSE.quick=el.dataset.v||'';
      if(BROWSE.quick!=='custom'){ BROWSE.from=''; BROWSE.to=''; }
      BROWSE.collapsed={}; renderBrowse(); break; }
    case 'bf-topic': BROWSE.topic=el.dataset.v||''; BROWSE.collapsed={}; renderBrowse(); break;
    case 'bf-clear-dates': BROWSE.quick=''; BROWSE.from=''; BROWSE.to=''; renderBrowse(); break;
    case 'bf-clear': bfReset(); openWrongBrowse(); toast('筛选已清除'); break;
    case 'bf-select-all': { const l=bfFiltered(); l.forEach(m=>{BROWSE.sel[m.id]=true;});
      $$('.bf-check').forEach(c=>{ c.checked=true; });
      $$('.browse-card').forEach(c=>c.classList.add('picked'));
      bfSyncSel(l); break; }
    case 'bf-select-none': BROWSE.sel={};
      $$('.bf-check').forEach(c=>{ c.checked=false; });
      $$('.browse-card').forEach(c=>c.classList.remove('picked'));
      bfSyncSel(); break;
    case 'bf-select-group': {
      const k=el.dataset.g, l=bfFiltered();
      l.filter(m=>bfGroupKey(m)===k).forEach(m=>{BROWSE.sel[m.id]=true;});
      renderBrowse(); break; }
    case 'bf-redo-selected': startRedoQueue(bfSelectedIds(bfFiltered())); break;
    case 'bf-redo-filtered': startRedoQueue(bfFiltered().map(m=>m.id)); break;
    case 'bf-redo-group': startRedoQueue(bfFiltered().filter(m=>bfGroupKey(m)===el.dataset.g).map(m=>m.id)); break;
    case 'bf-toggle-group': {
      const k=el.dataset.g||''; BROWSE.collapsed[k]=!BROWSE.collapsed[k];
      const body=el.nextElementSibling; if(body) body.classList.toggle('hidden',!!BROWSE.collapsed[k]);
      const ar=el.querySelector('span'); if(ar) ar.textContent=(BROWSE.collapsed[k]?'▸ ':'▾ ')+k;
      break; }
    case 'view-wrong': openWrongDetail(id); break;
    case 'redo-one': startRedoQueue([id]); break;
    case 'redo-all': startRedoQueue(bfFiltered().map(m=>m.id)); break;
    case 'redo-submit': redoSubmit(id); break;
    case 'redo-verdict': redoVerdict(id,el.dataset.v==='ok'); break;
    case 'next-redo': nextRedo(); break;
    case 'calc-guide': openCalcGuide(id); break;
    case 'calc-practice': practiceCalcTag(id); break;
    case 'jump-first-wrong': {
      const w=document.querySelector('.q-wrong');
      if(w&&w.scrollIntoView) w.scrollIntoView({behavior:'smooth',block:'center'});
      break; }
    case 'open-calc': openCalc(id); break;
    case 'open-word': openWord(id); break;
    case 'open-task': openTaskDetail(id); break;
    case 'complete-task': completeTask(id); closeSheet(); break;
    case 'set-current': S.currentId=id; save(); closeSheet(); renderAll(); toast('已设为当前任务'); break;
    case 'toggle-done': {
      e.stopPropagation();
      if(S.completed[id]){ if(confirm('取消该任务的完成标记？')){ delete S.completed[id]; S.currentId=id; save(); renderAll(); } }
      else completeTask(id);
      break; }
    case 'gen-paper': genPaper((PAPER&&PAPER.fixedTag)||null); break;
    case 'regen-paper': genPaper(PAPER?PAPER.tag:null); break;
    case 'submit-paper': submitPaper(); break;
    case 'word-photo': $('#wordFile').click(); break;
    case 'word-ocr': runOCR(); break;
    case 'word-verdict': saveWord(el.dataset.v); break;
    case 'review-ok': reviewMistake(id,true); renderAll(); toast('✓ 记一次做对'); break;
    case 'review-fail': reviewMistake(id,false); renderAll(); toast('已重置复习周期（第 1/2/4 周重新排）'); break;
    case 'edit-wrong': openWrongEdit(id); break;
    case 'save-wrong-edit': {
      const m=S.mistakes.find(x=>x.id===id); if(!m) break;
      m.reason=$('#edReason').value; m.note=$('#edNote').value.trim();
      m.correctAnswer=$('#edCorrect').value.trim(); m.childAnswer=$('#edChild').value.trim();
      save(); goBack(); renderAll(); toast('已保存'); break; }
    case 'export-print': exportPrint(); break;
    case 'export-wrong-csv': exportCSV(); break;
    case 'backup': backup(); break;
    case 'restore': $('#restoreFile').click(); break;
    case 'reset': if(confirm('⚠ 将清空全部任务进度、练习记录和错题（含图片），且不可恢复。建议先导出备份。确定清空？'))
      { S=blank(); save(); IMG.clear(); renderAll(); toast('已清空'); } break;
    case 'go-plan': goPage('plan'); break;
    case 'daily-calc': { const t=TASKMAP[id]; if(t){ openCalc(t.id, makeDailyCalc(t)); logToday(t.id,{calc:true},activeDate()); } break; }
    case 'daily-word': { const t=TASKMAP[id]; if(t){ openWord(t.id); logToday(t.id,{word:true},activeDate()); } break; }
    case 'open-mastery': openMasteryTest(id); break;
    case 'week-review': { const w=weekDaysOf(activeDate()); BROWSE.quick='custom'; BROWSE.from=w[0]; BROWSE.to=w[6]; openWrongBrowse(); break; }
    case 'submit-mastery': submitMastery(); break;
    case 'mt-verdict': { const i=+el.dataset.i; if(MT&&MT.items[i]){ MT.items[i].verdict = el.dataset.v==='1'; renderMastery(); } break; }
  }
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='dayPick'){ setActiveDate(t.value); return; }
  if(t.id==='restoreFile'&&t.files[0]){ restore(t.files[0]); t.value=''; return; }
  if((t.id==='wordFile'||t.id==='inboxFile')&&t.files[0]){ handlePhoto(t.files[0]); return; }
  if(t.id==='attachFile'&&t.files[0]){ attachFilePicked(t.files[0]); return; }
  if(t.id==='wuFile'&&t.files[0]){ weekUploadPicked(t.files[0]); t.value=''; return; }
  if(t.id==='wuFFile'&&t.files[0]){ weekFilePicked(t.files[0]); t.value=''; return; }
  if(t.id==='wuFTopic'){ updateFileSeqHint(); return; }
  if(t.id==='taskStageFilter'||t.id==='taskStateFilter'){ renderTasks(); return; }
  if(t.id==='rvRoundFilter'||t.id==='rvStateFilter'||t.id==='rvSort'){ renderReview(); return; }
  if(t.id==='inboxWrong'){ const w=$('#inboxReasonWrap'); if(w) w.classList.toggle('hidden',!t.checked); return; }
  if(t.id==='attachToWrong'){ const w=$('#attachReasonWrap'); if(w) w.classList.toggle('hidden',!t.checked); return; }
  if(t.id==='bfFrom'||t.id==='bfTo'){
    BROWSE.from=$('#bfFrom')?$('#bfFrom').value:''; BROWSE.to=$('#bfTo')?$('#bfTo').value:'';
    BROWSE.quick='custom'; BROWSE.collapsed={}; renderBrowse(); return; }
  if(t.classList&&t.classList.contains('bf-check')){
    if(t.checked) BROWSE.sel[t.dataset.id]=true; else delete BROWSE.sel[t.dataset.id];
    const card=t.closest?t.closest('.browse-card'):null;
    if(card&&card.classList) card.classList.toggle('picked',!!t.checked);
    bfSyncSel(); return; }
  const bfMap={bfStage:'stage',bfReason:'reason',bfType:'type',bfGroup:'group',bfSort:'sort'};
  if(bfMap[t.id]){ BROWSE[bfMap[t.id]]=t.value; BROWSE.collapsed={}; renderBrowse(); return; }
  if(t.classList&&t.classList.contains('paper-reason')){ setMistakeField(t.dataset.id,'reason',t.value); return; }
  if(t.classList&&t.classList.contains('paper-note')){ setMistakeField(t.dataset.id,'note',t.value.trim()); return; }
  if(t.classList&&t.classList.contains('lib-retag')){
    const it=(S.library||[]).find(x=>x.id===t.dataset.id);
    if(it){ it.tag=t.value; it.auto=false; save(); renderAll(); toast('已改判到「'+t.value+'」'); }
    return;
  }
  if(t.id==='libFilterTag'){ LIBFILTER.tag=t.value; renderLibrary(); return; }
  const FILTERS=['fStage','fTopic','fTag','fReason','fStatus','fType','fDateQuick','fDateFrom','fDateTo','fSort','fGroup','fKeyword'];
  if(FILTERS.indexOf(t.id)>=0){
    t.dataset.v=t.value;
    if((t.id==='fDateFrom'||t.id==='fDateTo')&&t.value){ const q=$('#fDateQuick'); if(q){ q.value='custom'; q.dataset.v='custom'; } }
    renderWrong(); return;
  }
  const map={setCalc:'calcThreshold',setWord:'wordThreshold',setOral:'oralCount',setWritten:'writtenCount'};
  if(map[t.id]){ S.settings[map[t.id]]=clamp(parseInt(t.value,10)||0,0,t.id==='setOral'||t.id==='setWritten'?60:100); save(); renderHome(); return; }
  const sw={setRequireWord:'requireWord',setAllowSkip:'allowSkip',setNotify:'notify',setAiEnabled:'aiEnabled'};
  if(sw[t.id]){ S.settings[sw[t.id]]=t.checked; save(); if(sw[t.id]==='notify'&&t.checked) maybeNotify(); renderHome(); return; }
  const aiMap={setAiEndpoint:'aiEndpoint',setAiModel:'aiModel',setAiKey:'aiKey'};
  if(aiMap[t.id]){ S.settings[aiMap[t.id]]=String(t.value||'').trim(); save(); return; }
  if(t.id==='setRepo'){ SYNC.setRepo(t.value); return; }
  if(t.id==='setToken'){ SYNC.setToken(t.value.trim()); updateSyncChip('令牌已保存'); return; }
  if(t.classList&&t.classList.contains('pa')){
    const p=prog(t.dataset.id), f=t.dataset.pa;
    p[f]=t.value||null; save(); renderPlan(); return;
  }
  if(t.id==='dailyFocus'||t.id==='dailyWord'){
    const id=t.dataset.task||(currentTask()||{}).id; if(!id) return;
    const d=t.dataset.date||activeDate();
    logToday(id, t.id==='dailyFocus'?{topicFocus:t.value}:{word:t.checked}, d); return; }
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='inboxText'){ updateGuess(); return; }
  if(t.id==='fKeyword'){ renderWrong(); return; }
  if(t.id==='bfKeyword'){ BROWSE.keyword=t.value; BROWSE.collapsed={}; renderBrowse(); return; }
  if(t.id==='libFilterKw'){ LIBFILTER.kw=t.value; renderLibrary(); return; }
});
document.addEventListener('keydown',e=>{ if(e.key==='Escape') goBack(); });

/* ==================== v20 · 94 周打卡主线 ====================
   数据见 weekplan.js（window.WEEK_PLAN）。旧 114 任务 / 32 块路径全部保留，只是不再是打卡主线。
   状态：S.week = { cur, done:{key:实际打钩日期}, calc:{key:[{tag,n}]}, gate:{} }
   key 形如 W01/v0（视频）、W01/c/2026-11-16（某日计算）、W01/upload、W17/gate。
*/
const WP = window.WEEK_PLAN || { weeks:[], gateWeeks:{} };
const WPW = WP.weeks || [];
const WP_END = WPW.length ? WPW[WPW.length-1].end : addDays(TODAY(), 600);
const WP_START = WP.start || (WPW.length ? WPW[0].start : TODAY());
const pad2 = n => String(n).padStart(2,'0');

/* ==================== v21 · 全局任务序号（按执行表顺序，前一项没完成就锁住后一项） ====================
   视频主条目按周→周内顺序编号 01..N；阶段测试周作为关卡插入同一序列。
   日期/周次只是基准：落下就停在原地继续当前项，绝不随日历自动跳过。
   当天「视频 / 计算 / 错题」三类互不锁，先做哪个都行；只有视频之间按序号串行。 */
function buildWPTasks(){
  const list=[];
  WPW.forEach(w=>{
    (w.videos||[]).filter(v=>!v.opt).forEach((v,vi)=>{
      list.push({ no:list.length+1, w:w.w, kind:'video', vi, key:`W${pad2(w.w)}/v${vi}`,
                  title:v.t, stage:w.stage, main:w.main||'' });
    });
    if(Object.prototype.hasOwnProperty.call(WP.gateWeeks||{},String(w.w))){
      list.push({ no:list.length+1, w:w.w, kind:'gate', key:`W${pad2(w.w)}/gate`,
                  title:(WP.gateWeeks||{})[String(w.w)]||'阶段达标测试', stage:w.stage, main:w.main||'' });
    }
  });
  /* v36 · 新学专题补充：页码问题（培优A 三下 第21讲，执行表漏排）。
     用户明确「是新学专题、不是回炉」，所以进主任务序列，不打乱 01→N 的原编号基准。 */
  list.push({ no:list.length+1, w:2, kind:'video', vi:'x', key:'EX/page',
              title:'培优A 三下 第21讲《页码问题》（新学专题）', stage:'三上',
              main:'新学专题：一本书从第 1 页编到最后一页一共用了多少个数字；已知页码总数反求页数。先按 1 位 / 2 位 / 3 位页码分段，再累加。' });
  /* v38 · origNo = 执行表原始编号，一旦建好永不改变；t.no 只是当前显示位置，拖动会重编。
     这样拖动后编号仍显示原始序号，家长一眼看出「这项本来在第几位」。 */
  list.forEach((t,i)=>{ t.origNo=i+1; });
  return list;
}
const WPTASKS=buildWPTasks();
/* 显示编号：按内部位置 no 查回任务的原始编号。打钩/拖动逻辑仍用 t.no，不受影响。 */
function wpDispSeq(n){ const t=WPTASKS.find(x=>x.no===n); return wpSeq(t&&t.origNo?t.origNo:n); }
const WPSTAGES=[...new Set(WPW.map(w=>w.stage))];

/* ==================== v26 · 回炉卡 ====================
   回炉专题按执行表 94 周顺序单独成卡；与「本周打卡 → 回炉专题」共用 ws.done['W##/review']，
   所以两张卡打钩同步。延后记在 ws.skip['W##/review']，不占主任务序列。 */
function rvRoundOf(name){
  if(/三轮/.test(name)) return '三轮';
  if(/二轮/.test(name)) return '二轮';
  if(/收口/.test(name)) return '收口';
  return '一轮';
}
function rvTopicOf(name){
  /* 只去掉末尾的「（一轮）/（二轮）/（三轮·重点）/（收口）」，保留（倒推）等说明 */
  return String(name||'').replace(/（[^）]*(一轮|二轮|三轮·重点|收口)[^）]*）$/,'').trim();
}
function buildReviewTasks(){
  const list=[];
  WPW.forEach(w=>{
    /* 大部分周 1 个专题；W94 是同一句话被拆成两段，拼回去 */
    const raw=(w.review||[]).filter(Boolean).join('');
    if(!raw) return;
    const round=rvRoundOf(raw);
    const topic=rvTopicOf(raw);
    list.push({ no:list.length+1, w:w.w, key:`W${pad2(w.w)}/review`,
                title:topic, round, stage:w.stage,
                start:w.start, due:w.end, how:w.reviewHow||'' });
  });
  list.forEach((t,i)=>{ t.origNo=i+1; });  /* v38 原始回炉编号，拖动不改 */
  return list;
}
/* v28 · IMA 错题集里有、94 周执行表没收进去的分数类专题。
   不占用 01→94 主序号，key 独立，不同步「本周打卡」（本周那格对应的是执行表原有专题）。 */
const RVBONUS=(function(){
  const spec=[
    {w:6, title:'分数意义与比较（补充）',
     intro:'把一个整体平均分成几份，取其中 1 份或几份就是分数。分母相同看分子，分子相同看分母；还要分清「1/2 米」是具体长度，「全程的 5/7」是份数。',
     signal:'看到「涂色部分用分数表示」「比较两个分数大小」「用去的 1/2 米和剩下的 5/7 哪个长」「同样多的水占杯子 1/4 和 3/4 哪个杯子大」就是这一类。',
     examples:[
       {q:'一根绳子用去 1/2 米，还剩这根绳子的 5/7。用去的和剩下的比，哪个长？',
        sol:['「还剩全程的 5/7」表示把全长平均分成 7 份，剩下 5 份。','用去的占全长 1 − 5/7 = 2/7 份。','2/7 < 5/7，所以剩下的长。','注意：这里的 1/2 米是具体长度，不能直接和 5/7 比大小。'],ans:'剩下的长'},
       {q:'甲、乙两个杯子盛同样多的水。甲杯的水占杯子的 1/4，乙杯的水占杯子的 3/4。哪个杯子大？',
        sol:['两杯水一样多。','同样多的水，占杯子的份数越小，说明杯子越大。','1/4 < 3/4，所以甲杯大。'],ans:'甲杯大'},
       {q:'在横线上填「>」「<」或「=」：5/9 ○ 4/9；3/7 ○ 3/5。',
        sol:['分母相同比分子：5 > 4，所以 5/9 > 4/9。','分子相同比分母：分母越小分数越大，7 > 5，所以 3/7 < 3/5。'],ans:'5/9 > 4/9；3/7 < 3/5'}]},
    {w:10, title:'分数约分与加减（补充）',
     intro:'约分是把分子分母同时除以同一个数，化到不能再约为止；同分母分数相加减，分母不变、分子相加减。',
     signal:'看到「约分成最简分数」「1/2 + 1/4 = 」这类分数计算题就是这一类。',
     examples:[
       {q:'把 21/36、15/45、12/18、20/30 约成最简分数。',
        sol:['21/36 分子分母同除以 3，得 7/12（7 和 12 互质）。','15/45 同除以 15，得 1/3。','12/18 同除以 6，得 2/3。','20/30 同除以 10，得 2/3。'],ans:'7/12；1/3；2/3；2/3'},
       {q:'计算：1/2 + 1/4 = ?；3/8 + 1/8 = ?',
        sol:['1/2 + 1/4 分母不同，先通分：1/2 = 2/4，2/4 + 1/4 = 3/4。','3/8 + 1/8 分母相同，分母不变分子相加：3 + 1 = 4，得 4/8。','4/8 要约分，得 1/2。'],ans:'3/4；1/2'}]},
    {w:55, title:'必胜策略（补充）',
     intro:'两人轮流从 1 往后报数（或轮流取棋子），每次只能报 1～2 个，比谁先报到某个数谁输或谁赢。解法是倒着推：先确定自己要停在哪些数上，再决定先报还是后报；之后每轮和对方凑成固定个数（每次 1～2 个就凑 3 个），一路停在关键数上，把对方逼到没得选。',
     signal:'看到「每人每次报 1～2 个数」「谁先数到 20 谁就输」「先报还是后报才能赢」「轮流取棋子，取到最后一个赢或输」就是必胜策略。',
     examples:[
       {q:'两人从 1 开始轮流往后报数，每人每次只能报 1 个或 2 个连续自然数，谁先报到 20 谁就输。你应该先报还是后报？怎么报才能赢？',
        sol:['目标是让对方最后被迫报到 20，所以你要抢先把报到 19。','每人每次报 1～2 个，你能控制两人一轮合起来正好 3 个：对方报 1 个你就报 2 个，对方报 2 个你就报 1 个。','先报，第一次只报「1」。之后每轮凑成 3 个，你报完总是停在 1、4、7、10、13、16、19。','你报到 19 后，对方不管报 1 个还是 2 个，都只能报到 20，对方输。'],ans:'先报。先报「1」，以后对方报 1 个你报 2 个、对方报 2 个你报 1 个，保证自己停在 1、4、7、10、13、16、19，最后逼对方报到 20'},
       {q:'改成从 1 报到 30，谁报到 30 谁输，每次还是报 1～2 个数。先报还是后报？',
        sol:['要让对方报到 30，你要停在 29。','还是每轮凑 3 个，所以要停的数是 2、5、8、…、29（除以 3 都余 2）。','先报「1、2」两个数，之后对方报 1 你报 2、对方报 2 你报 1。','最后你停在 29，对方只能报 30，对方输。'],ans:'先报。先报「1、2」，之后每轮凑 3 个，停在 2、5、8、…、29，逼对方报到 30'},
       {q:'如果规则改成「谁先报到 30 谁赢」，还是每次报 1～2 个数，应该先报还是后报？',
        sol:['这次目标数 30 是要自己抢到，所以思路反过来。','30 正好是 3 的倍数，让后手来凑整轮：对方报 1 个你报 2 个，对方报 2 个你报 1 个。','你报完总是停在 3、6、9、…、30，最后报到 30 的就是你。','记住规律：报到输要抢在目标数前一个关键数；报到赢要看目标数是不是 3 的倍数。'],ans:'后报。对方报 1 你报 2、对方报 2 你报 1，每轮合计 3 个，你停在 3、6、…、30，报到 30 你赢'}]},
    {w:75, title:'等量代换（补充）',
     intro:'用已知的一半关系把未知换成已知：先把大的量换成小的量，或反过来。核心是"以物换物"，抓牢一句"谁等于谁"就能一路替换下去。',
     signal:'看到「3 个苹果和 2 个梨一样重」「1 头牛换 4 只羊，1 只羊换 3 只鸡」就是等量代换。',
     examples:[
       {q:'3 个苹果的重量等于 2 个梨的重量。1 个梨重 150 克，1 个苹果重多少克？',
        sol:['2 个梨重 150 × 2 = 300 克。','3 个苹果也是 300 克。','1 个苹果 = 300 ÷ 3 = 100 克。'],ans:'100 克'},
       {q:'1 头牛可以换 4 只羊，1 只羊可以换 3 只鸡。1 头牛可以换多少只鸡？',
        sol:['1 头牛 = 4 只羊。','每只羊 = 3 只鸡，4 只羊 = 4 × 3 = 12 只鸡。','所以 1 头牛 = 12 只鸡。'],ans:'12 只鸡'}]},
    {w:10, title:'错中求解（补充）',
     intro:'做题时把某个数字看错了，得到错误结果，要倒推正确结果。方法：先算"看错的数比正确的数多（少）多少"，再把这个差加回或减掉；乘法除法先用错误结果求出另一个因数。',
     signal:'看到「把加数十位上的 3 看成 8，结果是 562，正确结果是多少」「把因数 12 看成 21」就是错中求解。',
     examples:[
       {q:'做加法时，把一个加数十位上的 3 错看成 8，算出的和是 562。正确的和是多少？',
        sol:['十位上的 3 看成 8，这个加数被看大了 80 − 30 = 50。','和也就跟着大了 50。','正确的和 = 562 − 50 = 512。'],ans:'512'},
       {q:'做减法时，把减数的个位 6 错看成 9，算出的差是 324。正确的差是多少？',
        sol:['减数由 6 看成 9，被看大了 3。','减数变大，差就变小了 3。','正确的差 = 324 + 3 = 327。'],ans:'327'},
       {q:'做乘法时，把一个因数 12 错看成 21，得到的积是 252。正确的积是多少？',
        sol:['先求另一个因数：252 ÷ 21 = 12。','再用正确的因数：12 × 12 = 144。'],ans:'144'}]}
  ];
  return spec.map((s,i)=>{
    const wk=WPW.find(x=>x.w===s.w)||{};
    return {no:95+i, origNo:95+i, bonusNo:i+1, w:s.w, key:'W'+pad2(s.w)+'/bonus-review', title:s.title,
            round:'补充', stage:wk.stage||'补充', start:wk.start||'', due:wk.end||'',
            how:'周末抽 3 题线下做，连对 2 次再打钩', bonus:true,
            guide:{intro:s.intro,signal:s.signal,examples:s.examples}};
  });
})();
const RVTASKS=buildReviewTasks().concat(RVBONUS);
function rvLabel(t){ return t&&t.bonus ? '补充 '+t.bonusNo+' · '+t.title : (t?'第 '+wpSeq(t.origNo||t.no)+' 项 · '+t.title:''); }

/* ==================== v39 · 回炉队列（家长按纸质错题合集线下执行） ====================
   回炉卡不再是 94 项排死的日历，而是一个轮转队列：同名专题合并（约 40 项）。
   排序＝最久没做排最前；本周推 1 个；做完排到队尾；错题多选「下周继续」置顶；
   整个专题的错题全连对 2 次后点「毕业」，移出队列；新学任务点「加入回炉」置顶。
   每个专题只存 4 个字段：title / lastWeek（上次做的周）/ graduated / pin（置顶）。
   哪道题连对几次、哪道还错——家长在纸质合集上记，系统完全不碰。 */
const RVQ_PER_WEEK=1;
let RVQ_SHOW_GRAD=false;
function rvqKeyOf(title){ return rvTopicOf(title)||String(title||'').trim(); }
function rvqNameOfTask(t){
  const m=String(t&&t.title||'').match(/《([^》]+)》/);
  return m?m[1].trim():String(t&&t.title||'').trim();
}
function rvqState(){
  const ws=weekState();
  if(!ws.rvq||typeof ws.rvq!=='object') ws.rvq={items:{},per:RVQ_PER_WEEK};
  if(!ws.rvq.items||typeof ws.rvq.items!=='object') ws.rvq.items={};
  if(!(ws.rvq.per>=1&&ws.rvq.per<=3)) ws.rvq.per=RVQ_PER_WEEK;
  return ws.rvq;
}
function rvqInit(){
  const q=rvqState(), items=q.items;
  if(Object.keys(items).length) return q;   /* 已建过，不重复初始化 */
  const done=weekState().done;
  RVTASKS.forEach(t=>{
    const k=rvqKeyOf(t.title);
    if(!k||items[k]) return;
    items[k]={ title:rvTopicOf(t.title)||String(t.title).trim(),
               lastWeek:null, graduated:false, pin:false, pinSeq:0,
               born:t.w||1, from:t.bonus?'bonus':'plan' };
    /* 温和迁移：老版本在这一周打过回炉钩的，视作那周做过（同名多轮取最早） */
    if(done[t.key]){ const lw=Number(t.w)||null; if(lw&&(items[k].lastWeek==null||lw<items[k].lastWeek)) items[k].lastWeek=lw; }
  });
  return q;
}
function rvqRank(it){
  if(it.graduated) return 1e9;
  if(it.pin) return -1e6+(Math.min(it.pinSeq||0,999999)/1e6);
  return (it.lastWeek==null?-1:it.lastWeek);
}
function rvqSorted(){
  const q=rvqInit();
  return Object.keys(q.items).map(k=>Object.assign({key:k},q.items[k])).sort((a,b)=>{
    const ra=rvqRank(a), rb=rvqRank(b);
    if(ra!==rb) return ra-rb;
    return (a.born||0)-(b.born||0)||a.key.localeCompare(b.key,'zh');
  });
}
function rvqCurrent(){ return rvqSorted().filter(x=>!x.graduated).slice(0,rvqState().per||1); }
/* v40：完成不再直接落库——先弹「完成记录」框（时间自动带出，做题数/错题数/备注选填）。
   任何专题都能打钩完成（不必等轮到）：队列每一项都有「✓ 打钩完成」，完成后排到队尾。
   本周推荐的批量完成走同一个记录框，keys 用 | 分隔传进弹窗。 */
function rvqDone(mode){
  const cur=rvqCurrent();
  if(!cur.length){ toast('队列里没有待做专题'); return; }
  rvqDoneOpen(cur.map(x=>x.key).join('|'), mode);
}
function rvqDoneOpen(keysStr, mode){
  const keys=String(keysStr||'').split('|').filter(Boolean);
  const q=rvqState();
  const names=keys.map(k=>q.items[k]&&q.items[k].title).filter(Boolean);
  if(!names.length){ toast('找不到这个专题，请刷新后再试'); return; }
  const w=wkViewWeek(), at=activeDate();
  openSheet('回炉完成 · 记一笔', `<div class="card">
    <p class="hint">专题：<b>${names.map(esc).join('、')}</b></p>
    <p class="hint">完成时间：<b>${esc(at)}</b>（第 ${w} 周）· 下面的记录<b>想填就填，不填也能完成</b>；题和对错主要记在纸上，这里只留个大概。</p>
    <label class="lbl">本次做了几题（选填）</label>
    <input type="number" inputmode="numeric" min="0" id="rvqdTotal" placeholder="如 5">
    <label class="lbl">其中错了几题（选填）</label>
    <input type="number" inputmode="numeric" min="0" id="rvqdWrong" placeholder="如 2">
    <label class="lbl">本次情况备注（选填）</label>
    <input type="text" id="rvqdNote" placeholder="如：和差问题画线段图还不熟，下周再做">
    <div class="btn-row">
      <button class="btn" data-action="rvq-done-save" data-k="${esc(keysStr)}" data-mode="${mode||'tail'}">✓ 确认完成 · ${mode==='next'?'下周继续':'排到队尾'}</button>
      <button class="btn ghost" data-action="close-sheet">取消</button>
    </div>
  </div>`);
}
function rvqDoneSave(keysStr, mode){
  const keys=String(keysStr||'').split('|').filter(Boolean);
  const q=rvqInit(), w=wkViewWeek(), at=activeDate();
  const total=($('#rvqdTotal')&&$('#rvqdTotal').value.trim())||'';
  const wrong=($('#rvqdWrong')&&$('#rvqdWrong').value.trim())||'';
  const note=($('#rvqdNote')&&$('#rvqdNote').value.trim())||'';
  keys.forEach(k=>{
    const it=q.items[k]; if(!it) return;
    if(!Array.isArray(it.logs)) it.logs=[];
    it.logs.push({at, wk:w, total, wrong, note});
    it.lastWeek=w;
    if(mode==='next'){ q.pinSeq=(q.pinSeq||0)+1; it.pin=true; it.pinSeq=q.pinSeq; }
    else { it.pin=false; it.pinSeq=0; }
  });
  const ws=weekState(); ws.done['W'+pad2(w)+'/review']=at;
  save(); closeSheet(); renderAll();
  toast('✓ 完成已记录 · '+(mode==='next'?'下周继续排最前':'排到队尾'));
}
/* v40：家长自己新增的回炉专题（原来学过、但不在执行表清单里）。
   key 加 custom: 前缀避免和同名合并冲突；lastWeek=null 让它自然排到最前，做完同样排到队尾。 */
function rvqAddOpen(){
  openSheet('新增回炉专题', `<div class="card">
    <p class="hint">原来学过、但不在回炉清单里的专题，加进来后就能像其它专题一样<b>打钩完成、记做题情况、毕业</b>。完成后同样排到队尾。</p>
    <label class="lbl">专题名（必填）</label>
    <input type="text" id="rvqaName" placeholder="如：循环小数">
    <label class="lbl">题意说明（选填）</label>
    <input type="text" id="rvqaNote" placeholder="一句话说明这是什么专题">
    <div class="btn-row">
      <button class="btn" data-action="rvq-add-save">加入回炉队列</button>
      <button class="btn ghost" data-action="close-sheet">取消</button>
    </div>
  </div>`);
}
function rvqAddSave(){
  const name=($('#rvqaName')&&$('#rvqaName').value.trim())||'';
  const note=($('#rvqaNote')&&$('#rvqaNote').value.trim())||'';
  if(!name){ toast('请填专题名'); return; }
  const key='custom:'+name, q=rvqInit();
  if(q.items[key]){ toast('这个专题已经在队列里了'); closeSheet(); return; }
  q.items[key]={ title:name, lastWeek:null, graduated:false, pin:false, pinSeq:0,
                 born:wkViewWeek(), from:'custom', note, logs:[] };
  save(); closeSheet(); renderAll();
  toast('✓ 已加入回炉队列：'+name);
}
/* 完成记录：最近一次摘要 + 详情里的历史列表 */
function rvqLastLog(it){
  const a=(it&&it.logs)||[];
  return a.length?a[a.length-1]:null;
}
function rvqLogLine(l){
  if(!l) return '';
  return `${esc(l.at)}${l.total?' · 做 '+esc(l.total)+' 题':''}${l.wrong?' · 错 '+esc(l.wrong)+' 题':''}${l.note?' · '+esc(l.note):''}`;
}
function rvqLogHTML(it){
  const a=((it&&it.logs)||[]).slice().reverse();
  if(!a.length) return '<p class="hint">还没有完成记录。做完点「✓ 打钩完成」，就能留下时间和做题情况。</p>';
  return a.slice(0,12).map(l=>`<div class="rvq-log"><b>${esc(l.at)}</b> · 第 ${l.wk} 周${l.total?' · 做 '+esc(l.total)+' 题':''}${l.wrong?' · 错 '+esc(l.wrong)+' 题':''}${l.note?`<div class="rvq-log-note">${esc(l.note)}</div>`:''}</div>`).join('');
}
function rvqGraduate(key){
  const q=rvqInit(), it=q.items[key]; if(!it) return;
  it.graduated=true; it.pin=false; it.pinSeq=0;
  save(); renderAll(); toast('🎓 '+it.title+' 已毕业，移出回炉队列');
}
function rvqUngrad(key){
  const q=rvqInit(), it=q.items[key]; if(!it) return;
  it.graduated=false; it.lastWeek=null; it.pin=false;
  save(); renderAll(); toast(it.title+' 已放回回炉队列');
}
function rvqPin(key){
  const q=rvqInit(), it=q.items[key]; if(!it) return;
  if(it.graduated){ toast('已毕业的专题请先放回队列'); return; }
  if(it.pin){ it.pin=false; it.pinSeq=0; toast('已取消置顶'); }
  else { q.pinSeq=(q.pinSeq||0)+1; it.pin=true; it.pinSeq=q.pinSeq; toast('已置顶，下周先做'); }
  save(); renderAll();
}
function rvqAddFromTask(no){
  const t=WPTASKS.find(x=>x.no===no); if(!t) return;
  const name=rvqNameOfTask(t), key=rvqKeyOf(name)||name;
  if(!key){ toast('这个任务没有可用的专题名'); return; }
  const q=rvqInit(), it=q.items[key];
  if(it){
    it.graduated=false; q.pinSeq=(q.pinSeq||0)+1; it.pin=true; it.pinSeq=q.pinSeq;
    toast('「'+name+'」已在队列，已置顶下周先做');
  } else {
    q.pinSeq=(q.pinSeq||0)+1;
    q.items[key]={ title:name, lastWeek:null, graduated:false, pin:true, pinSeq:q.pinSeq, born:wkViewWeek(), from:'task' };
    toast('✓ 已加入回炉队列：'+name+'（置顶，下周先做）');
  }
  save(); closeSheet(); renderAll();
}
function rvqPer(n){ const q=rvqInit(); q.per=Math.max(1,Math.min(3,n||1)); save(); renderAll(); toast('每周回炉 '+q.per+' 个专题'); }
function rvqQuestionsHTML(it){
  return rvQuestionsHTML({ title:it.title, key:it.key, bonus:false });
}

/* ==================== v36 · 自定义学习顺序 ====================
   排序只改「列表显示顺序 + 建议当前项」，底层 WPTASKS / RVTASKS 的 key、周次、日期都不动。
   打钩/跳过全按 key 存（W##/v#、W##/review），所以拖动重排不会丢任何进度。
   order 存的是 key 数组（顺序表），存 S.week.wpOrder / S.week.rvOrder，随跨设备同步一起走。 */
const WP_KEYS = WPTASKS.map(t=>t.key);
const RV_KEYS = RVTASKS.map(t=>t.key);
/* 建议顺序：把用户点名的几处挪好，其余保持执行表原序；只列「被移动过的 key 的目标位置」。
   生成办法：先按建议序列安置这些 key，再把没提到的 key 按原序填回剩余位置，保证不漏项。 */
const SUGGEST_WP_MOVES = [
  /* 小数巩固期把「行程 / 页码」提前；难懂的整除进阶、循环小数后移到分数之后 */
  {key:'W06/v0', after:'W02/v1'},   /* 行程问题：小数之后就学 */
  {key:'W06/v1', after:'W06/v0'},   /* 相遇追及 */
  {key:'EX/page', after:'W06/v1'},  /* 页码问题（新学专题）紧随行程 */
  {key:'W03/v1', after:'W27/v0'},   /* 整除特征进阶(11/7/13、试除法)缓一缓 → 挪到行程进阶之后 */
  {key:'W02/v2', after:'W05/v1'},   /* 循环小数 → 分数认识+分数加减之后（1/3=0.333…才懂） */
  {key:'W04/v0', after:'W05/v0'}    /* 公因数公倍数 → 分数认识之后 */
];
function suggestWpOrder(){
  const order=WP_KEYS.slice();
  /* 依次执行移动：先摘出来，再插到锚点 key 之后 */
  SUGGEST_WP_MOVES.forEach(mv=>{
    const i=order.indexOf(mv.key); if(i<0) return;
    order.splice(i,1);
    const j=order.indexOf(mv.after);
    if(j<0) order.push(mv.key); else order.splice(j+1,0,mv.key);
  });
  return order;
}
/* 按 key 顺序表原地重排某个数组，并重编 no（打钩按 key，不受影响） */
function orderByKeys(arr, keys){
  if(!Array.isArray(keys)||keys.length!==arr.length) return arr;
  const map={}; arr.forEach(t=>map[t.key]=t);
  const out=[]; keys.forEach(k=>{ if(map[k]) out.push(map[k]); });
  arr.forEach(t=>{ if(out.indexOf(t)<0) out.push(t); });  /* 兜底：不漏项 */
  out.forEach((t,i)=>{ t.no=i+1; });  /* 显示序号跟随新顺序 */
  for(let i=0;i<arr.length;i++) arr[i]=out[i];  /* 原地写回：保持引用一致 */
  return arr;
}
function wpOrderGet(){ const ws=weekState(); return (ws.wpOrder&&ws.wpOrder.length===WPTASKS.length)?ws.wpOrder:null; }
function rvOrderGet(){ const ws=weekState(); return (ws.rvOrder&&ws.rvOrder.length===RVTASKS.length)?ws.rvOrder:null; }
function wpOrderSet(keys){ const ws=weekState(); ws.wpOrder=keys.slice(); save(); renderAll(); }
function rvOrderSet(keys){ const ws=weekState(); ws.rvOrder=keys.slice(); save(); renderAll(); }
function wpOrderReset(){ const ws=weekState(); delete ws.wpOrder; save(); renderAll(); toast('任务卡已恢复执行表默认顺序'); }
function rvOrderReset(){ const ws=weekState(); delete ws.rvOrder; save(); renderAll(); toast('回炉卡已恢复默认顺序'); }
/* 移动一项：dir=-1 上移 / +1 下移；按当前显示顺序算，落库的是 key 序列 */
function wpOrderMove(no,dir){
  const seq=wpOrderGet()||WP_KEYS.slice();
  const cur=WPTASKS.find(t=>t.no===no); if(!cur) return;
  const i=seq.indexOf(cur.key); const j=i+dir;
  if(i<0||j<0||j>=seq.length) return;
  const x=seq[i]; seq[i]=seq[j]; seq[j]=x; wpOrderSet(seq);
}
function rvOrderMove(no,dir){
  const seq=rvOrderGet()||RV_KEYS.slice();
  const cur=RVTASKS.find(t=>t.no===no); if(!cur) return;
  const i=seq.indexOf(cur.key); const j=i+dir;
  if(i<0||j<0||j>=seq.length) return;
  const x=seq[i]; seq[i]=seq[j]; seq[j]=x; rvOrderSet(seq);
}
/* 显示用的任务数组（按自定义顺序）。orderByKeys 原地重编 t.no，所有按 no 的逻辑自动一致。 */
function wpView(){ if(wpOrderGet()) orderByKeys(WPTASKS,wpOrderGet()); return WPTASKS; }
function rvView(){ if(rvOrderGet()) orderByKeys(RVTASKS,rvOrderGet()); return RVTASKS; }
/* 页面加载后恢复已保存的顺序（跨设备同步 / 刷新后仍是家长排的顺序） */
(function restoreSavedOrder(){
  try{
    const ws=S&&S.week;
    if(ws&&ws.wpOrder&&ws.wpOrder.length===WPTASKS.length) orderByKeys(WPTASKS,ws.wpOrder);
    if(ws&&ws.rvOrder&&ws.rvOrder.length===RVTASKS.length) orderByKeys(RVTASKS,ws.rvOrder);
  }catch(e){}
})();
/* 一键套用建议顺序：先给出建议 key 序列，落到 S.week.wpOrder，再重排重编序号 */
function wpApplySuggest(){
  const seq=suggestWpOrder();
  if(!Array.isArray(seq)||seq.length!==WPTASKS.length){ toast('建议顺序生成失败，已保持原样'); return; }
  openSheet('套用建议顺序？', `<div class="card">
    <h3>按你提的意见重排先学顺序</h3>
    <p class="hint">主要调整：<b>小数巩固后先学行程 + 页码问题</b>；<b>循环小数挪到分数之后</b>（1/3=0.333… 学了分数才懂）；<b>公因数公倍数挪到分数认识之后</b>；<b>11/7/13 整除特征、试除法缓一缓</b>（挪到行程进阶之后）。其余保持执行表原顺序，一项都不漏。</p>
    <p class="hint">只改"先学哪个"的显示顺序，<b>周次、日期、打钩记录都不动</b>。套用后还能继续点 ↓↑ 自己微调，也可一键恢复默认。</p>
    <div class="btn-row"><button class="btn" data-action="wp-order-suggest-yes">✓ 确认套用</button>
      <button class="btn ghost" data-action="close-sheet">取消</button></div>
  </div>`);
}
/* 电脑端拖动：dragstart 记 key，drop 时把源 key 移到目标 key 的位置 */
let DRAG_KEY=null, DRAG_KIND=null;
document.addEventListener('dragstart',e=>{
  const it=e.target.closest&&e.target.closest('[data-drag]'); if(!it) return;
  DRAG_KIND=it.dataset.drag;
  const no=parseInt(it.dataset.no,10);
  const arr=DRAG_KIND==='wp'?WPTASKS:RVTASKS;
  const t=arr.find(x=>x.no===no); DRAG_KEY=t?t.key:null;
  if(DRAG_KEY&&e.dataTransfer) e.dataTransfer.setData('text/plain',DRAG_KEY);
});
document.addEventListener('dragover',e=>{ const it=e.target.closest&&e.target.closest('[data-drag]'); if(it) e.preventDefault(); });
document.addEventListener('drop',e=>{
  const it=e.target.closest&&e.target.closest('[data-drag]'); if(!it) return;
  e.preventDefault();
  const kind=it.dataset.drag; if(kind!==DRAG_KIND||!DRAG_KEY) return;
  const no=parseInt(it.dataset.no,10), arr=kind==='wp'?WPTASKS:RVTASKS;
  const tgt=arr.find(x=>x.no===no); if(!tgt||tgt.key===DRAG_KEY) return;
  const seq=(kind==='wp'?(wpOrderGet()||WP_KEYS.slice()):(rvOrderGet()||RV_KEYS.slice())).slice();
  const i=seq.indexOf(DRAG_KEY), j=seq.indexOf(tgt.key);
  if(i<0||j<0) return;
  seq.splice(i,1); seq.splice(j,0,DRAG_KEY);
  if(kind==='wp') wpOrderSet(seq); else rvOrderSet(seq);
  DRAG_KEY=null; DRAG_KIND=null;
});
/* v37 · 手机触摸拖动：长按约 400ms 进入拖动，手指移动时高亮目标项，松手落到目标位置。
   普通点按（<400ms）仍是打开详情/打钩，滑动列表超过阈值则取消拖动、正常滚动。 */
let TP_TIMER=null, TP_ITEM=null, TP_KIND=null, TP_KEY=null, TP_X=0, TP_Y=0, TP_ACTIVE=false, TP_TARGET=null;
function tpClearMarks(){ if(TP_ITEM) TP_ITEM.classList.remove('tp-dragging'); if(TP_TARGET) TP_TARGET.classList.remove('tp-over'); }
function tpFinish(cancel){
  clearTimeout(TP_TIMER); tpClearMarks();
  if(TP_ACTIVE){
    TOUCH_DRAG_SUPPRESS=Date.now()+600;   /* 吞掉随后合成的一次 click */
    if(!cancel&&TP_TARGET&&TP_KEY){
      const no=parseInt(TP_TARGET.dataset.no,10), arr=TP_KIND==='wp'?WPTASKS:RVTASKS;
      const tgt=arr.find(x=>x.no===no);
      if(tgt&&tgt.key!==TP_KEY){
        const seq=(TP_KIND==='wp'?(wpOrderGet()||WP_KEYS.slice()):(rvOrderGet()||RV_KEYS.slice())).slice();
        const i=seq.indexOf(TP_KEY), j=seq.indexOf(tgt.key);
        if(i>=0&&j>=0){ seq.splice(i,1); seq.splice(j,0,TP_KEY);
          if(TP_KIND==='wp') wpOrderSet(seq); else rvOrderSet(seq);
          toast('顺序已调整'); }
      }
    }
  }
  TP_ITEM=null; TP_TARGET=null; TP_KEY=null; TP_ACTIVE=false; TP_TIMER=null;
}
document.addEventListener('touchstart',e=>{
  if(e.touches.length!==1) return;
  const p=e.target;
  if(p.closest&&p.closest('button,a,input,select,textarea,.sheet,.modal')) return;  /* 按钮/弹窗不触发拖动 */
  const it=p.closest&&p.closest('[data-drag]'); if(!it) return;
  const t=e.touches[0], no=parseInt(it.dataset.no,10), kind=it.dataset.drag;
  const arr=kind==='wp'?WPTASKS:RVTASKS, rec=arr.find(x=>x.no===no);
  TP_ITEM=it; TP_KIND=kind; TP_KEY=rec?rec.key:null;
  TP_X=t.clientX; TP_Y=t.clientY; TP_ACTIVE=false; TP_TARGET=null;
  clearTimeout(TP_TIMER);
  TP_TIMER=setTimeout(()=>{
    if(!TP_ITEM) return;
    TP_ACTIVE=true; TP_ITEM.classList.add('tp-dragging');
    if(navigator.vibrate) try{navigator.vibrate(15);}catch(_){}
    toast('手指移到目标项，松手放下');
  },400);
},{passive:true});
document.addEventListener('touchmove',e=>{
  if(!TP_ITEM||e.touches.length!==1) return;
  const t=e.touches[0], dx=t.clientX-TP_X, dy=t.clientY-TP_Y;
  if(!TP_ACTIVE){
    if(Math.abs(dx)>10||Math.abs(dy)>10){ clearTimeout(TP_TIMER); TP_ITEM=null; }  /* 判定为滚动 */
    return;
  }
  e.preventDefault();  /* 拖动中禁止页面滚动 */
  const under=document.elementFromPoint(t.clientX,t.clientY);
  const tgt=under&&under.closest?under.closest('[data-drag="'+TP_KIND+'"]'):null;
  if(TP_TARGET&&TP_TARGET!==tgt) TP_TARGET.classList.remove('tp-over');
  TP_TARGET=(tgt&&tgt!==TP_ITEM)?tgt:null;
  if(TP_TARGET) TP_TARGET.classList.add('tp-over');
},{passive:false});
document.addEventListener('touchend',()=>tpFinish(false),{passive:true});
document.addEventListener('touchcancel',()=>tpFinish(true),{passive:true});
document.addEventListener('contextmenu',e=>{ if(TP_ACTIVE&&e.target.closest&&e.target.closest('[data-drag]')) e.preventDefault(); });

/* 回炉专题里 GUIDE 没覆盖的几项，补上「是什么 + 典型例题」，保证每一项都能看懂题意 */
const RV_EXTRA={
  '和倍问题':{intro:'已知两个量的和，又知道大数是小数的几倍。把小数看作 1 份，大数就是几份，和对应的是总份数，先求 1 份。',
    signal:'看到「两数和是……，大数是小数的几倍」就是和倍问题。画线段图把小数画 1 段、大数画几段最清楚。',
    examples:[
      {q:'甲、乙两数的和是 48，甲数是乙数的 3 倍。甲、乙各是多少？',
       sol:['把乙看作 1 份，甲是 3 份，一共 1 + 3 = 4 份。','4 份对应 48，1 份 = 48 ÷ 4 = 12，这就是乙。','甲 = 12 × 3 = 36。','验算：36 + 12 = 48，36 ÷ 12 = 3，对上了。'],ans:'甲 36，乙 12'},
      {q:'两数的和是 96，大数是小数的 5 倍。两数各是多少？',
       sol:['小数 1 份，大数 5 份，共 6 份。','1 份 = 96 ÷ 6 = 16，大数 = 16 × 5 = 80。'],ans:'大数 80，小数 16'}]},
  '差倍问题':{intro:'已知两个量的差，又知道大数是小数的几倍。把小数看作 1 份，大数比小数多几份，差对应的就是多出来的份数。',
    signal:'看到「甲比乙多……，甲是乙的几倍」就是差倍问题。关键是差对应的是（倍数 − 1）份，不是倍数份。',
    examples:[
      {q:'大数是小数的 4 倍，大数比小数大 24。两数各是多少？',
       sol:['小数 1 份，大数 4 份，大数比小数多 4 − 1 = 3 份。','3 份对应 24，1 份 = 24 ÷ 3 = 8，这是小数。','大数 = 8 × 4 = 32。'],ans:'大数 32，小数 8'},
      {q:'甲比乙多 36 岁，甲的岁数是乙的 4 倍。甲、乙各多少岁？',
       sol:['乙 1 份，甲 4 份，相差 3 份。','1 份 = 36 ÷ 3 = 12 岁，乙 12 岁。','甲 = 12 × 4 = 48 岁。'],ans:'甲 48 岁，乙 12 岁'}]},
  '双周期与最小公倍数':{intro:'两组事物各自按自己的周期重复，问什么时候再次同时出现。本质是求两个周期的最小公倍数。',
    signal:'看到「每隔 3 天和每隔 4 天，今天同时，几天后再同时」「两路车每隔 6 分、8 分发一班，几分钟后再同时发车」就是双周期。',
    examples:[
      {q:'小红每 3 天去一次图书馆，小明每 4 天去一次。今天两人同时去，至少再过多少天两人又同时去？',
       sol:['小红去的间隔是 3 的倍数，小明是 4 的倍数。','两人同时去，天数要既是 3 的倍数又是 4 的倍数。','3 和 4 互质，最小公倍数是 3 × 4 = 12。'],ans:'至少再过 12 天'},
      {q:'一路公交每隔 6 分钟发一班，另一路每隔 8 分钟发一班。两车同时发车后，至少过多少分钟又同时发车？',
       sol:['6 = 2 × 3，8 = 2 × 2 × 2。','最小公倍数取各自最高的次方：2 × 2 × 2 × 3 = 24。'],ans:'24 分钟'}]},
  '日期推算':{intro:'算「再过多少天是星期几」「某月某日是星期几」，用总天数除以 7 看余数：余几就往后数几天，余 0 不变。跨月要把整月的天数加进去。',
    signal:'看到「今天是星期几，再过 N 天是星期几」「5 月 1 日是周三，6 月 1 日周几」就是日期推算。',
    examples:[
      {q:'今天是星期三，再过 30 天是星期几？',
       sol:['每 7 天星期数重复一次。','30 ÷ 7 = 4 余 2。','余数 2 表示在星期三基础上往后数 2 天：星期四、星期五。'],ans:'星期五'},
      {q:'某年 5 月 1 日是星期三，这一年的 6 月 1 日是星期几？',
       sol:['从 5 月 1 日到 6 月 1 日经过 31 天（5 月有 31 天）。','31 ÷ 7 = 4 余 3。','星期三往后数 3 天：星期四、星期五、星期六。'],ans:'星期六'}]},
  '直线植树':{intro:'在一条直线上等距离栽树：两端都栽，棵数 = 段数 + 1；只栽一端，棵数 = 段数；两端都不栽，棵数 = 段数 − 1。段数 = 总长 ÷ 间距。',
    signal:'看到「路长多少米，每隔几米栽一棵，两端都栽共几棵」就是直线植树。先提醒孩子想清楚两端栽不栽。',
    examples:[
      {q:'一条 100 米长的路，每隔 5 米栽一棵树，两端都栽。一共要栽多少棵？',
       sol:['先算段数：100 ÷ 5 = 20 段。','两端都栽，棵数比段数多 1：20 + 1 = 21 棵。','可以画小图验证：10 米每 5 米栽，两端都栽是 3 棵，符合段数 2 + 1。'],ans:'21 棵'},
      {q:'一条路两端都栽树，共栽 21 棵，每两棵相距 5 米。这条路长多少米？',
       sol:['两端都栽，段数 = 棵数 − 1 = 21 − 1 = 20 段。','总长 = 20 × 5 = 100 米。'],ans:'100 米'}]},
  '封闭图形植树':{intro:'在圆形、正方形周长上等距离栽树或插旗：首尾相接，棵数 = 段数，不 +1 也不 −1。',
    signal:'看到「圆形池塘边每隔几米栽一棵」「沿正方形花坛边插旗」，就是封闭图形植树，和直线植树两端都栽差 1。',
    examples:[
      {q:'一个圆形池塘周长 120 米，每隔 6 米栽一棵柳树。一共栽多少棵？',
       sol:['封闭图形首尾相接，棵数 = 段数。','段数 = 120 ÷ 6 = 20。','所以栽 20 棵。'],ans:'20 棵'},
      {q:'一个边长 10 米的正方形花坛，每隔 2 米插一面旗（四个角都插）。共插多少面？',
       sol:['正方形周长 = 10 × 4 = 40 米。','封闭图形旗数 = 段数 = 40 ÷ 2 = 20 面。'],ans:'20 面'}]},
  '爬楼梯问题':{intro:'从 1 楼走到 n 楼，实际走的是（n − 1）层楼梯。先算走一层要多少时间（或多少级台阶），再乘要走的层数。',
    signal:'看到「从 1 楼到 3 楼用了……秒，照这样到 6 楼要多久」，最容易错在直接用 6 ÷ 3。',
    examples:[
      {q:'从 1 楼走到 3 楼共 36 级台阶，每层台阶数相同。从 1 楼走到 6 楼共多少级？',
       sol:['1 楼到 3 楼实际走了 3 − 1 = 2 层。','每层台阶 = 36 ÷ 2 = 18 级。','1 楼到 6 楼要走 6 − 1 = 5 层。','18 × 5 = 90 级。'],ans:'90 级'},
      {q:'小明从 1 楼走到 4 楼用了 48 秒。照这样的速度，从 1 楼走到 8 楼要多少秒？',
       sol:['1 到 4 楼走了 3 层，每层 48 ÷ 3 = 16 秒。','1 到 8 楼要走 7 层。','16 × 7 = 112 秒。'],ans:'112 秒'}]},
  '敲钟问题':{intro:'钟敲 n 下，中间只有（n − 1）个间隔。时间花在间隔上，不是花在"下数"上。先求一个间隔的时间。',
    signal:'看到「时钟敲 3 下用 4 秒，敲 6 下要几秒」就是敲钟问题，和爬楼梯、锯木头是同一类间隔问题。',
    examples:[
      {q:'时钟 3 点整敲 3 下，从第一下到最后一下共用 4 秒。那么 6 点整敲 6 下要多少秒？',
       sol:['敲 3 下有 3 − 1 = 2 个间隔。','每个间隔 = 4 ÷ 2 = 2 秒。','敲 6 下有 5 个间隔，5 × 2 = 10 秒。'],ans:'10 秒'},
      {q:'敲 5 下用了 8 秒，照这样敲 10 下要用多少秒？',
       sol:['5 下有 4 个间隔，每间隔 = 8 ÷ 4 = 2 秒。','10 下有 9 个间隔，9 × 2 = 18 秒。'],ans:'18 秒'}]},
  '路标与费用':{intro:'按固定间距设置路标、电线杆、收费点，求总长或总个数，仍是间隔问题：段数 = 总长 ÷ 间距，棵数看两端怎么算。',
    signal:'看到「每隔 10 米一个路标共 16 个，这条路多长」「按里程收费，每 5 公里一个站」就是这一类。',
    examples:[
      {q:'一条路从起点到终点每隔 10 米设一个路标（两端都设），共 16 个。这条路长多少米？',
       sol:['两端都设，段数 = 个数 − 1 = 16 − 1 = 15 段。','总长 = 15 × 10 = 150 米。'],ans:'150 米'},
      {q:'一条路两端都有电线杆，每隔 50 米一根，共 21 根。路长多少米？',
       sol:['段数 = 21 − 1 = 20 段。','20 × 50 = 1000 米。'],ans:'1000 米'}]},
  '蜗牛爬井':{intro:'白天往上爬、晚上往下滑，问几天爬出。关键：最后一天白天一旦爬出井口，晚上就不再下滑了，所以不能直接用"每天净爬"。',
    signal:'看到「白天爬 3 米晚上滑 2 米，井深 10 米，几天爬出」就是蜗牛爬井。先扣掉最后一天的爬升，再算前面几天。',
    examples:[
      {q:'井深 10 米。蜗牛白天向上爬 3 米，晚上向下滑 2 米。几天能爬出井口？',
       sol:['最后一天白天爬 3 米就出井，不再下滑。','先算前面要爬到 10 − 3 = 7 米。','每天净爬 3 − 2 = 1 米，爬到 7 米要 7 天。','第 8 天白天再爬 3 米，7 + 3 = 10 米，出井。'],ans:'8 天'},
      {q:'井深 12 米，白天爬 4 米、晚上滑 3 米。几天爬出？',
       sol:['最后一天爬 4 米，先算到 12 − 4 = 8 米。','每天净爬 1 米，到 8 米要 8 天。','第 9 天白天 8 + 4 = 12 米，出井。'],ans:'9 天'}]},
  '环形插旗与嵌套间隔':{intro:'封闭一圈上插旗，旗数 = 段数；两个圈同时从同一点出发、各自等距插旗，再次重合的间距是两个间隔的最小公倍数。',
    signal:'看到「环形跑道边每隔几米插旗」「大小两个圈起点对齐，下一次对齐在哪」就是这类。',
    examples:[
      {q:'一个周长 200 米的圆形跑道，每隔 10 米插一面旗。共插多少面？',
       sol:['封闭一圈，旗数 = 段数。','200 ÷ 10 = 20 面。'],ans:'20 面'},
      {q:'大圆每隔 8 米做一个标记，小圆每隔 6 米做一个标记，起点对齐。从起点起第一个共同标记在多少米处？',
       sol:['共同标记的位置既是 8 的倍数又是 6 的倍数。','8 = 2 × 2 × 2，6 = 2 × 3，最小公倍数 = 2 × 2 × 2 × 3 = 24。'],ans:'24 米处'}]},
  '逻辑推理':{intro:'从几条真假混杂的条件里推出结论。常用方法：矛盾法（找互相矛盾的两句话，其中必有一真一假）、假设法（假设某句话为真，看是否与其他条件冲突）。真假话是这一类的典型。',
    signal:'看到「三人中只有一人说真话」「只有一句是真的，谁做的」「根据几句话判断谁在什么位置」就是逻辑推理／真假话。',
    examples:[
      {q:'甲、乙、丙三人中只有一人做了好事。甲说"是乙"，乙说"不是我"，丙说"不是我"。三人中只有一人说真话。谁做的好事？',
       sol:['假设是甲做的：甲说的假，乙说的真，丙说的真 → 两句真，不符。','假设是乙做的：甲真，乙假，丙真 → 两句真，不符。','假设是丙做的：甲假，乙真（不是乙），丙假（是丙却说不是） → 只有一句真，符合。'],ans:'丙做的好事'},
      {q:'A、B、C 三人只有一人说真话。A 说"B 说谎"，B 说"C 说谎"，C 说"A 和 B 都说谎"。谁说真话？',
       sol:['假设 A 真：则 B 说谎；B 说"C 说谎"为假，说明 C 说真话 → A、C 都真，矛盾。','假设 C 真：则 A、B 都说谎；A 说"B 说谎"为假，说明 B 说真话，矛盾。','假设 B 真：则 C 说谎；C 说"A 和 B 都说谎"为假，说明不全说谎，B 真符合；A 说"B 说谎"为假，A 说谎，成立。'],ans:'B 说真话'}]},
  '操作类智巧趣题':{intro:'不靠死算，靠巧妙安排操作达成目标：倒水用量出目标容量，称量用分组比较找出异常的那个。核心是每一步都让可能性减半或固化。',
    signal:'看到「用 3 升和 5 升桶量出 4 升水」「9 个球有一个轻，用天平称几次找出」就是操作类智巧题。',
    examples:[
      {q:'有 3 升和 5 升两个水桶（都没有刻度），怎样量出正好 4 升水？',
       sol:['把 5 升桶装满，倒入 3 升桶倒满，5 升桶里剩 2 升。','倒空 3 升桶，把 5 升桶里的 2 升倒进 3 升桶。','再把 5 升桶装满，往 3 升桶里倒；3 升桶已有 2 升，只需 1 升就满。','倒出 1 升后，5 升桶里剩 5 − 1 = 4 升。'],ans:'按上述四步，5 升桶里得到 4 升'},
      {q:'9 个外形相同的小球，其中 1 个轻一些。用天平最少称几次一定能找出轻球？',
       sol:['分成 3 组，每组 3 个。','第一次：任取两组上天平，平衡则轻球在第三组，不平衡则在轻的那组 → 锁定 3 个。','第二次：从这 3 个中任取 2 个上天平，平衡则第三个轻，不平衡则轻的那个就是。'],ans:'2 次'}]},
  '数阵图与幻方':{intro:'把数字填进格子或圆圈，使每行、每列、每条线的和相等。三阶幻方（1～9 填 3×3）最典型：每行每列两条对角线的和都是 15，中间一定是 5。',
    signal:'看到「把 1～9 填入九宫格使横竖斜和相等」「在圆圈里填数使每条线和相等」就是数阵图与幻方。',
    examples:[
      {q:'把 1～9 填入 3×3 方格，使每行、每列、两条对角线的和都是 15。中间应填几？给出一种填法。',
       sol:['1～9 总和 45，三行共 45，每行 45 ÷ 3 = 15。','中间数被横、竖、两条对角线共用 4 次，推算中间 = 15 ÷ 3 = 5。','一种填法：第一行 8、1、6；第二行 3、5、7；第三行 4、9、2。','验算：8+1+6=15，3+5+7=15，4+9+2=15，8+5+2=15，6+5+4=15。'],ans:'中间填 5；填法 816/357/492'},
      {q:'三阶幻方中，四角上的数有什么共同点？',
       sol:['在上面 816/357/492 的填法里，四角是 8、6、4、2。','它们全是偶数；四条边中间的 1、3、7、9 全是奇数；中间是 5。','记住口诀：戴九履一，左三右七，二四为肩，六八为足。'],ans:'四角都是偶数'}]},
  '算式谜与数字谜':{intro:'竖式里有空格或字母，利用个位、十位、百位的进位关系一位一位反推。从个位入手，注意进位和借位。',
    signal:'看到「在方框里填合适的数字使竖式成立」「不同字母代表不同数字」就是算式谜／数字谜。',
    examples:[
      {q:'在算式 3□5 + □47 = 852 中填出方框里的数字。',
       sol:['个位：5 + 7 = 12，写 2 进 1。','十位：□ + 4 + 1（进位）= 5，所以这个方框是 0。','百位：3 + □ = 8，所以方框是 5。','验算：305 + 547 = 852。'],ans:'305 + 547 = 852'},
      {q:'在算式 5□3 − □28 = 175 中填出方框里的数字。',
       sol:['个位：3 减 8 不够，借 1 当 13，13 − 8 = 5。','十位被借走 1，□ − 1 − 2 = 7，需要再向百位借 1：□ − 1 + 10 − 2 = 7，得 □ = 0。','百位被借走 1，5 − 1 − □ = 1，得 □ = 3。','验算：503 − 328 = 175。'],ans:'503 − 328 = 175'}]},
  '编码与数字问题':{intro:'用几个给定数字组数、编号码，数有多少种。用乘法原理：每一位有几种选择，逐位相乘；注意首位不能是 0、数字能否重复。',
    signal:'看到「用 0、1、2、3 能组成几个没有重复数字的三位数」「密码锁三位每位 0～9 共多少种」就是编码与数字问题。',
    examples:[
      {q:'用 0、1、2、3 这四个数字，能组成多少个没有重复数字的三位数？',
       sol:['百位不能是 0，有 1、2、3 共 3 种选法。','十位从剩下 3 个数字里选（这时 0 可以用），有 3 种。','个位再从剩下 2 个里选，有 2 种。','一共 3 × 3 × 2 = 18 个。'],ans:'18 个'},
      {q:'一个三位密码锁，每位可以是 0～9 中任一数字（可重复），共有多少种密码？',
       sol:['每一位都有 10 种选择。','三位独立，共 10 × 10 × 10 = 1000 种。'],ans:'1000 种'}]},
  '归一归总问题':{intro:'归一归总先求「一份是多少」：归一题求 1 人、1 台、1 小时的量，归总题求总量。求出单一量后再推算——人数越多同样的事用时越少（反比例），工作量越多用时越多（正比例）。',
    signal:'看到「照这样计算」「2 个人砍 2 棵树要 40 分钟，8 个人砍 2 棵要几分钟」「X 台机器 X 小时做多少，Y 台 Y 小时做多少」就是归一归总。',
    examples:[
      {q:'2 个人砍 2 棵树需要 40 分钟。照这样计算，8 个人砍 2 棵树要几分钟？2 个人砍 8 棵树要几分钟？',
       sol:['先求单一量：2 人砍 2 棵要 40 分钟，人数和棵数同时除以 2，所以 1 人砍 1 棵也是 40 分钟。','也可以求效率：1 人 1 分钟砍 2 ÷ 2 ÷ 40 = 1/40 棵。','8 人砍 2 棵：人数变成 4 倍、棵数不变，时间变成 1/4，40 ÷ 4 = 10 分钟。','2 人砍 8 棵：棵数变成 4 倍、人数不变，时间变成 4 倍，40 × 4 = 160 分钟。'],ans:'8 人砍 2 棵要 10 分钟；2 人砍 8 棵要 160 分钟'},
      {q:'3 台织布机 4 小时织布 96 米。照这样计算，5 台织布机 6 小时织布多少米？',
       sol:['先求单一量：1 台机器 1 小时织 96 ÷ 3 ÷ 4 = 8 米。','5 台机器 1 小时织 5 × 8 = 40 米。','6 小时织 40 × 6 = 240 米。'],ans:'240 米'},
      {q:'一批货物，用 8 辆卡车 6 次运完。如果增加到 12 辆卡车，几次能运完？',
       sol:['先求总量（归总）：这批货一共 8 × 6 = 48 车次。','卡车增加到 12 辆，每次能运 12 车。','48 ÷ 12 = 4 次。'],ans:'4 次'}]},
  '移多补少':{intro:'从多的一边拿一些给少的一边，两边就一样多；拿走 1 个，差距缩小 2 个。',
    signal:'看到「从第一行拿几个到第二行，两行就一样多」就是移多补少。',
    examples:[
      {q:'第一行有 14 个球，第二行有 8 个球。从第一行拿几个到第二行，两行就一样多？',
       sol:['两行相差 14 − 8 = 6 个。','移 1 个差距缩小 2 个，所以要移 6 ÷ 2 = 3 个。','验算：14 − 3 = 11，8 + 3 = 11。'],ans:'3 个'},
      {q:'甲筐苹果比乙筐多 12 千克，从甲筐拿出多少千克给乙筐，两筐一样重？',
       sol:['相差 12 千克，移 1 千克缩小 2 千克。','12 ÷ 2 = 6 千克。'],ans:'6 千克'}]},
  '消元问题':{intro:'两个未知量给你两条合起来的条件，把其中一条翻一倍或相减，先消掉一个量，再求另一个。',
    signal:'看到「3 个苹果加 2 个梨共 23 元，1 个苹果加 2 个梨共 12 元」就是消元。',
    examples:[
      {q:'买 3 个苹果和 2 个梨共 24 元，买 1 个苹果和 2 个梨共 12 元。苹果、梨每个各多少元？',
       sol:['两次都买了 2 个梨，相减就消掉梨：3 苹 − 1 苹 = 2 苹。','价钱差 24 − 12 = 12 元，所以 2 个苹果 12 元，苹果 = 6 元。','代回第二句：2 个梨 = 12 − 6 = 6 元，梨 = 3 元。','验算第一句：3 × 6 + 2 × 3 = 24 元，对上了。'],ans:'苹果 6 元，梨 3 元'},
      {q:'3 支笔和 2 本本子共 23 元，1 支笔和 2 本本子共 13 元。笔和本子各多少元？',
       sol:['相减：2 支笔 = 23 − 13 = 10 元，笔 = 5 元。','代回：2 本本子 = 13 − 5 = 8 元，本子 = 4 元。'],ans:'笔 5 元，本子 4 元'}]},
  '锯木头/剪绳子':{intro:'锯成 n 段只要锯 n−1 次；先算锯了几次，再乘每次用的时间。剪绳子同理。',
    signal:'看到「锯成 5 段用了 20 分钟，锯成 8 段要多久」就是间隔问题。',
    examples:[
      {q:'把一根木头锯成 5 段用了 20 分钟，照这样锯成 8 段要多少分钟？',
       sol:['锯成 5 段要锯 5 − 1 = 4 次。','每次用 20 ÷ 4 = 5 分钟。','锯成 8 段要锯 8 − 1 = 7 次，7 × 5 = 35 分钟。'],ans:'35 分钟'},
      {q:'一根绳子剪了 4 次，剪成的每段都是 3 米。这根绳子原来长多少米？',
       sol:['剪 4 次得到 4 + 1 = 5 段。','5 × 3 = 15 米。'],ans:'15 米'}]},
  '标数法与递推计数':{intro:'格子图上只能向右或向下走，问从起点到终点有多少条路线：在每个交点写上「左边来的数 + 上边来的数」，一路标到终点。递推计数也是这个思路。',
    signal:'看到「只能向右或向下走，共有多少种走法」「只能向上或向右爬楼梯」「按顺序递推有多少种」就是标数法。',
    examples:[
      {q:'一个 3×2 的方格（横向 3 格、纵向 2 格），从左下角走到右上角，每次只能向右或向上走一步。共有多少条不同的路线？',
       sol:['在每个交点标数：最下面一行和最左边一列都只能一路走过来，全标 1。','其余交点 = 左边交点的数 + 下面交点的数。','逐格标过去：1、2、3 / 1、3、6 / 1、4、10。','右上角的数就是路线总数。'],ans:'10 条'},
      {q:'一个 4×4 的方格，从左上角走到右下角，每次只能向右或向下走一步。共有多少条不同路线？',
       sol:['用标数法，第一行和第一列全标 1。','每个交点 = 左边 + 上面的数，逐行逐列算。','第 5 行第 5 列标到 70。'],ans:'70 条'},
      {q:'一个 4×3 的方格（横向 4 格、纵向 3 格），从左下角 A 沿格线走到右上角 B，只能向右或向上。途中从 A 向右 2 格、向上 1 格的交点 C 正在修路，不能通过。共有多少条最短路线？',
       sol:['先把整张网格按标数法标：底边和左边全标 1，其余交点 = 左边 + 下面。','C 点不能通过，把 C 这一格标成 0，当作走不到。','继续往右上标：C 右边那格只能从下面来，C 上面那格只能从左边来，因为 C 是 0。','逐行标到 B：底行 1,1,1,1,1；第二行 1,2,0,1,2；第三行 1,3,3,4,6；顶行 1,4,7,11,17。','也可以反过来算：没障碍时共 35 条，其中经过 C 的有 3 × 6 = 18 条，35 − 18 = 17。'],ans:'17 条（障碍点标 0，再正常标数）'}]},
  '图形计数':{intro:'数线段、数正方形、数三角形都有固定顺序：先数基本图形，再数由 2 个、3 个……拼成的大图形，最后加起来，做到不重不漏。',
    signal:'看到「一共有多少条线段」「图中有多少个正方形 / 三角形」「数一数有多少个角」就是图形计数。',
    examples:[
      {q:'一条直线上有 5 个点（包括两个端点），一共可以数出多少条线段？',
       sol:['以最左边点为起点：能连出 4 条。','以第二个点为起点：能连出 3 条（往左的已经数过）。','依次是 4、3、2、1。','4 + 3 + 2 + 1 = 10 条。'],ans:'10 条'},
      {q:'一个由 4 个小正方形拼成的 2×2 大正方形，图中一共有多少个正方形？',
       sol:['先数小的：4 个。','再数大的：整个 2×2 的正方形 1 个。','4 + 1 = 5 个。'],ans:'5 个'},
      {q:'一列火车从甲地到乙地（单程），途中共经过 12 个站。铁路局一共要准备多少种不同的车票？',
       sol:['注意坑：「途中经过 12 个站」不包括甲乙两端，所以一共有 12 + 2 = 14 个站。','把铁路看成一条线段，14 个站就是线段上的 14 个点；每两个站之间一种票，就等于数这条线段上一共有多少条线段。','基本线段有 14 − 1 = 13 条，总线段数 = 13 + 12 + 11 + … + 2 + 1 = 91。','所以单程要准备 91 种车票。'],ans:'91 种（14 个点两两连线：13+12+…+1）'}]},
  /* v31：统筹与优化——培优A三下第20讲，空瓶换水/煎蛋最少时间都归这里 */
  '统筹与优化':{intro:'同样是这些事，怎样安排最省时间、最省次数、最少花钱。核心是「能同时做的就同时做」「能循环用的就循环利用」，不是死算。',
    signal:'看到「最少要几分钟」「最多能换几瓶」「怎样安排最省时间 / 最省钱」「同时可以做几件」就是统筹与最优化。',
    examples:[
      {q:'平底锅一次最多同时煎 2 张饼，每张饼两面都要煎，每面要 3 分钟。煎 3 张饼最少要多少分钟？',
       sol:['先算总量：3 张饼 × 2 面 = 6 个面，每面 3 分钟；锅一次能煎 2 个面，所以至少要 6 ÷ 2 = 3 次，3 × 3 = 9 分钟。','关键在安排不让锅空着：第 1 次煎饼1正、饼2正（3 分钟）。','第 2 次把饼2翻面，取出饼1换饼3正：煎饼2反、饼3正（3 分钟）。','第 3 次煎饼1反、饼3反（3 分钟）。','一共 9 分钟，锅全程满着，这就是最省。'],ans:'9 分钟（不能直接一张一张煎，那样要 12 分钟）'},
      {q:'4 个空矿泉水瓶可以换 1 瓶新水。小明有 10 瓶水，喝完的空瓶拿去换，最多能喝到多少瓶水？',
       sol:['先喝 10 瓶，得到 10 个空瓶。','10 ÷ 4 = 2 瓶余 2 个空瓶，换回 2 瓶水。','喝完这 2 瓶，又有 2 个空瓶，加上剩下 2 个，共 4 个空瓶。','4 ÷ 4 = 1 瓶，再换回 1 瓶水。','喝完剩 1 个空瓶，不够换了。合计 10 + 2 + 1 = 13 瓶。'],ans:'13 瓶（空瓶要一直循环换到不够为止）'},
      {q:'妈妈烧水要 10 分钟，洗茶杯要 3 分钟，找茶叶要 2 分钟，沏茶要 1 分钟。客人来了最快几分钟能喝上茶？',
       sol:['先分清哪些事能同时进行：烧水的时候人闲着，可以去洗茶杯、找茶叶。','第 0 分钟开始烧水；这 10 分钟里洗茶杯 3 分钟、找茶叶 2 分钟，共 5 分钟，都在烧水期间做完。','第 10 分钟水开了，茶杯和茶叶也备好，马上沏茶 1 分钟。','总共 10 + 1 = 11 分钟。','如果一件件排队做，要 10 + 3 + 2 + 1 = 16 分钟。'],ans:'11 分钟（烧水的同时洗杯找茶叶）'}]},
  '小学遗留错题（保温不占主线）':{intro:'收口周不学新专题：把小学阶段还留在错题库里的题整体过一遍，连对 2 次的才算真正掌握。',
    signal:'这一项没有固定题型，下面「孩子在册错题」就是这一周要重做的全部内容。',
    examples:[]}
};
/* 回炉专题 → 专题讲解（是什么/识别信号/典型例题）：先用已有专题库，缺的用补充库 */
function rvGuideOf(t){
  const key=REVIEW_ALIAS[t.title]||t.title;
  if(t&&t.bonus&&t.guide) return t.guide;
  if(RV_EXTRA[t.title]) return RV_EXTRA[t.title];   /* 补充题优先：搭配计数不能冒充最短路线/数线段 */
  if(RV_EXTRA[key]) return RV_EXTRA[key];
  return (GUIDE&&GUIDE[key])||null;
}
/* v28 · 每周回炉只做 3 题的做法：抽样本周过关，不把整摞错题刷完 */
function rvHowToHTML(){
  return `<div class="rv-howto"><b>按纸质错题合集做</b>：拿出这个专题打印出来的那份错题，只做里面<b>还没划掉</b>的题。
    <p>· <b>每道题连对 2 次就划掉</b>，以后不再做这道；做错的你讲解一次、他自己再做一次，连对次数清零重来。</p>
    <p>· 直到这个专题的题<b>全被划掉</b>，才回来点「整个专题毕业」，它就移出回炉队列。</p>
    <p>· 周末固定 <b>15–20 分钟</b>，到点就停、剩下的下周继续，不挤占周一三五的新课。</p></div>`;
}
/* 这个专题下家长已经上传、还在册的错题（线下要重做的就是这些） */
function rvMistakesOf(t){
  return (S.mistakes||[]).filter(m=>m.status==='active'&&(
    topicMatch(topicTagOf(m),t.title)||topicMatch(m.tag||'',t.title)));
}
function rvQuestionsHTML(t){
  const g=rvGuideOf(t)||{}, ex=(g.examples||[]).slice(0,3);
  const ms=rvMistakesOf(t).slice(0,8);
  return `<div class="rv-qbox">
    ${rvHowToHTML()}
    ${g.intro?`<p class="rv-what"><b>这道题是什么意思：</b>${esc(g.intro)}</p>`:''}
    ${g.signal?`<p class="rv-what"><b>怎么认出它：</b>${esc(g.signal)}</p>`:''}
    ${ex.length?`<h4>典型例题（先看题意，再线下做）</h4>${ex.map((e,i)=>`<div class="rv-ex">
      <div class="rv-ex-q"><b>例 ${i+1}</b> ${esc(e.q)}</div>
      <details class="rv-ex-d"><summary>看解法 / 答案</summary>
        <div class="rv-ex-sol">${(e.sol||[]).map(s=>'<p>· '+esc(s)+'</p>').join('')}</div>
        <p class="rv-ex-ans">答案：${esc(e.ans||'')}</p></details>
    </div>`).join('')}`:''}
    <h4>孩子这个专题的在册错题（线下重做）</h4>
    ${ms.length?ms.map(m=>`<div class="rv-ex"><div class="rv-ex-q">${mistakeRef(m)}<small>${esc(topicTagOf(m))} · ${esc(m.date||'')}</small></div>
      <button class="linkbtn" data-action="view-wrong" data-id="${esc(m.id)}">查看这道题 ›</button></div>`).join('')
      :'<p class="hint">还没有上传这个专题的错题。做这道典型例题即可；孩子这周做错后，到周末把题传上来。</p>'}
  </div>`;
}
function rvQuestions(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  openSheet(rvLabel(t)+' · 看题目', `<div class="card">
    <p class="hint">${esc(t.stage)} · 第 ${t.w} 周 · 建议 ${esc(t.due)} 前完成 · ${t.round==='三轮'?'三轮·重点':t.round}</p>
    ${rvQuestionsHTML(t)}
    <div class="btn-row"><button class="btn" data-action="rv-toggle" data-no="${no}">✓ 做完了，去打钩</button>
      <button class="btn ghost" data-action="rv-view-week" data-v="${t.w}">看这一周执行表</button></div>
  </div>`);
}
function rvDone(t,ws){ return !!(t&&ws.done[t.key]); }
function rvSkipped(t,ws){ return !!(t&&ws.skip&&ws.skip[t.key]); }
function rvDoneRaw(t,ws){ return t?ws.done[t.key]:null; }
let TASK_CARD='task';
function switchTaskCard(v){
  TASK_CARD=(v==='review')?'review':'task';
  const a=$('#taskCardPane'), b=$('#reviewCardPane');
  if(a) a.classList.toggle('hidden',TASK_CARD!=='task');
  if(b) b.classList.toggle('hidden',TASK_CARD!=='review');
  $$('#taskCardSwitch .cs-b').forEach(x=>x.classList.toggle('on',x.dataset.v===TASK_CARD));
  if(TASK_CARD==='review') renderReview();
}
/* 回炉卡：按序号 / 建议完成日排序，按轮次 / 状态筛选 */
function renderReview(){
  const root=$('#reviewList'); if(!root) return;
  const q=rvqInit(), all=rvqSorted(), cur=rvqCurrent();
  const gradN=all.filter(x=>x.graduated).length;
  const sm=$('#rvSummary');
  if(sm) sm.innerHTML=`<span>在队专题 <b>${all.length-gradN}</b> 个</span><span>本周推荐 <b>${cur.length}</b> 个</span><span>已毕业 <b>${gradN}</b> 个</span><span>每周做 <b>${q.per}</b> 个 <button class="linkbtn" data-action="rvq-per">改</button></span>`;
  const nowCard=`<div class="card rvq-nowcard">
    <p class="hint">本周推荐 · 拿出对应纸质错题合集做（<b>没轮到的也能提前做</b>：下面队列里点该专题的「✓ 打钩完成」即可）</p>
    ${cur.length?cur.map(x=>`<h3>${esc(x.title)}</h3><p class="hint">上次：${x.lastWeek==null?'还没做过':'第 '+x.lastWeek+' 周'}${rvqLastLog(x)?' · '+esc(rvqLogLine(rvqLastLog(x))):''}${x.pin?' · 置顶（下周继续）':''}</p>`).join(''):'<h3>队列空了 / 都毕业了</h3>'}
    <p class="hint">每道连对 2 次划掉，错的讲解重做；整个专题全划掉才毕业。题和对错记在纸上。</p>
    <div class="btn-row">
      <button class="btn" data-action="rvq-done" data-mode="tail">✓ 本周推荐的做过了 · 记一笔</button>
      <button class="btn ghost" data-action="rvq-done" data-mode="next">↻ 做过了 · 下周继续</button>
      <button class="btn ghost danger" data-action="rvq-grad-open">🎓 整个专题毕业</button>
    </div></div>`;
  const list=all.filter(x=>RVQ_SHOW_GRAD||!x.graduated);
  const bar=`<div class="rvq-bar"><button class="btn small ghost" data-action="rvq-togglegrad">${RVQ_SHOW_GRAD?'隐藏':'显示'}已毕业（${gradN}）</button><button class="btn small ghost" data-action="rvq-add-open">＋ 新增专题</button><span class="hint">按<b>最久没做</b>排，置顶的先做；本周没轮到的专题也能点「✓ 打钩完成」，做完排到队尾。</span></div>`;
  root.innerHTML=nowCard+bar+(list.length?list.map(x=>{
    const guide=rvGuideOf(x)||{}, ex=(guide.examples||[])[0];
    const msN=rvMistakesOf(x).length, lg=rvqLastLog(x);
    const src=x.from==='task'?'新学加入':(x.from==='custom'?'自己新增':'执行表专题');
    return `<div class="task-item rv-item ${x.graduated?'is-done':''} ${x.pin?'is-pinned':''}" data-action="rvq-preview" data-k="${esc(x.key)}">
      <button class="tick" data-action="rvq-pin" data-k="${esc(x.key)}">${x.graduated?'✓':(x.pin?'▲':'○')}</button>
      <div class="body">
        <p>${esc(x.title)}</p>
        <p class="ti-calc">${x.lastWeek==null?'还没做过':'上次第 '+x.lastWeek+' 周'} · ${x.pin?'置顶 · ':''}${src}${x.note?' · '+esc(x.note):''}</p>
        ${ex?`<p class="ti-ex">例：${esc(clip(ex.q,52))}</p>`:''}
        ${lg?`<p class="ti-log">✓ 最近 ${esc(rvqLogLine(lg))}</p>`:''}
        <button class="linkbtn rv-qbtn" data-action="rvq-questions" data-k="${esc(x.key)}">看题目 / 题意${msN?' · '+msN+' 道在册错题':''} ›</button>
        ${x.graduated?'<button class="linkbtn" data-action="rvq-ungrad" data-k="'+esc(x.key)+'">↩ 放回队列</button>':`<button class="btn small rvq-do" data-action="rvq-done-open" data-k="${esc(x.key)}" data-mode="tail">✓ 打钩完成</button>`}
      </div></div>`;
  }).join(''):'<div class="card"><p class="hint">没有符合条件的专题。点上面「＋ 新增专题」加一个。</p></div>');
}
function rvqPreview(key){
  const it=rvqState().items[key]; if(!it) return;
  openSheet(it.title+' · 回炉专题', `<div class="card">
    <p class="hint">${it.lastWeek==null?'还没做过':'上次第 '+it.lastWeek+' 周'} · ${it.graduated?'已毕业':(it.from==='task'?'新学加入':(it.from==='custom'?'自己新增':'执行表专题'))}${it.note?' · '+esc(it.note):''}</p>
    ${rvqQuestionsHTML(it)}
    <h4>完成记录（做题数 / 错题数 / 备注，选填）</h4>
    ${rvqLogHTML(it)}
    <div class="btn-row">
      ${it.graduated?`<button class="btn" data-action="rvq-ungrad" data-k="${esc(key)}">↩ 放回队列</button>`
        :`<button class="btn" data-action="rvq-done-open" data-k="${esc(key)}" data-mode="tail">✓ 打钩完成</button><button class="btn ghost" data-action="rvq-pin" data-k="${esc(key)}">${it.pin?'取消置顶':'▲ 置顶下周先做'}</button><button class="btn ghost danger" data-action="rvq-grad-yes" data-k="${esc(key)}">🎓 毕业</button>`}
      <button class="btn ghost" data-action="close-sheet">关闭</button></div>
  </div>`);
}
function rvqQuestions(key){
  const it=rvqState().items[key]; if(!it) return;
  openSheet(it.title+' · 看题目', `<div class="card">${rvqQuestionsHTML(it)}
    <div class="btn-row"><button class="btn" data-action="rvq-preview" data-k="${esc(key)}">返回详情</button></div></div>`);
}
function rvqGradOpen(){
  const cur=rvqCurrent();
  if(!cur.length){ toast('队列里没有待做专题'); return; }
  openSheet('哪个专题毕业了？', `<div class="card">
    <p class="hint">只有这个专题的<b>所有错题都连对 2 次、全部划掉</b>，才勾毕业。毕业会移出回炉队列，不再排期；以后想练可在队列里「放回」。</p>
    ${cur.map(x=>`<div class="btn-row"><button class="btn" data-action="rvq-grad-yes" data-k="${esc(x.key)}">🎓 ${esc(x.title)} · 毕业</button></div>`).join('')}
    <div class="btn-row"><button class="btn ghost" data-action="close-sheet">取消</button></div>
  </div>`);
}
function rvqGradYes(key){ rvqGraduate(key); closeSheet(); }
/* 回炉卡交互：打钩先确认；已完成/已跳过＝只预览；撤销单独确认 */
function rvToggle(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState();
  if(rvDone(t,ws)||rvSkipped(t,ws)){ rvPreview(no); return; }
  const wk=wkAt(t.w)||{};
  openSheet('回炉卡 · '+rvLabel(t), `<div class="card">
    <p class="hint">回炉＝<b>只做当时错过的题，不看视频</b>；<b>3 道代表题连对 2 次</b>再打钩。${t.bonus?'这是补充回炉项，不占 01→94 主序号，独立打钩。':'这里打钩会同步到「本周打卡 → 回炉专题」。'}</p>
    <h3>${esc(t.title)}</h3>
    <p class="hint">${esc(t.stage)} · 第 ${t.w} 周 · 建议 ${esc(t.due)} 前完成</p>
    ${wk.main?`<p class="hint">本周主线：${esc(wk.main)}</p>`:''}
    ${t.how?`<p class="hint">做法：${esc(t.how)}</p>`:''}
    ${rvQuestionsHTML(t)}
    <div class="btn-row"><button class="btn" data-action="rv-done-yes" data-no="${no}">✓ 全对了，打钩</button>
      <button class="btn ghost" data-action="rv-skip-open" data-no="${no}">⏭ 先跳过，写原因</button></div>
    <div class="btn-row"><button class="btn ghost" data-action="close-sheet">返回，不改动</button></div>
  </div>`);
}
function rvDoneYes(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState();
  ws.done[t.key]=activeDate();
  if(ws.skip) delete ws.skip[t.key];
  save(); closeSheet(); renderAll();
  toast('✓ '+rvLabel(t)+' 已打钩');
}
function rvPreview(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(), d=rvDone(t,ws), sk=rvSkipped(t,ws), raw=rvDoneRaw(t,ws), skObj=sk?ws.skip[t.key]:null;
  openSheet('回炉 · '+rvLabel(t)+' · '+(d?'已完成':(sk?'已跳过':'待做')), `<div class="card">
    <h3>${esc(t.title)}</h3>
    <p class="hint">${esc(t.stage)} · 第 ${t.w} 周 · 建议 ${esc(t.due)} 前完成</p>
    <p class="hint">状态：${d?('✓ 已于 '+esc(String(raw||'').slice(0,16))+' 打钩'):(sk?('⏭ 已跳过 · '+esc(skObj&&skObj.reason||'')+'（'+esc(String(skObj&&skObj.at||'').slice(5))+'）'):'○ 待做')}</p>
    ${rvQuestionsHTML(t)}
    <div class="btn-row">
      ${d?`<button class="btn ghost danger" data-action="rv-undo" data-no="${no}">撤销打钩</button>`
        :sk?`<button class="btn" data-action="rv-unskip" data-no="${no}">↩ 恢复待做</button><button class="btn ghost" data-action="rv-skip-open" data-no="${no}">改跳过原因</button>`
        :`<button class="btn" data-action="rv-done-yes" data-no="${no}">✓ 打钩完成</button><button class="btn ghost" data-action="rv-skip-open" data-no="${no}">⏭ 先跳过</button>`}
      <button class="btn ghost" data-action="rv-view-week" data-v="${t.w}">看这一周执行表</button></div>
    <div class="btn-row"><button class="btn ghost" data-action="rv-done-list">已打钩清单</button>
      <button class="btn ghost" data-action="rv-skip-list">待补清单</button></div>
  </div>`);
}
function rvUndo(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  const raw=rvDoneRaw(t,weekState());
  openSheet('撤销回炉 · '+rvLabel(t)+' 的打钩？', `<div class="card">
    <h3>${esc(t.title)}</h3><p class="hint">第 ${t.w} 周 · ${esc(t.stage)} · ${esc(String(raw||'').slice(0,16))} 打钩</p>
    <p class="hint">撤销只改这一项的回炉打钩，<b>不影响视频完成、错题上传和每日计算记录</b>。本周打卡里同一项的回炉打钩也会一起取消。</p>
    <div class="btn-row"><button class="btn ghost danger" data-action="rv-undo-yes" data-no="${no}">✓ 确认撤销</button>
      <button class="btn ghost" data-action="rv-done-list">返回，不改</button></div>
  </div>`);
}
function rvUndoYes(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(); delete ws.done[t.key];
  save(); renderAll(); toast('已撤销回炉 · '+rvLabel(t)); rvDoneList();
}
function rvSkipOpen(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(), old=ws.skip&&ws.skip[t.key];
  openSheet('跳过回炉 · '+rvLabel(t)+' · 写原因', `<div class="card">
    <p class="hint">写一个以后看得懂的原因，比如「这块题太少，等错了再回来做」。标 ⏭ 跳过，<b>不算打钩</b>，之后到「待补清单」一键找回。</p>
    <h3>${esc(t.title)}</h3>
    <label class="lbl">跳过原因</label>
    <textarea id="rvReason" rows="3" placeholder="例如：目前没有在册错题，等孩子错了再回来补">${esc(old&&old.reason||'')}</textarea>
    <div class="btn-row"><button class="btn" data-action="rv-skip-save" data-no="${no}">⏭ 确认跳过</button>
      <button class="btn ghost" data-action="close-sheet">取消</button></div>
  </div>`);
}
function rvSkipSave(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(), el=$('#rvReason'), reason=(el&&el.value||'').trim();
  if(!reason){ toast('请写一下跳过原因，方便以后找回'); if(el) el.focus(); return; }
  if(!ws.skip) ws.skip={};
  ws.skip[t.key]={reason,at:activeDate()};
  delete ws.done[t.key];
  save(); closeSheet(); renderAll(); toast('⏭ '+rvLabel(t)+' 已跳过');
}
function rvUnskip(no){
  const t=RVTASKS.find(x=>x.no===no); if(!t) return;
  const ws=weekState(); if(ws.skip) delete ws.skip[t.key];
  save(); closeSheet(); renderAll(); toast(rvLabel(t)+' 已恢复为待做');
}
function rvDoneList(){
  const ws=weekState(), list=RVTASKS.filter(t=>rvDone(t,ws));
  if(!list.length){ toast('回炉卡还没有打钩的专题'); return; }
  openSheet('回炉 · 已打钩 '+list.length+' 项', `<div class="card">
    <p class="hint">点「撤销」只改回炉打钩，不动其它记录。</p>
    <div class="done-list">${list.slice().reverse().map(t=>`<div class="done-item">
      <div class="done-main"><b>${wpSeq(t.origNo||t.no)}</b><span class="wk-pill">${t.round==='三轮'?'三轮·重点':t.round}</span> ${esc(t.title)}
        <small>第 ${t.w} 周 · ${esc(String(rvDoneRaw(t,ws)||'').slice(0,16))} 打钩</small></div>
      <div class="done-btns"><button class="btn tiny ghost" data-action="rv-undo" data-no="${t.no}">撤销</button></div>
    </div>`).join('')}</div>
    <div class="btn-row"><button class="btn ghost" data-action="close-sheet">关闭</button></div>
  </div>`);
}
function rvSkipList(){
  const ws=weekState(), list=RVTASKS.filter(t=>rvSkipped(t,ws));
  if(!list.length){ toast('回炉卡没有跳过的专题'); return; }
  openSheet('回炉 · 待补 '+list.length+' 项', `<div class="card">
    <p class="hint">这些是跳过的回炉专题，按执行表顺序列出。恢复待做后仍在回炉卡里，随时能打钩。</p>
    <div class="done-list">${list.map(t=>{ const s=ws.skip[t.key]||{}; return `<div class="done-item">
      <div class="done-main"><b>${wpSeq(t.origNo||t.no)}</b><span class="wk-pill alt">跳过</span> ${esc(t.title)}
        <small>第 ${t.w} 周 · ${esc(String(s.at||'').slice(0,16))} 标记 · 原因：${esc(s.reason||'未填')}</small></div>
      <div class="done-btns"><button class="btn tiny ghost" data-action="rv-unskip" data-no="${t.no}">恢复待做</button></div>
    </div>`; }).join('')}</div>
    <div class="btn-row"><button class="btn ghost" data-action="close-sheet">关闭</button></div>
  </div>`);
}
function rvViewWeek(v){ wpViewWeek(v); switchTaskCard('review'); }

function wpTaskDone(t,ws){
  if(!t) return false;
  if(t.kind==='video') return !!ws.done[t.key];
  const g=ws.gate&&ws.gate[`W${pad2(t.w)}`];
  return !!(g&&g.passed) || !!ws.done[t.key];
}
/* v25：跳过/延后。跳过项记为 ws.skip[key]={reason,at}，不算完成，但游标会越过它。 */
function wpTaskSkipped(t,ws){
  if(!t) return false;
  return !!(ws.skip && ws.skip[t.key]);
}
/* 当前建议项（0-based 下标）：跳过「已完成」和「已延后」的，落在第一个还没处理过的。
   返回 length 表示全部处理完。仅作导航提示，不锁任何项——任意项随时可点、可打钩、可跳过。 */
function wpCursor(ws){
  for(let i=0;i<WPTASKS.length;i++){
    const t=WPTASKS[i];
    if(!wpTaskDone(t,ws) && !wpTaskSkipped(t,ws)) return i;
  }
  return WPTASKS.length;
}
function wpCurTask(){ const ws=weekState(),i=wpCursor(ws); return i<WPTASKS.length?WPTASKS[i]:null; }
function wpCurWeek(){ const t=wpCurTask(); return t?t.w:(WPW.length||94); }
function wpSeq(n){ return String(n).padStart(2,'0'); }
/* 只看视图周：手动翻周不影响任务进度，刷新/打钩后自动回到当前任务 */
let WK_VIEW=null;
function wkViewWeek(){ const w=WK_VIEW; return (w>=1&&w<=WPW.length)?w:wpCurWeek(); }

function weekState(){
  if(!S.week || typeof S.week!=='object') S.week={ cur:1, done:{}, calc:{}, gate:{}, skip:{} };
  const w=S.week;
  if(!w.done) w.done={}; if(!w.calc) w.calc={}; if(!w.gate) w.gate={}; if(!w.skip) w.skip={};
  if(!(w.cur>=1&&w.cur<=94)) w.cur=1;
  return w;
}
function wkAt(w){ return WPW[w-1]||null; }
function weekCalcDefault(w){
  const wk=wkAt(w); if(!wk) return [{tag:'mixed',n:10}];
  return (wk.calc&&wk.calc.length?wk.calc:[{tag:'mixed',n:10}]).map(c=>({tag:c.tag,n:c.n}));
}
/* v30：计算改成按周配置——key 用 W##，不再按天。兼容老版本按天存的记录：取该周任意一天的配置做默认。 */
function weekCalcCfg(w){
  const ws=weekState(), k=`W${pad2(w)}`;
  if(ws.calc[k]) return ws.calc[k];
  const wk=wkAt(w);
  if(wk){ for(let i=0;i<7;i++){ const ds=addDays(wk.start,i), old=ws.calc[`W${pad2(w)}/c/${ds}`]; if(old) return old; } }
  return weekCalcDefault(w);
}
/* 本周四项打卡（当天四类互不锁，先做哪个都行）：
   ① 本周视频 ② 每日计算（线下买题，只记录内容+打钩，不出题判分）③ 回炉专题（每周一个）④ 周末错题上传
   阶段达标测试是序列关卡，关卡周额外多一项。 */
function weekSteps(w){
  const wk=wkAt(w); if(!wk) return [];
  const steps=[];
  const vids=(wk.videos||[]).filter(v=>!v.opt);
  if(vids.length) steps.push({kind:'video',key:`W${pad2(w)}/video`,label:'本周视频',n:vids.length});
  steps.push({kind:'calc',key:`W${pad2(w)}/calc`,label:'本周计算',n:1});
  steps.push({kind:'review',key:`W${pad2(w)}/review`,label:'回炉专题',n:1});
  steps.push({kind:'upload',key:`W${pad2(w)}/upload`,label:'周末错题上传',n:1});
  if(wk.test) steps.push({kind:'gate',key:`W${pad2(w)}/gate`,label:'阶段达标测试',n:1});
  return steps;
}
function stepDone(ws,w,st){
  if(st.kind==='video'){
    const wk=wkAt(w)||{}, vids=(wk.videos||[]).filter(v=>!v.opt);
    return vids.length>0 && vids.every((v,i)=>!!ws.done[`W${pad2(w)}/v${i}`]);
  }
  if(st.kind==='calc'){
    /* v30：计算按周打卡——线下本子每天 2 页，家长只按本周打钩一次 */
    return !!ws.done[st.key];
  }
  return !!ws.done[st.key];
}
/* 本周回炉专题名（去掉「（一轮）/（二轮）」后缀），用于到错题库找对应错题 */
function reviewTopics(w){
  const wk=wkAt(w)||{};
  return (wk.review||[]).map(x=>String(x).replace(/（[^）]*）$/,'').trim()).filter(Boolean);
}
/* 执行表回炉专题名（如「和差问题」）与错题库专题名（keyPoints 里的「和差倍」）不同名，做一层别名对应 */
const REVIEW_ALIAS={ '和差问题':'和差倍','和倍问题':'和差倍','差倍问题':'和差倍','和差倍综合':'和差倍',
  '年龄问题':'年龄','还原问题':'还原与间隔','还原问题（倒推）':'还原与间隔','盈亏问题':'盈亏',
  '平均数问题':'平均与容斥','归一归总问题':'平均与容斥','周期问题':'周期与日期','双周期与最小公倍数':'周期与日期',
  '日期推算':'周期与日期','等差数列':'等差数列','直线植树':'还原与间隔','封闭图形植树':'还原与间隔',
  '爬楼梯问题':'还原与间隔','敲钟问题':'还原与间隔','蜗牛爬井':'还原与间隔','环形插旗与嵌套间隔':'还原与间隔',
  '路标与费用':'还原与间隔','鸡兔同笼':'鸡兔同笼','鸡兔同笼变式':'鸡兔同笼','容斥原理':'平均与容斥',
  '容斥与倍数结合':'平均与容斥','有序枚举':'计数','标数法与递推计数':'计数','图形计数':'计数',
  '逻辑推理':'综合','数阵图与幻方':'综合','算式谜与数字谜':'综合','巧求周长':'几何平面','统筹与优化':'综合',
  '集合与韦恩图':'平均与容斥','编码与数字问题':'综合','操作类智巧趣题':'综合' };
function topicMatch(a,b){
  if(!a||!b) return false;
  if(a===b||a.indexOf(b)>=0||b.indexOf(a)>=0) return true;
  const na=REVIEW_ALIAS[a]||a, nb=REVIEW_ALIAS[b]||b;
  return na===nb||na.indexOf(nb)>=0||nb.indexOf(na)>=0;
}
function reviewMistakes(w){
  const names=reviewTopics(w); if(!names.length) return [];
  return (S.mistakes||[]).filter(m=>m.status==='active'&&names.some(n=>
    topicMatch(topicTagOf(m),n)||topicMatch(m.tag||'',n)));
}
/* 错题的「线下定位」：整份文件显示《专题-NN》，单题显示专题+题干片段。
   家长据此在线下把对应纸质件找出来重做。 */
function mistakeRef(m){
  if(m.fileBatch) return `《${fileBatchName(topicTagOf(m),m.fileSeq)}》文件`+(m.fileName?`（${m.fileName}）`:'');
  return esc(clip(m.question||m.fileName||'（见附件）',46));
}
/* 周末复盘：按第 1/2/4 周到期的题，按专题分组，提醒家长线下找出重做。
   包含之前累积到期的题（不只本周新传的）。 */
function weekendReviewHTML(w){
  const due=dueMistakes();
  const wk=wkAt(w)||{}, wStart=wk.start||'', wEnd=wk.end||addDays(wStart,6);
  const thisWeekNew=(S.mistakes||[]).filter(m=>m.date>=wStart&&m.date<=wEnd).length;
  if(!due.length){
    return `<div class="wk-memo"><div class="wm-h">🔁 周末复习提醒<span>${thisWeekNew} 道本周新错题</span></div>
      <p class="hint">目前没有到期的旧错题。周末录入上周错题后，会在第 1 / 2 / 4 周的周末出现在这里提醒你线下重做。</p></div>`;
  }
  const groups={};
  due.forEach(m=>{ const t=topicTagOf(m); (groups[t]=groups[t]||[]).push(m); });
  const gkeys=Object.keys(groups).sort((a,b)=>groups[b].length-groups[a].length);
  return `<div class="wk-memo"><div class="wm-h">🔁 周末复习提醒<span>到期 ${due.length} 道 · 本周新传 ${thisWeekNew} 道</span></div>
    <p class="hint">除了本周新错题，这些是之前错了、按 <b>第 1 / 2 / 4 周</b>的周末该再复习的。按下面的「专题 + 序号/题」线下找出来给孩子重做，回来点结果：连对 2 次移出，又错则重新排期。</p>
    ${gkeys.map(t=>`<div class="wm-grp"><div class="wm-grp-h">${esc(t)} <small>${groups[t].length} 道</small></div>
      ${groups[t].map(m=>`<div class="wm-item"><span>${mistakeRef(m)}</span>
        <span class="wm-btns"><button class="btn tiny ghost" data-action="review-ok" data-id="${esc(m.id)}">做对了</button><button class="btn tiny ghost" data-action="review-fail" data-id="${esc(m.id)}">又错了</button></span></div>`).join('')}</div>`).join('')}
    <div class="btn-row"><button class="btn tiny ghost" data-action="go-wrong">去错题本查看全部</button></div></div>`;
}
function weekDone(ws,w){ const ss=weekSteps(w); return ss.length>0 && ss.every(st=>stepDone(ws,w,st)); }
/* v21：当天三类任务互不锁。视频之间的先后顺序由 WPTASKS 全局序号控制，不在这里锁。 */
function stepUnlocked(ws,w,idx){ return true; }

/* ---------- 进度偏离与实际完成日预测 ----------
   用「当前周实际打钩日 - 该周计划起始日」求偏移，再按已观测的实际周速外推 94 周结束日。 */
function weekForecast(){
  const ws=weekState(), curW=wpCurWeek(), wk0=wkAt(curW)||{start:WP_START};
  const planStart=wk0.start, planEndOfCur=wk0.end||addDays(planStart,6);
  // 本周实际开始日：本周最早一个实际打钩时间
  const weekKeys=Object.keys(ws.done).filter(k=>k.indexOf('W'+pad2(curW)+'/')===0);
  const dates=weekKeys.map(k=>ws.done[k]).filter(Boolean).sort();
  const thisWeekActual=dates[0]||TODAY();
  const driftDays=dayDiff(planStart,thisWeekActual);           // 正=比计划晚
  // 实际周速：用已完成周（cur 之前的周）里，每周首个打钩日之间的平均间隔
  const starts=[];
  for(let w=1;w<curW;w++){
    const ks=Object.keys(ws.done).filter(k=>k.indexOf('W'+pad2(w)+'/')===0);
    const ds=ks.map(k=>ws.done[k]).filter(Boolean).sort();
    if(ds.length) starts.push(ds[0]);
  }
  let pace=7;
  if(starts.length>=2){
    let sum=0; for(let i=1;i<starts.length;i++) sum+=dayDiff(starts[i-1],starts[i]);
    pace=clamp(sum/(starts.length-1),2,21);
  } else if(starts.length===1){
    pace=clamp(dayDiff(starts[0],thisWeekActual),2,21);
  }
  const remainW=Math.max(0,94-curW+1);
  const eta=addDays(thisWeekActual, Math.round(remainW*pace));
  const planTotal=dayDiff(WP_START,WP_END);
  const etaDrift=dayDiff(WP_END,eta);                          // 正=整体延后
  return { driftDays, pace, eta, etaDrift, planTotal, thisWeekActual, remainW,
           driftText: driftDays>0?`晚 ${driftDays} 天`:(driftDays<0?`提前 ${-driftDays} 天`:'与计划同步') };
}

/* ---------- 二轮重现：把已毕业错题在学到对应专题时重新激活 ---------- */
function weekRecycle(w){
  const wk=wkAt(w); if(!wk) return 0;
  const is2=/二轮|复习|模拟|查漏|销号|收口/.test(wk.attr||'') || w>=68;
  const want=new Set((wk.review||[]).map(x=>String(x).split('（')[0]));
  if(wk.main){ const m=String(wk.main).match(/^([\u4e00-\u9fa5A-Za-z][^：:·]{0,8})/); if(m) want.add(m[1]); }
  let n=0;
  (S.mistakes||[]).forEach(m=>{
    if(m.status!=='graduated') return;
    const tag=topicTagOf(m);
    const hit = is2 || [...want].some(t=>t&&(tag===t||tag.indexOf(t)>=0||t.indexOf(tag)>=0));
    if(hit && m.recycleWeek!==w && n<6){
      m.status='active'; m.streak=0; m.cycleStart=TODAY(); m.reviews=mkReviews(TODAY());
      m.recycleWeek=w; m.recycledAt=TODAY(); n++;
    }
  });
  if(n) save();
  return n;
}

/* ---------- 渲染：本周打卡主页 ---------- */
function renderWeek(){
  const root=$('#weekRoot'); if(!root) return;
  const ws=weekState(), w=wkViewWeek(), wk=wkAt(w), ct=wpCurTask(), cursor=wpCursor(ws);
  const ts=$('#topStage'); if(ts) ts.textContent = wk ? `第 ${w}/94 周 · ${wk.stage}` : '94 周打卡';
  if(!wk){ root.innerHTML='<div class="card">94 周数据未加载，请确认 weekplan.js 已上传。</div>'; return; }
  weekRecycle(w);   /* 复活二轮错题（副作用），渲染在周末提醒/错题本里体现 */
  const fc=weekForecast();
  const strong=fc.etaDrift>14?'落后':(fc.etaDrift<-14?'领先':'正常');

  /* 建议当前项（全局序号）：越过已完成和已延后的；不锁任何项 */
  const doneN=WPTASKS.filter(t=>wpTaskDone(t,ws)).length;
  const skipN=WPTASKS.filter(t=>wpTaskSkipped(t,ws)).length;
  let html=`<div class="wk-cur">
    <div class="wkc-main"><span class="wkc-tag">建议当前 · 第 ${ct?wpSeq(ct.origNo||ct.no)+' / '+WPTASKS.length:'✓'} 项${skipN?' · '+skipN+' 项已延后':''}</span>
      <b>${ct?esc(ct.title):'执行表主任务已全部处理，可进入初中衔接'}</b>
      <small>${ct?`第 ${ct.w} 周 · ${esc(ct.stage)} · ${ct.kind==='gate'?'阶段达标测试':'培优A视频'} · 不强制顺序，任一项都能点`:''}</small></div>
    <div class="wkc-acts">
      ${skipN?`<button class="btn tiny ghost" data-action="skip-list">待补 ${skipN} 项 · 查看</button>`:''}
      ${doneN?`<button class="btn tiny ghost" data-action="done-list">已完成 ${doneN} 项 · 查看/撤销</button>`:''}
      ${ct?`<button class="btn tiny ghost" data-action="week-unlock">处理建议项</button>`:''}
    </div>
  </div>`;
  if(WK_VIEW && w!==wpCurWeek()) html+=`<div class="wk-viewnote">正在查看第 ${w} 周（不影响任务进度）<button class="btn tiny ghost" data-action="week-cur">回到当前任务 ${ct?wpSeq(ct.origNo||ct.no):''} ›</button></div>`;

  html+=`<div class="wk-hero">
    <div class="wk-hero-l"><span class="wk-label">当前 · 第 ${w} / 94 周</span>
      <h3>${esc(wk.main)}</h3>
      <div class="wk-meta"><span class="wk-pill">${esc(wk.stage)}</span><span class="wk-pill alt">${esc(wk.attr)}</span>
        <span>计划 ${esc(wk.start)} ~ ${esc(wk.end)}</span></div>
    </div>
    <div class="wk-hero-r">
      <div class="wk-kpi ${strong==='落后'?'bad':(strong==='领先'?'good':'')}">
        <span>预计全部完成（按实际打钩速度）</span><b>${esc(fc.eta)}</b>
        <small>94 周计划表到 ${esc(WP_END)}，当前${fc.driftText}</small>
      </div>
      <div class="wk-kpi"><span>实际周速</span><b>${fc.pace.toFixed(1)} 天/周</b><small>计划 7 天/周</small></div>
    </div>
  </div>`;

  const wd=doneN;
  html+=`<div class="wk-bar"><div class="wk-bar-in" style="width:${Math.round(wd/WPTASKS.length*100)}%"></div></div>
    <div class="wk-bar-note">主任务 ${wd}/${WPTASKS.length} 项完成${skipN?' · '+skipN+' 项延后待补':''} · 建议第 ${ct?wpSeq(ct.origNo||ct.no):'—'} 项 · 不强制顺序，任意项随时可做</div>`;

  // 当天三类任务互不锁：视频按全局序号，计算/错题随时可做
  const ss=weekSteps(w);
  html+=`<div class="wk-steps">`;
  ss.forEach((st,idx)=>{
    const done=stepDone(ws,w,st);
    const tip=st.kind==='video'?'不限序':(done?'已完成':'随时可做');
    html+=`<div class="wk-step ${done?'done':'now'}" id="wks-${st.kind}">
      <div class="wk-step-h"><span class="wk-step-i">${done?'✓':''}</span>
        <b>${esc(st.label)}</b><em class="${done?'':'hot'}">${tip}</em></div>
      <div class="wk-step-b">${weekStepBody(w,st,true,done)}</div></div>`;
  });
  html+=`</div>`;

  // 周切换
  html+=`<div class="wk-nav">
    <button class="btn ghost" data-action="week-prev" ${w<=1?'disabled':''}>‹ 看上一周</button>
    ${WK_VIEW?`<button class="btn" data-action="week-cur">🎯 回到当前任务</button>`:''}
    <button class="btn ghost" data-action="week-next" ${w>=94?'disabled':''}>看下一周 ›</button>
    <button class="btn ghost" data-action="week-jump">跳到指定周</button>
  </div>`;
  html+=`<div class="wk-foot">执行表序号只是建议顺序，<b>不强制</b>：第 ${ct?wpSeq(ct.origNo||ct.no):'—'} 项是还没处理的建议项，你也可以先做后面任何一讲；暂时不想学的点那一项「先跳过」写原因，标 ⏭ 留待补。当天先看视频、先做计算、还是先清错题，随你。计划的日期只是基准；打钩的实际时间单独记录，用来算偏离和预计完成日。</div>`;

  root.innerHTML=html;
}

/* 各步骤内部的按钮/清单 */
function weekStepBody(w,st,unlocked,done){
  const ws=weekState(), wk=wkAt(w)||{};
  if(!unlocked) return `<p class="hint">先完成上一步，这里才会解锁。</p>`;
  if(st.kind==='video'){
    const vids=(wk.videos||[]).filter(v=>!v.opt);
    if(!vids.length) return `<p class="hint">本周无新视频：规则型计算家长讲 3 分钟 + 直接练；阶段测试周做出口测；二轮 / 查漏周直接做错题。<br>校内同步备选：${esc(wk.backup||'无')}</p>`;
    const cursor=wpCursor(ws);
    return `<div class="wk-vlist">${vids.map((v,i)=>{
        const key=`W${pad2(w)}/v${i}`, d=ws.done[key];
        const task=WPTASKS.find(t=>t.key===key), no=task?task.no:null;
        const sk=task?wpTaskSkipped(task,ws):false, skObj=sk?ws.skip[key]:null;
        const isCur=!!no&&(no-1)===cursor;
        return `<div class="wk-vitem ${d?'ok':''} ${sk?'skipped':''} ${isCur?'iscur':''}">
          <button class="wk-check" data-action="week-video" data-id="${no||i}">${d?'✓':(sk?'⏭':'○')}</button>
          <span>${no?`<em class="wk-no">${wpDispSeq(no)}</em>`:''}${esc(v.t)}</span>
          ${d?`<small>${esc(cnDate(d))} 完成</small>`:(sk?`<small>已延后 · ${esc(skObj&&skObj.reason||'')}</small>`:(isCur?'<small class="hot">← 建议这项</small>':''))}</div>`;
      }).join('')}</div>
      ${wk.backup?`<p class="hint">卡住时才看的校内同步备选：${esc(wk.backup)}</p>`:''}
      <p class="hint">序号只是执行表顺序，<b>不强制</b>：先学哪讲、要不要跳过都由你定。不想现在学的点那一项选「先跳过」并写原因，会标 ⏭，建议项自动往后走。看完让孩子用 1 句话复述讲了什么。已学过又做错的回炉专题直接做错题，不用重看整讲。</p>`;
  }
  if(st.kind==='calc'){
    /* v30：按周提示「这周做哪类计算」；线下本子每天 2 页，家长按周打钩一次 */
    const done=ws.done[st.key];
    const cfg=weekCalcCfg(w), txt=weekCalcText(w);
    const types=cfg.map(c=>`<span class="wk-ctype">${esc(calcName(c.tag))}${c.n?' <small>'+c.n+' 题</small>':''}</span>`).join('');
    const note=txt?`<p class="wk-cnote">家长备注：${esc(txt)}</p>`:'';
    return `<div class="wk-cweek ${done?'ok':''}">
      <div class="wkw-head"><b>本周做：</b>${types||'<span class="wk-ctype">按计算工具链推进</span>'}</div>
      <p class="hint">线下买的计算本，<b>每天做 2 页</b>（照上面的类型买对应练习），做完<b>本周打钩一次</b>即可。不用在线做题、不用录答案。周末统一把计算错题录进错题本。</p>
      ${note}
      <div class="btn-row">
        <button class="btn ${done?'ghost':''}" data-action="week-calc">${done?'✓ '+cnDate(done)+' 已完成 · 查看/撤销':'✓ 本周计算做完了，打钩'}</button>
        <button class="btn ghost" data-action="calc-plan">📅 看后面几周做哪些计算</button>
        <button class="btn ghost" data-action="week-calc-edit">调整本周计算类型</button>
      </div></div>`;
  }
  if(st.kind==='review'){
    const q=rvqInit(), cur=rvqCurrent(), d=ws.done['W'+pad2(w)+'/review'];
    if(!cur.length) return '<p class="hint">回炉队列里暂时没有待做专题（都毕业了）。到任务卡把新学的一项「加入回炉」就能继续。</p>';
    return `<div class="rvq-nowcard">
      <p class="hint">本周推荐 <b>${cur.map(x=>esc(x.title)).join('、')}</b>：拿出这份纸质错题合集，做里面还没划掉的题。<b>每道连对 2 次划掉</b>，错的讲解后重做；整个专题的题都划掉才毕业。题和对错记在纸上，工作台只排「这周做哪个」。</p>
      <p class="hint">没轮到的专题要提前做？到回炉卡点那一项的「✓ 打钩完成」即可；原来学过但清单里没有的，点「＋ 新增专题」加进来。</p>
      <div class="btn-row">
        <button class="btn ${d?'ghost':''}" data-action="rvq-done" data-mode="tail">✓ 本周推荐的做过了 · 记一笔</button>
        <button class="btn ghost" data-action="rvq-done" data-mode="next">↻ 做过了 · 错题多，下周继续</button>
        <button class="btn ghost danger" data-action="rvq-grad-open">🎓 整个专题毕业了</button>
        <button class="btn ghost" data-action="rvq-add-open">＋ 新增专题</button>
      </div>
      ${d?`<p class="hint">已于 ${esc(d)} 记过本周回炉。</p>`:''}
    </div>`;
  }
  if(st.kind==='upload'){
    const d=ws.done[`W${pad2(w)}/upload`];
    return `<p class="hint">周末把本周孩子做错的题传进来：<b>视频后练习题、线下计算题、回炉专题又错的题</b>都可以。单题拍照/打字，或整份文件一次传（自动按专题编号）。</p>
      <div class="btn-row"><button class="btn ${d?'ghost':''}" data-action="week-upload">${d?'✓ 本周已上传 · 再传':'📤 上传本周错题'}</button></div>
      ${d?`<p class="hint">已于 ${esc(d)} 上传。</p>`:''}
      ${weekendReviewHTML(w)}`;
  }
  if(st.kind==='gate'){
    const g=ws.gate[`W${pad2(w)}`];
    return `<p class="hint">${esc(wk.gate||'到下一专题前的达标测试')}。工作台给出一段 AI 关键词（本阶段全部所学内容），你复制去让 AI 出题、孩子线下做，回来填达标率；≥80% 才放行。</p>
      <div class="btn-row"><button class="btn ${g&&g.passed?'ghost':''}" data-action="week-gate">${g&&g.passed?`✓ 已通过 ${g.rate}% · 可再测`:'📝 打开 AI 出题关键词 / 填达标率'}</button></div>
      ${g?`<p class="hint">最近一次：${g.rate}% · ${g.passed?'通过':'未过'} · ${esc(g.at)}</p>`:''}`;
  }
  return '';
}

/* ---------- 本周打卡交互 ---------- */
function weekVideoToggle(no){
  const t=WPTASKS.find(x=>x.no===no&&x.kind==='video');
  if(!t) return;
  if(wpTaskDone(t,weekState())){ wpOpenTask(no); return; }   /* 已完成：预览，不直接改 */
  wpConfirmDone(no);   /* 当前项：先确认，避免误触推进 */
}
function weekVideoNone(){
  const ws=weekState(), w=wkViewWeek(), wk=wkAt(w)||{}, vids=(wk.videos||[]).filter(v=>!v.opt);
  if(vids.length) return;
  ws.done[`W${pad2(w)}/video`]=activeDate(); save(); renderAll(); toast('✓ 已确认');
}
/* v30：按周计算——线下本子每天 2 页，工作台只提示「这周做哪类」+ 家长按周打钩。
   配置/key 都用 W##。打钩先确认、已完成点开＝预览、撤销二次确认（v23 口径）。 */
function weekCalcText(w){
  const cfg=weekCalcCfg(w);
  return cfg.filter(c=>c.text).map(c=>c.text).join('、')||'';
}
function wkCalcLabel(w){ const t=weekCalcCfg(w).map(c=>calcName(c.tag)).join('、'); return t||'本周计算'; }
function weekOpenCalc(){
  const w=wkViewWeek(), ws=weekState(), key=`W${pad2(w)}/calc`;
  const d=ws.done[key];
  const cfg=weekCalcCfg(w), suggest=cfg.map(c=>calcName(c.tag)+(c.n?' '+c.n+'题':'')).join('、')||'按计算工具链推进';
  if(d){
    /* 已完成：预览详情，不直接改状态 */
    openSheet(`第 ${w} 周 · 本周计算 · 已完成`, `
      <div class="card"><p class="hint">✅ 已于 <b>${esc(d)}</b> 打钩。本周计算类型：<b>${esc(suggest)}</b>。</p>
        ${weekCalcText(w)?`<p class="hint">家长备注：${esc(weekCalcText(w))}</p>`:''}
        <div class="btn-row"><button class="btn ghost" data-action="week-calc-undo">撤销本周打钩</button>
          <button class="btn ghost" data-action="close-sheet">关闭</button></div></div>`);
    return;
  }
  openSheet(`第 ${w} 周 · 本周计算 · 确认打钩`, `
    <div class="card"><p class="hint">线下买的计算本，<b>每天做 2 页</b>。本周类型：<b>${esc(suggest)}</b>。确认孩子这周都做完了再打钩。</p>
      <label class="lbl">家长备注（可不填，如「P20–P23 小数乘法」）</label>
      <input type="text" id="wccText" value="${esc(weekCalcText(w))}" placeholder="例如：计算本 P20–P23，每天 2 页">
      <div class="btn-row">
        <button class="btn" data-action="week-calc-done">✓ 确认完成，打钩</button>
        <button class="btn ghost" data-action="close-sheet">取消</button></div>
    </div>`);
}
function weekCalcDone(){
  const w=wkViewWeek(), ws=weekState(), key=`W${pad2(w)}/calc`;
  if(ws.done[key]){ toast('本周已经打过钩了；要改请先撤销'); return; }
  const txt=($('#wccText')&&$('#wccText').value.trim())||'';
  const cfg=weekCalcCfg(w).map(c=>Object.assign({},c));
  if(txt){ if(cfg.length) cfg[0].text=txt; else cfg.push({tag:'mixed',n:0,text:txt}); }
  ws.calc[`W${pad2(w)}`]=cfg;
  ws.done[key]=activeDate();
  save(); closeSheet(); renderAll(); toast('✓ 本周计算已打钩');
}
function weekCalcUndo(){
  const w=wkViewWeek(), ws=weekState(), key=`W${pad2(w)}/calc`;
  if(!ws.done[key]) return;
  openSheet(`撤销第 ${w} 周计算打钩？`, `
    <div class="card"><p class="hint">撤销只改这一项的计算打钩，<b>不影响视频、回炉专题、错题和达标率</b>。撤销后可重新打钩。</p>
      <div class="btn-row"><button class="btn" data-action="week-calc-undo-yes">确认撤销</button>
        <button class="btn ghost" data-action="close-sheet">取消</button></div></div>`);
}
function weekCalcUndoYes(){
  const w=wkViewWeek(), ws=weekState(), key=`W${pad2(w)}/calc`;
  delete ws.done[key]; save(); closeSheet(); renderAll(); toast('已撤销本周计算打钩');
}
/* v30：预览未来每周的计算安排——按执行表 94 周列出「这周做哪类计算」 */
function openCalcPlan(){
  const cur=wpCurWeek();
  const rows=WPW.map(w=>{
    const cfg=(w.calc&&w.calc.length?w.calc:[{tag:'mixed',n:10}]);
    const types=cfg.map(c=>`${esc(calcName(c.tag))}${c.n?' <small>'+c.n+' 题</small>':''}`).join('、');
    return `<div class="cp-row ${w.w===cur?'iscur':''} ${w.w<cur?'past':''}">
      <span class="cp-w">W${pad2(w.w)}</span>
      <span class="cp-types">${types}</span>
      <span class="cp-date">${esc(w.start.slice(5))}</span></div>`;
  }).join('');
  openSheet('未来每周计算安排 · 94 周执行表', `
    <div class="card"><p class="hint">这是执行表给每周安排的计算类型（线下本子每天 2 页）。<b>可以提前按类型买练习本</b>：同一类可以买一本，跨几周接着做。家长也能在每周卡片里「调整本周计算类型」。</p>
      <div class="cp-legend"><span>W = 周次</span><span>右侧是计划起始日</span><span class="hot">高亮＝建议当前周</span></div>
      <div class="cp-list">${rows}</div></div>`);
}
function weekReviewDone(){
  const ws=weekState(), w=wkViewWeek(), key=`W${pad2(w)}/review`;
  if(ws.done[key]){ delete ws.done[key]; toast('已取消回炉打钩'); }
  else ws.done[key]=activeDate();
  save(); renderAll();
  if(ws.done[key]) toast('✓ 本周回炉已打钩');
}
/* 错题上传：单题拍照/输入 + 整份文件合集（按专题上传顺序自动编号）
   这份工作台是给家长记录用的；孩子不在这里做题。 */
let WK_UP={imageKey:'',mode:'single',file:null,dataURL:''};
const WK_FILE_MAX=12*1024*1024;
/* 某专题下已归档的文件份数 +1（按上传顺序编号） */
function nextFileSeq(topic){
  let n=0; (S.mistakes||[]).forEach(m=>{ if(m.fileBatch && (topicMatch(topicTagOf(m),topic)||topicMatch(m.tag||'',topic))) n++; });
  return n+1;
}
function fileBatchName(topic,seq){ return topic+'-'+String(seq).padStart(2,'0'); }
function weekOpenUpload(){
  WK_UP={imageKey:'',mode:'single',file:null,dataURL:''};
  const cats=TOPIC_LIST().slice();
  const calcNames=Object.keys(D.calcTagNames||{}).map(k=>D.calcTagNames[k]);
  openSheet('上传本周错题', `
    <div class="card"><h3>把本周孩子做错的题录进来</h3>
      <p class="hint">这是<b>给家长记录用</b>的工作台。两种方式：单题拍照/打字，或整份文件一次传（某个专题的错题合集，不用一题一题录）。建议周末统一录上周错题，录进来后按第 1 / 2 / 4 周的周末提醒你线下找出来重做；连对 2 次移出，二轮学到对应专题再出现。</p>
      <div class="seg" id="wuMode"><button class="seg-b on" data-action="week-up-mode" data-v="single">📷 单题拍照 / 输入</button><button class="seg-b" data-action="week-up-mode" data-v="file">📄 整份文件合集</button></div>
      <div id="wuSingle"></div><div id="wuFileBody" class="hidden"></div>
    </div>`);
  WK_UP.kind='word'; WK_UP.cats=cats; WK_UP.calcNames=calcNames;
  renderWeekUploadBody();
}
function renderWeekUploadBody(){
  if(WK_UP.mode==='file'){
    const box=$('#wuFileBody'); if(!box) return;
    box.innerHTML=`
      <label class="lbl">这份文件属于哪个专题</label>
      <select id="wuFTopic">${WK_UP.cats.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>
      <p class="hint" id="wuFSeqHint"></p>
      <div class="btn-row"><button class="btn ghost" data-action="week-up-file-pick">📎 选择文件（PDF / Word / 多图合集）</button></div>
      <input type="file" id="wuFFile" hidden>
      <div id="wuFInfo" class="attach-info">还没选文件</div>
      <label class="lbl">错题日期（补录旧题就改这里）</label>
      <input type="date" id="wuDate" value="${activeDate()}">
      <label class="lbl">备注（可不填）</label>
      <input type="text" id="wuFNote" placeholder="例如：鸡兔同笼错题 8 道，重点第 3、7 题">
      <div class="btn-row"><button class="btn" data-action="week-up-file-save">✓ 保存这份文件并编号</button></div>
      <p class="hint">📌 文件本体只存在这台设备；专题、编号、复习日期会同步。到复习日工作台会提醒你「复习《专题-NN》这份文件」，你线下找出来给孩子重做，再回来判对错。</p>`;
    updateFileSeqHint();
    return;
  }
  const box=$('#wuSingle'); if(!box) return;
  box.innerHTML=`
    <label class="lbl">错题日期（补录旧题就改这里）</label>
    <input type="date" id="wuDate" value="${activeDate()}">
    <div class="btn-row"><button class="btn ghost" data-action="week-up-photo">📷 拍照 / 选图</button></div>
    <input type="file" id="wuFile" accept="image/*" hidden>
    <div id="wuImg"></div>
    <label class="lbl">题目文字（可只传图不填字）</label>
    <textarea id="wuText" placeholder="例如：每人分 5 颗多 2 颗，每人分 7 颗少 6 颗，求人数。"></textarea>
    <label class="lbl">归到哪一类 —— 先选「专题」还是「计算」</label>
    <div class="seg" id="wuSeg"><button class="seg-b on" data-action="week-up-kind" data-v="word">专题应用题</button><button class="seg-b" data-action="week-up-kind" data-v="calc">计算</button></div>
    <div id="wuCatBox"></div>
    <label class="lbl">孩子的答案 / 正确答案（可不填）</label>
    <input type="text" id="wuChild" placeholder="孩子写的答案"><input type="text" id="wuCorrect" placeholder="正确答案">
    <label class="lbl">错在哪</label>
    <select id="wuReason">${D.reasons.map(r=>`<option value="${esc(r)}">${esc(r)}</option>`).join('')}</select>
    <input type="text" id="wuNote" placeholder="补一句具体原因（可不填）">
    <div class="btn-row"><button class="btn" data-action="week-up-save">✓ 保存这一题</button></div>`;
  renderWeekUploadCats();
}
function updateFileSeqHint(){
  const sel=$('#wuFTopic'), hint=$('#wuFSeqHint'); if(!sel||!hint) return;
  const seq=nextFileSeq(sel.value);
  hint.innerHTML=`保存后命名为 <b>${esc(fileBatchName(sel.value,seq))}</b>（这个专题第 ${seq} 份，以后再传会自动接着编号）`;
}
async function weekFilePicked(file){
  if(!file) return;
  if(file.size>WK_FILE_MAX){ toast('文件超过 12MB，请压缩或拆成几份再传'); return; }
  try{
    const data=await new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=()=>rej(r.error); r.readAsDataURL(file); });
    WK_UP.file=file; WK_UP.dataURL=data;
    const info=$('#wuFInfo');
    if(info) info.innerHTML=`<b>📎 ${esc(file.name)}</b><small>${(file.size/1024).toFixed(0)} KB ｜ ${esc(file.type||'未知格式')}</small>`;
    toast('✓ 文件已就绪');
  }catch(e){ toast('读取文件失败：'+(e.message||e)); }
}
async function weekFileSave(){
  if(!WK_UP.file||!WK_UP.dataURL){ toast('请先选择文件'); return; }
  const topic=$('#wuFTopic')?$('#wuFTopic').value:'综合';
  const seq=nextFileSeq(topic), name=fileBatchName(topic,seq);
  const d=($('#wuDate')&&$('#wuDate').value)||activeDate();
  const note=($('#wuFNote')&&$('#wuFNote').value.trim())||'';
  const key='att:'+uid();
  try{ await IMG.put(key,WK_UP.dataURL); }
  catch(e){ toast((e&&e.message)||'文件保存失败，可能存储空间不足'); return; }
  addMistake({taskId:'',stage:'第'+wkViewWeek()+'周',tag:topic,topicTag:topic,type:'file',source:'文件合集',date:d,
    question:'📄《'+name+'》'+(WK_UP.file.name?'（'+WK_UP.file.name+'）':''),
    fileKey:key,fileName:WK_UP.file.name||name,fileType:WK_UP.file.type||'',fileBatch:true,fileSeq:seq,
    reason:'待线下重做判定',note:note});
  const ws=weekState(), vw=wkViewWeek(); WK_VIEW=null; ws.done[`W${pad2(vw)}/upload`]=activeDate();
  save(); closeSheet(); renderAll(); toast('✓ 已存为《'+name+'》，按第 1 / 2 / 4 周的周末排进复习提醒');
}
function renderWeekUploadCats(){
  const box=$('#wuCatBox'); if(!box||!WK_UP) return;
  const list=WK_UP.kind==='calc'?WK_UP.calcNames:WK_UP.cats;
  box.innerHTML=`<label class="lbl">${WK_UP.kind==='calc'?'计算类型':'专题'}</label><select id="wuCat">${list.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>`;
}
async function weekUploadPicked(file){
  if(!file) return;
  try{ WK_UP.imageKey='i'+uid(); await IMG.put(WK_UP.imageKey, await compress(file));
    const img=$('#wuImg'); if(img) img.innerHTML=`<img class="thumb" src="${attBlobURL(WK_UP.imageKey,'')}" alt="错题照片">`;
    toast('✓ 照片已附'); }
  catch(e){ toast('照片保存失败：'+(e.message||e)); }
}
function weekUploadSave(){
  const text=($('#wuText')&&$('#wuText').value.trim())||'';
  if(!text&&!WK_UP.imageKey){ toast('请填题目文字或上传照片'); return; }
  const cat=$('#wuCat')?$('#wuCat').value:'综合';
  const d=($('#wuDate')&&$('#wuDate').value)||activeDate();
  addMistake({taskId:'',stage:'第'+wkViewWeek()+'周',tag:cat,topicTag:cat,
    type:WK_UP.kind==='calc'?'calc':'word',source:'本周错题',date:d,
    question:text,imageKey:WK_UP.imageKey,
    childAnswer:($('#wuChild')&&$('#wuChild').value.trim())||'',correctAnswer:($('#wuCorrect')&&$('#wuCorrect').value.trim())||'',
    reason:($('#wuReason')&&$('#wuReason').value)||'思路错误',note:($('#wuNote')&&$('#wuNote').value.trim())||''});
  const ws=weekState(), vw=wkViewWeek(); WK_VIEW=null; ws.done[`W${pad2(vw)}/upload`]=activeDate();
  save(); closeSheet(); renderAll(); toast('✓ 已存入错题本，之后第 1 / 2 / 4 周的周末会提醒重做');
}
/* 本周计算类型/题量编辑（v30：按周，不再按天） */
function openWeekCalcEdit(){
  const w=wkViewWeek();
  const allTags=Object.keys(D.calcTagNames||{});
  openSheet(`第 ${w} 周 · 调整本周计算`, `
    <div class="card"><p class="hint">这一周计算本要做的类型和题量。可以只留 1 类，也可以加几类；家长按孩子情况改。线下每天做 2 页。</p>
      <div id="wceRows"></div>
      <div class="btn-row"><button class="btn ghost" data-action="week-calcedit-add">+ 加一类</button></div>
      <div class="btn-row"><button class="btn" data-action="week-calcedit-save">保存这一周的设置</button></div>
    </div>`);
  WK_EDIT=weekCalcCfg(w).map(c=>({tag:c.tag,n:c.n}));
  renderCalcEditRows(allTags);
}
let WK_EDIT=[];
function renderCalcEditRows(tags){
  const box=$('#wceRows'); if(!box) return;
  box.innerHTML=WK_EDIT.map((c,i)=>`<div class="wce-row">
    <select data-wce-tag="${i}">${tags.map(t=>`<option value="${esc(t)}" ${c.tag===t?'selected':''}>${esc(calcName(t))}</option>`).join('')}</select>
    <input type="number" min="1" max="60" value="${c.n}" data-wce-n="${i}" aria-label="题量">
    <button class="btn tiny ghost" data-action="week-calcedit-del" data-id="${i}">删</button></div>`).join('');
}
function weekCalcEditSave(){
  const ws=weekState(), w=wkViewWeek();
  WK_EDIT.forEach((c,i)=>{
    const ts=document.querySelector(`[data-wce-tag="${i}"]`), ns=document.querySelector(`[data-wce-n="${i}"]`);
    if(ts) c.tag=ts.value; if(ns) c.n=clamp(parseInt(ns.value,10)||10,1,60);
  });
  ws.calc[`W${pad2(w)}`]=WK_EDIT.map(c=>({tag:c.tag,n:c.n}));
  save(); closeSheet(); renderAll(); toast('✓ 本周计算类型已保存');
}

/* 周切换（仅看视图，不改任务进度）/ 家长强制确认当前项 */
function weekViewShift(d){
  const base=wkViewWeek(), v=clamp(base+d,1,WPW.length||94);
  WK_VIEW=(v===wpCurWeek())?null:v; renderAll();
}
function weekViewCur(){ WK_VIEW=null; renderAll(); }
function weekUnlock(){
  const t=wpCurTask();
  if(!t){ closeSheet(); toast('主任务已全部完成'); return; }
  if(t.kind==='gate'){ WK_VIEW=t.w; weekOpenGate(); return; }   /* 阶段测去填达标率，不直接放行 */
  wpConfirmDone(t.no);   /* 和其他打钩入口一样，先确认再推进 */
}
function weekJump(){
  const ct=wpCurTask(), cw=wpCurWeek();
  openSheet('看指定周', `<div class="card"><p class="hint">只是查看某一周的执行表，不影响任务序号。落下没做完的任务永远停在原地，不会随日期跳过。</p>
    <label class="lbl">第几周（1–${WPW.length||94}）</label><input type="number" id="wjNum" min="1" max="${WPW.length||94}" value="${wkViewWeek()}">
    <div class="btn-row"><button class="btn" data-action="week-jump-go">查看这一周</button>
      <button class="btn ghost" data-action="week-cur">回到当前任务</button></div>
    <p class="hint">当前任务：第 ${ct?wpSeq(ct.origNo||ct.no):'—'} 项 · 第 ${cw} 周 · 计划 ${esc((wkAt(cw)||{}).start||'')} 起</p></div>`);
}
function weekJumpGo(){
  const v=parseInt($('#wjNum')&&$('#wjNum').value,10);
  if(!(v>=1&&v<=WPW.length)){ toast('请输入 1–'+WPW.length+' 之间的周次'); return; }
  WK_VIEW=(v===wpCurWeek())?null:v; closeSheet(); renderAll();
  toast('已切到第 '+v+' 周'+(WK_VIEW?'（仅查看，不影响任务进度）':''));
}

/* ---------------- 阶段达标测试：AI 关键词出题（工作台不出题，家长拿关键词让 AI 出） ----------------
   覆盖「上一个关卡周之后 ~ 本关卡周」的全部所学内容：主线、视频讲次、计算类型、回炉专题。
   家长复制关键词去问 AI → AI 出题 → 孩子线下做 → 回来填达标率；≥80% 放行。 */
function gateWeekRange(w){
  const gates=Object.keys(WP.gateWeeks||{}).map(Number).sort((a,b)=>a-b);
  let from=1;
  gates.forEach(g=>{ if(g<w) from=g+1; });
  return {from,to:w,weeks:WPW.filter(x=>x.w>=from&&x.w<=w)};
}
function gateAIKeyword(w){
  const wk=wkAt(w)||{}, range=gateWeekRange(w);
  const title=(WP.gateWeeks||{})[String(w)]||'阶段达标测试';
  const stages=[...new Set(range.weeks.map(x=>x.stage))].join(' / ');
  const mains=range.weeks.map(x=>`第${x.w}周：${x.main||''}`).filter(s=>s.indexOf('：')<s.length-1);
  const vids=[]; range.weeks.forEach(x=>(x.videos||[]).filter(v=>!v.opt).forEach(v=>{ if(vids.indexOf(v.t)<0) vids.push(v.t); }));
  const calcs=[]; range.weeks.forEach(x=>(x.calc||[]).forEach(c=>{ const n=calcName(c.tag); if(calcs.indexOf(n)<0) calcs.push(n); }));
  const topics=[]; range.weeks.forEach(x=>(x.review||[]).forEach(t=>{ const n=String(t).replace(/（[^）]*）$/,''); if(topics.indexOf(n)<0) topics.push(n); }));
  const kp=[]; topics.forEach(t=>{ const pts=D.keyPoints[t]; if(pts) pts.forEach(p=>{ if(kp.indexOf(p)<0) kp.push(p); }); });
  let s=`【小学数学达标测试·出题任务】\n`;
  s+=`请按下面列出的全部内容，出一套达标测试卷，检验孩子是否真正学懂（阶段：${stages}；关卡：${title}）。\n\n`;
  s+=`一、考查范围（逐周主线）：\n${mains.map((m,i)=>`${i+1}. ${m}`).join('\n')}\n\n`;
  if(vids.length) s+=`二、对应培优A讲次（按其知识点命题，不超纲）：\n${vids.map(v=>'· '+v).join('\n')}\n\n`;
  if(calcs.length) s+=`三、计算类型（必考，给出梯度）：\n${calcs.map(c=>'· '+c).join('、')}\n\n`;
  if(topics.length) s+=`四、应用题专题（覆盖每个）：\n${topics.map(t=>'· '+t).join('、')}\n`;
  if(kp.length) s+=`　每个专题要考查的要点：\n${kp.slice(0,20).map(p=>'　- '+p).join('\n')}\n\n`;
  s+=`五、试卷要求：\n`;
  s+=`· 共 10 题：6 道计算（口算+笔算混合，含 2 道本周新学类型）+ 4 道应用题（每个专题至少 1 道）。\n`;
  s+=`· 难度按课标内为主，可含 1–2 道本阶段易错/变式题，不要超纲到下一阶段。\n`;
  s+=`· 每题附答案与简要过程；应用题先给题目，答案单独放最后。\n`;
  s+=`· 我会把孩子的作答结果告诉你，请帮我按题号统计正确率并指出薄弱知识点。`;
  return s;
}
function weekOpenGate(){
  const ws=weekState(), w=wkViewWeek(), wk=wkAt(w)||{}, g=ws.gate[`W${pad2(w)}`];
  const kw=gateAIKeyword(w);
  openSheet(`第 ${w} 周 · 阶段达标测试`, `
    <div class="card"><h3>${esc((WP.gateWeeks||{})[String(w)]||'阶段达标测试')}</h3>
      <p class="hint">孩子学完这一整阶段的视频、要进入下一专题前做一次达标。工作台<b>不直接出题</b>：把下面这段关键词复制发给 AI，让 AI 出题打印给孩子线下做；做完把达标率填回来，≥80% 才放行进入下一专题。</p>
      <div class="btn-row"><button class="btn" data-action="week-gate-copy">📋 复制 AI 出题关键词</button></div>
      <textarea id="wgKey" rows="12" style="font-size:12px" readonly>${esc(kw)}</textarea>
      <p class="hint">关键词已覆盖第 ${gateWeekRange(w).from}–${w} 周的全部主线、视频讲次、计算类型和回炉专题。</p>
      <label class="lbl">孩子做完后的达标率（做对题数 ÷ 总题数）</label>
      <div class="gate-rate"><input type="number" id="wgRight" min="0" placeholder="做对" ><span>/</span><input type="number" id="wgTotal" min="1" placeholder="总题数" value="10"><span class="gr-pct" id="wgPct">—</span></div>
      <div class="btn-row"><button class="btn" data-action="week-gate-save">✓ 保存达标率</button></div>
      ${g?`<p class="hint">最近一次：${g.rate}% · ${g.passed?'✅ 通过':'未过'} · ${esc(g.at)}</p>`:''}
      <p class="hint">达到 80% 会自动放行到序列下一项；没过就把错的题补进错题本，过几天再测一次。</p>
    </div>`);
  const calc=()=>{ const r=parseInt($('#wgRight').value,10), t=parseInt($('#wgTotal').value,10);
    const el=$('#wgPct'); if(el) el.textContent=(r>=0&&t>0)?Math.round(r/t*100)+'%':'—'; };
  ['wgRight','wgTotal'].forEach(id=>{ const el=$('#'+id); if(el) el.addEventListener('input',calc); });
}
function calcGateRate(){ const r=parseInt($('#wgRight')&&$('#wgRight').value,10), t=parseInt($('#wgTotal')&&$('#wgTotal').value,10);
  return (r>=0&&t>0)?Math.round(r/t*100):null; }
function weekGateSave(){
  const ws=weekState(), w=wkViewWeek(), rate=calcGateRate();
  if(rate===null){ toast('请填做对题数和总题数'); return; }
  const passed=rate>=80, k='W'+pad2(w);
  ws.gate[k]={rate,passed,at:activeDate(),byParent:true,ai:true};
  /* 没填错题就不自动建错题条目（线下题，家长自己决定要不要传） */
  if(passed) ws.done[k+'/gate']=activeDate(); else delete ws.done[k+'/gate'];
  save(); closeSheet(); renderAll();
  toast(passed?`✅ 达标 ${rate}%，已放行到下一项`:`${rate}% 未达 80%，把错题传进错题本，过几天再测`);
}
async function weekGateCopy(){
  const ta=$('#wgKey'); if(!ta) return;
  try{ await navigator.clipboard.writeText(ta.value); toast('✓ 关键词已复制，去发给 AI 出题'); }
  catch(e){ ta.select(); try{ document.execCommand('copy'); toast('✓ 已复制'); }catch(_){ toast('请长按文本框手动复制'); } }
}

/* ---------------- 强制清缓存（版本号卡住时用，不动用户数据） ---------------- */
async function clearCacheAndReload(){
  try{
    if('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations){
      const regs=await navigator.serviceWorker.getRegistrations();
      for(const r of regs){ try{ await r.unregister(); }catch(e){} }
    }
  }catch(e){}
  try{
    if(window.caches && caches.keys){
      const ks=await caches.keys();
      for(const k of ks){ try{ await caches.delete(k); }catch(e){} }
    }
  }catch(e){}
  /* localStorage（进度/错题/照片索引）一律不动 */
  const base=String(location.href||'').split('?')[0].split('#')[0];
  location.href=base+'?_bust='+Date.now();
}

/* ---------------- 启动 ---------------- */
if('serviceWorker' in navigator && /^https?:/.test(location.protocol)){
  navigator.serviceWorker.register('sw.js').then(reg=>{ if(reg&&reg.update) reg.update().catch(()=>{}); }).catch(()=>{});
}
boot();
})();
