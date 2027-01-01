const {page,api,tip,sessionGuard}=require('../../api')
const {initialReminder,loadReminder,requestReminder}=require('../../subscribe')
page({
  data:{official:null,officialBusy:false,pin:'',rows:[],visibleRows:[],messageFilter:'unread',unread:0,...initialReminder},
  async refresh(){
    await Promise.all([loadReminder(this),this.loadMessages()])
  },
  async loadMessages(){
    const rows=await api('feedback/messages')
    const unread=rows.filter(x=>!x.readAt).length
    this.setData({rows,visibleRows:this.data.messageFilter==='unread'?rows.filter(x=>!x.readAt):rows,unread})
  },
  async enableNotify(){return requestReminder(this)},
  officialPin(e){this.setData({pin:String(e.detail.value||'').trim()})},
  onHide(){this.setData({pin:''})},
  async linkOfficial(){
    const {official,pin,officialBusy}=this.data
    if(officialBusy||!official?.enabled||official.bound)return
    if(!/^\d{10}$/.test(pin||''))return tip('请输入服务号的 10 位绑定码')
    return this.updateOfficial('officialBind',{pin,agree:true})
  },
  unlinkOfficial(){
    const current=sessionGuard()
    if(!this.data.official?.bound||this.data.officialBusy)return
    wx.showModal({title:'解除服务号绑定？',content:'解除后，服务号将停止发送业务提醒。站内消息和小程序订阅保持不变。',confirmText:'解除绑定',
      success:r=>{if(current()&&r.confirm)this.updateOfficial('officialUnbind',{})}})
  },
  async updateOfficial(op,body){
    if(this.data.officialBusy)return
    const current=sessionGuard()
    this.setData({officialBusy:true})
    try{
      await api('wechat/'+op,body)
      if(!current())return
      this.setData({pin:''})
      await loadReminder(this)
      if(current())tip(op==='officialBind'?'服务号已绑定':'服务号已解绑')
    }catch(e){if(current())tip(e)}
    finally{if(current())this.setData({officialBusy:false})}
  },
  async markAllRead(){
    if(this.data.marking)return
    this.setData({marking:true})
    try{
      await api('feedback/readAll',{scope:'all'})
      await this.loadMessages()
      tip('消息已全部标为已读')
    }catch(e){tip(e)}finally{this.setData({marking:false})}
  },
  filterMessages(e){const messageFilter=e.currentTarget.dataset.value;this.setData({messageFilter,visibleRows:messageFilter==='unread'?this.data.rows.filter(x=>!x.readAt):this.data.rows})},
  async open(e){const m=this.data.visibleRows[Number(e.currentTarget.dataset.i)];if(!m)return;await api('feedback/read',{id:m.id});if(m.dutyId)wx.navigateTo({url:'/modules/duty/detail/index?id='+m.dutyId});else if(m.appealId)wx.navigateTo({url:'/modules/appeals/index/index'});else if(m.feedbackId)wx.navigateTo({url:'/modules/feedback/index/index?id='+m.feedbackId});this.retry()}
})
