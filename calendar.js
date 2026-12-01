let memoMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),memoSelected=null;
function validMemoDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;let d=new Date(value+'T12:00:00');return !isNaN(d)&&dk(d)===value}
/* 清单容器：只增加归属，待办本身仍是 {id,text,date,done}，旧数据不受影响 */
function normalizeTodoLists(items){return Array.isArray(items)?items.filter(l=>l&&typeof l.title==='string'&&l.title.trim()&&validMemoDate(l.date)).map((l,i)=>({id:typeof l.id==='string'&&l.id?l.id:id(),title:l.title.trim().slice(0,80),date:l.date,createdAt:Number.isFinite(Number(l.createdAt))?Number(l.createdAt):Date.now(),order:Number.isFinite(Number(l.order))?Number(l.order):i})):[]}
function normalizeTodos(items,listIds){return Array.isArray(items)?items.filter(t=>t&&typeof t.text==='string'&&t.text.trim()&&validMemoDate(t.date)).map(t=>{let listId=typeof t.listId==='string'&&t.listId&&(!listIds||listIds.has(t.listId))?t.listId:'';return {id:typeof t.id==='string'&&t.id?t.id:id(),text:t.text.trim().slice(0,280),date:t.date,done:t.done===true,...(listId?{listId}:{})}}):[]}
function memoCalendar(ev){
 const month=dk(memoMonth).slice(0,7),today=dk(),days=new Set(ev.map(e=>dk(e.at))),blank=(memoMonth.getDay()+6)%7,n=new Date(memoMonth.getFullYear(),memoMonth.getMonth()+1,0).getDate();
 let cells='<span></span>'.repeat(blank);
 for(let i=1;i<=n;i++){let date=month+'-'+pad(i),tasks=db.todos.filter(t=>t.date===date),pending=tasks.filter(t=>!t.done).length,status=pending?(date<today?'逾期':'待办'):tasks.length?'已完成':'',label=`${date}${date===today?'，今天':''}${pending?'，'+pending+' 项'+status:status?'，'+status:''}${days.has(date)?'，有存档':''}`;cells+=`<button class="memo-day ${date===today?'is-today':''} ${date===memoSelected?'selected':''} ${pending?(date<today?'overdue':'pending'):tasks.length?'completed':''} ${days.has(date)?'has-save':''}" data-memo-date="${date}" aria-label="${label}" aria-pressed="${date===memoSelected}" title="${label}">${i}<span class="memo-mark" aria-hidden="true"></span></button>`}
 const overdue=db.todos.filter(t=>!t.done&&t.date<today).length;
 return `<section class="memo-calendar" aria-label="日历备忘"><div class="memo-heading"><span class="kicker">${memoMonth.getFullYear()} 年 ${memoMonth.getMonth()+1} 月</span><div><button id="memoPrev" aria-label="上个月">‹</button><button id="memoToday">今天</button><button id="memoNext" aria-label="下个月">›</button></div></div><div class="memo-week">${['一','二','三','四','五','六','日'].map(d=>`<span>${d}</span>`).join('')}</div><div class="memo-grid">${cells}</div><p class="memo-legend"><span>● 待办</span><span>! 逾期</span><span>✓ 完成</span></p>${overdue?`<button class="memo-overdue" id="memoOverdue">${overdue} 项逾期待办 · 点击查看</button>`:''}<div id="memoDetails">${memoSelected?memoDetails(memoSelected):'<p class="memo-hint">点击日期，查看存档或安排待办。</p>'}</div></section>`
}
function todoRow(t){return `<li class="${t.done?'done':''}"><label><input type="checkbox" data-memo-toggle="${t.id}" ${t.done?'checked':''}><span>${esc(t.text)}<small>${t.done?'已完成':t.date<dk()?'逾期未完成':'待完成'}</small></span></label><button data-memo-delete="${t.id}" aria-label="删除待办：${esc(t.text)}">删除</button></li>`}
function todoAddForm(listId,label){let key=listId||'orphan';return `<form class="todo-add" data-list-add="${listId||''}"><label class="sr-only" for="ta-${key}">${esc(label)}</label><input id="ta-${key}" name="text" maxlength="280" required placeholder="添加一条，回车保存"><button class="btn" type="submit">＋</button></form>`}
function todoListCard(l,items){
 let done=items.filter(t=>t.done).length;
 return `<section class="todo-list" data-list="${l.id}"><header class="todo-list-head"><b>${esc(l.title)}</b><span class="todo-list-count">${done}/${items.length}</span><button class="link-btn" data-list-edit="${l.id}">管理</button></header><ul class="memo-list">${items.length?items.map(todoRow).join(''):'<li class="memo-hint">还没有条目。</li>'}</ul>${todoAddForm(l.id,'在“'+l.title+'”中添加待办')}</section>`
}
function memoDetails(date){
 let tasks=db.todos.filter(t=>t.date===date),lists=(db.todoLists||[]).filter(l=>l.date===date).sort((a,b)=>(a.order??0)-(b.order??0)||a.createdAt-b.createdAt),ids=new Set(lists.map(l=>l.id)),orphans=tasks.filter(t=>!t.listId||!ids.has(t.listId)),records=events().filter(e=>dk(e.at)===date);
 let body=lists.map(l=>todoListCard(l,tasks.filter(t=>t.listId===l.id))).join('');
 if(orphans.length){let done=orphans.filter(t=>t.done).length;body+=`<section class="todo-list is-orphan"><header class="todo-list-head"><b>${lists.length?'未分组':'待办'}</b><span class="todo-list-count">${done}/${orphans.length}</span></header><ul class="memo-list">${orphans.map(todoRow).join('')}</ul>${todoAddForm('',lists.length?'添加一条未分组的待办':'记下一件要做的事')}</section>`}
 else if(!lists.length)body+=`<p class="memo-hint">这一天还没有安排。用「新建清单」把几件事收在一起，也可以直接记一条待办。</p>${todoAddForm('','记下一件要做的事')}`;
 else body+=`<section class="todo-list is-orphan"><header class="todo-list-head"><b>未分组</b></header><ul class="memo-list"><li class="memo-hint">不属于任何清单的待办会出现在这里。</li></ul>${todoAddForm('','添加一条未分组的待办')}</section>`;
 return `<div class="memo-detail"><h3>${date.slice(5).replace('-',' 月 ')} 日 · 安排</h3>${body}<div class="todo-list-actions"><button class="btn" id="newList">＋ 新建清单</button></div>${records.length?`<div class="memo-records"><div class="kicker">当日存档 · ${records.length}</div>${records.map(e=>`<p>${esc(e.type)} · ${esc(e.title)}</p>`).join('')}</div>`:''}</div>`
}
function nextTodoListOrder(date){let ls=db.todoLists.filter(l=>l.date===date);return ls.length?Math.max(...ls.map(l=>Number.isFinite(l.order)?l.order:0))+1:0}
function openListForm(date,list=null){
 let label=date.slice(5).replace('-',' 月 ')+' 日',title=list?'编辑清单':'新建清单';
 modal(`<h2>${title}</h2><form id="lf" class="form"><div class="field"><label>清单名称</label><input name="title" maxlength="40" required autofocus value="${esc(list?.title||'')}" placeholder="例如：今日工作 / 上午的活"></div><div class="field"><label>${list?'追加条目（每行一条，可一次粘贴多条）':'一次安排几条（每行一条，可一次粘贴多条）'}</label><textarea name="items" maxlength="4000" placeholder="整理周报&#10;回复邮件&#10;看两章书"></textarea></div><p class="muted">日期：${label}。每行生成一条待办，仍然是普通待办记录，可以单独勾选或删除。</p><div class="actions"><button class="btn dark">保存</button><button type="button" class="btn" id="lfCancel">取消</button>${list?`<button type="button" class="btn" id="lfDissolve">解散（保留待办）</button><button type="button" class="btn danger" id="lfDelete">删除清单</button>`:''}</div></form>`);
 $('#lfCancel').onclick=closeModal;
 if(list){
  $('#lfDissolve').onclick=()=>{if(!confirm(`解散「${list.title}」？其中的待办会保留为未分组。`))return;snapshot('解散清单前',true);db.todos.forEach(t=>{if(t.listId===list.id)delete t.listId});db.todoLists=db.todoLists.filter(l=>l.id!==list.id);save();closeModal();memoSelected=date;home()};
  $('#lfDelete').onclick=()=>{let n=db.todos.filter(t=>t.listId===list.id).length;if(!confirm(`删除「${list.title}」及其中 ${n} 条待办？删除前会自动留一份快照。`))return;snapshot('删除清单前',true);db.todos=db.todos.filter(t=>t.listId!==list.id);db.todoLists=db.todoLists.filter(l=>l.id!==list.id);save();closeModal();memoSelected=date;home()}
 }
 $('#lf').onsubmit=e=>{
  e.preventDefault();let f=new FormData(e.target),name=f.get('title').trim(),lines=String(f.get('items')||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(!name)return;
  if(list)list.title=name;
  else{list={id:id(),title:name,date,createdAt:Date.now(),order:nextTodoListOrder(date)};db.todoLists.push(list)}
  lines.slice(0,80).forEach(text=>db.todos.push({id:id(),date:list.date,text:text.slice(0,280),done:false,listId:list.id}));
  save();closeModal();memoSelected=date;home()
 }
}
function bindMemoCalendar(){
 $('#memoPrev').onclick=()=>moveMemoMonth(-1);$('#memoNext').onclick=()=>moveMemoMonth(1);$('#memoToday').onclick=()=>selectMemoDate(dk());
 $$('[data-memo-date]').forEach(b=>b.onclick=()=>selectMemoDate(b.dataset.memoDate));
 if($('#memoOverdue'))$('#memoOverdue').onclick=()=>selectMemoDate(db.todos.filter(t=>!t.done&&t.date<dk()).sort((a,b)=>a.date.localeCompare(b.date))[0].date);
 $$('[data-memo-toggle]').forEach(b=>b.onchange=()=>{let t=db.todos.find(t=>t.id===b.dataset.memoToggle);if(!t)return;t.done=b.checked;save();home();let control=$$('[data-memo-toggle]').find(x=>x.dataset.memoToggle===t.id);control?.focus()});
 $$('[data-memo-delete]').forEach(b=>b.onclick=()=>{if(confirm('删除这条待办？')){db.todos=db.todos.filter(t=>t.id!==b.dataset.memoDelete);save();home()}});
 $$('[data-list-add]').forEach(f=>f.onsubmit=e=>{e.preventDefault();let text=new FormData(e.target).get('text').trim();if(!text)return;let lid=f.dataset.listAdd;db.todos.push({id:id(),date:memoSelected,text:text.slice(0,280),done:false,...(lid?{listId:lid}:{})});save();home();let again=$$('[data-list-add]').find(x=>x.dataset.listAdd===lid);again?.querySelector('input')?.focus()});
 if($('#newList'))$('#newList').onclick=()=>openListForm(memoSelected||dk());
 $$('[data-list-edit]').forEach(b=>b.onclick=()=>{let l=db.todoLists.find(x=>x.id===b.dataset.listEdit);if(l)openListForm(l.date,l)})
}
function selectMemoDate(date){memoSelected=date;let d=new Date(date+'T12:00:00');memoMonth=new Date(d.getFullYear(),d.getMonth(),1);home();$$('[data-memo-date]').find(b=>b.dataset.memoDate===date)?.focus()}
function moveMemoMonth(delta){memoMonth=new Date(memoMonth.getFullYear(),memoMonth.getMonth()+delta,1);memoSelected=null;home();$(delta<0?'#memoPrev':'#memoNext').focus()}
