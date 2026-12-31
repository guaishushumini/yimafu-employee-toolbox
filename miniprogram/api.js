const env=require('./env')
const {base,local,isIDE}=env
const start='/pages/home/index'
let session='',signing=null,revision=0
const sessionStorageKey='ymfMiniSession'
function readSession(){
  if(local||typeof wx.getStorageSync!=='function')return ''
  try{const saved=wx.getStorageSync(sessionStorageKey);if(saved?.token&&saved.expiresAt>Date.now())return saved.token;wx.removeStorageSync?.(sessionStorageKey)}catch{}
  return ''
}
session=readSession()
const failure=(message,status)=>Object.assign(Error(message),{status})
const expired=()=>failure('请重新登录',401)
function clear(){session='';signing=null;revision++;if(!local)try{wx.removeStorageSync?.(sessionStorageKey)}catch{}}
function ready(){return local||!!session}
function sessionGuard(){
  const rev=revision,token=session
  return ()=>rev===revision&&token===session
}
let binding
function bindWechat(){
  if(local)return Promise.resolve()
  if(binding?.current())return binding.promise
  const current=sessionGuard()
  const promise=new Promise((resolve,reject)=>wx.login({
    timeout:10000,success:r=>r.code?resolve(r.code):reject(Error('微信登录失败')),fail:reject
  })).then(code=>{
    if(!current())throw expired()
    return api('wechat/bind',{code})
  }).finally(()=>{if(binding?.current===current)binding=null})
  binding={current,promise}
  return promise
}
function downloadTraining(file){
  return new Promise((resolve,reject)=>{
    if(!session)return reject(expired())
    wx.downloadFile({
      url:base+'/study/'+encodeURIComponent(file),
      header:{Authorization:'Bearer '+session},
      success:r=>{
        if(r.statusCode===200&&r.tempFilePath)return resolve(r.tempFilePath)
        reject(failure('培训资料暂时无法加载，请确认微信后台已添加 https://yg.payymf.com 到 downloadFile 合法域名',r.statusCode||502))
      },
      fail:()=>reject(failure('培训资料暂时无法加载，请确认微信后台已添加 https://yg.payymf.com 到 downloadFile 合法域名',502))
    })
  })
}
function trainingVideo(file,mediaToken){
  if(!mediaToken)throw failure('培训视频授权未就绪',503)
  return base+'/study/'+encodeURIComponent(file)+'?access='+encodeURIComponent(mediaToken)
}
async function openTrainingDocument(file){
  const filePath=await downloadTraining(file)
  return new Promise((resolve,reject)=>wx.openDocument({filePath,showMenu:true,success:resolve,fail:reject}))
}
function send(path,data={},token=session){
  return new Promise((resolve,reject)=>wx.request({
    url:base+'/api/'+path,method:'POST',data,timeout:path==='session'?15000:45000,
    header:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    success:r=>{
      if(r.statusCode===200&&r.data&&typeof r.data==='object')return resolve(r.data)
      reject(failure(r.data&&r.data.error||'服务繁忙，请稍后重试',r.statusCode))
    },
    fail:()=>reject(Error(local?'请先在电脑启动本地演示服务':'暂时无法连接。首次使用请确认微信后台 request 合法域名已添加 https://yg.payymf.com'))
  }))
}
async function logout(){
  const token=session
  clear()
  if(token)await send('logout',{},token).catch(()=>{})
}
function exit(){
  const pending=logout()
  wx.reLaunch({url:start})
  return pending
}
async function login(account,demoUser){
  const rev=revision
  let args
  if(local)args=env.demoLogin(demoUser)
  else{
    const username=String(account&&account.username||'').trim()
    if(!username||!account.password)throw Error('请填写账号和密码')
    args={portal:account.portal==='merchant'?'merchant':'provider',username,password:account.password,client:'miniprogram',remember:true}
  }
  const data=await send('session',args,'')
  if(rev!==revision||!data.session||(!local&&data.demo)){
    if(data.session)send('logout',{},data.session).catch(()=>{})
    throw expired()
  }
  session=data.session
  if(!local&&typeof wx.setStorageSync==='function')try{wx.setStorageSync(sessionStorageKey,{token:session,expiresAt:Date.now()+30*24*3600000})}catch{}
  if(local)env.remember(args)
  // 账号登录完成后绑定微信 openid。绑定失败不阻断员工进入小程序，站内消息仍可用。
  if(!local&&args.portal!=='merchant'&&typeof wx.login==='function')bindWechat().catch(()=>{})
}
async function api(path,body,allowSetup=false){
  if(!session){
    if(!local)throw expired()
    if(!signing)signing=login().finally(()=>{signing=null})
    await signing
  }
  const rev=revision
  try{
    const data=await send(path,body)
    if(rev!==revision)throw failure('账号已切换',0)
    if(path==='home'&&data.setup&&!allowSetup){
      wx.reLaunch({url:start})
      throw failure('请先完成账号设置',0)
    }
    return data
  }catch(e){
    if(rev!==revision)throw failure('账号已切换',0)
    if(e.status===401){clear();wx.reLaunch({url:start})}
    throw e
  }
}
function tip(e){wx.showToast({title:e.message||String(e),icon:'none',duration:2600})}
function openTask(e){wx.navigateTo({url:'/modules/hr/task/index?id='+e.currentTarget.dataset.id})}
function page(spec){
  const load=async function(){
    try{
      if(!spec.public&&!ready()){wx.reLaunch({url:start});return}
      this.setData({error:''})
      await spec.refresh.call(this)
    }catch(e){
      if(e.status===0)return
      if([401,403,503].includes(e.status)){
        this.setData({home:null,h:null,item:null,record:null,rows:[],tasks:[],edit:null,modules:[],staff:[],selected:null,result:null,stats:[],catalog:[],featured:[],matches:[],trend:[],focus:null,options:[],error:e.message})
      }else{this.setData({error:e.message});tip(e)}
    }finally{wx.stopPullDownRefresh()}
  }
  Page({openTask,exit,backHome(){wx.switchTab({url:start})},...spec,
    data:{error:'',local,isIDE,...spec.data},onLoad(q){this.query=q},onShow:load,onPullDownRefresh:load,retry:load})
}
module.exports={api,page,tip,sessionGuard,bindWechat,login,clear,logout,exit,ready,downloadTraining,trainingVideo,openTrainingDocument,local,isIDE}
