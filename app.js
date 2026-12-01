const KEYS={app:'savePoint.unified.v2',oldApp:'savePoint.unified.v1',pb:'pb-race-data',street:'everyStreetHarbin.v1',story:'life-galgame-v1',backup:'savePoint.backups.v1',corrupt:'savePoint.corrupt.'};
const BACKUP_MAX=5;
const ROAD_URLS=['./data/harbin-roads.json','https://dongdong-web.github.io/citymap/data/harbin-roads.json'];
const BIRTH={y:2001,m:8,d:11},$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const id=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2),pad=n=>String(n).padStart(2,'0');
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const dk=(v=new Date())=>{let d=v instanceof Date?v:new Date(v);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const fmtTime=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
const fmtMs=ms=>{let s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),ss=s%60;return h?`${pad(h)}:${pad(m)}:${pad(ss)}`:`${pad(m)}:${pad(ss)}`};
const cnDate=(v=new Date())=>{let d=v instanceof Date?v:new Date(v);return `${d.getFullYear()} 年 ${d.getMonth()+1} 月 ${d.getDate()} 日`};
var bootIssue=null;
let db=load(),view='home',pbSorting=false,timerTick=null,map=null,mapLines=[],roads=[],currentRoad=null,streetQuery='',storyFilter='ALL',storyTag='',storyQuery='',pbMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),pbSelected=dk();
memoSelected=dk();

function fresh(){return {version:2,pb:{challenges:[],activeTimer:null},street:{done:[],visits:{}},stories:[],notes:[],todos:[],todoLists:[],settings:{legacyImported:false}}}
/* 数据规范化：任何来源（本地、导入、旧项目）的数据都必须能安全渲染，不能让页面白屏。 */
function toMs(v){if(typeof v==='number'&&Number.isFinite(v))return v;if(typeof v==='string'&&v.trim()){let t=Date.parse(v.trim());if(!Number.isNaN(t))return t}return null}
function str(v,d=''){return typeof v==='string'?v:typeof v==='number'?String(v):d}
function num(v,d=0){let n=Number(v);return Number.isFinite(n)?n:d}
function normalizeRecord(r){if(!r||typeof r!=='object')return null;let at=toMs(r.completedAt),duration=Number(r.durationMs);return {id:str(r.id)||id(),value:num(r.value),durationMs:Number.isFinite(duration)&&duration>=0?duration:undefined,completedAt:at===null?Date.now():at}}
function normalizeChallenge(c){if(!c||typeof c!=='object')return null;let s=c.scoring&&typeof c.scoring==='object'?c.scoring:{},type=s.type==='number'?'number':'duration',direction=s.direction==='higher'?'higher':type==='number'?'higher':'lower',records=Array.isArray(c.records)?c.records.map(normalizeRecord).filter(Boolean):[],createdAt=toMs(c.createdAt)??Date.now();return {id:str(c.id)||id(),name:str(c.name).trim()||'未命名挑战',standard:str(c.standard),records,completedCount:Math.max(num(c.completedCount),records.length),createdAt,updatedAt:toMs(c.updatedAt)??createdAt,order:typeof c.order==='number'&&Number.isFinite(c.order)?c.order:undefined,scoring:{type,direction,unit:type==='number'?'次':'ms'}}}
function normalizeTimer(t,challenges){if(!t||typeof t!=='object')return null;let challengeId=str(t.challengeId),startedAt=toMs(t.startedAt);if(!challengeId||startedAt===null||!challenges.some(c=>c.id===challengeId))return null;let stoppedAt=toMs(t.stoppedAt);if(stoppedAt!==null&&stoppedAt<startedAt)stoppedAt=null;return {challengeId,startedAt,stoppedAt}}
function normalizeStreet(s){let src=s&&typeof s==='object'?s:{},done=Array.isArray(src.done)?[...new Set(src.done.map(x=>str(x)).filter(Boolean))]:[],visits={};if(src.visits&&typeof src.visits==='object')Object.entries(src.visits).forEach(([k,v])=>{let at=toMs(v?.at);if(k&&at!==null)visits[k]={name:str(v?.name)||k,at:new Date(at).toISOString()}});return {done,visits}}
function normalizeStory(s){if(!s||typeof s!=='object')return null;let createdAt=toMs(s.createdAt)??Date.now();return {id:str(s.id)||id(),title:str(s.title).trim()||'未命名剧情',event:str(s.event),choice:str(s.choice),outcome:str(s.outcome),lesson:str(s.lesson),tags:Array.isArray(s.tags)?s.tags.map(t=>str(t).trim()).filter(Boolean):[],createdAt,updatedAt:toMs(s.updatedAt)??createdAt,storageType:'LOCAL'}}
function normalizeNote(n){if(typeof n==='string')return n.trim()?{id:id(),text:n.trim(),at:new Date().toISOString()}:null;if(!n||typeof n!=='object')return null;let text=(str(n.text)||str(n.title)).trim();return text?{id:str(n.id)||id(),text,at:new Date(toMs(n.at)??Date.now()).toISOString()}:null}
function normalize(x){
 if(!x||typeof x!=='object')return fresh();
 let pb=x.pb&&typeof x.pb==='object'?x.pb:{},challenges=Array.isArray(pb.challenges)?pb.challenges.map(normalizeChallenge).filter(Boolean):[];
 ensureChallengeOrder(challenges);
 let notesSrc=Array.isArray(x.notes)?x.notes:Array.isArray(x.saves)?x.saves.map(s=>({id:s?.id,text:`${str(s?.title)}${s?.detail?' · '+str(s.detail):''}`,at:s?.at})):[];
 let settings=x.settings&&typeof x.settings==='object'?x.settings:{};
 let todoLists=normalizeTodoLists(x.todoLists),listIds=new Set(todoLists.map(l=>l.id));
 return {version:2,pb:{challenges,activeTimer:normalizeTimer(pb.activeTimer,challenges)},street:normalizeStreet(x.street),stories:Array.isArray(x.stories)?x.stories.map(normalizeStory).filter(Boolean):[],notes:notesSrc.map(normalizeNote).filter(Boolean),todos:normalizeTodos(x.todos,listIds),todoLists,settings:{legacyImported:settings.legacyImported===true}}
}
function normPB(raw){if(!raw||!Array.isArray(raw.challenges))return null;let challenges=raw.challenges.map(normalizeChallenge).filter(Boolean);return {challenges,activeTimer:normalizeTimer(raw.activeTimer,challenges)}}
let saveWarnEl=null;
function showSaveWarn(msg){
 if(!saveWarnEl){saveWarnEl=document.createElement('div');saveWarnEl.className='save-warn';saveWarnEl.innerHTML='<span></span><button class="btn small dark" id="warnExport">导出存档</button><button class="btn small" id="warnClose">知道了</button>';document.body.appendChild(saveWarnEl);saveWarnEl.querySelector('#warnExport').onclick=exportAll;saveWarnEl.querySelector('#warnClose').onclick=hideSaveWarn}
 saveWarnEl.querySelector('span').textContent=msg||'保存失败：浏览器存储空间不足或处于隐私模式，请先导出存档。';saveWarnEl.hidden=false
}
function hideSaveWarn(){if(saveWarnEl)saveWarnEl.hidden=true}
function load(){
 let raw=null;
 try{
  raw=localStorage.getItem(KEYS.app)||localStorage.getItem(KEYS.oldApp);
  if(!raw)return fresh();
  let n=normalize(JSON.parse(raw));
  if(!localStorage.getItem(KEYS.app)){try{localStorage.setItem(KEYS.app,JSON.stringify(n))}catch{}}
  return n;
 /* 读取失败时不静默重置：保留原始内容，交给恢复界面处理 */
 }catch(e){
  console.error('读取本地存档失败',e);
  bootIssue=typeof raw==='string'?raw:'';
  if(raw){try{localStorage.setItem(KEYS.corrupt+Date.now(),raw)}catch{}}
  return fresh();
 }
}
function save(){try{db.version=2;localStorage.setItem(KEYS.app,JSON.stringify(db));hideSaveWarn();return true}catch(e){console.error('保存失败',e);showSaveWarn();return false}}
/* 本地快照：覆盖导入、恢复、清空、删除、离开页面之前自动留档，最多 BACKUP_MAX 份 */
function readBackups(){try{let j=JSON.parse(localStorage.getItem(KEYS.backup)||'null');return j&&Array.isArray(j.items)?j.items.filter(b=>b&&typeof b.json==='string'&&Number.isFinite(b.at)):[]}catch{return []}}
function writeBackups(items){try{localStorage.setItem(KEYS.backup,JSON.stringify({v:1,items}));return true}catch{return false}}
function snapshot(reason,force=false){
 try{
  let json=JSON.stringify(db),items=readBackups(),cap=json.length>200000?2:BACKUP_MAX;
  if(!force&&items[0]&&items[0].json===json)return false;
  items.unshift({at:Date.now(),reason:reason||'自动备份',json});
  items=items.slice(0,cap);
  while(items.length&&!writeBackups(items))items.pop();
  return items.length>0;
 }catch(e){console.warn('快照失败',e);return false}
}
function backupDaily(){let today=dk();if(readBackups().some(b=>dk(b.at)===today))return;snapshot('每日自动备份')}
function summarizeDb(d){let c=d?.pb?.challenges||[];return {cards:Array.isArray(d?.todoLists)?d.todoLists.length:0,challenges:c.length,records:c.reduce((n,x)=>n+(Array.isArray(x.records)?x.records.length:0),0),street:Array.isArray(d?.street?.done)?d.street.done.length:0,stories:Array.isArray(d?.stories)?d.stories.length:0,notes:Array.isArray(d?.notes)?d.notes.length:0,todos:Array.isArray(d?.todos)?d.todos.length:0}}
function summarizeSnapshot(b){try{return summarizeDb(JSON.parse(b.json))}catch{return null}}
function fmtSummary(s){return s?`${s.cards} 卡片 · ${s.todos} 待办 · ${s.street} 街道 · ${s.stories} 剧情 · ${s.notes} 手记`:'内容无法读取'}
function migrateLegacy(force=false){if(db.settings.legacyImported&&!force)return false;let found=false;
 try{let n=normPB(JSON.parse(localStorage.getItem(KEYS.pb)||'null'));if(n&&n.challenges.length&&(force||!db.pb.challenges.length)){db.pb=n;found=true}}catch{}
 try{let a=JSON.parse(localStorage.getItem(KEYS.street)||'null');if(Array.isArray(a)&&a.length&&(force||!db.street.done.length)){db.street.done=[...new Set(a.map(x=>str(x)).filter(Boolean))];found=true}}catch{}
 try{let a=JSON.parse(localStorage.getItem(KEYS.story)||'null');if(Array.isArray(a)&&a.length&&(force||!db.stories.length)){db.stories=a.map(normalizeStory).filter(Boolean);found=true}}catch{}
 db.settings.legacyImported=true;save();return found}
