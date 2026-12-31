const test=require('node:test')
const assert=require('node:assert/strict')
const feedback=require('../modules/feedback/index.cjs')
const wx=require('../modules/wechat/index.cjs')
const {createWechatNotifier}=require('../server/wechat-notify.cjs')
const admin={id:'root',role:'admin'},staff={id:'staff',role:'employee'},manager={id:'manager',role:'manager'}
const users=[admin,staff,manager,{id:'closed',role:'employee',disabled:true},{id:'shop',role:'merchant'},{id:'partner',role:'agent',agencyId:'org'},
  {id:'allowed',role:'agent',agencyId:'org',employeeFeatures:true},{id:'disabled-org',role:'agent',agencyId:'off',employeeFeatures:true}]
function setup(accounts=users){
  let state={feedback:feedback.seed(),agencies:[{id:'org'},{id:'off',disabled:true}],wechatBindings:{}}
  const sent=[]
  const store={get:()=>state,save:s=>{state=s}}
  const wechat=createWechatNotifier({config:{users:accounts,wechat:{appid:'id',secret:'dummy'}},store,fetchImpl:async(url,o)=>{
    if(url.includes('/token?'))return {json:async()=>({access_token:'fake'})}
    sent.push(JSON.parse(o.body))
    return {ok:true,json:async()=>({errcode:0})}
  }})
  const ctx={users:accounts,wechat}
  const create=(audienceType='all',targetUserId='')=>feedback.handle(state,admin,'create',{audienceType,targetUserId,authorMode:'anonymous',category:'吐槽',content:'隐私原文'},ctx)
  return {store,sent,ctx,create}
}
test('全员反馈逐账号写站内和微信，仅活跃授权员工收到，发布者已读，回复仍未读',async()=>{
  const {store,sent,ctx,create}=setup()
  const s=store.get()
  for(const u of users){
    s.wechatBindings[u.id]={openid:u.id}
    ctx.wechat.subscribe(s,u,{templateId:'feedback',status:'accept'},ctx)
  }
  const item=create()
  assert.equal(item.readStatus,'已读')
  assert.deepEqual(s.feedback.messages.map(m=>m.userId).sort(),['allowed','manager','staff'])
  assert.equal(s.feedback.deliveries.length,3)
  await ctx.wechat.process()
  assert.deepEqual(sent.map(d=>d.touser).sort(),['allowed','manager','staff'])
  assert.ok(sent.every(d=>!JSON.stringify(d).includes('隐私原文')))
  const state=store.get(),f=state.feedback
  f.messages.push({id:'legacy',type:'feedback_new',createdAt:item.createdAt,userId:admin.id,feedbackId:item.id,readAt:''})
  assert.ok(feedback.inbox(f,admin)[0].readAt)
  assert.equal(feedback.handle(state,admin,'list',{read:'unread'},ctx).length,0)
  feedback.handle(state,staff,'comment',{id:item.id,content:'收到'},ctx)
  assert.equal(feedback.handle(state,admin,'list',{read:'unread'},ctx).length,1)
  assert.equal(wx.handle(state,admin,'feedbackReport',{},ctx)[0].sent,3)
  assert.throws(()=>wx.handle(state,manager,'feedbackReport',{},ctx),/无权/)
})
test('补发仅本人最近公开帖，旧收件人和作者排除，保留阅读状态，重复请求被拒',()=>{
  const {store,ctx,create}=setup(),s=store.get()
  const post=create()
  s.feedback.messages=s.feedback.messages.filter(m=>m.userId===manager.id)
  s.feedback.deliveries=s.feedback.deliveries.filter(m=>m.userId===manager.id)
  feedback.handle(s,staff,'detail',{id:post.id},ctx)
  assert.equal(wx.handle(s,admin,'feedbackReport',{},ctx)[0].missing,2)
  const send=(user,id)=>wx.handle(s,user,'backfill',{id},ctx)
  assert.throws(()=>send(manager,post.id),/无权/)
  assert.equal(send(admin,post.id).count,2)
  assert.ok(s.feedback.messages.find(m=>m.userId===staff.id).readAt)
  assert.equal(s.feedback.deliveries.length,3)
  assert.throws(()=>send(admin,post.id),/无权/)
  const privatePost=create('person',manager.id)
  assert.throws(()=>send(admin,privatePost.id),/无权/)
  assert.equal(s.feedback.messages.filter(m=>m.feedbackId===privatePost.id).length,1)
})
test('超过 20 人的全员提醒无需再次访问页面就能处理完',async()=>{
  const accounts=[admin,...Array.from({length:42},(_,i)=>({id:'e'+i,role:'employee'}))]
  const {store,ctx,create}=setup(accounts)
  create()
  await ctx.wechat.process()
  for(let i=0;i<40&&store.get().feedback.deliveries.some(d=>d.status==='pending');i++)await new Promise(r=>setTimeout(r,10))
  assert.equal(store.get().feedback.deliveries.filter(d=>d.status==='skipped').length,42)
})

test('消息中心全部已读跨越 100 条展示上限，只动本人可见记录，不代确认公告，不改变微信队列',()=>{
  const {dispatch}=require('../server/platform.cjs')
  const {store,ctx,create}=setup()
  const state=store.get(),item=create(),privatePost=create('person',manager.id)
  const f=state.feedback
  for(let i=0;i<123;i++)f.messages.push({userId:staff.id,type:'board_submission',id:'test-'+i,readAt:''})
  state.notifications={items:[{id:'general',audience:'staff'},{id:'internal',audience:'hr'}],reads:{}}
  state.announcements={items:[{id:'must',audience:'staff'}],acks:{}}
  const before=structuredClone(f.deliveries)
  assert.equal(feedback.handle(state,staff,'messages',{},ctx).length,100)
  const result=dispatch(state,staff,'feedback/readAll',{userId:manager.id},ctx)
  assert.equal(result.messages,124)
  assert.ok(f.messages.filter(m=>m.userId===staff.id).every(x=>x.readAt))
  assert.ok(f.messages.filter(m=>m.userId===manager.id).every(x=>!x.readAt))
  assert.ok(state.notifications.reads.staff.general)
  assert.equal(state.notifications.reads.staff.internal,undefined)
  assert.deepEqual(state.announcements.acks,{})
  assert.ok(f.items.find(x=>x.id===item.id).readBy.includes(staff.id))
  assert.equal(f.items.find(x=>x.id===privatePost.id).readBy,undefined)
  assert.deepEqual(before,f.deliveries)
  assert.equal(dispatch(state,staff,'feedback/readAll',{},ctx).messages,0)
  assert.equal(feedback.handle(state,staff,'list',{read:'unread'},ctx).length,0)
  create()
  assert.equal(feedback.handle(state,staff,'list',{read:'unread'},ctx).length,1)
})

test('吐槽大会全部已读不会改动其他板块的未读提醒',()=>{
  const {store,ctx,create}=setup()
  const state=store.get()
  create()
  state.feedback.messages.push({id:'appeal',type:'appeal_new',userId:staff.id,readAt:''})
  assert.equal(feedback.handle(state,staff,'readAll',{scope:'feedback'},ctx).messages,1)
  assert.equal(state.feedback.messages.at(-1).readAt,'')
})
