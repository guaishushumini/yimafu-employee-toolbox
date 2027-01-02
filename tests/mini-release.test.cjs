const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {once}=require('node:events')
const {createServer}=require('../server/start.cjs')
const {initAdmin}=require('../scripts/init-admin.cjs')
const dir=process.env.WX_PACKAGE||path.join(__dirname,'../miniprogram')
const base='https://yg.payymf.com/api/'
const event=value=>({detail:{value}})
const tap=dataset=>({currentTarget:{dataset}})
const specs={},events=[],miniTargets=[]
global.wx={
 getDeviceInfo:()=>({platform:'ios'}),stopPullDownRefresh(){},pageScrollTo(){},
 showToast({title}){events.push(title)},reLaunch({url}){events.push(url)},
 navigateTo({url}){events.push(url)},
 navigateToMiniProgram(options){miniTargets.push(options)}
}
global.App=spec=>{specs.app=spec}
require(path.join(dir,'app.js'))
const api=require(path.join(dir,'api.js'))
const config=require(path.join(dir,'app.json'))
for(const name of [...config.pages,...config.subPackages.flatMap(m=>m.pages.map(p=>m.root+'/'+p))]){
 global.Page=spec=>{specs[name]=spec}
 require(path.join(dir,name+'.js'))
 const wxml=fs.readFileSync(path.join(dir,name+'.wxml'),'utf8')
 for(const m of wxml.matchAll(/(?:catch|bind)\w+="([a-zA-Z]+)"/g))assert.equal(typeof specs[name][m[1]],'function',name+' '+m[1])
}
async function open(name){
 const spec=specs[name+'/index']
 const page={...spec,data:structuredClone(spec.data),setData(data){Object.assign(this.data,data)}}
 page.onLoad({});await page.onShow()
 return page
}
test('正式模式从空会话开始，独立验证编号登录、首次修改密码、撤销会话和已过期返回',async t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mini-provider-'))
 const admin={id:'top',name:'测试管理员',role:'admin'}
 const password='only-for-unit-tests'
 await initAdmin(tmp,admin,{username:'testadmin',phone:'13800000201',password})
 const server=createServer({dir:tmp,demo:false,config:{users:[admin]}})
 server.listen(0,'127.0.0.1');await once(server,'listening')
 t.after(()=>{server.close();fs.rmSync(tmp,{recursive:true,force:true});api.clear()})
 const routes=[]
 let token
 const request=async(route,data={},authorization=token)=>fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{
   method:'POST',headers:{'Content-Type':'application/json',authorization:authorization||''},body:JSON.stringify(data)})
 wx.request=async o=>{
   assert(o.url.startsWith(base))
   const route=o.url.slice(base.length)
   routes.push(route)
   if(route==='session'){assert.equal(o.data.portal,'provider');assert(!o.header.Authorization)}
   if(route==='home')token=o.header.Authorization
   const response=await request(route,o.data,o.header.Authorization||'')
   o.success({statusCode:response.status,data:await response.json()})
 }
 assert(!api.local)
 const login=await open('pages/home')
 assert(login.data.signIn&&!login.data.error)
 await open('pages/create')
 assert.equal(events.at(-1),'/pages/home/index')
 assert.deepEqual(routes,[])
 await login.bind(event({username:'',password:''}))
 assert(login.data.notice&&!routes.length)
  assert.match(login.data.notice,/阅读并勾选同意/)
  login.data.privacyAgreed=true
 await login.bind(event({username:'testadmin',password:'invalid-login'}))
 assert(login.data.signIn&&login.data.notice)
 await login.bind(event({username:' testadmin ',password}))
 assert.equal(login.data.home.user.role,'admin')
 assert(!JSON.stringify(login.data).includes(password))
 const phone='13900000205'
 const issue=await request('issue',{name:'测试员工',username:'FWS909',phone,independent:true,grants:{verify:1}})
 assert.equal(issue.status,200)
 const me=await open('pages/me')
 await me.exit()
 assert.equal(routes.at(-1),'logout')
 assert.equal((await request('home')).status,401)
 const initial=await open('pages/home')
  initial.data.privacyAgreed=true
 await initial.bind(event({username:phone,password:'a'+phone}))
 assert.equal(initial.data.setup,'activate')
 await initial.bind(event({password,repeat:'different'}))
 assert(initial.data.notice&&!routes.includes('access/password'))
 await initial.bind(event({password,repeat:password}))
 assert.equal(initial.data.setup,'')
 assert.deepEqual(initial.data.catalog.map(x=>x.id),['work','appeals','wechat','verify','album'])
 initial.open(tap({id:'work'}))
 assert.deepEqual({appId:miniTargets.at(-1).appId,path:miniTargets.at(-1).path,envVersion:miniTargets.at(-1).envVersion},{appId:'wxb91a2af60fb7fd86',path:undefined,envVersion:'release'})
 assert(!initial.data.showTasks)
 const center=await open('pages/create')
 assert(!center.data.canCreate)
 assert.equal(center.data.matches.length,5)
 center.search(event('人事'))
 assert.equal(center.data.matches.length,0)
 center.search(event('核验'))
 center.open(tap({id:'verify'}))
 assert.equal(events.at(-1),'/modules/verify/index/index')
 center.open(tap({id:'album'}))
 assert.equal(events.at(-1),'/modules/album/index/index')
 await request('logout')
 await center.retry()
 assert(!api.ready()&&!center.data.catalog.length&&!center.data.matches.length)
 assert.equal(events.at(-1),'/pages/home/index')
})
test('代理开户先校验授权及确认，限制上送字段，查询角色看不到管理页',async t=>{
 api.clear()
 t.after(()=>api.clear())
 let permission=false,confirm=false,submissions=0
 wx.showModal=o=>o.success({confirm})
 wx.request=o=>{
   const route=o.url.slice(base.length)
   let data
   if(route==='session')data={session:'local-test'}
   else if(route==='verify/stats')data={status:'unbound',manager:false,admin:false}
   else if(route==='home')data={user:{role:'agent',canOpenVerify:permission},grants:{verify:1},demo:false}
   else if(route==='verify/openMerchant'){
     assert.deepEqual(Object.keys(o.data).sort(),['agree','contact','name','phone'])
     submissions++
     data={shopId:'123'}
   }else assert.fail('unexpected route')
   o.success({statusCode:200,data})
 }
 await api.login({username:'test',password:'unittest'})
 const p=await open('modules/verify/index')
 const form=event({name:'虚构门店',phone:'13900000111',contact:'',agree:['ok'],sn:'ignore',agentId:'ignore'})
 p.begin();assert(!p.data.opening)
 permission=true
 await p.retry()
 assert.equal(p.data.tabs.length,1)
 p.begin();assert(p.data.opening)
 await p.submit(event({...form.detail.value,agree:[]}))
 assert(p.data.problem)
 await p.submit(form)
 assert.equal(submissions,0)
 confirm=true
 await Promise.all([p.submit(form),p.submit(form)])
 assert.equal(submissions,1)
 assert(!p.data.opening)
 p.onUnload()
})
test('最高管理员可在小程序核验通新增商户并可选绑机和会员卡',async t=>{
 api.clear()
 t.after(()=>api.clear())
 const calls=[]
 wx.showModal=o=>o.success({confirm:true})
 wx.request=o=>{
   const route=o.url.slice(base.length)
   calls.push({route,data:o.data})
   if(route==='session')return o.success({statusCode:200,data:{session:'admin-mini'}})
   if(route==='home')return o.success({statusCode:200,data:{user:{role:'admin',name:'最高管理员'},grants:{verify:2},demo:false}})
   if(route==='verify/stats')return o.success({statusCode:200,data:{status:'live',admin:true,manager:true,scopes:['merchants.read','merchants.write','devices.bind'],choices:[],shop:'',data:{today:{total:0,pass:0,deny:0,error:0,issued:0},devices:{online:0,total:0},cards:0,members:0,shops:0,days:[]}}})
   if(route==='verify/create'){
     assert.deepEqual(o.data,{external:'star-bar',name:'星遇酒吧',phone:'15617677756',contact:'陈生',min_age:18,card_enabled:true,sns:['MGDF6EQ022AJHKTGA6D'],agree:true})
     return o.success({statusCode:200,data:{ok:true,created:true}})
   }
   assert.fail('unexpected route '+route)
 }
 await api.login({username:'admin',password:'not-used'})
 const page=await open('modules/verify/index')
 assert.equal(page.data.canManage,true)
 page.begin();assert.equal(page.data.openMode,'admin')
 await page.submit(event({external:'star-bar',name:'星遇酒吧',phone:'15617677756',contact:'陈生',min_age:'18',sn:'MGDF6EQ022AJHKTGA6D',card_enabled:['yes'],agree:['ok']}))
 assert.equal(calls.filter(x=>x.route==='verify/create').length,1)
 assert.equal(page.data.opening,false)
 page.onUnload()
})
test('百宝箱商户独立入口、30天免登录、旧请求不能清空新会话',async t=>{
 api.clear()
 t.after(()=>api.clear())
 const routes=[]
 let late
 wx.request=o=>{
   const route=o.url.slice(base.length)
   routes.push(route)
   if(route==='pending'){late=o;return}
   if(route==='session')assert.equal(o.data.portal,'merchant')
   const home={user:{role:'merchant',name:'测试'},grants:{verify:1},tasks:[],catalog:[{id:'verify',native:true,route:'/modules/verify/index/index'}]}
   o.success({statusCode:200,data:route==='session'?{session:'demo'+routes.length}:home})
 }
 const page=await open('pages/home')
 page.portal(tap({type:'merchant'}))
 page.data.privacyAgreed=true
 await page.bind(event({username:'shop',password:'example'}))
 assert.equal(page.data.home.user.role,'merchant')
 const pending=api.api('pending')
 await api.logout()
 await api.login({username:'shop',password:'example',portal:'merchant'})
 late.success({statusCode:401,data:{error:'旧凭证过期'}})
 await assert.rejects(pending,e=>e.status===0)
 assert(api.ready())
 specs.app.hiddenAt=Date.now()-16*60*1000
 specs.app.onShow()
  assert(api.ready())
  assert.notEqual(routes.at(-1),'logout')
})

