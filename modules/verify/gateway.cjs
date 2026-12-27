const {ensure}=require('../../server/common.cjs')
const root='https://wx.payymf.com/api/integrations/v1/fv'
const problems={
 INVALID_TOKEN:'网站密钥无效或已停用，请管理员检查接入设置。',SCOPE_REQUIRED:'网站缺少该项权限，请在综合平台授权。',
 SN_NOT_ALLOWED:'设备 SN 未授权，请在综合平台核对设备范围。',PHONE_TAKEN:'登录手机号已使用，请查询已有商户。',
 EXTERNAL_ID_TAKEN:'商户编号已使用，请核对原请求并查询商户。',DEVICE_CONFLICT:'设备已占用或 SN 大小写冲突，请先查询设备。',
 DEVICE_DISABLED:'设备已停用。',MERCHANT_DISABLED:'商户已停用。',MERCHANT_NOT_FOUND:'商户不存在或尚未授权。',
 DEVICE_NOT_FOUND:'设备不存在或不在授权范围。',MERCHANT_REMOVED:'商户已删除或授权已撤销，编号不可复用。',
 DEDICATED_TEMPLATE_REQUIRED:'须先创建本店专属会员卡。',CONFLICT:'业务数据冲突，请刷新后重新核对。',
 DEVICE_IN_USE:'请先解绑并停用设备。',MERCHANT_IN_USE:'请先解除绑定并停用商户。',SERVER_ONLY:'请检查服务端接入设置。',
 INVALID_INPUT:'平台未接受本次参数，请核对内容、格式和当前状态后重试。'
}
const sizes={json:4*1024*1024,csv:40*1024*1024}
function gateway(transport=fetch){
 return async(token,path,{method='GET',data,query={},csv=false}={})=>{
   ensure(/^fv1_[a-zA-Z0-9_-]{43}$/.test(token),'请填写网站专用密钥')
   const url=new URL(root+path)
   ensure(url.href===root+path&&/^\/[A-Za-z0-9/_-]+$/.test(path),'请求路径无效')
   for(const [k,v] of Object.entries(query))if(v!==''&&v!=null)url.searchParams.set(k,String(v))
   const headers={Authorization:'Bearer '+token,Accept:csv?'text/csv':'application/json'}
   let body=data
   if(data&&!(data instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(data)}
   try{
     const res=await transport(url,{method,body,headers,signal:AbortSignal.timeout(csv||data instanceof FormData?45000:10000),redirect:'error'})
     const type=res.headers.get('content-type')?.split(';')[0].trim()
     const file=csv&&res.ok&&type==='text/csv'
     if(!file&&type!=='application/json')throw Error()
     const chunks=[]
     let n=0
     for await(const c of res.body){
       n+=c.length
       if(n>(file?sizes.csv:sizes.json))throw Error()
       chunks.push(c)
     }
     const bytes=Buffer.concat(chunks)
     if(file)return {csv:bytes}
     const answer=JSON.parse(bytes.toString('utf8'))
     if(!res.ok||answer?.ok!==true||csv){
       const known=Object.hasOwn(problems,answer?.code)
       const code=known?answer.code:'UNAVAILABLE'
       throw Object.assign(Error(known?problems[code]:'综合平台暂未提供可用的 v1 响应，请核对接口部署。'),{code,status:res.status===409?409:502})
     }
     return answer
   }catch(e){
     if(e.status&&e.code&&e instanceof Error&&['UNAVAILABLE',...Object.keys(problems)].includes(e.code))throw e
     ensure(false,method==='GET'?'综合平台暂时无法响应，请稍后刷新。':'未确认处理结果，请先刷新并核对平台记录，避免重复提交。',502)
   }
 }
}
module.exports={root,gateway,problems}
