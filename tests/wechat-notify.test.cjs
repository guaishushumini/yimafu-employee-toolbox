const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {once}=require('node:events')
const {createServer}=require('../server/start.cjs')

test('微信绑定和订阅状态会持久化，消息中心可读取嵌套提醒状态',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'wechat-notify-'))
  const server=createServer({demo:true,dir:path.join(root,'data')})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(root,{recursive:true,force:true})})
  const base='http://127.0.0.1:'+server.address().port+'/api/'
  const request=async(route,data={},token='')=>{
    const response=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:token},body:JSON.stringify(data)})
    assert.equal(response.status,200,route)
    return response.json()
  }
  const login=await request('session',{demoUser:'member'})
  await request('wechat/bind',{code:'demo-code'},login.session)
  await request('wechat/subscribe',{templateId:'feedback',status:'acceptWithAlert'},login.session)
  const result=await request('wechat/status',{},login.session)
  assert.equal(result.notifications.bound,true)
  assert.equal(result.notifications.templates.find(x=>x.key==='feedback').status,'acceptWithAlert')
  assert.equal(result.notifications.templates.find(x=>x.key==='status').status,'acceptWithAlert')
  assert.equal(result.notifications.templates.find(x=>x.key==='reward').status,'acceptWithAlert')
})

const {createWechatNotifier}=require('../server/wechat-notify.cjs')
const {handle}=require('../modules/wechat/index.cjs')
const config={wechat:{appid:'app',secret:'demo'}}
test('恢复旧版首页入口仅作用于本人，保留授权记录并兼容两种状态结构',()=>{
  const state={wechatBindings:{top:{openid:'one'},other:{openid:'two'}}}
  const user={id:'top',role:'admin'},other={id:'other',role:'employee'}
  const wechat=createWechatNotifier({config}),ctx={wechat}
  for(const u of [user,other])handle(state,u,'subscribe',{templateId:'reward',status:'accept'},ctx)
  assert.throws(()=>handle(state,other,'reopen',{},ctx))
  handle(state,user,'reopen',{},ctx)
  const status=handle(state,user,'status',{},ctx)
  assert.deepEqual(status.templates,status.notifications.templates)
  assert.ok(status.templates.every(x=>x.status==='renew'&&x.recorded==='accept'))
  assert.ok(wechat.status(state,other).templates.every(x=>x.status==='accept'))
  handle(state,user,'subscribe',{templateId:status.templates[0].id,status:'reject'},ctx)
  assert.equal(wechat.status(state,user).reopen,false)
  assert.ok(wechat.status(state,user).templates.every(x=>x.status==='reject'))
})
for(const renewed of [false,true])test('微信 43101 后恢复提醒入口，保留并发新授权 '+renewed,async()=>{
  let state={wechatBindings:{u:{openid:'wx'}}}
  const user={id:'u'}
  const store={get:()=>state,save:s=>{state=s}}
  const wechat=createWechatNotifier({config,store,fetchImpl:async url=>{
    if(url.includes('/token?'))return {json:async()=>({access_token:'test'})}
    if(renewed)wechat.subscribe(state,user,{templateId:'status',status:'acceptWithAlert'},{})
    return {json:async()=>({errcode:43101})}
  }})
  wechat.subscribe(state,user,{templateId:'feedback',status:'accept'},{})
  wechat.queue(state,['u'],{id:'m1',type:'feedback_new'})
  await wechat.process()
  assert.equal(state.feedback.deliveries[0].error,'subscription_unavailable')
  assert.ok(wechat.status(state,user).templates.every(x=>x.status===(renewed?'acceptWithAlert':'expired')))
})
