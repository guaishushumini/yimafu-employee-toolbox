'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const vm=require('node:vm')
const {createHash}=require('node:crypto')
const dir=path.resolve(__dirname,'..')
const read=f=>fs.readFileSync(path.join(dir,f))
const w=require('../xiaowukong.js')
const {createService}=require('../server/adapter.cjs')
const members=[
  {id:'a',name:'小禾',no:'A01',tenantId:'test',role:'employee',private:'invisible'},
  {id:'b',name:'小林',no:'B02',tenantId:'test',role:'manager'},
  {id:'c',name:'小兰',tenantId:'test',role:'hr'},
  {id:'d',name:'外部',tenantId:'test',role:'employee',agencyId:'agency'},
  {id:'e',name:'停用',tenantId:'test',role:'employee',disabled:true},
  {id:'f',name:'外站',tenantId:'other',role:'admin'},
  {id:'b',name:'同编号',tenantId:'other',role:'employee'}
]
const ctx=(id,tenant='test')=>({tenantId:tenant,userId:id,users:members})
const body={targetUserId:'b',action:'请回个电话',mode:'voice',content:'核对明天的安排'}
function memory(t){
  const service=createService(':memory:')
  t.after(()=>service.close())
  return service.run
}
test('完整语录、五分钟轮换与每日内容',()=>{
  const archive=JSON.parse(read('assets/语录.json'))
  assert.equal(w.contentCount(),1008)
  assert.equal(new Set(archive.resonance).size,1008)
  assert.equal(archive.floating.length,84)
  const now=new Date('2026-12-28T00:00:00Z')
  assert.equal(w.weeklyAt(now).length,7)
  assert.ok(archive.resonance.includes(w.dailyAt(now)))
  assert.notEqual(w.floatingAt(now),w.floatingAt(new Date(+now+300000)))
  assert.equal(w.floatingAt(now),w.floatingAt(new Date(+now+299999)))
  assert.match(w.localReply('有点累'),/辛苦了/)
  assert.match(w.localReply('聊聊紫霞'),/紫霞/)
})
test('语音解析与歧义保护',()=>{
  const v=w.parseVoice('小林，语音，请回个电话，明天开会',members)
  assert.equal(v.target.id,'b')
  assert.equal(v.mode,'voice')
  assert.equal(v.content,'明天开会')
  assert.equal(v.action,'请回个电话')
  assert.equal(w.parseVoice('A01 来一下',members).target.id,'a')
  for(const q of ['小林小禾','不存在'])assert.equal(w.parseVoice(q,members).target,null)
  assert.equal(w.parseVoice('小林',members.concat({id:'z',name:'小林'})).target,null)
})
test('待办、系统消息、公告与培训未读汇总',()=>{
  assert.deepEqual(w.totals({tasks:[{}, {closed:true}],messageCount:1,notificationCount:2,trainingReportCount:3,announcementCount:4}),{tasks:1,messages:10})
  assert.deepEqual(w.totals({tasks:-2,messages:8,messageCount:5}),{tasks:0,messages:8})
})
test('独立脚本含原图，轻量脚本相对自身路径加载，无固定外部地址',()=>{
  const full=read('xiaowukong.js').toString()
  const light=read('xiaowukong.light.js').toString()
  assert.ok(full.includes(read('assets/Xiaowukong.png').toString('base64')))
  assert.ok(light.length<120000)
  for(const script of [full,light]){
    assert.doesNotMatch(script,/https?:\/\/|wx[a-z0-9]{16}\b|demoWukongCalls|fetch\(/)
    const doc={currentScript:{src:'https://other.invalid/components/widget.js',hasAttribute:()=>false}}
    const context={document:doc,URL}
    vm.runInNewContext(script,context)
    assert.equal(context.XiaoWukong.contentCount(),1008)
  }
  for(const f of ['demo-calls.js','demo.js'])new vm.Script(read(f).toString())
})
test('通讯录仅包含同组织在用内部账号，拒绝冒用身份',t=>{
  const run=memory(t)
  const people=run(ctx('a'),'people')
  assert.deepEqual(people.map(p=>p.id),['b','c'])
  assert.deepEqual(Object.keys(run(ctx('c'),'people')[0]).sort(),['id','name','no','role'])
  for(const id of ['d','e','f','missing'])assert.throws(()=>run(ctx(id),'list'),{status:403})
  assert.throws(()=>run({},'call',body),{status:401})
  for(const id of ['a','d','e','f'])assert.throws(()=>run(ctx('a'),'call',{...body,targetUserId:id}),{status:400})
  const call=run(ctx('a'),'call',{...body,callerId:'b',tenantId:'other'})
  assert.equal(call.callerId,'a')
  assert.deepEqual(run(ctx('b','other'),'pending'),{next:null,count:0})
  assert.throws(()=>run(ctx('b','other'),'read',{id:call.id}),{status:404})
})
test('按顺序提醒，只有接收方能确认，重复确认幂等',t=>{
  const run=memory(t)
  const first=run(ctx('a'),'call',body)
  const second=run(ctx('a'),'call',{...body,mode:'strong'})
  assert.deepEqual(run(ctx('b'),'pending'),{next:first,count:2})
  assert.deepEqual(run(ctx('c'),'list'),[])
  for(const id of ['a','c'])assert.throws(()=>run(ctx(id),'read',{id:first.id}),{status:404})
  const ack=run(ctx('b'),'read',{id:first.id})
  assert.ok(ack.readAt)
  assert.deepEqual(run(ctx('b'),'read',{id:first.id}),ack)
  assert.equal(run(ctx('a'),'list')[1].readAt,ack.readAt)
  assert.deepEqual(run(ctx('b'),'pending'),{next:second,count:1})
  run(ctx('b'),'read',{id:second.id})
  assert.deepEqual(run(ctx('b'),'pending'),{next:null,count:0})
})
test('违规输入回滚，每分钟最多十次',t=>{
  const run=memory(t)
  for(const data of [{action:'任意'},{mode:'all'},{content:'字'.repeat(241)},{content:'12345-67890-12345'}]){
    assert.throws(()=>run(ctx('a'),'call',{...body,...data}),{status:400})
  }
  assert.throws(()=>run(ctx('a'),'oops'),{status:404})
  for(let i=0;i<10;i++)run(ctx('a'),'call',body)
  assert.throws(()=>run(ctx('a'),'call',body),{status:429})
  assert.equal(run(ctx('b'),'pending').count,10)
})
test('服务重启后呼叫仍可确认',t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'xwk-test-'))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  const db=path.join(folder,'test.sqlite')
  let service=createService(db)
  const call=service.run(ctx('a'),'call',body)
  service.close()
  service=createService(db)
  try{assert.ok(service.run(ctx('b'),'read',{id:call.id}).readAt)}
  finally{service.close()}
})
test('文件清单与校验值核对',()=>{
  for(const line of read('SHA256SUMS.txt').toString().trim().split('\n')){
    const [digest,name]=line.split('  ')
    assert.equal(createHash('sha256').update(read(name)).digest('hex'),digest,name)
  }
})
test('无服务器演示版使用同一套呼叫逻辑，双角色收发和回执',()=>{
  const ctx={window:{}}
  vm.runInNewContext(read('demo-calls.js').toString(),ctx)
  const users=members.slice(0,2),state={}
  const mock=(i,op,data={})=>ctx.window.demoWukongCalls(state,users[i],op,data,{users})
  assert.equal(mock(0,'people')[0].name,'小林')
  const id=mock(0,'call',body).id
  assert.ok(id)
  assert.equal(mock(1,'pending').next.id,id)
  mock(1,'read',{id})
  assert.equal(mock(1,'pending').count,0)
  assert.ok(mock(0,'list')[0].readAt)
  assert.notEqual(mock(0,'call',{...body,mode:'strong'}).id,id)
})
