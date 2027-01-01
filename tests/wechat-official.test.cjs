const test=require('node:test')
const assert=require('node:assert/strict')
const {createWechatNotifier}=require('../server/wechat-notify.cjs')
const {handle}=require('../modules/wechat/index.cjs')
const admin={id:'admin',role:'admin'},staff={id:'staff',role:'employee'}
const fields={thing1:'subject',thing2:'progress',time3:'createdAt'}
const events=['appeal_update','feedback_status','appeal_new']
const createdAt='2027-01-01 09:06'
function setup(overrides={}){
  const config={
    users:[admin,staff],wechat:{appid:'mini-program',secret:'test-mini'},
    officialAccount:{name:'测试服务号',appid:'wx0000000000000000',secret:'test-only-credential',enabled:true,pilotIds:['admin','staff'],
      templates:Object.fromEntries(events.map(k=>[k,{id:'fixture-'+k,fields}])),linkMiniProgram:true,...overrides}
  }
  let state={disabled:[],accounts:[],appeals:{ownerIds:['admin'],items:[{id:'ap1',createdBy:'staff',status:'待处理'}]},
    feedback:{items:[{id:'f1',authorId:'staff',status:'已回复'}],messages:[],deliveries:[]}}
  const store={get:()=>state,save:s=>{state=s}}
  const calls=[],sent=[],options={follow:1,code:0}
  const wechat=createWechatNotifier({store,config,fetchImpl:async(url,opt)=>{
    const {pathname,searchParams}=new URL(url)
    calls.push(pathname)
    const data=opt?.body?JSON.parse(opt.body):null
    const answer=body=>({ok:true,json:async()=>body})
    if(pathname==='/cgi-bin/stable_token'){
      assert.equal(data.force_refresh,false)
      assert.equal(data.appid,config.officialAccount.appid)
      await options.beforeToken?.()
      return answer({access_token:'official-token'})
    }
    if(pathname==='/sns/oauth2/access_token'){
      assert.equal(searchParams.get('secret'),'test-only-credential')
      return answer({openid:'private-openid',access_token:'oauth-not-for-sending'})
    }
    if(pathname==='/cgi-bin/user/info')return answer({subscribe:options.follow,openid:'private-openid'})
    if(pathname==='/cgi-bin/template/get_all_private_template')return answer({template_list:options.list||[
      {template_id:'fixture-appeal_update',title:'进度提醒',content:'业务{{thing1.DATA}}\n进度{{thing2.DATA}}\n时间{{time3.DATA}}'}]})
    if(pathname==='/cgi-bin/token')return answer({access_token:'mini-token'})
    if(pathname==='/cgi-bin/message/template/send'||pathname==='/cgi-bin/message/subscribe/send'){
      assert.equal(searchParams.get('access_token'),pathname.includes('/template/')?'official-token':'mini-token')
      sent.push(data)
      if(options.timeout)throw Error('private token and openid')
      return answer({errcode:options.code,msgid:789})
    }
    throw Error('unexpected endpoint')
  }})
  const ctx={wechat,users:config.users,allowSearch(){},changed:false}
  async function page(path,cookie=''){
    const url=new URL(path,'https://yg.payymf.com'),out={headers:{}}
    const res={setHeader(k,v){out.headers[k]=v},writeHead(status,headers){Object.assign(out,{status,headers})},end(){}}
    await wechat.official.page({headers:{cookie}},res,url,(status,html)=>Object.assign(out,{status,html}))
    return out
  }
  async function consent(){
    const auth=await page('/wechat/service/authorize')
    assert.equal(auth.status,302)
    const u=new URL(auth.headers.Location)
    assert.equal(u.searchParams.get('scope'),'snsapi_base')
    assert.equal(u.searchParams.get('redirect_uri'),'https://yg.payymf.com/wechat/service/callback')
    const callback='/wechat/service/callback?code=browser-code&state='+u.searchParams.get('state')
    const cookie=auth.headers['Set-Cookie'].split(';')[0]
    return {callback,cookie}
  }
  async function pin(){
    const {callback,cookie}=await consent()
    const result=await page(callback,cookie)
    assert.equal(result.status,200)
    assert.doesNotMatch(result.html,/private-openid|credential|official-token/)
    return result.html.match(/<strong>(\d{10})<\/strong>/)[1]
  }
  function bind(user,code){return handle(state,user,'officialBind',{pin:code,agree:true,openid:'forged',userId:'forged'},ctx)}
  function queue(type,user=staff){
    const m={id:'id-'+state.feedback.messages.length,type,userId:user.id,createdAt,title:'匿名真实信息',summary:'机具号、姓名、回复原文'}
    if(type.startsWith('appeal'))m.appealId='ap1'
    if(type.startsWith('feedback'))m.feedbackId='f1'
    state.feedback.messages.push(m)
    wechat.queue(state,[user.id],m)
    return state.feedback.deliveries.at(-1)
  }
  return {config,store,ctx,wechat,page,sent,calls,consent,pin,bind,queue,options}
}

