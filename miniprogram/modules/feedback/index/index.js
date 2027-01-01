const {page,api,tip}=require('../../../api')
page({
  data:{rows:[],allRows:[],people:[],readFilter:'unread',sort:'latest',categoryFilter:'all',form:false,busy:false,claiming:false,password:'',commentMode:'real',drafts:{},commentBusy:false,audience:'all',category:'吐槽',authorMode:'anonymous',targetName:'',targetUserId:'',content:'',detail:null,canReward:false,rewardingId:'',rewardAmount:'',rewardPassword:'',rewardNote:'搜索口令红包，领取',rewardBusy:false},
  async refresh(){const [allRows,people,home]=await Promise.all([api('feedback/list',{read:'all',category:this.data.categoryFilter==='all'?'':this.data.categoryFilter,sort:this.data.sort}),api('feedback/people'),api('home')]);const rows=this.data.readFilter==='unread'?allRows.filter(x=>x.readStatus==='未读'):allRows;this.setData({rows,allRows,people,unreadCount:allRows.filter(x=>x.readStatus==='未读').length,canReward:['admin','manager'].includes(home.user.role)});if(this.query&&this.query.id){const detail=await api('feedback/detail',{id:this.query.id});this.setData({detail,form:false,replyTo:''})}},
  showForm(){wx.navigateTo({url:'/modules/feedback/publish/index'})},
  backList(){this.query={};this.setData({detail:null,form:false},()=>this.refresh().catch(e=>tip(e)))},
  choose(e){const k=e.currentTarget.dataset.k,v=e.currentTarget.dataset.v;this.setData({[k]:v},()=>{if(k==='sort'||k==='categoryFilter')this.refresh()})},
  async markAllRead(){
    if(this.data.marking)return
    this.setData({marking:true})
    try{
      await api('feedback/readAll',{scope:'feedback'})
      await this.refresh()
      tip('吐槽大会已全部标为已读')
    }catch(e){tip(e)}finally{this.setData({marking:false})}
  },
  filterRead(e){const readFilter=e.currentTarget.dataset.value;this.setData({readFilter,rows:readFilter==='unread'?this.data.allRows.filter(x=>x.readStatus==='未读'):this.data.allRows})},
  noop(){},
  input(e){this.setData({[e.currentTarget.dataset.k]:e.detail.value})},
  person(e){const p=this.data.people[Number(e.detail.value)];if(p)this.setData({targetUserId:p.id,targetName:p.name})},
  async submit(e){
    if(this.data.busy)return
    const content=String((e?.detail?.value?.content??this.data.content)||'').trim()
    if(!content)return tip('请先填写反馈内容')
    this.setData({content,busy:true})
    try{
      await api('feedback/create',{audienceType:this.data.audience,category:this.data.category,authorMode:this.data.authorMode,targetUserId:this.data.targetUserId,content})
      tip('已发布')
      this.setData({form:false,content:''})
      await this.retry()
    }catch(error){tip(error)}finally{this.setData({busy:false})}
  },
  async open(e){const detail=await api('feedback/detail',{id:e.currentTarget.dataset.id});this.setData({detail,form:false,replyTo:''})},
  reply(e){
    const id=e.currentTarget.dataset.id
    this.setData({replyTo:this.data.replyTo===id?'':id})
  },
  commentInput(e){
    const id=e.currentTarget.dataset.id
    if(id)this.setData({drafts:{...this.data.drafts,[id]:e.detail.value}})
  },
  async comment(e){return this.sendComment(this.data.detail?.id,e,true)},
  async inlineComment(e){return this.sendComment(e.currentTarget.dataset.id,e,false)},
  async sendComment(id,e,detail){
    if(!id||this.data.commentBusy)return
    const content=String(e.detail.value.content??this.data.drafts[id]??'').trim()
    if(!content)return tip('请先填写评论')
    this.setData({commentBusy:true})
    try{
      await api('feedback/comment',{id,content,authorMode:this.data.commentMode,replyTo:detail?this.data.replyTo||'':''})
      this.setData({drafts:{...this.data.drafts,[id]:''}})
      tip('评论已发布')
      if(detail&&this.data.detail?.id===id)await this.open({currentTarget:{dataset:{id}}})
      else await this.refresh()
    }catch(error){tip(error)}finally{this.setData({commentBusy:false})}
  },
  rewardOpen(e){this.setData({rewardingId:e.currentTarget.dataset.id,rewardPassword:'',rewardNote:'搜索口令红包，领取'})},
  rewardInput(e){this.setData({[e.currentTarget.dataset.k]:e.detail.value})},
  async reward(e){
    if(this.data.rewardBusy)return
    const id=e.currentTarget.dataset.id
    const password=String(this.data.rewardPassword||'').trim()
    if(!password)return tip('请填写口令')
    this.setData({rewardBusy:true})
    try{await api('feedback/reward',{id,password,note:'搜索口令红包，领取'});tip('已发放口令红包');this.setData({rewardingId:'',rewardAmount:'',rewardPassword:'',rewardNote:'搜索口令红包，领取'});await this.refresh()}catch(error){tip(error)}finally{this.setData({rewardBusy:false})}
  },
  async react(){await api('feedback/react',{id:this.data.detail.id});this.open({currentTarget:{dataset:{id:this.data.detail.id}}})},
  claimOpen(){this.setData({claiming:true,password:''})},
  claimInput(e){this.setData({password:e.detail.value})},
  async claim(){try{await api('feedback/claimReward',{id:this.data.detail.id,password:this.data.password});tip('领取成功');this.setData({claiming:false});this.open({currentTarget:{dataset:{id:this.data.detail.id}}})}catch(e){tip(e)}},
  async report(){await api('feedback/report',{id:this.data.detail.id,reason:'其他',note:'员工端提交举报'});tip('已提交举报')}
})
