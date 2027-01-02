const {page,api,tip,downloadTraining,trainingVideo,openTrainingDocument}=require('../../../api')
// 微信分包运行时只依赖 JS 模块，避免直接 require JSON 导致整页脚本无法加载。
const bundled=require('../../../training-catalog.js')

const pad=n=>String(n).padStart(2,'0')
const done=(school,n)=>Array.isArray(school?.me?.done)&&school.me.done.includes(n)
const rows=(school,group,query)=>{
  const q=(query||'').trim().toLowerCase()
  return (school?.courses||[]).filter(c=>c.g===group&&(!q||[c.title,c.variant,c.summary,c.task,...(c.topics||[]).map(x=>x[1])].join(' ').toLowerCase().includes(q))).map(c=>({...c,completed:done(school,c.n)}))
}
const fallbackSchool=()=>{
  const courses=Array.isArray(bundled.courses)?bundled.courses.map(c=>({...c,availability:c.publishStatus||'published'})):[]
  return {
    groups:Array.isArray(bundled.groups)?bundled.groups:[],courses,requiredCourses:[],requirements:{},reviewers:[],mine:[],canGrade:false,
    files:Array.isArray(bundled.files)?bundled.files:[],exams:Array.isArray(bundled.exams)?bundled.exams:[],offline:true,
    me:{done:[],positions:{},last:1,lastTitle:'',progressPercent:0}
  }
}
const normalizeSchool=(value)=>{
  const school=value&&typeof value==='object'?value:{}
  const courses=Array.isArray(school.courses)?school.courses:[]
  const me=school.me&&typeof school.me==='object'?school.me:{}
  return {
    ...school,
    groups:Array.isArray(school.groups)?school.groups:[],courses,
    files:Array.isArray(school.files)?school.files:[],exams:Array.isArray(school.exams)?school.exams:[],
    me:{...me,done:Array.isArray(me.done)?me.done:[],positions:me.positions&&typeof me.positions==='object'?me.positions:{},last:Number(me.last)||courses[0]?.n||1,progressPercent:Number(me.progressPercent)||0}
  }
}

function selection(school,c){
  const selected=c?{...c,completed:done(school,c.n)}:null
  const seconds=Math.max(0,Number(school.me.positions?.[c?.n])||0)
  const start=selected?.completed&&seconds>=Number(c.sec)-3?0:seconds
  return {selected,lastSecond:start,startSecond:start,video:'',videoLoading:false,videoFallback:false,videoFallbackLoading:false,playError:''}
}
page({
  data:{school:null,group:0,query:'',courses:[],selected:null,video:'',videoLoading:false,videoFallback:false,videoFallbackLoading:false,tab:'courses',busy:false,lastSecond:0,resources:[],exams:[]},
  onUnload(){this.mediaRev=(this.mediaRev||0)+1;this.left=true},
  async refresh(){
    const rev=this.mediaRev=(this.mediaRev||0)+1
    let school
    try{
      school=normalizeSchool(await api('training/catalog'))
    }catch(e){
      if(e.status===0||e.status===401||e.status===403)throw e
      school=fallbackSchool()
      tip('课程目录已加载，网络恢复后可同步学习进度')
    }
    if(this.left||rev!==this.mediaRev)return
    const selected=this.data.selected&&school.courses.find(c=>c.n===this.data.selected.n)||school.courses.find(c=>c.n===school.me.last)||school.courses[0]||null
    const group=this.data.selected?Math.min(this.data.group,Math.max(0,school.groups.length-1)):selected?.g||0
    this.played=0
    this.setData({school,group,...selection(school,selected),resources:school.files,exams:school.exams,courses:rows(school,group,this.data.query)})
  },
  search(e){
    const query=e?e.detail.value:this.data.query
    this.setData({query,courses:rows(this.data.school,this.data.group,query)})
  },
  chooseGroup(e){
    const group=Number(e.currentTarget.dataset.group)
    this.setData({group,courses:rows(this.data.school,group,this.data.query)})
  },
  chooseCourse(e){
    const n=Number(e.currentTarget.dataset.n),selected=this.data.school.courses.find(c=>c.n===n)
    if(!selected)return
    this.mediaRev++
    this.played=0
    this.setData(selection(this.data.school,selected))
  },
  async play(){
    const c=this.data.selected
    if(!c||this.data.videoLoading||this.data.videoFallbackLoading)return
    const rev=++this.mediaRev
    this.setData({videoLoading:true,playError:''})
    try{
      const video=this.data.school.mediaToken
        ? trainingVideo(pad(c.n)+'.mp4',this.data.school.mediaToken)
        : await downloadTraining(pad(c.n)+'.mp4')
      if(rev===this.mediaRev)this.setData({video,videoFallback:!this.data.school.mediaToken})
    }catch(e){
      if(rev===this.mediaRev)this.setData({video:'',playError:'课程加载失败，请检查网络后重试。'})
    }finally{if(rev===this.mediaRev)this.setData({videoLoading:false})}
  },
  isCurrent(e){
    const n=e?.currentTarget?.dataset?.n
    return !this.left&&!!this.data.video&&(n==null||Number(n)===this.data.selected?.n)
  },
  async videoError(e){
    if(!this.isCurrent(e)||this.data.videoFallbackLoading)return
    const c=this.data.selected,rev=this.mediaRev
    const playError='视频暂时无法播放，请重试或切换网络。'
    if(this.data.videoFallback){this.setData({video:'',playError});return}
    this.setData({videoFallbackLoading:true})
    try{
      const filePath=await downloadTraining(pad(c.n)+'.mp4')
      if(rev===this.mediaRev)this.setData({video:filePath,videoFallback:true,startSecond:this.played||this.data.startSecond})
    }catch{
      if(rev===this.mediaRev)this.setData({video:'',playError})
    }finally{if(rev===this.mediaRev)this.setData({videoFallbackLoading:false})}
  },
  markDone(){
    const c=this.data.selected
    if(c)return this.saveDone(c,!done(this.data.school,c.n),this.played||this.data.lastSecond)
  },
  async saveDone(c,next,seconds){
    if(this.data.busy)return
    this.setData({busy:true})
    try{
      const r=await api('training/watch',{n:c.n,seconds,done:next})
      if(this.left)return
      const {school,group,query,selected}=this.data
      const progressPercent=Math.round(r.done.length/Math.max(1,school.courses.length)*100)
      const me={...school.me,done:r.done,progressPercent,last:c.n,updated:'刚刚',positions:{...school.me.positions,[c.n]:seconds}}
      const updated={...school,me}
      this.setData({school:updated,courses:rows(updated,group,query),selected:{...selected,completed:done(updated,selected.n)}})
      tip(next?'已标记学完':'已取消学完')
    }catch(e){if(!this.left)tip(e)}finally{if(!this.left)this.setData({busy:false})}
  },
  timeUpdate(e){
    if(!this.isCurrent(e))return
    const c=this.data.selected,seconds=Math.floor(e.detail.currentTime||0)
    this.played=seconds
    if(Math.abs(seconds-this.data.lastSecond)<20)return
    this.setData({lastSecond:seconds,'school.me.positions':{...this.data.school.me.positions,[c.n]:seconds}})
    api('training/watch',{n:c.n,seconds}).catch(()=>{})
  },
  ended(e){
    if(!this.isCurrent(e))return
    return this.saveDone(this.data.selected,true,this.played||0)
  },
  switchTab(e){this.setData({tab:e.currentTarget.dataset.tab})},
  async openResource(e){
    try{await openTrainingDocument(e.currentTarget.dataset.file)}catch(err){tip(err)}
  }
})