test('未配置、未选试点或服务号与小程序身份相同时不开放绑定',async()=>{
  for(const cfg of [{enabled:false},{secret:''},{appid:'mini-program'},{templates:{}},{templates:{appeal_update:{id:'fixture-1',fields:{thing1:'summary',time2:'time'}}}}]){
    const x=setup(cfg)
    assert.equal((await x.page('/wechat/service')).status,404)
    assert.equal(x.wechat.status(x.store.get(),staff).official.enabled,false)
    assert.equal(x.calls.length,0)
  }
  const x=setup({pilotIds:['admin']})
  assert.throws(()=>x.bind(staff,'1000000000'),/无权/)
  assert.equal(x.wechat.status(x.store.get(),admin).official.enabled,true)
  assert.equal(x.wechat.status(x.store.get(),staff).official.enabled,false)
})

test('服务号网页授权校验浏览器、单次状态、关注和本人确认，不允许覆盖其他用户的绑定',async()=>{
  const x=setup(),state=x.store.get()
  const {callback,cookie}=await x.consent()
  assert.equal((await x.page(callback)).status,400)
  assert.equal(x.calls.length,0)
  x.options.follow=0
  assert.equal((await x.page(callback,cookie)).status,403)
  assert.equal((await x.page(callback,cookie)).status,400)
  x.options.follow=1
  const old=await x.pin(),pin=await x.pin()
  assert.throws(()=>x.bind(staff,old),/过期/)
  assert.throws(()=>handle(state,staff,'officialBind',{pin},x.ctx),/同意/)
  assert.deepEqual(x.bind(staff,pin),{bound:true})
  assert.throws(()=>x.bind(admin,pin),/过期/)
  assert.equal(state.officialBindings.staff.openid,'private-openid')
  const second=await x.pin()
  assert.throws(()=>x.bind(admin,second),/已有绑定/)
  const status=handle(state,staff,'status',{},x.ctx)
  assert.doesNotMatch(JSON.stringify(status),/private-openid|test-only-credential|official-token/)
  assert.equal(status.notifications.bound,false)
  assert.equal(status.notifications.official.bound,true)
  assert.throws(()=>handle(state,staff,'officialTemplates',{},x.ctx),/无权/)
  const list=await handle(state,admin,'officialTemplates',{},x.ctx)
  assert.deepEqual(list[0].matched,['appeal_update'])
  handle(state,admin,'officialUnbind',{userId:'staff'},x.ctx)
  assert.ok(state.officialBindings.staff)
  handle(state,staff,'officialUnbind',{},x.ctx)
  assert.equal(state.officialBindings.staff,undefined)
})

test('仅本人进度走服务号，无明文或重复提醒，不消耗小程序订阅，不转换全员广播或红包',async()=>{
  const x=setup()
  x.bind(staff,await x.pin())
  const state=x.store.get()
  state.wechatBindings={staff:{openid:'mini-id'}}
  x.wechat.subscribe(state,staff,{templateId:'feedback',status:'accept'},x.ctx)
  x.queue('appeal_update');x.queue('feedback_status')
  await x.wechat.process()
  assert.equal(x.sent.length,2)
  for(const d of x.sent){
    assert.equal(d.touser,'private-openid')
    assert.deepEqual(d.miniprogram,{appid:'mini-program',pagepath:'pages/messages/index'})
    assert.ok(d.client_msg_id)
    assert.doesNotMatch(JSON.stringify(d),/机具|真实|原文|姓名|mini-id/)
    assert.equal(d.data.time3.value,createdAt)
  }
  const status=x.wechat.status(x.store.get(),staff)
  assert.equal(status.official.last.status,'sent')
  assert.ok(status.templates.every(t=>t.status==='accept'))
  for(const type of ['feedback_new','announcement','feedback_reward','board_submission','appeal_new'])assert.notEqual(x.queue(type).channel,'official')
  await x.wechat.process()
  assert.ok(x.sent.slice(2).every(d=>d.touser==='mini-id'))
  assert.equal(x.sent.length,7)
})

