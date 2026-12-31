const test=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const os=require('node:os')
const {once}=require('node:events')
const {createServer}=require('../server/start.cjs')
const app=require('../miniprogram/app.json')
const pages=[...app.pages,...app.subPackages.flatMap(m=>m.pages.map(p=>m.root+'/'+p))]
test('入口、分包与静态资源',()=>{
  const exists=file=>assert(fs.existsSync(path.join(__dirname,'../miniprogram',file)),file)
  const catalog=require('../miniprogram/catalog.json')
  assert.equal('navigateToMiniProgramAppIdList' in app,false)
  for(const m of catalog)if(m.appId)assert.match(m.appId,/^wx[0-9a-f]{16}$/);else assert(pages.includes(m.route.slice(1)))
  for(const item of app.tabBar.list){exists(item.iconPath);exists(item.selectedIconPath)}
  for(const p of pages){
    for(const ext of ['.js','.json','.wxml','.wxss'])exists(p+ext)
    const src=fs.readFileSync(path.join(__dirname,'../miniprogram',p+'.wxml'),'utf8')
    for(const match of src.matchAll(/\/assets\/[A-Za-z-]+\.png/g))exists(match[0])
  }
})
test('模拟微信运行环境并通过本地服务验证员工与人事跨端流程',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-toolbox-'))
  const server=createServer({dir})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const logs=[],miniTargets=[]
  t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true});delete global.wx;delete global.Page})
  const storage={}
  global.wx={
    getSystemInfoSync:()=>({platform:'devtools'}),getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),
    getStorageSync:k=>storage[k],setStorageSync:(k,v)=>{storage[k]=v},
    request:async opts=>{
      const res=await fetch(opts.url.replace(':8788',':'+server.address().port),{method:opts.method,headers:opts.header,body:JSON.stringify(opts.data)})
      opts.success({statusCode:res.status,data:await res.json()})
    },
    stopPullDownRefresh(){},setNavigationBarTitle(){},showToast({title}){logs.push(title)},
    navigateTo({url}){logs.push(url)},navigateToMiniProgram(options){miniTargets.push(options)},redirectTo({url}){logs.push(url)},pageScrollTo(){},reLaunch(){},
    showModal({success}){global.pending=success({confirm:true})}
  }
  const specs={}
  for(const p of pages){
    global.Page=spec=>{specs[p]=spec}
    require('../miniprogram/'+p+'.js')
    const wxml=fs.readFileSync(path.join(__dirname,'../miniprogram',p+'.wxml'),'utf8')
    for(const m of wxml.matchAll(/(?:catch|bind)\w+="([a-zA-Z]+)"/g))assert.equal(typeof specs[p][m[1]],'function',p+' '+m[1])
  }
  async function open(key,q={}){
    const orig=specs[key]
    const page={...orig,data:structuredClone(orig.data),setData(data){Object.assign(this.data,data)}}
    page.onLoad(q)
    await page.onShow()
    assert(!page.data.error,page.data.error)
    return page
  }
  const home=await open('pages/home/index')
  assert.equal(home.data.home.user.role,'employee')
  assert.equal(home.data.local,true)
  assert.equal(home.data.catalog[0].id,'work')
  home.open({currentTarget:{dataset:{id:'hr'}}})
  assert(logs.includes('/modules/hr/index/index'))
  home.open({currentTarget:{dataset:{id:'work'}}})
  const jump=miniTargets.at(-1)
  assert.deepEqual({appId:jump.appId,path:jump.path,envVersion:jump.envVersion},{appId:'wxb91a2af60fb7fd86',path:undefined,envVersion:'release'})
  assert.equal(typeof jump.success,'function')
  assert.equal(typeof jump.fail,'function')
  assert.equal(typeof jump.complete,'function')
  const employee=await open('modules/hr/index/index')
  assert.equal(employee.data.h,null)
  const task=await open('modules/hr/task/index',{id:employee.data.tasks[0].id})
  const {api:miniApi}=require('../miniprogram/api.js')
  await miniApi('hr/taskAttachment',{id:task.data.item.id,channel:task.data.item.channel,file:'data:application/pdf;base64,JVBERi0xLjQK'})
  await task.retry()
  task.respond({currentTarget:{dataset:{state:'本人已办理'}}});await global.pending
  assert.equal(task.data.item.state,'本人已办理')
  const creator=await open('pages/create/index')
  creator.setData({edit:{name:'交通指南',summary:'出行',body:'前往公司'}})
  await creator.save({currentTarget:{dataset:{kind:'submit'}}})
  assert.equal(creator.data.modules[0].status,'待审核')
  const me=await open('pages/me/index')
  await me.changeUser({currentTarget:{dataset:{id:'hr'}}})
  const desk=await open('modules/hr/index/index')
  assert.equal(desk.data.h.tasks[0].state,'本人已办理')
  const check=await open('modules/hr/check/index')
  check.change({detail:{value:1}})
  await check.submit({detail:{value:{agree:['ok']}}})
  const id=logs.at(-1).split('id=')[1]
  const record=await open('modules/hr/record/index',{id})
  assert.equal(record.data.record.hits[0].kind,'仅同名')
  record.setData({mode:'official',c:0,result:2})
  await record.submit({detail:{value:{agree:['ok'],note:'测试'}}})
  assert.equal(record.data.record.manual[0].result,'本次检索未见相关记录')
  record.setData({mode:'review',outcome:2})
  await record.submit({detail:{value:{agree:['ok'],note:'排除同名'}}})
  assert.equal(record.data.record.state,'已排除同名')
  await me.changeUser({currentTarget:{dataset:{id:'admin'}}})
  const adminHome=await open('pages/home/index')
  adminHome.open({currentTarget:{dataset:{id:'verify'}}})
  assert(logs.includes('/modules/verify/index/index'))
  const verify=await open('modules/verify/index/index')
  assert.equal(verify.data.result.status,'pending')
  await verify.sample()
  assert.equal(verify.data.stats[0][1],326)
  await verify.openTab({currentTarget:{dataset:{op:'records'}}})
  assert.equal(verify.data.result.data.rows.length,20)
  await verify.move({currentTarget:{dataset:{step:1}}})
  assert.equal(verify.data.result.data.page,2)
  const requests=[]
  const shop={id:'17',name:'模拟门店',readOnly:true,syncId:53}
  wx.request=o=>{
    requests.push(o.data)
    const grouped=!o.data.shop
    const counters={today:{total:3,pass:3,deny:0,error:0,issued:1},devices:{online:1,total:2},cards:1,shops:1}
    o.success({statusCode:200,data:{status:'live',admin:true,manager:true,canMembers:true,canCompare:true,
      choices:[shop],shop:o.data.shop,grouped,data:{...counters,page:1,pages:1,total:1,rows:grouped?[shop]:[{code:'****3344',visits:2}]}}})
  }
  const live=await open('modules/verify/index/index')
  assert.equal(live.data.options[0].label,'按门店汇总')
  assert(live.data.tabs.some(([k])=>k==='members'))
  await live.openTab({currentTarget:{dataset:{op:'members'}}})
  await live.drill({currentTarget:{dataset:{id:'17'}}})
  assert.equal(requests.at(-1).syncId,53)
  assert.equal(live.data.result.data.rows[0].code,'****3344')
  live.onUnload()
  delete global.pending
})
