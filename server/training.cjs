const {boardMessage}=require('./message-delivery.cjs')
const access=require('./access.cjs')
const path=require('node:path')
const fs=require('node:fs')
const {ensure,allow,field,uid,find}=require('./common.cjs')
const {stamp}=require('../modules/hr/matching.cjs')

function training(dir){
  const json=name=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'))
  const availability=(course,date=stamp().slice(0,10))=>{
    if(course.publishStatus==='draft')return 'draft'
    if(course.publishStatus==='archived')return 'archived'
    if(course.activeFrom&&date<course.activeFrom)return 'scheduled'
    if(course.activeUntil&&date>course.activeUntil)return 'expired'
    return 'published'
  }
  const decorate=course=>({...course,availability:availability(course)})
  let catalog,grading
  function load(){
    if(catalog)return
    ensure(fs.existsSync(path.join(dir,'catalog.json'))&&fs.existsSync(path.join(dir,'grading.json')),'当前环境未安装内部课件，请在易码付正式后台学习。',404)
    grading=json('grading')
    catalog=json('catalog')
  }
  function reload(){
    catalog=undefined
    grading=undefined
  }
  const attemptView=({answers,marks,...a})=>a
  function handle(state,user,op,b,users,ctx={users}){
    load()
    const courses=catalog.courses.map(decorate)
    state.school??={students:{},attempts:[],requirements:{},reports:[]}
    state.school.requirements??={};state.school.reports??=[]
    const {students,attempts}=state.school
    const {id,name,no,role}=user
    const canGrade=user.grants.training===2
    const scoped=users.filter(u=>role==='admin'||(u.agencyId||'')===user.agencyId)
    const allowed=new Set(scoped.map(u=>u.id))
    const me=students[id]??={done:[],positions:{},last:1,drafts:{},ack:{}}
    const mine=attempts.filter(a=>a.student===id)
    const now=stamp()
    const requirementFor=c=>state.school.requirements?.[c.n]
    const isRequired=c=>{const r=requirementFor(c);return !!r?.mandatory&&(r.version!==c.version||me.ack?.[c.n]!==c.version)}
    const reviewerUsers=users.filter(u=>u.role!=='merchant'&&access.enabled(state,u)&&access.identity(state,u).grants.training===2)
    function log(action,ref){
      state.logs.unshift({by:name,time:now,action,ref})
      state.logs=state.logs.slice(0,10000)
    }
    if(op==='catalog'){
      const requiredCourses=courses.filter(isRequired).map(c=>({n:c.n,title:c.title,version:c.version,reviewers:requirementFor(c)?.reviewerIds||[]}))
      const result={...catalog,courses,requiredCourses,requirements:canGrade?state.school.requirements:{},reviewers:canGrade?reviewerUsers.map(x=>({id:x.id,name:x.name,no:x.no||'',role:x.role})):[],me:{...me,lastTitle:courses.find(c=>c.n===me.last)?.title||'',progressPercent:Math.round(me.done.length/Math.max(1,courses.length)*100)},canGrade,mine:mine.map(attemptView)}
      if(canGrade){
        result.attempts=attempts.filter(a=>allowed.has(a.student)).map(attemptView)
        result.people=scoped.filter(x=>!x.disabled).map(u=>{
          const m=students[u.id]
        const progress=courses.map(c=>{const r=state.school.requirements?.[c.n];return {n:c.n,done:(m?.done||[]).includes(c.n)&&(!r?.mandatory||m?.ack?.[c.n]===c.version),required:!!r?.mandatory&&r.version===c.version&&m?.ack?.[c.n]!==c.version,seconds:Math.min(Math.max(0,Number(m?.positions?.[c.n]||0)),Number(c.sec)||0)}})
          const done=progress.filter(x=>x.done).length
          const required=progress.filter(x=>x.required).length
          return {id:u.id,name:u.name,no:u.no||'',done,required,progress,progressPercent:Math.round(done/Math.max(1,courses.length)*100),last:m?.last,lastTitle:courses.find(c=>c.n===m?.last)?.title||'',updated:m?.updated}
        })
        result.reports=state.school.reports.filter(x=>x.student===id||x.reviewerIds?.includes(id)||user.role==='admin')
      }
      return result
    }
    if(op==='requirement'){
      allow(canGrade)
      const c=courses.find(c=>c.n===Number(b.n));ensure(c,'课程不存在')
      const mandatory=b.mandatory===true
      const reviewerIds=Array.isArray(b.reviewerIds)?[...new Set(b.reviewerIds.filter(id=>reviewerUsers.some(u=>u.id===id)))]:[]
      ensure(!mandatory||reviewerIds.length>0,'必学章节至少指定一名回传管理员')
      if(mandatory)state.school.requirements[c.n]={mandatory:true,version:c.version,reviewerIds,updatedAt:now,updatedBy:id}
      else delete state.school.requirements[c.n]
      log((mandatory?'设置必学章节 · ':'取消必学章节 · ')+c.title,'L'+c.n)
      return {ok:true,requirement:state.school.requirements[c.n]||null}
    }
    if(op==='reportRead'){
      const report=find(state.school.reports,b.id)
      allow(user.role==='admin'||report.reviewerIds?.includes(id))
      report.status='已查看';report.reviewedAt=now;report.reviewedBy=id;log('查看必学回传 · '+report.title,report.id);return {ok:true}
    }
    if(op==='watch'){
      const c=courses.find(c=>c.n===b.n)
      ensure(c&&Number.isFinite(b.seconds)&&b.seconds>=0,'课程或播放进度无效')
      me.positions[c.n]=Math.min(Math.floor(b.seconds),c.sec)
      me.last=c.n
      const required=isRequired(c)
      if(b.done===true&&required&&Math.floor(b.seconds)<Math.max(0,Number(c.sec)-3))ensure(false,'本章节必须完整观看后才能提交知悉',409)
      if(b.done===true&&!me.done.includes(c.n)){
        me.done.push(c.n)
        log('完成课程 · '+c.title,'L'+c.n)
      }
      if(b.done===true&&required){me.ack??={};me.ack[c.n]=c.version;const r=requirementFor(c);if(r)r.version=c.version;const report={id:uid(),course:c.n,title:c.title,version:c.version,student:id,studentName:name,reviewerIds:r?.reviewerIds||[],completedAt:now,status:'待查看'}
        state.school.reports.unshift(report)
        const ids=reviewerUsers.filter(u=>report.reviewerIds.includes(u.id)).map(u=>u.id)
        boardMessage(state,ctx,ids,'必学回传提醒','有新的学习完成记录，请查看',report.id)
      }
      if(b.done===false)me.done=me.done.filter(n=>n!==c.n)
      me.updated=now
      return {done:me.done}
    }
    if(op==='submit'||op==='draft'){
      const exam=Number.isInteger(b.exam)&&catalog.exams[b.exam]
      ensure(exam&&Array.isArray(b.answers)&&b.answers.length===exam.rows.length,'答卷格式无效')
      ensure(!mine.some(a=>a.exam===b.exam&&a.total==null),'已有待阅答卷，请等待阅卷',409)
      const answers=b.answers.map((a,i)=>{
        if(!a&&op==='draft')return ''
        if(i<15){
          ensure(typeof a==='string'&&(i<10?['A','B','C','D']:['对','错']).includes(a),'请完成第 '+(i+1)+' 题')
          return a
        }
        return field(a,1200,op==='draft')
      })
      me.updated=now
      if(op==='draft'){
        me.drafts[b.exam]=answers
        return {time:now}
      }
      const score=grading[b.exam].key.reduce((sum,v,i)=>sum+(answers[i]===v?4:0),0)
      const attempt={id:uid(),student:id,name,no,exam:b.exam,answers,score,time:now,total:null}
      delete me.drafts[b.exam]
      attempts.unshift(attempt)
      const ids=reviewerUsers.filter(u=>u.id!==id&&(u.role==='admin'||(u.agencyId||'')===(user.agencyId||''))).map(u=>u.id)
      boardMessage(state,ctx,ids,'培训阅卷提醒','有新答卷提交，请进入阅卷中心查看',attempt.id)
      log('提交考试 · '+exam.title,attempt.id)
      return attemptView(attempt)
    }
    const a=find(attempts,b.id)
    const reviewer=canGrade&&allowed.has(a.student)&&id!==a.student
    if(op==='paper'){
      allow(reviewer||a.student===id)
      return {...a,reviewer,criteria:reviewer?grading[a.exam].criteria:null}
    }
    if(op==='grade'){
      allow(reviewer)
      ensure(a.total===null,'本份答卷已批阅，请刷新',409)
      ensure(Array.isArray(b.marks)&&b.marks.length===8&&b.marks.every(m=>typeof m==='boolean'),'请核对两道情景题的评分要点')
      a.marks=b.marks
      a.total=a.score+b.marks.filter(Boolean).length*5
      a.comment=field(b.comment,300,true)
      a.reviewerName=name
      a.gradedAt=now
      log('完成阅卷 · '+catalog.exams[a.exam].title,a.id)
      return attemptView(a)
    }
    ensure(false,'未知操作',404)
  }

  function media(req,res,uri,sessions,accessToken=''){
    // The mini program video component cannot attach an Authorization header.
    // A session-scoped media ticket lets it stream long lessons with ranges.
    let token=accessToken||''
    if(!token)token=(req.headers.cookie||'').split(/; */).find(e=>e.startsWith('courseAccess='))?.slice(13)
    if(!token){
      const bearer=(req.headers.authorization||'').replace(/^Bearer\s+/i,'')
      const session=sessions.get(bearer)
      if(session?.media&&session.exp>Date.now())token=session.media
    }
    allow(token&&Array.from(sessions.values()).some(s=>s.media===token&&s.exp>Date.now()))
    load()
    const file=uri.slice('/study/'.length)
    ensure(/^(?:[0-9]{2}\.(?:mp4|jpg)|doc[0-9]+\.pdf)$/.test(file),'资源不存在',404)
    const target=path.join(dir,file)
    ensure(fs.existsSync(target),'资源尚未就绪',404)
    const stat=fs.statSync(target)
    const size=stat.size
    const type={mp4:'video/mp4',jpg:'image/jpeg',pdf:'application/pdf'}[file.split('.')[1]]
    const isMedia=/\.(?:mp4|jpg)$/.test(file)
    const etag='"'+size+'-'+Math.floor(stat.mtimeMs)+'"'
    // 小程序视频组件从微信渲染域请求正式站媒体。访问仍由 session ticket
    // 校验，媒体响应需要允许跨域和 Range 分片，否则会被 CORP 拦截并停在 00:00。
    const headers={'Content-Type':type,'Cache-Control':isMedia?'private, max-age=3600':'private, no-store','ETag':etag,'Last-Modified':stat.mtime.toUTCString(),'X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'cross-origin','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, HEAD, OPTIONS','Access-Control-Allow-Headers':'Range, Authorization, Content-Type','Access-Control-Max-Age':'600','Access-Control-Expose-Headers':'Content-Length,Content-Range,Accept-Ranges,Content-Type,ETag'}
    if(req.method==='OPTIONS')return res.writeHead(204,headers).end()
    const range=req.headers.range
    let start=0,end=size-1
    if(!range&&req.headers['if-none-match']===etag)return res.writeHead(304,headers).end()
    if(range){
      const m=/^bytes=(\d*)-(\d*)$/.exec(range)
      if(!m||(!m[1]&&!m[2]))return res.writeHead(416,{'Content-Range':'bytes */'+size}).end()
      start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
      if(m[2]&&m[1])end=Math.min(end,Number(m[2]))
      if(start>end)return res.writeHead(416,{'Content-Range':'bytes */'+size}).end()
      headers['Content-Range']='bytes '+start+'-'+end+'/'+size
    }
    res.writeHead(range?206:200,{...headers,'Content-Length':end-start+1})
    if(req.method==='HEAD')return res.end()
    const stream=fs.createReadStream(target,{start,end,highWaterMark:1024*1024})
    res.on('close',()=>stream.destroy())
    stream.on('error',()=>res.destroy()).pipe(res)
  }
  return {handle,media,reload}
}
module.exports={training}
