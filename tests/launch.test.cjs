const test=require('node:test')
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const {createLaunch}=require('../modules/launch/index.cjs')
const alipay=require('../modules/launch/alipay.cjs')
const {identity}=require('../server/access.cjs')
const keypair=()=>crypto.generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})
const isv=keypair(),platform=keypair()
const appId='2026000000000001',merchant='2026000000000002',templateId='2026000000000003'
const draft={name:'测试商户',merchant,version:'1.0.0',mode:'existing',desc:'优化门店服务入口和页面展示，提升用户使用体验。'}
const settings={appId,templateId,privateKey:isv.privateKey,publicKey:platform.publicKey}
const cfg={appId,...alipay.keys(settings.privateKey,settings.publicKey)}
const admin={id:'admin',name:'管理员',role:'admin'}
const agent={role:'agent',id:'a',name:'A',agencyId:'one',grants:{launch:2}}
const other={...agent,id:'b',name:'B',agencyId:'two'}
const viewer={...agent,id:'c',grants:{launch:1}}
const token='sensitive-token-test'
function mock(){
  let s={logs:[],disabled:[],agencies:['one','two'].map(id=>({id,name:id,grants:{launch:2}}))}
  const store={get:()=>s,save:next=>{s=next}}
  const users=structuredClone([admin,agent,other,viewer])
  const calls=[],reply={
    redeem:{app_auth_token:token,auth_app_id:merchant},check:{status:'valid',auth_app_id:merchant},
    detail:{app_version:'1.0.0',status:'INIT',scan_result:'True'},audit:{},online:{},
    upload:{need_rotation:'true',build_status:'1'},build:{version_created:'true',create_status:'6'}
  }
  const service=createLaunch({store,actors:()=>users,demo:false,call:async(c,op,b,t)=>{
    calls.push({op,b})
    if(!['redeem','check'].includes(op))assert.equal(t,token)
    if(reply[op] instanceof Error)throw reply[op]
    return reply[op]
  }})
  const api=(op,b={},u=agent)=>service.handle(identity(s,u),op,b)
  const row=()=>api('list').rows[0]
  const saved=()=>s.launch.rows[0]
  const uri=()=>new URL(new URL(api('authorize',row()).url).searchParams.get('redirect_uri'))
  async function callback(u=uri()){
    u.searchParams.set('app_auth_code','one-time-code')
    u.searchParams.set('app_id',appId)
    return service.callback(u.searchParams)
  }
  async function setup(mode='existing'){
    api('configure',settings,admin)
    api('save',{...draft,mode})
    assert.equal(await callback(),true)
  }
  const tick=async(n=1)=>{for(let i=0;i<n;i++){saved().at=0;await service.tick()}}
  return {users,calls,reply,api,row,saved,uri,callback,setup,tick,store}
}
test('服务商请求签名、表单参数和原文验签，拒绝未通过验签的状态',async()=>{
  assert.throws(()=>alipay.keys(isv.privateKey,isv.publicKey))
  for(const op of ['redeem','upload','audit']){
    const biz=op==='audit'?{app_version:'1.0.0',auto_online:'true',version_desc:draft.desc}:{grant_type:'authorization_code'}
    function response(bad){
      return async(url,{method,body})=>{
        assert.equal(url,'https://openapi.alipay.com/gateway.do')
        assert.equal(method,'POST')
        if(op==='audit'){assert(body instanceof FormData);assert.equal(body.get('auto_online'),'true');assert(!body.has('biz_content'))}
        else assert.deepEqual(JSON.parse(body.get('biz_content')),biz)
        const plain=Array.from(body.keys()).filter(k=>k!=='sign').sort().map(k=>k+'='+body.get(k)).join('&')
        assert(crypto.verify('RSA-SHA256',Buffer.from(plain),isv.publicKey,Buffer.from(body.get('sign'),'base64')))
        const raw='{ "code":"10000", "message": '+JSON.stringify('含有 " 和 } 的文本')+' }'
        const signature=crypto.sign('RSA-SHA256',Buffer.from(raw),platform.privateKey).toString('base64')
        const key=alipay.methods[op].replaceAll('.','_')+'_response'
        return new Response('{"'+key+'":'+(bad?raw.replace('文本','变更'):raw)+',"sign":"'+signature+'"}')
      }
    }
    assert.equal((await alipay.call(cfg,op,biz,'',response(false))).code,'10000')
    await assert.rejects(()=>alipay.call(cfg,op,biz,'',response(true)))
  }
})
test('授权回调一次有效，商户应用必须匹配，凭证不进入业务列表或日志',async()=>{
  const m=mock()
  m.api('save',draft)
  assert.throws(()=>m.api('authorize',m.row()))
  assert.throws(()=>m.api('configure',settings),{status:403})
  m.api('configure',settings,admin)
  const old=m.uri(),current=m.uri()
  assert.equal(await m.callback(old),false)
  m.reply.redeem.auth_app_id=appId
  assert.equal(await m.callback(current),false)
  assert.equal(m.row().authorized,false)
  assert.equal(await m.callback(current),false)
  const expired=m.uri();m.saved().expires=0
  assert.equal(await m.callback(expired),false)
  m.reply.redeem.auth_app_id=merchant
  assert(await m.callback())
  assert(!await m.callback(new URL('https://example.org/')))
  assert(!JSON.stringify([m.api('list',{},admin),m.store.get().logs]).match(/sensitive|one-time-code|PRIVATE KEY|PUBLIC KEY/))
  assert.throws(()=>m.api('save',{...m.row(),merchant:templateId}))
})
test('代理商隔离、只读、重复确认、关闭模块及排队期间撤回权限',async()=>{
  const m=mock();await m.setup()
  assert.equal(m.api('list',{},other).rows.length,0)
  assert.equal(m.api('list',{},viewer).rows.length,1)
  assert.throws(()=>m.api('save',draft,viewer),{status:403})
  assert.throws(()=>m.api('submit',{...m.row(),agree:true},other),{status:404})
  assert.throws(()=>m.api('submit',m.row()))
  const req={...m.row(),agree:true}
  m.api('submit',req)
  assert.throws(()=>m.api('submit',req),{status:409})
  await m.tick(2)
  m.users[1].grants.launch=0
  await m.tick()
  assert.equal(m.row().stage,'需处理')
  assert(!m.calls.some(x=>x.op==='audit'))
  m.store.get().disabled.push('launch')
  assert.throws(()=>m.api('list'),{status:403})
})
test('模板上传后等待版本创建和安全扫描，审核通过后以真实版本状态为准',async()=>{
  const m=mock();await m.setup('template')
  m.api('submit',{...m.row(),agree:true})
  m.reply.detail.scan_result='NAN'
  await m.tick(4)
  assert.equal(m.row().stage,'检查中')
  assert.equal(m.calls.find(c=>c.op==='upload').b.template_id,templateId)
  m.reply.detail.scan_result='True'
  await m.tick(2)
  assert.deepEqual(m.calls.map(c=>c.op),['redeem','check','upload','build','detail','detail','audit'])
  assert.equal(m.calls.at(-1).b.auto_online,'true')
  assert.equal(m.row().stage,'审核中')
  m.reply.detail.status='AUDITING'
  await m.tick()
  m.reply.detail.status='RELEASE'
  await m.tick()
  assert.equal(m.row().stage,'已上架')
  assert.throws(()=>m.api('submit',{...m.row(),agree:true}))
})
test('提审超时不自动重发，手动上架前再次查询且必须明确确认',async()=>{
  const m=mock();await m.setup()
  m.reply.audit=Error('timeout')
  m.api('submit',{...m.row(),agree:true})
  await m.tick(6)
  assert.equal(m.row().stage,'需处理')
  assert.throws(()=>m.api('submit',{...m.row(),agree:true}))
  m.reply.detail.status='WAIT_RELEASE'
  m.api('sync',m.row());await m.tick(2)
  assert.equal(m.row().stage,'待上架')
  assert.throws(()=>m.api('submit',m.row()))
  m.api('submit',{...m.row(),agree:true});await m.tick(3)
  assert.equal(m.row().stage,'上架中')
  assert.deepEqual(m.calls.map(c=>c.op),['redeem','check','detail','audit','check','detail','check','detail','online'])
  m.reply.detail.status='RELEASE'
  await m.tick();assert.equal(m.row().stage,'已上架')
})
test('未通过安全扫描或版本不匹配时禁止提审',async()=>{
  for(const result of [{scan_result:'False'},{app_version:'1.2.3'}]){
    const m=mock()
    await m.setup()
    Object.assign(m.reply.detail,result)
    m.api('submit',{...m.row(),agree:true})
    await m.tick(4)
    assert.equal(m.row().stage,'需处理')
    assert.equal(m.calls.at(-1).op,'detail')
  }
})
