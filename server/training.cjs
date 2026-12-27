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
  function handle(state,user,op,b,users){
    load()
    const courses=catalog.courses.map(decorate)
    state.school??={students:{},attempts:[]}
    const {students,attempts}=state.school
    const {id,name,no,role}=user
    const canGrade=user.grants.training===2
    const scoped=users.filter(u=>role==='admin'||(u.agencyId||'')===user.agencyId)
    const allowed=new Set(scoped.map(u=>u.id))
    const me=students[id]??={done:[],positions:{},last:1,drafts:{}}
    const mine=attempts.filter(a=>a.student===id)
    const now=stamp()
    function log(action,ref){
      state.logs.unshift({by:name,time:now,action,ref})
      state.logs=state.logs.slice(0,10000)
    }
    if(op==='catalog'){
      const result={...catalog,courses,me:{...me,lastTitle:courses.find(c=>c.n===me.last)?.title||'',progressPercent:Math.round(me.done.length/Math.max(1,courses.length)*100)},canGrade,mine:mine.map(attemptView)}
      if(canGrade){
        result.attempts=attempts.filter(a=>allowed.has(a.student)).map(attemptView)
        result.people=scoped.filter(x=>!x.disabled).map(u=>{
          const m=students[u.id]
          const progress=courses.map(c=>({n:c.n,done:(m?.done||[]).includes(c.n),seconds:Math.min(Math.max(0,Number(m?.positions?.[c.n]||0)),Number(c.sec)||0)}))
          const done=progress.filter(x=>x.done).length
          return {id:u.id,name:u.name,no:u.no||'',done,progress,progressPercent:Math.round(done/Math.max(1,courses.length)*100),last:m?.last,lastTitle:courses.find(c=>c.n===m?.last)?.title||'',updated:m?.updated}
        })
      }
      return result
    }
    if(op==='watch'){
      const c=courses.find(c=>c.n===b.n)
      ensure(c&&Number.isFinite(b.seconds)&&b.seconds>=0,'课程或播放进度无效')
      me.positions[c.n]=Math.min(Math.floor(b.seconds),c.sec)
      me.last=c.n
      if(b.done===true&&!me.done.includes(c.n)){
        me.done.push(c.n)
        log('完成课程 · '+c.title,'L'+c.n)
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

  function media(req,res,uri,sessions){
    let token=(req.headers.cookie||'').split(/; */).find(e=>e.startsWith('courseAccess='))?.slice(13)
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
    const size=fs.statSync(target).size
    const type={mp4:'video/mp4',jpg:'image/jpeg',pdf:'application/pdf'}[file.split('.')[1]]
    const headers={'Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'}
    const range=req.headers.range
    let start=0,end=size-1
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
    const stream=fs.createReadStream(target,{start,end})
    res.on('close',()=>stream.destroy())
    stream.on('error',()=>res.destroy()).pipe(res)
  }
  return {handle,media,reload}
}
module.exports={training}
