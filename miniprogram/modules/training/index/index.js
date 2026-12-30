const {page,api,tip,downloadTraining,openTrainingDocument}=require('../../../api')
const bundled=require('../../../training-catalog.json')

const pad=n=>String(n).padStart(2,'0')
const done=(school,n)=>Array.isArray(school?.me?.done)&&school.me.done.includes(n)
const rows=(school,group,query)=>{
  const q=(query||'').trim().toLowerCase()
  return (school?.courses||[]).filter(c=>c.g===group&&(!q||[c.title,c.variant,c.summary,c.task,...(c.topics||[]).map(x=>x[1])].join(' ').toLowerCase().includes(q))).map(c=>({...c,completed:done(school,c.n)}))
}

page({
  data:{school:null,group:0,query:'',courses:[],selected:null,video:'',videoLoading:false,tab:'courses',busy:false,lastSecond:0,resources:[],exams:[]},
  async refresh(){
    let school
    try{
      school=await api('training/catalog')
    }catch(e){
      if(e.status===401||e.status===403)throw e
      const courses=(bundled.courses||[]).map(c=>({...c,availability:c.publishStatus||'published'}))
      school={...bundled,courses,requiredCourses:[],requirements:{},reviewers:[],mine:[],canGrade:false,offline:true,me:{done:[],positions:{},last:1,lastTitle:'',progressPercent:0}}
      tip('课程目录已加载，网络恢复后可同步学习进度')
    }
    const group=school.groups.length?Math.min(this.data.group,school.groups.length-1):0
    const selected=this.data.selected&&school.courses.find(c=>c.n===this.data.selected.n)||school.courses.find(c=>c.n===school.me.last)||school.courses[0]||null
    this.setData({school,group,selected,video:'',videoLoading:false,resources:school.files||[],exams:school.exams||[],courses:rows(school,group,this.data.query),lastSecond:Number(school.me.positions?.[selected?.n]||0)})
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
    this.setData({selected,video:'',videoLoading:false,lastSecond:Number(this.data.school.me.positions?.[n]||0)})
  },
  async play(){
    const c=this.data.selected
    if(!c||this.data.videoLoading)return
    this.setData({videoLoading:true})
    try{
      const video=await downloadTraining(pad(c.n)+'.mp4')
      this.setData({video})
    }catch(e){tip(e)}finally{this.setData({videoLoading:false})}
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