if(bootIssue===null){migrateLegacy();backupDaily()}

function score(c,v){return c.scoring?.type==='number'?`${Math.round(v)} 次`:fmtMs(v)}
function best(c){return (c.records||[]).reduce((b,r)=>!b||(c.scoring?.direction==='higher'?r.value>b.value:r.value<b.value)?r:b,null)}
function isPB(c,r){return best(c)?.id===r.id}
/* 排序：order 是显式顺序，新挑战插到最前面；旧数据按原来的“完成次数”顺序初始化，避免升级后列表突然乱跳 */
const byChallengeOrder=(a,b)=>(a.order??0)-(b.order??0)||(b.createdAt||0)-(a.createdAt||0);
function orderedChallenges(){return [...db.pb.challenges].sort(byChallengeOrder)}
function ensureChallengeOrder(list){
 if(!Array.isArray(list)||!list.length)return list;
 if(!list.some(c=>Number.isFinite(c.order))){
  [...list].sort((a,b)=>(b.completedCount||0)-(a.completedCount||0)||(b.updatedAt||0)-(a.updatedAt||0)).forEach((c,i)=>{c.order=i})
 }else{
  let max=list.reduce((m,c)=>Number.isFinite(c.order)?Math.max(m,c.order):m,-1);
  list.filter(c=>!Number.isFinite(c.order)).forEach(c=>{c.order=++max})
 }
 return list
}
function nextChallengeOrder(){return Math.min(0,...db.pb.challenges.map(c=>Number.isFinite(c.order)?c.order:0))-1}
function resequenceChallenges(){orderedChallenges().forEach((c,i)=>{c.order=i})}
function moveChallenge(cid,delta){
 let arr=orderedChallenges(),i=arr.findIndex(c=>c.id===cid),j=i+delta;
 if(i<0||j<0||j>=arr.length)return;
 [arr[i],arr[j]]=[arr[j],arr[i]];
 arr.forEach((c,k)=>{c.order=k});save();pb()
}
function pinChallenge(cid){
 let arr=orderedChallenges(),i=arr.findIndex(c=>c.id===cid);
 if(i<=0)return;
 arr.unshift(arr.splice(i,1)[0]);
 arr.forEach((c,k)=>{c.order=k});save();pb()
}
function dayNumber(){let a=Date.UTC(BIRTH.y,BIRTH.m-1,BIRTH.d),d=new Date(),b=Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());return Math.floor((b-a)/86400000)+1}
function events(){
 let a=[],add=(e)=>{let at=toMs(e.at);if(at!==null)a.push({...e,at:new Date(at).toISOString()})};
 db.pb.challenges.forEach(c=>(c.records||[]).forEach(r=>add({id:'pb:'+r.id,type:'行动',title:c.name,detail:`${score(c,r.value)}${isPB(c,r)?' · PB':''}`,at:r.completedAt})));
 Object.entries(db.street.visits||{}).forEach(([rid,v])=>add({id:'st:'+rid,type:'探索',title:v?.name||rid,detail:'已走过',at:v?.at}));
 db.stories.forEach(s=>add({id:'story:'+s.id,type:'剧情',title:s.title,detail:s.outcome?'已有结局':'未完待续',at:s.updatedAt||s.createdAt}));
 db.notes.forEach(n=>add({id:'note:'+n.id,type:'手记',title:n.text,detail:'',at:n.at}));
 return a.sort((x,y)=>new Date(y.at)-new Date(x.at))
}
function nav(v){view=v;clearInterval(timerTick);clearInterval(cardTick);if(map){try{map.remove()}catch{}map=null}$$('.rail nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===v));$('.rail').classList.remove('open');render()}
$$('.rail nav button').forEach(b=>b.onclick=()=>nav(b.dataset.view));$('#menuBtn').onclick=()=>$('.rail').classList.toggle('open');
function clock(){let d=new Date();$('#clock').textContent=`${pad(d.getHours())}:${pad(d.getMinutes())}`}clock();setInterval(clock,30000);
function render(){if(bootIssue!==null)return recoveryView();try{({home,hours,pb,street,story,timeline,archive}[view]||home)()}catch(err){console.error(err);errorView(err)}}
function downloadText(text,name){try{let blob=new Blob([text],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return true}catch{return false}}
function recoveryView(){
 let v=$('#view');if(!v)return;
 v.innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">存档读取失败</div><h1>先别急着继续</h1></div></div><div class="archive-box"><h3>原始数据还在</h3><p>浏览器里的存档不是有效的 JSON，页面没法读取。这里<strong>没有自动清空</strong>：原始内容已另存一份副本，也可以现在下载。</p><p class="muted">建议顺序：先下载留档 → 到「存档管理」导入之前导出的 JSON → 确认无误后再清空继续。</p><div class="actions"><button class="btn dark" id="recDownload">下载原始数据</button><button class="btn" id="recImport">去导入备份</button><button class="btn danger" id="recReset">清空并继续</button></div></div></div>`;
 $('#recDownload').onclick=()=>{if(!downloadText(bootIssue,`save-point-corrupt-${dk()}.json`))alert('下载失败，请从开发者工具里复制 savePoint.corrupt.* 的内容。')};
 $('#recImport').onclick=()=>{bootIssue=null;nav('archive')};
 $('#recReset').onclick=()=>{if(!confirm('放弃这份读取失败的数据并重新开始？建议先下载原始数据。'))return;bootIssue=null;db=fresh();db.settings.legacyImported=true;save();nav('home')}
}
function errorView(err){
 let p=$('#view');if(!p)return;
 p.innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">出错了</div><h1>这一页没能加载</h1></div></div><div class="archive-box"><h3>你的存档还在</h3><p>${esc(String(err&&err.message||err))}</p><p class="muted">这个页面渲染失败了，但本地数据没有删除。建议先导出一份存档，再刷新重试。</p><div class="actions"><button class="btn dark" id="errExport">导出全部存档</button><button class="btn" id="errArchive">前往存档管理</button><button class="btn" id="errReload">重新加载</button></div></div></div>`;
 if($('#errExport'))$('#errExport').onclick=exportAll;if($('#errArchive'))$('#errArchive').onclick=()=>nav('archive');if($('#errReload'))$('#errReload').onclick=()=>location.reload();
}

function home(){
 let now=new Date(),ev=events();
 $('#view').innerHTML=`<div class="page"><div class="home-hero"><div class="hero-main"><div class="kicker">人生纪日</div><div class="day"><small>第</small>${dayNumber()}<small>日</small></div><div class="since">自 二〇〇一年八月十一日 以来</div><div class="hero-copy">${ev.some(e=>dk(e.at)===dk())?'今日已有存档。':'一些平凡的日子，也值得被记住。'}<br><small>${ev[0]?`最近：${esc(ev[0].title)}`:'去做一件事，走一条街，或记下一次选择。'}</small></div><button class="seal-btn" id="quickNote">记一笔</button></div><aside class="hero-side"><div class="kicker">今日</div><h2 class="display">${cnDate(now)}</h2><div class="summary"><div class="summary-row"><span>完成卡片</span><b>${hoursStats().cards.length}</b></div><div class="summary-row"><span>一万小时</span><b>${hoursPercent()}%</b></div><div class="summary-row"><span>已走街道</span><b>${db.street.done.length}</b></div><div class="summary-row"><span>人生剧情</span><b>${db.stories.length}</b></div></div>${memoCalendar(ev)}</aside></div><div class="modules"><button class="module" data-go="hours"><span class="n">一</span><h3>一万小时</h3><p>把事做完，时间自己会攒下来</p></button><button class="module" data-go="street"><span class="n">二</span><h3>探索</h3><p>走遍哈尔滨的每一条街</p></button><button class="module" data-go="story"><span class="n">三</span><h3>剧情</h3><p>记住选择，留住经验</p></button></div><div class="recent-home"><div class="section-title"><div><div class="kicker">近日存档</div><h1>最近发生</h1></div><button class="btn" id="allTimeline">查看时间线</button></div>${eventRows(ev.slice(0,6))}</div></div>`;
 $$('.module').forEach(x=>x.onclick=()=>nav(x.dataset.go));$('#allTimeline').onclick=()=>nav('timeline');$('#quickNote').onclick=quickNote;bindMemoCalendar()
}
function quickNote(){modal(`<h2>记一笔</h2><form id="qnf"><div class="field"><label>今天值得留下什么？</label><textarea name="text" maxlength="280" required autofocus></textarea></div><div class="actions"><button class="btn dark">存档</button><button type="button" class="btn" id="qx">取消</button></div></form>`);$('#qx').onclick=closeModal;$('#qnf').onsubmit=e=>{e.preventDefault();let t=new FormData(e.target).get('text').trim();if(t)db.notes.push({id:id(),text:t,at:new Date().toISOString()});save();closeModal();home()}}

/* 一万小时：完全由任务卡片驱动 */
function hoursStats(){
 let cards=db.todoLists.filter(l=>l.completedAt),total=cards.reduce((s,l)=>s+cardDuration(l),0),weekStart=Date.now()-7*86400000,week=cards.filter(l=>l.completedAt>=weekStart).reduce((s,l)=>s+cardDuration(l),0);
 return {cards,total,week}
}
function hoursPercent(){return (hoursStats().total/PRACTICE_GOAL_MS*100).toFixed(2)}
function hours(){
 let {cards,total,week}=hoursStats(),pct=Math.min(100,total/PRACTICE_GOAL_MS*100),recent=[...cards].sort((a,b)=>b.completedAt-a.completedAt).slice(0,12);
 $('#view').innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">行动 · 从完成任务开始</div><h1>一万小时</h1></div><button class="btn" id="toToday">回到今天</button></div><div class="metric-grid"><div class="metric"><strong>${cards.length}</strong><span>完成卡片</span></div><div class="metric"><strong>${fmtDur(week)}</strong><span>最近 7 天</span></div><div class="metric"><strong>${cards.length?fmtDur(Math.round(total/cards.length)):'—'}</strong><span>平均每张</span></div></div><section class="practice"><div class="practice-heading"><span>累计 · 每一张打完勾的卡片</span><b>${pct>0&&pct<0.01?'不足 0.01%':pct.toFixed(2)+'%'}</b></div><h2 class="practice-total">${practiceTime(total)}</h2><div class="practice-bar" role="progressbar" aria-label="一万小时目标" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct.toFixed(4)}"><i style="width:${pct}%"></i></div><p class="practice-note">距离 10,000 小时，还差 ${practiceTime(Math.max(0,PRACTICE_GOAL_MS-total))}。<br>计时从建卡那一刻开始，全部打勾才算完成；超过 6 小时没完成的卡片不计入。</p></section><div class="section-title"><div><div class="kicker">最近完成</div><h1>卡片</h1></div></div><div class="list">${recent.length?recent.map(l=>`<div class="row"><div class="date">${dk(l.completedAt).slice(5).replace('-','.')}</div><div><h3>${esc(l.title)}</h3><p>${fmtDur(cardDuration(l))} · ${fmtTime(l.completedAt)} 完成</p></div></div>`).join(''):'<div class="empty">还没有完成的卡片。去把今天的事情排成一张卡，全部打勾就算完成。</div>'}</div></div>`;
 $('#toToday').onclick=()=>{memoSelected=dk();memoMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);nav('home')}
}

function pb(){
 let cs=orderedChallenges(),recs=cs.reduce((n,c)=>n+(c.records?.length||0),0);
 let rows=cs.map((c,i)=>{
  let last=c.records?.at(-1),b=best(c);
  let actions=pbSorting
   ?`<button class="btn mini" data-up="${c.id}" ${i===0?'disabled':''} aria-label="上移">↑</button><button class="btn mini" data-down="${c.id}" ${i===cs.length-1?'disabled':''} aria-label="下移">↓</button><button class="btn mini" data-top="${c.id}" ${i===0?'disabled':''}>置顶</button>`
   :`<button class="btn" data-c="${c.id}">${db.pb.activeTimer?.challengeId===c.id?'继续':'打开'}</button>`;
  return `<div class="row"><div class="date">${c.completedCount||c.records?.length||0} 次</div><div><h3>${esc(c.name)}</h3><p>${b?'个人最佳 '+score(c,b.value):'暂无记录'}${c.standard?' · '+esc(c.standard):''}${last?' · 最近 '+dk(last.completedAt).slice(5).replace('-','.'):''}</p>${practiceProgress(c,true)}</div><div class="row-actions">${actions}</div></div>`
 }).join('');
 $('#view').innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">行动 · 与昨天的自己比赛</div><h1>行动</h1></div><div class="actions"><button class="btn" id="pbSort" aria-pressed="${pbSorting}">${pbSorting?'完成排序':'排序'}</button><button class="btn" id="pbCalendar">节律日历</button><button class="btn dark" id="newChallenge">新建挑战</button></div></div><div class="metric-grid"><div class="metric"><strong>${cs.length}</strong><span>挑战</span></div><div class="metric"><strong>${recs}</strong><span>完成记录</span></div><div class="metric"><strong>${db.pb.activeTimer?'进行中':'待开始'}</strong><span>当前状态</span></div></div>${pbSorting?'<p class="pb-sort-hint">正在排序：用 ↑ ↓ 调整顺序，或点「置顶」移到最前，改动会自动保存。新建的挑战总是排在最前面。</p>':''}<div class="list">${cs.length?rows:'<div class="empty">还没有挑战。把一件重复却总不想开始的事，变成和自己的比赛。</div>'}</div></div>`;
 $('#newChallenge').onclick=()=>challengeForm();$('#pbCalendar').onclick=pbCalendarView;$('#pbSort').onclick=()=>{pbSorting=!pbSorting;pb()};
 $$('[data-c]').forEach(b=>b.onclick=()=>challengeDetail(b.dataset.c));
 $$('[data-up]').forEach(b=>b.onclick=()=>moveChallenge(b.dataset.up,-1));
 $$('[data-down]').forEach(b=>b.onclick=()=>moveChallenge(b.dataset.down,1));
 $$('[data-top]').forEach(b=>b.onclick=()=>pinChallenge(b.dataset.top))
}
function challengeForm(c=null){
 let mode=c?.scoring?.type==='number'?'more':c?.scoring?.direction==='higher'?'longer':'faster';
 modal(`<h2>${c?'编辑挑战':'新建挑战'}</h2><form id="cf" class="form"><div class="field"><label>挑战名称</label><input name="name" maxlength="80" required value="${esc(c?.name||'')}"></div><div class="field"><label>完成标准</label><input name="standard" maxlength="280" value="${esc(c?.standard||'')}"></div><div class="field"><label>计分方式${c&&(c.records?.length||db.pb.activeTimer?.challengeId===c.id)?'（已有记录或计时中，保留原方式）':''}</label><select name="mode" ${c&&(c.records?.length||db.pb.activeTimer?.challengeId===c.id)?'disabled':''}><option value="faster" ${mode==='faster'?'selected':''}>计时 · 越快越好</option><option value="longer" ${mode==='longer'?'selected':''}>计时 · 越久越好</option><option value="more" ${mode==='more'?'selected':''}>次数 · 越多越好</option></select></div><div class="actions"><button class="btn dark">保存</button><button type="button" class="btn" id="cx">取消</button>${c?'<button type="button" class="btn danger" id="delC">删除挑战</button>':''}</div></form>`);
 $('#cx').onclick=closeModal;if(c)$('#delC').onclick=()=>deleteChallenge(c);
 $('#cf').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),m=f.get('mode')||mode,now=Date.now(),name=f.get('name').trim(),x=c||{id:id(),records:[],createdAt:now,completedCount:0};if(!c&&db.pb.challenges.some(y=>y.name===name)&&!confirm(`已经有同名挑战「${name}」，还要再建一个吗？`))return;x.name=name;x.standard=f.get('standard').trim();x.updatedAt=now;x.scoring=m==='more'?{type:'number',direction:'higher',unit:'次'}:{type:'duration',direction:m==='longer'?'higher':'lower',unit:'ms'};if(!c){x.order=nextChallengeOrder();db.pb.challenges.push(x)}save();closeModal();if(c)pb();else{challengeDetail(x.id);window.scrollTo(0,0)}}
}
function challengeDetail(cid){
 clearInterval(timerTick);
 let c=db.pb.challenges.find(x=>x.id===cid);if(!c)return nav('pb');let run=db.pb.activeTimer?.challengeId===cid,last=c.records?.at(-1),b=best(c);
 $('#view').innerHTML=`<div class="page"><button class="btn" id="pbBack">← 行动</button><div class="detail-head"><div class="kicker">个人挑战</div><h1 class="display">${esc(c.name)}</h1><p>${esc(c.standard||'只和上一次的自己比赛。')}</p></div><div class="pb-focus"><div><div class="kicker">${run?(db.pb.activeTimer.stoppedAt?'计时已结束 · 待填写次数':'正在进行'):'本次用时'}</div><div class="timer" id="timer">${run?fmtMs((db.pb.activeTimer.stoppedAt||Date.now())-db.pb.activeTimer.startedAt):'00:00'}</div><div class="timer-actions"><button class="btn dark" id="timerBtn">${run?(db.pb.activeTimer.stoppedAt?'填写次数':'完成'):'开始'}</button>${run?'<button class="btn" id="cancelTimer">取消本次</button>':c.scoring.type==='number'?'<button class="btn" id="numScore">补录成绩</button>':''}</div></div><div class="pb-stats"><div><span>个人最佳</span><b>${b?score(c,b.value):'—'}</b></div><div><span>上一次</span><b>${last?score(c,last.value):'—'}</b></div><div><span>累计完成</span><b>${c.completedCount||c.records.length} 次</b></div></div></div>${practiceProgress(c)}<div class="section-title"><div><div class="kicker">往日记录</div><h1>历史</h1></div><div class="actions"><button class="btn" id="editC">编辑挑战</button><button class="btn danger" id="delChallenge">删除挑战</button></div></div><div class="list">${[...(c.records||[])].reverse().map(r=>`<div class="row"><div class="date">${dk(r.completedAt).slice(5).replace('-','.')}</div><div><h3>${score(c,r.value)} ${isPB(c,r)?'<em class="pbmark">PB</em>':''}</h3><p>${fmtTime(r.completedAt)}${c.scoring.type==='number'&&r.durationMs?' · 用时 '+practiceTime(r.durationMs):''}</p></div><div class="row-actions"><button class="btn small" data-editr="${r.id}">编辑</button><button class="btn danger small" data-delr="${r.id}">删除</button></div></div>`).join('')||'<div class="empty">暂无记录。</div>'}</div></div>`;
 $('#pbBack').onclick=()=>nav('pb');$('#editC').onclick=()=>challengeForm(c);$('#delChallenge').onclick=()=>deleteChallenge(c);
 $$('[data-editr]').forEach(x=>x.onclick=()=>{let r=c.records.find(y=>y.id===x.dataset.editr);if(r)recordForm(c,r)});
 $$('[data-delr]').forEach(x=>x.onclick=()=>{if(confirm('删除这条成绩？'))deleteRecord(c,x.dataset.delr)});
 if($('#numScore'))$('#numScore').onclick=()=>numberScore(c);
 $('#timerBtn').onclick=()=>run?(c.scoring.type==='number'?finishNumberTimer(c):finishTimer(c)):startTimer(c);
 if(run){$('#cancelTimer').onclick=()=>{db.pb.activeTimer=null;save();challengeDetail(cid)};if(!db.pb.activeTimer.stoppedAt)timerTick=setInterval(()=>{let e=$('#timer');if(e&&db.pb.activeTimer)e.textContent=fmtMs(Date.now()-db.pb.activeTimer.startedAt)},200)}

}
function startTimer(c){if(db.pb.activeTimer&&db.pb.activeTimer.challengeId!==c.id)return alert('已有另一项挑战正在计时。');db.pb.activeTimer={challengeId:c.id,startedAt:Date.now()};save();challengeDetail(c.id)}
function finishTimer(c){let v=Date.now()-db.pb.activeTimer.startedAt;c.records.push({id:id(),value:v,durationMs:v,completedAt:Date.now()});c.completedCount=(c.completedCount||0)+1;db.pb.activeTimer=null;save();challengeDetail(c.id)}
function finishNumberTimer(c){let session=db.pb.activeTimer;if(!session||session.challengeId!==c.id)return;if(!session.stoppedAt){session.stoppedAt=Date.now();save()}challengeDetail(c.id);numberScore(c,session)}
function numberScore(c,session=null){
 let duration=session?Math.max(0,session.stoppedAt-session.startedAt):null;
 modal(`<h2>${session?'完成挑战':'补录成绩'}</h2><form id="nf"><div class="field"><label for="numberResult">${esc(c.name)} · 本次完成次数</label><input id="numberResult" type="number" min="0" step="1" name="v" required autofocus></div>${session?`<p>本次用时：${practiceTime(duration)}，保存后自动计入累计时长。</p>`:'<div class="field"><label for="practiceMinutes">本次用时（分钟，可选）</label><input id="practiceMinutes" type="number" min="0" step="0.01" name="minutes" placeholder="用于累计一万小时进度"></div>'}<p class="muted">${best(c)?'个人最佳：'+score(c,best(c).value)+'，次数更多即可突破 PB。':'第一次成绩将成为你的个人最佳。'}</p><div class="actions"><button class="btn dark">保存</button><button type="button" class="btn" id="nx">${session?'稍后填写':'取消'}</button></div></form>`);
 $('#nx').onclick=closeModal;$('#nf').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),v=Number(f.get('v')),minutes=Number(f.get('minutes'));if(!Number.isFinite(v)||v<0||!Number.isInteger(v)||!Number.isFinite(minutes)||minutes<0||!Number.isFinite(minutes*60000))return;if(session&&db.pb.activeTimer!==session)return;c.records.push({id:id(),value:v,durationMs:session?duration:Math.round(minutes*60000),completedAt:session?session.stoppedAt:Date.now()});c.completedCount=(c.completedCount||0)+1;if(session)db.pb.activeTimer=null;save();closeModal();challengeDetail(c.id)}
}

