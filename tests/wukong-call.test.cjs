const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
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

test('呼叫面板必须先选员工并显示匹配结果，语音指令不重复写入内容',()=>{
  const companion=fs.readFileSync('web/companion.js','utf8')
  const html=fs.readFileSync('web/companion.html','utf8')
  const calls=fs.readFileSync('web/wukong-calls.js','utf8')
  assert.match(html,/id="xw-target-results"/)
  assert.match(html,/id="xw-send" class="xw-send" disabled/)
  assert.match(companion,/cleanVoiceContent/)
  assert.match(companion,/selectTarget/)
  assert.match(calls,/send\.disabled=true/)
  assert.match(calls,/content=content\.replace\(target\.name,' '\)|content=content\.replace\(target\.name,''\)/)
})