test('取凭据期间解绑或停用，撤销负责人、隐藏反馈、替换绑定后不发',async()=>{
  for(const key of ['disabled','unbind','owner','hidden','changed']){
    const x=setup(),s=x.store.get()
    s.officialBindings={staff:{revision:'r',appid:x.config.officialAccount.appid,openid:'private-openid',events}}
    if(key==='owner')s.appeals.ownerIds=['staff']
    const row=x.queue(key==='owner'?'appeal_new':key==='hidden'?'feedback_status':'appeal_update')
    assert.equal(row.channel,'official')
    x.options.beforeToken=()=>{
      if(key==='disabled')x.config.users=[admin,{...staff,disabled:true}]
      if(key==='unbind')handle(s,staff,'officialUnbind',{},x.ctx)
      if(key==='owner')s.appeals.ownerIds=['admin']
      if(key==='hidden')s.feedback.items[0].status='隐藏'
      if(key==='changed')s.officialBindings.staff.revision='next'
    }
    await x.wechat.process()
    assert.equal(x.store.get().feedback.deliveries[0].status,'skipped',key)
    assert.equal(x.sent.length,0)
  }
})

test('微信超时或拒绝时不重复发，凭证明确过期时只重试一次',async()=>{
  for(const code of ['timeout',40001,43004,40037]){
    const x=setup()
    x.bind(staff,await x.pin())
    x.queue('appeal_update')
    if(code==='timeout')x.options.timeout=true
    else x.options.code=code
    await x.wechat.process()
    const d=x.store.get().feedback.deliveries[0]
    if(code===40001){assert.equal(d.status,'pending');d.nextAt=0}
    await x.wechat.process()
    assert.equal(x.sent.length,code===40001?2:1)
    assert.equal(x.store.get().feedback.deliveries[0].status,'failed')
    assert.doesNotMatch(JSON.stringify(x.store.get().feedback.deliveries),/openid|credential|token/)
  }
})

const resultTemplate={template_id:'fixture-work-order-result',title:'工单处理结果通知',
  content:'工单号 {{character_string1.DATA}}\n项目名称 {{thing6.DATA}}\n处理时间 {{time3.DATA}}'}
test('62333 从申诉处理和匿名反馈结果生成三个字段，只给提交人发送',async()=>{
  const x=setup({templates:{},workOrderResultTemplateId:resultTemplate.template_id})
  x.options.list=[resultTemplate]
  const s=x.store.get()
  const {handle:appeal}=require('../modules/appeals/index.cjs')
  const {handle:feedback}=require('../modules/feedback/index.cjs')
  x.bind(staff,await x.pin())
  s.officialBindings.admin={...s.officialBindings.staff,openid:'handler',revision:'admin'}
  assert.deepEqual(x.wechat.status(s,staff).official.topics,['本人账单申诉处理结果','本人反馈处理结果'])
  const item=s.appeals.items[0],post=s.feedback.items[0]
  Object.assign(item,{id:'d1164ff6-3247-47c7-8cde-90e5408dd598',machineNo:'private-machine',issue:'申诉内容'})
  Object.assign(post,{authorMode:'anonymous',authorName:'不应出现的姓名',content:'投诉原文',audienceType:'person',targetUserId:'admin',status:'待查看'})
  appeal(s,admin,'update',{id:item.id,status:'待处理',response:'等待核实'},x.ctx)
  feedback(s,admin,'update',{id:post.id,status:'处理中'},x.ctx)
  assert.equal(s.feedback.deliveries.filter(x=>x.channel==='official').length,0)
  appeal(s,admin,'update',{id:item.id,status:'已处理',response:'具体处理说明'},x.ctx)
  feedback(s,admin,'update',{id:post.id,status:'已回复',handlerNote:'不应透露'},x.ctx)
  assert.equal(s.feedback.deliveries.filter(x=>x.channel==='official').length,2)
  await x.wechat.process()
  assert.deepEqual(x.sent.map(d=>d.touser),['private-openid','private-openid'])
  assert.deepEqual(x.sent.map(d=>d.template_id),[resultTemplate.template_id,resultTemplate.template_id])
  assert.deepEqual(x.sent.map(d=>d.data),[
    {character_string1:{value:item.id.replace(/-/g,'')},thing6:{value:'账单申诉'},time3:{value:item.handledAt}},
    {character_string1:{value:post.id},thing6:{value:'意见反馈'},time3:{value:post.updatedAt}}
  ])
  assert.equal(x.calls.filter(p=>p.includes('get_all_private_template')).length,1)
  assert.deepEqual((await x.wechat.official.inspect())[0].matched,['appeal_update','feedback_status'])
})

