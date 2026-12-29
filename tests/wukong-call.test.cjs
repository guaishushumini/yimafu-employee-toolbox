const test=require('node:test')
const assert=require('node:assert/strict')
const wukong=require('../modules/wukong/index.cjs')

const users=[{id:'admin',name:'林悦',role:'admin'},{id:'e1',name:'陈明远',role:'employee'},{id:'e2',name:'许静怡',role:'employee'},{id:'shop',name:'门店',role:'merchant'}]
function context(){return {users,changed:false}}

test('小悟空呼叫员工生成强提醒并排除商户',()=>{
  const state={wukong:{calls:[]}}
  const call=wukong.handle(state,users[0],'call',{targetUserId:'e1',action:'请马上联系我',mode:'strong',content:'会议室见'},context())
  assert.equal(call.targetName,'陈明远');assert.equal(call.mode,'strong')
  assert.equal(wukong.handle(state,users[1],'pending',{},context()).next.id,call.id)
  assert.throws(()=>wukong.handle(state,users[0],'call',{targetUserId:'shop',action:'请到我这里来',mode:'strong'},context()),e=>e.status===400)
})

test('语音呼叫保存播报方式并可由目标确认',()=>{
  const state={wukong:{calls:[]}}
  const ctx=context()
  const call=wukong.handle(state,users[1],'call',{targetUserId:'e2',action:'请回个电话',mode:'voice',content:'下班前找我'},ctx)
  assert.equal(call.mode,'voice')
  assert.equal(wukong.handle(state,users[2],'pending',{},ctx).next.id,call.id)
  const read=wukong.handle(state,users[2],'read',{id:call.id},ctx)
  assert.equal(read.readAt.length,16)
  assert.equal(wukong.handle(state,users[2],'pending',{},ctx).next,null)
})
