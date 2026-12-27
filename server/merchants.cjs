const {allow,ensure,field,find,pick,uid}=require('./common.cjs')
const types=[
  {id:'verify',name:'核验商户',business:'verify',platform:'易码付核验通'},
  {id:'mall',name:'商城商户',business:'launch',platform:'支付宝小程序上架',kind:'商城'},
  {id:'supermarket',name:'超市商户',business:'launch',platform:'支付宝小程序上架',kind:'超市'},
  {id:'hardware',name:'硬件商城商户',business:'launch',platform:'支付宝小程序上架',kind:'硬件商城'},
  {id:'service',name:'服务类商户',business:'launch',platform:'支付宝小程序上架',kind:'服务'}
]
const typeOf=u=>types.find(t=>t.id===u.merchantType)
const merchants=s=>(s.accounts||[]).filter(a=>a.role==='merchant')
// Merchant login IDs remain independent tenants. An agent's organization is
// an upper bound on access, never evidence that this particular user created it.
const createdBy=(u,m)=>u.role==='agent'&&!!u.id&&!!u.agencyId&&
  m.createdBy===u.id&&m.creatorAgencyId===u.agencyId
const permittedTypes=(s,u)=>types.filter(t=>u.role==='admin'||u.role==='agent'&&
  u.grants[t.business]>0&&!s.disabled?.includes(t.business))
function visibleMerchants(s,u){
  if(u.role==='admin')return merchants(s)
  const allowed=new Set(permittedTypes(s,u).map(t=>t.id))
  const shops=new Set(s.agencies?.find(a=>a.id===u.agencyId)?.shops||[])
  return merchants(s).filter(m=>createdBy(u,m)&&allowed.has(m.merchantType)&&
    (m.merchantType!=='verify'||shops.has(m.shops[0])))
}
function checkCreate(s,u,b){
  if(u.role==='admin')return
  allow(u.role==='agent'&&!!u.agencyId&&!b.id)
  const type=permittedTypes(s,u).find(t=>t.id===b.merchantType)
  allow(type&&u.grants[type.business]===2)
  if(type.business==='verify'){
    const org=s.agencies?.find(a=>a.id===u.agencyId)
    ensure(org&&!org.disabled&&org.shops.includes(b.shopId),
      '请填写管理员已授权给本代理商的商家 ID',403)
  }
}
function saveMerchant(s,b,creator){
  const rows=merchants(s)
  const u=b.id?find(rows,b.id):{role:'merchant',id:uid(),managed:true,revision:0}
  if(!b.id&&creator){
    checkCreate(s,creator,b)
    u.createdBy=creator.id
    if(creator.role==='agent')u.creatorAgencyId=creator.agencyId
  }
  if(b.id)ensure(b.revision===u.revision,'商户资料已变化，请刷新后重试',409)
  const merchantType=pick(b.merchantType,types.map(t=>t.id))
  const code=field(b.code,28).toUpperCase(),name=field(b.name,40)
  ensure(/^[A-Z0-9_-]+$/.test(code),'商户编号限字母、数字、短横线和下划线')
  ensure(!rows.some(a=>a!==u&&a.code===code),'商户编号已存在')
  const shops=[]
  if(merchantType==='verify'){
    ensure(typeof b.shopId==='string'&&/^[1-9]\d{0,14}$/.test(b.shopId),'请填写综合平台的数字商家 ID')
    ensure(!rows.some(a=>a!==u&&a.shops.includes(b.shopId)),'商家 ID 已绑定其他商户')
    shops.push(b.shopId)
  }
  const tasks=s.launch?.rows.filter(x=>x.agencyId===u.id)||[]
  ensure(!tasks.length||merchantType===u.merchantType,'该商户已有小程序任务，请先在任务详情解除关联')
  if(s.verifyAssignments)s.verifyAssignments=s.verifyAssignments.filter(p=>p.agencyId!==u.id||shops.includes(p.id))
  Object.assign(u,{name,code,merchantType,shops,level:pick(b.level??2,[1,2]),revision:u.revision+1})
  for(const task of tasks)task.agencyName=name
  if(!b.id)(s.accounts??=[]).push(u)
  return u
}
module.exports={types,typeOf,merchants,saveMerchant,permittedTypes,visibleMerchants,checkCreate}
