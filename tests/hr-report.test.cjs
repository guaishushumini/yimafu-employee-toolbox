const test=require('node:test'),assert=require('node:assert/strict')
const {dispatch,initial}=require('../server/platform.cjs')
const {parseNotice,parseVendor,complete}=require('../modules/hr/screening.cjs')
const {day}=require('../modules/hr/matching.cjs')
const actor={name:'示例经办',id:'a',role:'admin'},staff={...actor,role:'hr'}
test('按渠道区分未查、未见、同名和无效响应，丢弃多余个人信息',()=>{
  assert.throws(()=>parseNotice({data:[]},'示例甲'))
  assert.throws(()=>parseNotice({iTotalDisplayRecords:1,data:[]},'示例甲'))
  assert.deepEqual(parseNotice({iTotalDisplayRecords:1,data:[{court:'示例法院',publishDate:day(),tosendPeople:'其他人、示例甲'}]},'示例甲'),{status:'list',rows:1,same:1,more:false})
  assert.deepEqual(parseVendor({error_code:230603}),{status:'empty',code:230603})
  assert.equal(parseVendor({error_code:10001}).status,'error')
  assert.throws(()=>parseVendor({error_code:0,result:{}}))
  const ans=parseVendor({error_code:0,result:{fxnavigate:{zhixing:{num:3},shixin:{num:0}},fxcontent:{zhixing:[{casenum:'测试',card:'不应带出',court:'123456789012345678'}]}}})
  assert.equal(ans.groups.length,2)
  assert.equal(ans.partial,true)
  assert.doesNotMatch(JSON.stringify(ans),/不应带出|123456789/)
})
test('免费模式拒绝配置和收费查询，旧密钥不触发请求，保留并发写入',async()=>{
  let data=initial(false)
  const store={get:()=>data,save:s=>{data=s}}
  const run=(user,op,b={},ctx={demo:false,users:[]})=>dispatch(data,user,'hr/'+op,b,ctx)
  const settings={key:'EXAMPLE_NO_CREDENTIAL',approved:true}
  const b={report:true,name:'示例甲',card:'110000190001010004',agree:true,requestId:crypto.randomUUID(),notice:true}
  for(const who of [actor,staff])assert.throws(()=>run(who,'configure',settings))
  data.hr.judicialKey=settings.key
  for(const deny of [{agree:false},{vendor:true},{confirmCharge:true}])assert.throws(()=>run(staff,'check',{...b,...deny}))
  const ctx={demo:false},r=run(staff,'check',b,ctx)
  assert.deepEqual(ctx.query,{id:r.id})
  assert.equal(r.state,'查询中')
  assert.throws(()=>run(staff,'check',b))
  let charges=0
  const work=complete(store,r.id,null,null,{
    notice:async(...args)=>{assert.deepEqual(args,['示例甲']);return {status:'empty'}},
    vendor:async()=>{charges++}
  })
  run(staff,'check',{name:b.name,card:b.card,agree:true,report:true})
  await work
  const dash=run(actor,'dashboard')
  assert.equal(charges,0)
  assert.equal(dash.mode,'free')
  assert.equal(dash.configured,false)
  assert.equal(dash.records.length,2)
  assert.equal(dash.records[1].batch.vendor.status,'off')
  assert.equal(dash.records[1].batch.notice.status,'empty')
  assert(!JSON.stringify(dash).includes(settings.key))
  assert(!JSON.stringify(data).includes(b.card))
  const record=dash.records[1]
  run(staff,'official',{id:r.id,version:record.version,channel:'司法执行',execAreas:['被执行人','限制消费'],date:day(),result:'暂无法查询',agree:true,note:'等待安全验证'})
  assert.deepEqual(run(actor,'dashboard').records[1].manual[0].execAreas,['被执行人','限制消费'])
})