test('小程序代理商单账号开通员工功能，同组织其他账号仍无员工入口',async t=>{
 api.clear()
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mini-agent-'))
 const admin={id:'root',name:'测试管理员',role:'admin'}
 const password='only-for-unit-tests'
 await initAdmin(tmp,admin,{username:'testadmin',phone:'13800000301',password})
 const server=createServer({dir:tmp,demo:false,config:{users:[admin]}})
 server.listen(0,'127.0.0.1');await once(server,'listening')
 const saved={request:wx.request,setNavigationBarTitle:wx.setNavigationBarTitle}
 t.after(()=>{Object.assign(wx,saved);server.close();fs.rmSync(tmp,{recursive:true,force:true});api.clear()})
 wx.setNavigationBarTitle=()=>{}
 wx.request=async o=>{
   assert(o.url.startsWith(base))
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+o.url.slice(base.length),{
     method:'POST',headers:{'Content-Type':'application/json',authorization:o.header.Authorization||''},body:JSON.stringify(o.data)})
   o.success({statusCode:response.status,data:await response.json()})
 }
 await api.login({username:'testadmin',password})
 const grants={battle:1,training:1}
 const {id:agencyId}=await api.api('access/agency',{name:'测试组织',code:'T01',grants})
 const phone='13900000201',second='13900000202'
 const {id}=await api.api('issue',{name:'测试甲',agencyId,phone,grants})
 await api.api('issue',{name:'测试乙',agencyId,phone:second,grants})
 await api.api('access/grants',{id,grants,employeeFeatures:true})
 await api.api('feedback/create',{audienceType:'all',category:'建议',content:'全员消息'})
 const enter=async phone=>{
   api.clear()
   await api.login({username:phone,password:'a'+phone})
   await api.api('access/password',{password})
   const page=await open('pages/home')
   page.onUnload?.()
   return page
 }
 const authorized=await enter(phone)
 assert.deepEqual(authorized.data.catalog.map(x=>x.id),['work','feedback','appeals','album','training'])
 authorized.open(tap({id:'feedback'}))
 assert.equal(events.at(-1),'/modules/feedback/index/index')
 const feed=await open('modules/feedback/index')
 assert.equal(feed.data.rows[0].content,'全员消息')
 assert.equal(feed.data.canReward,false)
 assert(!('authorId' in feed.data.rows[0]))
 const album=await open('modules/album/index')
 assert.equal(album.data.error,'')
 assert.equal(album.data.canManage,false)
 assert.equal((await open('pages/create')).data.canCreate,true)
 const normal=await enter(second)
 assert.deepEqual(normal.data.catalog.map(x=>x.id),['appeals','training'])
 assert.equal((await open('pages/create')).data.canCreate,false)
 for(const name of ['modules/feedback/index','modules/album/index'])assert((await open(name)).data.error)
})

