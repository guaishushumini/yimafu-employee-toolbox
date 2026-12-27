const test=require('node:test')
const assert=require('node:assert/strict')
const {dispatch,initial}=require('../server/platform.cjs')
const {day}=require('../modules/hr/matching.cjs')
const today=day(),past=n=>new Date(Date.parse(today)-86400000*n).toISOString().slice(0,10)
function create(){
  const state=initial(false)
  const call=(op,b={},role='admin')=>dispatch(state,{name:'管理人员',role},'battle/'+op,b,{users:[]})
  return {state,call}
}
const cfg={name:'动销月',start:past(5),end:today,primary:1,rank:'rate',published:false,
 metrics:[{name:'装机数',unit:'台'},{name:'成交额',unit:'元'}],
 teams:[{name:'一队',targets:[100,510]},{name:'二队',targets:[10,12]}]}
const r={team:'一队',member:'队员甲',date:today,values:[7,.1]}

test('公司大屏按需读取，只有最高管理员能设置，代理商、无权账号与演示站均不能读取',()=>{
  const {state,call}=create()
  const url='https://admin.payymf.com/n5-screen/#'+'Example_Token-'.repeat(3)+'x'
  const save={url,agree:true}
  const agent={role:'agent',agencyId:'external',grants:{battle:2}}
  const staff={role:'employee',grants:{battle:1}}
  const off={role:'employee',grants:{battle:0}}
  const query=(u,path,demo=false)=>dispatch(state,u,path,{}, {users:[],demo})
  call('save',cfg)
  assert.throws(()=>call('setScreen',save,'employee'),{status:403})
  assert.throws(()=>call('setScreen',{url}),{status:400})
  for(const bad of [url.replace('https:','http:'),url.replace('.com/','.com.example.org/'),url.replace('#','?'),url+'/',url+'?token=1','javascript:alert(1)'])
    assert.throws(()=>call('setScreen',{url:bad,agree:true}),{status:400})
  call('setScreen',save)
  assert.equal(query(staff,'home').hasBattleScreen,true)
  assert(!JSON.stringify([state.logs,query(staff,'home'),query(staff,'battle/view')]).includes(url))
  assert.equal(query(staff,'battle/screen').url,url)
  for(const u of [agent,off]){
    assert.equal(query(u,'home').hasBattleScreen,false)
    assert.throws(()=>query(u,'battle/screen'),{status:403})
  }
  assert.throws(()=>query(staff,'battle/screen',true),{status:403})
  assert.throws(()=>dispatch(state,{role:'manager',grants:{battle:2}},'battle/setScreen',save,{}),{status:403})
  call('setScreen',{agree:true,reset:true})
  assert.throws(()=>query(staff,'battle/screen'),{status:403})
  assert.equal(call('view').board.name,cfg.name)
})

test('无可见战役时仅显示示例，草稿隔离，发布后允许查看，撤回后隐藏',()=>{
  const {state,call}=create()
  assert.equal(call('view').board.sample,true)
  assert.equal(state.battles,undefined)
  assert.equal(state.logs.length,0)
  const {id}=call('save',cfg)
  assert.equal(call('view').board.rowCount,0)
  for(const role of ['hr','employee']){
    assert.deepEqual(call('view',{id},role).list,[])
    assert.equal(call('view',{id},role).board.sample,true)
    for(const op of ['records','save','report','remove'])assert.throws(()=>call(op,{id,version:1},role),{status:403})
  }
  call('save',{...cfg,id,version:1,published:true})
  const b=call('view',{id},'employee').board
  assert.equal(b.id,id)
  assert.equal(b.primary,1)
  assert.equal(b.rank,'rate')
  assert.deepEqual(b.targets,[110,522])
  call('save',{...cfg,id,version:2})
  assert.deepEqual(call('view',{id},'employee').list,[])
  assert.equal(state.logs.length,3)
})
test('按日、战队和成员汇总，区分零上报与未上报，独立计算多个战役',()=>{
  const {call}=create()
  const {id}=call('save',cfg)
  call('report',{id,version:1,rows:[r,{...r,team:'二队',values:[2,.2]},{...r,date:past(1),values:[0,0]},{...r,date:past(3),values:[12,1.18]}]})
  const b=call('view',{id}).board
  assert.deepEqual(b.totals,[21,1.48])
  assert.deepEqual(b.added,[9,.3])
  assert.equal(b.members.length,2)
  assert.deepEqual(b.teams[0].values,[19,1.28])
  assert.deepEqual(b.trend.map(t=>t.reported),[false,false,true,false,true,true])
  const second=call('save',{...cfg,name:'第二战役'})
  assert.deepEqual(call('view',second).board.totals,[0,0])
  assert.equal(call('view',{id}).board.rowCount,4)
})
test('重复和非法行整批拒绝，覆盖须确认，校验版本，已有战报的指标固定，可撤销',()=>{
  const {call}=create()
  const {id}=call('save',cfg)
  const report=(rows,version=1,replace=false)=>call('report',{id,version,rows,replace})
  for(const bad of [{values:[-1,2]},{values:[0,'0.001']},{date:past(6)},{date:past(-1)},{team:'三队'},{values:[]},{}]){
    assert.throws(()=>report([r,{...r,...bad}]),{status:400})
    assert.equal(call('view').board.rowCount,0)
  }
  report([r])
  assert.throws(()=>report([r]),{status:409})
  assert.throws(()=>report([r],2),/覆盖/)
  assert.throws(()=>call('save',{...cfg,id,version:2,metrics:[...cfg.metrics].reverse()}),/已有战报/)
  assert.throws(()=>call('save',{...cfg,id,version:2,teams:[cfg.teams[1]]}),/覆盖已有战报/)
  report([{...r,values:[1,2]}],2,true)
  assert.deepEqual(call('view').board.totals,[1,2])
  const {rows}=call('records',{id,version:3})
  assert.equal(rows.length,1)
  call('remove',{id,version:3,rowId:rows[0].id})
  assert.equal(call('view').board.rowCount,0)
})
test('指标、战队、目标与周期校验，支持八个指标并设置第八个为默认',()=>{
  const {call}=create()
  for(const bad of [{primary:3},{start:past(366)},{rank:'other'},{teams:[]},{metrics:[]},{teams:[{name:'A',targets:[1,0]}]},{teams:[null]},{metrics:[cfg.metrics[0],cfg.metrics[0]]}]){
    assert.throws(()=>call('save',{...cfg,...bad}),{status:400})
  }
  const metrics=Array.from({length:8},(_,i)=>({name:'指标'+i,unit:'项'}))
  call('save',{...cfg,metrics,primary:7,teams:[{name:'A',targets:metrics.map((_,i)=>i+1)}]})
  assert.equal(call('view').board.primary,7)
  assert.equal(call('view').board.targets[7],8)
})