const toLocalInput=ms=>{let d=new Date(ms);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`};
function recordForm(c,r){
 let isNum=c.scoring?.type==='number',total=num(r.value),fields;
 if(isNum){
  fields=`<div class="field"><label for="rcCount">完成次数</label><input id="rcCount" name="count" type="number" min="0" step="1" value="${Math.round(total)}" required></div><div class="field"><label for="rcMinutes">本次用时（分钟，可选）</label><input id="rcMinutes" name="minutes" type="number" min="0" step="0.01" value="${r.durationMs?Number((r.durationMs/60000).toFixed(2)):''}" placeholder="用于累计一万小时进度"></div>`
 }else{
  fields=`<div class="field"><label>用时</label><div class="time-row"><label>时<input name="hours" type="number" min="0" step="1" value="${Math.floor(total/3600000)}"></label><label>分<input name="minutes" type="number" min="0" step="1" value="${Math.floor(total%3600000/60000)}"></label><label>秒<input name="seconds" type="number" min="0" step="1" value="${Math.floor(total%60000/1000)}"></label></div></div>`
 }
 modal(`<h2>编辑成绩</h2><form id="rf" class="form">${fields}<div class="field"><label for="rcAt">完成时间</label><input id="rcAt" name="at" type="datetime-local" value="${toLocalInput(r.completedAt)}" required></div><p class="muted">${isNum?'个人最佳按次数判断，用时只影响一万小时进度。':'保存后个人最佳与一万小时进度会按新数值重算。'}</p><div class="actions"><button class="btn dark">保存</button><button type="button" class="btn" id="rx">取消</button><button type="button" class="btn danger" id="rdel">删除这条</button></div></form>`);
 $('#rx').onclick=closeModal;$('#rdel').onclick=()=>{if(confirm('删除这条成绩？'))deleteRecord(c,r.id)};
 $('#rf').onsubmit=e=>{
  e.preventDefault();let f=new FormData(e.target),at=new Date(f.get('at'));
  if(Number.isNaN(at.getTime()))return;
  if(isNum){
   let v=Math.round(Number(f.get('count'))),minutes=Number(f.get('minutes')||0);
   if(!Number.isFinite(v)||v<0||!Number.isFinite(minutes)||minutes<0)return;
   r.value=v;r.durationMs=Math.round(minutes*60000)
  }else{
   let h=Number(f.get('hours')||0),m=Number(f.get('minutes')||0),s=Number(f.get('seconds')||0);
   if(![h,m,s].every(v=>Number.isFinite(v)&&v>=0))return;
   r.value=h*3600000+m*60000+s*1000;r.durationMs=r.value
  }
  r.completedAt=at.getTime();save();closeModal();challengeDetail(c.id)
 }
}
function deleteRecord(c,rid){
 snapshot('删除成绩前',true);
 c.records=(c.records||[]).filter(r=>r.id!==rid);
 c.completedCount=Math.max(c.records.length,(c.completedCount||1)-1);
 save();closeModal();challengeDetail(c.id)
}
function deleteChallenge(c){
 if(!confirm(`删除“${c.name}”及其全部成绩？删除前会自动留一份快照，可在「存档管理」里恢复。`))return;
 snapshot('删除挑战前',true);
 db.pb.challenges=db.pb.challenges.filter(x=>x.id!==c.id);
 if(db.pb.activeTimer?.challengeId===c.id)db.pb.activeTimer=null;
 save();closeModal();nav('pb')
}
function pbEntries(k){let a=[];db.pb.challenges.forEach(c=>(c.records||[]).forEach(r=>{if(dk(r.completedAt)===k)a.push({c,r})}));return a.sort((x,y)=>x.r.completedAt-y.r.completedAt)}
function pbCalendarView(){
 let y=pbMonth.getFullYear(),m=pbMonth.getMonth(),today=new Date(),first=(new Date(y,m,1).getDay()+6)%7,n=new Date(y,m+1,0).getDate(),counts={};db.pb.challenges.forEach(c=>(c.records||[]).forEach(r=>{let k=dk(r.completedAt);counts[k]=(counts[k]||0)+1}));
 let cells='';for(let i=0;i<first;i++)cells+='<span class="cal blank"></span>';for(let d=1;d<=n;d++){let k=`${y}-${pad(m+1)}-${pad(d)}`;cells+=`<button class="cal ${counts[k]?'has':''} ${k===pbSelected?'selected':''} ${k===dk()?'today':''}" data-day="${k}"><b>${d}</b>${counts[k]?`<i>${counts[k]}</i>`:''}</button>`}
 let ents=pbEntries(pbSelected);
 $('#view').innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">行动节律</div><h1>${y} 年 ${m+1} 月</h1></div><div class="actions"><button class="btn" id="prevM">上月</button><button class="btn" id="nextM">下月</button><button class="btn" id="backP">返回行动</button></div></div><div class="weekheads">${['一','二','三','四','五','六','日'].map(x=>`<span>${x}</span>`).join('')}</div><div class="calendar">${cells}</div><div class="section-title dayrecords"><div><div class="kicker">当日记录</div><h1>${pbSelected}</h1></div></div><div class="list">${ents.length?ents.map(({c,r})=>`<div class="row"><div class="date">${fmtTime(r.completedAt)}</div><div><h3>${esc(c.name)}</h3><p>${score(c,r.value)} ${isPB(c,r)?'· PB':''}</p></div></div>`).join(''):'<div class="empty">这一天没有 PB 记录。</div>'}</div></div>`;
 $('#backP').onclick=()=>nav('pb');$('#prevM').onclick=()=>{pbMonth=new Date(y,m-1,1);pbSelected=`${pbMonth.getFullYear()}-${pad(pbMonth.getMonth()+1)}-01`;pbCalendarView()};$('#nextM').onclick=()=>{let x=new Date(y,m+1,1),cur=new Date(today.getFullYear(),today.getMonth(),1);if(x<=cur){pbMonth=x;pbSelected=x.getFullYear()+'-'+pad(x.getMonth()+1)+'-01';pbCalendarView()}};$$('[data-day]').forEach(b=>b.onclick=()=>{pbSelected=b.dataset.day;pbCalendarView()})
}