test('管理员三类均曾授权时可直接再次订阅，拒绝、总开关关闭和重试分别处理',async t=>{
  api.clear()
  const original={request:wx.request,login:wx.login,requestSubscribeMessage:wx.requestSubscribeMessage}
  t.after(()=>{Object.assign(wx,original);api.clear()})
  const saves=[],calls=[]
  let decision='acceptWithAudio',status='accept',offline=false,shape='nested',messageFailure=false
  wx.login=o=>o.success({code:'test-code'})
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='wechat/status'&&offline||route==='feedback/messages'&&messageFailure)return o.fail()
    const notifications={enabled:true,bound:true,templates:['feedback','status','reward'].map(key=>({key,id:'shared',status}))}
    if(route==='wechat/subscribe'){saves.push(o.data);status=o.data.status}
    const data={
      session:{session:'test-token'},home:{user:{role:'admin',name:'管理员'},grants:{},tasks:[],catalog:[]},
      'wechat/status':shape==='nested'?{notifications}:notifications,
      'wechat/bind':{bound:true},'wechat/subscribe':{status},'feedback/messages':[]
    }[route]
    assert.ok(data,route)
    o.success({statusCode:200,data})
  }
  wx.requestSubscribeMessage=o=>{
    calls.push(o.tmplIds)
    if(decision==='disabled')return o.fail({errCode:20004})
    o.success({shared:decision})
  }
  await api.login({username:'test',password:'test'})
  const home=await open('pages/home')
  t.after(()=>clearInterval(home._wukongTicker))
  assert.equal(home.data.notifyReady,false)
  const page=await open('pages/messages')
  assert.equal(page.data.notifyRepeat,true)
  assert.equal(calls.length,0)
  const first=page.enableNotify()
  assert.deepEqual(calls,[['shared']])
  await page.enableNotify()
  await first
  assert.deepEqual(saves,[{templateId:'shared',status:'acceptWithAudio'}])
  assert.match(page.data.notifyMessage,/订阅已成功/)
  decision='reject'
  await page.enableNotify()
  assert.match(page.data.notifyMessage,/未获得授权/)
  assert.equal(page.data.notifyReady,true)
  await home.retry()
  assert.equal(home.data.notifyReady,true)
  decision='disabled'
  await home.enableNotify()
  assert.match(home.data.notifyMessage,/通知已关闭/)
  assert.equal(saves.length,2)
  decision='accept'
  await home.enableNotify()
  assert.equal(home.data.notifyReady,false)
  assert.equal(saves.length,3)
  offline=true
  await page.retry()
  assert.match(page.data.notifyHint,/加载失败/)
  assert.deepEqual(page.data.notifyIds,[])
  offline=false
  shape='flat'
  messageFailure=true
  await page.retry()
  assert.deepEqual(page.data.notifyIds,['shared'])
  wx.requestSubscribeMessage=o=>{api.clear();o.success({shared:'accept'})}
  await page.enableNotify()
  assert.equal(saves.length,3)
})