test('62333 校验服务号已添加模板的 ID、名称和字段，不匹配时不发',async()=>{
  for(const override of [{template_id:'other-template'},{title:'收款成功通知'},{content:resultTemplate.content.replace('thing6','thing2')},{content:resultTemplate.content.replace('time3','thing6')}]){
    const x=setup({templates:{},workOrderResultTemplateId:resultTemplate.template_id})
    x.options.list=[{...resultTemplate,...override}]
    x.bind(staff,await x.pin())
    x.queue('feedback_status')
    await x.wechat.process()
    assert.equal(x.sent.length,0)
    assert.equal(x.store.get().feedback.deliveries[0].error,'official_template_mismatch')
  }
})

test('最高管理员专用表单核验模板后独立加密保存，只开放本人，重启后有效',async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
  const {once}=require('node:events')
  const {createServer}=require('../server/start.cjs')
  const {initAdmin}=require('../scripts/init-admin.cjs')
  const {createStore}=require('../server/store.cjs')
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oa-setup-'))
  const users=[{...admin,name:'测试管理员'},{...staff,name:'测试成员'}]
  const password='isolated-fixture-password'
  await initAdmin(dir,users[0],{username:'testadmin',phone:'13800000201',password})
  const db=createStore(dir,false),initial=db.get()
  initial.passwords.push({...initial.passwords[0],username:'teststaff',phone:'13800000202',id:'staff'})
  db.save(initial)
  const officialPreset={name:'测试服务号',appid:'wx0000000000000000',workOrderResultTemplateId:resultTemplate.template_id}
  const secret='not-a-real-service-secret-123456'
  let failure=40164,calls=0,server
  const start=async()=>{
    server=createServer({demo:false,dir,config:{users,appid:'mini'},officialPreset,notifyFetch:async(url,opt)=>{
      calls++
      if(url.includes('stable_token')){
        assert.equal(JSON.parse(opt.body).secret,secret)
        return {json:async()=>failure===40164?{errcode:40164,errmsg:'invalid ip 192.0.2.1 ipv6 '+secret}:{access_token:'fake-access'}}
      }
      assert.ok(url.includes('get_all_private_template'))
      return {json:async()=>({template_list:failure?[]:[resultTemplate]})}
    }})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
  }
  t.after(()=>{server?.close();fs.rmSync(dir,{recursive:true,force:true})})
  await start()
  async function api(route,body={},token='',expected=200,more={}){
    const res=await new Promise((resolve,reject)=>{
      const req=http.request({hostname:'127.0.0.1',port:server.address().port,path:'/api/'+route,method:'POST',headers:{
        host:'yg.payymf.com',origin:'https://yg.payymf.com','x-forwarded-proto':'https','content-type':'application/json',authorization:'Bearer '+token,...more}},resolve)
      req.on('error',reject);req.end(JSON.stringify(body))
    })
    let raw=''
    for await(const chunk of res)raw+=chunk
    assert.equal(res.statusCode,expected,route+' '+raw.slice(0,70))
    assert.ok(!raw.includes(secret)&&!raw.includes('fake-access'))
    return JSON.parse(raw)
  }
  const login=async(username,client='web')=>(await api('session',{username,password,client})).session
  const top=await login('testadmin'),employee=await login('teststaff'),mini=await login('testadmin','miniprogram')
  const route='wechat/officialSetup',data={appid:officialPreset.appid,secret,rollout:'all',pilotIds:['staff']}
  assert.equal((await api('wechat/status',{},top)).officialSetup.ready,false)
  for(const who of [employee,mini]){
    assert.equal((await api('wechat/status',{},who)).officialSetup,undefined)
    await api(route,data,who,403)
  }
  await api(route,data,top,403,{'x-forwarded-proto':'http'})
  await api(route,data,top,403,{origin:'https://other.invalid'})
  await api(route,{...data,appid:'other'},top,409)
  assert.equal(calls,0)
  assert.match((await api(route,data,top,502)).error,/192\.0\.2\.1/)
  failure=1
  await api(route,data,top,409)
  assert.equal((await api('wechat/status',{},top)).officialSetup.ready,false)
  failure=0
  assert.deepEqual(await api(route,data,top),{ready:true})
  await api(route,data,top,409)
  for(const folder of [dir,path.join(dir,'wechat-service')]){
    assert.equal(fs.readFileSync(path.join(folder,'workspace.bin')).includes(secret),false)
  }
  assert.equal(JSON.stringify(createStore(dir,false).get()).includes(secret),false)
  assert.equal(fs.statSync(path.join(dir,'wechat-service','workspace.bin')).mode&0o077,0)
  await new Promise(resolve=>server.close(resolve))
  await start()
  const status=await api('wechat/status',{},top)
  assert.equal(status.officialSetup.ready,true)
  assert.equal(status.notifications.official.enabled,true)
  assert.equal((await api('wechat/status',{},employee)).notifications.official.enabled,false)
  assert.equal((await api('wechat/status',{},mini)).notifications.official.enabled,true)
})

