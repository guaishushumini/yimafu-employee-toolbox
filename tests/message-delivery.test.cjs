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
