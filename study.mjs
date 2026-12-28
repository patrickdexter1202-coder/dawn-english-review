import {grade,plan,stats,expandPlan,makeHint,roundSummary,wordMeanings,chineseMeaning,reviewPool,initialOf,isDictation,selectedPlan} from './learning.mjs';
import {attempts,sessions,saveSession,saveProgress,restoreLearning,download,storageStatus,deleteLearning} from './device-db.mjs';
import {speakSequence,stopAudio,configureAudio,prepareAudio} from './audio.mjs';
const root=document.querySelector('#study-app');
const boot=document.getElementById('dawn-boot');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={word:'单词巩固',phrase:'短语复习',pos:'词性辨认',family:'词形转换',term:'语法术语'},levels={easy:'简单',medium:'中等',hard:'困难'};
let content,history=[],sessionHistory=[],run=[],index=0,phase='start',answer='',assisted=false,result=null,round=[],speed=.75,currentSession=null,storageError='',historyReady=false,closing=false;
let recordDay=undefined,deletedBackup=null;
const selection={scope:'unit',letter:'all',term:'all',mode:'all',unit:'all',topic:'all',size:20,all:false};
const preferencesKey='dawn-review-round-preferences';
let saved={};
try{saved=JSON.parse(localStorage.getItem(preferencesKey))||{};}catch{}
let lastCustomIds=new Set(Array.isArray(saved.lastCustomIds)?saved.lastCustomIds:[]);
const picked=new Set(Array.isArray(saved.ids)?saved.ids:lastCustomIds);
let custom=saved.custom===true,method=saved.method==='review'?'review':'direct';
let pickerQuery='',pickerLetter='',pickerPage='',pickerSort='source',showPicked=false,preview=[],previewIndex=0;
let sourceOrder={};
function savePreferences(){
 try{localStorage.setItem(preferencesKey,JSON.stringify({ids:[...picked],lastCustomIds:[...lastCustomIds],custom,method}));}catch{}
}
function unitName(id){return content.units?.find(unit=>unit.id===id)?.name||id;}
function canPick(){return selection.scope!=='term'&&!['pos','family'].includes(selection.mode);}
function pickerLocations(q){
 const {book,handout:firstHandout,extraHandouts=[]}=sourceOrder[q.itemId]||{};
 const locations=[];
 if(book){
  locations.push({...book,key:`book:${book.page}`,label:`课本 p.${book.page}`,priority:0});
  locations.push({...book,page:book.sheet,key:`wordlist:${book.sheet}`,label:`词表 p.${book.sheet}`,priority:2});
 }
 for(const handout of [firstHandout,...extraHandouts].filter(Boolean)){
 if(handout.page){
  const range=handout.page===handout.lastPage?String(handout.page):`${handout.page}–${handout.lastPage}`;
  locations.push({...handout,key:`handout:${range}`,label:`讲义 p.${range}`,priority:1});
 }
 if(handout)locations.push({...handout,page:undefined,key:`sheet:${q.unit}:${handout.sheet}`,label:`讲义第 ${handout.sheet} 张`,priority:3});
 }
 return locations;
}
function compareLocations(a,b){
 return (a.page??Infinity)-(b.page??Infinity)||a.priority-b.priority||a.position-b.position;
}
function pickerMarkup(){
 if(!canPick())return '';
 return `<section class="round-selection" aria-label="本轮内容">
 <label class="round-toggle"><input id="custom-round" type="checkbox" ${custom?'checked':''}> 自选单词和短语</label>
 ${custom?`<div class="picker-tools">
  <label>搜索词条<input type="search" id="picker-query" placeholder="英文或中文" value="${esc(pickerQuery)}"></label>
  <label>首字母<select id="picker-letter"></select></label>
  <label>页码<select id="picker-page"></select></label>
  <label>排序<select id="picker-sort"><option value="source" ${pickerSort==='source'?'selected':''}>材料原序</option><option value="alphabet" ${pickerSort==='alphabet'?'selected':''}>英文字母</option></select></label>
 </div><div class="picker-actions">
  <label class="round-toggle"><input type="checkbox" id="show-picked" ${showPicked?'checked':''}> 只看已选</label>
  <button type="button" class="button light" id="pick-visible">选中筛选结果</button>
  <button type="button" class="button light" id="restore-last-picks" hidden>恢复上轮清单</button>
  <button type="button" class="text-button" id="clear-picked">清空已选</button>
 </div><p id="picked-count" class="scope-note" role="status"></p><div class="picker-list" id="picker-list"></div>`:''}</section>`;
}
function bindPicker(pool){
 $('#custom-round')?.addEventListener('change',e=>{custom=e.target.checked;savePreferences();home();$('#custom-round')?.focus();});
 if(!custom||!$('#picker-list'))return;
 const candidates=expandPlan(pool.filter(isDictation));
 const started=()=>expandPlan(selectedPlan(content.exercises,picked));
 const lastRound=expandPlan(selectedPlan(content.exercises,lastCustomIds));
 const restore=$('#restore-last-picks');
 if(lastRound.length){
  restore.hidden=false;
  restore.textContent=`恢复上轮清单（${lastRound.length} 项）`;
  restore.onclick=()=>{
   picked.clear();
   for(const question of lastRound)picked.add(question.id);
   savePreferences();
   $('#show-picked').checked=true;
   showPickedList();
   toast(`已恢复上轮 ${lastRound.length} 项。`);
  };
 }
 const rank=new Map(content.units?.map((unit,index)=>[unit.id,unit.order??index]));
 const alphabet=new Intl.Collator('en',{sensitivity:'base',numeric:true});
 function fillFilters(rows){
  const letters=[...new Set(rows.map(initialOf).filter(Boolean))].sort();
  const pages=new Map();
  for(const q of rows)for(const location of pickerLocations(q))pages.set(location.key,{...location,unit:q.unit});
  if(!letters.includes(pickerLetter))pickerLetter='';
  if(!pages.has(pickerPage))pickerPage='';
  $('#picker-letter').replaceChildren(new Option('全部字母',''),...letters.map(letter=>new Option(letter,letter,false,letter===pickerLetter)));
  const pageGroups=['课文页码','讲义页码范围','词表原页','讲义原图'].map((label,priority)=>{
   const options=[...pages.values()].filter(location=>location.priority===priority).sort((a,b)=>a.priority===3?alphabet.compare(a.unit,b.unit)||a.sheet-b.sheet:compareLocations(a,b));
   const group=document.createElement('optgroup');group.label=label;
   group.append(...options.map(location=>new Option(priority===3?`${location.unit} · ${location.label}`:location.label,location.key,false,location.key===pickerPage)));
   return group;
  }).filter(group=>group.children.length);
  $('#picker-page').replaceChildren(new Option('全部页码',''),...pageGroups);
 }
 function refreshFilters(){fillFilters(showPicked?started():candidates);refresh();}
 function refresh(){
  const query=pickerQuery.trim().toLowerCase();
  const rows=[];
  for(const q of showPicked?started():candidates){
   if(pickerLetter&&initialOf(q)!==pickerLetter)continue;
   if(query&&!`${q.answers.join(' ')} ${q.prompt}`.toLowerCase().includes(query))continue;
   const locations=pickerLocations(q);
   const location=pickerPage?locations.find(entry=>entry.key===pickerPage):locations[0];
   if(pickerPage&&!location)continue;
   rows.push({q,location});
  }
  rows.sort((a,b)=>{
   if(pickerSort==='alphabet')return alphabet.compare(a.q.answers[0],b.q.answers[0]);
   const unit=(rank.get(a.q.unit)??Infinity)-(rank.get(b.q.unit)??Infinity)||alphabet.compare(a.q.unit,b.q.unit);
   if(unit)return unit;
   if(a.location&&b.location)return compareLocations(a.location,b.location);
   return Number(!a.location)-Number(!b.location);
  });
  const list=$('#picker-list');
  list.innerHTML=rows.map(({q,location})=>`<label class="picker-row"><input type="checkbox" data-pick="${esc(q.id)}" ${picked.has(q.id)?'checked':''}><span class="picker-entry"><b lang="en">${esc(q.answers[0])}</b><span class="picker-meaning">${esc(q.prompt)}</span></span><small class="picker-location" title="${esc(unitName(q.unit))}">${esc(q.unit)}${location?` · ${esc(location.label)}`:''}</small></label>`).join('')||'<p class="scope-note">当前没有匹配词条。</p>';
  list.scrollTop=0;
  function updateCount(){
   const count=started().length;
   $('#picked-count').textContent=`筛选结果 ${rows.length} 项 · 本轮已选 ${count} 项`;
   $('#start').disabled=!historyReady||count===0;
   $('#clear-picked').disabled=!count;
   $('#pick-visible').disabled=showPicked||!rows.some(({q})=>!picked.has(q.id));
  }
  list.onchange=e=>{const box=e.target;if(!box.matches('[data-pick]'))return;box.checked?picked.add(box.dataset.pick):picked.delete(box.dataset.pick);savePreferences();if(showPicked)refreshFilters();else updateCount();};
  $('#pick-visible').onclick=()=>{for(const {q} of rows)picked.add(q.id);savePreferences();list.querySelectorAll('input').forEach(input=>input.checked=true);updateCount();};
  $('#clear-picked').onclick=()=>{picked.clear();savePreferences();refreshFilters();};
  updateCount();
 }
 $('#picker-query').oninput=e=>{pickerQuery=e.target.value;refresh();};
 $('#picker-letter').onchange=e=>{pickerLetter=e.target.value;refresh();};
 $('#picker-page').onchange=e=>{pickerPage=e.target.value;refresh();};
 $('#picker-sort').onchange=e=>{pickerSort=e.target.value;refresh();};
 function showPickedList(){
  showPicked=$('#show-picked').checked;
  pickerQuery='';pickerLetter='';pickerPage='';$('#picker-query').value='';
  refreshFilters();
 }
 $('#show-picked').onchange=showPickedList;
 refreshFilters();
}
const $=s=>root.querySelector(s),today=at=>{const d=new Date(at);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const toast=m=>{document.querySelector('#toast').textContent=m;setTimeout(()=>document.querySelector('#toast').textContent='',5000);};
const active=()=>currentSession&&!currentSession.endedAt;
function showStorage(message=storageStatus().message){storageError=message;const banner=$('#storage-status');if(banner){banner.textContent=message;banner.hidden=!message;}}
function persist(fn){try{return Promise.resolve(fn()).then(()=>showStorage()).catch(e=>{showStorage(e.message);toast(e.message);});}catch(e){showStorage(e.message);toast(e.message);return Promise.resolve();}}
function updateSession(reason){if(!currentSession)return;currentSession={...currentSession,...roundSummary(round,run.length),...(reason?{endedAt:new Date().toISOString(),reason}:{})};const i=sessionHistory.findIndex(s=>s.id===currentSession.id);if(i<0)sessionHistory.push(currentSession);else sessionHistory[i]=currentSession;return currentSession;}
function closeSession(reason){if(!active())return;stopAudio();const value=updateSession(round.length===run.length?'completed':reason);persist(()=>saveSession(value));}
function leave(destination,reason){if(closing)return;closing=true;try{closeSession(reason);}finally{closing=false;destination();window.scrollTo(0,0);}}
function todayCount(){
 const day=today(Date.now());
 return history.filter(a=>today(a.at)===day).length+dailyRuns().flatMap(r=>r.attempts).filter(a=>a.day===day).length;
}
function top(){return `<header class="study-top"><a class="brand" href="./">晨光复习<small>DAWN ENGLISH REVIEW</small></a><div class="study-edition">上海 · 六年级上 <span>今日 ${todayCount()} 次作答</span></div><nav class="study-nav" aria-label="学习导航">${active()?'<button class="button light" id="round-home">返回首页</button><button class="button light end-round" id="end-round">结束本轮复习</button>':''}<button class="button light" id="records">学习记录</button></nav></header><p id="storage-status" class="storage-status" role="status" ${storageError?'':'hidden'}>${esc(storageError)}</p>`;}
function bindTop(){$('.brand').onclick=e=>{e.preventDefault();leave(home,'home');};$('#round-home')?.addEventListener('click',()=>leave(home,'home'));$('#end-round')?.addEventListener('click',()=>leave(finish,'early-end'));$('#records').onclick=()=>leave(records,'records');}
function footer(){return '<p class="study-footer">晨光复习 · v0.6.2</p>';}
const termTopics=['基数词','月份','星期','专有名词','语法术语'];
function dailyRuns(){
 return sessionHistory.filter(s=>s.method==='daily-v1'&&s.daily).map(s=>s.daily);
}

function dailyRecord(session, removable=true){
 const r=session.daily, marks=r.attempts.flatMap(a=>a.marks);
 const time=at=>new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
 const clean=value=>esc(String(value||'未答').replace(/[\[\]]/g,''));
 return `<details class="session-record daily-record"><summary>
   <span>${esc(r.date)} · ${r.sectionName?esc(r.sectionName)+'专项':'综合练习'}${r.unit==='S'?' · Starter':r.unit?' · Unit '+Number(r.unit):''} · 第 ${Number(r.round)||1} 轮<small>${r.custom?'自选':'推荐'} · ${r.early?'提前结束':r.endedAt?'完整完成':'已保存进度'} · ${r.attempts.length}/${r.ids.length} 组</small></span>
   <span>${marks.length?'首答 '+marks.filter(Boolean).length+'/'+marks.length:'暂无计分题'}</span></summary>
   ${removable?`<button class="text-button delete-session" data-delete-session="${esc(session.id)}">删除本轮记录</button>`:''}
   ${r.attempts.map(a=>`<div><strong>${esc(a.title)}${r.reviews.includes(a.id)?' · 复习':''} · ${esc(time(a.at))}</strong>
     <p>${esc(a.text)}</p>
     ${a.prompt?`<p>${esc(a.prompt)}</p><p>${esc(a.values[0])}</p><small>自查 ${a.checks?.length||0}/3 · 不计分</small>`
        :a.labels.map((label,i)=>`<p>${esc(label)} · ${a.marks[i]?'✓':'✗'} ${clean(a.values[i])}${a.marks[i]?'':' → '+esc(a.keys[i])}</p>`).join('')}
     ${a.correction?`<p>订正 · ${a.correction.values.map(clean).join(' / ')} · ${a.correction.marks.filter(Boolean).length}/${a.marks.length} · ${esc(time(a.correction.at))}</p>`:''}
   </div>`).join('')}</details>`;
}

function tracks(daily,focus=false){
 const icon=d=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="${d}"/></svg>`;
 return `<nav class="study-tracks" aria-label="学习模式">
   <button id="words-start" aria-pressed="${!daily}">${icon('M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4M12 21h10')}<span>单词默写<small>跟读、短语与词形</small></span></button>
   <button id="focus-start" aria-pressed="${focus}" ${historyReady?'':'disabled'}>${icon('M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z')}<span>分类复习<small>语法、阅读、小练习与写作</small></span></button>
   <button id="daily-start" aria-pressed="${daily&&!focus}" ${historyReady?'':'disabled'}>${icon('M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14')}<span>综合练习<small>推荐套题或自选组合</small></span></button>
 </nav>`;
}

async function startDaily(event){
 const button=event.currentTarget,focus=button.id==='focus-start';
 button.disabled=true;
 try{
   const {openDaily}=await import('./daily-view.mjs');
   if(!button.isConnected)return;
   stopAudio();window.scrollTo(0,0);phase='daily';root.dataset.view='home';
   root.innerHTML=top()+'<main class="study-home">'+tracks(true,focus)+'<div id="daily-host"></div></main>'+footer();
   bindTop();
   $('#words-start').onclick=home;
   $(focus?'#daily-start':'#focus-start').onclick=startDaily;
   openDaily({focusMode:focus,host:$('#daily-host'),runs:dailyRuns(),today,esc,record:dailyRecord,releaseId:content?.releaseId ?? JSON.parse(boot.textContent),
    setPlanning:value=>{$('.study-tracks').hidden=!value;root.dataset.view=value?'home':'daily';},
    close:()=>leave(home,'home'),
    save:s=>{
      const i=sessionHistory.findIndex(row=>row.id===s.id);
      if(i===-1)sessionHistory.push(s);else sessionHistory[i]=s;
      const badge=$('.study-edition span');
      if(badge)badge.textContent='今日 '+todayCount()+' 次作答';
      persist(()=>saveSession(s));
    }
   });
 }catch(error){
   home();toast('综合练习暂时无法打开，请刷新后重试。'+error.message);
 }
}

function home(){
 root.dataset.view='home';stopAudio();phase='start';
 if(!content || !historyReady){
   root.innerHTML=top()+'<main class="study-home">'+tracks(false)+'<p role="status">正在准备默写教材…</p></main>'+footer();
   bindTop();
   $('#records').disabled=true;
   $('#focus-start').onclick=startDaily;
   $('#daily-start').onclick=startDaily;
   return;
 }
 const activeCount=Object.values(stats(history)).filter(x=>x.active).length,term=selection.scope==='term',alphabet=selection.scope==='alphabet';
 const modes=Object.entries(names).filter(([k])=>k!=='term'&&(!alphabet||['word','phrase'].includes(k))),base=reviewPool(content.exercises,{...selection,letter:'all'}),pool=reviewPool(content.exercises,selection),count=expandPlan(pool).length;
 const letters=new Map();if(alphabet)for(const q of expandPlan(base))letters.set(initialOf(q),(letters.get(initialOf(q))||0)+1);
 root.innerHTML=top()+`<main class="study-home">${tracks(false)}<div class="study-summary"><span><b>${content.items.length}</b> 个知识点</span><span><b>${content.exercises.length}</b> 组训练</span><span><b>${activeCount}</b> 项待巩固</span></div><nav class="scope-tabs" aria-label="选择复习方式">${[['unit','按单元'],['alphabet','按首字母'],['term','学期归纳']].map(([k,n])=>`<button class="button ${selection.scope===k?'primary':'light'}" data-scope="${k}" aria-pressed="${selection.scope===k}">${n}</button>`).join('')}</nav>
 ${term?`<p class="scope-note">跨单元专项巩固 · 月份、星期和专有名词注意大小写。</p><div class="term-grid">${termTopics.map((t,i)=>`<button class="mode-card ${selection.term===t?'selected':''}" data-term="${t}" aria-pressed="${selection.term===t}"><span class="mode-index">0${i+1}</span><strong>${t}</strong><small>${content.exercises.filter(q=>q.unit==='TERM'&&q.tags?.includes(t)).length} 组 · ${t==='语法术语'?'看英文，选择中文含义':'跟读，再回忆英文'}</small></button>`).join('')}</div>`:`<div class="mode-grid">${modes.map(([k,v],i)=>`<button class="mode-card ${selection.mode===k?'selected':''}" data-mode="${k}" aria-pressed="${selection.mode===k}"><span class="mode-index">0${i+1}</span><strong>${v}</strong><small>${({word:'读准、记牢，再默写',phrase:'成组记搭配，辨清介词',pos:'在句子中辨认词的用法',family:'派生与词形变化分别练'})[k]}</small></button>`).join('')}</div>`}
 ${alphabet?`<div class="alphabet-picker" role="group" aria-label="选择首字母"><button data-letter="all" class="letter-button" aria-pressed="${selection.letter==='all'}">全部</button>${[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l=>`<button class="letter-button" data-letter="${l}" aria-pressed="${selection.letter===l}" ${letters.has(l)?'':'disabled'}>${l}<small>${letters.get(l)||0}</small></button>`).join('')}</div><p class="scope-note">按完整表达的第一个字母选择（包括 a、the）；单词与短语共用词库。</p>`:''}
 <div class="study-planner">${selection.scope==='unit'?`<label>复习范围<select id="study-unit"><option value="all">全部已确认单元</option>${[...new Set(content.exercises.filter(q=>q.unit!=='TERM').map(q=>q.unit))].map(u=>`<option value="${esc(u)}" ${u===selection.unit?'selected':''}>${esc(content.units?.find(v=>v.id===u)?.name||u)}</option>`).join('')}</select></label><label>同类复习<select id="study-topic"><option value="all">全部主题与搭配</option>${[...new Set(content.exercises.filter(q=>q.unit!=='TERM').flatMap(q=>q.tags||[]))].map(t=>`<option value="${esc(t)}" ${t===selection.topic?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`:`<p class="selected-range">${term?(selection.term==='all'?'全部学期专题':esc(selection.term)):(selection.letter==='all'?'全部首字母':selection.letter+' 开头')}<small>当前范围 ${count} 项练习</small></p>`}<label>每轮组数<select id="study-size">${[10,20,30].map(n=>`<option value="${n}" ${n===selection.size?'selected':''}>${n} 组</option>`).join('')}</select></label><label class="checkline"><input id="study-all" type="checkbox" ${selection.all?'checked':''}> 包含已掌握项</label><button class="button primary large" id="start" ${historyReady&&count?'':'disabled'}>${historyReady?'开始这一轮':'读取本机记录…'}</button></div><p class="fineprint">字母提示：${levels[content.learningSettings?.hintDifficulty]||'中等'} · 播放默认慢速，可切换正常。<br>学习记录保存在当前浏览器，可导出备份。${content.localPreview?' 当前为本机教材预览。':''}</p></main>`+footer();
 for(const b of root.querySelectorAll('[data-scope]'))b.onclick=()=>{Object.assign(selection,{scope:b.dataset.scope,mode:'all',unit:'all',topic:'all',letter:'all',term:'all'});home();};
 for(const b of root.querySelectorAll('[data-mode]'))b.onclick=()=>{selection.mode=selection.mode===b.dataset.mode?'all':b.dataset.mode;home();};
 for(const b of root.querySelectorAll('[data-letter]'))b.onclick=()=>{selection.letter=b.dataset.letter;home();};
 for(const b of root.querySelectorAll('[data-term]'))b.onclick=()=>{selection.term=selection.term===b.dataset.term?'all':b.dataset.term;home();};
 const planner=$('.study-planner');
 planner.insertAdjacentHTML('beforeend',pickerMarkup()+`<fieldset class="round-method"><legend>学习方式</legend><div class="round-method-options"><label><input type="radio" name="round-method" value="direct" ${method==='direct'?'checked':''}><span>逐题跟读再默写</span></label><label><input type="radio" name="round-method" value="review" ${method==='review'?'checked':''}><span>整轮巩固再默写</span></label></div></fieldset>`);
 planner.append($('#start'));
 const customRound=custom&&canPick();
 for(const id of ['study-size','study-all'])$('#'+id).closest('label').hidden=customRound;
 $('.round-method').hidden=!pool.some(isDictation)&&!customRound;
 for(const radio of root.querySelectorAll('[name="round-method"]'))radio.onchange=e=>{method=e.target.value;savePreferences();};
 function changeFilter(e,key){selection[key]=e.target.value;const id=e.target.id;home();$('#'+id)?.focus({preventScroll:true});}
 $('#study-unit')?.addEventListener('change',e=>changeFilter(e,'unit'));$('#study-topic')?.addEventListener('change',e=>changeFilter(e,'topic'));
 $('#study-size').onchange=e=>selection.size=Number(e.target.value);$('#study-all').onchange=e=>selection.all=e.target.checked;
 $('#focus-start').onclick=startDaily;$('#daily-start').onclick=startDaily;$('#start').onclick=start;bindPicker(pool);bindTop();
}
function start(){
 if(!historyReady)return;
 const customRound=custom&&canPick();
 const groups=customRound?selectedPlan(content.exercises,picked):plan(reviewPool(content.exercises,selection),history,selection.size,selection.all);
 run=expandPlan(groups);
 if(!run.length){toast(customRound?'请先选择本轮要复习的词条。':'当前范围没有新题或待巩固项，可以切换范围或包含已掌握项。');return;}
 if(customRound){
  lastCustomIds=new Set(run.map(question=>question.id));
  savePreferences();
 }
 index=0;round=[];speed=.75;previewIndex=0;
 preview=method==='review'?run.filter(q=>isDictation(q)&&(!q.compound||q.segmentIndex===0)):[];
 currentSession={id:crypto.randomUUID(),startedAt:new Date().toISOString(),releaseId:content.releaseId,hintDifficulty:content.learningSettings?.hintDifficulty||'medium',method:preview.length?'review':'direct'};
 const value=updateSession();persist(()=>saveSession(value));
 if(preview.length)renderPreview();else nextQuestion();
 window.scrollTo(0,0);
}
function nextQuestion(){
 stopAudio();answer='';result=null;assisted=false;
 const question=run[index];
 const readFirst=currentSession.method==='direct'&&isDictation(question)&&(!question.compound||question.segmentIndex===0);
 phase=readFirst?'read':'answer';
 renderQuestion();
}
function renderPreview(){
 stopAudio();phase='read';root.dataset.view='practice';
 const q=preview[previewIndex],last=previewIndex===preview.length-1;
 const texts=q.groupSegments?.map(part=>part.speechText||part.answers[0])||[q.speechText||q.answers[0]];
 prepareAudio(texts);
 root.innerHTML=top()+`<main class="practice"><div class="practice-meta"><span>先巩固 · ${esc(unitName(q.unit))}</span><span>第 ${previewIndex+1} / ${preview.length} 组</span></div><div class="practice-layout"><aside class="round-sidebar"><p class="eyebrow">本轮默写</p><strong class="round-total">${run.length}</strong><p class="round-caption">项，巩固后开始作答</p></aside><div class="practice-stage reading-stage"><section class="practice-main">${readingCard(q)}${audioControls()}<div class="preview-actions"><button type="button" class="button light" id="review-prev" ${previewIndex?'':'disabled'}>上一组</button><button type="button" class="button primary large" id="read-done">${last?'开始默写':'下一组'}</button></div></section></div></div></main>`+footer();
 bindTop();bindAudio(q,texts);
 $('#review-prev').onclick=()=>{previewIndex--;renderPreview();$('#review-prev:not(:disabled), #read-done')?.focus();};
 $('#read-done').onclick=()=>{if(last){nextQuestion();return;}previewIndex++;renderPreview();$('#read-done').focus({preventScroll:true});};
}
function bindAudio(q,texts=phase==='read'&&q.groupSegments?q.groupSegments.map(part=>part.speechText||part.answers[0]):[q.speechText||q.answers[0]]){
 if(!$('#audio'))return;
 const status=message=>{const el=$('#audio-status');if(el)el.textContent=message;};
 function play(source){
  const recalling=phase==='answer';
  if(recalling){assisted=true;$('.practice-note').textContent='已使用语音提示，本题按提示作答记录。';}
  speakSequence(texts,speed,i=>root.querySelectorAll('[data-audio-part]').forEach(el=>el.classList.toggle('speaking',Number(el.dataset.audioPart)===i)),status,{source,onStatus:status});
  (recalling?$('#answer-input'):$('#read-done'))?.focus({preventScroll:true});
 }
 $('#audio').onclick=()=>play();$('#audio-system').onclick=()=>play('system');$('#speed').onchange=e=>speed=Number(e.target.value);
}
function audioControls(){return '<div class="audio-row"><button type="button" id="audio" class="button circle">有道语音</button><button type="button" id="audio-system" class="button light" title="使用设备的美式语音">系统语音</button><label>速度<select id="speed"><option value="1" '+(speed===1?'selected':'')+'>正常</option><option value="0.75" '+(speed===.75?'selected':'')+'>慢速</option></select></label></div><p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>';}
function sidebar(){const s=roundSummary(round,run.length);return `<aside class="round-sidebar"><p class="eyebrow">本轮学习</p><strong class="round-total">${s.completed}<small> / ${s.planned}</small></strong><p class="round-caption">已完成作答</p><dl class="round-stats"><div><dt>独立答对</dt><dd>${s.independent}</dd></div><div><dt>答错</dt><dd>${s.wrong}</dd></div><div><dt>使用提示</dt><dd>${s.assisted}</dd></div></dl><div class="round-progress"><span>本轮进度</span><b>${Math.round(s.completed/s.planned*100)}%</b><div class="progress-track"><span style="width:${s.completed/s.planned*100}%"></span></div><small>可以随时结束，已答题目自动保留。</small></div></aside>`;}
function renderQuestion(){root.dataset.view="practice";const q=run[index],meanings=wordMeanings(q,content);if(['word','phrase','term'].includes(q.mode))prepareAudio(phase==='read'&&q.groupSegments?q.groupSegments.map(p=>p.speechText||p.answers[0]):[q.mode==='term'?q.prompt:q.speechText||q.answers[0]]);root.innerHTML=top()+`<main class="practice"><div class="practice-meta"><span>▣　${esc(content.units?.find(v=>v.id===q.unit)?.name||q.unit)} · ${names[q.mode]}</span><span>第 ${index+1} / ${run.length} 题</span></div><div class="practice-layout">${sidebar()}<div class="practice-stage ${phase==='read'?'reading-stage':'answer-stage'}">${phase!=='read'?'<section class="recall-cover" aria-label="回忆区"><span class="recall-icon" aria-hidden="true">☀</span><h2>'+ (phase==='result'?'再看一遍，加深印象':'默写中，答案已隐藏') +'</h2><p>'+(phase==='result'?'答案与讲解在右侧':'提交后会重新显示')+'</p></section>':''}<section class="practice-main">${compoundNotice(q)}<p class="eyebrow">${phase==='read'?'先听，再读，记住它。':phase==='result'?'看懂这一次，下次就更稳。':'主动回忆 · 第 '+(index+1)+' 题'}</p>${phase==='read'?`${readingCard(q)}${audioControls()}<button class="button primary large" id="read-done">我读好了，进入默写</button>`:`<h1 class="task-title">${q.mode==='pos'?'语境里的词性':q.mode==='family'?'词形小练习':q.mode==='term'?'语法术语 · 选中文含义':'默写小考察'}</h1>${['word','phrase'].includes(q.mode)?'<p class="meaning-label">'+(q.mode==='word'?'单词中文释义':'短语中文释义')+'</p>':''}<h2 class="question-prompt ${['pos','term'].includes(q.mode)?'english-prompt':''}">${esc(['word','phrase'].includes(q.mode)?chineseMeaning(q,content):q.prompt)}</h2>${q.mode==='pos'?`<p class="muted">判断句中 ${esc(q.target||'目标词')} 的词性</p>`:''}${phase==='result'?`<div class="answer-result ${result.correct?'correct':'incorrect'}" role="status"><strong>${result.correct?(assisted?'借助提示答对':'回答正确'):'这道题再巩固一下'}</strong><p>你的答案：${esc(answer||'（空白）')}</p><p>参考答案：<b>${q.answers.map(esc).join(' / ')}</b></p>${q.explanation?`<p>${esc(q.explanation)}</p>`:''}</div><button class="button primary large" id="next">${index+1===run.length?'完成本轮':run[index+1]?.groupId&&run[index+1].groupId===q.groupId?'下一条表达':'下一题'}</button>`:`<form id="answer-form">${q.choices?`<div class="answer-options">${q.choices.map(c=>`<button class="answer-option" type="button" data-choice="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</div><input name="answer" type="hidden" value="">`:`<label class="answer-label" for="answer-input">看中文，填写英文</label><input class="answer-input" id="answer-input" name="answer" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="在这里输入答案" required>`}${['word','phrase'].includes(q.mode)?audioControls():''}${['word','phrase'].includes(q.mode)&&meanings.length>1?'<div class="word-meaning-help"><button type="button" class="text-button" id="word-meaning-toggle" aria-expanded="false" aria-controls="word-meanings">查看逐词中文释义</button><div id="word-meanings" hidden></div></div>':''}<div class="hint-text" id="hint-text" aria-live="polite"></div><div class="answer-controls"><button type="button" class="button light" id="hint">给我一点提示</button><button class="button primary large" type="submit">提交答案</button></div></form>`}`}</section></div></div><p class="fineprint practice-note">${assisted?'使用提示会单独记录，不计入独立掌握。':'本轮答案和提示难度固定；未作答的题目不计入统计。'}${storageError?' '+esc(storageError):''}</p></main>`+footer();bindTop();
 bindAudio(q);
 if(phase==='read')$('#read-done').onclick=()=>{stopAudio();phase='answer';renderQuestion();};
 if(phase==='answer'){
  for(const b of root.querySelectorAll('[data-choice]'))b.onclick=()=>{root.querySelectorAll('[data-choice]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));$('#answer-form').elements.answer.value=b.dataset.choice;};
  $('#hint').onclick=()=>{assisted=true;$('#hint').disabled=true;$('#hint-text').innerHTML=['pos','term'].includes(q.mode)?'想一想：这个术语或目标词表示什么？':`<span class="hint-caption">提示（${levels[currentSession.hintDifficulty]}）：</span>`+makeHint(q.answers[0],currentSession.hintDifficulty).split('   ').map(w=>'<span class="hint-word">'+esc(w)+'</span>').join(' ');};
  $('#answer-form').onsubmit=e=>{e.preventDefault();if(phase!=='answer'||closing)return;answer=e.currentTarget.elements.answer.value;if(!answer.trim()){toast('请先填写或选择答案。');return;}stopAudio();result=grade(q,answer);const a={id:crypto.randomUUID(),sessionId:currentSession.id,startedAt:currentSession.startedAt,releaseId:content.releaseId,hintDifficulty:currentSession.hintDifficulty,questionId:q.id,groupId:q.groupId||null,segmentIndex:q.segmentIndex??null,itemRevision:q.itemRevision,mode:q.mode,unit:q.unit,prompt:q.prompt,answers:q.answers,answer,correct:result.correct,assisted,at:new Date().toISOString()};history.push(a);round.push(a);phase='result';const session=updateSession();persist(()=>saveProgress(a,session));renderQuestion();};
  $('#word-meaning-toggle')?.addEventListener('click',()=>{const panel=$('#word-meanings'),open=panel.hidden;panel.hidden=!open;$('#word-meaning-toggle').setAttribute('aria-expanded',String(open));$('#word-meaning-toggle').textContent=open?'收起逐词中文释义':'查看逐词中文释义';if(open){assisted=true;panel.innerHTML='<ol class="word-meaning-list">'+meanings.map(m=>'<li><span>第 '+m.position+' 词</span><b>'+esc(m.meaning.replace(/[A-Za-z][A-Za-z’\'.-]*/g,''))+'</b><small>'+(m.source==='textbook'?'教材词义':m.source==='missing'?'待补充':m.source==='placeholder'?'教材占位词':m.source==='compound-components'?'构词参考':'词典常用义')+'</small></li>').join('')+'</ol><p class="fineprint">按词序辅助回忆；完整短语以题目中文为准。使用后按提示作答记录。</p>';root.querySelector('.practice-note').textContent='已查看词义提示，本题按提示作答记录。';}$('#answer-input')?.focus({preventScroll:true});});
  $('#answer-input')?.focus({preventScroll:true});
 }if(phase==='result')$('#next').onclick=async()=>{if(closing||phase!=='result')return;if(++index>=run.length){await leave(finish,'completed');}else nextQuestion();};}
function finish(){root.dataset.view="finish";phase='done';stopAudio();const s=roundSummary(round,run.length),completed=currentSession?.reason==='completed';root.innerHTML=top()+`<main class="study-home finish"><p class="eyebrow">${completed?'这一轮，已经走完。':'本轮已结束，进步已留下。'}</p><h1>学会一点，就前进一步。</h1><div class="finish-count"><b>${s.independent}</b><span>/ ${s.completed} 题独立答对</span></div><div class="finish-metrics"><span>计划 ${s.planned} 题</span><span>已答 ${s.completed} 题</span><span>提示 ${s.assisted} 题</span><span>答错 ${s.wrong} 题</span></div><p class="study-lead">${s.completed?`${s.reinforce} 题会在后续巩固中优先出现。`:'这次还没有提交答案。'}<br>${s.unanswered?`还有 ${s.unanswered} 题未作答，不计入错题。`:'每天积累，不用急着一次记完。'}</p>${storageError?`<p class="notice danger">${esc(storageError)}，请导出记录。</p>`:''}<div class="button-row"><button class="button primary large" id="again">继续下一轮</button><button class="button light" id="home">回到复习首页</button></div><button class="text-button" id="export-round">导出本轮记录</button></main>`+footer();bindTop();$('#again').onclick=start;$('#home').onclick=home;$('#export-round').onclick=()=>download({schemaVersion:'1.1.0',attempts:round,sessions:[currentSession]},'晨光复习-本轮记录.json');}
function removeRecords(rows){if(!rows.length)return;const removed=rows.flatMap(row=>row.as),ss=rows.flatMap(row=>row.s?[row.s]:[]);deletedBackup={schemaVersion:'1.1.0',attempts:removed,sessions:ss};const ids={attempts:removed.map(a=>a.id),sessions:ss.map(s=>s.id)};const task=deleteLearning(ids);history=history.filter(a=>!ids.attempts.includes(a.id));sessionHistory=sessionHistory.filter(s=>!ids.sessions.includes(s.id));records();toast('已删除，可点击“撤销上次删除”恢复。');persist(()=>task);}
function records(){root.dataset.view="records";stopAudio();phase='records';if(recordDay===undefined)recordDay=today(Date.now());const groups=new Map();for(const a of history){if(!groups.has(a.sessionId))groups.set(a.sessionId,[]);groups.get(a.sessionId).push(a);}const ids=new Set([...groups.keys(),...sessionHistory.map(s=>s.id)]);const rows=[...ids].map(id=>({id,s:sessionHistory.find(s=>s.id===id),as:groups.get(id)||[]})).sort((a,b)=>(b.s?.startedAt||b.as[0]?.at||'').localeCompare(a.s?.startedAt||a.as[0]?.at||''));
 root.innerHTML=top()+`<main class="records-page"><div class="section-heading"><div><p class="eyebrow">记录保存在这台设备。</p><h1>看见每一次进步。</h1></div><button class="button light" id="back">返回首页</button></div><div class="button-row"><button class="button primary" id="export">导出完整学习备份</button><label class="button light">合并恢复备份<input type="file" id="restore" accept=".json" hidden></label></div><div class="record-delete-tools"><button class="button light" id="delete-visible">删除当前显示记录</button><button class="text-button" id="undo-delete" ${deletedBackup?'':'disabled'}>撤销上次删除</button><small>仅影响当前浏览器，相关掌握与错题统计同步更新。</small></div><div class="filter-bar"><label>查询日期<input type="date" id="date" value="${recordDay}" max="${today(Date.now())}"></label><button id="all-records" class="text-button">显示全部日期</button></div><div id="records-list"></div></main>`;bindTop();
 let visible=[];const show=day=>{recordDay=day;$('#date').value=day;const list=visible=rows.filter(({s,as})=>!day||s?.daily?.date===day||s?.daily?.attempts.some(a=>a.day===day)||today(s?.endedAt||s?.startedAt||as[0]?.at)===day||as.some(a=>today(a.at)===day));$('#delete-visible').disabled=!list.length;$('#records-list').innerHTML=list.length?list.map(({id,s,as})=>s?.method==="daily-v1"?dailyRecord(s):`<details class="session-record"><summary><span>${new Date(s?.startedAt||as[0].at).toLocaleString('zh-CN')}<small>${s?(s.reason==='completed'?'完整完成':s.endedAt?'提前结束':'已保存进度'):'历史轮次'}</small></span><span>已答 ${as.length}${s?' / '+s.planned:''} 题 · ${as.filter(a=>a.correct&&!a.assisted).length} 题独立答对</span></summary><button class="text-button delete-session" data-delete-session="${esc(id??'__legacy__')}">删除本轮记录</button>${as.length?as.map(a=>`<div class="attempt-row"><span class="pill ${a.correct&&!a.assisted?'success':'warning'}">${a.assisted?'有提示':a.correct?'答对':'待巩固'}</span><div><b>${esc(a.prompt)}</b><p>作答：${esc(a.answer)}　参考：${a.answers.map(esc).join(' / ')}</p><small>${names[a.mode]} · ${esc(a.releaseId)}</small></div></div>`).join(''):'<p class="muted">未提交答案，没有新增错题。</p>'}</details>`).join(''):'<div class="empty-state">这个日期还没有学习记录。</div>';for(const button of root.querySelectorAll('[data-delete-session]'))button.onclick=()=>removeRecords(rows.filter(row=>String(row.id??'__legacy__')===button.dataset.deleteSession));};show(recordDay);$('#date').onchange=e=>show(e.target.value);$('#all-records').onclick=()=>show('');$('#delete-visible').onclick=()=>removeRecords(visible);$('#undo-delete').onclick=async()=>{const backup=deletedBackup;if(!backup)return;$('#undo-delete').disabled=true;try{await restoreLearning(backup);history=await attempts();sessionHistory=await sessions();deletedBackup=null;records();toast('已撤销上次删除。');}catch(e){toast(e.message);$('#undo-delete').disabled=false;}};$('#back').onclick=home;$('#export').onclick=()=>download({schemaVersion:'1.1.0',createdAt:new Date().toISOString(),attempts:history,sessions:sessionHistory},'晨光复习-学习备份.json');$('#restore').onchange=async e=>{try{const b=JSON.parse(await e.target.files[0].text());await restoreLearning(b);history=await attempts();sessionHistory=await sessions();records();toast('备份已合并，同ID记录去重。');}catch(e){toast(e.message);}};}
 document.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing||e.defaultPrevented||e.target.closest('input,textarea,select,button,a'))return;const action=phase==='read'?$('#read-done'):phase==='result'?$('#next'):null;if(action){e.preventDefault();action.click();}});
try{
  const historyLoad=Promise.all([attempts(),sessions()]).then(rows=>{
    [history,sessionHistory]=rows;
  }).catch(error=>showStorage(error.message)).finally(()=>{
    historyReady=true;
    if(phase==='start')home();
    showStorage();
  });
  if(boot && document.readyState==='loading'){
    home();
    await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  }
  const audioData=document.getElementById('dawn-audio');if(audioData)configureAudio(JSON.parse(audioData.textContent));else fetch('./speech.json').then(r=>r.ok?r.json():{}).then(configureAudio).catch(()=>{});
  const embeddedOrder=document.getElementById('dawn-picker-order');
sourceOrder=embeddedOrder?JSON.parse(embeddedOrder.textContent):{};
if(!embeddedOrder)fetch('./picker-order.json').then(response=>response.ok?response.json():{}).then(order=>{sourceOrder=order;if(phase==='start'&&custom&&content)home();}).catch(()=>{});
  const embedded=document.getElementById('dawn-content');if(embedded)content=JSON.parse(embedded.textContent);else{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);try{const r=await fetch('./content.json',{cache:'default',signal:controller.signal});if(!r.ok)throw new Error('教材尚未生成，请先在本地维护端发布。');content=await r.json();}finally{clearTimeout(timer);}}if(historyReady&&phase==='start')home();await historyLoad;}catch(e){root.innerHTML=`<main class="study-home"><p class="eyebrow">晨光复习</p><h1>暂时没有可用教材。</h1><p>${esc(e.message)}</p><button class="button primary" id="retry">重新加载</button></main>`;$('#retry').onclick=()=>location.reload();}
function compoundNotice(q){return q.compound?'<p class="notice compound-notice">复合型表达 · 本词条共 '+q.segmentTotal+' 项，按列示顺序完成。当前第 '+(q.segmentIndex+1)+' / '+q.segmentTotal+' 项。</p>':'';}
function readingCard(q){if(q.groupSegments)return '<ol class="compound-read-list">'+q.groupSegments.map((p,i)=>'<li data-audio-part="'+i+'"><span class="part-number">'+(i+1)+'</span><div><b>'+esc(p.english||p.answers[0])+'</b><small>'+esc(p.prompt)+'</small></div></li>').join('')+'</ol><p class="fineprint">点击朗读将依次播放全部表达，默写也按以上顺序逐项进行。</p>';return '<h1 class="target-word">'+esc(q.answers[0])+'</h1>'+(q.phonetic?'<div class="phonetic"><span>英 '+esc(q.phonetic)+'</span>'+(q.phoneticSourceUrl?'<a target="_blank" rel="noreferrer" href="'+esc(q.phoneticSourceUrl)+'">音标来源</a>':'')+'</div>':q.mode==='word'?'<p class="fineprint phonetic-missing">此词的英式音标暂未核实</p>':'')+'<p class="target-meaning">'+esc(q.prompt)+'</p>';}
