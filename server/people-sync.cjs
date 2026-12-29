const crypto=require('node:crypto')
const fs=require('node:fs')
const {ensure,field,uid}=require('./common.cjs')
const {providerProfile}=require('./provider.cjs')
const {defaults}=require('./access.cjs')
const {cleanName,goodName,stamp}=require('../modules/hr/matching.cjs')

const SOURCE='YMF'
const MAX_SKEW=300

function configuredSecret(config){
  if(config?.peopleSync?.secret)return String(config.peopleSync.secret)
  if(process.env.YMF_BBX_EMPLOYEE_SECRET)return String(process.env.YMF_BBX_EMPLOYEE_SECRET)
  try{
    const text=fs.readFileSync('/data/employee-box/config/people-sync.env','utf8')
    const match=/^YMF_BBX_EMPLOYEE_SECRET=([^\r\n]+)$/m.exec(text)
    return match?.[1]?.trim()||''
  }catch{return ''}
}

function text(value,limit,optional=false){
  return field(value===undefined||value===null?'':String(value),limit,optional)
}
function bounded(value,limit,label){
  const out=value===undefined||value===null?'':String(value).trim()
  ensure(out&&out.length<=limit,label+'无效')
  return out
}
function optionalText(value,limit){
  if(value===null||value===undefined||String(value).trim()==='')return ''
  return text(value,limit)
}
function isDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+'T00:00:00Z'))}
function isUuid(value){return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)}
function sameSecret(a,b){
  if(typeof a!=='string'||typeof b!=='string'||!a||a.length!==b.length)return false
  return crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b))
}
function signatureHeaders(req,now=Math.floor(Date.now()/1000)){
  const timestamp=String(req.headers['x-ymf-timestamp']||'')
  const signature=String(req.headers['x-ymf-signature']||'')
  ensure(/^\d{10}$/.test(timestamp)&&/^v1=[0-9a-f]{64}$/.test(signature),'签名格式无效',401)
  ensure(Math.abs(now-Number(timestamp))<=MAX_SKEW,'签名已过期',401)
  return {timestamp,signature}
}
function verifySignature(req,raw,secret,now){
  ensure(secret,'百宝箱未配置易码付员工推送密钥',503)
  const {timestamp,signature}=signatureHeaders(req,now)
  const expected='v1='+crypto.createHmac('sha256',secret).update(timestamp+'.').update(raw).digest('hex')
  ensure(sameSecret(signature,expected),'签名校验失败',401)
}
function normalize(payload){
  ensure(payload&&typeof payload==='object'&&!Array.isArray(payload),'请求体必须是 JSON 对象')
  ensure(isUuid(payload.eventId),'eventId 必须是 UUID')
  ensure(payload.eventType==='employee.created','只处理 employee.created 事件')
  ensure(typeof payload.occurredAt==='string'&&!Number.isNaN(Date.parse(payload.occurredAt)),'occurredAt 格式无效')
  const e=payload.employee
  ensure(e&&typeof e==='object'&&!Array.isArray(e),'employee 必须是对象')
  const externalId=bounded(e.id,120,'employee.id')
  const no=bounded(e.employeeNo,32,'employee.employeeNo')
  const name=cleanName(e.name)
  ensure(goodName(name),'员工姓名格式有误')
  ensure(typeof e.phone==='string'&&/^1\d{10}$/.test(e.phone),'员工手机号格式有误')
  const dept=optionalText(e.department,42)
  const job=optionalText(e.position,42)
  ensure(e.joinedAt===null||e.joinedAt===undefined||isDate(e.joinedAt),'入职日期格式有误')
  ensure(e.status==='ACTIVE','员工状态不是 ACTIVE')
  return {externalId, no, name, phone:e.phone, dept, job, joinedAt:e.joinedAt||''}
}
function eventHash(raw){return crypto.createHash('sha256').update(raw).digest('hex')}
function initialPasswordEntry(state,user,phone){
  const profile=providerProfile(state,user,{phone})
  const salt=crypto.randomBytes(16).toString('hex')
  const hash=crypto.scryptSync('a'+phone,Buffer.from(salt,'hex'),32,{N:32768,r:8,p:3,maxmem:48*1024*1024}).toString('hex')
  return {...profile,salt,hash,initial:true,id:user.id}
}
function ensureEmployeeAccount(state,row,item,users=[]){
  state.accounts??=[]
  state.passwords??=[]
  const base=users.find(x=>String(x.no||'').toLowerCase()===String(row.no).toLowerCase())
  if(base&&state.passwords.some(x=>x.id===base.id))return {created:false,account:base}
  let account=state.accounts.find(x=>x.external?.provider===SOURCE&&String(x.external.id)===item.externalId)
  if(!account)account=state.accounts.find(x=>String(x.no||'').toLowerCase()===String(row.no).toLowerCase()&&!x.agencyId&&x.role!=='manager')
  let created=!account
  if(!account){
    account={id:uid(),no:row.no,name:row.name,managed:true,role:'employee',permissionsMode:'role',grants:defaults('employee'),staffId:row.id,external:{provider:SOURCE,id:item.externalId}}
    state.accounts.push(account)
  }else{
    account.name=row.name
    account.no=row.no
    account.managed=true
    account.staffId=row.id
    account.external={provider:SOURCE,id:item.externalId}
    account.permissionsMode??='role'
    account.grants??=defaults('employee')
    account.role=account.grants.hr===2?'hr':'employee'
  }
  if(!state.passwords.some(x=>x.id===account.id)){
    state.passwords.push(initialPasswordEntry(state,account,item.phone))
    created=true
  }
  return {created,account}
}
function recordAccountLog(state,account){
  state.logs??=[]
  state.logs.unshift({time:stamp(),by:'易码付',action:'易码付推送员工账号 · 已开通',ref:account.id})
  state.logs=state.logs.slice(0,10000)
}
function receive({state,payload,rawBody,req,config,users=[],now=Math.floor(Date.now()/1000)}){
  const secret=configuredSecret(config)
  verifySignature(req,rawBody,secret,now)
  const item=normalize(payload)
  state.hr??={staff:[],lib:[],records:[],tasks:[]}
  state.hr.staff??=[]
  state.peopleSync??={events:[]}
  state.peopleSync.events??=[]
  const hash=eventHash(rawBody)
  const existing=state.hr.staff.find(x=>x.external?.provider===SOURCE&&String(x.external.id)===item.externalId)
  const priorEvent=state.peopleSync.events.find(x=>x.id===payload.eventId)
  if(priorEvent){
    ensure(priorEvent.hash===hash,'同一 eventId 对应的请求内容不一致',409)
    if(existing){
      const account=ensureEmployeeAccount(state,existing,item,users)
      if(account.created)recordAccountLog(state,account.account)
      return {duplicate:true,accountCreated:account.created}
    }
    return {duplicate:true,accountCreated:false}
  }
  if(existing){
    const account=ensureEmployeeAccount(state,existing,item,users)
    if(account.created&&!state.logs?.some(x=>x.action==='易码付推送员工账号 · 已开通'&&x.ref===account.account.id))recordAccountLog(state,account.account)
    state.peopleSync.events.unshift({id:payload.eventId,hash,employeeId:item.externalId,time:stamp()})
    state.peopleSync.events=state.peopleSync.events.slice(0,10000)
    return {duplicate:true,accountCreated:account.created}
  }
  const noConflict=state.hr.staff.find(x=>String(x.no).toLowerCase()===item.no.toLowerCase())
  ensure(!noConflict,'员工工号已存在，拒绝覆盖现有档案',409)
  // The HR model requires visible department and position text. The upstream
  // contract permits null, so preserve the event while using explicit labels.
  const row={id:uid(),no:item.no,name:item.name,dept:item.dept||'未分配部门',job:item.job||'未分配岗位',card:'',
    external:{provider:SOURCE,id:item.externalId},joinedAt:item.joinedAt}
  state.hr.staff.unshift(row)
  state.peopleSync.events.unshift({id:payload.eventId,hash,employeeId:item.externalId,time:stamp()})
  state.peopleSync.events=state.peopleSync.events.slice(0,10000)
  state.logs??=[]
  state.logs.unshift({time:stamp(),by:'易码付',action:'易码付推送员工 · 已建档',ref:row.id})
  state.logs=state.logs.slice(0,10000)
  const account=ensureEmployeeAccount(state,row,item,users)
  if(account.created)recordAccountLog(state,account.account)
  return {duplicate:false,accountCreated:account.created}
}
module.exports={receive,normalize,verifySignature,signatureHeaders,eventHash,SOURCE,initialPasswordEntry,ensureEmployeeAccount}
