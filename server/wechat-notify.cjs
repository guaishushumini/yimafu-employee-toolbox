const {ensure,uid,allow}=require('./common.cjs')
const {stamp}=require('../modules/hr/matching.cjs')
const {recipient}=require('../modules/feedback/index.cjs')

const templateKey={
  feedback_new:'feedback',
  feedback_comment:'feedback',
  feedback_reward:'reward',
  feedback_status:'status',
  feedback_report:'feedback',
  duty_reminder:'feedback',
  board_submission:'status',
  notification:'feedback',
  announcement:'feedback',
  appeal_new:'status',
  appeal_update:'status'
}
// WeChat 服务进度提醒 (33592), verified against the project's private template.
const defaultTemplateId='s8p0mP-GYTAv_GB3_t2tAZ-CdiSF3ihryIR62zrYkEs'
const progressFields={time1:'createdAt',thing2:'summary',thing4:'title'}
const defaultTemplates={feedback:defaultTemplateId,status:defaultTemplateId,reward:defaultTemplateId}
const now=()=>new Date().toISOString()
const accepted=status=>['accept','acceptWithAudio','acceptWithAlert'].includes(status)

function createWechatNotifier({config={},store,demo=false,fetchImpl=fetch,officialStore,officialPreset}){
  const {createOfficialAccount}=require('./wechat-official.cjs')
  const build=accountSettings=>createOfficialAccount({config,store,demo,fetchImpl,
    accountSettings:officialPreset?.staffOptIn===true&&accountSettings?.appid===officialPreset.appid?
      {...accountSettings,staffOptIn:true}:accountSettings})
  const saved=officialStore?.get()
  const preset=!demo&&officialStore&&!config.officialAccount?.secret&&officialPreset
  let ready=!!saved?.secret,settingUp=false
  let official=build(config.officialAccount?.secret?config.officialAccount:ready?saved:config.officialAccount)
  function setupInfo(user){
    if(!preset||user.role!=='admin')return
    const {name,appid}=ready?officialStore.get():preset
    return {name,appid,ready}
  }
  async function setupOfficial(user,body,checkAccess){
    allow(preset&&user.role==='admin')
    ensure(!settingUp&&!ready,'已配置或正在核验，请刷新页面',409)
    const {name,appid,workOrderResultTemplateId}=preset
    ensure(body.appid===appid&&appid!==(config.wechat?.appid||config.appid),'服务号信息已变更，请刷新页面',409)
    ensure(typeof body.secret==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(body.secret),'请检查服务号 AppSecret')
    const next={name,appid,workOrderResultTemplateId,secret:body.secret,enabled:true,pilotIds:[user.id],linkMiniProgram:false}
    settingUp=true
    try{
      const candidate=build(next)
      ensure(candidate.active,'服务号配置尚未准备好',503)
      const rows=await candidate.inspect()
      checkAccess()
      ensure(rows.some(t=>t.id===workOrderResultTemplateId&&t.matched.includes('appeal_update')&&t.matched.includes('feedback_status')),'未匹配 62333 工单处理结果通知，请核对服务号及模板字段',409)
      officialStore.save(next)
      official=candidate
      ready=true
      return {ready:true}
    }finally{settingUp=false}
  }
  const raw=config.wechat||{}
  const appid=raw.appid||config.appid||''
  const secret=raw.secret||config.secret||''
  const templates={...defaultTemplates,...(raw.templates||config.subscribeTemplates||{})}
  const stateName=raw.miniprogramState||'formal'
  let accessToken='',accessExpiry=0,running=false
  const templateInfo=key=>{
    const value=templates[key]
    if(!value)return null
    const id=typeof value==='string'?value:value.id
    if(!id)return null
    // Older deployments also copied the wrong field names into their config.
    if(id===defaultTemplateId)return {id,fields:progressFields}
    return {id,fields:value.fields||{thing1:'title',thing2:'summary',time3:'createdAt'}}
  }
  const configured=()=>!!appid&&!!secret&&Object.keys(templates).some(key=>templateInfo(key))
  async function token(){
    if(accessToken&&accessExpiry>Date.now()+60000)return accessToken
    ensure(appid&&secret,'微信订阅消息尚未配置 AppID 和 AppSecret',503)
    const query=new URLSearchParams({grant_type:'client_credential',appid,secret})
    const res=await fetchImpl('https://api.weixin.qq.com/cgi-bin/token?'+query,{signal:AbortSignal.timeout(8000)})
    const body=await res.json()
    ensure(!body.errcode&&body.access_token,'微信凭证获取失败（'+Number(body.errcode||res.status)+'）',502)
    accessToken=body.access_token;accessExpiry=Date.now()+Number(body.expires_in||7200)*1000
    return accessToken
  }
  async function bindCode(code){
    ensure(typeof code==='string'&&code.length>0,'缺少微信登录凭证')
    if(demo)return 'demo-openid'
    ensure(appid&&secret,'微信登录未配置 AppID 和 AppSecret',503)
    const query=new URLSearchParams({appid,secret,js_code:code,grant_type:'authorization_code'})
    const res=await fetchImpl('https://api.weixin.qq.com/sns/jscode2session?'+query,{signal:AbortSignal.timeout(8000)})
    const body=await res.json()
    ensure(!body.errcode&&body.openid,'微信绑定失败，请重试',502)
    return body.openid
  }
  function bind(state,user,b,ctx){
    return bindCode(String(b.code||'')).then(openid=>{
      state.wechatBindings??={}
      state.wechatBindings[user.id]={openid,updatedAt:now()}
      ctx.changed=true
      return {bound:true}
    })
  }
  function subscribe(state,user,b,ctx){
    const requested=String(b.templateId||'')
    const key=templateInfo(requested)?requested:Object.keys(templates).find(candidate=>templateInfo(candidate)?.id===requested)||''
    const info=templateInfo(key)
    ensure(info,'微信提醒模板未配置',404)
    const status=['accept','acceptWithAudio','acceptWithAlert','reject','ban','filter'].includes(b.status)?b.status:'reject'
    state.wechatSubscriptions??={}
    state.wechatSubscriptions[user.id]??={}
    // Accept and reject apply to the physical template, including all aliases.
    const record={status,templateId:info.id,updatedAt:now(),revision:uid()}
    for(const candidate of Object.keys(templates)){
      if(templateInfo(candidate)?.id===info.id)state.wechatSubscriptions[user.id][candidate]={...record}
    }
    if(state.wechatReminderPrompts)delete state.wechatReminderPrompts[user.id]
    ctx.changed=true
    return {templateId:key,status}
  }
  function queue(state,users,message){
    state.feedback??={items:[],comments:[],reactions:[],reports:[],messages:[]}
    state.feedback.deliveries??=[]
    const key=templateKey[message.type]
    if(!key)return
    for(const userId of new Set(users.filter(Boolean))){
      const channel=official.select(state,userId,message)
      state.feedback.deliveries.push({id:uid(),messageId:message.id,eventType:message.type,userId,templateKey:key,feedbackId:message.feedbackId||'',dutyId:message.dutyId||'',status:'pending',attempts:0,nextAt:0,error:'',createdAt:now(),sentAt:'',...channel})
    }
    if(state.feedback.deliveries.length>20000)state.feedback.deliveries=state.feedback.deliveries.slice(-20000)
  }
  async function inspectTemplate(){
    const info=templateInfo('feedback')
    ensure(info&&configured(),'未配置微信提醒模板',503)
    const access=await token()
    const response=await fetchImpl('https://api.weixin.qq.com/wxaapi/newtmpl/gettemplate?access_token='+encodeURIComponent(access),{signal:AbortSignal.timeout(8000)})
    const body=await response.json()
    ensure(!body.errcode&&Array.isArray(body.data),'微信模板查询失败（'+Number(body.errcode||response.status)+'）',502)
    const template=body.data.find(x=>x.priTmplId===info.id)
    ensure(template,'当前小程序的模板库中没有配置的提醒模板',404)
    return {title:template.title,content:template.content,type:template.type,fields:Object.keys(info.fields)}
  }
  function lastTest(state,userId){
    return state.feedback?.deliveries?.findLast(row=>row.test&&row.userId===userId)
  }
  function testSelf(state,user,ctx){
    const info=templateInfo('feedback')
    ensure(info&&configured(),'未配置微信提醒模板',503)
    ensure(state.wechatBindings?.[user.id]?.openid,'请先在小程序登录并绑定微信')
    ensure(accepted(consentFor(state,user.id,info.id)?.status),'请先在小程序允许微信提醒')
    const previous=lastTest(state,user.id)
    ensure(!previous||previous.status!=='pending'&&Date.now()-Date.parse(previous.createdAt)>=60000,'请勿重复发送，请稍后查看测试结果',429)
    const message={id:uid(),type:'notification',userId:user.id,title:'易码付百宝箱',summary:'管理员微信提醒测试',createdAt:stamp(),readAt:'',feedbackId:''}
    queue(state,[user.id],message)
    const row=state.feedback.deliveries.at(-1)
    row.test=true
    state.feedback.messages??=[]
    state.feedback.messages.unshift(message)
    state.feedback.messages.length=Math.min(state.feedback.messages.length,20000)
    ctx.changed=true
    return {queued:true}
  }
  function values(delivery,message){
    const info=templateInfo(delivery.templateKey)
    if(!info)return null
    const source={title:message?.title||'吐槽大会提醒',summary:message?.summary||'请打开小程序消息中心查看',createdAt:message?.createdAt||stamp()}
    if(message?.type==='appeal_update')source.summary='申诉处理结果已更新，请进入板块查看'
    const data={}
    for(const [field,name] of Object.entries(info.fields||{}))data[field]={value:Array.from(String(source[name]??source.summary).replace(/\s+/g,' ').trim()).slice(0,20).join('')}
    return {id:info.id,data}
  }
  async function sendOne(delivery,state){
    if(delivery.channel==='official')return official.deliver(delivery)
    if(!configured()){delivery.status='skipped';delivery.error='template_not_configured';return}
    const message=state.feedback?.messages?.find(x=>x.id===delivery.messageId)
    if(delivery.feedbackId){
      const latest=store.get()
      const item=latest.feedback?.items?.find(x=>x.id===delivery.feedbackId)
      const target=latest.accounts?.find(x=>x.id===delivery.userId)||config.users?.find(x=>x.id===delivery.userId)
      if(!item||item.deletedAt||item.status==='隐藏'||latest.disabled?.includes('feedback')||!target||!recipient(latest,target)){
        delivery.status='skipped';delivery.error='feedback_unavailable';return
      }
    }
    const binding=state.wechatBindings?.[delivery.userId]
    const selected=values(delivery,message)
    const consent=selected&&consentFor(state,delivery.userId,selected.id)
    if(!selected||!binding?.openid||!accepted(consent?.status)){
      delivery.status='skipped';delivery.error=!selected?'template_not_configured':!binding?.openid?'openid_not_bound':'user_not_subscribed';return
    }
    try{
      const access=await token()
      const page=message?.appealId?'/modules/appeals/index/index':delivery.dutyId?'/modules/duty/detail/index?id='+encodeURIComponent(delivery.dutyId):delivery.feedbackId?'/modules/feedback/index/index?id='+encodeURIComponent(delivery.feedbackId):'/pages/messages/index'
      const res=await fetchImpl('https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token='+encodeURIComponent(access),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({touser:binding.openid,template_id:selected.id,page,miniprogram_state:stateName,lang:'zh_CN',data:selected.data}),signal:AbortSignal.timeout(8000)})
      const body=await res.json()
      ensure(res.ok!==false&&Number.isInteger(body.errcode),'未取得明确的微信回执')
      delivery.wechatCode=body.errcode
      if(body.errcode){
        if(body.errcode===40001){accessToken='';accessExpiry=0}
        if(body.errcode===43101){
          delivery.status='skipped';delivery.error='subscription_unavailable'
          return {userId:delivery.userId,templateId:selected.id,revision:consent.revision,updatedAt:consent.updatedAt}
        }
        else throw Error(body.errmsg||String(body.errcode))
      }else{delivery.status='sent';delivery.sentAt=now();delivery.error=''}
    }catch(error){
      delivery.attempts++
      delivery.error=String(error.message||error).slice(0,300)
      if(delivery.test||delivery.attempts>=3)delivery.status='failed'
      else{delivery.status='pending';delivery.nextAt=Date.now()+Math.min(300000,2**delivery.attempts*1000)}
    }
  }
  async function process(){
    if(running||(!configured()&&!official.active))return
    running=true
    try{
      const state=structuredClone(store.get()),rows=state.feedback?.deliveries||[],due=rows.filter(x=>x.status==='pending'&&x.nextAt<=Date.now()).slice(0,20)
      if(!due.length)return
      const unavailable=[]
      for(const row of due){
        const lost=await sendOne(row,state)
        if(lost){
          unavailable.push(lost)
          expireConsent(state,lost)
        }
      }
      // 发送期间可能有新的反馈写入。只合并本轮投递结果，避免覆盖并发请求的数据。
      const latest=structuredClone(store.get()),updates=new Map(due.map(row=>[row.id,row]))
      for(const row of latest.feedback?.deliveries||[]){const update=updates.get(row.id);if(update)Object.assign(row,update)}
      for(const lost of unavailable)expireConsent(latest,lost)
      store.save(latest)
      // Continue the next batch even if nobody opens the app after publishing.
      const next=latest.feedback?.deliveries?.reduce((at,d)=>d.status==='pending'?Math.min(at,d.nextAt):at,Infinity)
      if(Number.isFinite(next))processSoon(Math.max(0,next-Date.now()))
    }finally{running=false}
  }
  let timer=null,wakeAt=Infinity
  function processSoon(delay=0){
    if((!configured()&&!official.active)||timer&&wakeAt<=Date.now()+delay)return
    if(timer)clearTimeout(timer)
    wakeAt=Date.now()+delay
    timer=setTimeout(()=>{timer=null;wakeAt=Infinity;process().catch(()=>{})},delay)
    timer.unref?.()
  }
  function consentFor(state,userId,id){
    const records=state.wechatSubscriptions?.[userId]||{}
    return Object.keys(templates).filter(key=>templateInfo(key)?.id===id).map(key=>records[key])
      .filter(x=>x&&(!x.templateId||x.templateId===id))
      .sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)))[0]
  }
  function expireConsent(state,lost){
    const current=consentFor(state,lost.userId,lost.templateId)
    if(!current||current.revision!==lost.revision||current.updatedAt!==lost.updatedAt)return
    for(const key of Object.keys(templates)){
      if(templateInfo(key)?.id===lost.templateId)
        state.wechatSubscriptions[lost.userId][key]={...current,status:'expired',templateId:lost.templateId}
    }
  }
  function status(state,user){
    const list=Object.entries(templates).map(([key,value])=>({key,id:templateInfo(key)?.id||'',configured:!!templateInfo(key)})).filter(x=>x.configured)
    const reopen=state.wechatReminderPrompts?.[user.id]===true
    const bound=!!state.wechatBindings?.[user.id]?.openid
    const rows=list.map(x=>{
      const consent=consentFor(state,user.id,x.id)
      const recorded=consent?.status||'unknown'
      // The current progress template is one-time. Offer another subscription
      // after use, without discarding additional grants held by WeChat.
      const used=x.id===defaultTemplateId&&accepted(recorded)&&(state.feedback?.deliveries||[]).some(d=>
        d.channel!=='official'&&d.userId===user.id&&d.status==='sent'&&d.sentAt>consent.updatedAt&&templateInfo(d.templateKey)?.id===x.id)
      return {...x,status:(reopen||!bound||used)&&accepted(recorded)?'renew':recorded,recorded}
    })
    const last=user.role==='admin'&&lastTest(state,user.id)
    const testResult=last?{status:last.status,code:last.wechatCode,createdAt:last.createdAt,sentAt:last.sentAt}:null
    return {enabled:configured(),bound,reopen,templates:rows,channel:'微信服务通知',testResult,official:official.status(state,user)}
  }
  return {bind,subscribe,queue,processSoon,process,status,configured,inspectTemplate,testSelf,setupInfo,setupOfficial,get official(){return official}}
}
module.exports={createWechatNotifier}
