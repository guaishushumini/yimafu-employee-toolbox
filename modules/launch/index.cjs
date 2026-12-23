const {randomBytes}=require('node:crypto')
const {allow,ensure,field,find,uid,pick}=require('../../server/common.cjs')
const access=require('../../server/access.cjs')
const {stamp}=require('../hr/matching.cjs')
const alipay=require('./alipay.cjs')
const editable=['待授权','待提交','已驳回','需处理']
const appId=s=>{
  ensure(typeof s==='string'&&/^\d{16}$/.test(s),'请填写 16 位支付宝应用 AppID')
  return s
}
const version=s=>{
  ensure(typeof s==='string'&&/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s),'版本号格式应为 1.0.0')
  return s
}
const isAdmin=u=>u.role==='admin'
const inScope=(u,r)=>isAdmin(u)||u.agencyId===r.agencyId
const operators={upload:'上传模板',build:'查询构建',detail:'核对版本',audit:'提交审核',online:'正式上架',check:'检查授权'}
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
  const busy=!!r.redeeming||!!r.step&&!(r.step==='detail'&&r.stage==='审核中')
  return {id,name,merchant,version,mode,stage,note,updated,rev,agencyName,history,desc,templateId,templateVersion,
    busy,started:!!r.started,awaiting:!!r.nonce&&r.expires>Date.now(),authorized:!!r.token,editable:manage&&!busy&&editable.includes(stage),canStart:manage&&!busy&&!!r.token&&['待提交','待上架'].includes(stage)}
}
function createLaunch({store,actors,demo,call=alipay.call}){
  const read=()=>store.get().launch||{rows:[]}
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
        appId:isAdmin(user)?cfg?.appId:'',templateId:cfg?.templateId||'',templateVersion:cfg?.templateVersion||'',
        rows:current.rows.filter(r=>inScope(user,r)).map(r=>r.id===activeId?{...show(r,manage),busy:true,canStart:false,editable:false}:show(r,manage))}
    }
    allow(manage)
    const s=structuredClone(store.get()),data=s.launch??={rows:[]}
    const rows=data.rows
    const save=(action,row)=>{
      log(s,user,action,row?.id)
      store.save(s)
      return {id:row?.id}
    }
    if(op==='configure'){
      allow(isAdmin(user)&&!demo)
      ensure(!activeId&&!rows.some(r=>show(r,true).busy),'有任务正在执行，请稍后再试')
      const id=appId(b.appId)
      ensure(!cfg||cfg.appId===id||!rows.some(r=>r.token||r.nonce&&r.expires>Date.now()),'请先处理原服务商的授权，再切换应用')
      const credentials=cfg&&cfg.appId===id&&!b.privateKey&&!b.publicKey?{pub:cfg.pub,secret:cfg.secret}:alipay.keys(b.privateKey,b.publicKey)
      data.config={...credentials,appId:id,templateId:b.templateId?appId(b.templateId):'',templateVersion:b.templateId&&b.templateVersion?version(b.templateVersion):''}
      return save('保存服务商设置')
    }
    const r=op==='save'&&!b.id?{id:uid(),agencyId:user.agencyId,agencyName:user.agencyName,rev:0,history:[]}:find(rows.filter(x=>inScope(user,x)),b.id)
    if(r.rev)ensure(r.rev===b.rev,'任务有变化，请刷新后重试',409)
    ensure(r.id!==activeId&&!show(r,manage).busy,'任务正在执行，请稍后刷新',409)
    if(op==='save'){
      ensure(!r.rev||editable.includes(r.stage),'当前进度不允许编辑')
      const name=field(b.name,40),merchant=appId(b.merchant),v=version(b.version)
      const mode=pick(b.mode,['existing','template']),desc=field(b.desc,500)
      const len=desc.replace(/[^\x00-\xff]/g,'xx').length
      ensure(len>=30&&len<=500,'版本说明需要 30 到 500 个字符，每个汉字计 2 个字符')
      ensure(merchant!==cfg?.appId,'请填写商户小程序的 AppID')
      ensure(!rows.some(x=>x!==r&&x.agencyId===r.agencyId&&x.merchant===merchant&&x.version===v),'该商户的版本已存在，请打开原任务')
      ensure((!r.token&&!r.started)||(r.merchant===merchant&&r.version===v&&r.mode===mode),'授权后如需更换应用或版本，请新建任务')
      if(!r.rev)rows.unshift(r)
      if(!r.token&&!r.started){
        ensure(mode!=='template'||cfg?.templateId,'请管理员先配置在架模板')
        Object.assign(r,{templateId:mode==='template'?cfg.templateId:'',templateVersion:mode==='template'?cfg.templateVersion:'',nonce:null})
      }
      Object.assign(r,{name,merchant,version:v,mode,desc})
      if(!r.token)r.nonce=null
      if(!r.token)event(r,'待授权','请商户使用支付宝扫码，选择对应的小程序。')
      else event(r,r.stage,'资料已更新，请核对支付宝版本状态。')
      return save(b.id?'更新任务':'新增任务',r)
    }
    if(op==='remove'){
      ensure(r.stage==='待授权'&&!r.token&&!r.started,'只能删除未提交的授权草稿')
      rows.splice(rows.indexOf(r),1)
      return save('删除草稿',r)
    }
    ensure(cfg&&!demo,'请管理员先完成支付宝服务商设置')
    if(op==='authorize'){
      ensure(r.stage==='待授权'&&!r.token&&r.merchant!==cfg.appId,'当前任务无法申请授权')
      r.nonce=randomBytes(32).toString('hex')
      r.expires=Date.now()+900000;r.actor=user.id;r.rev++
      save('生成授权链接',r)
      return {url:alipay.authorization(cfg.appId,r.nonce)}
    }
    ensure(r.token,'请先完成商户授权')
    if(op==='sync'||op==='submit'){
      if(op==='submit'){
        ensure(b.agree===true&&show(r,true).canStart,'请确认商户、资料和版本状态后再提交',409)
        ensure(!rows.some(x=>x!==r&&x.merchant===r.merchant&&x.step),'该应用有任务正在执行，请稍后再试',409)
        r.started=true
        r.intent=r.stage==='待上架'?'online':'audit'
        event(r,'检查中',r.intent==='online'?'上架前核对授权和审核状态。':'核对授权并准备提交审核。')
      }else{
        r.intent='sync'
        event(r,'同步中','正在查询支付宝平台记录。')
      }
      Object.assign(r,{actor:user.id,step:'check',at:Date.now(),attempts:0})
      return save(op==='sync'?'同步状态':r.intent==='online'?'确认上架':'确认提审并自动上架',r)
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
      const id=task.id,op=task.step,write=['upload','audit','online'].includes(op)
      function change(fn){
        const s=structuredClone(store.get()),r=find(s.launch.rows,id)
        fn(r,s)
        store.save(s)
      }
      const stop=(r,message)=>{r.step='';event(r,'需处理',message)}
      const paused=r=>stop(r,'账号或模块权限已变更，任务已暂停。请由有权限的经办人同步进度。')
      if(!valid(task.actor,task))return change(paused)
      const body={app_version:task.version}
      if(op==='check'){delete body.app_version;body.app_auth_token=task.token}
      if(op==='upload'){
        body.template_id=task.templateId
        if(task.templateVersion)body.template_version=task.templateVersion
        body.ext=JSON.stringify({merchantName:task.name,appId:task.merchant})
      }
      if(op==='audit')Object.assign(body,{version_desc:task.desc,auto_online:'true',speed_up:'false'})
      if(write)change((r,s)=>{
        if(op==='upload')r.uploadRequested=true
        r.step=''
        r.interrupted=op
        r.rev++
        log(s,{name:actors().find(a=>a.id===task.actor).name},operators[op],id)
      })
      const rev=read().rows.find(x=>x.id===id).rev
      let res,error
      try{res=await call(src.config,op,body,op==='check'?undefined:task.token)}catch(e){error=e}
      change(r=>{
        if(r.rev!==rev)return
        delete r.interrupted
        r.step=''
        if(!valid(task.actor,r))return paused(r)
        const next=(step,stage,note,wait=0)=>{
          r.step=step;r.at=Date.now()+wait
          r.attempts=step===op?task.attempts+1:0
          event(r,stage,note)
        }
        if(error){
          if(error.refusal&&op==='upload')r.uploadRequested=false
          if(error.refusal&&op==='check'&&/invalid.app.auth.token|auth.token.invalid/i.test(error.refusal)){
            delete r.token;return event(r,'待授权','授权已失效，请重新授权。')
          }
          if(!write&&!error.refusal&&task.attempts<3)return next(op,task.stage,'暂时无法查询，稍后自动重试。',15000)
          if(error.refusal&&['audit','upload'].includes(op))return event(r,'待提交',error.refusal)
          return stop(r,error.refusal||operators[op]+'未得到可信结果，请核对支付宝后台并同步，系统不会重复提交。')
        }
        if(op==='check'){
          if(res.auth_app_id!==r.merchant||res.status!=='valid'){
            delete r.token
            return event(r,'待授权','商户授权已失效或不匹配，请重新扫码。')
          }
          if(r.mode==='template'&&!r.uploaded){
            if(r.uploadRequested)return next('build','构建中','正在确认模板构建结果。')
            if(r.intent==='audit')return next('upload','构建中','即将根据服务商模板生成版本。')
            return event(r,'待提交','商户已授权，提交后自动生成版本。')
          }
          return next('detail','检查中','正在核对支付宝版本。')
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
        if(r.intent!=='audit')return event(r,'待提交','开发版本已确认，提交前请检查应用资料。')
        if(scan==='NAN'&&task.attempts<40)return next('detail','检查中','安全扫描中，通过后将自动提交。',15000)
        if(scan!=='TRUE')return stop(r,'未确认安全扫描通过，请至开放平台处理后同步。')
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