test('进入首页先展示可关闭提示，免登录不重复弹，只有主动点击才调微信授权',async t=>{
  api.clear()
  const original={request:wx.request,login:wx.login,requestSubscribeMessage:wx.requestSubscribeMessage}
  const pages=[]
  t.after(()=>{for(const p of pages)clearInterval(p._wukongTicker);Object.assign(wx,original);api.clear()})
  let granted=false,calls=0
  wx.login=o=>o.success({code:'fake-code'})
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='wechat/subscribe')granted=true
    const data={
      session:{session:'user1'},home:{user:{role:'employee',name:'员工'},grants:{},tasks:[],catalog:[]},
      'wechat/bind':{bound:true},'wechat/subscribe':{status:'accept'},
      'wechat/status':{notifications:{enabled:true,bound:true,templates:[{key:'feedback',id:'notice',status:granted?'accept':'unknown'}]}}
    }[route]
    o.success({statusCode:200,data})
  }
  wx.requestSubscribeMessage=o=>{calls++;o.success({notice:'accept'})}
  await api.login({username:'sample',password:'example'})
  const first=await open('pages/home')
  pages.push(first)
  assert.equal(first.data.notifyPrompt,true)
  first.dismissReminder()
  await first.retry()
  assert.equal(first.data.notifyPrompt,false)
  assert.equal(first.data.notifyReady,true)
  const next=await open('pages/home')
  pages.push(next)
  assert.equal(next.data.notifyPrompt,false)
  assert.equal(calls,0)
  const pending=next.enableNotify()
  assert.equal(calls,1)
  await pending
  assert.equal(next.data.notifyReady,false)
  assert.equal(next.data.notifyPrompt,false)
  assert.equal(granted,true)
})