async function ensureRoads(){if(roads.length)return true;for(let u of ROAD_URLS){try{let r=await fetch(u);if(!r.ok)continue;let j=await r.json();roads=j.roads||[];if(roads.length)return true}catch{}}return false}
function street(){
 $('#view').innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">探索 · 哈尔滨</div><h1>走遍哈尔滨</h1></div><div class="actions"><button class="btn" id="catalog">街道图鉴</button><b id="streetPct">—</b></div></div><div class="street-layout"><div id="map" class="map"></div><aside class="street-panel"><div class="kicker">今日随机街道</div><div class="road-name" id="roadName">正在读取路网…</div><p id="roadMeta">从尚未探索的道路中随机抽取。</p><div class="progress"><i id="streetBar"></i></div><div class="actions"><button class="btn dark" id="randomRoad">换一条</button><button class="btn" id="doneRoad" disabled>标记为已走</button><button class="btn" id="amap" disabled>高德查看</button></div></aside></div><div class="metric-grid"><div class="metric"><strong id="doneRoads">${db.street.done.length}</strong><span>已走街道</span></div><div class="metric"><strong id="leftRoads">—</strong><span>等待探索</span></div><div class="metric"><strong id="walkKm">—</strong><span>已打卡道路总长度</span></div></div></div>`;
 initStreet();$('#catalog').onclick=streetCatalog
}
async function initStreet(){
 if(!await ensureRoads()){setText('#roadName','路网读取失败');setText('#roadMeta','请把原 citymap/data/harbin-roads.json 复制到本项目 data/ 目录。');return}
 renderStreetStats();if(window.L){map=L.map('map').setView([45.75,126.63],12);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map)}
 $('#randomRoad').onclick=randomRoad;$('#doneRoad').onclick=toggleRoad;$('#amap').onclick=()=>currentRoad&&window.open('https://uri.amap.com/search?keyword='+encodeURIComponent('哈尔滨 '+currentRoad.name)+'&city=哈尔滨&view=map','_blank');randomRoad()
}
function setText(sel,t){let e=$(sel);if(e)e.textContent=t}
function renderStreetStats(){let done=new Set(db.street.done),pct=roads.length?done.size/roads.length*100:0;setText('#streetPct',pct.toFixed(pct<10?1:0)+'%');if($('#streetBar'))$('#streetBar').style.width=pct+'%';setText('#doneRoads',done.size);setText('#leftRoads',Math.max(0,roads.length-done.size));let m=roads.filter(r=>done.has(r.id)).reduce((s,r)=>s+(r.lengthM||0),0);setText('#walkKm',(m/1000).toFixed(1)+' km')}
function randomRoad(){let d=new Set(db.street.done),pool=roads.filter(r=>!d.has(r.id)&&r.id!==currentRoad?.id);if(!pool.length)pool=roads;if(pool.length)showRoad(pool[Math.floor(Math.random()*pool.length)])}
function showRoad(r){currentRoad=r;setText('#roadName',r.name);setText('#roadMeta',`约 ${r.lengthM<1000?Math.round(r.lengthM)+' 米':(r.lengthM/1000).toFixed(1)+' 公里'} · ${r.segments.length} 个路段 · ${db.street.done.includes(r.id)?'已探索':'未探索'}`);$('#doneRoad').disabled=false;$('#amap').disabled=false;setText('#doneRoad',db.street.done.includes(r.id)?'取消打卡':'标记为已走');if(map){mapLines.forEach(x=>map.removeLayer(x));mapLines=[];let b=[];r.segments.forEach(seg=>{let ll=seg.map(p=>[p[1],p[0]]);b.push(...ll);mapLines.push(L.polyline(ll,{weight:5,opacity:.85,color:'#17202a'}).addTo(map))});if(b.length)map.fitBounds(b,{padding:[25,25],maxZoom:16})}}
function toggleRoad(){if(!currentRoad)return;let i=db.street.done.indexOf(currentRoad.id);if(i>=0){db.street.done.splice(i,1);delete db.street.visits[currentRoad.id]}else{db.street.done.push(currentRoad.id);db.street.visits[currentRoad.id]={name:currentRoad.name,at:new Date().toISOString()}}save();renderStreetStats();showRoad(currentRoad)}
async function streetCatalog(){
 if(!await ensureRoads())return alert('路网尚未加载。');let d=new Set(db.street.done),arr=roads.filter(r=>!streetQuery||r.name.toLowerCase().includes(streetQuery.toLowerCase()));
 $('#view').innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">哈尔滨街道图鉴</div><h1>${d.size} / ${roads.length}</h1></div><button class="btn" id="backStreet">返回探索</button></div><div class="field"><label>搜索街道</label><input id="streetSearch" value="${esc(streetQuery)}" placeholder="例如：安发街"></div><div class="catalog-list">${arr.slice(0,300).map(r=>`<button class="catalog-row ${d.has(r.id)?'done':''}" data-road="${r.id}"><span>${d.has(r.id)?'已走':'未走'}</span><b>${esc(r.name)}</b><small>${r.lengthM<1000?Math.round(r.lengthM)+' 米':(r.lengthM/1000).toFixed(1)+' 公里'}</small></button>`).join('')||'<div class="empty">没有找到。</div>'}</div>${arr.length>300?'<p class="muted">结果较多，仅显示前 300 条；继续输入名称缩小范围。</p>':''}</div>`;
 $('#backStreet').onclick=()=>nav('street');$('#streetSearch').oninput=e=>{streetQuery=e.target.value;streetCatalog()};$$('[data-road]').forEach(b=>b.onclick=()=>{let r=roads.find(x=>x.id===b.dataset.road);nav('street');setTimeout(()=>showRoad(r),100)})
}

