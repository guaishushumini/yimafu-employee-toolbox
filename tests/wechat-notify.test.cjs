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
