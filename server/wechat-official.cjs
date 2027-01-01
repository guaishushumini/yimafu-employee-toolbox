// A service account has its own token, OpenIDs, consent and templates. The
// existing mini-program subscription must never be used as proof of any of these.
const {randomBytes,randomInt}=require('node:crypto')
const {allow,ensure,uid,hasEmployeeFeatures}=require('./common.cjs')
const {enabled}=require('./access.cjs')
const {stamp}=require('../modules/hr/matching.cjs')
const {canManage}=require('../modules/appeals/index.cjs')
const extra=require('./official-topics.cjs')
const base='https://yg.payymf.com/wechat/service'
const api='https://api.weixin.qq.com'
const lifetime=5*60*1000
const topics={
  appeal_update:{name:'本人账单申诉进度',resultName:'本人账单申诉处理结果',subject:'账单申诉',progress:'处理进度已更新'},
  feedback_status:{name:'本人反馈处理进度',resultName:'本人反馈处理结果',subject:'意见反馈',progress:'处理进度已更新'},
  appeal_new:{name:'本人负责的申诉待办',subject:'账单申诉',progress:'有新申诉待处理'}
}
// Public template 62333. The service account's private template ID stays in
// the deployment config. This selection has no "result" or free-text field.
const resultFields={character_string1:'reference',thing6:'subject',time3:'createdAt'}
const resultStates={
  appeal_update:['已处理','需要向支付宝申诉'],
  feedback_status:['已回复','已关闭']
}
const validField=(key,source,topic)=>
  /^thing\d+$/.test(key)&&(['subject','progress'].includes(source)||topic==='feedback_pending'&&source==='authorLabel')||
  /^time\d+$/.test(key)&&['createdAt','time','dutyTime'].includes(source)||
  /^date\d+$/.test(key)&&source==='date'||
  /^character_string\d+$/.test(key)&&source==='reference'