test('吐槽发布和评论成功只清空本次输入，网络错误保留草稿',async t=>{
  api.clear()
  const original={request:wx.request,navigateBack:wx.navigateBack,setNavigationBarTitle:wx.setNavigationBarTitle}
  t.after(()=>{Object.assign(wx,original);api.clear()})
  let error=true,backs=0
  wx.setNavigationBarTitle=()=>{}
  wx.navigateBack=()=>{backs++}
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(error&&['feedback/create','feedback/comment'].includes(route))return o.fail()
    const data={session:{session:'staff'},home:{user:{role:'employee'}},'feedback/list':[],'feedback/people':[],
      'feedback/create':{id:'post'},'feedback/comment':{},'feedback/detail':{id:'post'}}[route]
    o.success({statusCode:200,data})
  }
  await api.login({username:'test',password:'example'})
  const publish=await open('modules/feedback/publish')
  const content='这是测试反馈'
  publish.input(event(content))
  await publish.submit(event({content}))
  assert.equal(publish.data.content,content)
  assert.equal(backs,0)
  error=false
  await publish.submit(event({content}))
  assert.equal(publish.data.content,'')
  assert.equal(backs,1)
  const page=await open('modules/feedback/index')
  const draft=(id,value)=>page.commentInput({...tap({id}),...event(value)})
  draft('other','保留另一条')
  draft('post','第一行\n第二行')
  const submit={...tap({id:'post'}),...event({content:'第一行\n第二行'})}
  error=true
  await page.inlineComment(submit)
  assert.equal(page.data.drafts.post,'第一行\n第二行')
  error=false
  await page.inlineComment(submit)
  assert.equal(page.data.drafts.post,'')
  assert.equal(page.data.drafts.other,'保留另一条')
  page.data.detail={id:'post'}
  draft('post','新的评论')
  await page.comment(event({content:'新的评论'}))
  assert.equal(page.data.drafts.post,'')
})

test('小程序消息中心与吐槽大会分别触发本人全部消息和仅吐槽已读',async t=>{
  api.clear()
  const original=wx.request,scopes=[]
  t.after(()=>{wx.request=original;api.clear()})
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='feedback/readAll')scopes.push(o.data.scope)
    const data={session:{session:'member'},home:{user:{role:'employee'}},'feedback/list':[],
      'feedback/people':[],'wechat/status':{notifications:{enabled:false,templates:[]}},'feedback/readAll':{},
      'feedback/messages':[{id:'1',readAt:scopes.includes('all')?'today':''}]}[route]
    o.success({statusCode:200,data})
  }
  await api.login({username:'test',password:'test'})
  const feed=await open('modules/feedback/index')
  await feed.markAllRead()
  const messages=await open('pages/messages')
  assert.equal(messages.data.unread,1)
  await messages.markAllRead()
  assert.equal(messages.data.unread,0)
  assert.deepEqual(scopes,['feedback','all'])
})

test('王牌军相册按年和分类联合筛选，预览仅含筛选内大图，分组分页，批量整理后定位新分类',async t=>{
  api.clear()
  const original={...wx},previews=[],moves=[],details=[]
  t.after(()=>{global.wx=original;api.clear()})
  const photos=Array.from({length:32},(_,i)=>({id:'img'+i,year:i<30?'2030':'2029',kind:['团队活动','关键时刻','年度记忆'][i%3],title:'合影',thumb:'https://images.invalid/tn/'+i,data:'https://images.invalid/full/'+i}))
  let manage=true
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='album/organize'){
      moves.push(o.data)
      for(const x of photos)if(o.data.ids.includes(x.id)){x.year=o.data.year||x.year;x.kind=o.data.kind||x.kind}
      photos.sort((a,b)=>b.year.localeCompare(a.year))
    }
    const data={session:{session:'member'},'album/organize':{updated:2},
      'album/list':{canManage:manage,years:[...new Set(photos.map(x=>x.year))],photos:structuredClone(photos)}}[route]
    o.success({statusCode:200,data})
  }
  wx.previewImage=o=>previews.push(o)
  wx.showModal=o=>details.push(o)
  await api.login({username:'admin',password:'test'})
  const album=await open('modules/album/index')
  assert.equal(album.data.total,32)
  assert.equal(album.data.groups[0].count,30)
  assert.equal(album.data.groups[0].photos.length,24)
  assert.equal(album.data.hasMore,true)
  assert.ok(!JSON.stringify(album.data).includes('/full/'))
  album.onReachBottom()
  assert.deepEqual(album.data.groups.map(g=>g.photos.length),[30,2])
  album.choose(tap({kind:'关键时刻'}))
  assert.equal(album.data.total,11)
  album.yearFilter(event('1'))
  assert.equal(album.data.total,10)
  await album.open(tap({id:'img4'}))
  assert.equal(previews[0].current,photos[4].data)
  album.details(tap({id:'img4'}))
  assert.equal(details[0].title,'合影')
  assert.match(details[0].content,/2030 年 · 关键时刻/)
  assert.deepEqual(previews[0].urls,photos.filter(x=>x.kind==='关键时刻'&&x.year==='2030').map(x=>x.data))
  album.choose(tap({kind:'团队活动'}))
  assert.equal(album.data.total,10)
  assert.ok(album.data.groups[0].photos.every(p=>p.kind==='团队活动'))
  album.imageError(tap({id:'img0',src:photos[0].thumb}))
  assert.equal(album.data.groups[0].photos[0].src,photos[0].data)
  album.edit()
  for(const id of ['img0','img3'])await album.open(tap({id}))
  assert.equal(previews.length,1)
  assert.equal(album.data.chosen,2)
  album.showSheet(tap({sheet:'move'}))
  album.kindChange(event(1))
  album.yearChange(event('2028'))
  await album.organize()
  assert.deepEqual(moves,[{ids:['img0','img3'],year:'2028',kind:'年度记忆',compact:true}])
  assert.equal(album.data.kind,'年度记忆')
  assert.equal(album.data.year,'2028')
  assert.equal(album.data.total,2)
  assert.equal(album.data.editing,false)
  album.clearFilter()
  assert.equal(album.data.total,32)
  manage=false
  await album.onShow()
  album.edit()
  assert.equal(album.data.editing,false)
  album.showSheet(tap({sheet:'upload'}))
  assert.equal(album.data.sheet,'')
})

