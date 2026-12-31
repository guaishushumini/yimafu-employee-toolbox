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

page({
  data:{school:null,group:0,query:'',courses:[],selected:null,video:'',videoLoading:false,videoFallback:false,videoFallbackLoading:false,tab:'courses',busy:false,lastSecond:0,resources:[],exams:[]},
  async refresh(){
    let school
    try{
      school=normalizeSchool(await api('training/catalog'))
    }catch(e){
      if(e.status===401||e.status===403)throw e
      school=fallbackSchool()
      tip('课程目录已加载，网络恢复后可同步学习进度')
    }
    const group=school.groups.length?Math.min(this.data.group,school.groups.length-1):0
    const selected=this.data.selected&&school.courses.find(c=>c.n===this.data.selected.n)||school.courses.find(c=>c.n===school.me.last)||school.courses[0]||null
    this.setData({school,group,selected,video:'',videoLoading:false,videoFallback:false,videoFallbackLoading:false,resources:school.files||[],exams:school.exams||[],courses:rows(school,group,this.data.query),lastSecond:Number(school.me.positions?.[selected?.n]||0)})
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
    this.setData({selected,video:'',videoLoading:false,videoFallback:false,videoFallbackLoading:false,lastSecond:Number(this.data.school.me.positions?.[n]||0)})
  },
  async play(){
    const c=this.data.selected
    if(!c||this.data.videoLoading)return
    this.setData({videoLoading:true})
    try{
      // Stream with HTTP range requests so long lessons start quickly.
      const video=this.data.school.mediaToken
        ? trainingVideo(pad(c.n)+'.mp4',this.data.school.mediaToken)
        : await downloadTraining(pad(c.n)+'.mp4')
      this.setData({video,videoFallback:false})
    }catch(e){tip(e)}finally{this.setData({videoLoading:false})}
  },
  async videoError(){
    // 手机端部分微信版本会拒绝直接播放外部视频 URL。回退到受授权保护的
    // downloadFile，再用本地临时文件播放，同时给出合法域名的明确提示。
    const c=this.data.selected
    if(!c||this.data.videoFallback||this.data.videoFallbackLoading)return
    this.setData({videoFallbackLoading:true})
    try{
      const filePath=await downloadTraining(pad(c.n)+'.mp4')
      this.setData({video:filePath,videoFallback:true})
    }catch(e){
      tip(e?.message||'培训视频无法加载，请确认已将 https://yg.payymf.com 加入微信后台的 downloadFile 合法域名')
    }finally{this.setData({videoFallbackLoading:false})}
  },
  async markDone(){
    const c=this.data.selected
    if(!c||this.data.busy)return
    this.setData({busy:true})
    try{
      const next=!done(this.data.school,c.n)
      const r=await api('training/watch',{n:c.n,seconds:this.data.lastSecond,done:next})
      const school={...this.data.school,me:{...this.data.school.me,done:r.done,last:c.n,updated:'刚刚'}}
      this.setData({school,courses:rows(school,this.data.group,this.data.query)})
      tip(next?'已标记学完':'已取消学完')
    }catch(e){tip(e)}finally{this.setData({busy:false})}
  },
  async timeUpdate(e){
    const c=this.data.selected,seconds=Math.floor(e.detail.currentTime||0)
    if(!c||seconds-this.data.lastSecond<20)return
    this.setData({lastSecond:seconds})
    api('training/watch',{n:c.n,seconds}).catch(()=>{})
  },
  async ended(){
    const c=this.data.selected
    if(!c)return
    try{
      const r=await api('training/watch',{n:c.n,seconds:0,done:true})
      const school={...this.data.school,me:{...this.data.school.me,done:r.done,last:c.n,updated:'刚刚'}}
      this.setData({school,courses:rows(school,this.data.group,this.data.query),lastSecond:0})
      tip('本节课程已完成')
    }catch(e){tip(e)}
  },
  switchTab(e){this.setData({tab:e.currentTarget.dataset.tab})},
  async openResource(e){
    try{await openTrainingDocument(e.currentTarget.dataset.file)}catch(err){tip(err)}
  }
})
