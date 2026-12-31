const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {once}=require('node:events')
const {createServer}=require('../server/start.cjs')
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

test('合作伙伴提交账单申诉，负责人处理并向双方发送提醒',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'appeals-'))
  const server=createServer({demo:true,dir});server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
  const request=async(route,data={},token='',status=200)=>{const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)});const body=await r.json();assert.equal(r.status,status,route+' '+(body.error||''));return body}
  const login=async(id)=>{const body=await request('session',{demoUser:id});return body.session}
  const employee=await login('member'),admin=await login('admin')
  const home=await request('home',{},employee)
  assert.equal(home.catalog.some(x=>x.id==='appeals'),true)
  const created=await request('appeals/create',{machineNo:'N5-2026-001',issue:'本月账单中有一笔服务费需要核对'},employee)
  assert.equal(created.status,'待处理')
  assert.equal((await request('appeals/list',{},admin)).length,1)
  assert.equal((await request('feedback/messages',{},admin)).some(x=>x.appealId===created.id),true)
  await request('appeals/list',{status:'需要向支付宝申诉'},admin)
  await request('appeals/update',{id:created.id,status:'需要向支付宝申诉',response:'已提交复核，请等待上游账单反馈',responseImage:image},admin)
  const mine=await request('appeals/list',{},employee)
  assert.equal(mine[0].status,'需要向支付宝申诉')
  assert.equal(mine[0].response,'已提交复核，请等待上游账单反馈')
  assert.match(mine[0].responseImage,/^data:image\/png/)
  assert.equal((await request('feedback/messages',{},employee)).some(x=>x.appealId===created.id&&x.type==='appeal_update'),true)
  await request('appeals/update',{id:created.id,status:'已处理',response:'已完成核对'},employee,403)
})
