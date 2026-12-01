let memoMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),memoSelected=null,cardTick=null;
const TODO_LIMIT_MS=6*60*60*1000;
function validMemoDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;let d=new Date(value+'T12:00:00');return !isNaN(d)&&dk(d)===value}
function fmtDur(ms){let s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),ss=s%60;return h?`${h} 小时 ${pad(m)} 分`:m?`${m} 分`:`${ss} 秒`}
function fmtClock(ms){let s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),ss=s%60;return `${pad(h)}:${pad(m)}:${pad(ss)}`}
/* 卡片生命周期：建卡即开始计时，全部打勾为完成，超过 6 小时未完成则作废 */
function cardStatus(l,now=Date.now()){if(!l)return 'open';if(l.completedAt)return 'done';let start=l.startedAt||l.createdAt||0;return now-start>TODO_LIMIT_MS?'expired':'open'}
function cardDuration(l){if(!l||!l.completedAt)return 0;let start=l.startedAt||l.createdAt||l.completedAt;return Math.max(0,Math.min(l.completedAt-start,TODO_LIMIT_MS))}
/* 清单容器：只增加归属，待办本身仍是 {id,text,date,done}，旧数据不受影响 */
function normalizeTodoLists(items){return Array.isArray(items)?items.filter(l=>l&&typeof l.title==='string'&&l.title.trim()&&validMemoDate(l.date)).map((l,i)=>{let createdAt=Number.isFinite(Number(l.createdAt))?Number(l.createdAt):Date.now();return {id:typeof l.id==='string'&&l.id?l.id:id(),title:l.title.trim().slice(0,80),date:l.date,createdAt,order:Number.isFinite(Number(l.order))?Number(l.order):i,startedAt:Number.isFinite(Number(l.startedAt))?Number(l.startedAt):createdAt,completedAt:Number.isFinite(Number(l.completedAt))?Number(l.completedAt):undefined}}):[]}
function normalizeTodos(items,listIds){return Array.isArray(items)?items.filter(t=>t&&typeof t.text==='string'&&t.text.trim()&&validMemoDate(t.date)).map(t=>{let listId=typeof t.listId==='string'&&t.listId&&(!listIds||listIds.has(t.listId))?t.listId:'';return {id:typeof t.id==='string'&&t.id?t.id:id(),text:t.text.trim().slice(0,280),date:t.date,done:t.done===true,...(listId?{listId}:{})}}):[]}
function memoCalendar(ev){
 const month=dk(memoMonth).slice(0,7),today=dk(),days=new Set(ev.map(e=>dk(e.at))),blank=(memoMonth.getDay()+6)%7,n=new Date(memoMonth.getFullYear(),memoMonth.getMonth()+1,0).getDate();
 let cells='<span></span>'.repeat(blank);
 for(let i=1;i<=n;i++){let date=month+'-'+pad(i),tasks=db.todos.filter(t=>t.date===date),pending=tasks.filter(t=>!t.done).length,status=pending?(date<today?'逾期':'待办'):tasks.length?'已完成':'',label=`${date}${date===today?'，今天':''}${pending?'，'+pending+' 项'+status:status?'，'+status:''}${days.has(date)?'，有存档':''}`;cells+=`<button class="memo-day ${date===today?'is-today':''} ${date===memoSelected?'selected':''} ${pending?(date<today?'overdue':'pending'):tasks.length?'completed':''} ${days.has(date)?'has-save':''}" data-memo-date="${date}" aria-label="${label}" aria-pressed="${date===memoSelected}" title="${label}">${i}<span class="memo-mark" aria-hidden="true"></span></button>`}
 const overdue=db.todos.filter(t=>!t.done&&t.date<today).length;
 return `<section class="memo-calendar" aria-label="日历备忘"><div class="memo-heading"><span class="kicker">${memoMonth.getFullYear()} 年 ${memoMonth.getMonth()+1} 月</span><div><button id="memoPrev" aria-label="上个月">‹</button><button id="memoToday">今天</button><button id="memoNext" aria-label="下个月">›</button></div></div><div class="memo-week">${['一','二','三','四','五','六','日'].map(d=>`<span>${d}</span>`).join('')}</div><div class="memo-grid">${cells}</div><p class="memo-legend"><span>● 待办</span><span>! 逾期</span><span>✓ 完成</span></p>${overdue?`<button class="memo-overdue" id="memoOverdue">${overdue} 项逾期待办 · 点击查看</button>`:''}<div id="memoDetails">${memoSelected?memoDetails(memoSelected):'<p class="memo-hint">点击日期，查看存档或安排待办。</p>'}</div></section>`
}
function todoRow(t,locked){
 if(locked)return `<li class="done"><label><input type="checkbox" checked disabled><span>${esc(t.text)}<small>已完成</small></span></label></li>`;
 return `<li class="${t.done?'done':''}"><label><input type="checkbox" data-memo-toggle="${t.id}" ${t.done?'checked':''}><span>${esc(t.text)}<small>${t.done?'已完成':t.date<dk()?'逾期未完成':'待完成'}</small></span></label><button data-memo-delete="${t.id}" aria-label="删除待办：${esc(t.text)}">删除</button></li>`
}
function todoAddForm(listId,label){let key=listId||'orphan';return `<form class="todo-add" data-list-add="${listId||''}"><label class="sr-only" for="ta-${key}">${esc(label)}</label><input id="ta-${key}" name="text" maxlength="280" required placeholder="添加一条，回车保存"><button class="btn" type="submit">＋</button></form>`}
function todoListCard(l,items){
 let status=cardStatus(l),done=items.filter(t=>t.done).length;
 if(status==='done'){
  return `<section class="todo-list is-done" data-list="${l.id}" data-status="done"><header class="todo-list-head"><b>${esc(l.title)}</b><span class="todo-list-count">${items.length}/${items.length}</span></header><div class="todo-list-meta"><span class="todo-stamp">完成</span><span class="todo-done-text">用时 ${fmtDur(cardDuration(l))} · ${fmtTime(l.completedAt)} 完成</span><button class="link-btn" data-list-reopen="${l.id}">重新打开</button></div><ul class="memo-list is-locked">${items.map(t=>todoRow(t,true)).join('')||'<li class="memo-hint">没有条目。</li>'}</ul></section>`
 }
 if(status==='expired'){
  let ms=Math.max(0,Date.now()-(l.startedAt||l.createdAt||Date.now()));
  return `<section class="todo-list is-expired" data-list="${l.id}" data-status="expired"><header class="todo-list-head"><b>${esc(l.title)}</b><span class="todo-list-count">${done}/${items.length}</span></header><div class="todo-list-meta"><span class="todo-badge">超时未完成</span><span class="todo-limit">已用 ${fmtClock(Math.min(ms,TODO_LIMIT_MS))}</span><button class="link-btn" data-list-restart="${l.id}">重新计时</button><button class="link-btn" data-list-edit="${l.id}">管理</button></div><p class="todo-note">超过 6 小时还没全部打勾，本次用时不计入一万小时。重新计时会从 0 开始。</p><ul class="memo-list">${items.length?items.map(t=>todoRow(t)).join(''):'<li class="memo-hint">还没有条目。</li>'}</ul>${todoAddForm(l.id,'在“'+l.title+'”中添加待办')}</section>`
 }
 let ms=Math.max(0,Date.now()-(l.startedAt||l.createdAt||Date.now())),pct=Math.min(100,ms/TODO_LIMIT_MS*100);
 return `<section class="todo-list" data-list="${l.id}" data-status="open"><header class="todo-list-head"><b>${esc(l.title)}</b><span class="todo-list-count">${done}/${items.length}</span></header><div class="todo-list-meta"><span class="todo-timer" data-card-timer="${l.id}">${fmtClock(ms)}</span><span class="todo-limit">/ 6 小时</span><button class="link-btn" data-list-edit="${l.id}">管理</button></div><div class="todo-limit-bar" aria-hidden="true"><i data-card-bar="${l.id}" style="width:${pct}%"></i></div><ul class="memo-list">${items.length?items.map(t=>todoRow(t)).join(''):'<li class="memo-hint">还没有条目。</li>'}</ul>${todoAddForm(l.id,'在“'+l.title+'”中添加待办')}</section>`
}
function memoDetails(date){
 let tasks=db.todos.filter(t=>t.date===date),lists=(db.todoLists||[]).filter(l=>l.date===date).sort((a,b)=>(a.order??0)-(b.order??0)||a.createdAt-b.createdAt),ids=new Set(lists.map(l=>l.id)),orphans=tasks.filter(t=>!t.listId||!ids.has(t.listId)),records=events().filter(e=>dk(e.at)===date);
 let active=lists.filter(l=>cardStatus(l)!=='done'),finished=lists.filter(l=>cardStatus(l)==='done');
 let body=active.map(l=>todoListCard(l,tasks.filter(t=>t.listId===l.id))).join('');
 if(finished.length){let ms=finished.reduce((s,l)=>s+cardDuration(l),0);body+=`<details class="todo-done-group"><summary>已完成 ${finished.length} 张 · ${fmtDur(ms)}</summary>${finished.map(l=>todoListCard(l,tasks.filter(t=>t.listId===l.id))).join('')}</details>`}
 if(orphans.length){let done=orphans.filter(t=>t.done).length;body+=`<section class="todo-list is-orphan"><header class="todo-list-head"><b>${lists.length?'未分组':'待办'}</b><span class="todo-list-count">${done}/${orphans.length}</span></header><ul class="memo-list">${orphans.map(t=>todoRow(t)).join('')}</ul>${todoAddForm('',lists.length?'添加一条未分组的待办':'记下一件要做的事')}</section>`}
 else if(!lists.length)body+=`<p class="memo-hint">这一天还没有安排。用「新建清单」把几件事收在一起，也可以直接记一条待办。</p>${todoAddForm('','记下一件要做的事')}`;
 else body+=`<section class="todo-list is-orphan"><header class="todo-list-head"><b>未分组</b></header><ul class="memo-list"><li class="memo-hint">不属于任何清单的待办会出现在这里。</li></ul>${todoAddForm('','添加一条未分组的待办')}</section>`;
 return `<div class="memo-detail"><h3>${date.slice(5).replace('-',' 月 ')} 日 · 安排</h3>${body}<div class="todo-list-actions"><button class="btn" id="newList">＋ 新建清单</button></div>${records.length?`<div class="memo-records"><div class="kicker">当日存档 · ${records.length}</div>${records.map(e=>`<p>${esc(e.type)} · ${esc(e.title)}</p>`).join('')}</div>`:''}</div>`
}
function nextTodoListOrder(date){let ls=db.todoLists.filter(l=>l.date===date);return ls.length?Math.max(...ls.map(l=>Number.isFinite(l.order)?l.order:0))+1:0}
function maybeCompleteList(listId){
 let l=db.todoLists.find(x=>x.id===listId);if(!l||l.completedAt)return false;
 let items=db.todos.filter(t=>t.listId===l.id);
 if(!items.length||items.some(t=>!t.done))return false;
 if(Date.now()-(l.startedAt||l.createdAt)>TODO_LIMIT_MS)return false;
 l.completedAt=Date.now();return true
}
function restartList(id){let l=db.todoLists.find(x=>x.id===id);if(!l)return;l.startedAt=Date.now();l.completedAt=undefined;save();home()}
function openListForm(date,list=null){
 let label=date.slice(5).replace('-',' 月 ')+' 日',title=list?'编辑清单':'新建清单';
 modal(`<h2>${title}</h2><form id="lf" class="form"><div class="field"><label>清单名称</label><input name="title" maxlength="40" required autofocus value="${esc(list?.title||'')}" placeholder="例如：今日工作 / 上午的活"></div><div class="field"><label>${list?'追加条目（每行一条，可一次粘贴多条）':'一次安排几条（每行一条，可一次粘贴多条）'}</label><textarea name="items" maxlength="4000" placeholder="整理周报&#10;回复邮件&#10;看两章书"></textarea></div><p class="muted">日期：${label}。建卡即开始计时，全部打勾才算完成；超过 6 小时未完成不计入一万小时。</p><div class="actions"><button class="btn dark">保存</button><button type="button" class="btn" id="lfCancel">取消</button>${list?`<button type="button" class="btn" id="lfDissolve">解散（保留待办）</button><button type="button" class="btn danger" id="lfDelete">删除清单</button>`:''}</div></form>`);
 $('#lfCancel').onclick=closeModal;
 if(list){
  $('#lfDissolve').onclick=()=>{if(!confirm(`解散「${list.title}」？其中的待办会保留为未分组。`))return;snapshot('解散清单前',true);db.todos.forEach(t=>{if(t.listId===list.id)delete t.listId});db.todoLists=db.todoLists.filter(l=>l.id!==list.id);save();closeModal();memoSelected=date;home()};
  $('#lfDelete').onclick=()=>{let n=db.todos.filter(t=>t.listId===list.id).length;if(!confirm(`删除「${list.title}」及其中 ${n} 条待办？删除前会自动留一份快照。`))return;snapshot('删除清单前',true);db.todos=db.todos.filter(t=>t.listId!==list.id);db.todoLists=db.todoLists.filter(l=>l.id!==list.id);save();closeModal();memoSelected=date;home()}
 }
 $('#lf').onsubmit=e=>{
  e.preventDefault();let f=new FormData(e.target),name=f.get('title').trim(),lines=String(f.get('items')||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(!name)return;
  if(!list){let running=db.todoLists.filter(l=>cardStatus(l)==='open');if(running.length&&!confirm(`「${running[0].title}」还在计时，两张卡会同时累计用时。仍要新建一张吗？`))return}
  if(list)list.title=name;
  else{let now=Date.now();list={id:id(),title:name,date,createdAt:now,startedAt:now,order:nextTodoListOrder(date)};db.todoLists.push(list)}
  lines.slice(0,80).forEach(text=>db.todos.push({id:id(),date:list.date,text:text.slice(0,280),done:false,listId:list.id}));
  save();closeModal();memoSelected=date;home()
 }
}
function startTodoTicker(){
 clearInterval(cardTick);
 if(!$('[data-card-timer]'))return;
 cardTick=setInterval(()=>{
  let now=Date.now(),crossed=false;
  $$('[data-card-timer]').forEach(el=>{let l=db.todoLists.find(x=>x.id===el.dataset.cardTimer);if(!l)return;let ms=Math.max(0,now-(l.startedAt||l.createdAt));if(ms>TODO_LIMIT_MS)crossed=true;el.textContent=fmtClock(ms)});
  $$('[data-card-bar]').forEach(el=>{let l=db.todoLists.find(x=>x.id===el.dataset.cardBar);if(!l)return;let ms=Math.max(0,now-(l.startedAt||l.createdAt));el.style.width=Math.min(100,ms/TODO_LIMIT_MS*100)+'%'});
  if(crossed){clearInterval(cardTick);if(view==='home')home()}
 },1000)
}
function bindMemoCalendar(){
 $('#memoPrev').onclick=()=>moveMemoMonth(-1);$('#memoNext').onclick=()=>moveMemoMonth(1);$('#memoToday').onclick=()=>selectMemoDate(dk());
 $$('[data-memo-date]').forEach(b=>b.onclick=()=>selectMemoDate(b.dataset.memoDate));
 if($('#memoOverdue'))$('#memoOverdue').onclick=()=>selectMemoDate(db.todos.filter(t=>!t.done&&t.date<dk()).sort((a,b)=>a.date.localeCompare(b.date))[0].date);
 $$('[data-memo-toggle]').forEach(b=>b.onchange=()=>{let t=db.todos.find(t=>t.id===b.dataset.memoToggle);if(!t)return;t.done=b.checked;if(t.listId)maybeCompleteList(t.listId);save();home();let control=$$('[data-memo-toggle]').find(x=>x.dataset.memoToggle===t.id);control?.focus()});
 $$('[data-memo-delete]').forEach(b=>b.onclick=()=>{if(confirm('删除这条待办？')){db.todos=db.todos.filter(t=>t.id!==b.dataset.memoDelete);save();home()}});
 $$('[data-list-add]').forEach(f=>f.onsubmit=e=>{e.preventDefault();let text=new FormData(e.target).get('text').trim();if(!text)return;let lid=f.dataset.listAdd;db.todos.push({id:id(),date:memoSelected,text:text.slice(0,280),done:false,...(lid?{listId:lid}:{})});save();home();let again=$$('[data-list-add]').find(x=>x.dataset.listAdd===lid);again?.querySelector('input')?.focus()});
 if($('#newList'))$('#newList').onclick=()=>openListForm(memoSelected||dk());
 $$('[data-list-edit]').forEach(b=>b.onclick=()=>{let l=db.todoLists.find(x=>x.id===b.dataset.listEdit);if(l)openListForm(l.date,l)});
 $$('[data-list-restart]').forEach(b=>b.onclick=()=>restartList(b.dataset.listRestart));
 $$('[data-list-reopen]').forEach(b=>b.onclick=()=>{let l=db.todoLists.find(x=>x.id===b.dataset.listReopen);if(!l)return;if(!confirm(`重新打开「${l.title}」？这次完成记录会被清掉，用时不再计入。`))return;restartList(l.id)});
 startTodoTicker()
}
function selectMemoDate(date){memoSelected=date;let d=new Date(date+'T12:00:00');memoMonth=new Date(d.getFullYear(),d.getMonth(),1);home();$$('[data-memo-date]').find(b=>b.dataset.memoDate===date)?.focus()}
function moveMemoMonth(delta){memoMonth=new Date(memoMonth.getFullYear(),memoMonth.getMonth()+delta,1);memoSelected=null;home();$(delta<0?'#memoPrev':'#memoNext').focus()}