function story(){
 let all=[...db.stories].sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt))),tags=[...new Set(all.flatMap(x=>x.tags||[]))],es=all.filter(e=>storyFilter==='OPEN'?!e.outcome:storyFilter==='DONE'?!!e.outcome:true).filter(e=>!storyTag||(e.tags||[]).includes(storyTag)).filter(e=>!storyQuery||[e.title,e.event,e.choice,e.outcome,e.lesson].some(v=>String(v||'').toLowerCase().includes(storyQuery.toLowerCase())));
 $('#view').innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">剧情 · 选择与结局</div><h1>人生是一场 Galgame</h1></div><button class="btn dark" id="newStory">新建剧情</button></div><div class="metric-grid"><div class="metric"><strong>${all.length}</strong><span>全部剧情</span></div><div class="metric"><strong>${all.filter(x=>x.outcome).length}</strong><span>已有结局</span></div><div class="metric"><strong>${all.filter(x=>!x.outcome).length}</strong><span>未完待续</span></div></div><div class="story-tools"><input id="storySearch" class="searchbox" value="${esc(storyQuery)}" placeholder="搜索过去的自己"><div class="filters">${[['ALL','全部'],['OPEN','未完待续'],['DONE','已有结局']].map(([v,t])=>`<button data-filter="${v}" class="${storyFilter===v?'active':''}">${t}</button>`).join('')}</div><div class="filters tagfilters"><button data-tag="" class="${!storyTag?'active':''}">全部标签</button>${tags.map(t=>`<button data-tag="${esc(t)}" class="${storyTag===t?'active':''}">#${esc(t)}</button>`).join('')}</div></div>${es.length?es.map(e=>`<article class="story-card" data-story="${e.id}"><div class="kicker">${dk(e.createdAt).replaceAll('-','.')} · ${e.outcome?'已有结局':'未完待续'}</div><h3>${esc(e.title)}</h3>${e.lesson?`<div class="lesson"><span>如果再来一次</span><br>${esc(e.lesson)}</div>`:''}<div class="tags">${(e.tags||[]).map(t=>'#'+esc(t)).join(' ')}</div></article>`).join(''):'<div class="empty">没有找到对应的剧情。</div>'}</div>`;
 $('#newStory').onclick=()=>storyForm();$('#storySearch').oninput=e=>{storyQuery=e.target.value;story()};$$('[data-filter]').forEach(b=>b.onclick=()=>{storyFilter=b.dataset.filter;story()});$$('[data-tag]').forEach(b=>b.onclick=()=>{storyTag=b.dataset.tag;story()});$$('[data-story]').forEach(x=>x.onclick=()=>storyDetail(x.dataset.story))
}
function storyForm(e=null){modal(`<h2>${e?'重写这一页':'记录一段剧情'}</h2><form id="sf" class="form"><div class="field"><label>标题</label><input name="title" required value="${esc(e?.title||'')}"></div><div class="field"><label>发生了什么？</label><textarea name="event" required>${esc(e?.event||'')}</textarea></div><div class="field"><label>当时，我做了什么选择？</label><textarea name="choice" required>${esc(e?.choice||'')}</textarea></div><div class="field"><label>后来怎么样了？</label><textarea name="outcome">${esc(e?.outcome||'')}</textarea></div><div class="field"><label>如果再来一次，我会怎么做？</label><textarea name="lesson">${esc(e?.lesson||'')}</textarea></div><div class="field"><label>标签</label><input name="tags" value="${esc((e?.tags||[]).join('，'))}"></div><div class="actions"><button class="btn dark">保存剧情</button><button type="button" class="btn" id="sx">取消</button></div></form>`);$('#sx').onclick=closeModal;$('#sf').onsubmit=x=>{x.preventDefault();let f=new FormData(x.target),now=new Date().toISOString(),o=e||{id:id(),createdAt:now};Object.assign(o,{title:f.get('title').trim(),event:f.get('event').trim(),choice:f.get('choice').trim(),outcome:f.get('outcome').trim(),lesson:f.get('lesson').trim(),tags:f.get('tags').split(/[，,]/).map(x=>x.trim()).filter(Boolean),updatedAt:now,storageType:'LOCAL'});if(!e)db.stories.push(o);save();closeModal();storyDetail(o.id)}}
function storyDetail(sid){let e=db.stories.find(x=>x.id===sid);if(!e)return nav('story');$('#view').innerHTML=`<div class="page"><button class="btn" id="storyBack">← 剧情回想</button><div class="detail-head"><div class="kicker">${dk(e.createdAt).replaceAll('-','.')} · ${e.outcome?'已有结局':'未完待续'}</div><h1 class="display">${esc(e.title)}</h1><div class="tags">${(e.tags||[]).map(t=>'#'+esc(t)).join(' ')}</div></div>${[['事件',e.event],['选择',e.choice],['结局',e.outcome||'故事还没有结束。等事情有了结果，再回来看看。'],['攻略',e.lesson||'如果再来一次，你想怎么做？']].map(([h,p])=>`<section class="chapter"><h3>${h}</h3><p>${esc(p)}</p></section>`).join('')}<div class="actions"><button class="btn dark" id="editStory">${e.outcome?'编辑':'补上结局'}</button><button class="btn danger" id="deleteStory">删除</button></div></div>`;$('#storyBack').onclick=()=>nav('story');$('#editStory').onclick=()=>storyForm(e);$('#deleteStory').onclick=()=>{if(confirm('确定删除这段剧情吗？')){snapshot('删除剧情前',true);db.stories=db.stories.filter(x=>x.id!==sid);save();nav('story')}}}

