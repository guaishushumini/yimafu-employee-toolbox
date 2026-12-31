const {boardMessage}=require('../../server/message-delivery.cjs')
const {randomBytes}=require('node:crypto')
const {allow,ensure,field,find,uid,pick}=require('../../server/common.cjs')
const access=require('../../server/access.cjs')
const {merchants,typeOf}=require('../../server/merchants.cjs')
const {stamp}=require('../hr/matching.cjs')
const alipay=require('./alipay.cjs')
const merchantTools=require('./merchant.cjs')
const editable=['待创建','待授权','待提交','已驳回','需处理']
const appId=s=>{
  ensure(typeof s==='string'&&/^\d{16}$/.test(s),'请填写 16 位支付宝应用 AppID')
  return s
}
const version=s=>{
  ensure(typeof s==='string'&&/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s),'版本号格式应为 1.0.0')
  return s
}
function compatible(theme,cfg){
  if(!theme?.minVersion)return !!theme
  if(!cfg?.shopTemplateId||!cfg.shopTemplateVersion)return false
  const required=theme.minVersion.split('.').map(Number)
  const actual=cfg.shopTemplateVersion.split('.').map(Number)
  const diff=actual.findIndex((part,i)=>part!==required[i])
  return diff===-1||actual[diff]>required[diff]
}
const isAdmin=u=>u.role==='admin'
// "actor" changes as a task progresses. Visibility follows the original
// creator, including when a task returns from an assigned merchant.
const inScope=(u,r)=>isAdmin(u)||u.agencyId===r.agencyId&&
  (u.role!=='agent'||!!u.id&&u.id===r.createdBy)
const operators={create:'代创建小程序',order:'查询申请单',requirements:'查询资质',experience:'生成体验版',preview:'查询体验版',
  upload:'上传模板',build:'查询构建',detail:'核对版本',audit:'提交审核',online:'正式上架',check:'检查授权'}
