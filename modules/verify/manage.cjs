const {allow,ensure,field,pick}=require('../../server/common.cjs')
function identifier(x,device=false){
 ensure(typeof x==='string'&&(device?/^[A-Za-z0-9_-]{3,64}$/:/^[A-Za-z0-9_-]{1,64}$/).test(x),device?'请核对设备 SN（3 到 64 位，区分大小写）':'请核对外部商户编号（1 到 64 位，区分大小写）')
 return x
}
function image(x,max,file){
 ensure(typeof x==='string'&&/^[a-zA-Z0-9+/]+=*$/.test(x),'请选择有效图片')
 const buf=Buffer.from(x,'base64')
 const png=buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a'
 ensure((png||buf.subarray(0,3).toString('hex')==='ffd8ff')&&buf.length<=max*1024*1024,file+'仅支持 '+max+' MB 以内的 PNG 或 JPEG')
 return new Blob([buf],{type:png?'image/png':'image/jpeg'})
}
function sns(values){
 ensure(Array.isArray(values)&&values.length>0&&values.length<=50,'一次请选择 1 到 50 台设备')
 const ids=values.map(sn=>identifier(sn,true))
 ensure(new Set(ids).size===ids.length,'设备 SN 不能重复')
 return ids
}
function merchant(b,create){
 const data={}
 if(create||b.name!=null)data.name=field(b.name,60)
 if(create||b.phone){
   ensure(typeof b.phone==='string'&&/^1[3-9]\d{9}$/.test(b.phone),'请填写有效的 11 位商户登录手机号')
   data.phone=b.phone
 }
 if(b.contact!==undefined)data.contact=field(b.contact,30,true)
 if(b.min_age!==undefined){
   ensure(Number.isInteger(b.min_age)&&b.min_age>=18&&b.min_age<=100,'最低年龄须为 18 到 100 的整数')
   data.min_age=b.min_age
 }
 for(const k of ['active','card_enabled'])if(typeof b[k]==='boolean'&&(!create||k!=='active'))data[k]=b[k]
 return data
}
const prefs={theme:['jade','guard','ice'],verifyMode:['both','member','temporary'],voiceEnabled:[true,false],resultSeconds:Array.from({length:29},(_,i)=>i+2)}
const operations={
 shopInfo:['merchants.read','查看管理门店资料'],
 create:['merchants.write','开户绑机'],edit:['merchants.write','更新商户'],password:['password','重置商户密码'],
 register:['devices.write','登记设备'],device:['devices.read','查询设备'],update:['devices.write','更新设备'],
 rotate:['device.rotate','作废设备凭证'],bind:['devices.bind','绑定设备'],unbind:['devices.unbind','解绑设备'],
 kiosk:['kiosk','查询蜻蜓设置'],settings:['kiosk','更新蜻蜓设置'],card:['cards','创建专属会员卡'],form:['cards','配置领卡表单'],
 removeShop:['delete','永久删除商户'],removeDevice:['delete','永久删除设备'],full:['members.full','完整会员导出'],
 platform:['platform','查询平台设置'],changePlatform:['platform','修改平台设置']
}
async function manage(op,b,{call,need,audit}){
 ensure(Object.hasOwn(operations,op),'操作不存在',404)
 const [scope,title]=operations[op]
 need(scope)
 const sn=['register','device','update','rotate','removeDevice'].includes(op)?identifier(b.sn,true):null
 const external=sn||['platform','changePlatform'].includes(op)?null:identifier(b.external)
 const target=sn||external||'全平台'
 const path=sn?'/devices/'+sn:'/merchants/'+external
 if(op==='shopInfo'){
   const m=(await call(path)).merchant
   ensure(m?.external_id===external&&Number.isSafeInteger(m.merchant_id)&&String(m.merchant_id)===b.shop,
     '门店归属已变化，请刷新后重试',409)
   const sns=Array.isArray(m.device_sns)?m.device_sns.map(s=>identifier(s,true)):null
   if(sns)need('devices.read')
   let template=m.card_template_id?'本店专属模板':'未设置专属模板'
   if(!m.card_template_id&&b.checkDefault===true){
     need('platform')
     template=(await call('/config')).default_card_template_id?'平台默认模板':'未配置会员卡模板'
   }
   return {phone:typeof m.phone==='string'&&/^1[3-9]\d{9}$/.test(m.phone)?m.phone:'',
     contact:typeof m.contact==='string'?m.contact.slice(0,30):'',sns,template}
 }
 if(op==='device'){
   const d=(await call(path)).device
   ensure(d.sn===sn,'设备不匹配',502)
   return {name:String(d.name??'').slice(0,60),sn,active:d.active===true,external:d.external_id?identifier(d.external_id):''}
 }
 if(op==='kiosk'){
   const d=(await call(path+'/kiosk')).settings
   return {settings:Object.fromEntries(Object.keys(prefs).filter(k=>prefs[k].includes(d[k])).map(k=>[k,d[k]]))}
 }
 if(op==='platform'){
   const d=await call('/config')
   return {mode:d.mode==='mock'?'模拟':'正式',appId:d.app_id||'',template:d.default_card_template_id||''}
 }
 ensure(b.agree===true,'请先确认本次业务操作')
 if(['rotate','removeShop','removeDevice','full','changePlatform'].includes(op))ensure(b.confirm===target,'请准确输入确认内容')
 let method='POST',url=path,data
 switch(op){
  case 'create':
    data={...merchant(b,true),external_id:external}
    if(b.sns?.length){need('devices.bind');data.device_sns=sns(b.sns)}
    url='/merchants';break
  case 'edit':method='PATCH';data=merchant(b,false);break
  case 'password':
    ensure(typeof b.password==='string'&&/^.{8,64}$/.test(b.password)&&!/^([a-z]+|\d+)$/i.test(b.password),'密码须为 8 到 64 位，不能为纯字母或纯数字')
    url+='/password';data={password:b.password};break
  case 'register':url='/devices';data={sn,name:field(b.name,60,true)};break
  case 'update':method='PATCH';data={name:field(b.name,60,true),active:pick(b.active,[true,false])};break
  case 'rotate':url+='/rotate';break
  case 'bind':case 'unbind':url+=op==='bind'?'/devices':'/unbind';data={device_sns:sns(b.sns)};break
  case 'settings':
    url+='/kiosk';method='PATCH';data={}
    for(const [k,choices] of Object.entries(prefs))if(Object.hasOwn(b,k))data[k]=pick(b[k],[null,...choices])
    ensure(Object.keys(data).length,'请选择偏好设置');break
  case 'form':url+='/setup-card-form';break
  case 'card':{
    url+='/card-template';data=new FormData()
    data.set('card_name',field(b.card_name,10))
    for(const [k,m] of [['logo',1],['background',2]]){
      const blob=image(b[k],m,k==='logo'?'标志':'卡面')
      data.set(k,blob,k+(blob.type==='image/png'?'.png':'.jpg'))
    }
    break
  }
  case 'removeShop':need('merchants.write');method='DELETE';data={confirm_external_id:external};break
  case 'removeDevice':need('devices.write');method='DELETE';data={confirm_sn:sn};break
  case 'full':url+='/members/export-full';data={confirm_external_id:external};break
  case 'changePlatform':
    ensure(typeof b.app_id==='string'&&/^\d{16}$/.test(b.app_id)&&typeof b.template==='string'&&/^(?:\d{6,64})?$/.test(b.template),'请核对 AppID 和默认模板编号')
    url='/config';method='PATCH';data={confirm_platform:true,app_id:b.app_id,default_card_template_id:b.template};break
  default:allow(false)
 }
 audit(title+' · 已发起',target)
 const d=await call(url,{method,data,csv:op==='full'})
 audit(title+' · 已完成',target)
 if(op==='full')return d
 if(d.merchant)ensure(d.merchant.external_id===external,'请刷新核对本店结果',502)
 return {ok:true,created:d.created===true,existing:d.created===false}
}
module.exports={identifier,manage,operations}
