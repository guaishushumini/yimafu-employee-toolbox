const {page,api,tip,sessionGuard}=require('../../api')
const {initialReminder,loadReminder,requestReminder}=require('../../subscribe')
page({
  data:{official:null,officialBusy:false,pin:'',rows:[],visibleRows:[],messageFilter:'unread',unread:0,...initialReminder},
  async refresh(){
    await this.finishPair()
    await Promise.all([loadReminder(this),this.loadMessages()])
  },
  async loadMessages(){
    const rows=await api('feedback/messages')
    const unread=rows.filter(x=>!x.readAt).length
    this.setData({rows,visibleRows:this.data.messageFilter==='unread'?rows.filter(x=>!x.readAt):rows,unread})
  },
  async enableNotify(){return requestReminder(this)},
  async quickBind(){
    const o=this.data.official,current=sessionGuard()
    if(!o?.quick||o.bound||this.data.officialBusy)return
    this.setData({officialBusy:true})
    try{
      const {ticket,proof}=await api('wechat/officialPair',{agree:true})
      if(!current())return
      this.pair={ticket,proof,current}
      wx.navigateTo({url:'/pages/service/index?ticket='+ticket,fail:()=>{this.pair=null;this.setData({manual:true});tip('请改用绑定码')}})
    }catch(e){if(current())tip(e)}
    finally{if(current())this.setData({officialBusy:false})}
  },
  async finishPair(){
    const pair=this.pair
    if(!pair)return
    this.pair=null
    if(!pair.current())return
    try{
      const {bound}=await api('wechat/officialFinish',{ticket:pair.ticket,proof:pair.proof,agree:true})
      if(pair.current()){
        this.setData({manual:!bound})
        tip(bound?'服务号已绑定':'尚未确认，可改用绑定码')
      }
    }catch(e){if(pair.current()){this.setData({manual:true});tip(e)}}
  },
  toggleManual(){this.setData({manual:!this.data.manual,pin:''})},
  toggleSettings(){this.setData({settings:!this.data.settings})},
  changeOption(e){
    const options=this.data.official.options.map(o=>o.key===e.currentTarget.dataset.key?{...o,on:!!e.detail.value}:o)
    this.setData({'official.options':options})
  },
  saveOptions(){
    const keys=this.data.official.options.filter(o=>o.on).map(o=>o.key)
    return this.updateOfficial('officialPreferences',{keys,agree:true})
  },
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
      if(current())this.setData({settings:false,manual:false})
      if(current())tip(op==='officialPreferences'?'设置已保存':op==='officialBind'?'服务号已绑定':'服务号已解绑')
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
  async open(e){
    const m=this.data.visibleRows[Number(e.currentTarget.dataset.i)]
    if(!m||this.opening)return
    this.opening=true
    try{
      await api('feedback/read',{id:m.id})
      const url=m.dutyId?'/modules/duty/detail/index?id='+encodeURIComponent(m.dutyId):
        m.appealId?'/modules/appeals/index/index':
        m.feedbackId?'/modules/feedback/index/index?id='+encodeURIComponent(m.feedbackId):''
      if(url){
        wx.navigateTo({url,fail:()=>tip('暂时无法打开，请稍后重试'),complete:()=>{this.opening=false}})
        return
      }
      await this.loadMessages()
    }catch(err){tip(err)}
    this.opening=false
  }
})
