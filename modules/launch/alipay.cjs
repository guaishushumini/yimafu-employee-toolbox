const crypto=require('node:crypto')
const {ensure}=require('../../server/common.cjs')
const gateway='https://openapi.alipay.com/gateway.do'
const callback='https://yg.payymf.com/alipay/callback'
const methods={
  create:'alipay.open.mini.isv.create',order:'alipay.open.mini.isv.query',
  categories:'alipay.open.mini.category.query',requirements:'alipay.open.mini.category.require.query',
  experience:'alipay.open.mini.experience.create',preview:'alipay.open.mini.experience.query',
  redeem:'alipay.open.auth.token.app',check:'alipay.open.auth.token.app.query',
  upload:'alipay.open.mini.version.upload',build:'alipay.open.mini.version.build.query',
  detail:'alipay.open.mini.version.detail.query',audit:'alipay.open.mini.version.audit.apply',
  online:'alipay.open.mini.version.online'
}
function authorization(appId,nonce){
  const redirect=new URL(callback)
  redirect.searchParams.set('state',nonce)
  return 'https://openauth.alipay.com/oauth2/appToAppAuth.htm?'+new URLSearchParams({app_id:appId,redirect_uri:redirect.href})
}
function keys(privateKey,publicKey){
  function normalize(key,label){
    ensure(typeof key==='string'&&key.length<=8192&&key.trim(),'请选择应用私钥和支付宝公钥文件')
    if(key.includes('-----BEGIN'))return key.trim()
    return '-----BEGIN '+label+'-----\n'+key.replace(/\s/g,'')+'\n-----END '+label+'-----'
  }
  const secret=normalize(privateKey,'PRIVATE KEY'),pub=normalize(publicKey,'PUBLIC KEY')
  try{
    if(!/^-----BEGIN (RSA )?PRIVATE KEY-----/.test(secret)||!pub.startsWith('-----BEGIN PUBLIC KEY-----'))throw Error()
    const a=crypto.createPrivateKey(secret),b=crypto.createPublicKey(pub)
    if([a,b].some(k=>k.asymmetricKeyType!=='rsa'||k.asymmetricKeyDetails.modulusLength<2048)||crypto.createPublicKey(a).equals(b))throw Error()
    return {secret,pub}
  }catch{ensure(false,'请使用 RSA2 应用私钥和支付宝公钥（公钥模式），请勿选择应用公钥或证书')}
}
// Verify the exact signed bytes, including whitespace and escaped characters.
function signedResult(raw,method,pub){
  const key=method.replaceAll('.','_')+'_response'
  const envelope=JSON.parse(raw)
  const match=new RegExp('^\\s*\\{\\s*"'+key+'"\\s*:\\s*(?=\\{)').exec(raw)
  if(!match||typeof envelope.sign!=='string')throw Error()
  const start=match[0].length
  let quoted=false,depth=0
  for(let i=start;i<raw.length;i++){
    const c=raw[i]
    if(quoted&&c==='\\'){i++;continue}
    if(c==='"')quoted=!quoted
    else if(!quoted&&c==='{')depth++
    else if(!quoted&&c==='}'&&!--depth){
      const body=raw.slice(start,i+1)
      if(!crypto.verify('RSA-SHA256',Buffer.from(body),pub,Buffer.from(envelope.sign,'base64')))throw Error()
      return JSON.parse(body)
    }
  }
  throw Error()
}
function reason(value){
  return typeof value==='string'?value.replace(/https?:\/\/\S+|[a-z0-9+/_=-]{16,}/gi,'…').replace(/[\x00-\x1f]/g,' ').slice(0,150):''
}
async function call(config,op,biz,token,transport=fetch){
  const method=methods[op]
  if(!method)throw Error()
  const timestamp=new Date(Date.now()+8*3600000).toISOString().slice(0,19).replace('T',' ')
  const params={app_id:config.appId,method,format:'json',charset:'utf-8',sign_type:'RSA2',timestamp,version:'1.0'}
  if(token)params.app_auth_token=token
  // The SDK declares audit.apply as an upload request with top-level form fields.
  if(op==='audit'){
    const {files,...fields}=biz
    Object.assign(params,fields)
  }
  else params.biz_content=JSON.stringify(biz)
  const plain=Object.keys(params).sort().map(k=>k+'='+params[k]).join('&')
  params.sign=crypto.sign('RSA-SHA256',Buffer.from(plain),config.secret).toString('base64')
  const body=op==='audit'?new FormData():new URLSearchParams()
  for(const [k,v] of Object.entries(params))body.set(k,v)
  // AlipayUploadRequest signs text fields. FileItem values are separate binary parts.
  if(op==='audit')for(const [key,{type,value}] of Object.entries(biz.files||{})){
    body.set(key,new Blob([Buffer.from(value,'base64')],{type:'image/'+type}),key+(type==='jpeg'?'.jpg':'.png'))
  }
  const res=await transport(gateway,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!res.ok)throw Error()
  const data=signedResult(await res.text(),method,config.pub)
  if(data.code!=='10000'){
    const code=/^[\w.-]{1,76}$/.test(data.sub_code||'')?data.sub_code:''
    const detail=['check','redeem','create','order','audit'].includes(op)?'':reason(data.sub_msg)
    throw Object.assign(Error(),{subCode:code,uncertain:data.code==='20000',refusal:['支付宝未受理',code,detail].filter(Boolean).join(' · ')})
  }
  return data
}
module.exports={authorization,callback,call,keys,reason,methods}
