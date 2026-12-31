const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')
test('值日模块只在授权管理员工作台展示，员工消息可进入本人详情',()=>{
  const catalog=JSON.parse(read('miniprogram/catalog.json')),app=JSON.parse(read('miniprogram/app.json'))
  assert.equal(catalog.find(x=>x.id==='duty').route,'/modules/duty/index/index')
  assert.deepEqual(app.subPackages.find(x=>x.root==='modules/duty').pages,['index/index','detail/index'])
  const {initial,dispatch}=require('../server/platform.cjs')
  const state=initial(false)
  const appState={}
  const permitted=require('node:vm').runInNewContext('('+read('web/app.js').match(/function permitted\(k\)\{[\s\S]*?\n\}/)[0]+')',{app:appState,services:[]})
  const user={role:'employee',id:'staff'}
  for(const enabled of [false,true,false]){
    state.duty.adminIds=enabled?[user.id]:[]
    appState.home=dispatch(state,user,'home',{},{users:[user],demo:false})
    assert.equal(appState.home.catalog.some(m=>m.id==='duty'),enabled)
    assert.equal(permitted('duty'),enabled)
  }
  assert.match(read('web/duty.js'),/duty\/setAdmins/)
  assert.match(read('miniprogram/pages/messages/index.js'),/modules\/duty\/detail\/index\?id=/)
})
