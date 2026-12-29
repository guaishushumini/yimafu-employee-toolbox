const {page,api,tip}=require('../../../api')
const status={empty:'待授权商户',invalid:'网站密钥失效',pending:'待配置',offline:'连接失败，请下拉重试',unbound:'待绑定商家',sample:'示例数据',scope:'等待商家授权',live:'已连接'}
const tabs=[['stats','核验概览'],['records','核验记录'],['temporary','临时核验'],['devices','核验设备'],['shops','核验商家'],['members','会员到访']]
const clean={q:'',date_from:'',date_to:'',resultIndex:0,page:1}
const results=['','pass','deny','error']
function buildTrend(days=[]){
  const rows=days.slice(-14).map(d=>({...d,total:d.pass+d.deny+d.error}))
  const peak=Math.max(1,...rows.map(x=>x.total))
  return rows.map(d=>({...d,day:d.date.slice(5).replace('-','/'),
    bars:[d.pass,d.deny,d.error].map(n=>Math.round(n/peak*160))}))
}
page({
 data:{op:'stats',canOpen:false,canManage:false,canBind:false,openMode:'',opening:false,busy:false,problem:'',preview:false,shop:'',...clean,tabs:tabs.slice(0,1),result:null,states:['全部结果','通过','禁止','异常']},
 onHide(){this.stopSync()},
 onUnload(){this.stopSync()},
 stopSync(){clearTimeout(this.timer);this.seq=(this.seq||0)+1},
 async refresh(){
   this.stopSync()
   if(this.data.opening)return
   const n=this.seq
   const {op,preview,page,shop,q,date_from,date_to,resultIndex,result}=this.data
   const syncId=shop&&!preview&&result?result.choices?.find(x=>x.id===shop)?.syncId:undefined
   this.setData({result:null,options:[],stats:[],trend:[],focus:null})
   const b={compare:true,preview,page,shop,q,date_from,date_to,result:results[resultIndex]}
   if(syncId)b.syncId=syncId
   const r=await api('verify/'+op,b)
   if(n!==this.seq)return
   let canOpen=false,canManage=false,canBind=false
   if(!preview&&!r.admin&&['unbound','live'].includes(r.status)){
     const h=await api('home')
     if(n!==this.seq)return
     canOpen=!h.demo&&h.user.role==='agent'&&h.user.canOpenVerify===true&&h.grants.verify>0
   }
   if(!preview&&!['pending','invalid','offline'].includes(r.status)){
     canBind=r.canBind===true
   }
   if(!preview&&r.admin&&!['pending','invalid','offline'].includes(r.status)&&Array.isArray(r.scopes)){
     canManage=r.scopes.includes('merchants.write')
     canBind=canBind||r.scopes.includes('devices.bind')
   }
   const d=r.data,stats=d&&op==='stats'?[['今日核验',d.today.total],['核验通过',d.today.pass],['禁止通行',d.today.deny],['核验异常',d.today.error],['今日开卡',d.today.issued],['在线设备',d.devices.online+' / '+d.devices.total],['累计会员卡',d.cards],['刷脸会员',d.members],['核验商家',d.shops]]:[]
   if(r.grouped&&op==='stats')stats.splice(7,1)
   const multi=['shops','devices'].includes(op)
   const options=(r.choices||[]).map(x=>({id:x.id,label:x.name+' · '+(x.readOnly?'同步只读 #'+x.syncId:x.external)}))
   if(multi&&options.length)options.unshift({id:'',label:'全部授权范围'})
   else if(op==='stats'&&r.aggregate)options.unshift({id:'',label:'全部商户汇总'})
   else if(r.canCompare)options.unshift({id:'',label:'按门店汇总'})
   else if(!r.shop&&options.length)options.unshift({id:'',label:'请选择门店'})
   const which=Math.max(0,options.findIndex(m=>m.id===r.shop))
   const visible=(r.manager||r.detail)?tabs.filter(x=>x[0]!=='members'||r.canMembers&&!r.preview):tabs.slice(0,1)
   const trend=op==='stats'&&d?buildTrend(d.days):[]
   this.setData({trend,focus:trend[trend.length-1]||null,canOpen,canManage,canBind,result:r,shop:r.shop,page:d?.page||page,stats,options,which,label:status[r.status],tabs:visible,report:op==='records'||op==='temporary'||op==='members'})
   if(r.admin&&!r.preview&&r.status==='live')this.timer=setTimeout(()=>{if(!this.editing&&n===this.seq)this.retry()},60000)
 },
 inspect(e){this.setData({focus:this.data.trend[e.currentTarget.dataset.i]})},
 begin(){
   if(!(this.data.canOpen||this.data.canManage)||this.data.preview)return
   this.stopSync()
   this.setData({opening:true,openMode:this.data.canManage?'admin':'agent',problem:''})
   wx.pageScrollTo({scrollTop:0})
 },
 cancel(){
   if(this.data.busy)return
   this.setData({opening:false,openMode:'',problem:''})
   return this.retry()
 },
 async submit(e){
   if(!this.data.opening||this.data.busy||!(this.data.canOpen||this.data.canManage)||this.data.preview)return
   const values=e.detail.value
   const mode=this.data.openMode||'agent'
   const name=(values.name||'').trim(),phone=(values.phone||'').trim(),contact=(values.contact||'').trim()
   if(!name||!/^1[3-9]\d{9}$/.test(phone))return this.setData({problem:'请填写门店名称和有效的 11 位登录手机号'})
   const external=(values.external||'').trim()
   if(mode==='admin'&&!/^[A-Za-z0-9_-]{1,64}$/.test(external))return this.setData({problem:'请填写有效的外部商户编号，只能使用字母、数字、短横线和下划线'})
   const age=mode==='admin'?Number(values.min_age||18):18
   if(mode==='admin'&&(!Number.isInteger(age)||age<18||age>100))return this.setData({problem:'最低年龄须为 18 到 100 的整数'})
   if(!values.agree?.length)return this.setData({problem:'请先核对信息并确认商户授权'})
   this.setData({busy:true,problem:''})
   try{
     const confirm=await new Promise(resolve=>wx.showModal({
       title:mode==='admin'?'确认新增核验商户':'确认开通核验门店',
       content:name+' · 登录手机尾号 '+phone.slice(-4)+'\n'+(mode==='admin'?'外部编号 '+external+'，最低年龄 '+age+' 岁。':'将正式创建并归属当前代理商。最低年龄 18 岁，默认不开会员卡。'),
       confirmText:'确认开通',success:r=>resolve(r.confirm),fail:()=>resolve(false)
     }))
     if(!confirm)return
     const result=mode==='admin'
       ?await api('verify/create',{external,name,phone,contact,min_age:age,card_enabled:Array.isArray(values.card_enabled)&&values.card_enabled.includes('yes'),sns:this.data.canBind&&values.sn?(values.sn||'').trim().split(/[\\s,，、]+/).filter(Boolean):[],agree:true})
       :await api('verify/openMerchant',Object.assign({name,phone,contact,agree:true},this.data.canBind&&(values.sn||'').trim()?{sn:(values.sn||'').trim()}:{}))
     if(mode==='agent'&&!result.shopId)throw Error('未收到门店编号，请先联系管理员核对')
     this.setData({opening:false,openMode:'',shop:result.shopId?String(result.shopId):'',op:'stats',...clean})
     await this.retry()
     tip(result.existing?'该门店已存在，未重复创建':mode==='admin'?(result.created?'核验商户已新增':'核验商户已存在'):'核验门店已开通')
   }catch(err){
     this.setData({problem:err.message})
     if(err.status===403){
       this.setData({opening:false,canOpen:false})
       tip(err)
       await this.retry()
     }
   }finally{this.setData({busy:false})}
 },
 openTab(e){
   const op=e.currentTarget.dataset.op
   this.editing=false
   this.setData({...clean,op,shop:['devices','shops'].includes(op)?'':this.data.shop})
   return this.retry()
 },
 drill(e){this.editing=false;this.setData({shop:e.currentTarget.dataset.id,page:1});return this.retry()},
 change(e){this.editing=false;this.setData({shop:this.data.options[Number(e.detail.value)].id,page:1});return this.retry()},
 // IDE-BEGIN
 sample(){this.editing=false;this.setData({...clean,op:this.data.op==='members'?'stats':this.data.op,preview:!this.data.preview,shop:''});return this.retry()},
 // IDE-END
 move(e){this.setData({page:this.data.page+Number(e.currentTarget.dataset.step)});return this.retry()},
 edit(e){this.editing=true;this.setData({[e.currentTarget.dataset.field]:e.detail.value})},
 search(){
   const {date_from,date_to}=this.data
   if(date_from&&date_to&&date_from>date_to)return tip('开始日期不能晚于结束日期')
   this.editing=false;this.setData({page:1});return this.retry()},
 reset(){this.editing=false;this.setData(clean);return this.retry()}
})