test('服务号自检只给已绑定的当前最高管理员发一条结果，不动小程序授权与业务数据',async()=>{
  const x=setup({templates:{},workOrderResultTemplateId:resultTemplate.template_id})
  x.options.list=[resultTemplate]
  const state=x.store.get(),ctx={...x.ctx,client:'web'}
  const send=(user=admin,body={confirm:true},client='web')=>handle(state,user,'officialTest',body,{...ctx,client})
  assert.throws(()=>send(),/先绑定/)
  x.bind(admin,await x.pin())
  assert.throws(()=>send(staff),/无权/)
  assert.throws(()=>send(admin,{}),/无权/)
  assert.throws(()=>send(admin,{confirm:true},'mini'),/无权/)
  assert.equal(x.wechat.status(state,admin).official.canTest,true)
  assert.deepEqual(send(admin,{confirm:true,openid:'other',userId:'staff',data:{thing6:'forged'}}),{queued:true})
  assert.throws(()=>send(),/请勿重复/)
  await x.wechat.process()
  await x.wechat.process()
  assert.equal(x.sent.length,1)
  const msg=x.sent[0],n=x.wechat.status(x.store.get(),admin)
  assert.equal(msg.touser,'private-openid')
  assert.equal(msg.template_id,resultTemplate.template_id)
  assert.equal(msg.data.thing6.value,'服务号提醒自检')
  assert.match(msg.data.character_string1.value,/^CS[0-9a-f]{16}$/)
  assert.match(msg.data.time3.value,/^\d{4}-\d\d-\d\d \d\d:\d\d$/)
  assert.equal(msg.miniprogram,undefined)
  assert.equal(n.testResult,null)
  assert.equal(n.official.testResult.code,0)
  assert.equal(n.official.testResult.receipt,'789')
  assert.equal(x.wechat.status(x.store.get(),staff).official.testResult,undefined)
  assert.equal(x.store.get().feedback.messages.length,0)
  assert.equal(x.store.get().feedback.items.length,1)
  assert.equal(x.calls.includes('/cgi-bin/message/subscribe/send'),false)
})
test('服务号自检在取消关注、模板有误、绑定变化或权限撤销后停止，拒绝或超时不重复投递',async()=>{
  for(const scenario of ['unfollow','mismatch','changed','role','timeout','rejected','expired']){
    const x=setup({templates:{},workOrderResultTemplateId:resultTemplate.template_id})
    x.options.list=scenario==='mismatch'?[]:[resultTemplate]
    const s=x.store.get()
    x.bind(admin,await x.pin())
    handle(s,admin,'officialTest',{confirm:true},{...x.ctx,client:'web'})
    if(scenario==='unfollow')x.options.follow=0
    if(scenario==='changed')s.officialBindings.admin.revision='other'
    if(scenario==='role')s.accounts.push({id:admin.id,role:'employee'})
    if(scenario==='timeout')x.options.timeout=true
    if(scenario==='rejected')x.options.code=43004
    if(scenario==='expired')s.feedback.deliveries[0].createdAt=new Date(Date.now()-400000).toISOString()
    await x.wechat.process()
    await x.wechat.process()
    assert.equal(x.sent.length,['timeout','rejected'].includes(scenario)?1:0,scenario)
    assert.ok(['failed','skipped'].includes(x.store.get().feedback.deliveries[0].status),scenario)
    assert.equal(x.calls.includes('/cgi-bin/message/subscribe/send'),false)
  }
})

