process.env.TZ='Asia/Shanghai'
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const {ensure,allow}=require('./common.cjs')
const {createStore}=require('./store.cjs')
const access=require('./access.cjs')
const {dispatch}=require('./platform.cjs')
const root=path.join(__dirname,'..')
const web=path.join(root,'web')
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.pdf':'application/pdf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
const demoUsers=[
  {id:'admin',name:'林悦',role:'admin',no:'YM1006'},
  {id:'member',name:'陈明远',role:'employee',no:'YM1001'},
  {id:'member2',name:'许静怡',role:'employee',no:'YM1004'},
  {id:'hr',name:'江宁',role:'hr'}
]
function createServer({demo=true,dir=path.join(root,'.private',demo?'demo':'live'),config={}}={}){
  const users=demo?demoUsers:config.users
  if(!demo && !(Array.isArray(users)&&users.length&&users.every(u=>u.id&&u.name&&['admin','employee','hr'].includes(u.role)&&(!u.tokenHash||/^[0-9a-f]{64}$/.test(u.tokenHash)))&&['id','no','openid','tokenHash'].every(k=>{
    const values=users.map(u=>u[k]).filter(Boolean);return new Set(values).size===values.length
  })))throw Error('请检查正式环境的账号配置')
  const store=createStore(dir,demo),sessions=new Map()
  const recent=new Map(),screen=require("../modules/hr/screening.cjs")
  const school=require("./training.cjs").training(path.resolve(dir,"../training"))
  const actors=()=>[...users,...(store.get().accounts||[])]
  const launch=require('../modules/launch/index.cjs').createLaunch({store,actors,demo})
  const credentials=token=>typeof token==='string'&&token.length>=32&&token.length<=256&&
    actors().find(u=>u.tokenHash===crypto.createHash('sha256').update(token).digest('hex')&&access.enabled(store.get(),u))
  async function login(b){
    let u
    if(demo) u=b.token?credentials(b.token):users.find(x=>x.id===(b.demoUser||'admin'))
    else if(b.code){
      ensure(config.appid&&config.secret,'微信登录未配置',503)
      const params=new URLSearchParams({appid:config.appid,secret:config.secret,js_code:b.code,grant_type:'authorization_code'})
      const answer=await fetch('https://api.weixin.qq.com/sns/jscode2session?'+params,{signal:AbortSignal.timeout(8000)})
      const result=await answer.json()
      ensure(result.openid,'微信登录未成功，请重新进入',401)
      u=actors().find(x=>x.openid===result.openid)
      if(!u&&b.token){
        const candidate=credentials(b.token)
        ensure(candidate&&!candidate.openid&&candidate.managed,'凭证无效或已绑定',401)
        const next=structuredClone(store.get())
        u=next.accounts.find(x=>x.id===candidate.id)
        u.openid=result.openid
        store.save(next)
      }
    }else if(typeof b.token==='string'&&b.token.length>=32){
      u=credentials(b.token)
    }
    ensure(access.enabled(store.get(),u),'请使用已绑定的微信账号或有效登录凭证',401)
    for(const [key,x] of sessions)if(x.exp<Date.now())sessions.delete(key)
    const session=crypto.randomBytes(32).toString('hex')
    sessions.set(session,{id:u.id,exp:Date.now()+4*3600000})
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
    if(route==='logout'){sessions.delete(token);return {}}
    const actor=actors().find(u=>u.id===auth.id)
    ensure(access.enabled(store.get(),actor),'账号已停用',401)
    const user=access.identity(store.get(),actor)
    if(route.startsWith('launch/'))return launch.handle(user,route.slice(7),b)
    const {id,no}=user
    const ctx={demo,users:actors(),changed:false,allowSearch(){
      const times=(recent.get(id)||[]).filter(t=>Date.now()-t<60000)
      ensure(times.length<8,'查询频率过高，请稍后再试',429)
      recent.set(id,[...times,Date.now()])
    }}
    const state=structuredClone(store.get())
    const staffId=no&&state.hr.staff.find(x=>x.no===no)?.id
    if(route.startsWith('training/')){
      const op=route.slice(9)
      allow(user.grants.training>0)
      const result=school.handle(state,user,op,b,ctx.users)
      if(op==='catalog'){
        auth.media??=crypto.randomBytes(32).toString('hex')
        res.setHeader('Set-Cookie','courseAccess='+auth.media+'; Path=/study/; HttpOnly; SameSite=Strict'+(demo?'':'; Secure'))
      }else if(op!=='paper')store.save(state)
      return result
    }
    if(route.startsWith('verify/')){
      allow(user.grants.verify>0&&!state.disabled.includes('verify'))
      const answer=await require('../modules/verify/index.cjs').handle(state,user,route.slice(7),b,config.verification)
      ensure(sessions.get(token)===auth&&auth.exp>Date.now(),'账号权限已变更，请重新登录',401)
      allow(!store.get().disabled.includes('verify'))
      return answer
    }
    const result=dispatch(state,{...user,staffId},route,b,ctx)
    if(ctx.changed)store.save(state)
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
    }
    return result
  }
  const server=http.createServer(async(req,res)=>{
    function send(code,body,type='application/json; charset=utf-8'){
      res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"})
      res.end(body)
    }
    try{
      if(demo)allow(/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||''))
      const url=new URL(req.url,'http://localhost')
      if(req.method==='GET'&&url.pathname==='/alipay/callback'){
        const ok=await launch.callback(url.searchParams)
        const msg=ok?'商户授权已完成。可以关闭本页，返回易码付百宝箱继续办理。':'授权链接失效或应用不匹配。请联系经办人重新生成授权码。'
        return send(ok?200:400,'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>易码付百宝箱</title><body style="margin:12% 8%;font:16px/1.8 sans-serif;color:#233556"><h2>易码付百宝箱</h2><p>'+msg+'</p></body></html>','text/html; charset=utf-8')
      }
      const origin=req.headers.origin
      if(origin)allow(origin==='http://'+req.headers.host&&demo||origin==='https://'+req.headers.host)
      const uri=url.pathname
      if(uri.startsWith('/api/'))return send(200,JSON.stringify(await api(req,res,uri.slice(5))))
      if(uri.startsWith('/study/')&&['GET','HEAD'].includes(req.method))return school.media(req,res,uri,sessions)
      const target=uri==='/'?'/index.html':uri
      const file=path.resolve(web,'.'+target)
      const type=mime[path.extname(file)]
      ensure(['GET','HEAD'].includes(req.method)&&file.startsWith(web+path.sep)&&type&&fs.existsSync(file)&&fs.statSync(file).isFile(),'找不到页面',404)
      send(200,fs.readFileSync(file),type)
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
  const server=createServer({demo,config,dir:config.dataDir})
  server.listen(port,'127.0.0.1',()=>console.log('易码付百宝箱 · '+(demo?'本机演示':'正式数据')+' http://127.0.0.1:'+port))
}
module.exports={createServer}