test('王牌军相册连续上传，单图失败不阻断，重试保留编号，兼容旧版选择器和取消',async t=>{
  api.clear()
  const original={...wx},uploads=[],choices=[],reads=[],saved=[]
  t.after(()=>{global.wx=original;api.clear()})
  let failSecond=true
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='album/upload'){
      uploads.push(o.data)
      if(o.data.name==='team-photo-2'&&failSecond)return o.success({statusCode:500,data:{error:'临时错误'}})
      saved.push({id:o.data.uploadId,year:o.data.year,kind:o.data.kind,data:'https://images.invalid/photo/'+o.data.uploadId})
    }
    const data={session:{session:'admin'},'album/list':{canManage:true,years:saved.length?['2024']:[],photos:structuredClone(saved)},'album/upload':{id:o.data.uploadId}}[route]
    o.success({statusCode:200,data})
  }
  wx.chooseMedia=o=>{
    choices.push(o)
    o.success({tempFiles:[{tempFilePath:'/tmp/123456789012345678.png',width:2000,height:1200},{path:'/tmp/b.png'},{tempFilePath:'/tmp/c.png'}]})
  }
  wx.compressImage=o=>o.success({tempFilePath:o.src+'-'+o.quality})
  wx.getFileSystemManager=()=>({readFile:o=>{
    reads.push(o.filePath)
    const data='iVBORw0KGgo'+(o.filePath.endsWith('png-88')?'A'.repeat(140000):'AAAA')
    o.success({data})
  }})
  await api.login({username:'admin',password:'test'})
  const p=await open('modules/album/index')
  p.showSheet(tap({sheet:'upload'}))
  p.yearChange(event('2024'));p.kindChange(event(2))
  await p.upload()
  assert.equal(choices[0].count,9)
  assert.deepEqual(choices[0].mediaType,['image'])
  assert.deepEqual(choices[0].sourceType,['album'])
  assert.equal(uploads.length,3)
  assert.ok(uploads.every(u=>u.year==='2024'&&u.kind==='团队活动'&&!u.name.includes('123456')))
  assert.ok(uploads[0].thumb.startsWith('data:image/png;base64,'))
  assert.equal(p.data.failed,1)
  assert.equal(p.data.total,2)
  assert.equal(p.data.busy,false)
  assert.ok(!JSON.stringify(p.data).includes('base64'))
  failSecond=false
  await p.retryFailed()
  assert.equal(uploads.length,4)
  assert.equal(uploads[3].uploadId,uploads[1].uploadId)
  assert.equal(p.data.failed,0)
  assert.equal(p.data.total,3)
  assert.equal(p.data.kind,'团队活动')
  wx.chooseMedia=undefined
  wx.chooseImage=o=>{choices.push(o);o.success({tempFilePaths:['/legacy1','/legacy2']})}
  p.showSheet(tap({sheet:'upload'}))
  await p.upload()
  assert.equal(choices[1].count,9)
  assert.equal(p.data.total,5)
  wx.chooseImage=o=>o.fail({errMsg:'chooseImage:fail cancel'})
  p.showSheet(tap({sheet:'upload'}))
  await p.upload()
  assert.equal(p.data.busy,false)
  assert.equal(uploads.length,6)
  wx.chooseImage=o=>{api.clear();o.success({tempFilePaths:['/switched']})}
  await p.upload()
  assert.equal(uploads.length,6)
})