const staffTemplates=['全员反馈通知','评论回复提醒','待办事项通知','值班安排已确认通知','公司公告通知'].map((title,i)=>({
  title,template_id:'only-fixture-'+i,content:i===3?'值班岗位:{{thing1.DATA}}\n值班时间:{{time2.DATA}}':'项目名称：{{thing1.DATA}}\n通知时间：{{time2.DATA}}'
}))
function staffSetup(){
  const x=setup({templates:{},workOrderResultTemplateId:resultTemplate.template_id,pilotIds:['admin'],staffOptIn:true})
  x.options.list=[resultTemplate,...staffTemplates,{title:'收款成功通知',template_id:'other-test',content:staffTemplates[0].content}]
  const ctx={...x.ctx,client:'web'}
  const call=(user,op,b={})=>handle(x.store.get(),user,op,b,ctx)
  const configure=async()=>{
    const rows=await call(admin,'officialTemplates')
    const candidates=rows.filter(r=>r.suggestion)
    assert.equal(candidates.length,5)
    for(const row of candidates)call(admin,'officialConfigure',{key:row.suggestion.key,id:row.id,confirm:true})
  }
  return {...x,call,configure}
}

test('免填码绑定必须由发起账号和本人微信分别确认，不能换用其他账号或重复领取',async()=>{
  const x=staffSetup(),s=x.store.get()
  for(const u of [{role:'merchant',id:'third'},{role:'agent',agencyId:'biz',id:'agent'}])assert.throws(()=>x.call(u,'officialPair',{agree:true}),/无权/)
  assert.equal(x.wechat.status(s,{role:'agent',agencyId:'biz',id:'supervised',employeeFeatures:true}).official.quick,true)
  assert.throws(()=>x.call(staff,'officialPair',{}),/无权/)
  const pair=x.call(staff,'officialPair',{agree:true})
  const finish={ticket:pair.ticket,proof:pair.proof,agree:true}
  assert.ok(!pair.url.includes(pair.proof))
  assert.equal(x.call(staff,'officialFinish',finish).bound,false)
  assert.throws(()=>x.call(admin,'officialFinish',finish),/失效/)
  const landing=await x.page(pair.url)
  assert.equal(landing.status,200)
  const link=landing.html.match(/href="([^"]+)"/)[1].replace('&amp;','&')
  assert.notEqual((await x.page(link)).status,302)
  const auth=await x.page(link,landing.headers['Set-Cookie'].split(';')[0])
  assert.equal(auth.status,302)
  const state=new URL(auth.headers.Location).searchParams.get('state')
  const done=await x.page('/wechat/service/callback?code=ok&state='+state,auth.headers['Set-Cookie'].split(';')[0])
  assert.equal(done.status,200)
  assert.doesNotMatch(done.html,/private-openid|<strong>/)
  assert.ok(!s.officialBindings)
  assert.equal(x.call(staff,'officialFinish',finish).bound,true)
  assert.throws(()=>x.call(staff,'officialFinish',finish),/失效/)
  assert.equal(x.wechat.status(s,staff).official.options.filter(x=>x.on).length,5)
  assert.equal(x.sent.length,0)
})

