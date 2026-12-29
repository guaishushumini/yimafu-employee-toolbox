import {$,app,api,actions,getSession,esc,icon,btn,link,badge,dialog,notice,field,area,select,input,kv,formDialog,closeAll,toast,agree,download} from './ui.js'
const doc='<a href="https://yimafu-fv-api.ribbedangel256.chatgpt.site/" target="_blank" rel="noopener noreferrer">查看接口文档 '+icon('ArrowUpRight',15)+'</a>'
const scopes={'merchants.read':'查询商户','merchants.write':'维护商户','devices.bind':'绑定设备','devices.unbind':'解绑设备','devices.read':'查询设备','devices.write':'维护设备',kiosk:'蜻蜓设置',cards:'会员卡',stats:'统计',records:'记录',members:'会员',password:'重置密码','device.rotate':'作废设备凭证','members.full':'完整会员导出',delete:'永久删除',platform:'平台设置'}
const flag=(name,title,value)=>field(title,select(name,[['1','开启'],['0','关闭']],value?'1':'0'))
const snBox=required=>field('设备 SN'+(required?'':'（选填，可直接绑机）'),area('sns','每行一个，最多 50 个，区分大小写','',3300,required))
const parseSN=s=>s.trim().split(/[\s,，、]+/).filter(Boolean)
const file=(name,title)=>field(title,'<input type="file" name="'+name+'" required accept="image/png,image/jpeg">')
const call=(op,b)=>api('verify/'+op,b)
const txt=(name,label,ph='',value='',max=60,attrs='required')=>field(label,input(name,ph,max,value,attrs))
const conf=target=>txt('confirm','输入「'+esc(target)+'」确认','请完整输入确认内容','',64)
const file64=(file,max)=>new Promise((resolve,reject)=>{
  if(!file.size||file.size>max*1024*1024)return reject(Error('请选择规定大小的图片'))
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result.split(',')[1])
  reader.onerror=()=>reject(Error('图片读取失败'))
  reader.readAsDataURL(file)
})
async function exportFile(op,data){
  const res=await fetch('/api/verify/'+op,{method:'POST',headers:{Authorization:'Bearer '+getSession('web'),'Content-Type':'application/json'},body:JSON.stringify(data)})
  if(!res.ok||!res.headers.get('content-type')?.includes('text/csv'))throw Error((await res.json().catch(()=>null))?.error||'导出未完成，请核对授权和筛选范围')
  const url=URL.createObjectURL(await res.blob())
  download(url,({recordsExport:'核验记录-脱敏',membersExport:'会员到访-脱敏',full:'会员资料-完整'})[op]+'.csv')
  setTimeout(()=>URL.revokeObjectURL(url),60000)
  closeAll()
}
export function installVerifyTools(current,filters,can,reload){
  async function save(op,b,reset=false){
    const r=await call(op,b)
    closeAll()
    await reload(reset)
    toast(r.existing?'已有相同记录，未重复创建':op==='connect'?'已验证网站权限并连接':op==='disconnect'?'已断开网站接入':'操作成功，已刷新数据')
  }
  const form=(title,op,content,body,saveLabel='确认提交',reset=false)=>formDialog(title,content+agree('已核对操作对象和内容，确认提交综合平台。'),saveLabel,async b=>{
    const data=typeof body==='function'?await body(b):body
    await save(op,{...data,agree:b.agree},reset)
  })
  actions.vfOpenMerchant=agentId=>{
    const proxy=app.home.user.role==='admin'&&app.access?.accounts.find(u=>u.id===agentId&&u.canOpenVerify)
    const own=app.home.user.role==='agent'&&app.home.user.canOpenVerify===true
    if(!proxy&&!own)return
    const target=proxy?proxy.agencyName+' · '+proxy.name:'当前账号'
    const fields=notice('新店将归属'+esc(target)+'，系统自动分配商家 ID。手机号用于登录综合平台核验通。')+
      txt('name','门店名称','核验门店全称','',40)+
      txt('phone','商户登录手机号','11 位手机号','',11,'required inputmode="numeric" pattern="1[3-9][0-9]{9}"')+
      txt('contact','联系人（选填）','联系人姓名','',30,'')+
      (proxy?'<div class="two">'+txt('min_age','最低年龄（岁）','','18',3,'required type="number" min="18" max="100"')+
        flag('card_enabled','自动开卡 · 平台默认模板',false)+'</div>'+
        txt('sn','绑定设备 SN（选填）','输入设备序列号，区分大小写','',64,''):
        txt('sn','绑定设备 SN（选填）','输入设备序列号，区分大小写','',64,'')+
        notice('默认最低年龄为 18 岁。设备绑定仍需综合平台授予 devices.bind 权限。'))+
      agree('已核对门店、登录手机号和归属，确认在综合平台开户。')
    formDialog(proxy?'代开核验商户':'新增核验商户',fields,'确认开户',async b=>{
      if(proxy)Object.assign(b,{agentId:proxy.id,min_age:Number(b.min_age),card_enabled:b.card_enabled==='1',sn:b.sn.trim()})
      else b.sn=b.sn.trim()
      const r=await call('openMerchant',b)
      closeAll()
      if(app.page==='merchants')delete app.lists.merchants
      if(proxy||!app.phone&&app.page==='merchants')await actions.refresh()
      else await reload(true,r.shopId)
      dialog(r.existing?'商户已存在，未重复开户':'核验商户已开通',kv({'门店':b.name,'商家 ID':r.shopId,'归属':target})+
        notice('可在商户管理中查看门店，核验通数据按账号权限展示。'),btn('close','完成'))
    })
  }
  actions.vfInfo=()=>{
    const v=current()
    const text=notice('综合平台管理员在「刷脸核验 → 核验商家 → 网站接入」新增网站，勾选查询商户及所需业务权限，在同步范围中选择商户、勾选只读业务数据并授权设备 SN。管理权限单独设置。')+doc
    if(app.home.demo||v.preview)return dialog('网站接入说明',text+notice('请退出示例并在正式站点配置。'),btn('close','知道了'))
    const active=v.site?kv({'已连接网站':v.site,'同步范围':v.syncMode==='all'?'全部核验商户':v.syncMode==='selected'?'指定核验商户':'未开启','数据范围':v.syncData?'按授权实时读取业务数据':v.syncMode==='none'||v.syncMode==='unsupported'?'仅管理授权':'仅同步名单','业务同步接口':v.supportsSyncData?'已支持':'当前平台版本未提供','设备范围':v.all?'所有可用 SN':'指定 SN'})+
      '<div class="actions wrap">'+v.scopes.map(x=>badge(Object.hasOwn(scopes,x)?scopes[x]:x,'blue')).join('')+'</div>':text
    const extra=(can('platform')?link('vfPlatform','平台设置'):'')+(v.site||['invalid','offline'].includes(v.status)?link('vfDisconnect','断开'):'')
    formDialog('核验通接入设置',active+'<code class="vf-uri">'+esc(v.api)+'</code>'+
      field(v.site?'更换网站密钥（留空仅检查）':'网站专用密钥','<input type="password" name="token" autocomplete="new-password" maxlength="96" placeholder="fv1_ 开头，仅服务端保存" '+(v.site?'':'required')+'>')+
      '<small>只使用综合平台签发给百宝箱的密钥。验证成功后加密保存，页面不会回显密钥。</small>','验证并连接',b=>save('connect',{token:b.token},true),extra)
  }
  actions.vfDisconnect=()=>form('断开网站接入','disconnect',notice('所有账号将暂停访问综合平台。平台原有商户和设备保留。','orange'),{},'确认断开',true)
  actions.vfPlatform=async()=>{
    const p=await call('platform')
    form('修改全平台设置','changePlatform',notice('当前为'+esc(p.mode)+'模式。修改会影响所有商户，清空模板编号将取消默认模板。','orange')+
      txt('app_id','支付宝 AppID','16 位',p.appId,16)+txt('template','默认会员卡模板','留空清除',p.template,64,'')+conf('全平台'),b=>b)
  }
  actions.vfExport=op=>{
    if(op==='temporary')return toast('临时核验只同步是否满18岁的结果，不支持导出。')
    const v=current(),shop=v.choices.find(x=>x.id===v.shop)
    if(!shop||shop.readOnly)return toast('只读同步门店不支持导出。')
    const params={...filters(),shop:v.shop}
    formDialog('导出脱敏数据',notice('将导出「'+esc(shop.name)+'」按已提交的筛选条件匹配的全部'+(op==='members'?'会员':'核验记录')+'，最多 5 万条。')+agree('已获导出授权，将妥善保管文件。'),'下载 CSV',b=>exportFile(op+'Export',{...params,agree:b.agree}))
  }
  function editShop(m){
    const create=!m
    const details=create?txt('external','外部商户编号','例如 shop-001，创建后不可修改','',64,'required pattern="[a-zA-Z0-9_\\-]+"'):
      notice('外部编号　'+esc(m.external)+'。更换手机号或停用会清除登录会话。','orange')
    const body=details+txt('name','商户名称','门店名称',m?.name)+
      '<div class="two">'+txt('phone','商户登录手机号',create?'11 位手机号':'留空保留原号码','',11,'inputmode="numeric" pattern="1[3-9][0-9]{9}" '+(create?'required':''))+
      txt('contact','联系人（选填）',create?'姓名':'留空保留原联系人',m?.contact,30,'')+'</div>'+
      (create&&can('devices.bind')?snBox(false):'')+
      '<div class="two">'+txt('age','最低年龄','18 到 100',m?.age||18,3,'required type="number" min="18" max="100"')+flag('card','自动开卡',m?.card??true)+'</div>'+
      (m?flag('enabled','商户状态',m.active):'<small>自动开卡需要先配置会员卡模板。使用同一编号及相同资料重试不会重复开户。</small>')
    form(create?'商户开户'+(can('devices.bind')?'与绑机':''):'编辑商户',create?'create':'edit',body,b=>({
      name:b.name,external:m?.external||b.external,phone:b.phone||undefined,contact:b.contact||undefined,
      min_age:Number(b.age),card_enabled:b.card==='1',active:create?undefined:b.enabled==='1',sns:b.sns?parseSN(b.sns):[]
    }),create?'确认开户':'保存修改',create)
  }
  actions.vfCreate=()=>editShop(null)
  actions.vfRegister=()=>form('登记蜻蜓设备','register',txt('sn','设备 SN','机身原始序列号','',64)+txt('name','设备名称（选填）','例如 1 号收银台','',60,''),b=>b,'确认入库')
  function attach(unbind,m,sn){
    const choices=current().choices.filter(x=>!x.readOnly&&x.external)
    if(!choices.length)return toast('请先开户或授权门店')
    const selectShop=m?kv({'目标商户':m.name,'商户编号':m.external}):field('目标商户',select('external',[['','请选择商户'],...choices.map(x=>[x.external,x.name+' · '+x.external])],'','required'))
    form(unbind?'解绑设备':'绑定设备',unbind?'unbind':'bind',selectShop+(sn?kv({'设备 SN':sn}):snBox(true))+notice('变更后设备需重新登录。换店时请先从原门店解绑。'),b=>({external:m?.external||b.external,sns:sn?[sn]:parseSN(b.sns)}))
  }
  actions.vfAttach=()=>attach(false)
  actions.vfDetails=async i=>{
    const v=current(),r=v.data?.rows[Number(i)],shop=v.op==='shops'
    if(!r||r.readOnly)return toast('当前为只读同步，请在综合平台另行授权管理。')
    const {external:x,sn}=r
    const item=shop?await call('shopInfo',{shop:r.id,external:x,checkDefault:can('platform')}):await call('device',{sn})
    if(v!==current())return toast('数据已更新，请重新选择门店或设备。')
    const opts=[]
    const add=(scope,title,fn)=>{if(can(scope))opts.push([title,fn])}
    if(shop){
      add('merchants.write','编辑商户',()=>editShop({...r,contact:item.contact}))
      add('devices.bind','绑定设备',()=>attach(false,r))
      add('devices.unbind','解绑设备',()=>attach(true,r))
      add('kiosk','蜻蜓设置',async()=>{
        const {settings:s}=await call('kiosk',{external:x})
        const pref=(k,title,items)=>field(title,select(k,[['','跟随设备'],...items],String(s[k]??'')))
        form('蜻蜓设置 · '+esc(r.name),'settings',
          pref('theme','主题',[['jade','翡翠'],['guard','未成年人禁入提示'],['ice','冰蓝']])+
          pref('verifyMode','核验入口',[['both','双入口'],['member','仅入会'],['temporary','仅临时']])+
          pref('voiceEnabled','语音',[['true','开启'],['false','关闭']])+
          txt('seconds','结果停留秒数','留空跟随设备',s.resultSeconds,2,'type="number" min="2" max="30"')+
          notice('蜻蜓 0.0.32 支持语音开关，其他设置需适配版设备。'),b=>({external:x,theme:b.theme||null,verifyMode:b.verifyMode||null,voiceEnabled:b.voiceEnabled===''?null:b.voiceEnabled==='true',resultSeconds:b.seconds?Number(b.seconds):null}))
      })
      if(!r.template)add('cards','创建专属会员卡',()=>form('创建专属卡 · '+esc(r.name),'card',notice('提交后将请求支付宝创建会员卡模板。','orange')+txt('card_name','会员卡名称','最多 10 个字','',10)+file('logo','标志（PNG 或 JPEG，最多 1 MB）')+file('background','卡面（最多 2 MB）'),async b=>({external:x,card_name:b.card_name,logo:await file64(b.logo,1),background:await file64(b.background,2)})))
      if(r.template)add('cards','配置领卡表单',()=>form('配置领卡表单 · '+esc(r.name),'form',notice('向支付宝设置本店表单，姓名、手机号和出生日期必填，性别选填。'),{external:x}))
      add('password','重置商户密码',()=>form('重置商户密码 · '+esc(r.name),'password',notice('商户现有登录将失效。','orange')+txt('password','新密码','8 到 64 位，不能是纯字母或纯数字','',64,'type="password" required minlength="8"'),b=>({external:x,password:b.password})))
      add('members.full','导出完整会员资料',()=>formDialog('完整会员资料 · '+esc(r.name),notice('包含可解密的实名资料和手机号，涉及敏感信息。此次导出将被审计。','orange')+conf(x)+agree('已获得本店完整导出授权，确认仅用于获批业务。'),'下载完整 CSV',b=>exportFile('full',{...b,external:x})))
      if(!r.active&&can('merchants.write'))add('delete','永久删除商户',()=>form('永久删除商户 · '+esc(r.name),'removeShop',notice('永久清除本店会员卡及核验记录，无法撤销。请先解绑全部设备。','orange')+conf(x),b=>({...b,external:x}),'永久删除',true))
    }else{
      add('devices.write','编辑设备',()=>form('编辑设备 · '+esc(sn),'update',txt('name','名称','设备名称',item.name,60,'')+flag('active','设备状态',item.active)+notice('停用设备会使现有登录失效。'),b=>({sn,name:b.name,active:b.active==='1'})))
      if(!item.external)add('devices.bind','绑定商户',()=>attach(false,null,sn))
      else add('devices.unbind','解绑设备',()=>attach(true,v.choices.find(m=>m.external===item.external),sn))
      add('device.rotate','作废凭证',()=>form('作废设备凭证','rotate',notice('设备需重新登录，原凭证立即失效。','orange')+conf(sn),b=>({...b,sn})))
      if(!item.active&&!item.external&&can('devices.write'))add('delete','永久删除设备',()=>form('永久删除设备','removeDevice',notice('设备库存记录将永久删除。','orange')+conf(sn),b=>({...b,sn}),'永久删除'))
    }
    const d=dialog(shop?'管理商户':'管理设备',kv(shop?{'商户':r.name,'商家 ID':r.id,'外部编号':x,'商户登录手机号':item.phone,'联系人':item.contact,'状态':r.status,'最低年龄':r.age+' 岁','自动开卡':r.card?'开启':'关闭','会员卡模板':item.template,'授权设备 SN':item.sns?.join('、')??'未授权'}:{'设备':item.name,'SN':sn,'商户编号':item.external||'未绑定','状态':item.active?'启用':'停用'})+
      '<div class="actions wrap">'+opts.map(([name],i)=>'<button class="btn" data-task="'+i+'">'+name+'</button>').join('')+'</div>',btn('close','关闭'))
    for(const el of d.querySelectorAll('[data-task]'))el.onclick=async()=>{try{await opts[Number(el.dataset.task)][1]()}catch(e){toast(e.message)}}
  }
}