test('服务号提醒仅在配置后出现，绑定须本人确认，解绑不修改原订阅',async t=>{
  api.clear()
  const original={...wx},calls=[]
  t.after(()=>{global.wx=original;api.clear()})
  let enabled=false,bound=false,confirm=false
  wx.showModal=o=>o.success({confirm})
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='wechat/officialBind'||route==='wechat/officialUnbind'){
      calls.push({route,data:o.data})
      bound=route==='wechat/officialBind'
    }
    const data={session:{session:'employee'},'feedback/messages':[],'wechat/status':{notifications:{
      enabled:true,bound:true,templates:[{id:'mini',status:'accept'}],official:{enabled,bound,name:'测试服务号',topics:['申诉进度']}
    }}}[route]||{bound}
    o.success({statusCode:200,data})
  }
  await api.login({username:'account',password:'fake'})
  const messages=await open('pages/messages')
  messages.officialPin(event('1234567890'))
  await messages.linkOfficial()
  assert.equal(calls.length,0)
  enabled=true
  await messages.refresh()
  messages.officialPin(event('1111'));await messages.linkOfficial()
  assert.equal(calls.length,0)
  messages.officialPin(event('1234567890'));await messages.linkOfficial()
  assert.deepEqual(calls,[{route:'wechat/officialBind',data:{pin:'1234567890',agree:true}}])
  assert.equal(messages.data.pin,'')
  assert.equal(messages.data.official.bound,true)
  assert.deepEqual(messages.data.notifyIds,['mini'])
  messages.unlinkOfficial()
  assert.equal(calls.length,1)
  confirm=true
  messages.unlinkOfficial()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls[1].route,'wechat/officialUnbind')
  assert.equal(messages.data.official.bound,false)
  assert.deepEqual(messages.data.notifyIds,['mini'])
})

test('登录后展示服务号轻入口，确认后自动完成，个人凭据不进入地址，返回不重绑',async t=>{
  const original={...wx},calls=[]
  t.after(()=>{global.wx=original;api.clear()})
  let bound=false
  const ticket='d'.repeat(48),proof='s'.repeat(48)
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='wechat/officialFinish'){
      assert.deepEqual(o.data,{ticket,proof,agree:true})
      bound=true
    }
    calls.push(route)
    const data={session:{session:'employee'},'feedback/messages':[],'wechat/status':{notifications:{
      enabled:true,bound:false,templates:[{id:'mini',status:'unknown'}],official:{enabled:true,bound,quick:true,topics:[],options:[]}
    }},'wechat/officialPair':{ticket,proof},'wechat/officialFinish':{bound}}[route]||{}
    o.success({statusCode:200,data})
  }
  await api.login({username:'account',password:'fake'})
  const messages=await open('pages/messages')
  assert.ok(messages.data.official.quick)
  assert.ok(!calls.includes('wechat/officialPair'))
  await messages.quickBind()
  assert.equal(events.at(-1),'/pages/service/index?ticket='+ticket)
  const link={...specs['pages/service/index'],data:{},setData(d){Object.assign(this.data,d)}}
  link.onLoad({ticket})
  assert.equal(link.data.url,'https://yg.payymf.com/wechat/service?pair='+ticket)
  await messages.onShow()
  assert.equal(messages.data.official.bound,true)
  await messages.onShow()
  await messages.quickBind()
  assert.equal(calls.filter(p=>p==='wechat/officialFinish').length,1)
  assert.equal(calls.filter(p=>p==='wechat/officialPair').length,1)
})