test('五类匹配自愿订阅，跨场景、普通员工配置、通用和错误字段均拒绝，旧绑定不自动扩权',async()=>{
  const x=staffSetup(),s=x.store.get()
  x.bind(staff,await x.pin())
  await x.configure()
  const row={confirm:true,key:'announcement',id:'only-fixture-4'}
  assert.throws(()=>x.call(staff,'officialConfigure',row),/无权/)
  assert.throws(()=>x.call(admin,'officialConfigure',{...row,id:'only-fixture-3'}),/核对/)
  assert.throws(()=>x.call(admin,'officialConfigure',{...row,id:'other-test'}),/核对/)
  assert.equal(x.wechat.status(s,staff).official.options.some(x=>x.on),false)
  const unsafe=require('../server/official-topics.cjs').suggest
  assert.equal(unsafe('待办事项通知','申请人：{{thing1.DATA}}\n提交时间：{{time2.DATA}}',['thing1','time2']),undefined)
  assert.throws(()=>x.call(staff,'officialPreferences',{keys:['bad'],agree:true}),/确认/)
  x.call(staff,'officialPreferences',{keys:['announcement'],agree:true})
  assert.deepEqual(x.wechat.status(s,staff).official.options.filter(x=>x.on).map(x=>x.key),['announcement'])
  x.call(admin,'officialConfigure',{...row,remove:true})
  assert.equal(x.wechat.status(s,staff).official.options.at(-1).title,'')
})

test('模拟五类事件投递到服务号，限定对象，发送前复查，拒绝正文和匿名身份进入模板',async()=>{
  const x=staffSetup(),s=x.store.get(),f=s.feedback
  const {day}=require('../modules/hr/matching.cjs')
  x.bind(staff,await x.pin())
  await x.configure()
  x.call(staff,'officialPreferences',{keys:require('../server/official-topics.cjs').keys,agree:true})
  f.items.push({id:'post',audienceType:'all',authorId:'admin',status:'待查看',content:'private'})
  f.comments=[{id:'reply',feedbackId:'f1',authorId:'admin',content:'private'}]
  s.appeals.ownerIds=['staff']
  s.duty={plans:[{id:'p',status:'published',entries:[{id:'d',date:day(),assigneeId:'staff',time:'10:15',task:'private'}]}]}
  s.announcements={items:[{id:'a',audience:'staff',body:'private'}]}
  s.duty.adminIds=['staff']
  const queue=(type,extra)=>{
    const m={type,userId:'staff',id:'check'+f.messages.length,createdAt,title:'private',summary:'private',...extra}
    f.messages.push(m)
    x.wechat.queue(s,['staff'],m)
    return f.deliveries.at(-1)
  }
  const rows=[queue('feedback_new',{feedbackId:'post'}),queue('feedback_comment',{feedbackId:'f1',commentId:'reply'}),queue('board_submission',{sourceId:'p',title:'值日安排已发布'}),queue('duty_reminder',{dutyId:'d'}),queue('announcement',{sourceId:'a'}),queue('appeal_new',{appealId:'ap1'})]
  assert.ok(rows.every(r=>r.channel==='official'))
  assert.notEqual(queue('feedback_new',{feedbackId:'f1'}).channel,'official')
  const inbox=await x.page('/wechat/service/authorize?inbox=1')
  const id=new URL(inbox.headers.Location).searchParams.get('state')
  const counts=await x.page('/wechat/service/callback?state='+id+'&code=test',inbox.headers['Set-Cookie'].split(';')[0])
  assert.match(counts.html,/板块负责人新待办.*2 条/)
  assert.doesNotMatch(counts.html,/private|staff|openid/)
  await x.wechat.process()
  assert.deepEqual(x.sent.map(x=>x.template_id),[0,1,2,3,4,2].map(i=>'only-fixture-'+i))
  assert.equal(x.sent[3].data.time2.value,day()+' 10:15')
  for(const msg of x.sent)assert.doesNotMatch(JSON.stringify(msg.data),/private|admin|staff/)
  assert.ok(!x.calls.includes('/cgi-bin/message/subscribe/send'))
})

test('更换申诉负责人或取消同意后停止待发投递',async()=>{
  const x=staffSetup(),s=x.store.get()
  await x.configure()
  x.bind(staff,await x.pin())
  const keys=require('../server/official-topics.cjs').keys
  x.call(staff,'officialPreferences',{keys,agree:true})
  s.appeals.ownerIds=['staff']
  for(const mode of ['revoke','cancel']){
    const row=x.queue('appeal_new')
    assert.equal(row.channel,'official')
    if(mode==='revoke')s.appeals.ownerIds=['admin']
    else x.call(staff,'officialPreferences',{keys:[],agree:true})
    await x.wechat.official.deliver(row)
    assert.equal(row.status,'skipped')
    s.appeals.ownerIds=['staff']
  }
  assert.equal(x.sent.length,0)
})