function eventRows(es){return `<div class="list">${es.length?es.map(e=>`<div class="row"><div class="date"><time datetime="${esc(e.at)}">${dk(e.at)}<br>${fmtTime(e.at)}</time></div><div><div class="kicker">${esc(e.type)}</div><h3>${esc(e.title)}</h3>${e.detail?`<p>${esc(e.detail)}</p>`:''}</div></div>`).join(''):'<div class="empty">还没有存档。</div>'}</div>`}
function timeline(){let es=events();$('#view').innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">同一个人 · 不同的故事</div><h1>时间线</h1></div><button class="btn dark" id="newNote">记一笔</button></div>${eventRows(es)}</div>`;$('#newNote').onclick=quickNote}
function archive(){
 $('#view').innerHTML=`<div class="page"><div class="section-title"><div><div class="kicker">本地存档</div><h1>存档管理</h1></div></div><div class="archive-box"><h3>一个文件，整个世界。</h3><p>导出内容包含任务卡片与待办、历史挑战数据、街道打卡与时间、人生剧情、手记以及应用设置。导入前会自动留一份本地快照，并可以选择覆盖或合并。</p><div class="actions"><button class="btn dark" id="exportAll">导出全部存档</button><label class="btn">导入统一存档<input class="file" id="importAll" type="file" accept="application/json"></label></div></div><div class="archive-box"><h3>本地快照</h3><p>覆盖导入、恢复、清空、删除卡片或剧情之前自动留一份，离开页面时也会补一份。最多保留 ${BACKUP_MAX} 份，只存在这台设备的浏览器里；换设备请用导出的 JSON。</p><div class="actions"><button class="btn" id="snapNow">立即备份</button></div><div class="list" id="snapList"></div></div><div class="archive-box"><h3>兼容三个旧项目</h3><p>可以自动读取同一浏览器 origin 下的旧 PB、走遍哈尔滨、Galgame 数据；也可以导入三个旧项目各自导出的 JSON。</p><div class="actions"><button class="btn" id="legacyLocal">重新读取旧本地数据</button><label class="btn">导入旧项目 JSON<input class="file" id="legacyFile" type="file" accept="application/json"></label></div></div><div class="archive-box danger-zone"><h3>数据维护</h3><p>如果准备清空，请先导出完整存档。清空前的状态会自动留一份快照，可在上面恢复。</p><button class="btn danger" id="clearAll">清空统一存档</button></div></div>`;
 $('#exportAll').onclick=exportAll;$('#importAll').onchange=importAll;$('#snapNow').onclick=manualBackup;
 $('#legacyLocal').onclick=()=>{snapshot('读取旧数据前',true);alert(migrateLegacy(true)?'已读取到旧项目数据。':'没有发现可读取的旧项目数据。')};
 $('#legacyFile').onchange=importLegacy;$('#clearAll').onclick=clearAllData;renderSnapshots()
}
function renderSnapshots(){
 let el=$('#snapList');if(!el)return;let items=readBackups();
 el.innerHTML=items.length?items.map(b=>`<div class="row"><div class="date">${dk(b.at)}<br>${fmtTime(b.at)}</div><div><h3>${esc(b.reason||'快照')}</h3><p>${esc(fmtSummary(summarizeSnapshot(b)))}</p></div><div class="actions"><button class="btn small" data-restore="${b.at}">恢复</button><button class="btn small danger" data-forget="${b.at}">删除</button></div></div>`).join(''):'<div class="empty">还没有快照。现在留一份，以后误删也能找回。</div>';
 $$('[data-restore]').forEach(b=>b.onclick=()=>restoreBackup(Number(b.dataset.restore)));
 $$('[data-forget]').forEach(b=>b.onclick=()=>{if(!confirm('删除这份快照？'))return;writeBackups(readBackups().filter(x=>x.at!==Number(b.dataset.forget)));renderSnapshots()})
}
function manualBackup(){if(snapshot('手动备份')){renderSnapshots();alert('已保存一份本地快照。')}else alert('没有新增快照：当前数据与最近一份相同，或浏览器存储空间不足。')}
function restoreBackup(at){
 let b=readBackups().find(x=>x.at===at);if(!b)return alert('这份快照已不存在。');
 let d;try{d=JSON.parse(b.json)}catch{return alert('快照内容已损坏，无法恢复。')}
 if(!confirm(`用 ${dk(at)} ${fmtTime(at)} 的“${b.reason||'快照'}”替换当前全部存档？当前数据会先自动留一份快照。`))return;
 snapshot('恢复前快照',true);db=normalize(d);db.settings.legacyImported=true;save();nav('archive');alert('已恢复。')
}
function clearAllData(){
 if(!confirm('确定清空全部统一存档？')||!confirm('最后确认：此操作无法撤销。'))return;
 snapshot('清空前快照',true);db=fresh();db.settings.legacyImported=true;save();nav('home')
}
function applyImport(incoming,mode){
 snapshot('导入前快照',true);
 if(mode==='merge'){mergeDb(db,incoming);resequenceChallenges()}else db=incoming;
 db.settings.legacyImported=true;save();closeModal();nav('archive')
}
function mergeChallenges(base,inc){
 inc.forEach(c=>{
  let t=base.find(x=>x.id===c.id);
  if(!t){base.push(c);return}
  let ids=new Set((t.records||[]).map(r=>r.id));
  (c.records||[]).forEach(r=>{if(!ids.has(r.id))t.records.push(r)});
  t.completedCount=Math.max(t.completedCount||0,c.completedCount||0,t.records.length);
  t.updatedAt=Math.max(t.updatedAt||0,c.updatedAt||0)
 })
}
function mergeDb(base,inc){
 mergeChallenges(base.pb.challenges,inc.pb.challenges);
 base.pb.activeTimer=base.pb.activeTimer||inc.pb.activeTimer;
 inc.street.done.forEach(x=>{if(!base.street.done.includes(x))base.street.done.push(x)});
 Object.entries(inc.street.visits).forEach(([k,v])=>{if(!base.street.visits[k])base.street.visits[k]=v});
 [['stories','id'],['notes','id'],['todos','id'],['todoLists','id']].forEach(([k,f])=>{inc[k].forEach(x=>{if(!base[k].some(y=>y[f]===x[f]))base[k].push(x)})})
}
function exportAll(){let payload={app:'SAVE POINT',format:'save-point-world',version:2,exportedAt:new Date().toISOString(),data:db},blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`save-point-${dk()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function importAll(e){
 let input=e.target,file=input.files&&input.files[0];input.value='';if(!file)return;
 let j;try{j=JSON.parse(await file.text())}catch{return alert('无法导入：不是有效的 JSON 文件。')}
 if(!j||typeof j!=='object'||!j.data||(j.app!=='SAVE POINT'&&j.format!=='save-point-world'))return alert('无法导入：不是有效的 SAVE POINT 存档。');
 let incoming=normalize(j.data),eta=toMs(j.exportedAt),now=summarizeDb(db),inc=summarizeDb(incoming);
 modal(`<h2>导入存档</h2><p class="muted">${eta===null?'文件没有标注导出时间':`导出时间：${cnDate(new Date(eta))} ${fmtTime(eta)}`}</p><div class="import-compare"><div><div class="kicker">当前数据</div><p>${esc(fmtSummary(now))}</p></div><div><div class="kicker">这个文件</div><p>${esc(fmtSummary(inc))}</p></div></div><p class="muted">覆盖：用文件完全替换当前数据。<br>合并：把文件里的成绩、街道、剧情、手记、待办并入当前数据，不删除现有内容。</p><div class="actions"><button class="btn dark" id="imReplace">覆盖导入</button><button class="btn" id="imMerge">合并导入</button><button class="btn" id="imCancel">取消</button></div>`);
 $('#imCancel').onclick=closeModal;$('#imReplace').onclick=()=>applyImport(incoming,'replace');$('#imMerge').onclick=()=>applyImport(incoming,'merge')
}
async function importLegacy(e){
 let input=e.target,file=input.files&&input.files[0];input.value='';if(!file)return;
 let j;try{j=JSON.parse(await file.text())}catch{return alert('无法识别这个旧项目 JSON。')}
 let ok=false;
 try{
  if(Array.isArray(j?.entries)){j.entries.map(normalizeStory).filter(Boolean).forEach(s=>{if(!db.stories.some(x=>x.id===s.id))db.stories.push(s)});ok=true}
  else if(Array.isArray(j?.challenges)){let n=normPB(j);if(n&&n.challenges.length){mergeChallenges(db.pb.challenges,n.challenges);resequenceChallenges();db.pb.activeTimer=db.pb.activeTimer||n.activeTimer;ok=true}}
  else if(Array.isArray(j)){let ids=new Set(db.street.done);j.map(x=>str(x)).filter(Boolean).forEach(x=>ids.add(x));db.street.done=[...ids];ok=true}
  else if(Array.isArray(j?.done)){let ids=new Set(db.street.done);j.done.map(x=>str(x)).filter(Boolean).forEach(x=>ids.add(x));db.street.done=[...ids];ok=true}
 }catch{ok=false}
 if(!ok)return alert('无法识别这个旧项目 JSON。');
 snapshot('导入旧数据前',true);db.settings.legacyImported=true;save();alert('旧项目数据已导入。');archive()
}
function modal(h){$('#modalCard').innerHTML=h;$('#modal').classList.add('open')}function closeModal(){$('#modal').classList.remove('open')}$('#modal').onclick=e=>{if(e.target.id==='modal')closeModal()}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});
addEventListener('pagehide',()=>{if(bootIssue===null)snapshot('离开页面时自动备份')});
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
render();
