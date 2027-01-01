process.env.TZ='Asia/Shanghai'
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const {ensure,allow}=require('./common.cjs')
const {createStore,createSessionStore,createOfficialStore}=require('./store.cjs')
const access=require('./access.cjs')
const {setupFor,upgradeProviders,entryFor}=require('./provider.cjs')
const {dispatch}=require('./platform.cjs')
const album=require('../modules/album/index.cjs')
const peopleSync=require('./people-sync.cjs')
const root=path.join(__dirname,'..')
const web=path.join(root,'web')
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.pdf':'application/pdf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.webmanifest':'application/manifest+json; charset=utf-8','.json':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8','.zip':'application/zip','.exe':'application/vnd.microsoft.portable-executable','.apk':'application/vnd.android.package-archive'}
const virtualDownloads={
  '/assets/downloads/yimafu-workbench-windows-1.0.0.exe':{file:'/assets/downloads/yimafu-workbench-windows-1.0.0.exe.txt',type:mime['.exe'],name:'yimafu-workbench-windows-1.0.0.exe'},
  '/assets/downloads/yimafu-workbench-windows-1.1.0.exe':{file:'/assets/downloads/yimafu-workbench-windows-1.1.0.exe.txt',type:mime['.exe'],name:'yimafu-workbench-windows-1.1.0.exe'},
  '/assets/downloads/yimafu-workbench-windows-1.2.0.exe':{file:'/assets/downloads/yimafu-workbench-windows-1.2.0.exe.txt',type:mime['.exe'],name:'yimafu-workbench-windows-1.2.0.exe'},
  '/assets/downloads/yimafu-workbench-windows-1.3.0.exe':{file:'/assets/downloads/yimafu-workbench-windows-1.3.0.exe.txt',type:mime['.exe'],name:'yimafu-workbench-windows-1.3.0.exe'},
  '/assets/downloads/yimafu-workbench-android-1.0.0.apk':{file:'/assets/downloads/yimafu-workbench-android-1.0.0.apk.txt',type:mime['.apk'],name:'yimafu-workbench-android-1.0.0.apk'}
}
// The fixed WebView2 runtime is embedded in the Windows installer. The installer
// is stored in the server's persistent data directory and is never proxied from
// GitHub during a user download.
const chunkedDownloads={
  '/assets/downloads/yimafu-workbench-windows-1.4.0.exe':{
    file:'yimafu-workbench-windows-1.4.0.exe',size:437660672,type:mime['.exe'],name:'yimafu-workbench-windows-1.4.0.exe'
  }
}
const demoUsers=[
  {id:'admin',name:'林悦',role:'admin',no:'YM1006'},
  {id:'member',name:'陈明远',role:'employee',no:'YM1001'},
  {id:'member2',name:'许静怡',role:'employee',no:'YM1004'},
  // 固定给自动化验收使用的本机演示员工账号，不进入正式环境账号表。
  {id:'codex-test',name:'Codex测试员工',role:'employee',no:'YM1099'},
  {id:'hr',name:'江宁',role:'hr'}
]
const trainingSyncFile=/^(?:\d{2}\.(?:mp4|jpg)|doc\d+\.pdf|catalog\.json|grading\.json)$/
const installerSyncFile=/^yimafu-workbench-windows-1\.4\.0\.exe$/
const trainingSyncChunkLimit=5*1024*1024
function trainingSyncToken(config){
  const seed=config.trainingSyncToken||config.users?.find(x=>x.tokenHash)?.tokenHash||''
  return seed?crypto.createHmac('sha256',String(seed)).update('employee-box-training-sync-v1').digest('hex'):''
}
function authorizeTrainingSync(req,token){
  const presented=(req.headers.authorization||'').replace(/^Bearer\s+/i,'')||req.headers['x-training-sync-token']||''
  ensure(token&&presented&&presented.length===token.length&&crypto.timingSafeEqual(Buffer.from(presented),Buffer.from(token)),'同步凭证无效',401)
}
async function requestBody(req,limit){
  const chunks=[]
  let size=0
  for await(const chunk of req){
    size+=chunk.length
    ensure(size<=limit,'同步分片过大',413)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
function parseTrainingRange(value){
  const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(value||'')
  ensure(m,'缺少有效的 Content-Range',400)
  const start=Number(m[1]),end=Number(m[2]),total=Number(m[3])
  ensure(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&Number.isSafeInteger(total)&&start>=0&&end>=start&&end<total&&total>0&&end-start+1<=trainingSyncChunkLimit,'同步分片范围无效',400)
  return {start,end,total}
}
function installerSyncToken(config){
  const seed=config.trainingSyncToken||config.users?.find(x=>x.tokenHash)?.tokenHash||''
  return seed?crypto.createHmac('sha256',String(seed)).update('employee-box-installer-sync-v1').digest('hex'):''
}
function createServer({demo=true,dir=path.join(root,'.private',demo?'demo':'live'),config={},officialPreset,notifyFetch}={}){
  const users=demo?demoUsers:config.users
  if(!demo && !(Array.isArray(users)&&users.length&&users.every(u=>u.id&&u.name&&['admin','employee','hr'].includes(u.role))&&['id','no','openid'].every(k=>{
    const values=users.map(u=>u[k]).filter(Boolean);return new Set(values).size===values.length
  })))throw Error('请检查正式环境的账号配置')
  const store=createStore(dir,demo),sessions=new Map(),sessionStore=createSessionStore(dir)
  // Native image components cannot set a bearer header. Give each photo a
  // short-lived, read-only URL. Never persist it or put a login token in it.
  const albumTickets=new Map()
  function albumLinks(token,port){
    const now=Date.now(),links=new Map()
    for(const [ticket,entry] of albumTickets){
      if(entry.until<=now||!sessions.has(entry.token))albumTickets.delete(ticket)
      else if(entry.token===token&&entry.until>now+5*60000)links.set(entry.id,ticket)
    }
    const base=demo?'http://127.0.0.1:'+port:'https://yg.payymf.com'
    return id=>{
      let ticket=links.get(id)
      if(!ticket){
        ticket=crypto.randomBytes(24).toString('hex')
        albumTickets.set(ticket,{token,id,until:now+30*60000})
      }
      return base+'/api/album/media?access='+ticket
    }
  }
  function albumMedia(ticket,thumb){
    const entry=albumTickets.get(ticket),auth=entry&&sessions.get(entry.token)
    ensure(auth&&auth.exp>Date.now()&&entry.until>Date.now(),'请刷新相册',401)
    const state=store.get(),actor=actors().find(u=>u.id===auth.id)
    allow(access.enabled(state,actor)&&(demo||!setupFor(state,actor)))
    return album.media(state,access.identity(state,actor),entry.id,thumb)
  }
  let sessionsChanged=false
  for(const item of sessionStore.read()){
    if(!Array.isArray(item)||item.length!==2||typeof item[0]!=='string'||!item[1]||item[1].exp<=Date.now()){
      sessionsChanged=true
      continue
    }
    sessions.set(item[0],item[1])
  }
  const saveSessions=()=>sessionStore.save([...sessions])
  if(sessionsChanged)saveSessions()
  const officialStore=!demo&&(officialPreset||fs.existsSync(path.join(dir,'wechat-service','workspace.bin')))?createOfficialStore(dir):null
  const wechatNotifier=require('./wechat-notify.cjs').createWechatNotifier({config,store,demo,officialStore,officialPreset,fetchImpl:notifyFetch})
  // The reviewed template is now released. Upgrade only this exact template and
  // only when the saved binding is older, so a newer administrator choice stays.
  if(!demo&&dir==='/data/employee-box/data'){
    const state=structuredClone(store.get()),cfg=state.launch?.config
    const current=String(cfg?.shopTemplateVersion||'0.0.0').split('.').map(Number)
    const released=[1,1,1]
    const older=cfg?.shopTemplateId==='2021007137615161'&&current.length===3&&
      current.every(Number.isFinite)&&current.some((part,i)=>part<released[i]&&current.slice(0,i).every((v,j)=>v===released[j]))
    if(older){cfg.shopTemplateVersion='1.1.1';store.save(state)}
  }
  const recent=new Map(),screen=require("../modules/hr/screening.cjs")
  const sourceTraining=path.resolve(dir,'../training')
  const trainingDir=demo?sourceTraining:path.join(dir,'training')
  const installerDir=path.join(dir,'downloads')
  if(!demo&&trainingDir!==sourceTraining&&fs.existsSync(sourceTraining)&&!fs.existsSync(path.join(trainingDir,'catalog.json'))){
    fs.mkdirSync(trainingDir,{recursive:true})
    for(const name of fs.readdirSync(sourceTraining)){
      if(trainingSyncFile.test(name))fs.copyFileSync(path.join(sourceTraining,name),path.join(trainingDir,name))
    }
  }
  const school=require("./training.cjs").training(trainingDir)
  const syncToken=trainingSyncToken(config)
  const installerToken=installerSyncToken(config)
  async function trainingSyncStatus(req){
    authorizeTrainingSync(req,syncToken)
    const files={}
    if(fs.existsSync(trainingDir)){
      for(const name of fs.readdirSync(trainingDir)){
        if(!trainingSyncFile.test(name))continue
        const target=path.join(trainingDir,name)
        const stat=fs.statSync(target)
        if(!stat.isFile())continue
        const hash=crypto.createHash('sha256')
        for await(const chunk of fs.createReadStream(target))hash.update(chunk)
        files[name]={bytes:stat.size,sha256:hash.digest('hex')}
      }
    }
    return {files}
  }
  async function receiveTrainingChunk(req,name){
    authorizeTrainingSync(req,syncToken)
    ensure(req.method==='PUT','同步接口只接受 PUT',405)
    ensure(trainingSyncFile.test(name),'同步文件名无效',400)
    const range=parseTrainingRange(req.headers['content-range'])
    const digest=String(req.headers['x-training-sync-digest']||'').toLowerCase()
    ensure(/^[a-f0-9]{64}$/.test(digest),'缺少同步文件校验值',400)
    const body=await requestBody(req,trainingSyncChunkLimit)
    ensure(body.length===range.end-range.start+1,'同步分片长度不匹配',400)
    fs.mkdirSync(trainingDir,{recursive:true})
    const temp=path.join(trainingDir,'.sync-'+name)
    if(range.start===0)fs.writeFileSync(temp,Buffer.alloc(0),{flag:'w',mode:0o640})
    else ensure(fs.existsSync(temp),'同步分片缺少起始分片',409)
    const handle=await fs.promises.open(temp,'r+')
    try{await handle.write(body,0,body.length,range.start)}finally{await handle.close()}
    const stat=await fs.promises.stat(temp)
    ensure(stat.size===range.total||range.end+1<range.total,'同步文件大小异常',409)
    let complete=false
    if(range.end+1===range.total){
      const hash=crypto.createHash('sha256')
      for await(const chunk of fs.createReadStream(temp))hash.update(chunk)
      ensure(hash.digest('hex')===digest,'同步文件校验失败',422)
      await fs.promises.rename(temp,path.join(trainingDir,name))
      if(name==='catalog.json'||name==='grading.json')school.reload()
      complete=true
    }
    return {name,received:range.end+1,total:range.total,complete}
  }
  async function installerSyncStatus(req){
    authorizeTrainingSync(req,installerToken)
    const files={}
    if(fs.existsSync(installerDir))for(const name of fs.readdirSync(installerDir)){
      if(!installerSyncFile.test(name))continue
      const stat=fs.statSync(path.join(installerDir,name))
      if(stat.isFile())files[name]={bytes:stat.size}
    }
    return {files}
  }
  async function receiveInstallerChunk(req,name){
    authorizeTrainingSync(req,installerToken)
    ensure(req.method==='PUT','安装包同步接口只接受 PUT',405)
    ensure(installerSyncFile.test(name),'安装包文件名无效',400)
    const range=parseTrainingRange(req.headers['content-range'])
    const digest=String(req.headers['x-training-sync-digest']||'').toLowerCase()
    ensure(/^[a-f0-9]{64}$/.test(digest),'缺少安装包校验值',400)
    const body=await requestBody(req,trainingSyncChunkLimit)
    ensure(body.length===range.end-range.start+1,'安装包分片长度不匹配',400)
    fs.mkdirSync(installerDir,{recursive:true})
    const temp=path.join(installerDir,'.sync-'+name)
    if(range.start===0)fs.writeFileSync(temp,Buffer.alloc(0),{flag:'w',mode:0o640})
    else ensure(fs.existsSync(temp),'安装包同步缺少起始分片',409)
    const handle=await fs.promises.open(temp,'r+')
    try{await handle.write(body,0,body.length,range.start)}finally{await handle.close()}
    const stat=await fs.promises.stat(temp)
    ensure(stat.size===range.total||range.end+1<range.total,'安装包大小异常',409)
    let complete=false
    if(range.end+1===range.total){
      const hash=crypto.createHash('sha256')
      for await(const chunk of fs.createReadStream(temp))hash.update(chunk)
      ensure(hash.digest('hex')===digest,'安装包校验失败',422)
      await fs.promises.rename(temp,path.join(installerDir,name))
      complete=true
    }
    return {name,received:range.end+1,total:range.total,complete}
  }
  const actors=()=>[...users,...(store.get().accounts||[])]
  const duty=require('../modules/duty/index.cjs')
  let dutyTicking=false
  const runDutyReminders=()=>{
    if(dutyTicking)return
    dutyTicking=true
    try{
      const state=structuredClone(store.get()),ctx={changed:false,wechat:wechatNotifier}
      duty.tick(state,actors(),ctx)
      if(ctx.changed){store.save(state);wechatNotifier.processSoon()}
    }finally{dutyTicking=false}
  }
  runDutyReminders()
  const dutyTimer=setInterval(runDutyReminders,60000)
  dutyTimer.unref?.()
  upgradeProviders(store,actors())
  const verify=require('../modules/verify/service.cjs').createVerify({store,demo,config:config.verification})
  const launch=require('../modules/launch/index.cjs').createLaunch({store,actors,demo,wechat:wechatNotifier})
  const passwords=require('./passwords.cjs').passwords({store,actors,sessions,saveSessions})
  async function login(b){
    let u
    ensure(b.token===undefined,'请使用账号和密码登录',401)
    if(b.portal==='merchant')ensure(typeof b.username==='string'&&typeof b.password==='string','商户请使用账号密码登录',401)
    if(b.username!==undefined||b.password!==undefined)u=await passwords.login(b)
    else if(demo)u=users.find(x=>x.id===(b.demoUser||'admin'))
    else if(b.code){
      ensure(config.appid&&config.secret,'请使用编号或手机号和密码登录',503)
      const params=new URLSearchParams({appid:config.appid,secret:config.secret,js_code:b.code,grant_type:'authorization_code'})
      const answer=await fetch('https://api.weixin.qq.com/sns/jscode2session?'+params,{signal:AbortSignal.timeout(8000)})
      const result=await answer.json()
      ensure(result.openid,'微信登录未成功，请重新进入',401)
      u=actors().find(x=>x.openid===result.openid&&x.role!=='merchant')
    }
    ensure(access.enabled(store.get(),u),'请使用编号或手机号和密码登录',401)
    for(const [key,x] of sessions)if(x.exp<Date.now())sessions.delete(key)
    const session=crypto.randomBytes(32).toString('hex')
    const lifetime=b.remember===true?30*24*3600000:4*3600000
    sessions.set(session,{id:u.id,exp:Date.now()+lifetime,pc:b.client==='web'&&!b.code,client:b.client||'',lastSeen:Date.now()})
    saveSessions()
    return {session,demo}
  }
  async function api(req,res,route){
    ensure(req.method==='POST'&&req.headers['content-type']?.split(';')[0]==='application/json','请求格式不正确',400)
    let size=0,buffers=[]
    for await (const chunk of req){
      size+=chunk.length
      ensure(size<=6*1024*1024,'请求过大，请拆分操作',413)
      buffers.push(chunk)
    }
    let b
    try{b=JSON.parse(Buffer.concat(buffers).toString())}catch{ensure(false,'无法解析请求')}
    ensure(b&&typeof b==='object'&&!Array.isArray(b),'请求格式有误')
    if(route==='mode')return {demo}
    if(route==='session')return login(b)
    const token=req.headers.authorization?.replace(/^Bearer /,'')
    const auth=sessions.get(token)
    ensure(auth&&auth.exp>Date.now(),'登录已到期，请重新登录',401)
    if(route==='logout'){sessions.delete(token);saveSessions();return {}}
    auth.lastSeen=Date.now()
    auth.client=auth.client||b.client||''
    const actor=actors().find(u=>u.id===auth.id)
    ensure(access.enabled(store.get(),actor),'账号已停用',401)
    const user=access.identity(store.get(),actor)
    runDutyReminders()
    const setup=!demo&&setupFor(store.get(),actor)
    if(setup){
      if(route==='home')return {demo,setup,user:{role:'provider',username:setup==='activate'?'':user.username,phone:setup==='register'?user.phone:''}}
      ensure(route==='access/password'&&(!b.id||b.id===user.id),'请先在服务商网页完善登录信息',403)
    }
    if(route==='access/password')return passwords.change(user,b,token)
    if(user.role==='merchant')allow(route==='home'||route.startsWith(user.business+'/')||route.startsWith('appeals/'))
    if(route==='access/merchant'&&!b.id)return passwords.provision(user,b,token)
    if(route.startsWith('launch/'))return launch.handle(user,route.slice(7),b)
    const {id,no}=user
    const presence=()=>{
      const now=Date.now(),ids=new Set()
      for(const session of sessions.values())if(session.exp>now&&now-(session.lastSeen||0)<120000)ids.add(session.id)
      const staff=actors().filter(x=>ids.has(x.id)&&['employee','hr'].includes(x.role))
      return {onlineEmployees:staff.filter(x=>x.role==='employee').length,onlineStaff:staff.length,updatedAt:new Date(now).toISOString()}
    }
    if(route==='presence')return presence()
    const ctx={demo,users:actors(),client:auth.client||'',wechat:wechatNotifier,changed:false,presence,allowSearch(){
      const times=(recent.get(id)||[]).filter(t=>Date.now()-t<60000)
      ensure(times.length<8,'查询频率过高，请稍后再试',429)
      recent.set(id,[...times,Date.now()])
    }}
    if(route==='wechat/officialSetup'){
      allow(!demo&&auth.pc&&user.role==='admin'&&req.headers.host==='yg.payymf.com'&&
        req.headers.origin==='https://yg.payymf.com'&&req.headers['x-forwarded-proto']==='https')
      ctx.allowSearch()
      return wechatNotifier.setupOfficial(user,b,()=>{
        const current=actors().find(x=>x.id===auth.id)
        allow(sessions.get(token)===auth&&auth.exp>Date.now()&&current?.role==='admin'&&access.enabled(store.get(),current))
      })
    }
    let temporaryPassword
    if(['issue','access/reset','access/enable'].includes(route)){
      access.checkAccess(store.get(),user,route,b)
      const target=ctx.users.find(x=>x.id===b.id)
      if(route==='issue'||target?.managed&&target.role!=='merchant'){
        const old=entryFor(store.get(),b.id)
        const phone=route==='issue'?b.phone:old?.phone||b.phone
        const manager=route==='issue'?b.role==='manager':target.role==='manager'
        if(manager)temporaryPassword=crypto.randomBytes(15).toString('base64url')
        ctx.initial=await passwords.initial({phone},temporaryPassword)
        ensure(sessions.get(token)===auth&&auth.exp>Date.now(),'登录已过期，请重新登录',401)
        const latest=entryFor(store.get(),b.id)
        ensure(old?.hash===latest?.hash&&old?.phone===latest?.phone,'账号已更新，请刷新后重试',409)
        ctx.users=actors()
      }
    }
    if(route.startsWith('wukong/')){
      allow(auth.pc)
      // Frequent read-only checks must not copy the entire photo and HR archive.
      if(['wukong/pending','wukong/list','wukong/people'].includes(route))return dispatch(store.get(),user,route,b,ctx)
    }
    if(route==='album/list'){
      if(b.compact===true||ctx.client==='miniprogram')ctx.albumLink=albumLinks(token,req.socket.localPort)
      return dispatch(store.get(),user,route,b,ctx)
    }
    const state=structuredClone(store.get())
    const staffId=no&&state.hr.staff.find(x=>x.no===no)?.id
    if(route.startsWith('training/')){
      const op=route.slice(9)
      allow(user.grants.training>0)
      const result=school.handle(state,user,op,b,ctx.users,ctx)
      if(op==='catalog'){
        if(!auth.media){auth.media=crypto.randomBytes(32).toString('hex');saveSessions()}
        res.setHeader('Set-Cookie','courseAccess='+auth.media+'; Path=/study/; HttpOnly; SameSite=Strict'+(demo?'':'; Secure'))
        // The mini program video component cannot send the bearer header. The
        // ticket is scoped to this session and expires with it.
        result.mediaToken=auth.media
      }else if(op!=='paper'){store.save(state);if(op==='submit'||op==='watch'&&b.done)wechatNotifier.processSoon()}
      return result
    }
    if(route.startsWith('verify/')){
      allow(user.grants.verify>0&&!state.disabled.includes('verify'))
      const check=()=>{
        ensure(sessions.get(token)===auth&&auth.exp>Date.now(),'账号权限已变更，请重新登录',401)
        allow(!store.get().disabled.includes('verify'))
      }
      const answer=await verify(user,route.slice(7),b,check)
      check()
      return answer
    }
    // Some module operations perform a short external lookup before marking
    // the snapshot changed. Awaiting dispatch makes those writes durable.
    const result=await dispatch(state,{...user,staffId},route,b,ctx)
    if(ctx.changed&&route==='wechat/bind'){
      // The code exchange may outlive other writes. Only merge this user's binding.
      ensure(sessions.get(token)===auth&&auth.exp>Date.now(),'请重新登录',401)
      const latest=structuredClone(store.get()),binding=state.wechatBindings[id]
      latest.wechatBindings??={}
      if(latest.wechatBindings[id]?.openid!==binding.openid&&latest.wechatSubscriptions)delete latest.wechatSubscriptions[id]
      latest.wechatBindings[id]=binding
      store.save(latest)
    }else if(ctx.changed)store.save(state)
    // 微信订阅消息是异步发送。先把站内消息和发送队列落盘，再由后台重试队列处理。
    if(ctx.wechat)ctx.wechat.processSoon()
    if(ctx.query){
      const q=ctx.query
      await screen.complete(store,q.id,q.card,q.key)
      const latest=store.get()
      ensure(sessions.get(token)===auth&&auth.exp>Date.now(),'请重新登录查看记录',401)
      allow(!latest.disabled.includes('hr')&&actors().some(a=>a.id===id&&access.enabled(latest,a)&&access.identity(latest,a).grants.hr===2))
      const record=latest.hr.records.find(r=>r.id===q.id)
      if(record)result.state=require('../modules/hr/index.cjs').status(record)
    }
    if(ctx.revoke){
      const revoked=new Set(ctx.revoke)
      for(const [k,s] of sessions)if(revoked.has(s.id))sessions.delete(k)
      saveSessions()
    }
    if(temporaryPassword&&result.username)return {...result,temporaryPassword}
    return result
  }
  const server=http.createServer(async(req,res)=>{
    function send(code,body,type='application/json; charset=utf-8'){
      res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"})
      res.end(body)
    }
    try{
      if(demo){
        const host=String(req.headers.host||'')
        const localOnly=/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
        const lanDemo=process.env.TOOLBOX_DEMO_LAN==='1'&&/^(10|192\.168)\.\d{1,3}\.\d{1,3}(?::\d+)?$/.test(host)
        const publicDemo=process.env.TOOLBOX_DEMO_PUBLIC==='1'&&/^[a-z0-9-]+\.app\.lhr\.life(?::\d+)?$/i.test(host)
        allow(localOnly||lanDemo||publicDemo)
      }
      const url=new URL(req.url,'http://localhost')
      const serveFile=async(file,type,name,cache='public, max-age=3600')=>{
        const stat=await fs.promises.stat(file)
        const size=stat.size
        const headers={'Content-Type':type,'Content-Length':String(size),'Cache-Control':cache,'Accept-Ranges':'bytes','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
        if(name)headers['Content-Disposition']='attachment; filename="'+name+'"'
        let start=0,end=size-1,status=200
        const range=req.headers.range
        if(range){
          const m=/^bytes=(\d*)-(\d*)$/.exec(range)
          if(!m||(!m[1]&&!m[2]))return res.writeHead(416,{'Content-Range':'bytes */'+size}).end()
          start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
          if(m[2]&&m[1])end=Math.min(end,Number(m[2]))
          if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||start>=size)return res.writeHead(416,{'Content-Range':'bytes */'+size}).end()
          status=206
          headers['Content-Range']='bytes '+start+'-'+end+'/'+size
          headers['Content-Length']=String(end-start+1)
        }
        res.writeHead(status,headers)
        if(req.method==='HEAD')return res.end()
        const stream=fs.createReadStream(file,{start,end,highWaterMark:1024*1024})
        res.on('close',()=>stream.destroy())
        stream.on('error',()=>res.destroy()).pipe(res)
      }
      if(req.method==='GET'&&url.pathname==='/alipay/callback'){
        const ok=await launch.callback(url.searchParams)
        const msg=ok?'商户授权已完成。可以关闭本页，返回易码付百宝箱继续办理。':'授权链接失效或应用不匹配。请联系经办人重新生成授权码。'
        return send(ok?200:400,'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>易码付百宝箱</title><body style="margin:12% 8%;font:16px/1.8 sans-serif;color:#233556"><h2>易码付百宝箱</h2><p>'+msg+'</p></body></html>','text/html; charset=utf-8')
      }
      const uri=url.pathname
      if(req.method==='GET'&&['/wechat/service','/wechat/service/authorize','/wechat/service/callback'].includes(uri))
        return await wechatNotifier.official.page(req,res,url,send)
      if(uri==='/api/album/media'&&['GET','HEAD'].includes(req.method)){
        const photo=albumMedia(url.searchParams.get('access'),url.searchParams.get('thumb')==='1')
        res.setHeader('Content-Length',photo.body.length)
        return send(200,photo.body,photo.type)
      }
      // 小程序视频组件从微信渲染域请求带 ticket 的 /study/ 媒体资源。
      // 该路由由 training.media 再做 ticket 校验和 CORS 响应，不能套用
      // 只允许本站来源的接口来源校验，否则手机端会在进入媒体接口前收到 403。
      const origin=req.headers.origin
      if(origin&&!uri.startsWith('/study/'))allow(origin==='http://'+req.headers.host&&demo||origin==='https://'+req.headers.host)
      if(uri==='/internal/training-sync/status'&&req.method==='GET')return send(200,JSON.stringify(await trainingSyncStatus(req)))
      if(uri.startsWith('/internal/training-sync/')){
        const name=decodeURIComponent(uri.slice('/internal/training-sync/'.length))
        return send(200,JSON.stringify(await receiveTrainingChunk(req,name)))
      }
      if(uri==='/internal/installer-sync/status'&&req.method==='GET')return send(200,JSON.stringify(await installerSyncStatus(req)))
      if(uri.startsWith('/internal/installer-sync/')){
        const name=decodeURIComponent(uri.slice('/internal/installer-sync/'.length))
        return send(200,JSON.stringify(await receiveInstallerChunk(req,name)))
      }
      if(uri==='/api/webhooks/yimafu/v1/employees/created'){
        ensure(!demo,'人员同步接口仅在正式环境开放',404)
        ensure(req.method==='POST','人员同步接口只接受 POST',405)
        ensure(req.headers['content-type']?.split(';')[0]==='application/json','请求格式不正确',400)
        const body=await requestBody(req,1024*1024)
        let payload
        try{payload=JSON.parse(body.toString('utf8'))}catch{ensure(false,'无法解析请求',400)}
        const state=structuredClone(store.get())
        peopleSync.receive({state,payload,rawBody:body,req,config,users})
        store.save(state)
        res.writeHead(204,{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'})
        return res.end()
      }
      if(uri.startsWith('/api/')){
        const result=await api(req,res,uri.slice(5))
        if(uri.startsWith('/api/verify/')&&Buffer.isBuffer(result?.csv)){
          res.setHeader('Content-Disposition','attachment; filename="verification.csv"')
          return send(200,result.csv,'text/csv; charset=utf-8')
        }
        return send(200,JSON.stringify(result))
      }
      if(uri.startsWith('/study/')&&['GET','HEAD','OPTIONS'].includes(req.method))return school.media(req,res,uri,sessions,url.searchParams.get('access')||'')
      let decodedUri
      try{decodedUri=decodeURIComponent(uri)}catch{ensure(false,'找不到页面',404)}
      const target=decodedUri==='/'?'/index.html':decodedUri
      const chunked=chunkedDownloads[target]
      if(chunked){
        if(!['GET','HEAD'].includes(req.method))return send(405,JSON.stringify({error:'下载只支持 GET'}))
        const file=path.join(installerDir,chunked.file)
        ensure(fs.existsSync(file)&&fs.statSync(file).isFile(),'离线安装包正在准备，请稍后重试',503)
        return serveFile(file,chunked.type,chunked.name)
      }
      const virtual=virtualDownloads[target]
      const source=virtual?.file||target
      const file=path.resolve(web,'.'+source)
      const type=virtual?.type||(['/shop/shops.jpg','/shop/devices.jpg','/shop/services.jpg'].includes(target)?'image/jpeg':target==='/assets/alipay-shop.zip'?'application/zip':mime[path.extname(file)])
      ensure(['GET','HEAD'].includes(req.method)&&file.startsWith(web+path.sep)&&type&&fs.existsSync(file)&&fs.statSync(file).isFile(),'找不到页面',404)
      const downloadName=virtual?.name||(target==='/assets/downloads/YimafuWorkbench.cmd.txt'?'YimafuWorkbench.cmd':/^\/assets\/downloads\/[^/]+\.(?:zip|apk|exe)$/.test(target)?path.basename(target):'')
      return serveFile(file,type,downloadName,'public, max-age=3600')
    }catch(e){
      if(!e.status)console.error('服务异常',e.name)
      send(e.status||500,JSON.stringify({error:e.status?e.message:'暂时无法完成，请检查数据或连接'}))
    }
  })
  let timer
  server.on('listening',()=>{timer=launch.start()})
  server.on('close',()=>clearInterval(timer))
  return server
}
if(require.main===module){
  const demo=!process.env.TOOLBOX_CONFIG
  const config=demo?{}:JSON.parse(fs.readFileSync(process.env.TOOLBOX_CONFIG,'utf8'))
  const port=Number(process.env.PORT||8788)
  const presetPath=path.join(__dirname,'official-account.local.json')
  const officialPreset=!demo&&fs.existsSync(presetPath)?JSON.parse(fs.readFileSync(presetPath,'utf8')):undefined
  const server=createServer({demo,config,dir:config.dataDir,officialPreset})
  server.listen(port,'127.0.0.1',()=>console.log('易码付百宝箱 · '+(demo?'本机演示':'正式数据')+' http://127.0.0.1:'+port))
}
module.exports={createServer}