function mapping(t,topic){
  const fields=Object.entries(t?.fields||{})
  return typeof t?.id==='string'&&/^[A-Za-z0-9_-]{8,128}$/.test(t.id)&&fields.length>=2&&
    fields.every(([k,v])=>validField(k,v,topic))&&fields.some(([,v])=>v==='subject'||v==='progress')
}
function screen(title,content){
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>百宝箱服务号提醒</title>'+
    '<style>body{margin:0;background:#f4f7fc;font:16px/1.7 system-ui;color:#435572}main{max-width:420px;margin:10vh auto;background:white;padding:28px;border-radius:20px}b{color:#275fdc;font-size:14px}h1{font-size:24px;color:#142a49;margin:10px 0}strong{display:block;letter-spacing:3px;color:#1b56cf;background:#eef5ff;text-align:center;font-size:30px;border-radius:12px;padding:12px 0}a{display:block;background:#2464ee;color:white;padding:12px;border-radius:12px;text-align:center;text-decoration:none;margin-top:22px}</style>'+
    '<main><b>易码付百宝箱</b><h1>'+title+'</h1>'+content+'</main></html>'
}
function createOfficialAccount({config={},accountSettings=config.officialAccount,store,demo=false,fetchImpl=fetch}){
  const cfg=accountSettings||{}
  const {appid,secret}=cfg
  const miniId=config.wechat?.appid||config.appid
  const credentials=!demo&&/^wx[0-9a-f]{16}$/i.test(appid||'')&&appid!==miniId&&!!secret&&!!cfg.name
  const templates={...cfg.templates}
  if(cfg.workOrderResultTemplateId){
    for(const key of Object.keys(resultStates)){
      templates[key]={id:cfg.workOrderResultTemplateId,fields:resultFields}
    }
  }
  const isResult=key=>!!cfg.workOrderResultTemplateId&&Object.hasOwn(resultStates,key)
  const events=Object.keys(topics).filter(key=>mapping(templates[key]))
  const active=!!(credentials&&cfg.enabled===true&&events.length)
  const staff=cfg.staffOptIn===true
  const allowed=user=>active&&!!user?.id&&user.role!=='merchant'&&(staff&&hasEmployeeFeatures(user)||cfg.rollout==='all'||Array.isArray(cfg.pilotIds)&&cfg.pilotIds.includes(user.id))
  const binding=(state,id)=>state.officialBindings?.[id]
  const challenges=new Map(),codes=new Map(),pairs=new Map()
  const routes=state=>staff&&state.officialRoutes?.appid===appid?state.officialRoutes.items:{}
  const actors=state=>[...(state.accounts||[]),...(config.users||[])]
  const findActor=(state,id)=>actors(state).find(x=>x.id===id)
  const verified=new Map()
  let catalog=[],checkedAt=0
  function routeFor(state,message,pair){
    const list=routes(state),key=extra.keyFor(message.type)
    if(!key)return
    if(pair?.extra?.includes('board_submission')){
      if(list.feedback_pending&&message.type==='feedback_new'&&extra.feedbackOwner(state,findActor(state,message.userId),message))return list.feedback_pending
      if(list.appeal_pending&&message.type==='appeal_new')return list.appeal_pending
    }
    return list[key]
  }
  function options(state){
    const list=routes(state)
    const enabledParts=Object.keys(extra.subtopics).filter(k=>list[k])
    return extra.keys.map(key=>{
      const name=extra.topics[key].name,title=list[key]?.title||''
      if(key!=='board_submission'||title||!enabledParts.length)return {key,name,title}
      const scope=enabledParts.map(k=>extra.subtopics[k].subject).join('、')
      return {key,name:name+'（仅'+scope+'）',title:enabledParts.map(k=>list[k].title).join('、'),partial:true,baseName:name}
    })
  }
  function configure(state,user,b,ctx){
    allow(staff&&ctx.client==='web'&&user.role==='admin'&&!demo&&b.confirm===true)
    ensure(Object.hasOwn(extra.all,b.key),'请选择业务场景')
    const items={...routes(state)}
    if(b.remove===true)delete items[b.key]
    else{
      const row=catalog.find(t=>t.id===b.id&&t.suggestion?.key===b.key)
      ensure(row&&checkedAt>Date.now()-lifetime,'请先核对微信中的模板和字段')
      items[b.key]={key:b.key,id:row.id,title:row.title,fields:row.suggestion.fields,revision:uid()}
    }
    state.officialRoutes={appid,items}
    ctx.changed=true
    return {ok:true}
  }
  let token='',expires=0,loading,verifiedUntil=0
  const post=payload=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  async function request(path,options={}){
    try{
      const r=await fetchImpl(api+path,{...options,redirect:'error',signal:AbortSignal.timeout(8000)})
      ensure(r.ok!==false,'服务号请求失败',502)
      const data=await r.json()
      if([40001,40014,42001].includes(data.errcode)){token='';expires=0}
      return data
    }catch{ensure(false,'无法确认微信服务号响应',502)}
  }
  async function access(){
    ensure(credentials,'未配置服务号',503)
    if(token&&Date.now()+90000<expires)return token
    if(!loading)loading=request('/cgi-bin/stable_token',post({grant_type:'client_credential',appid,secret,force_refresh:false})).then(r=>{
      if(r.errcode===40164){
        const ip=String(r.errmsg||'').match(/invalid ip\s+([0-9a-f:.]+)/i)?.[1]
        const exitIp=ip&&require('node:net').isIP(ip)?' '+ip+' ':''
        ensure(false,'请在微信开发者平台将服务器出口 IP'+exitIp+'加入该服务号的 IP 白名单后重试（40164）',502)
      }
      ensure(r.errcode!==40125,'服务号 AppSecret 不正确，请核对后重试（40125）',502)
      ensure(!r.errcode&&r.access_token,'服务号凭证不可用（'+Number(r.errcode||0)+'）',502)
      token=r.access_token
      expires=Date.now()+Number(r.expires_in||7200)*1000
      return token
    }).finally(()=>{loading=null})
    return loading
  }
  async function inspect(){
    const body=await request('/cgi-bin/template/get_all_private_template?access_token='+encodeURIComponent(await access()))
    ensure(!body.errcode&&Array.isArray(body.template_list),'无法读取服务号模板（'+Number(body.errcode||0)+'）',502)
    const rows=body.template_list.map(t=>{
      const fields=[...String(t.content||'').matchAll(/\{\s*\{\s*(\w+)\.DATA\s*\}\s*\}/g)].map(m=>m[1])
      const labels=[...String(t.content||'').matchAll(/([^{}\r\n]+?)\s*[:：]\s*\{\{\s*(\w+)\.DATA\s*\}\}/g)].map(m=>m[1].trim().slice(0,30))
      const matched=events.filter(k=>{
        const info=templates[k]
        if(isResult(k)&&t.title!=='工单处理结果通知')return false
        return info.id===t.template_id&&Object.keys(info.fields).length===fields.length&&Object.keys(info.fields).every(f=>fields.includes(f))
      })
      const suggestion=staff&&extra.suggest(t.title,t.content,fields)
      if(suggestion&&mapping({id:t.template_id,fields:suggestion.fields},suggestion.key)){
        return {title:t.title,id:t.template_id,fields,matched,labels,suggestion}
      }
      return {title:t.title,id:t.template_id,fields,matched,...(staff?{labels}:{})}
    })
    catalog=rows
    checkedAt=Date.now()
    verified.clear()
    for(const t of rows)if(t.suggestion)verified.set(t.id,t.suggestion)
    verifiedUntil=rows.some(t=>t.matched.some(isResult))?Date.now()+3600000:0
    return rows
  }
  function prune(map){
    for(const [key,value] of map)if(value.until<=Date.now())map.delete(key)
    ensure(map.size<3000,'请求过多，请稍后再试',429)
  }
  // The public QR and the logged-in client's proof are different random values.
  // Scanning alone never attaches a follower to an employee account.
  function pairStart(state,user,b,ctx){
    allow(staff&&allowed(user)&&hasEmployeeFeatures(user)&&b.agree===true)
    ensure(!binding(state,user.id),'当前账号已绑定')
    ctx.allowSearch()
    prune(pairs)
    for(const [key,r] of pairs)if(r.id===user.id)pairs.delete(key)
    const ticket=randomBytes(24).toString('hex'),proof=randomBytes(24).toString('hex')
    const name=String(user.name||'员工').replace(/[<>&"']/g,'').slice(0,20)
    pairs.set(ticket,{id:user.id,proof,name,until:Date.now()+lifetime})
    return {ticket,proof,url:base+'?pair='+ticket}
  }
  function pairFinish(state,user,b,ctx){
    const pair=pairs.get(b.ticket)
    allow(staff&&allowed(user)&&hasEmployeeFeatures(user))
    ensure(pair&&pair.id===user.id&&pair.proof===b.proof&&pair.until>Date.now(),'绑定已失效，请重新发起')
    if(b.cancel===true){pairs.delete(b.ticket);return {bound:false}}
    if(!pair.openid)return {bound:false}
    ensure(b.agree===true,'请确认绑定')
    pairs.delete(b.ticket)
    return attach(state,user,pair.openid,ctx,true)
  }
  function preferences(state,user,b,ctx){
    const pair=binding(state,user.id)
    allow(staff&&allowed(user)&&hasEmployeeFeatures(user)&&pair?.appid===appid)
    ensure(Array.isArray(b.keys)&&b.keys.every(k=>extra.keys.includes(k))&&b.agree===true,'请确认本人的提醒范围')
    pair.extra=[...new Set(b.keys)]
    pair.extraAgreedAt=new Date().toISOString()
    ctx.changed=true
    return {saved:true}
  }
  function inbox(openid,html){
    const state=store.get()
    const entry=Object.entries(state.officialBindings||{}).find(([,x])=>x.appid===appid&&x.openid===openid)
    const actor=entry&&findActor(state,entry[0])
    if(!actor||!allowed(actor)||!hasEmployeeFeatures(actor)||!enabled(state,actor))return html(403,'请先绑定百宝箱','请在百宝箱消息中心绑定本人的微信。')
    const counts=Object.fromEntries(extra.keys.map(k=>[k,0]))
    const users=actors(state)
    for(const m of state.feedback?.messages||[]){
      const k=extra.keyFor(m.type)
      if(!k||m.userId!==actor.id||m.readAt)continue
      if(k==='feedback_new'&&extra.feedbackOwner(state,actor,m)&&routeFor(state,m,entry[1])?.key==='feedback_pending')counts.board_submission++
      else if(extra.eligible(state,actor,m,users))counts[k]++
    }
    return html(200,'我的未读提醒',extra.keys.map(k=>'<p>'+extra.topics[k].name+'　'+counts[k]+' 条</p>').join('')+'<p>请进入百宝箱消息中心查看详情。</p>')
  }
  async function page(req,res,url,send){
    const html=(status,title,body)=>send(status,screen(title,body),'text/html; charset=utf-8')
    if(!active)return html(404,'服务号提醒尚未开通','请继续使用百宝箱消息中心。')
    const ticket=url.searchParams.get('pair')
    const person=ticket&&pairs.get(ticket)
    if(ticket&&(!person||person.until<=Date.now()||person.openid))return html(400,'绑定链接失效','请从百宝箱重新发起。')
    if(url.pathname==='/wechat/service'&&ticket){
      person.browser=randomBytes(24).toString('hex')
      person.confirm=randomBytes(24).toString('hex')
      res.setHeader('Set-Cookie','__Host-ymfLink='+person.browser+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=300')
      return html(200,'绑定至 '+person.name,
      '<p>请核对当前百宝箱账号，只绑定本人微信。关注服务号后，将使用微信标识接收个人处理结果、全员反馈、评论及回复、负责板块待办、值日和公告提醒。可在消息中心关闭。</p><a href="/wechat/service/authorize?pair='+ticket+'&amp;confirm='+person.confirm+'">同意并绑定本人微信</a>')
    }
    if(url.pathname==='/wechat/service'&&url.searchParams.get('inbox')==='1'&&staff)return html(200,'我的百宝箱提醒','核验关注状态后，仅显示本人未读数量。<a href="/wechat/service/authorize?inbox=1">查看我的提醒</a>')
    if(url.pathname==='/wechat/service')return html(200,'绑定服务号提醒','<p>关注服务号后，微信将提供本服务号下的用户标识，用于核验关注状态和接收个人业务提醒。在小程序确认前不会绑定。</p><a href="/wechat/service/authorize">同意并获取绑定码</a>')
    const cookie='__Host-ymfOa='
    const options='; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='
    try{
      prune(challenges)
      if(url.pathname==='/wechat/service/authorize'){
        if(ticket){
          ensure(person.browser&&person.confirm===url.searchParams.get('confirm')&&String(req.headers.cookie||'').split(/;\s*/).includes('__Host-ymfLink='+person.browser),'请重新打开绑定页确认本人账号')
          delete person.browser
          delete person.confirm
        }
        const state=randomBytes(24).toString('hex'),browser=randomBytes(24).toString('hex')
        challenges.set(state,{browser,ticket,inbox:staff&&url.searchParams.get('inbox')==='1',until:Date.now()+lifetime})
        const params=new URLSearchParams({appid,redirect_uri:base+'/callback',response_type:'code',scope:'snsapi_base',state})
        res.writeHead(302,{'Set-Cookie':cookie+browser+options+'300','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
          Location:'https://open.weixin.qq.com/connect/oauth2/authorize?'+params+'#wechat_redirect'})
        return res.end()
      }
      const state=url.searchParams.get('state'),code=url.searchParams.get('code')
      const pending=challenges.get(state)
      ensure(pending&&code&&code.length<=512&&String(req.headers.cookie||'').split(/;\s*/).includes(cookie+pending.browser),'授权已失效，请重新获取',400)
      challenges.delete(state)
      res.setHeader('Set-Cookie',cookie+options+'0')
      const oauth=await request('/sns/oauth2/access_token?'+new URLSearchParams({appid,secret,code,grant_type:'authorization_code'}))
      ensure(!oauth.errcode&&oauth.openid,'微信授权未完成，请重试',400)
      const openid=oauth.openid
      const info=await request('/cgi-bin/user/info?'+new URLSearchParams({access_token:await access(),openid,lang:'zh_CN'}))
      ensure(!info.errcode,'无法核验关注状态，请联系管理员',502)
      ensure(info.subscribe===1&&info.openid===openid,'请先关注服务号再绑定',403)
      if(pending.inbox)return inbox(openid,html)
      if(pending.ticket){
        const r=pairs.get(pending.ticket)
        ensure(r&&!r.openid&&r.until>Date.now(),'绑定链接已过期，请重新获取')
        ensure(!Object.values(store.get().officialBindings||{}).some(x=>x.appid===appid&&x.openid===openid),'该微信已绑定，请先在原账号解绑',409)
        r.openid=openid
        return html(200,'微信已确认','请返回发起绑定的百宝箱，在消息中心确认完成。无需填写绑定码。')
      }
      prune(codes)
      for(const [key,pair] of codes)if(pair.openid===openid)codes.delete(key)
      let pin
      do{pin=String(randomInt(1000000000,10000000000))}while(codes.has(pin))
      codes.set(pin,{openid,until:Date.now()+lifetime})
      return html(200,'你的绑定码','<strong>'+pin+'</strong><p>5 分钟内打开易码付百宝箱，进入「我的 → 消息中心 → 服务号提醒」，粘贴此码并确认。</p><p>只供你本人使用，请勿分享给他人。</p>')
    }catch(e){
      return html(e.status||502,'暂时无法绑定',(e.status?e.message:'微信服务暂时不可用')+'<a href="/wechat/service">返回重试</a>')
    }
  }
  function bind(state,user,b,ctx){
    allow(allowed(user))
    ctx.allowSearch()
    ensure(b.agree===true,'请确认本人同意绑定服务号')
    const pin=String(b.pin||'').trim(),pair=codes.get(pin)
    ensure(pair&&pair.until>Date.now(),'绑定码错误或已过期')
    codes.delete(pin)
    return attach(state,user,pair.openid,ctx,b.extra===true)
  }
  function attach(state,user,openid,ctx,optIn){
    state.officialBindings??={}
    ensure(!binding(state,user.id),'当前账号已绑定，请先解绑',409)
    ensure(!Object.values(state.officialBindings).some(x=>x.appid===appid&&x.openid===openid),'此微信已有绑定，请先在原账号解绑',409)
    state.officialBindings[user.id]={appid,openid,revision:uid(),events:[...events],agreedAt:new Date().toISOString(),
      ...(staff&&optIn&&hasEmployeeFeatures(user)?{extra:[...extra.keys],extraAgreedAt:new Date().toISOString()}:{})}
    for(const [key,r] of pairs)if(r.id===user.id||r.openid===openid)pairs.delete(key)
    for(const [key,r] of codes)if(r.openid===openid)codes.delete(key)
    ctx.changed=true
    return {bound:true}
  }
  function unbind(state,user,ctx){
    for(const [key,r] of pairs)if(r.id===user.id)pairs.delete(key)
    if(binding(state,user.id)){delete state.officialBindings[user.id];ctx.changed=true}
    return {bound:false}
  }
  // Each check is a private support request. It never enters the employee feed,
  // uses the mini-program queue, or accepts a recipient or message from the client.
  function canCheck(state,user){
    const pair=binding(state,user?.id)
    return !!(user?.role==='admin'&&allowed(user)&&enabled(state,user)&&isResult('feedback_status')&&
      pair?.appid===appid&&pair.openid&&pair.revision&&pair.events?.includes('feedback_status'))
  }
  function lastCheck(state,id){
    return state.feedback?.deliveries?.findLast(d=>d.channel==='official'&&d.eventType==='official_check'&&d.userId===id)
  }
  function testSelf(state,user,ctx){
    allow(!ctx.demo&&ctx.client==='web'&&user.role==='admin')
    ensure(canCheck(state,user),'请先绑定本人的服务号并核对工单处理结果模板')
    const previous=lastCheck(state,user.id)
    const age=previous?Date.now()-Date.parse(previous.createdAt):Infinity
    ensure(age>=(previous?.status==='pending'?lifetime:60000),'请勿重复发送，请刷新查看上次结果',429)
    const id=uid()
    state.feedback.deliveries??=[]
    state.feedback.deliveries.push({id,eventType:'official_check',channel:'official',userId:user.id,
      resultTemplate:62333,bindingRevision:binding(state,user.id).revision,
      status:'pending',attempts:0,nextAt:0,createdAt:new Date().toISOString(),sentAt:'',error:''})
    if(state.feedback.deliveries.length>20000)state.feedback.deliveries=state.feedback.deliveries.slice(-20000)
    ctx.changed=true
    return {queued:true}
  }
  function status(state,user){
    const pair=binding(state,user.id)
    const on=allowed(user),bound=!!pair
    const inspectReady=user.role==='admin'&&!!credentials
    if(!on&&!bound)return {enabled:false,bound:false,inspectReady}
    const available=on&&(!bound||pair.appid===appid)
    const chosen=available?events.filter(k=>!bound||pair.events.includes(k)):[]
    const latest=bound&&state.feedback?.deliveries?.findLast(d=>d.userId===user.id&&d.bindingRevision===pair.revision)
    const info={enabled:!!available,bound,inspectReady,name:cfg.name||'服务号',topics:chosen.map(k=>isResult(k)?topics[k].resultName:topics[k].name),last:latest?{status:latest.status,code:latest.wechatCode}:null}
    if(staff&&available&&hasEmployeeFeatures(user)){
      info.quick=true
      if(user.role==='admin')info.subtopics=Object.entries(extra.subtopics).map(([key,t])=>({key,name:t.name,title:routes(state)?.[key]?.title||''}))
      info.options=options(state).map(x=>({...x,on:!!pair?.extra?.includes(x.key)}))
    }
    if(canCheck(state,user)){
      info.canTest=true
      const row=lastCheck(state,user.id)
      if(row?.bindingRevision===pair.revision)info.testResult={status:row.status,code:row.wechatCode,createdAt:row.createdAt,sentAt:row.sentAt,receipt:row.receipt,error:row.error}
    }
    return info
  }
  function eligible(state,userId,message){
    if(!message||message.userId!==userId||!events.includes(message.type))return false
    const actor=state.accounts?.find(x=>x.id===userId)||config.users?.find(x=>x.id===userId)
    if(!allowed(actor)||!enabled(state,actor))return false
    if(message.type==='feedback_status'){
      const item=state.feedback?.items?.find(x=>x.id===message.feedbackId)
      if(isResult(message.type)&&!resultStates.feedback_status.includes(item?.status))return false
      return hasEmployeeFeatures(actor)&&!state.disabled?.includes('feedback')&&item?.authorId===userId&&!item.deletedAt&&item.status!=='隐藏'
    }
    const item=state.appeals?.items?.find(x=>x.id===message.appealId)
    if(!item||state.disabled?.includes('appeals'))return false
    if(isResult(message.type)&&!resultStates.appeal_update.includes(item.status))return false
    return message.type==='appeal_update'?item.createdBy===userId:canManage(state,actor)&&item.status==='待处理'
  }
  function select(state,userId,message){
    const pair=binding(state,userId)
    const route=routeFor(state,message,pair)
    if(route){
      const key=extra.subtopics[route.key]?'board_submission':extra.keyFor(message.type)
      const actor=findActor(state,userId)
      if(!active||pair?.appid!==appid||!pair.extra?.includes(key)||!allowed(actor)||
        !(route.key==='feedback_pending'?extra.feedbackOwner(state,actor,message):extra.eligible(state,actor,message,actors(state))))return
      if(Object.values(route.fields).includes('dutyTime')&&!extra.dutyEntry(state,message.dutyId,userId)?.time)return
      return {channel:'official',bindingRevision:pair.revision,routeRevision:route.revision}
    }
    if(!active||pair?.appid!==appid||!pair.events.includes(message.type)||!eligible(state,userId,message))return
    const selected={channel:'official',bindingRevision:pair.revision}
    if(isResult(message.type))selected.resultTemplate=62333
    return selected
  }
  async function deliver(row){
    const check=row.eventType==='official_check'
    const current=()=>{
      const state=store.get()
      if(check){
        const actor=state.accounts?.find(x=>x.id===row.userId)||config.users?.find(x=>x.id===row.userId)
        const pair=binding(state,row.userId)
        if(!canCheck(state,actor)||pair.revision!==row.bindingRevision||row.resultTemplate!==62333||
          !(Date.now()-Date.parse(row.createdAt)<lifetime))return null
        return {pair}
      }
      const message=state.feedback?.messages?.find(x=>x.id===row.messageId)
      if(!message||message.type!==row.eventType)return null
      const chosen=select(state,row.userId,message)
      if(!chosen||chosen.bindingRevision!==row.bindingRevision||chosen.resultTemplate!==row.resultTemplate||chosen.routeRevision!==row.routeRevision)return null
      return {message,pair:binding(state,row.userId),route:routeFor(state,message,binding(state,row.userId))}
    }
    const skip=()=>{row.status='skipped';row.error='official_unavailable'}
    if(!active||!row.bindingRevision||!current())return skip()
    try{
      if(row.routeRevision){
        if(checkedAt<=Date.now()-3600000)await inspect()
        const route=current()?.route
        if(!route)return skip()
        const matched=verified.get(route.id)
        if(!matched||matched.key!==route.key||JSON.stringify(matched.fields)!==JSON.stringify(route.fields)){
          row.status='failed';row.error='official_template_mismatch';return
        }
      }else if(check||(isResult(row.eventType)&&verifiedUntil<=Date.now())){
        await inspect()
        if(!verifiedUntil){row.status='failed';row.error='official_template_mismatch';return}
      }
      const credential=await access()
      if(check){
        const target=current()
        if(!target)return skip()
        const openid=target.pair.openid
        const info=await request('/cgi-bin/user/info?'+new URLSearchParams({access_token:credential,openid,lang:'zh_CN'}))
        if(info.errcode||info.openid!==openid||info.subscribe!==1){
          row.status='failed';row.error=info.subscribe===0?'official_unfollowed':'official_user_unconfirmed'
          if(Number.isInteger(info.errcode))row.wechatCode=info.errcode
          return
        }
      }
      // Recheck account, binding, actual record and permission after awaiting WeChat.
      const fresh=current()
      if(!fresh)return skip()
      const {message,pair,route}=fresh,t=route||templates[check?'feedback_status':message.type]
      const source=check?{subject:'服务号提醒自检',createdAt:stamp(),reference:'CS'+row.id.replace(/-/g,'').slice(0,16)}:
        {...(route?extra.all[route.key]:topics[message.type]),createdAt:message.createdAt,time:message.createdAt.slice(11,16),
        date:message.createdAt.slice(0,10),reference:(message.appealId||message.feedbackId||message.dutyId||message.sourceId||message.id).replace(/-/g,'').slice(0,32)}
      if(route?.key==='feedback_pending'){
        const item=store.get().feedback?.items?.find(x=>x.id===message.feedbackId)
        if(!item)return skip()
        source.authorLabel=item.authorMode==='real'?'实名用户':'匿名用户'
        source.subject='吐槽大会'
        source.createdAt=item.createdAt||message.createdAt
        source.date=source.createdAt.slice(0,10)
      }
      if(route&&message.type==='duty_reminder'){
        const entry=extra.dutyEntry(store.get(),message.dutyId,row.userId)
        if(!entry)return skip()
        source.dutyTime=entry.date+' '+entry.time
        source.date=entry.date
        source.subject='今日值日'
      }
      const data={}
      for(const [field,value] of Object.entries(t.fields))data[field]={value:source[value]}
      const payload={touser:pair.openid,template_id:t.id,client_msg_id:row.id.replace(/-/g,''),data}
      if(!check&&cfg.linkMiniProgram===true&&miniId)payload.miniprogram={appid:miniId,pagepath:'pages/messages/index'}
      const result=await request('/cgi-bin/message/template/send?access_token='+encodeURIComponent(credential),post(payload))
      ensure(Number.isInteger(result.errcode),'微信回执不明确')
      row.wechatCode=result.errcode
      if(result.errcode){
        if([40001,40014,42001].includes(result.errcode)&&!row.attempts){
          row.attempts=1;row.nextAt=Date.now()+2000;return
        }
        row.status='failed';row.error='official_rejected';return
      }
      row.status='sent';row.sentAt=new Date().toISOString();row.error=''
      if(result.msgid!=null)row.receipt=String(result.msgid)
    }catch{
      // Never spend a mini subscription or double-send on an ambiguous receipt.
      row.status='failed';row.error='official_unconfirmed'
    }
  }
  return {active,inspect,page,bind,unbind,status,select,deliver,testSelf,pairStart,pairFinish,preferences,configure}
}
module.exports={createOfficialAccount}
