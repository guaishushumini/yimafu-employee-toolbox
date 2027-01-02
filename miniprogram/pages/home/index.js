const {page,api,ready,login,tip,sessionGuard}=require('../../api')
const {apps,open}=require('../../apps')
const {resonance,dailyAt,floatingAt,loveAt,boost,weekIndex}=require('../../xiaowukong-content')
function ordered(list,layout){
  const order=Array.isArray(layout?.order)?layout.order:[]
  const byId=new Map(list.map(item=>[item.id,item]))
  const pinned=list.filter(item=>item.pinned)
  const result=[...pinned,...order.map(id=>byId.get(id)).filter(item=>item&&!item.pinned)]
  for(const item of list)if(!result.includes(item))result.push(item)
  return result
}
const {initialReminder,loadReminder,requestReminder}=require('../../subscribe')
let promptForSession
page({
  public:true,
  data:{home:null,tasks:[],catalog:[],count:0,busy:false,layoutBusy:false,layoutEditing:false,columns:3,merchant:false,signIn:!ready(),privacyAgreed:false,setup:'',notice:'',...initialReminder,notifyPrompt:false,showPresence:false,wukongOpen:false,wukongDraft:'',wukongQuote:dailyAt(new Date()),wukongLove:loveAt(new Date()),wukongBoost:boost[weekIndex(new Date())%boost.length],wukongFloating:floatingAt(new Date()),wukongMessages:[]},
  async refresh(){
    this.hidden=false
    if(!ready()){
      this.setData({home:null,catalog:[],tasks:[],count:0,setup:'',signIn:true,privacyAgreed:false,showPresence:false,notifyPrompt:false,...initialReminder})
      return
    }
    this.setData({signIn:false})
    const home=await api('home',{},true)
    if(home.setup){
      this.setData({home:null,setup:home.setup,phone:home.user.phone||'',catalog:[],tasks:[]})
      return
    }
    const catalog=ordered(apps(home),home.layout)
    const tasks=home.tasks.filter(t=>!t.closed)
    const now=new Date(),week=weekIndex(now)
    const showPresence=['admin','manager','hr'].includes(home.user.role)
    this.setData({home:{user:{name:home.user.name,role:home.user.role},demo:home.demo,presence:{onlineEmployees:Number(home.onlineEmployees||0),onlineStaff:Number(home.onlineStaff||0)}},setup:'',catalog,messageCount:home.messageCount||0,showPresence,
      columns:home.layout?.columns===2?2:3,
      showTasks:!!home.grants.hr,tasks:tasks.slice(0,3),count:tasks.length,wukongQuote:dailyAt(now),wukongLove:loveAt(now),wukongBoost:boost[week%boost.length],wukongFloating:floatingAt(now)})
    this.startWukongTicker()
    if(home.user.role!=='merchant'){
      const current=sessionGuard()
      await loadReminder(this)
      if(!current())return
      if(!this.data.notifyReady||this.data.official?.quick)this.dismissReminder()
      else if(!this.data.notifyBusy&&!promptForSession?.()){
        promptForSession=current
        this.setData({notifyPrompt:true})
      }
    }
  },
  dismissReminder(){this.setData({notifyPrompt:false})},
  async enableNotify(){
    const result=requestReminder(this)
    this.dismissReminder()
    return result
  },
  open,
  onHide(){this.hidden=true;this.stopWukongTicker()},
  onUnload(){this.hidden=true;this.stopWukongTicker()},
  stopWukongTicker(){
    clearInterval(this._wukongTicker)
    this._wukongTicker=null
  },
  toggleLayout(){
    if(!this.data.layoutBusy)this.setData({layoutEditing:!this.data.layoutEditing})
  },
  async saveLayout(order,columns=this.data.columns){
    if(this.data.layoutBusy)return
    const pinned=this.data.catalog.filter(item=>item.pinned).map(item=>item.id)
    order=[...pinned,...order.filter(id=>!pinned.includes(id))]
    this.setData({layoutBusy:true})
    try{
      await api('layout/save',{order:order,columns})
      const byId=new Map(this.data.catalog.map(item=>[item.id,item]))
      const catalog=order.map(id=>byId.get(id)).filter(Boolean)
      this.setData({catalog,columns,layoutEditing:false})
      tip('布局已保存')
    }catch(err){tip(err)}finally{this.setData({layoutBusy:false})}
  },
  move(e){
    if(this.data.layoutBusy)return
    const index=Number(e.currentTarget.dataset.index),delta=Number(e.currentTarget.dataset.delta),order=this.data.catalog.map(item=>item.id),target=index+delta
    if(this.data.catalog[index]?.pinned||this.data.catalog[target]?.pinned)return
    if(!Number.isInteger(index)||!Number.isInteger(target)||target<0||target>=order.length)return
    ;[order[index],order[target]]=[order[target],order[index]]
    this.saveLayout(order)
  },
  columns(e){
    if(this.data.layoutBusy)return
    const columns=Number(e.currentTarget.dataset.columns)
    if(columns===2||columns===3)this.saveLayout(this.data.catalog.map(item=>item.id),columns)
  },
  startWukongTicker(){
    this.stopWukongTicker()
    if(this.hidden)return
    this._wukongTicker=setInterval(()=>{
      const now=new Date(),week=weekIndex(now),floating=floatingAt(now)
      if(floating!==this.data.wukongFloating)this.setData({wukongFloating:floating,wukongQuote:dailyAt(now),wukongLove:loveAt(now),wukongBoost:boost[week%boost.length]})
    },30000)
    if(this._wukongTicker?.unref)this._wukongTicker.unref()
  },
  openWukong(){this.setData({wukongOpen:true,wukongFloating:floatingAt(new Date())});this.startWukongTicker()},
  closeWukong(){this.setData({wukongOpen:false})},
  stopTap(){},
  refreshWukong(){
    const index=(resonance.indexOf(this.data.wukongQuote)+1)%resonance.length
    this.setData({wukongQuote:resonance[index]})
  },
  typeWukong(e){this.setData({wukongDraft:e.detail.value})},
  sendWukong(e){
    const text=String(this.data.wukongDraft||e.detail?.value?.message||'').trim()
    if(!text)return
    const messages=this.data.wukongMessages.concat([{mine:true,text},{mine:false,text:'我听到了。先给自己一点空间，再决定下一步。'}])
    this.showConversation(messages)
  },
  showConversation(messages){
    const recent=messages.slice(-60)
    this.setData({wukongMessages:recent,wukongDraft:'',wukongLast:'wk-'+(recent.length-1)})
  },
  promptWukong(e){
    const topic=e.currentTarget.dataset.prompt
    const reply=topic==='紫霞仙子'?'紫霞仙子既浪漫又勇敢。她相信自己的选择，也愿意为选择承担后果。我们可以聊她的爱情、自由，或者那份带着遗憾的坚持。':'可以。大话西游借至尊宝和紫霞仙子的相遇，讲一个人从逃避到承担。月光宝盒、紫青宝剑和爱情交织在一起，最后留下的是错过、选择和成长。'
    this.showConversation(this.data.wukongMessages.concat([{mine:true,text:topic},{mine:false,text:reply}]))
  },
  portal(e){
    if(!this.data.busy)this.setData({merchant:e.currentTarget.dataset.type==='merchant',notice:''})
  },
  privacyChange(e){
    const values=Array.isArray(e?.detail?.value)?e.detail.value:[]
    this.setData({privacyAgreed:values.includes('agree')})
  },
  async bind(e){
    if(this.data.busy)return
    this.setData({busy:true,notice:''})
    try{
      const b=e.detail.value,mode=this.data.setup
      if(mode){
        const args={}
        if(mode!=='activate'){
          args.phone=(b.phone||'').trim()
          if(!/^1[3-9]\d{9}$/.test(args.phone))throw Error('请填写有效的 11 位手机号')
        }
        if(mode!=='phone'||b.password||b.current||b.repeat){
          if(mode==='phone'){
            if(!b.current)throw Error('请先填写当前密码')
            args.current=b.current
          }
          if(!b.password||b.password.trim().length<10)throw Error('新密码至少需要 10 个字符')
          if(b.password!==b.repeat)throw Error('两次输入的新密码不一致')
          args.password=b.password
        }
        await api('access/password',args)
        this.setData({setup:'',phone:''})
        tip('账号设置已保存')
      }else{
        if(!this.data.privacyAgreed)throw Error('请先阅读并勾选同意《用户服务协议》和《隐私政策》')
        await login({...b,portal:this.data.merchant?'merchant':'provider'})
      }
      await this.retry()
    }catch(err){this.setData({notice:err.message})}finally{this.setData({busy:false})}
  }
})
