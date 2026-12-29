const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path'),os=require('node:os')
const {once}=require('node:events')
const {createServer}=require('../server/start.cjs')

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')

test('网页、PC 后台和小程序使用 30 天持久会话',()=>{
  const ui=read('web/ui.js')
  const app=read('web/app.js')
  const server=read('server/start.cjs')
  const mini=read('miniprogram/api.js')
  const miniApp=read('miniprogram/app.js')
  const desktop=read('desktop/src/YimafuWorkbench.swift')
  assert.match(ui,/ymfWebSession/)
  assert.match(ui,/sessionLifetime=30\*24\*3600000/)
  assert.match(app,/remember:true/)
  assert.match(server,/b\.remember===true\?30\*24\*3600000:4\*3600000/)
  assert.match(mini,/expiresAt:Date\.now\(\)\+30\*24\*3600000/)
  assert.doesNotMatch(miniApp,/15\*60\*1000/)
  assert.match(desktop,/websiteDataStore = \.default/)
  assert.match(app,/退出后下次登录自动更新/)
  assert.match(app,/pendingVersionKey/)
  assert.doesNotMatch(app,/setTimeout\(\(\)=>location\.reload\(\),180\)/)
})

test('服务重启后保留仍在有效期内的登录会话',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'session-restart-'))
  let server=createServer({demo:true,dir})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
  const request=async(route,data={},token='')=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)})
    return {status:response.status,body:await response.json()}
  }
  const first=await request('session',{demoUser:'admin',remember:true})
  assert.equal(first.status,200)
  const token=first.body.session
  assert.equal(fs.existsSync(path.join(dir,'sessions.json')),true)
  await new Promise(resolve=>server.close(resolve))
  server=createServer({demo:true,dir})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const afterRestart=await request('home',{},token)
  assert.equal(afterRestart.status,200)
  assert.equal(afterRestart.body.user.id,'admin')
})

test('管理员可以看到最近在线的员工客户端数量',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'presence-'))
  const server=createServer({demo:true,dir})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
  const request=async(route,data={},token='')=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)})
    return {status:response.status,body:await response.json()}
  }
  const admin=await request('session',{demoUser:'admin',remember:true})
  const employee=await request('session',{demoUser:'member',remember:true})
  assert.equal((await request('home',{},employee.body.session)).status,200)
  const presence=await request('presence',{},admin.body.session)
  assert.equal(presence.status,200)
  assert.equal(presence.body.onlineEmployees,1)
  assert.equal(presence.body.onlineStaff,1)
  assert.match(presence.body.updatedAt,/T/)
  const home=await request('home',{},admin.body.session)
  assert.equal(home.body.onlineEmployees,1)
})
