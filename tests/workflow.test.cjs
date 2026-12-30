const test=require('node:test')
const assert=require('node:assert/strict')
const {mkdtempSync,rmSync,readFileSync}=require('node:fs')
const os=require('node:os'),path=require('node:path')
const {createServer}=require('../server/start.cjs')
const {initAdmin}=require('../scripts/init-admin.cjs')
const {day,maskCard}=require('../modules/hr/matching.cjs')
const tmp=()=>mkdtempSync(path.join(os.tmpdir(),'toolbox-'))
const {once}=require('node:events')
async function open(t,demo=true){
  const dir=tmp()
  const admin={id:'test',name:'管理员',role:'admin'}
  const password='sample-test-pass-01'
  if(!demo)await initAdmin(dir,admin,{username:'admin',phone:'13800000100',password})
  const s=createServer({demo,dir,config:{users:[admin]}})
  s.listen(0,'127.0.0.1')
  await once(s,'listening')
  t.after(()=>{s.close();rmSync(dir,{recursive:true,force:true})})
  const api=async (url,b={},key='',status=200)=>{
    const res=await fetch('http://127.0.0.1:'+s.address().port+'/api/'+url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(b)})
    const r=await res.json()
    assert.equal(res.status,status,JSON.stringify(r.error))
    return r
  }
  const client=async (name,initial=false)=>{
    const {session}=await api('session',demo?{demoUser:name}:{username:name,password:initial?'a'+name:password})
    if(initial)await api('access/password',{password},session)
    return (url,b,status)=>api(url,b,session,status)
  }
  return {api,client,dir,admin:await client('admin')}
}
test('员工隔离、异议、版本冲突和撤回',async t=>{
  const {admin,client}=await open(t)
  const member=await client('member')
  const other=await client('member2')
  const home=await member('home')
  assert.equal(home.tasks.length,1)
  assert(!('proof' in home.tasks[0]))
  await member('hr/dashboard',{},403)
  await member('accounts',{},403)
  await member('logs',{},403)
  const b={id:home.tasks[0].id,version:1,state:'异议处理中',feedback:'请核对本人身份'}
  await other('hr/respond',b,403)
  await member('hr/respond',b)
  await admin('hr/updateTask',{id:b.id,version:1,state:'已取消',reply:'已收到'},409)
  await admin('hr/updateTask',{id:b.id,version:2,state:'待补充材料',reply:'请核对授权范围'})
  await member('hr/respond',{...b,version:3,state:'已撤回'})
  await admin('hr/updateTask',{id:b.id,version:4,state:'待补充材料',reply:'已收到'},400)
})
test('生产空库、角色开通、停用与加密保存',async t=>{
  const {api,client,admin,dir}=await open(t,false)
  await api('session',{demoUser:'admin'},'',401)
  await api('home',{},'',401)
  const h=await admin('hr/dashboard')
  assert.equal(h.records.length,0)
  const card=require('../modules/hr/seed.cjs')(true).staff[0].card
  await admin('hr/staff',{agree:true,rows:[{no:'TEST001',name:'测试员工',card,dept:'测试部门',job:'测试岗位'}]})
  const staff=(await admin('hr/dashboard')).staff[0]
  assert.equal(staff.masked,maskCard(card))
  assert(!('card' in staff))
  const m=await admin('issue',{phone:'13800000101',staffId:staff.id,role:'employee'})
  const employee=await client('13800000101',true)
  await employee('hr/dashboard',{},403)
  const task=await admin('hr/startTask',{staffId:staff.id,purpose:'测试岗位',proof:'TEST',scope:h.options.scopes[0],channel:'个人征信',start:day(),expiry:day(),agree:true})
  const [mine]=await employee('hr/mine')
  assert.equal(mine.id,task.id)
  assert.equal(mine.channel,'个人征信')
  await employee('hr/respond',{id:task.id,version:1,state:'本人已办理',agree:true},400)
  await employee('hr/taskAttachment',{id:task.id,channel:'个人征信',file:'data:application/pdf;base64,JVBERi0xLjQK'})
  await employee('hr/respond',{id:task.id,version:1,state:'本人已办理',agree:true})
  const b={id:task.id,version:2,state:'已出示待复核',date:day(),agree:true,method:h.options.methods[0],result:h.options.creditResults[0]}
  await admin('hr/updateTask',{...b,result:h.options.creditResults[1]},400)
  await admin('hr/updateTask',b)
  await admin('hr/updateTask',{...b,version:3,state:'已复核'})
  await admin('disable',{id:m.id})
  await employee('home',{},401)
  const data=readFileSync(path.join(dir,'workspace.bin'))
  assert(!data.includes(card)&&!data.includes('测试员工'))
})
test('核验资料导入、重复识别、同名及证件冲突、复核失效',async t=>{
  const {admin}=await open(t,false)
  const [a,b]=require('../modules/hr/seed.cjs')(true).staff
  const row=card=>[a.name,card,'司法执行','虚构平台',day(),'测试编号','虚构案例']
  const rows=[['姓名','身份证号','信息类型','信息来源','核实日期','案号或编号','摘要'],row(a.card),row(''),row(maskCard(a.card)),row(b.card),row(a.card)]
  const result=await admin('hr/import',{agree:true,rows})
  assert.deepEqual(result,{count:4,duplicate:1})
  const test={name:a.name,card:a.card}
  await admin('hr/check',test,400)
  await admin('hr/check',{...test,agree:true})
  const dashboard=async()=> (await admin('hr/dashboard')).records[0]
  const r=await dashboard()
  assert.deepEqual(r.hits.map(h=>h.kind),['姓名及证件一致','仅同名','部分号码相符'])
  assert(!JSON.stringify(r).includes(a.card))
  await admin('hr/review',{id:r.id,version:1,agree:true,outcome:'已复核',finding:'已核实相关记录',note:'已核对示例'})
  await admin('hr/official',{id:r.id,version:2,agree:true,channel:'司法执行',result:'暂无法查询',date:day(),note:'待登录'})
  assert.equal((await dashboard()).state,'待复核')
  await admin('hr/removeSource',{id:r.hits[0].key})
  assert.equal((await dashboard()).state,'需重新核验')
})
test('独立模块，草稿与线上版本隔离，管理员审核和下架',async t=>{
  const {admin,client}=await open(t)
  const owner=await client('member'),other=await client('member2')
  const draft={name:'新指引',summary:'新模块',body:'员工自建',submit:true}
  const {id}=await owner('save',draft)
  assert(!(await other('home')).modules.length)
  await owner('decide',{id,rev:1,action:'通过'},403)
  await admin('decide',{id,rev:1,action:'通过'})
  await other('save',{id,rev:2,...draft},403)
  await owner('save',{id,rev:2,...draft,body:'待审核'})
  assert.equal((await other('home')).catalog.find(x=>x.body).body,'员工自建')
  await admin('toggle',{id,active:false})
  assert(!(await other('home')).catalog.some(x=>x.id===id))
  await admin('toggle',{id:'hr',active:false})
  await owner('hr/mine',{},403)
})
