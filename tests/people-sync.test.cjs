const test=require('node:test')
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const {receive}=require('../server/people-sync.cjs')

const secret='TEST_ONLY_0123456789abcdefghijklmnopqrstuvwxyz'
const config={peopleSync:{secret}}
function state(){return {hr:{staff:[],lib:[],records:[],tasks:[]},logs:[],accounts:[],passwords:[]}}
function signed(raw,now=Math.floor(Date.now()/1000),key=secret){
  const timestamp=String(now)
  const signature='v1='+crypto.createHmac('sha256',key).update(timestamp+'.').update(raw).digest('hex')
  return {headers:{'x-ymf-timestamp':timestamp,'x-ymf-signature':signature}}
}
function payload(id='12345',eventId=crypto.randomUUID(),extra={}){
  return {eventId,eventType:'employee.created',occurredAt:'2026-12-28T07:30:00Z',employee:{id,employeeNo:'A012345',name:'测试员工',phone:'13900000003',department:'运营部',position:'专员',joinedAt:'2026-12-28',status:'ACTIVE',...extra}}
}
function body(value){return Buffer.from(JSON.stringify(value))}

test('verifies the official HMAC contract and creates one employee',()=>{
  const s=state(), p=payload(), raw=body(p), result=receive({state:s,payload:p,rawBody:raw,req:signed(raw),config})
  assert.equal(result.duplicate,false)
  assert.equal(s.hr.staff.length,1)
  assert.equal(s.hr.staff[0].external.provider,'YMF')
  assert.equal(s.hr.staff[0].no,'A012345')
  assert.equal(s.accounts.length,1)
  assert.equal(s.accounts[0].role,'employee')
  assert.equal(s.accounts[0].permissionsMode,'role')
  assert.deepEqual(s.accounts[0].grants,{verify:0,launch:0,battle:1,training:1,hr:1,modules:1})
  assert.equal(s.passwords.length,1)
  assert.equal(s.passwords[0].initial,true)
  const expected=crypto.scryptSync('a13900000003',Buffer.from(s.passwords[0].salt,'hex'),32,{N:32768,r:8,p:3,maxmem:48*1024*1024}).toString('hex')
  assert.equal(s.passwords[0].hash,expected)
})

test('retries are idempotent by event id and source employee id',()=>{
  const s=state(), p=payload(), raw=body(p), req=signed(raw)
  receive({state:s,payload:p,rawBody:raw,req,config})
  assert.equal(receive({state:s,payload:p,rawBody:raw,req,config}).duplicate,true)
  const p2=payload('12345'), raw2=body(p2)
  assert.equal(receive({state:s,payload:p2,rawBody:raw2,req:signed(raw2),config}).duplicate,true)
  assert.equal(s.hr.staff.length,1)
  assert.equal(s.accounts.length,1)
  assert.equal(s.passwords.length,1)
})

test('rejects stale or invalid signatures and conflicting event bodies',()=>{
  const p=payload(), raw=body(p)
  assert.throws(()=>receive({state:state(),payload:p,rawBody:raw,req:signed(raw,Math.floor(Date.now()/1000)-301),config}),/过期/)
  assert.throws(()=>receive({state:state(),payload:p,rawBody:raw,req:signed(raw,undefined,'wrong'),config}),/签名校验失败/)
  const s=state(), first=payload(), firstRaw=body(first)
  receive({state:s,payload:first,rawBody:firstRaw,req:signed(firstRaw),config})
  const changed={...first,employee:{...first.employee,name:'另一员工'}}
  const changedRaw=body(changed)
  assert.throws(()=>receive({state:s,payload:changed,rawBody:changedRaw,req:signed(changedRaw),config}),/内容不一致/)
})

test('allows null department and position without overwriting',()=>{
  const s=state(), p=payload('12346',undefined,{department:null,position:null}), raw=body(p)
  receive({state:s,payload:p,rawBody:raw,req:signed(raw),config})
  assert.equal(s.hr.staff[0].dept,'未分配部门')
  assert.equal(s.hr.staff[0].job,'未分配岗位')
})

test('creates a managed employee account when a base user has no login entry',()=>{
  const s=state(), p=payload(), raw=body(p)
  const base={id:'base-employee',no:'A012345',name:'测试员工',role:'employee',openid:'openid-1'}
  const result=receive({state:s,payload:p,rawBody:raw,req:signed(raw),config,users:[base]})
  assert.equal(result.accountCreated,true)
  assert.equal(s.accounts.length,1)
  assert.equal(s.accounts[0].managed,true)
  assert.notEqual(s.accounts[0].id,base.id)
  assert.equal(s.passwords.length,1)
})
