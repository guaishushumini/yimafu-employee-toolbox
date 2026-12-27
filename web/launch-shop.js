import {$,app,actions,api,esc,btn,link,primary,icon,dialog,formDialog,closeAll,toast,field,input,select,opt,area,notice,kv,agree} from './ui.js'

const selected=id=>app.launch.rows.find(r=>r.id===id)
const ref=r=>({id:r.id,rev:r.rev})
const run=(op,b)=>api('launch/'+op,b)
const design=id=>app.launch.designs.find(t=>t.id===id)
const sheets=['shops','devices','services']
const picture=n=>`<i class="shop-art" style="background-image:url('/shop/${sheets[Math.floor(n/16)]}.jpg');background-position:${n%4*100/3}% ${Math.floor(n%16/4)*100/3}%"></i>`
const examples=[
  ['蔬菜篮','草莓','牛油果','鲜橙','补给篮','可颂','牛奶','鸡蛋','台灯','咖啡杯','针织毯','花瓶','头戴耳机','无线耳机','音箱','手表'],
  ['双屏收银机','触控主机','顾客屏','钱箱','扫码枪支架','扫码平台','无线扫码枪','盘点机','标签机','小票机','收银纸','标签纸','笔记本','路由器','移动硬盘','键鼠'],
  ['设备安装','网络调试','打印机连接','扫码枪调试','巡检','故障检测','清洁养护','打印机检修','门头设计','配色方案','立牌设计','菜单排版','团队培训','收银辅导','库存盘点','报表讲解']
]
const service=t=>t.kind==='服务'
const unit=t=>service(t)?'服务项目':'商品'
const description=t=>service(t)?'展示门店服务范围、项目内容和报价，支持搜索、整理咨询清单并致电门店预约。':t.kind==='硬件商城'?'展示硬件设备及规格，支持按分类和规格搜索、整理选购清单并致电门店。':'提供门店商品分类、搜索、选购清单和电话联系门店功能。'
export const sourceLink='<a href="/assets/alipay-shop.zip" download>下载支付宝门店模板 1.1.0 源码 '+icon('ArrowDownToLine',15)+'</a>'
export const designName=r=>design(r.design)?.name
export const pending=r=>!app.home.demo&&!r.uploaded&&design(r.design)?.compatible===false
const waiting=t=>!app.home.demo&&t.compatible===false
const waitHint=t=>waiting(t)?notice('硬件商城与服务类可预览并保存草稿。服务商绑定在架的 '+t.minVersion+' 或更高版本后，即可生成商户版本。','orange'):''
function cover(t,shop=t){
  return `<div class="shop-cover"><div><strong>${esc(shop.heading)}</strong><span>${esc(shop.subtitle)}</span></div>${picture(t.cover)}</div>`
}
function card(t){
  return `<article class="shop-card shop-${t.id}">
    <button type="button" data-act="shopPreview" data-id="${t.id}" class="shop-shot" aria-label="预览${t.name}">
      ${cover(t)}<div class="shop-strip">${t.items.slice(0,3).map(p=>picture(p.image)).join('')}</div>
    </button>
    <div class="row shop-caption"><div><h3>${t.name}</h3><small>${t.kind} · ${t.tag}</small></div>
    ${app.launch.manage&&!app.phone?btn('shopNew',waiting(t)?'建草稿':'使用模板','','btn',t.id):link('shopPreview','预览',t.id)}</div></article>`
}
const kinds=['硬件商城','服务','商城','超市']
const available=()=>kinds.filter(k=>app.launch.designs.some(t=>t.kind===k))
const current=()=>available().length===1?available()[0]:app.lists.shopKind||available()[0]
function visibleDesigns(k){
  const list=kinds.flatMap(kind=>app.launch.designs.filter(t=>t.kind===kind&&(k==='全部'||kind===k)))
  return `<div class="shop-grid">${list.map(card).join('')}</div>${waitHint(list.find(waiting)||{})}`
}
export function gallery(){
  const k=current()
  const tabs=['全部',...available()].map(kind=>{
    const count=app.launch.designs.filter(t=>kind==='全部'||t.kind===kind).length
    return btn('shopFilter',kind+' <span>'+count+'</span>','','',kind,'aria-pressed="'+(k===kind)+'"')
  }).join('')
  return `<section class="box shop-gallery"><div class="row wrap"><div class="actions wrap"><h2>选择门店模板</h2>
    ${available().length>1?'<div class="shop-tabs" role="group" aria-label="按行业筛选">'+tabs+'</div>':''}</div>
    ${app.phone?'':'<div class="actions">'+link('launchDemo','体验流程','','MousePointerClick')+link('launchGuide','接入指南','','BookOpen')+'</div>'}</div>
    <div class="shop-results" aria-live="polite">${visibleDesigns(k)}</div></section>`
}
actions.shopFilter=(k,el)=>{
  app.lists.shopKind=k
  for(const item of el.parentElement.children)item.setAttribute('aria-pressed',String(item===el))
  $('.shop-results',el.closest('.shop-gallery')).innerHTML=visibleDesigns(k)
}
const displayPrice=p=>p.pricing==='quote'?'面议':p.price?'¥'+esc(p.price)+(p.pricing==='from'?' 起':''):'待填写'
function screen(t,shop,name,filter='全部'){
  const items=shop.items.filter(p=>filter==='全部'||filter===p.category)
  return `<div class="shop-screen shop-${t.id}"><div class="row"><b>${esc(name||t.name)}</b><small>${service(t)?'电话预约':'联系门店'}</small></div>
    <small>${esc(shop.address||(service(t)?'服务范围':'门店地址'))}</small>${cover(t,shop)}
    <div class="shop-menu">${[...new Set(['全部',...shop.items.map(p=>p.category).filter(Boolean)])].map(k=>btn('shopCategory',esc(k),'',filter===k?'active':'',k)).join('')}</div>
    <h3>${t.section}</h3><div class="shop-products ${t.layout}">${items.map(p=>`<div>${picture(p.image)}<div><b>${esc(p.title)}</b>${p.detail?'<small>'+esc(p.detail)+'</small>':''}<span>${displayPrice(p)}</span></div></div>`).join('')}</div></div>`
}
function renderPreview(el,t,shop,name,filter){
  el.innerHTML=screen(t,shop,name,filter)
  el.changeCategory=k=>renderPreview(el,t,shop,name,k)
}
actions.shopCategory=(k,el)=>el.closest('.shop-device').changeCategory(k)
actions.shopPreview=id=>{
  const r=selected(id),t=design(r?.design||id)
  const hint=service(t)?'顾客可按分类选择项目，复制咨询清单，致电确认报价和预约时间。':'顾客可按分类挑选商品，复制清单，电话确认库存和价格，到店付款。'
  const d=dialog(t.name+' · '+t.kind+'预览','<div class="shop-device"></div><small>'+hint+'</small>'+waitHint(t),
    btn('close','关闭')+(!r&&app.launch.manage&&!app.phone?primary('shopNew',waiting(t)?'建草稿':'使用模板','Plus',t.id):''),'shop-preview')
  renderPreview($('.shop-device',d),t,r?.shop||t,r?.name)
}
function product(t,p){
  const sheet=Math.floor(t.cover/16),label=service(t)?'项目':'商品',extra=service(t)?'服务内容、时长或计费单位':'设备规格、接口或适用场景'
  return `<div class="shop-line">
    ${select('art',examples[sheet].map((s,i)=>[String(i+sheet*16),s]),String(p.image),'aria-label="配图"')}
    ${input('product',label+'名称',24,p.title,'required aria-label="'+label+'名称"')}
    ${input('category','分类',8,p.category,'required aria-label="分类"')}
    ${input('price','单价',9,p.price,'required inputmode="decimal" aria-label="价格"')}
    <span class="shop-quote" hidden>面议</span>
    ${btn('shopDelete','','Trash2','ico','','title="删除'+label+'"')}
    ${sheet?'<div class="shop-detail">'+(service(t)?select('pricing',[['fixed','固定价'],['from','起步价'],['quote','面议']],p.pricing,'aria-label="计价方式"'):'')+input('detail',extra,48,p.detail,'required aria-label="'+extra+'"')+'</div>':''}</div>`
}
actions.shopDelete=(_,el)=>{
  const form=el.form,line=el.closest('.shop-line')
  if(line.parentElement.children.length<=1)return toast('至少保留一个'+unit(form.theme))
  line.remove();form.preview()
}
actions.shopAdd=(_,el)=>{
  const form=el.form,list=$('.shop-lines',form),t=form.theme
  if(list.children.length>=12)return toast('每个版本最多展示 12 个'+unit(t))
  list.insertAdjacentHTML('beforeend',product(t,{image:t.cover}))
  form.preview()
  $('input',list.lastElementChild).focus()
}
actions.shopNew=id=>editor(design(id))
actions.shopVersion=id=>{
  const r=selected(id)
  const v=r.version.split('.')
  v[2]=String(Number(v[2])+1)
  editor(design(r.design),{copyFrom:id,shop:r.shop,name:r.name,merchant:r.merchant,appName:r.appName,version:v.join('.'),desc:r.desc})
}
actions.shopEdit=id=>{const r=selected(id);editor(design(r.design),r)}
function editor(t,r){
  const shop=r?.shop||t,locked=r?.authorized||r?.started||r?.created||r?.copyFrom,ro=locked?'required readonly':'required'
  const body=`<div class="shop-editor"><div class="stack">
    ${app.home.demo?notice('本机演示仅保存虚构门店，请勿填写真实商户资料。'):''}
    ${waitHint(t)}
    <div class="two">${field('应用来源',select('origin',[['new','代商户创建小程序'],['own','已有小程序 AppID']],r?.merchant?'own':'new',locked?'disabled':''))}
      ${field('版本号',input('version','1.0.0',20,r?.version||'1.0.0',r?.copyFrom?'required':ro))}</div>
    ${field('商户小程序 AppID',input('merchant','请输入 16 位 AppID',16,r?.merchant,ro+' pattern="[0-9]{16}"'),'merchant-id')}
    <div class="two">${field('小程序名称',input('appName','支付宝显示的应用名称',30,r?.appName,ro))}${field('门店名称',input('name','门店首页显示的名称',40,r?.name))}</div>
    <div class="two">${field('门店电话',input('phone','公开客服电话',30,shop.phone))}${field(service(t)?'服务范围':'门店地址',input('address',service(t)?'服务区域、方式或营业时间':'到店自提地址',60,shop.address))}</div>
    <div class="two">${field('首页标题',input('heading','主标题',14,shop.heading))}${field('副标题',input('subtitle','简短介绍',24,shop.subtitle))}</div>
    <div class="row"><h3>${unit(t)}清单</h3>${link('shopAdd',service(t)?'添加项目':'添加商品','','Plus')}</div>
    <div><div class="shop-line shop-label"><span>配图</span><span>${service(t)?"项目":"商品"}名称</span><span>分类</span><span>单价（元）</span></div>
    <div class="shop-lines">${shop.items.map(p=>product(t,p)).join('')}</div></div>
    ${field('版本说明',area('desc','说明此版本的主要功能',r?.desc||description(t),500))}
    <small>名称、配图、价格和门店资料将公开展示，请先换成实际信息。保存草稿不会向支付宝提交。</small>
    </div><div class="shop-side"><div class="shop-device"></div><p>${t.name} · ${t.kind}预览</p></div></div>`
  const d=formDialog((r?.id?'编辑门店':r?'创建新版本':'创建小程序')+' · '+t.name,body,waiting(t)?'保存草稿':'保存任务',async b=>{
    const saved=await run('save',{...(r?.id?ref(r):{}),copyFrom:r?.copyFrom,mode:'shop',shop:readShop(),appName:b.appName,name:b.name,merchant:b.merchant||'',version:b.version,desc:b.desc})
    if(!r?.id)delete app.lists.launch
    closeAll();await actions.refresh();actions.launchInfo(saved.id)
  },'','shop-dialog')
  const form=$('form',d),v=k=>form.elements.namedItem(k).value
  form.theme=t
  function readShop(){
    const items=[...form.querySelectorAll('.shop-line:not(.shop-label)')].map(el=>{
      const get=k=>$('[name="'+k+'"]',el),pricing=get('pricing')?.value,price=get('price')
      price.disabled=pricing==='quote'
      $('.shop-quote',el).hidden=!price.disabled
      price.hidden=price.disabled
      return {image:Number(get('art').value),title:get('product').value,category:get('category').value,
        price:price.disabled?'':price.value,pricing,detail:get('detail')?.value}
    })
    return {id:t.id,heading:v('heading'),subtitle:v('subtitle'),address:v('address'),phone:v('phone'),items}
  }
  form.preview=()=>{
    const hide=v('origin')==='new'
    $('.merchant-id',form).hidden=hide
    $('[name="merchant"]',form).disabled=hide
    renderPreview($('.shop-device',d),t,readShop(),v('name'))
  }
  form.addEventListener('input',form.preview)
  form.addEventListener('change',form.preview)
  form.preview()
}
async function submit(op,r,b={},msg='已启动，请在任务列表查看进度'){
  await run(op,{...ref(r),...b})
  closeAll();await actions.refresh();toast(msg)
}
actions.shopCreate=id=>{
  const r=selected(id)
  formDialog('代商户创建支付宝小程序',kv({'小程序名称':r.appName,'门店':r.name})+
    notice('仅用于已认证的企业支付宝账号。提交后须商户在支付宝确认，确认前不会分配 AppID。')+
    field('企业支付宝账号',input('account','登录手机号或邮箱',142))+
    field('营业执照主体名称',input('company','按营业执照填写',100))+
    field('营业执照编号',input('license','统一社会信用代码或注册号',18))+
    field('法定代表人姓名',input('legal','按营业执照填写',40))+
    '<div class="two">'+field('联系人',input('contact','商户联系人',40))+field('手机号码',input('mobile','11 位手机号',11))+'</div>'+
    agree('已取得商户委托，同意把以上资料提交至支付宝。'),'提交代创建申请',b=>submit('create',r,b))
}
actions.shopOrder=id=>{
  const r=selected(id)
  if(r.orderNo)return submit('order',r)
  formDialog('核对代创建申请',notice('请先在支付宝核对申请记录，补录对应单号后将验证外部单号。不会再次申请。')+
    kv({'外部单号':r.outOrderNo})+field('支付宝申请单号',input('orderNo','请输入单号',80)),'查询进度',b=>submit('order',r,b))
}
actions.shopBuild=id=>{
  const r=selected(id),cfg=app.launch,t=design(r.design)
  if(pending(r))return toast('请等待服务商绑定在架的 '+t.minVersion+' 或更高版本模板')
  formDialog('确认生成开发版本',kv({'小程序':r.appName,'商户 AppID':r.merchant,'版本号':r.version,'模板':cfg.shopTemplateId+' · '+(cfg.shopTemplateVersion||'最新在架版本'),'门店':r.name+' · '+r.shop.phone,[unit(t)]:r.shop.items.length+(service(t)?' 项':' 件')})+
    link('shopPreview','核对门店预览',id,'Eye')+notice('此操作会上传商户版本，完成后可生成体验版并准备提审。生成后如需修改店铺，请使用新版本号。')+
    agree('已核对商户、模板、展示内容、价格和门店信息，已获得商户同意。'),'生成开发版本',b=>submit('generate',r,b))
}
actions.shopExperience=id=>{
  const r=selected(id)
  formDialog('生成体验版',kv({'小程序':r.appName,'版本':r.version})+agree('已获得商户同意，申请生成此版本的体验二维码。'),'生成体验版',b=>submit('experience',r,b))
}
actions.shopQueryPreview=id=>submit('preview',selected(id),{agree:true})
export function shopDetails(r){
  if(!r.shop||app.phone)return ''
  return '<div class="actions wrap">'+link('shopPreview','门店预览',r.id,'Eye')+
    (r.uploaded&&!r.busy?link('shopVersion','创建新版本',r.id,'Plus'):'')+
    (r.canStart&&r.uploaded&&r.stage==='待提交'?link('shopExperience','生成体验版',r.id)+link('shopQueryPreview','查询体验版',r.id):'')+
    (r.preview?`<a href="${esc(r.preview)}" target="_blank" rel="noopener noreferrer">查看体验二维码 ↗</a>`:'')+'</div>'
}

