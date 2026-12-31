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

test('仅正式最高管理员可给本人自测，忽略外部收件人，回执不暴露微信身份',async()=>{
  let state={wechatBindings:{top:{openid:'self'},other:{openid:'other-openid'}}}
  const store={get:()=>state,save:s=>{state=s}}
  const admin={id:'top',role:'admin'},other={id:'other',role:'manager'}
  const sent=[]
  const wechat=createWechatNotifier({config,store,fetchImpl:async(url,options)=>{
    if(url.includes('/token?'))return {json:async()=>({access_token:'local-fake'})}
    if(url.includes('/gettemplate?'))return {json:async()=>({data:[{priTmplId:wechat.status(state,admin).templates[0].id,title:'服务进度提醒',content:'时间:{{time1.DATA}} 备注:{{thing2.DATA}} 处理任务:{{thing4.DATA}}'}]})}
    sent.push(JSON.parse(options.body))
    return {ok:true,json:async()=>({errcode:0,errmsg:'ok'})}
  }})
  const ctx={wechat}
  assert.throws(()=>handle(state,admin,'test',{},ctx),/允许/)
  wechat.subscribe(state,admin,{templateId:'feedback',status:'accept'},ctx)
  for(const op of ['test','template']){
    assert.throws(()=>handle(state,other,op,{},ctx),/无权/)
    assert.throws(()=>handle(state,admin,op,{},{...ctx,demo:true}),/无权/)
  }
  assert.equal((await handle(state,admin,'template',{},ctx)).title,'服务进度提醒')
  assert.equal(sent.length,0)
  handle(state,admin,'test',{userId:'other',title:'other'},ctx)
  assert.throws(()=>handle(state,admin,'test',{},ctx),/重复/)
  assert.deepEqual(state.feedback.messages.map(x=>x.userId),['top'])
  await wechat.process()
  assert.deepEqual(sent.map(x=>x.touser),['self'])
  assert.equal(sent[0].page,'/pages/messages/index')
  assert.deepEqual(sent[0].data,{
    time1:{value:state.feedback.messages[0].createdAt},
    thing2:{value:'管理员微信提醒测试'},thing4:{value:'易码付百宝箱'}
  })
  const result=wechat.status(state,admin).testResult
  assert.equal(result.status,'sent')
  assert.equal(result.code,0)
  assert.ok(result.sentAt)
  assert.equal(wechat.status(state,other).testResult,null)
  assert.throws(()=>handle(state,admin,'test',{},ctx),/重复/)
})

test('管理员自测遇到不确定回执不自动重复发送',async()=>{
  let state={wechatBindings:{admin:{openid:'wx'}}},count=0
  const user={id:'admin',role:'admin'}
  const wechat=createWechatNotifier({config,store:{get:()=>state,save:s=>{state=s}},fetchImpl:async url=>{
    if(url.includes('/token?'))return {json:async()=>({access_token:'mock'})}
    count++
    throw Error('timeout')
  }})
  wechat.subscribe(state,user,{templateId:'feedback',status:'accept'},{})
  handle(state,user,'test',{},{wechat})
  await wechat.process()
  await wechat.process()
  assert.equal(count,1)
  assert.equal(wechat.status(state,user).testResult.status,'failed')
})

test('服务进度提醒修正已部署的旧字段，同时保留自定义模板映射',async()=>{
  const profile={id:'top',role:'admin'}
  const id=createWechatNotifier({config}).status({},profile).templates[0].id
  const legacy={thing1:'title',thing2:'summary',time3:'createdAt'}
  const configured=fields=>createWechatNotifier({config:{wechat:{...config.wechat,templates:{feedback:fields}}},
    fetchImpl:async url=>({json:async()=>url.includes('/token?')?{access_token:'test'}:{data:[{priTmplId:fields.id||fields}]}})})
  for(const fields of [id,{id,fields:legacy}])
    assert.deepEqual((await configured(fields).inspectTemplate()).fields,['time1','thing2','thing4'])
  assert.deepEqual((await configured({id:'custom',fields:{thing5:'summary'}}).inspectTemplate()).fields,['thing5'])
})

test('一次性模板发送后再次提示，保留微信可用的叠加授权，重新授权后收起',()=>{
  const user={id:'admin'},state={wechatBindings:{admin:{openid:'demo'}},feedback:{deliveries:[]}}
  const wechat=createWechatNotifier({config})
  wechat.subscribe(state,user,{templateId:'feedback',status:'accept'},{})
  for(const r of Object.values(state.wechatSubscriptions.admin))r.updatedAt='2026-01-01T00:00:00.000Z'
  state.feedback.deliveries.push({templateKey:'status',userId:'admin',status:'sent',sentAt:'2026-02-01T00:00:00.000Z'})
  assert.ok(wechat.status(state,user).templates.every(x=>x.status==='renew'&&x.recorded==='accept'))
  wechat.subscribe(state,user,{templateId:'feedback',status:'accept'},{})
  assert.ok(wechat.status(state,user).templates.every(x=>x.status==='accept'))
})