const orderPattern=/^[A-Za-z0-9_-]{1,80}$/
const pendingOrder=r=>!!r.outOrderNo&&!r.merchant
const templateMode=r=>r.mode==='template'||r.mode==='shop'
function event(row,stage,note){
  if(row.stage!==stage||row.note!==note){
    row.updated=stamp()
    row.history.unshift({stage,note,time:row.updated})
    row.history.length=Math.min(row.history.length,50)
  }
  Object.assign(row,{stage,note})
  row.rev++
}
function log(s,user,action,ref=''){
  s.logs.unshift({time:stamp(),by:user.name,action:'支付宝小程序 · '+action,ref})
  s.logs.length=Math.min(s.logs.length,10000)
}
function show(r,manage){
  const {id,name,merchant,version,mode,updated,stage,note,rev,agencyName,history,desc,templateId,templateVersion}=r
  const busy=!!r.redeeming||!!r.step&&!(r.step==='detail'&&r.stage==='审核中')&&!(r.step==='order'&&r.stage==='待商户确认')
  return {id,name,merchant,version,mode,stage,note,updated,rev,agencyName,history,desc,templateId,templateVersion,
    ownerId:r.agencyId,appName:r.appName,design:r.shop?.id,uploaded:!!r.uploaded,created:!!r.created,
    ...(manage?{shop:r.shop,orderNo:r.orderNo,outOrderNo:r.outOrderNo,preview:r.preview}:{}),
    busy,started:!!r.started,awaiting:!!r.nonce&&r.expires>Date.now(),authorized:!!r.token,
    editable:manage&&!busy&&editable.includes(stage)&&!pendingOrder(r)&&(!r.shop||!r.uploadRequested),
    canStart:manage&&!busy&&!!r.token&&['待提交','待上架'].includes(stage)}
}
function createLaunch({store,actors,demo,wechat,call=alipay.call}){
  const read=()=>store.get().launch||{rows:[]}
  let nextConfigCheck=0
  async function checkConfig(cfg,user){
    ensure(Date.now()>=nextConfigCheck,'请稍后再检测',429)
    nextConfigCheck=Date.now()+10000
    // Use only the saved ISV configuration. No merchant token, draft or input files.
    let status='ok'
    try{await call(cfg,'categories',{is_filter:true})}
    catch(e){
      if(!e.refusal)status='unverified'
      else if(e.subCode==='isv.not-online-app')status='offline'
      else if(/invalid-signature|invalid-sign$/.test(e.subCode||''))status='signature'
      else status='refused'
    }
    const latest=read().config
    const actor=actors().find(a=>a.id===user.id)
    allow(actor&&isAdmin(actor)&&access.enabled(store.get(),actor)&&!store.get().disabled.includes('launch'))
    ensure(latest?.appId===cfg.appId&&latest.secret===cfg.secret&&latest.pub===cfg.pub,'配置已变更，请重新检测',409)
    return {appId:cfg.appId,status}
  }
  const valid=(actorId,row)=>{
    const s=store.get(),actor=actors().find(a=>a.id===actorId)
    if(demo||s.disabled.includes('launch')||!access.enabled(s,actor))return false
    const u=access.identity(s,actor)
    return u.grants.launch===2&&inScope(u,row)
  }
  function handle(user,op,b){
    const manage=user.grants.launch===2
    allow(user.grants.launch>0&&!store.get().disabled.includes('launch'))
    const current=read(),cfg=current.config
    if(op==='list'){
      return {manage,configured:!!cfg,admin:isAdmin(user),callback:alipay.callback,
        designs:merchantTools.catalog.filter(t=>user.role!=='merchant'||t.kind===user.kind).map(t=>({...t,compatible:compatible(t,cfg)})),
        merchants:isAdmin(user)?merchants(store.get()).filter(u=>typeOf(u).business==='launch').map(u=>({id:u.id,name:u.name,code:u.code,kind:typeOf(u).kind,disabled:u.disabled})):[],
        shopTemplateId:cfg?.shopTemplateId||'',shopTemplateVersion:cfg?.shopTemplateVersion||'',
        appId:isAdmin(user)?cfg?.appId:'',templateId:cfg?.templateId||'',templateVersion:cfg?.templateVersion||'',
        rows:current.rows.filter(r=>inScope(user,r)).map(r=>r.id===activeId?{...show(r,manage),busy:true,canStart:false,editable:false}:show(r,manage))}
    }
    allow(manage)
    if(op==='checkConfig'){
      allow(isAdmin(user)&&!demo)
      ensure(cfg&&b.appId===cfg.appId,'请先保存服务商设置，或刷新后重试',409)
      return checkConfig(cfg,user)
    }
    const s=structuredClone(store.get()),data=s.launch??={rows:[]}
    const rows=data.rows
    const save=(action,row)=>{
      log(s,user,action,row?.id)
      if(op==='submit'&&wechat){
        const users=actors()
        const ids=users.filter(u=>u.role!=='merchant'&&valid(u.id,row)).map(u=>u.id)
        boardMessage(s,{users,wechat},ids,'小程序上架提醒','有新的上架任务提交，请进入板块查看',row.id)
      }
      store.save(s)
      if(op==='submit')wechat?.processSoon()
      return {id:row?.id}
    }
    if(op==='configure'){
      allow(isAdmin(user)&&!demo)
      ensure(!activeId&&!rows.some(r=>show(r,true).busy),'有任务正在执行，请稍后再试')
      const id=appId(b.appId)
      ensure(!cfg||cfg.appId===id||!rows.some(r=>r.token||pendingOrder(r)||r.nonce&&r.expires>Date.now()),'请先处理原服务商的代创建或授权，再切换应用')
      const credentials=cfg&&cfg.appId===id&&!b.privateKey&&!b.publicKey?{pub:cfg.pub,secret:cfg.secret}:alipay.keys(b.privateKey,b.publicKey)
      data.config={...credentials,appId:id,templateId:b.templateId?appId(b.templateId):'',templateVersion:b.templateId&&b.templateVersion?version(b.templateVersion):'',
        shopTemplateId:b.shopTemplateId?appId(b.shopTemplateId):'',shopTemplateVersion:b.shopTemplateId&&b.shopTemplateVersion?version(b.shopTemplateVersion):''}
      return save('保存服务商设置')
    }
    const r=op==='save'&&!b.id?{id:uid(),createdBy:user.id,agencyId:user.agencyId,agencyName:user.agencyName,rev:0,history:[]}:find(rows.filter(x=>inScope(user,x)),b.id)
    if(r.rev)ensure(r.rev===b.rev,'任务有变化，请刷新后重试',409)
    ensure(r.id!==activeId&&!show(r,manage).busy,'任务正在执行，请稍后刷新',409)
    if(op==='save'&&!b.id&&b.copyFrom){
      const original=find(rows.filter(x=>inScope(user,x)),b.copyFrom)
      ensure(original.shop&&original.uploaded&&original.merchant===b.merchant&&original.appName===b.appName&&b.mode==='shop','请核对原任务的小程序身份')
      const previous=original.version.split('.').map(Number),v=version(b.version).split('.').map(Number)
      const changed=v.findIndex((n,i)=>n!==previous[i])
      ensure(changed!==-1&&v[changed]>previous[changed],'新版本号必须高于原版本')
      Object.assign(r,{agencyId:original.agencyId,agencyName:original.agencyName,origin:original.origin})
    }
    const owner=merchants(s).find(u=>u.id===r.agencyId)
    if(op==='assign'){
      allow(isAdmin(user))
      ensure(!r.step&&!r.redeeming&&!(r.nonce&&r.expires>Date.now()),'任务处理中或正在等待授权，请稍后再试')
      const target=b.merchantId?find(merchants(s),b.merchantId):null
      ensure(b.agree===true&&(!target||!target.disabled&&typeOf(target).business==='launch'),'请确认关联的商户及业务')
      if(target&&r.shop)ensure(typeOf(target).kind===merchantTools.catalog.find(t=>t.id===r.shop.id).kind,'商户类型与门店模板不匹配')
      if(target){
        ensure(!rows.some(x=>x!==r&&x.agencyId===target.id&&(r.merchant?x.merchant===r.merchant&&x.version===r.version:!x.merchant&&x.appName===r.appName)),'目标商户已有该版本或申请')
        ensure(!owner,'请先解除原商户关联')
        r.origin={id:r.agencyId,name:r.agencyName}
      }else ensure(owner,'任务尚未关联商户')
      r.agencyId=target?.id??r.origin?.id??'unassigned'
      r.agencyName=target?.name??r.origin?.name??''
      if(!target)delete r.origin
      r.rev++
      return save(target?'关联商户 · '+target.code:'解除商户关联 · '+owner.code,r)
    }
    if(op==='save'){
      ensure(!r.rev||show(r,true).editable,'当前进度不允许编辑')
      const mode=pick(b.mode,['existing','template','shop']),desc=field(b.desc,500)
      const shop=mode==='shop'?merchantTools.shop(b.shop):null
      if(owner&&shop)allow(typeOf(owner).kind===merchantTools.catalog.find(t=>t.id===shop.id).kind)
      if(user.role==='merchant')allow(!!shop||mode==='existing'||r.mode===mode)
      const name=field(b.name,40),merchant=shop&&!b.merchant?'':appId(b.merchant),v=version(b.version)
      const appName=shop?merchantTools.appName(b.appName):undefined
      const len=desc.replace(/[^\x00-\xff]/g,'xx').length
      ensure(len>=30&&len<=500,'版本说明需要 30 到 500 个字符，每个汉字计 2 个字符')
      ensure(merchant!==cfg?.appId,'请填写商户小程序的 AppID')
      ensure(!rows.some(x=>x!==r&&x.agencyId===r.agencyId&&(merchant?x.merchant===merchant&&x.version===v:!x.merchant&&x.appName===appName)),'该商户的版本或申请已存在，请打开原任务')
      ensure((!r.token&&!r.started&&!r.created)||(r.merchant===merchant&&r.version===v&&r.mode===mode&&r.appName===appName),'申请或授权后如需更换应用或版本，请新建任务')
      if(!r.rev)rows.unshift(r)
      if(!r.token&&!r.started){
        ensure(mode!=='template'||cfg?.templateId,'请管理员先配置在架模板')
        Object.assign(r,{templateId:mode==='template'?cfg.templateId:'',templateVersion:mode==='template'?cfg.templateVersion:'',nonce:null})
      }
      Object.assign(r,{name,merchant,version:v,mode,desc,appName,shop})
      if(!r.token)r.nonce=null
      if(!merchant)event(r,'待创建','请核对门店设计，填写企业资料并确认代创建。')
      else if(!r.token)event(r,'待授权','请商户使用支付宝扫码，选择对应的小程序。')
      else event(r,r.stage,'资料已更新，请核对支付宝版本状态。')
      return save(b.id?'更新任务':'新增任务',r)
    }
    if(op==='remove'){
      ensure(['待创建','待授权'].includes(r.stage)&&!r.token&&!r.started&&!r.created&&!pendingOrder(r),'只能删除未提交的草稿')
      rows.splice(rows.indexOf(r),1)
      return save('删除草稿',r)
    }
    ensure(cfg&&!demo,'请管理员先完成支付宝服务商设置')
    if(op==='create'){
      ensure(r.shop&&!r.merchant&&r.stage==='待创建'&&!r.outOrderNo&&b.agree===true,'请确认代创建资料与商户委托',409)
      ensure(!rows.some(x=>x!==r&&pendingOrder(x)&&x.appName===r.appName),'该名称已有代创建申请，请核实后再操作')
      r.outOrderNo=randomBytes(16).toString('hex')
      r.application=merchantTools.application(b,r.appName,r.outOrderNo)
      Object.assign(r,{actor:user.id,step:'create',at:Date.now(),attempts:0})
      event(r,'创建中','正在向支付宝提交代创建申请。')
      return save('确认代创建',r)
    }
    if(op==='order'){
      ensure(pendingOrder(r),'没有待核实的代创建申请')
      if(!r.orderNo){
        ensure(typeof b.orderNo==='string'&&orderPattern.test(b.orderNo),'请填写支付宝返回的申请单号')
        r.candidateOrder=b.orderNo
      }
      Object.assign(r,{actor:user.id,step:'order',at:Date.now(),attempts:0})
      event(r,'同步中','正在向支付宝查询申请单。')
      return save('查询代创建进度',r)
    }
    if(op==='authorize'){
      ensure(r.stage==='待授权'&&!r.token&&r.merchant!==cfg.appId,'当前任务无法申请授权')
      r.nonce=randomBytes(32).toString('hex')
      r.expires=Date.now()+900000;r.actor=user.id;r.rev++
      save('生成授权链接',r)
      return {url:alipay.authorization(cfg.appId,r.nonce)}
    }
    ensure(r.token,'请先完成商户授权')
    if(op==='categories'||op==='requirements'){
      const code=op==='requirements'?merchantTools.category(b.category):''
      return call(cfg,op,code?{category_code_list:[code]}:{is_filter:true},r.token).then(data=>{
        allow(valid(user.id,r))
        ensure(read().rows.find(x=>x.id===r.id)?.rev===r.rev,'任务发生变化，请刷新',409)
        return code?merchantTools.requirements(data,code):{choices:merchantTools.categories(data)}
      },error=>ensure(false,error.refusal||'暂时无法查询支付宝类目，请稍后再试',502))
    }
    if(['sync','submit','generate','experience','preview'].includes(op)){
      if(op!=='sync'){
        ensure(b.agree===true&&show(r,true).canStart,'请确认商户、资料和版本状态后再提交',409)
        ensure(!rows.some(x=>x!==r&&x.merchant===r.merchant&&x.step),'该应用有任务正在执行，请稍后再试',409)
        r.started=true
        if(op==='generate'){
          ensure(r.shop&&!r.uploadRequested&&r.stage==='待提交'&&cfg.shopTemplateId,'请先配置门店模板，并核对版本状态')
          const theme=merchantTools.catalog.find(t=>t.id===r.shop.id)
          ensure(compatible(theme,cfg),'请先绑定已上架的 1.1.0 或更高版本门店模板，再生成此版本',409)
          Object.assign(r,{templateId:cfg.shopTemplateId,templateVersion:cfg.shopTemplateVersion,intent:'generate'})
        }else if(op==='experience'||op==='preview'){
          ensure(r.shop&&r.uploaded&&r.stage==='待提交','请先生成开发版本')
          r.intent=op
        }else{
          r.intent=r.stage==='待上架'?'online':'audit'
          if(r.shop&&r.intent==='audit'){
            ensure(r.uploaded,'请先生成开发版本')
            r.materials=merchantTools.materials(b.materials,r)
          }
        }
        event(r,'检查中','核对授权，准备'+({generate:'生成版本',experience:'生成体验版',preview:'查询体验版',online:'正式上架',audit:'提交审核'})[r.intent]+'。')
      }else{
        r.intent='sync'
        event(r,'同步中','正在查询支付宝平台记录。')
      }
      Object.assign(r,{actor:user.id,step:'check',at:Date.now(),attempts:0})
      return save(({sync:'同步状态',generate:'确认生成版本',experience:'申请体验版',preview:'查询体验版',online:'确认上架',audit:'确认提审并自动上架'})[r.intent],r)
    }
    ensure(false,'无此操作',404)
  }
  async function callback(params){
    const nonce=params.get('state'),code=params.get('app_auth_code')
    if(!/^[a-f0-9]{64}$/.test(nonce||'')||!code||code.length>512)return false
    const s=structuredClone(store.get()),cfg=s.launch?.config,r=s.launch?.rows.find(x=>x.nonce===nonce)
    if(!cfg||!r||r.expires<=Date.now()||!valid(r.actor,r)||(params.has('app_id')&&params.get('app_id')!==cfg.appId))return false
    r.nonce=null;r.redeeming=true;r.rev++;store.save(s)
    let auth
    try{auth=await call(cfg,'redeem',{grant_type:'authorization_code',code})}catch{}
    const latest=structuredClone(store.get()),row=latest.launch.rows.find(x=>x.id===r.id)
    if(!row||row.rev!==r.rev)return false
    row.redeeming=false
    const ok=valid(row.actor,row)&&auth?.auth_app_id===row.merchant&&typeof auth.app_auth_token==='string'&&!!auth.app_auth_token
    if(ok){
      row.token=auth.app_auth_token
      event(row,row.started?'需处理':'待提交',row.started?'已重新授权，请同步支付宝状态。':'商户已授权，可确认版本并提交。')
    }else event(row,'待授权','授权未完成，请重新生成授权码并核对商户 AppID。')
    log(latest,{name:'支付宝授权回调'},ok?'商户已授权':'授权未完成',row.id)
    store.save(latest)
    return ok
  }

  // Each worker iteration performs one gateway call. Persist an uncertain status
  // before every external write. A restart may resume queries, never that write.
  let running=false,activeId=''
  async function tick(){
    if(running||demo)return
    running=true
    try{
      const src=read()
      const task=src.rows.filter(r=>r.step&&r.at<=Date.now()).sort((a,b)=>a.at-b.at)[0]
      if(!task)return
      activeId=task.id
      const id=task.id,op=task.step,write=['create','upload','experience','audit','online'].includes(op)
      function change(fn){
        const s=structuredClone(store.get()),r=find(s.launch.rows,id)
        fn(r,s)
        if(!r.step||r.intent!=='audit')delete r.materials
        if(r.step!=='create')delete r.application
        store.save(s)
      }
      const stop=(r,message)=>{r.step='';event(r,'需处理',message)}
      const paused=r=>stop(r,'账号或模块权限已变更，任务已暂停。请由有权限的经办人同步进度。')
      if(!valid(task.actor,task))return change(r=>{
        if(op==='create'){delete r.outOrderNo;r.step='';return event(r,'待创建','权限已变更，未提交代创建申请。')}
        paused(r)
      })
      let body={app_version:task.version}
      if(op==='create')body=task.application
      if(op==='order')body={order_no:task.orderNo||task.candidateOrder}
      if(op==='requirements')body={category_code_list:[task.materials.fields.mini_category_ids]}
      if(op==='check'){delete body.app_version;body.app_auth_token=task.token}
      if(op==='upload'){
        body.template_id=task.templateId
        if(task.templateVersion)body.template_version=task.templateVersion
        // version.upload replaces the entire ext.json. getExtConfigSync returns its ext field.
        const ext={merchantName:task.name,appId:task.merchant,...(task.shop?{shop:task.shop}:{})}
        body.ext=JSON.stringify({extEnable:true,ext})
      }
      if(op==='audit')Object.assign(body,task.materials?.fields,task.materials?{files:task.materials.files}:{},
        {version_desc:task.desc,auto_online:'true',speed_up:'false'})
      if(write)change((r,s)=>{
        if(op==='upload')r.uploadRequested=true
        r.step=''
        r.interrupted=op
        r.rev++
        log(s,{name:actors().find(a=>a.id===task.actor).name},operators[op],id)
      })
      const rev=read().rows.find(x=>x.id===id).rev
      let res,error
      try{res=await call(src.config,op,body,['create','order','check'].includes(op)?undefined:task.token)}catch(e){error=e}
      change(r=>{
        if(r.rev!==rev)return
        delete r.interrupted
        r.step=''
        if(!valid(task.actor,r)){
          // Keep the reference for a newly authorized operator to query, without resuming a write.
          if(op==='create'&&!error&&typeof res?.order_no==='string'&&orderPattern.test(res.order_no))r.orderNo=res.order_no
          return paused(r)
        }
        const next=(step,stage,note,wait=0)=>{
          r.step=step;r.at=Date.now()+wait
          r.attempts=step===op?task.attempts+1:0
          event(r,stage,note)
        }
        if(error){
          if(op==='create'&&error.refusal&&!error.uncertain){
            delete r.outOrderNo
            return event(r,'待创建',error.refusal)
          }
          if(error.refusal&&!error.uncertain&&op==='upload')r.uploadRequested=false
          if(error.refusal&&op==='check'&&/invalid.app.auth.token|auth.token.invalid/i.test(error.refusal)){
            delete r.token;return event(r,'待授权','授权已失效，请重新授权。')
          }
          if(!write&&!error.refusal&&task.attempts<3)return next(op,task.stage,'暂时无法查询，稍后自动重试。',15000)
          if(error.refusal&&!error.uncertain&&['audit','upload','requirements','experience','preview'].includes(op))return event(r,'待提交',error.refusal)
          return stop(r,error.refusal||operators[op]+'未得到可信结果，请核对支付宝后台并同步，系统不会重复提交。')
        }
        if(op==='create'){
          if(typeof res.order_no!=='string'||!orderPattern.test(res.order_no))return stop(r,'未获得有效申请单号，请核对支付宝后台后补录单号查询。')
          r.orderNo=res.order_no
          return next('order','待商户确认','已受理，请商户登录支付宝确认创建。',30000)
        }
        if(op==='order'){
          if(res.order_no!==body.order_no||res.out_order_no!==r.outOrderNo)return stop(r,'申请单与外部单号不匹配，请核对支付宝申请记录。')
          r.orderNo=res.order_no
          delete r.candidateOrder
          if(res.status==='PROCESS'){
            if(task.attempts>=288)return stop(r,'商户尚未确认，请联系商户后手动查询。')
            return next('order','待商户确认','请商户在支付宝确认创建，确认后自动获取 AppID。',300000)
          }
          if(['TIMEOUT','REJECTED'].includes(res.status)){
            delete r.orderNo
            delete r.outOrderNo
            return event(r,'待创建',res.status==='TIMEOUT'?'商户确认已超时，请核实后重新申请。':'商户已拒绝申请，请与商户核实。')
          }
          if(res.status!=='AGREED'||typeof res.min_app_id!=='string'||!/^\d{16}$/.test(res.min_app_id)||res.min_app_id===src.config.appId)
            return stop(r,'未确认有效的小程序 AppID，请核实申请进度。')
          if(read().rows.some(x=>x.id!==id&&x.agencyId===r.agencyId&&x.merchant===res.min_app_id&&x.version===r.version))
            return stop(r,'该应用版本已有任务，请核对现有记录。')
          r.merchant=res.min_app_id
          r.created=true
          return event(r,'待授权','商户已确认创建，已获取 AppID。请继续扫码授权。')
        }
        if(op==='check'){
          if(res.auth_app_id!==r.merchant||res.status!=='valid'){
            delete r.token
            return event(r,'待授权','商户授权已失效或不匹配，请重新扫码。')
          }
          if(templateMode(r)&&!r.uploaded){
            if(r.uploadRequested)return next('build','构建中','正在确认模板构建结果。')
            if(r.intent==='generate'||(r.intent==='audit'&&!r.shop))return next('upload','构建中','即将根据服务商模板生成版本。')
            return event(r,'待提交','商户已授权，提交后自动生成版本。')
          }
          if(r.intent==='preview')return next('preview','检查中','查询体验版状态。')
          return next('detail','检查中','正在核对支付宝版本。')
        }
        if(op==='experience')return next('preview','检查中','等待体验版生成。',5000)
        if(op==='preview'){
          if(typeof res.exp_qr_code_url==='string'&&/^https:\/\/[a-z0-9.-]+\//i.test(res.exp_qr_code_url)&&res.exp_qr_code_url.length<=2048){
            r.preview=res.exp_qr_code_url
            return event(r,'待提交','体验版已生成，请打开详情查看二维码，核对后准备提审。')
          }
          if(task.attempts<10)return next('preview','检查中','等待体验版生成。',5000)
          return event(r,'待提交','尚无体验版二维码，请稍后在详情中查询。')
        }
        if(op==='requirements'){
          try{merchantTools.verifyMaterials(res,r.materials)}catch(e){
            return event(r,'待提交',e.status?e.message:'未获得资质要求，请核对类目。')
          }
          return next('audit','提审中','已检查类目资质，准备提交审核。')
        }
        if(op==='upload'||op==='build'){
          const status=String(res.create_status||res.build_status)
          if(['3','5'].includes(status)||['3','5'].includes(String(res.build_status))){
            r.uploadRequested=false
            return event(r,'待提交','模板构建失败或超时，请在支付宝开放平台检查后重试。')
          }
          if(status==='6'||String(res.version_created).toLowerCase()==='true'||(status==='2'&&String(res.need_rotation)==='false'&&res.version_created==null)){
            r.uploaded=true
            return next('detail','检查中','版本构建完成，正在检查安全扫描结果。')
          }
          if(task.attempts>=60||String(res.need_rotation)==='false')return stop(r,'暂未确认版本创建成功，请核对支付宝构建结果并同步。')
          return next('build','构建中','正在等待支付宝生成商户版本。',10000)
        }
        if(op==='audit'||op==='online'){
          delete r.preview
          r.intent='sync'
          return next('detail',op==='audit'?'审核中':'上架中',op==='audit'?'支付宝已受理，通过后自动上架。':'支付宝已受理，正在核对发布结果。',15000)
        }
        if(res.app_version!==r.version)return stop(r,'支付宝返回的版本不一致，已停止处理。')
        const state=res.status,scan=String(res.scan_result).toUpperCase()
        if(state==='RELEASE')return event(r,'已上架','支付宝已确认版本上架。')
        if(state==='AUDIT_REJECT')return event(r,'已驳回',alipay.reason(res.reject_reason)||'请到支付宝开放平台查看驳回原因并修改版本。')
        if(state==='AUDITING'){
          if(task.attempts>=336)return stop(r,'仍在审核，请手动同步最新进度。')
          return next('detail','审核中','等待支付宝审核结果。',1800000)
        }
        if(state==='WAIT_RELEASE'){
          if(r.intent==='online'&&String(res.can_release)!=='false')return next('online','上架中','审核已通过，准备正式上架。')
          if(String(res.can_release)==='false')return stop(r,'支付宝暂不允许上架，请前往开放平台核对。')
          return event(r,'待上架','请确认发布条件并完成上架。')
        }
        if(state!=='INIT')return stop(r,({GRAY:'灰度发布中',OFFLINE:'版本已下架',AUDIT_OFFLINE:'平台已下架',BASE_AUDIT_PASS:'已通过准入审核'})[state]||'请前往支付宝开放平台核对当前版本。')
        if(r.intent==='experience')return next('experience','检查中','正在生成体验版。')
        if(r.intent!=='audit')return event(r,'待提交','开发版本已确认，提交前请检查应用资料。')
        if(scan==='NAN'&&task.attempts<40)return next('detail','检查中','安全扫描中，通过后将自动提交。',15000)
        if(scan!=='TRUE')return stop(r,'未确认安全扫描通过，请至开放平台处理后同步。')
        if(r.shop)return next('requirements','检查中','正在核对经营类目所需资质。')
        return next('audit','提审中','版本检查通过，准备提交审核。')
      })
    }finally{running=false;activeId=''}
  }
  function start(){
    if(demo)return
    if(read().rows.some(x=>x.redeeming||x.interrupted)){
      const s=structuredClone(store.get())
      for(const r of s.launch.rows)if(r.redeeming){r.redeeming=false;event(r,'待授权','请重新生成商户授权链接。')}
      for(const r of s.launch.rows)if(r.interrupted){
        event(r,'需处理',operators[r.interrupted]+'结果待确认，请先同步支付宝状态。')
        delete r.interrupted
      }
      store.save(s)
    }
    const timer=setInterval(()=>tick().catch(()=>console.error('小程序进度同步异常')),2000)
    timer.unref()
    return timer
  }
  return {handle,callback,tick,start}
}
module.exports={createLaunch}