function fileField(name,title,multiple=false,required=false){
  return field(title,`<input type="file" name="${name}" accept="image/png,image/jpeg" ${multiple?'multiple':''} ${required?'required':''}>`)
}
async function readPictures(form){
  let total=0
  const materials={}
  for(const el of form.querySelectorAll('input[type=file]')){
    const images=[]
    for(const file of el.files){
      total+=file.size
      if(total>4.4*1024*1024)throw Error('图片合计最大 4.4 MB，请压缩后重新选择')
      images.push(await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onerror=()=>reject(Error('无法读取图片'))
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.readAsDataURL(file)
      }))
    }
    materials[el.name]=el.multiple?images:images[0]
  }
  return materials
}
actions.shopAudit=async id=>{
  const r=selected(id)
  const t=design(r.design)
  const body=kv({'小程序':r.appName+' · '+r.merchant,'开发版本':r.version,'客服电话':r.shop.phone,'版本说明':r.desc})+
    notice('选择支付宝经营类目，按提示提供真实资料。图片支持 PNG、JPG，图标最大 2 MB，单图最大 4 MB，合计最大 4.4 MB。')+
    '<div class="two">'+field('搜索经营类目',input('search','输入行业关键词',30,'',''))+field('支付宝经营类目',select('category',[['','正在查询可用类目…']],'','required'))+'</div>'+
    '<div class="shop-need" aria-live="polite"></div>'+
    '<div class="two">'+field('应用简介',input('slogan','10 至 32 个字符',32,service(t)?'查服务项目，电话咨询预约':t.kind==='硬件商城'?'按规格选设备，电话咨询门店':'选购门店商品，到店自提'))+field('英文名称',input('english','如需设置，填 3 至 30 个字母或数字',30,'',''))+'</div>'+
    field('应用描述',area('description','20 至 400 个字符',description(t),400))+
    '<div class="two">'+fileField('logo','正方形应用图标',false,true)+fileField('screens','真实应用截图（1 至 5 张）',true,true)+'</div>'+
    '<h3>类目资质</h3><small>按查询结果填写。如需营业执照，请同时填写下列主体信息和有效期。</small>'+
    field('营业执照名称',input('company','营业执照主体全称',100,'',''))+
    '<div class="two">'+field('营业执照编号',input('license','统一社会信用代码或注册号',18,'',''))+field('有效期至',input('expiry','长期填 9999-12-31',10,'','type="date"'))+'</div>'+
    '<div class="two">'+fileField('licenses','营业执照（最多 5 张）',true)+fileField('door','门头照')+'</div>'+
    fileField('specials','特殊资质（最多 10 张）',true)+field('审核备注（选填）',input('memo','提供必要的审核说明',250,'',''))+
    notice('将向支付宝提交审核，通过后自动上架。请按平台要求完成备案及隐私政策等事项。','orange')+
    agree('商户已同意提审和自动上架，我已核实版本、资质、截图及备案状态。')
  let checked='',choices=[]
  const d=formDialog('提交审核并自动上架',body,'确认提审并自动上架',async(b,form)=>{
    if(!checked||checked!==b.category)throw Error('请先选择经营类目并完成资质查询')
    const pictures=await readPictures(form)
    await submit('submit',r,{agree:b.agree,materials:{...b,...pictures}})
  },'','wide shop-audit')
  const form=$('form',d),category=$('select',form),need=$('.shop-need',form)
  function options(){
    const q=$('[name="search"]',form).value.trim()
    const found=choices.filter(x=>(x.name+x.code).includes(q))
    category.innerHTML=opt([['',found.length?'选择经营类目':'没有匹配的类目'],...found.map(x=>[x.code,x.name])],'')
    checked='';need.textContent=''
  }
  async function load(){
    try{
      choices=(await run('categories',ref(r))).choices
      options()
    }catch(e){need.innerHTML=notice(esc(e.message),'orange');category.innerHTML=opt([['','查询失败，请重试']]);need.append(retry(load))}
  }
  function retry(fn){
    const el=document.createElement('button')
    el.type='button';el.className='link';el.textContent='重新查询';el.onclick=fn
    return el
  }
  async function check(){
    checked=''
    const code=category.value
    need.textContent=code?'正在查询资质要求…':''
    for(const name of ['company','license','expiry','licenses','door','specials'])form.elements[name].required=false
    if(!code)return
    try{
      const info=await run('requirements',{...ref(r),category:code})
      if(code!==category.value)return
      const required=[]
      if(info.license){
        required.push('营业执照')
        for(const name of ['company','license','expiry','licenses'])form.elements[name].required=true
      }
      if(info.special){required.push('特殊资质');form.elements.specials.required=true}
      if(info.door){required.push('门头照');form.elements.door.required=true}
      checked=code
      need.innerHTML=notice(esc((required.length?'需提供'+required.join('、')+'。':'未列出必传资质。')+info.text))
    }catch(e){if(code===category.value){need.innerHTML=notice(esc(e.message),'orange');need.append(retry(check))}}
  }
  $('[name="search"]',form).oninput=options
  category.onchange=check
  await load()
}
