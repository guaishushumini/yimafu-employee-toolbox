// Only the IDE simulator uses the local demo. Real devices always use the HTTPS service.
const isIDE=wx.getSystemInfoSync().platform==='devtools'&&wx.getAccountInfoSync().miniProgram.envVersion==='develop'
const local=isIDE&&wx.getStorageSync('env')!=='live'
const base=local?'http://127.0.0.1:8788':'https://yg.payymf.com'
let session='',signing=null
function send(path,data={}){
  return new Promise((resolve,reject)=>wx.request({
    url:base+'/api/'+path,method:'POST',data,timeout:15000,
    header:{'Content-Type':'application/json','Authorization':'Bearer '+session},
    success:r=>{
      if(r.statusCode===200)return resolve(r.data)
      if(r.statusCode===401)session=''
      const err=Error(r.data.error||'服务繁忙，请稍后重试')
      err.status=r.statusCode;reject(err)
    },
    fail:()=>reject(Error(local?'请先在电脑启动本地演示服务':'网络异常，请检查连接和请求域名'))
  }))
}
function clear(){session='';signing=null}
async function login(token='',demoUser=''){
  let args
  if(local)args={demoUser:demoUser||wx.getStorageSync('demoUser')||'member'}
  else{
    const code=await new Promise((resolve,reject)=>wx.login({success:r=>r.code?resolve(r.code):reject(Error('微信登录失败')),fail:()=>reject(Error('微信登录失败'))}))
    args={code,token}
  }
  let data
  try{data=await send('session',args)}
  catch(err){
    if(!local&&token&&err.status===503)data=await send('session',{token})
    else throw err
  }
  session=data.session
  if(local)wx.setStorageSync('demoUser',args.demoUser)
}
async function api(path,body){
  if(!session){
    if(!signing)signing=login().finally(()=>{signing=null})
    await signing
  }
  return send(path,body)
}
function tip(e){wx.showToast({title:e.message||String(e),icon:'none',duration:2600})}
function openTask(e){wx.navigateTo({url:'/modules/hr/task/index?id='+e.currentTarget.dataset.id})}
function page(spec){
  const load=async function(){
    try{
      this.setData({error:''})
      await spec.refresh.call(this)
    }catch(e){
      if(e.status===401||e.status===403||e.status===503){
        this.setData({home:null,h:null,item:null,record:null,rows:[],tasks:[],error:e.message})
      }else{this.setData({error:e.message});tip(e)}
    }finally{wx.stopPullDownRefresh()}
  }
  Page({openTask,backHome(){wx.switchTab({url:'/pages/home/index'})},...spec,
    data:{error:'',local,isIDE,...spec.data},onLoad(q){this.query=q},onShow:load,onPullDownRefresh:load,retry:load})
}
module.exports={api,send,page,tip,login,clear,local,isIDE}
