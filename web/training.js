import {$,app,api,actions,btn,link,primary,icon,tile,badge,esc,dialog,closeAll,formDialog,confirmAction,notice,head,field,area,table,empty,toast,fail} from './ui.js'
const call=(op,data)=>api('training/'+op,data)
const pad=n=>String(n).padStart(2,'0')
const time=n=>pad(Math.floor(n/60))+':'+pad(n%60)
const type=i=>i<10?'单选题':i<15?'判断题':'情景应用题'
const textAnswers=i=>i<10?'ABCD':['对','错']
const statusLabel=c=>({published:'已发布',draft:'草稿',archived:'已归档',scheduled:'待生效',expired:'已过期'}[c.availability||c.publishStatus]||'已发布')
const subitems=[['learn','课程学习','BookOpen'],['exams','四科考试','ClipboardList'],['resources','学习资料','FolderOpen'],['people','学习进度','UsersRound'],['requirements','必学设置','ShieldCheck'],['reports','必学回传','Inbox'],['grading','阅卷中心','PencilLine']]
let tab='learn',n=1,query='',group=-1,user='',school=null
const course=()=>school.courses.find(c=>c.n===n)
const done=c=>school.me.done.includes(c.n)
const summary=()=>school.me.done.length+' / '+school.courses.length
export async function loadTraining(){
 await saving
 const previous=user
 user=app.home.user.id
 if(user!==previous){tab='learn';query='';n=0;group=-1}
 try{
   school=await call('catalog')
   if(!n||!course())n=school.me.last
   if(group<0)group=course().g
   if(!school.canGrade&&['people','grading'].includes(tab))tab='learn'
 }catch(err){
   school=null
   if(err.status!==404)throw err
 }
}
export function training(){
 if(!school)return empty('培训中心','请使用公司电脑端的正式站点，当前开发副本不含内部培训资料。')
 const todo=(school.attempts||[]).filter(a=>a.total==null&&a.student!==app.home.user.id).length
 const secs=school.courses.reduce((s,c)=>s+c.sec,0)
 return `${school.requiredCourses?.length?notice('有 '+school.requiredCourses.length+' 个更新章节需要完整观看。看完后系统会自动回传给培训管理员，并记录知悉时间。','orange'):''}<section class="schooltop row"><div><h1>王牌军精英培训</h1><p>${school.groups.length} 个专题 · ${school.courses.length} 节课 · ${Math.floor(secs/3600)} 小时 ${Math.round(secs%3600/60)} 分钟</p><small>最近学习 ${esc(school.me.lastTitle||'尚未开始')} · ${esc(school.me.updated||'尚未学习')}</small></div><div class="myprogress"><div class="row"><span>我的学习进度</span><b id="completed">${summary()}</b></div><progress id="courseprogress" max="${school.courses.length}" value="${school.me.done.length}"></progress></div></section>
 <div class="schoolnav tabs">${subitems.filter(([id])=>school.canGrade||!['people','requirements','reports','grading'].includes(id)).map(([id,t,ic])=>btn('schoolTab',t+(id==='grading'&&todo?' ('+todo+')':''),ic,id===tab?'active':'',id)).join('')}</div>
 <section id="training">${({learn:player,exams:exams,resources,people,requirements,reports,grading})[tab]()}</section>`
}
async function reload(){
 await loadTraining()
 if(app.page!=='training')return
 $('main').innerHTML=training()
 bindTraining()
}
actions.schoolTab=async id=>{
 tab=id
 await reload()
}
function courses(){
 const q=query.trim().toLowerCase()
 return school.groups.map((name,g)=>{
   const all=school.courses.filter(c=>c.g===g),selected=all.filter(c=>[c.title,c.changeNote||'',name,pad(c.n),...c.topics.map(m=>m[1])].join(' ').toLowerCase().includes(q))
   if(!selected.length)return ''
   const active=g===group||q
   return `<button class="row topic" data-act="topic" data-id="${g}"><b>${name}</b><small>${all.filter(done).length}/${all.length}</small>${icon(active?'ChevronUp':'ChevronDown',16)}</button>${active?selected.map(c=>`<button class="lesson ${c.n===n?'playing':''}" data-act="lesson" data-id="${c.n}"><span>${done(c)?icon('CircleCheck',16):pad(c.n)}</span><span>${esc(c.title)}</span><small>${esc(c.length||'')} · ${esc(c.version||'1.0.0')} · ${statusLabel(c)}</small></button>`).join(''):''}`
 }).join('')||empty('未找到课程')
}
function player(){
 const c=course()
 const lifecycle=c.availability==='expired'?notice('本课有效期已结束，请以最新月度活动课为准。','orange'):c.availability==='scheduled'?notice('本课尚未到生效日期，当前内容仅供预览。','orange'):c.publishStatus==='draft'?notice('本课处于草稿状态，请以正式发布内容为准。','orange'):school.requiredCourses?.some(x=>x.n===c.n)?notice('本章节为必学更新，必须完整观看到结尾，系统才会回传知悉结果。','orange'):''
 return `<div class="studygrid"><div class="stack"><section class="box viewer"><div id="moviebox" class="moviebox"><video id="movie" aria-label="培训课程视频" controls playsinline controlslist="nodownload" preload="none" poster="/study/${pad(n)}.jpg" data-src="/study/${pad(n)}.mp4"></video><button class="movieplay" data-act="playMovie" type="button" aria-label="播放培训课程">${icon('Play',20)}<span>播放课程</span></button><span class="movieloading" aria-live="polite">点击播放后加载视频</span></div>
 <div class="item"><div class="row"><div class="learnname"><small>第 ${pad(c.n)} 课 · ${school.groups[c.g]} · ${esc(c.variant)} · ${esc(c.version||'1.0.0')} · 更新 ${esc(c.updatedAt||'—')}</small><h2>${esc(c.title)}</h2></div><div class="actions">${btn('complete',done(c)?'已学完':'标记学完',done(c)?'CircleCheck':'Check',done(c)?'btn':'btn primary')}${n<school.courses.length?btn('lesson','下一节','ArrowRight','btn',n+1):''}</div></div>
 <p>${esc(c.summary)}</p><p class="hint">${esc(c.changeNote||'')}</p>${lifecycle}<div class="taskhint">${icon('ClipboardCheck',18)}<b>课后练习</b><span>${esc(c.task)}</span></div>
 ${[20,21].includes(n)?notice('本课激励和薪资为内部培训案例，实际结算请核对最新正式文件。','orange'):''}
 <div id="movieerror" class="error"></div></div></section>
 <section class="box item"><h2>课程片段</h2><div class="actions wrap">${c.topics.map(([s,t])=>btn('seek','<span>'+time(s)+'</span>'+esc(t),'','chapter',s)).join('')}</div></section></div>
 <section class="box directory"><div class="item"><h2>课程目录</h2><label class="with">${icon('Search',17)}<input id="coursequery" value="${esc(query)}" placeholder="搜索课程或片段" aria-label="搜索培训课程"></label></div><div id="courses">${courses()}</div></section></div>`
}
function drawCourses(scroll=false){
 if(!$('#courses'))return
 const pos=$('#courses').scrollTop
 $('#courses').innerHTML=courses()
 $('#courses').scrollTop=pos
 if(scroll)ensureVisible()
}
function ensureVisible(){
 const c=$('#courses'),el=$('.lesson.playing')
 if(c&&el){
   const a=c.getBoundingClientRect(),r=el.getBoundingClientRect()
   if(r.bottom>a.bottom||r.top<a.top)c.scrollTop+=r.top-a.top-64
 }
}
function updateProgress(){
 if(!$('#completed'))return
 $('#completed').textContent=summary()
 $('#courseprogress').value=school.me.done.length
 drawCourses()
 const item=course(),button=$('[data-act=complete]')
 if(button)button.outerHTML=btn('complete',done(item)?'已学完':'标记学完',done(item)?'CircleCheck':'Check',done(item)?'btn':'btn primary')
}
let saving=Promise.resolve()
function watch(c,seconds,complete){
 const s=school
 const pos=Math.max(0,Math.floor(seconds||0))
 s.me.positions[c.n]=pos
 saving=saving.catch(()=>{}).then(()=>call('watch',{n:c.n,seconds:pos,done:complete})).then(res=>{
   s.me.done=res.done
   if(school===s&&complete!==undefined)updateProgress()
 }).catch(fail)
}
export function bindTraining(){
 const movie=$('#movie'),moviebox=$('#moviebox')
 if(!movie||!school)return
 const c=course(),position=school.me.positions[n]||0
 let last=position,seek=null,finished=false
 let loadPromise=null
 const loading=$('.movieloading',moviebox)
 const setLoading=(text,visible=true)=>{
   if(loading)loading.textContent=text
   moviebox.classList.toggle('loading',visible)
 }
 const loadMovie=()=>{
   if(movie.getAttribute('src'))return Promise.resolve()
   if(loadPromise)return loadPromise
   setLoading('正在加载视频…',true)
   loadPromise=new Promise((resolve,reject)=>{
     const ready=()=>resolve()
     const failed=()=>reject(new Error('视频加载失败，请点击播放重试'))
     movie.addEventListener('loadedmetadata',ready,{once:true})
     movie.addEventListener('error',failed,{once:true})
     movie.src=movie.dataset.src
     movie.load()
   }).then(()=>{setLoading('',false)}).catch(err=>{loadPromise=null;setLoading('视频加载失败，请再次点击播放',true);throw err})
   return loadPromise
 }
 const syncMovieState=()=>{
   if(!moviebox)return
   moviebox.classList.toggle('playing',!movie.paused&&!movie.ended)
   moviebox.classList.toggle('ready',movie.readyState>=2)
 }
 $('#coursequery').oninput=e=>{query=e.target.value;drawCourses()}
 ensureVisible();syncMovieState()
 movie.onloadedmetadata=()=>{
   const v=seek??(position>5&&position<c.sec-3?position:0)
   if(v)movie.currentTime=v
   syncMovieState()
 }
 movie.oncanplay=()=>{setLoading('',false);syncMovieState()}
 movie.onplaying=()=>{finished=false;syncMovieState();watch(c,movie.currentTime)}
 movie.ontimeupdate=()=>{
   syncMovieState()
   if(Math.abs(movie.currentTime-last)>=20){
     last=movie.currentTime;watch(c,last)
   }
 }
 movie.onpause=()=>{syncMovieState();if(!movie.ended&&movie.currentTime>0&&movie.isConnected)watch(c,movie.currentTime)}
 movie.onended=()=>{finished=true;syncMovieState();watch(c,0,true);toast('已完成本节课程')}
 movie.onerror=()=>{syncMovieState();if(movie.isConnected)$('#movieerror').textContent='未能播放，请刷新页面重新加载或检查登录状态。'}
 actions.playMovie=()=>loadMovie().then(()=>movie.play()).catch(fail)
 actions.seek=id=>{seek=Number(id);loadMovie().then(()=>{movie.currentTime=seek;return movie.play()}).catch(fail)}
 actions.complete=()=>watch(c,finished?0:movie.currentTime,!done(c))
}
actions.lesson=id=>{
 const prev=$('#movie')
 if(prev?.currentTime&&!prev.ended)watch(course(),prev.currentTime)
 n=Number(id);group=course().g
 $('#training').innerHTML=player();bindTraining()
}
actions.topic=id=>{group=group===Number(id)?-2:Number(id);drawCourses()}
const filelink=(file,title='查看 PDF')=>`<a href="/study/${file}" class="link" rel="noopener noreferrer" target="_blank">${title}${icon('ArrowUpRight',15)}</a>`
function resources(){
 return '<div class="grid">'+school.files.slice().reverse().map(f=>`<section class="box item">${tile(f.exam?'ClipboardList':'FileText',f.exam?'purple':'blue')}<h2>${esc(f.title)}</h2><div>${filelink(f.name)}</div></section>`).join('')+'</div>'
}
function exams(){
 return `<div class="examcards">${school.exams.map((ex,i)=>{
  const a=school.mine.find(x=>x.exam===i)
  return `<section class="box item"><div class="row">${tile(['BookOpen','IdCard','ScanLine','CircleCheck'][i],['blue','teal','purple','orange'][i])}${!a?badge(school.me.drafts[i]?'草稿':'未答题'):badge(a.total==null?'待阅卷':a.total+' 分',a.total==null?'orange':'teal')}</div><h2>${esc(ex.title)}</h2><small>17 题 · 满分 100 分 · 建议 35 分钟</small><p>${esc(ex.scope)}</p><div class="row">${a&&a.total==null?btn('paper','我的答卷','FileText','btn',a.id):primary('take',school.me.drafts[i]?'继续答题':a?'再次练习':'开始答题','PencilLine',i)}${filelink('doc'+i+'.pdf','试卷')}</div></section>`
 }).join('')}</div><section class="box attempts">${head('我的答卷')}${attemptTable(school.mine,false)}</section>`
}
const attemptTable=(rows,staff)=>!rows.length?empty('暂无答卷'):table([...(staff?['员工']:[]),'科目','交卷时间','客观题 / 60','情景题 / 40','总分','操作'],rows.map(a=>[...(staff?[esc(a.name)]:[]),esc(school.exams[a.exam].title),a.time,a.score,a.total==null?'—':a.total-a.score,a.total==null?badge('待阅卷','orange'):badge(a.total+' 分','teal'),link('paper',staff&&a.total==null&&a.student!==user?'阅卷':'查看',a.id)]))
function people(){
 return `<section class="box">${head('学员进度','<small>必学章节、完成时间和回传记录会显示在这里</small>')}${table(['员工','工号','已学课程','待完成必学',...school.exams.map(e=>esc(e.title)),'最近学习'],school.people.map(p=>[esc(p.name),esc(p.no||'—'),link('learned',p.done+' / '+school.courses.length+'（'+p.progressPercent+'%）',p.id),p.required?badge(p.required+' 节待完成','orange'):badge('已完成','teal'),...school.exams.map((_,i)=>{
  const a=school.attempts.find(v=>v.student===p.id&&v.exam===i)
  return a?link('paper',a.total==null?'待阅卷':a.total+' 分',a.id):'—'
 }),p.lastTitle?esc(p.lastTitle)+' · '+(p.updated||'未开始'):(p.updated||'未开始')]))}</section>`
}
function requirements(){
 const names=new Map((school.reviewers||[]).map(x=>[x.id,x.name]))
 return `<section class="box">${head('必学设置','<small>课程版本更新后，已设置的必学章节会自动要求员工重新观看</small>')}${table(['课程','内容版本','必学','回传管理员','操作'],school.courses.map(c=>{const r=school.requirements?.[c.n],ids=r?.reviewerIds||[];return [pad(c.n)+' '+esc(c.title),esc(c.version||'—'),r?.mandatory?badge('必学','orange'):'未设置',ids.map(id=>esc(names.get(id)||id)).join('、')||'—',btn('editRequirement','设置', 'Settings','btn',''+c.n)]}))}</section>`
}
function reports(){
 const names=new Map((school.reviewers||[]).map(x=>[x.id,x.name]))
 const rows=(school.reports||[]).map(r=>[esc(r.studentName),pad(r.course)+' '+esc(r.title),esc(r.version||'—'),esc(r.completedAt),r.reviewerIds?.map(id=>esc(names.get(id)||id)).join('、')||'—',r.status==='已查看'?badge('已查看','teal'):badge('待查看','orange'),r.status==='已查看'?'—':btn('reportRead','标记已查看','Check','btn',r.id)])
 return `<section class="box">${head('必学回传记录','<small>员工完整观看后自动回传给指定管理员</small>')}${table(['员工','章节','版本','完成时间','回传管理员','状态','操作'],rows)}</section>`
}
actions.reportRead=async id=>{await call('reportRead',{id});await reload();toast('已标记为已查看')}
actions.editRequirement=id=>{
 const c=school.courses.find(x=>x.n===Number(id)),r=school.requirements?.[c.n],selected=new Set(r?.reviewerIds||[])
 const checks=(school.reviewers||[]).map(x=>`<label class="checkrow"><input type="checkbox" name="reviewer" value="${esc(x.id)}" ${selected.has(x.id)?'checked':''}>${esc(x.name)}${x.no?' · '+esc(x.no):''}</label>`).join('')||'<p class="muted">暂无可指定的培训管理员</p>'
 const d=formDialog('设置必学章节',notice('勾选必学后，员工必须完整播放到结尾。完成结果会回传给勾选的管理员。')+`<p><b>${pad(c.n)}　${esc(c.title)}</b> · 版本 ${esc(c.version)}</p><label class="checkrow"><input type="checkbox" name="mandatory" ${r?.mandatory?'checked':''}>设为必学章节</label><h3>回传管理员</h3>${checks}`,'保存设置',async b=>{const reviewerIds=[...d.querySelectorAll('input[name=reviewer]:checked')].map(x=>x.value);await call('requirement',{n:c.n,mandatory:!!b.mandatory,reviewerIds});closeAll();await reload();toast('必学设置已保存')})
}
actions.learned=id=>{
 const p=school.people.find(p=>p.id===id)
 const rows=(p.progress||[]).filter(x=>x.done||x.seconds>0).map(x=>{const c=school.courses.find(c=>c.n===x.n);return `<div class="row entry">${pad(c.n)}　${esc(c.title)}${x.done?badge('已完成','teal'):`<small>已学习 ${time(x.seconds)}</small>`}</div>`}).join('')
 dialog(esc(p.name)+' · 学习详情',rows||empty('暂无学习记录'))
}
function grading(){
 return `<section class="box">${head('阅卷中心','<small>客观题自动计分，情景题按评分细则评阅。本人不能批阅自己的答卷。</small>')}${attemptTable([...school.attempts].sort((a,b)=>Number(a.total!=null)-Number(b.total!=null)),true)}</section>`
}
function question(row,i,value){
 const [title,options,note]=row
 return `<section class="question" id="question${i}"><b>${i+1}. ${esc(title)}</b><small>${type(i)} · ${options?4:20} 分</small>${options?'<div class="choices">'+options.map((x,j)=>`<label><input type="radio" name="q${i}" value="${textAnswers(i)[j]}" ${value===textAnswers(i)[j]?'checked':''}>${i<10?textAnswers(i)[j]+'. ':''}${esc(x)}</label>`).join('')+'</div>':'<p>'+esc(note)+'</p>'+area('q'+i,'请分点写出你的做法',value,1200,false)}</section>`
}
actions.take=id=>{
 const exam=Number(id),x=school.exams[exam],draft=school.me.drafts[exam]||[]
 const d=dialog(esc(x.title)+' · 考试',notice('单选 40 分，判断 20 分，情景题 40 分。答题内容自动暂存，请完成 17 题后交卷。')+
  '<form id="answers">'+x.rows.map((row,i)=>question(row,i,draft[i])).join('')+'</form>',
  '<small id="ansCount"></small><span class="spacer"></span>'+btn('saveExam','保存草稿','Save')+primary('submitExam','提交答卷','Send'),'examdialog')
 const form=$('#answers',d),count=$('#ansCount',d)
 let timer,queue=Promise.resolve(),edited=false,submitted=false
 const collect=()=>{const values=new FormData(form);return x.rows.map((r,i)=>(values.get('q'+i)||'').trim())}
 const tally=()=>{count.textContent='已答 '+collect().filter(Boolean).length+' / 17 题'}
 function save(){
   clearTimeout(timer)
   if(!edited||submitted)return queue
   const answers=collect()
   const op=queue.catch(()=>{}).then(()=>call('draft',{exam,answers})).then(()=>{
     school.me.drafts[exam]=answers
     if(JSON.stringify(collect())===JSON.stringify(answers)){edited=false;tally();count.textContent+=' · 已暂存'}
   })
   queue=op
   return op
 }
 tally()
 form.onsubmit=e=>e.preventDefault()
 form.oninput=()=>{
   edited=true;clearTimeout(timer);tally()
   timer=setTimeout(()=>save().catch(fail),700)
 }
 const obs=new MutationObserver(()=>{
   if(!d.isConnected){obs.disconnect();clearTimeout(timer);if(edited&&!submitted)save().catch(fail)}
 })
 obs.observe(document.body,{childList:true})
 actions.saveExam=async()=>{await save();closeAll();await reload();toast('已保存草稿')}
 actions.submitExam=()=>{
   const answers=collect(),i=answers.findIndex(a=>!a)
   if(i!==-1){$('#question'+i,d).scrollIntoView({block:'center'});return toast('请先完成第 '+(i+1)+' 题')}
   confirmAction('确认交卷','提交后答卷将进入阅卷中心，无法继续修改。','交卷',async()=>{
     clearTimeout(timer);await queue.catch(()=>{})
     const r=await call('submit',{exam,answers})
     submitted=true;closeAll();await reload();toast('已交卷，客观题 '+r.score+' / 60 分')
   })
 }
}
actions.paper=async id=>{
 const a=await call('paper',{id}),ex=school.exams[a.exam],grade=a.reviewer&&a.total===null
 const label=esc(ex.title)+' · '+esc(a.name)
 const body=notice('客观题 '+a.score+' / 60 分　'+(a.total==null?'情景题待人工评阅':'情景题 '+(a.total-a.score)+' / 40 分　总分 '+a.total+' 分'))+
   (a.total!=null?'<p>评阅人　'+esc(a.reviewerName)+' · '+a.gradedAt+'</p><p>'+esc(a.comment)+'</p>':'')+
   '<details><summary>查看 15 道客观题作答</summary>'+ex.rows.slice(0,15).map(([title,opts],i)=>`<div class="question">${i+1}. ${esc(title)}<p>${esc(i<10?a.answers[i]+' · '+opts[textAnswers(i).indexOf(a.answers[i])]:a.answers[i])}</p></div>`).join('')+'</details>'+
   ex.rows.slice(15).map(([title,,prompt],i)=>`<div class="question"><b>${16+i}. ${esc(title)}</b><p>${esc(prompt)}</p><div class="prose written">${esc(a.answers[15+i])}</div>
   ${a.reviewer?a.criteria[i].map((text,j)=>`<label class="agree criterion"><input name="m${i*4+j}" type="checkbox" ${grade?'':'disabled'} ${a.marks?.[i*4+j]?'checked':''}>${esc(text)}（5 分）</label>`).join(''):''}</div>`).join('')
 if(!grade)return dialog(label,body,'','examdialog')
 const d=formDialog(label,body+field('评语（选填）',area('comment','给学员的反馈','',300,false))+'<b id="sum">合计 '+a.score+' 分</b>','完成阅卷',async b=>{
    const marks=Array.from({length:8},(_,i)=>!!b['m'+i])
    const r=await call('grade',{id,marks,comment:b.comment})
    closeAll();await reload();toast('已完成阅卷 · '+r.total+' 分')
 },'','examdialog')
 d.onchange=()=>{$('#sum',d).textContent='合计 '+(a.score+5*d.querySelectorAll('input:checked').length)+' 分'}
}
