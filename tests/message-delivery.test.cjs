const test=require('node:test')
const assert=require('node:assert/strict')
const notifications=require('../server/notifications.cjs')
const announcements=require('../server/announcements.cjs')

function context(){
  const deliveries=[]
  return {deliveries,users:[
    {id:'admin',name:'管理员',role:'admin'},
    {id:'employee',name:'员工',role:'employee'},
    {id:'hr',name:'人事',role:'hr'},
    {id:'merchant',name:'商户',role:'merchant'},
    {id:'disabled',name:'停用员工',role:'employee',disabled:true}
  ],wechat:{queue(state,ids,message){deliveries.push({ids,message})}}}
}

test('全员通知写入小程序消息中心并排除商户和停用账号',()=>{
  const state={},ctx=context()
  notifications.handle(state,ctx.users[0],'publish',{title:'系统维护',body:'今晚九点维护',audience:'all'},ctx)
  assert.equal(state.notifications.items.length,1)
  assert.deepEqual(state.feedback.messages.map(x=>x.userId).sort(),['admin','employee','hr'])
  assert.equal(ctx.deliveries.length,3)
  assert(ctx.deliveries.every(x=>x.message.type==='notification'))
})

test('人事公告只提醒人事范围并进入消息中心',()=>{
  const state={},ctx=context()
  announcements.handle(state,ctx.users[0],'publish',{title:'人事公告',body:'请查看',audience:'hr'},ctx)
  assert.deepEqual(state.feedback.messages.map(x=>x.userId),['hr','admin'])
  assert(ctx.deliveries.every(x=>x.message.type==='announcement'))
})

test('多名负责人各有一条站内与微信提醒，提交人包含负责人也不漏发，名单去重',()=>{
  const appeals=require('../modules/appeals/index.cjs')
  const ctx=context(),state={}
  const ids=['admin','hr','employee']
  appeals.handle(state,ctx.users[0],'setOwners',{ownerIds:[...ids,'hr']},ctx)
  appeals.handle(state,ctx.users[1],'create',{machineNo:'TEST-777',issue:'不应向外披露申诉内容'},ctx)
  assert.deepEqual(ctx.deliveries.flatMap(x=>x.ids).sort(),ids.sort())
  assert.ok(ctx.deliveries.every(x=>x.message.type==='appeal_new'&&!/TEST-777|申诉内容/.test(x.message.summary)))
  assert.throws(()=>appeals.handle(state,ctx.users[0],'setOwners',{ownerIds:['merchant']},ctx))
  assert.throws(()=>appeals.handle(state,ctx.users[0],'setOwners',{ownerIds:['disabled']},ctx))
})

test('值日完成只在状态改变时逐个提醒本板块负责人',()=>{
  const duty=require('../modules/duty/index.cjs'),ctx=context(),state={}
  duty.handle(state,ctx.users[0],'setAdmins',{adminIds:['hr','admin','hr']},ctx)
  const plan=duty.handle(state,ctx.users[0],'create',{startDate:'2026-12-30',assigneeId:'employee'},ctx)
  assert.equal(ctx.deliveries.length,2)
  ctx.deliveries.length=0
  for(let n=0;n<2;n++)duty.handle(state,ctx.users[1],'complete',{id:plan.entries[0].id},ctx)
  assert.deepEqual(ctx.deliveries.flatMap(x=>x.ids).sort(),['admin','hr'])
  assert.ok(ctx.deliveries.every(x=>x.message.dutyId===plan.entries[0].id))
})
