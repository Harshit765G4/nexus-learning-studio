import seed from './data/seed.json';
import './styles.css';

const KEY='nexus-studio-v1';
const fresh=()=>({schemaVersion:1,subjects:seed.subjects,questions:seed.questions,attempts:{},flags:[],theme:'dark',timerMinutes:30});
let data;
let restoredTimer=null;
try {
  const saved=JSON.parse(localStorage.getItem(KEY)||'{}');
  data={...fresh(),attempts:saved.attempts||{},flags:saved.flags||[],theme:saved.theme==='light'?'light':'dark',timerMinutes:Number(saved.timerMinutes)||30};
  restoredTimer=saved.timer||null;
} catch { data=fresh(); }
// Subjects and question content are always loaded from the shipped source file.
// Browser-local storage is limited to each learner's personal preferences/progress.
let state={page:'dashboard',subjectId:'python',questionIndex:0,selected:null,checked:false,filters:{topic:'all',difficulty:'all',status:'all',search:''},shuffle:false,shuffleOrder:[],focus:false,timerSettingsOpen:false,timerInterval:null,timer:{durationSeconds:1800,remainingSeconds:1800,running:false,endAt:null}};
if(restoredTimer&&Number.isFinite(restoredTimer.durationSeconds)){const savedEndAt=Number(restoredTimer.endAt)||null;const expired=Boolean(restoredTimer.running&&savedEndAt&&savedEndAt<=Date.now());state.timer={durationSeconds:Math.max(60,Math.min(14400,restoredTimer.durationSeconds)),remainingSeconds:expired?0:Math.max(0,Number(restoredTimer.remainingSeconds)||0),running:Boolean(restoredTimer.running&&savedEndAt&&savedEndAt>Date.now()),endAt:expired?null:savedEndAt};}else{state.timer.durationSeconds=Math.max(60,Math.min(14400,(Number(data.timerMinutes)||30)*60));state.timer.remainingSeconds=state.timer.durationSeconds;}
const $=(s)=>document.querySelector(s);
const esc=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const save=()=>localStorage.setItem(KEY,JSON.stringify({schemaVersion:2,attempts:data.attempts,flags:data.flags,theme:data.theme,timerMinutes:data.timerMinutes,timer:state.timer}));
const subject=()=>data.subjects.find(s=>s.id===state.subjectId)||data.subjects[0];
const qs=()=>data.questions.filter(q=>q.subjectId===state.subjectId);
const status=q=>data.attempts[q.id] ? (data.attempts[q.id].correct?'correct':'incorrect') : 'unanswered';
function filtered(){
 let list=qs().filter(q=>{
   const statusMatch=state.filters.status==='all'||(state.filters.status==='flagged'?data.flags.includes(q.id):status(q)===state.filters.status);
   return (state.filters.topic==='all'||q.topic===state.filters.topic)&&(state.filters.difficulty==='all'||q.difficulty===state.filters.difficulty)&&statusMatch&&(!state.filters.search||`${q.question} ${q.code||''} ${(q.options||[]).join(' ')} ${q.topic} ${q.id}`.toLowerCase().includes(state.filters.search.toLowerCase()));
 });
 if(state.shuffle){
   const present=new Set(list.map(q=>q.id));
   const stable=state.shuffleOrder.filter(id=>present.has(id));
   const known=new Set(stable);
   list.filter(q=>!known.has(q.id)).forEach(q=>stable.push(q.id));
   state.shuffleOrder=stable;
   const position=new Map(stable.map((id,i)=>[id,i]));
   list.sort((a,b)=>position.get(a.id)-position.get(b.id));
 }
 return list;
}
function shuffleIds(items){
 const ids=items.map(q=>q.id);
 for(let i=ids.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
 state.shuffleOrder=ids;
}
function loadQuestionState(q){
 const attempt=q?data.attempts[q.id]:null;
 state.selected=attempt&&Number.isInteger(attempt.selected)?attempt.selected:null;
 state.checked=Boolean(attempt);
}
function stat(){
 const a=data.questions.filter(q=>data.attempts[q.id]),correct=a.filter(q=>data.attempts[q.id].correct).length;
 return {total:data.questions.length,attempted:a.length,correct,accuracy:a.length?Math.round(correct/a.length*100):0};
}
function icon(name){const paths={grid:'▦',layers:'◫',practice:'⌁',mock:'▤',bookmark:'◇',analytics:'▥',settings:'⚙',search:'⌕',bell:'♧',sun:'☼',moon:'◐',plus:'+',clock:'◷',shuffle:'⤨',flag:'⚑',chevron:'›',play:'▶',pause:'Ⅱ',focus:'⛶',home:'⌂'};return paths[name]||'•';}
function render(){
 const s=subject(),st=stat(),list=filtered();
 state.questionIndex=Math.min(state.questionIndex,Math.max(0,list.length-1));
 const q=list[state.questionIndex];
 $('#app').innerHTML=`<div class="shell ${state.focus?'is-focus':''}">
 <aside class="sidebar"><div class="brand"><div class="brand-mark">N</div><div><b>NEXUS</b><small>LEARNING STUDIO</small></div><button class="icon-btn mobile-close" id="closeNav">×</button></div>
 <div class="nav-label">WORKSPACE</div>
 ${[['dashboard','Dashboard'],['subjects','My Subjects'],['practice','Practice'],['mock','Timed Practice'],['bookmark','Bookmarks'],['analytics','Analytics']].map(([i,n])=>`<button class="nav-item ${state.page===i?'active':''}" data-page="${i}"><span>${icon(i)}</span>${n}</button>`).join('')}
 <div class="sidebar-bottom"><div class="nav-label">PREFERENCES</div><button class="nav-item" id="themeSide"><span>${icon('sun')}</span>Appearance <small>${data.theme}</small></button><div class="profile-mini"><div class="avatar">HG</div><div><b>My workspace</b><small>Local profile</small></div></div></div></aside>
 <main class="main"><header class="topbar"><button class="icon-btn menu-btn" id="menuBtn">☰</button><div class="crumb">Workspace <span>/</span> ${state.page==='practice'?esc(s.name)+' practice':state.page[0].toUpperCase()+state.page.slice(1)}</div><div class="top-actions"><label class="global-search">⌕ <input id="globalSearch" placeholder="Find a question..." value="${esc(state.filters.search)}"></label><button class="icon-btn" title="Toggle theme" id="themeBtn">${data.theme==='dark'?'☼':'◐'}</button><div class="avatar">HG</div></div></header>
 <div class="content">${state.page==='practice'?practiceView(s,list,q):state.page==='subjects'?subjectsView():state.page==='analytics'?analyticsView():state.page==='mock'?mockView():state.page==='bookmark'?bookmarksView():dashboardView(st)}</div>${state.timerSettingsOpen&&state.page==='practice'?timerSettingsView():''}</main>
 </div>`;
 bind(list,q);
}
function activityHeatmap(){
 const counts=new Map();
 const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 Object.values(data.attempts).forEach(a=>{if(!a.at)return;const day=dateKey(new Date(a.at));counts.set(day,(counts.get(day)||0)+1);});
 const windowDays=Array.from({length:84},(_,i)=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()-(83-i));return dateKey(d);});
 const max=Math.max(1,...windowDays.map(day=>counts.get(day)||0));
 return windowDays.map(key=>{const count=counts.get(key)||0;const level=count?Math.max(1,Math.ceil(count/max*4)):0;return `<i class="heat-cell level-${level}" title="${key}: ${count} attempt${count===1?'':'s'}"></i>`;}).join('');
}
function dashboardView(st){
 return `<div class="page-heading"><div><div class="eyebrow">YOUR LEARNING WORKSPACE</div><h1>Good to see you.</h1><p>Choose a subject and pick up where you left off.</p></div><button class="btn primary" id="startPractice">＋ Start practicing</button></div>
 <div class="stats-grid">${[['Questions solved',st.attempted,'Across all subjects'],['Accuracy',st.accuracy+'%','Based on checked answers'],['Available questions',data.questions.length,'Across '+data.subjects.length+' subjects'],['Subjects',data.subjects.length,'Your learning library']].map(([a,b,c])=>`<div class="stat-card"><span>${a}</span><strong>${b}</strong><small>${c}</small></div>`).join('')}</div>
 <div class="dashboard-grid"><section class="main-column"><div class="section-head"><div><h2>My subjects</h2><p>Browse the subjects available in this learning studio.</p></div></div>
 <div class="subject-list">${data.subjects.map(s=>{const n=data.questions.filter(q=>q.subjectId===s.id).length,a=data.questions.filter(q=>q.subjectId===s.id&&data.attempts[q.id]).length;return `<article class="subject-card"><div class="subject-icon" style="--accent:${s.accent}">${esc(s.icon||s.name.slice(0,2).toUpperCase())}</div><div class="subject-info"><div class="subject-title">${esc(s.name)}</div><p>${esc(s.description||'Custom learning subject')}</p><div class="progress-meta"><span>${a} of ${n} attempted</span><span>${n?Math.round(a/n*100):0}%</span></div><div class="progress"><i style="width:${n?100*a/n:0}%;--accent:${s.accent}"></i></div></div><button class="btn primary" data-open-subject="${s.id}">Open subject <span>→</span></button></article>`}).join('')}</div>
 <div class="section-head recent-head"><div><h2>Continue learning</h2><p>Jump back into a subject</p></div></div><div class="continue-grid">${data.subjects.slice(0,3).map(s=>`<button class="continue-card" data-open-subject="${s.id}"><span class="dot" style="--accent:${s.accent}"></span><b>${esc(s.name)}</b><small>${data.questions.filter(q=>q.subjectId===s.id).length} questions available</small><span class="continue-arrow">↗</span></button>`).join('')}</div></section>
 <aside class="right-rail"><section class="rail-card notifications"><div class="rail-title">Notifications <span class="muted-pill">0 new</span></div><div class="empty-state"><div class="empty-icon">♧</div><b>You're all caught up</b><p>New learning updates will appear here.</p></div></section><section class="rail-card"><div class="rail-title">Learning activity</div><p class="rail-sub">Your question attempts across subjects</p><div class="heatmap">${activityHeatmap()}</div><div class="heat-legend"><span>Less</span><i></i><i></i><i></i><i></i><span>More</span></div><p class="rail-foot">Activity is recorded as you practise.</p></section><section class="rail-card quick-actions"><div class="rail-title">Quick actions</div><button id="exportQ">⇩ Export my progress</button><p class="rail-foot">Subjects and question banks are maintained by the platform owner.</p></section></aside></div>`;
}
function subjectsView(){return `<div class="page-heading"><div><div class="eyebrow">YOUR LIBRARY</div><h1>My Subjects</h1><p>Browse the subjects published by the platform owner.</p></div></div><div class="subject-list">${data.subjects.map(s=>`<article class="subject-card"><div class="subject-icon" style="--accent:${s.accent}">${esc(s.icon||'SB')}</div><div class="subject-info"><div class="subject-title">${esc(s.name)}</div><p>${esc(s.description||'')}</p><div class="progress-meta"><span>${data.questions.filter(q=>q.subjectId===s.id).length} questions</span><span>${data.questions.filter(q=>q.subjectId===s.id&&data.attempts[q.id]).length} attempted</span></div></div><button class="btn primary" data-open-subject="${s.id}">Practice →</button></article>`).join('')}</div>`}
function practiceView(s,list,q){
 const topics=[...new Set(qs().map(q=>q.topic))].sort();
 return `<div class="page-heading practice-heading"><div><div class="eyebrow">${esc(s.name.toUpperCase())} / PRACTICE</div><h1>${esc(s.name)} practice</h1><p>Filter your questions, practise at your pace and review every answer.</p></div><div class="heading-tools"><button class="btn subtle" id="shuffleBtn">${icon('shuffle')} Shuffle ${state.shuffle?'On':'Off'}</button><button class="btn subtle" id="timerToggle">◷ <span id="timerDisplay">${fmt(timerRemaining())}</span> ${state.timer.running?'Pause':'Start timer'}</button><button class="btn subtle timer-settings-trigger" id="timerSettingsBtn" title="Timer settings">⚙</button><button class="btn subtle timer-settings-trigger" id="timerResetBtn" title="Reset timer">↺</button><button class="btn subtle" id="focusBtn">${icon('focus')} ${state.focus?'Exit focus':'Focus mode'}</button></div></div>
 <div class="filter-bar"><label>Topic<select id="topicFilter"><option value="all">All topics</option>${topics.map(t=>`<option ${state.filters.topic===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label><label>Difficulty<select id="difficultyFilter"><option value="all">All difficulties</option>${['Basic','Medium','Hard','Expert'].map(t=>`<option ${state.filters.difficulty===t?'selected':''}>${t}</option>`).join('')}</select></label><label>Status<select id="statusFilter"><option value="all">All statuses</option>${[['unanswered','Unanswered'],['correct','Correct'],['incorrect','Incorrect'],['flagged','Flagged']].map(([v,t])=>`<option value="${v}" ${state.filters.status===v?'selected':''}>${t}</option>`).join('')}</select></label><label class="filter-search">Find question<input id="questionSearch" placeholder="Search topic, text or ID..." value="${esc(state.filters.search)}"></label><button class="btn subtle reset-filters" id="resetFilters">Reset</button></div>
 <div class="practice-layout"><aside class="question-rail"><div class="rail-head"><b>Question navigator</b><span>${list.length} questions</span></div><div class="question-grid">${list.map((item,i)=>`<button class="q-number ${i===state.questionIndex?'current':''} ${status(item)} ${data.flags.includes(item.id)?'flagged':''}" data-q-index="${i}" title="${esc(item.id)}">${i+1}</button>`).join('')||'<p class="muted">No questions match these filters.</p>'}</div><div class="navigator-legend"><span><i class="unanswered"></i>New</span><span><i class="correct"></i>Correct</span><span><i class="incorrect"></i>Incorrect</span><span><i class="flag"></i>Flagged</span></div></aside>
 <section class="question-panel">${q?`<div class="question-top"><div><span class="question-count">QUESTION ${state.questionIndex+1} <span>/ ${list.length}</span></span><div class="question-tags"><span class="tag">${esc(q.topic)}</span><span class="tag difficulty-${q.difficulty.toLowerCase()}">${esc(q.difficulty)}</span><span class="tag">${esc(q.type)}</span></div></div><button class="flag-btn ${data.flags.includes(q.id)?'on':''}" id="flagBtn">${icon('flag')} ${data.flags.includes(q.id)?'Flagged':'Flag for review'}</button></div><div class="question-body"><h2>${esc(q.question).replace(/\n/g,'<br>')}</h2>${q.code?`<pre>${esc(q.code)}</pre>`:''}<div class="answer-options">${q.options.map((o,i)=>`<button class="answer-option ${state.selected===i?'selected':''} ${state.checked&&i===q.correctAnswer?'is-correct':''} ${state.checked&&state.selected===i&&i!==q.correctAnswer?'is-wrong':''}" data-option="${i}" ${state.checked?'disabled':''}><span class="option-letter">${'ABCD'[i]}</span><span>${esc(o)}</span>${state.checked&&i===q.correctAnswer?'<b class="option-result">✓</b>':''}</button>`).join('')}</div>${state.checked?`<div class="explanation ${state.selected===q.correctAnswer?'good':'bad'}"><b>${state.selected===q.correctAnswer?'Correct answer':'Not quite — review this concept'}</b><p>${esc(q.explanation)}</p></div>`:''}</div><div class="question-footer"><button class="btn subtle" id="prevQ" ${state.questionIndex===0?'disabled':''}>← Previous</button><div class="answer-actions">${state.checked?'<button class="btn subtle" id="retryQ">Try again</button>':`<button class="btn primary" id="checkAnswer" ${state.selected===null?'disabled':''}>Check answer</button>`}</div><button class="btn subtle" id="nextQ">Next →</button></div>`:`<div class="empty-state"><div class="empty-icon">⌕</div><b>No questions found</b><p>Try changing your filters. New questions are published by the platform owner.</p></div>`}</section></div>`;
}
function timerSettingsView(){
 return `<div class="modal-backdrop" id="timerBackdrop"><section class="timer-modal" role="dialog" aria-modal="true" aria-labelledby="timerModalTitle"><div class="modal-heading"><div><div class="eyebrow">PRACTICE SETTINGS</div><h2 id="timerModalTitle">Set practice timer</h2></div><button class="icon-btn" id="closeTimerSettings" aria-label="Close">×</button></div><p>Choose how long you want your practice session to run.</p><label class="timer-input-label">Duration in minutes<input id="timerMinutesInput" type="number" min="1" max="240" value="${Math.round(state.timer.durationSeconds/60)}"></label><div class="modal-actions"><button class="btn subtle" id="cancelTimerSettings">Cancel</button><button class="btn primary" id="saveTimerSettings">Save timer</button></div></section></div>`;
}
function analyticsView(){const rows=data.subjects.map(s=>{const all=qsFor(s.id),done=all.filter(q=>data.attempts[q.id]),right=done.filter(q=>data.attempts[q.id].correct).length;return `<div class="analytics-row"><b>${esc(s.name)}</b><span>${done.length}/${all.length} attempted</span><strong>${done.length?Math.round(right/done.length*100):0}%</strong></div>`}).join('');return `<div class="page-heading"><div><div class="eyebrow">YOUR PROGRESS</div><h1>Analytics</h1><p>Understand your practice progress by subject.</p></div></div><section class="panel"><h2>Subject performance</h2>${rows}</section>`}
function qsFor(id){return data.questions.filter(q=>q.subjectId===id)}
function mockView(){return `<div class="page-heading"><div><div class="eyebrow">ASSESSMENT</div><h1>Timed practice</h1><p>Choose a subject and set a countdown for a focused practice session.</p></div></div><section class="panel mock-panel"><div class="subject-icon">⏱</div><h2>Timed practice session</h2><p>Choose a subject, set a duration, then start a focused session.</p><label>Subject<select id="mockSubject">${data.subjects.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label><label>Duration (minutes)<input id="mockDuration" type="number" min="1" max="240" value="${data.timerMinutes}"></label><button class="btn primary" id="startMock">Start timed practice →</button></section>`}
function bookmarksView(){const marked=data.questions.filter(q=>data.flags.includes(q.id));return `<div class="page-heading"><div><div class="eyebrow">SAVED FOR LATER</div><h1>Bookmarks & review</h1><p>Questions you flagged while practising.</p></div></div>${marked.length?`<div class="subject-list">${marked.map(q=>`<article class="subject-card"><div class="subject-info"><div class="subject-title">${esc(q.subjectId)} · ${esc(q.id)}</div><p>${esc(q.question)}</p><small>${esc(q.topic)} · ${esc(q.difficulty)}</small></div><button class="btn subtle" data-review="${q.id}">Review</button></article>`).join('')}</div>`:'<section class="panel empty-state"><div class="empty-icon">◇</div><b>No bookmarked questions yet</b><p>Flag questions during practice to collect them here.</p></section>'}`}
function bind(list,q){
 document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{state.page=b.dataset.page;state.focus=false;if(state.page==='practice')loadQuestionState(filtered()[state.questionIndex]||filtered()[0]);render()});
 document.querySelectorAll('[data-open-subject]').forEach(b=>b.onclick=()=>{state.subjectId=b.dataset.openSubject;state.page='practice';state.questionIndex=0;state.filters={topic:'all',difficulty:'all',status:'all',search:''};loadQuestionState(filtered()[0]);render()});
 $('#themeBtn')?.addEventListener('click',toggleTheme);$('#themeSide')?.addEventListener('click',toggleTheme);
 $('#menuBtn')?.addEventListener('click',()=>$('.sidebar').classList.toggle('open'));$('#closeNav')?.addEventListener('click',()=>$('.sidebar').classList.remove('open'));
 $('#startPractice')?.addEventListener('click',()=>{state.page='practice';loadQuestionState(filtered()[0]);render()});
 $('#exportQ')?.addEventListener('click',exportProgress);
 $('#shuffleBtn')?.addEventListener('click',()=>{state.shuffle=!state.shuffle;state.questionIndex=0;if(state.shuffle)shuffleIds(qs());else state.shuffleOrder=[];loadQuestionState(filtered()[0]);render()});
 $('#focusBtn')?.addEventListener('click',()=>{state.focus=!state.focus;render()});
 $('#timerToggle')?.addEventListener('click',toggleTimer);
 $('#timerResetBtn')?.addEventListener('click',()=>{clearInterval(state.timerInterval);state.timer.running=false;state.timer.endAt=null;state.timer.remainingSeconds=state.timer.durationSeconds;save();render()});
 $('#timerSettingsBtn')?.addEventListener('click',()=>{state.timerSettingsOpen=true;render()});
 $('#closeTimerSettings')?.addEventListener('click',()=>{state.timerSettingsOpen=false;render()});
 $('#cancelTimerSettings')?.addEventListener('click',()=>{state.timerSettingsOpen=false;render()});
 $('#timerBackdrop')?.addEventListener('click',e=>{if(e.target.id==='timerBackdrop'){state.timerSettingsOpen=false;render()}});
 $('#saveTimerSettings')?.addEventListener('click',()=>{const minutes=Number($('#timerMinutesInput')?.value);if(!Number.isFinite(minutes)||minutes<1||minutes>240){alert('Choose a duration between 1 and 240 minutes.');return;}clearInterval(state.timerInterval);state.timer.running=false;state.timer.endAt=null;state.timer.durationSeconds=Math.round(minutes*60);state.timer.remainingSeconds=state.timer.durationSeconds;data.timerMinutes=minutes;state.timerSettingsOpen=false;save();render()});
 $('#topicFilter')?.addEventListener('change',e=>{state.filters.topic=e.target.value;state.questionIndex=0;loadQuestionState(filtered()[0]);render()});
 $('#difficultyFilter')?.addEventListener('change',e=>{state.filters.difficulty=e.target.value;state.questionIndex=0;loadQuestionState(filtered()[0]);render()});
 $('#statusFilter')?.addEventListener('change',e=>{state.filters.status=e.target.value;state.questionIndex=0;loadQuestionState(filtered()[0]);render()});
 $('#questionSearch')?.addEventListener('input',e=>{const value=e.target.value;const position=e.target.selectionStart;state.filters.search=value;state.questionIndex=0;loadQuestionState(filtered()[0]);render();const next=$('#questionSearch');next?.focus();next?.setSelectionRange(position,position)});
 $('#globalSearch')?.addEventListener('keydown',e=>{if(e.key==='Enter'){state.page='practice';state.filters.search=e.target.value;state.questionIndex=0;loadQuestionState(filtered()[0]);render()}});
 $('#resetFilters')?.addEventListener('click',()=>{state.filters={topic:'all',difficulty:'all',status:'all',search:''};state.questionIndex=0;loadQuestionState(filtered()[0]);render()});
 document.querySelectorAll('[data-q-index]').forEach(b=>b.onclick=()=>{state.questionIndex=+b.dataset.qIndex;loadQuestionState(list[state.questionIndex]);render()});
 document.querySelectorAll('[data-option]').forEach(b=>b.onclick=()=>{state.selected=+b.dataset.option;render()});
 $('#checkAnswer')?.addEventListener('click',()=>{if(!q||state.selected===null)return;data.attempts[q.id]={selected:state.selected,correct:state.selected===q.correctAnswer,at:new Date().toISOString()};const nextList=filtered();const sameQuestionIndex=nextList.findIndex(item=>item.id===q.id);if(sameQuestionIndex>=0){state.questionIndex=sameQuestionIndex;state.selected=data.attempts[q.id].selected;state.checked=true;}else{state.questionIndex=Math.min(state.questionIndex,Math.max(0,nextList.length-1));loadQuestionState(nextList[state.questionIndex]);}save();render()});
 $('#retryQ')?.addEventListener('click',()=>{if(q)delete data.attempts[q.id];state.selected=null;state.checked=false;save();render()});
 $('#prevQ')?.addEventListener('click',()=>{state.questionIndex=Math.max(0,state.questionIndex-1);loadQuestionState(list[state.questionIndex]);render()});
 $('#nextQ')?.addEventListener('click',()=>{state.questionIndex=Math.min(list.length-1,state.questionIndex+1);loadQuestionState(list[state.questionIndex]);render()});
 $('#flagBtn')?.addEventListener('click',()=>{if(data.flags.includes(q.id))data.flags=data.flags.filter(x=>x!==q.id);else data.flags.push(q.id);const nextList=filtered();state.questionIndex=Math.min(state.questionIndex,Math.max(0,nextList.length-1));loadQuestionState(nextList[state.questionIndex]);save();render()});
 $('#startMock')?.addEventListener('click',()=>{const id=$('#mockSubject').value;state.subjectId=id;const minutes=Math.max(1,Math.min(240,+$('#mockDuration').value||30));state.timer.durationSeconds=minutes*60;state.timer.remainingSeconds=minutes*60;data.timerMinutes=minutes;state.timer.endAt=Date.now()+minutes*60000;state.timer.running=true;state.page='practice';state.filters={topic:'all',difficulty:'all',status:'all',search:''};state.questionIndex=0;state.shuffle=false;state.shuffleOrder=[];loadQuestionState(filtered()[0]);save();render();startTimer()});
 document.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>{const found=data.questions.find(q=>q.id===b.dataset.review);if(found){state.subjectId=found.subjectId;state.page='practice';state.filters={topic:'all',difficulty:'all',status:'all',search:found.id};state.questionIndex=0;loadQuestionState(filtered()[0]);render()}});
}
function toggleTheme(){data.theme=data.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=data.theme;save();render()}
function exportProgress(){
 const backup={schemaVersion:1,attempts:data.attempts,flags:data.flags,theme:data.theme,timerMinutes:data.timerMinutes,exportedAt:new Date().toISOString()};
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='nexus-progress-backup.json';a.click();URL.revokeObjectURL(a.href);
}
function timerRemaining(){
 if(state.timer.running&&state.timer.endAt){return Math.max(0,Math.ceil((state.timer.endAt-Date.now())/1000));}
 return Math.max(0,state.timer.remainingSeconds||0);
}
function toggleTimer(){
 if(state.timer.running){state.timer.remainingSeconds=timerRemaining();state.timer.running=false;state.timer.endAt=null;clearInterval(state.timerInterval);}
 else{if(timerRemaining()<=0)state.timer.remainingSeconds=state.timer.durationSeconds;state.timer.endAt=Date.now()+state.timer.remainingSeconds*1000;state.timer.running=true;startTimer();}
 save();render();
}
function startTimer(){
 clearInterval(state.timerInterval);
 state.timerInterval=setInterval(()=>{
   const remaining=timerRemaining();
   const el=$('#timerDisplay');if(el)el.textContent=fmt(remaining);
   if(remaining<=0){state.timer.remainingSeconds=0;state.timer.running=false;state.timer.endAt=null;clearInterval(state.timerInterval);save();const btn=$('#timerToggle');if(btn)btn.innerHTML=`◷ <span id=\"timerDisplay\">00:00</span> Start timer`;alert('Your practice timer has finished.');}
 },250);
}
function fmt(sec){return `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`}
document.addEventListener('keydown',e=>{
 const target=e.target;const typing=target&&(target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(target.tagName));if(typing||state.page!=='practice')return;
 const list=filtered();const q=list[state.questionIndex];
 if(e.key>='1'&&e.key<='4'&&!state.checked&&q){state.selected=Number(e.key)-1;render();}
 else if(e.key==='ArrowRight'&&list.length){e.preventDefault();state.questionIndex=Math.min(list.length-1,state.questionIndex+1);loadQuestionState(list[state.questionIndex]);render();}
 else if(e.key==='ArrowLeft'&&list.length){e.preventDefault();state.questionIndex=Math.max(0,state.questionIndex-1);loadQuestionState(list[state.questionIndex]);render();}
 else if(e.key.toLowerCase()==='f'){e.preventDefault();state.focus=!state.focus;render();}
});
document.documentElement.dataset.theme=data.theme;render();if(state.timer.running){if(timerRemaining()<=0){state.timer.running=false;state.timer.endAt=null;state.timer.remainingSeconds=0;save();}else startTimer();}