test('培训视频记录最后播放秒数，学完及撤销同步列表，过期下载不得覆盖新课程',async t=>{
  api.clear()
  const original={request:wx.request,downloadFile:wx.downloadFile}
  t.after(()=>{Object.assign(wx,original);api.clear()})
  const writes=[]
  const courses=[1,2].map(n=>({n,g:0,sec:60,title:'课程'+n}))
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='training/watch')writes.push(o.data)
    const data={session:{session:'student'},'training/catalog':{courses,groups:['组'],mediaToken:'test',me:{positions:{1:25}}},
      'training/watch':{done:o.data.done?[o.data.n]:[]}}[route]
    o.success({statusCode:200,data})
  }
  await api.login({username:'student',password:'fake'})
  const player=await open('modules/training/index')
  assert.equal(player.data.startSecond,25)
  await player.play()
  assert.match(player.data.video,/01\.mp4/)
  player.timeUpdate({...tap({n:1}),detail:{currentTime:59.9}})
  await player.ended(tap({n:1}))
  assert.deepEqual(writes.at(-1),{n:1,seconds:59,done:true})
  assert.equal(player.data.selected.completed,true)
  assert.equal(player.data.school.me.progressPercent,50)
  assert.equal(player.data.courses[0].completed,true)
  await player.markDone()
  assert.equal(player.data.selected.completed,false)
  assert.equal(player.data.school.me.progressPercent,0)
  let pending
  wx.downloadFile=o=>{pending=o}
  const previous=player.videoError(tap({n:1}))
  player.chooseCourse(tap({n:2}))
  await player.play()
  pending.success({statusCode:200,tempFilePath:'old.mp4'})
  await previous
  assert.match(player.data.video,/02\.mp4/)
  const count=writes.length
  await player.ended(tap({n:1}))
  assert.equal(count,writes.length)
  const fallback=player.videoError(tap({n:2}))
  pending.success({statusCode:200,tempFilePath:'local-02.mp4'})
  await fallback
  assert.equal(player.data.video,'local-02.mp4')
  await player.videoError(tap({n:2}))
  assert.equal(player.data.video,'')
  assert.ok(player.data.playError)
  await player.play()
  assert.equal(player.data.playError,'')
  player.onUnload()
})

test('表单与点按只发送一次，关闭评论详情后忽略延迟返回的结果',async t=>{
  api.clear()
  const original={request:wx.request,navigateBack:wx.navigateBack,setNavigationBarTitle:wx.setNavigationBarTitle}
  t.after(()=>{Object.assign(wx,original);api.clear()})
  const feedback=path.join(dir,'modules/feedback/index/index')
  assert.match(fs.readFileSync(feedback+'.wxml','utf8'),/class="text comment-body".*?item\.content/)
  assert.match(fs.readFileSync(feedback+'.wxss','utf8'),/\.text\{white-space:pre-wrap/)
  const submitted=[],hold=[]
  wx.navigateBack=()=>{}
  wx.setNavigationBarTitle=()=>{}
  wx.request=o=>{
    const route=o.url.slice(base.length)
    if(route==='feedback/detail'){hold.push(o);return}
    if(['feedback/create','feedback/comment'].includes(route))submitted.push(o.data.content)
    const data={session:{session:'staff'},home:{user:{role:'employee'}},'feedback/list':[],'feedback/people':[]}[route]||{}
    o.success({statusCode:200,data})
  }
  await api.login({username:'user',password:'fake'})
  const publish=await open('modules/feedback/publish')
  publish.input(event('新反馈'))
  publish.tapPublish()
  await publish.submit(event({content:'新反馈'}))
  const page=await open('modules/feedback/index')
  const change=value=>page.commentInput({...tap({id:'post'}),...event(value)})
  change('甲\n乙')
  page.tapComment(tap({id:'post'}))
  await new Promise(resolve=>setTimeout(resolve,250))
  await page.inlineComment({...tap({id:'post'}),...event({content:'甲\n乙'})})
  assert.deepEqual(submitted,['新反馈','甲\n乙'])
  assert.equal(page.data.drafts.post,'')
  change('保留内容')
  page.tapComment(tap({id:'post'}))
  page.onHide()
  const pending=page.open(tap({id:'post'}))
  await page.backList()
  hold[0].success({statusCode:200,data:{id:'post'}})
  await pending
  await new Promise(resolve=>setTimeout(resolve,235))
  assert.equal(page.data.detail,null)
  assert.equal(page.data.drafts.post,'保留内容')
  assert.equal(submitted.length,2)
})

test('小悟空聊天发送后清空输入，离开首页停止定时器',()=>{
  const spec=specs['pages/home/index']
  const home={...spec,data:structuredClone(spec.data),setData(data){Object.assign(this.data,data)}}
  home.openWukong()
  assert.ok(home._wukongTicker)
  home.typeWukong(event('今天加油'))
  home.sendWukong({detail:{}})
  assert.equal(home.data.wukongDraft,'')
  assert.equal(home.data.wukongMessages.length,2)
  assert.equal(home.data.wukongLast,'wk-1')
  home.onHide()
  home.startWukongTicker()
  assert.equal(home._wukongTicker,null)
})