test('意见反馈待处理模板限定给有处理权限的接收人，不能套用到全员反馈和普通员工',async()=>{
  const x=staffSetup(),s=x.store.get()
  x.options.list.push({template_id:'feedback-pending-08',title:'意见反馈待处理提醒',content:'反馈人：{{thing8.DATA}}\n项目名称：{{thing15.DATA}}\n反馈时间：{{time3.DATA}}'})
  const rows=await x.call(admin,'officialTemplates')
  assert.equal(rows.at(-1).suggestion.key,'feedback_pending')
  x.call(admin,'officialConfigure',{id:rows.at(-1).id,key:'feedback_pending',confirm:true})
  x.bind(admin,await x.pin())
  x.call(admin,'officialPreferences',{keys:['board_submission'],agree:true})
  s.officialBindings.staff={...s.officialBindings.admin,revision:'staff-rev',openid:'employee'}
  const option=x.wechat.status(s,admin).official.options.find(o=>o.key==='board_submission')
  assert.ok(option.partial&&option.on)
  assert.match(option.name,/仅意见反馈/)
  Object.assign(s.feedback.items[0],{authorId:'third',authorMode:'anonymous',status:'待查看',audienceType:'all',createdAt:'2026-12-31 10:11:12'})
  assert.equal(x.queue('feedback_new',admin).channel,'official')
  assert.notEqual(x.queue('feedback_new',staff).channel,'official')
  await x.wechat.process()
  assert.equal(x.sent.length,1)
  assert.equal(x.sent[0].template_id,rows.at(-1).id)
  assert.equal(x.sent[0].data.thing15.value,'吐槽大会')
  assert.equal(x.sent[0].data.thing8.value,'匿名用户')
  assert.equal(x.sent[0].data.time3.value,'2026-12-31 10:11:12')
  assert.doesNotMatch(JSON.stringify(x.sent[0].data),/third|真实信息|机具号/)
  x.store.get().feedback.items[0].authorMode='real'
  x.queue('feedback_new',admin)
  await x.wechat.process()
  assert.equal(x.sent.at(-1).data.thing8.value,'实名用户')
  x.store.get().feedback.items[0].status='已关闭'
  assert.notEqual(x.queue('feedback_new',admin).channel,'official')
})

test('回复评论通知原评论者与发帖人，每人一条，禁止回复其他帖或泄露匿名账号',()=>{
  const x=staffSetup(),s=x.store.get()
  const {handle:feedback}=require('../modules/feedback/index.cjs')
  const other={id:'other',role:'employee',name:'第三人'}
  x.ctx.users=[staff,admin,other]
  Object.assign(s.feedback,{comments:[],reactions:[],reports:[]})
  const item=s.feedback.items[0]
  Object.assign(item,{authorMode:'anonymous',content:'意见',audienceType:'all'})
  feedback(s,admin,'comment',{id:item.id,content:'问题',authorMode:'anonymous'},x.ctx)
  const parent=s.feedback.comments[0]
  s.feedback.messages=[]
  feedback(s,other,'comment',{id:item.id,content:'回复',replyTo:parent.id,authorMode:'anonymous'},x.ctx)
  assert.deepEqual(s.feedback.messages.map(x=>x.userId).sort(),['admin','staff'])
  const view=feedback(s,staff,'detail',{id:item.id},x.ctx)
  assert.equal(view.comments[1].replyTo,parent.id)
  assert.equal(view.comments[1].authorId,undefined)
  assert.throws(()=>feedback(s,other,'comment',{id:item.id,content:'错误回复',replyTo:'unrelated'},x.ctx),/不存在/)
})

test('值班申请受理、订单催办、违规警告和评审结果不能替代五类员工提醒',async()=>{
  const x=staffSetup()
  const titles=['员工值班申请已受理通知','订单催办处理通知','管理对象违规警告通知','项目评审结果通知']
  x.options.list=titles.map((title,i)=>({...staffTemplates[0],title,template_id:'test-inapplicable-'+i}))
  const rows=await x.call(admin,'officialTemplates')
  for(const row of rows){
    assert.equal(row.suggestion,undefined)
    assert.throws(()=>x.call(admin,'officialConfigure',{key:'board_submission',id:row.id,confirm:true}),/核对/)
  }
})
