const {ensure,field,pick}=require('../../server/common.cjs')
const catalog=require('../../web/shop/catalog.js')
const length=s=>s.replace(/[^\x00-\xff]/g,'xx').length
function matches(value,re,message){
  ensure(typeof value==='string'&&re.test(value.trim()),message)
  return value.trim()
}
function appName(value){
  const name=matches(value,/^[\u4e00-\u9fffA-Za-z0-9_+-]+$/,'小程序名称仅支持中英文、数字和下划线、加减号')
  ensure(length(name)>=3&&length(name)<=30,'小程序名称请填写 3 至 30 个字符，汉字计 2 个字符')
  return name
}
const phone=s=>matches(s,/^(?=.{5,30}$)\d+(?:-\d+)*$/,'请填写有效的门店客服电话')
function shop(b){
  const id=pick(b?.id,catalog.map(t=>t.id))
  const theme=catalog.find(t=>t.id===id),service=theme.kind==='服务'
  const sheet=Math.floor(theme.cover/16)
  ensure(Array.isArray(b.items)&&b.items.length&&b.items.length<=12,'请添加 1 至 12 个商品或服务项目')
  const items=b.items.map(p=>{
    ensure(Number.isInteger(p?.image)&&Math.floor(p.image/16)===sheet,'请选择与模板匹配的配图')
    const pricing=service?pick(p.pricing??'fixed',['fixed','from','quote']):'fixed'
    ensure(service||!p.pricing||p.pricing==='fixed','商品请输入固定单价')
    let price=''
    if(pricing!=='quote'){
      const raw=matches(p.price,/^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/,'请检查价格，最多两位小数')
      ensure(Number(raw)>0,'价格需大于零')
      price=Number(raw).toFixed(2)
    }
    const category=field(p.category,8)
    ensure(category!=='全部','请换一个分类名称，“全部”用于展示所有项目')
    return {title:field(p.title,24),category,price,image:p.image,
      ...(sheet?{detail:field(p.detail,48)}:{}),...(service?{pricing}:{})}
  })
  return {id,heading:field(b.heading,14),subtitle:field(b.subtitle,24),address:field(b.address,60),phone:phone(b.phone),items}
}
const licenseNo=s=>matches(s,/^(?:[0-9A-Z]{18}|\d{15})$/,'请核对营业执照编号')
function application(b,name,outOrderNo){
  const account=matches(b.account,/^(?:1\d{10}|[^@\s]{1,64}@[^@\s]{1,64}\.[a-zA-Z]{2,12})$/,'请填写商户企业支付宝手机号或邮箱')
  return {create_mini_request:{
    app_name:name,out_order_no:outOrderNo,alipay_account:account,cert_name:field(b.company,100),
    cert_no:licenseNo(b.license),legal_personal_name:field(b.legal,40),contact_name:field(b.contact,40),
    contact_phone:matches(b.mobile,/^1\d{10}$/,'请填写联系人手机号')
  }}
}
const yes=v=>v===true||v==='true'
const categoryPattern=/^\d{1,20}_\d{1,20}(?:_\d{1,20})?$/
const category=s=>matches(s,categoryPattern,'请选择支付宝经营类目')
function categories(data){
  const list=data.mini_category_list
  ensure(Array.isArray(list),'支付宝未返回小程序类目，请核对类目查询权限')
  const nodes=new Map(list.map(n=>[String(n.category_id),n]))
  const parents=new Set(list.map(n=>String(n.parent_category_id)))
  const output=[]
  for(const n of list){
    if(yes(n.has_child)||parents.has(String(n.category_id)))continue
    const path=[n]
    while(path.length<=3&&nodes.has(String(path[0].parent_category_id)))path.unshift(nodes.get(String(path[0].parent_category_id)))
    const code=path.map(x=>x.category_id).join('_')
    if(categoryPattern.test(code))output.push({code,name:path.map(x=>x.category_name).join(' / ')})
  }
  ensure(output.length,'未查到可选类目，请核对商户授权与可用类目')
  return output
}
function requirements(res,code){
  const item=res.category_require_info_list?.find(x=>x.category_code===code)
  ensure(item,'未能确认该类目的资质要求，请检查类目或重新查询')
  return {license:yes(item.business_licence_required),special:yes(item.special_licence_required),
    door:yes(item.door_photo_required),text:String(item.category_requirements||'').slice(0,1500)}
}
function dimensions(buf){
  if(buf.length>=33&&buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&buf.toString('ascii',12,16)==='IHDR'){
    return {type:'png',width:buf.readUInt32BE(16),height:buf.readUInt32BE(20)}
  }
  if(buf[0]===255&&buf[1]===216){
    for(let i=2;i+9<buf.length&&buf[i]===255;){
      const m=buf[i+1],size=buf.readUInt16BE(i+2)
      if(size<2||i+2+size>buf.length)break
      if([192,193,194,195].includes(m))return {type:'jpeg',height:buf.readUInt16BE(i+5),width:buf.readUInt16BE(i+7)}
      i+=2+size
    }
  }
  ensure(false,'请上传有效的 JPG 或 PNG 图片')
}
function materials(b,r){
  ensure(b&&typeof b==='object','请补充提审资料')
  const slogan=field(b.slogan,32),desc=field(b.description,400)
  ensure(length(slogan)>=10&&length(slogan)<=32,'简介为 10 至 32 个字符，汉字计 2 个字符')
  ensure(length(desc)>=20&&length(desc)<=400,'应用描述为 20 至 400 个字符，汉字计 2 个字符')
  const files={},fields={app_name:r.appName,app_slogan:slogan,app_desc:desc,
    mini_category_ids:category(b.category),service_phone:r.shop.phone}
  if(b.english)fields.app_english_name=matches(b.english,/^[A-Za-z0-9]{3,30}$/,'英文名请填写 3 至 30 个字母或数字')
  if(b.memo)fields.memo=field(b.memo,250)
  let total=0
  function add(key,value){
    ensure(typeof value==='string'&&value.length>0&&value.length<=5592408,'请检查所选图片及大小')
    const bytes=Buffer.from(value,'base64')
    ensure(bytes.toString('base64')===value,'图片编码不正确')
    const {type,width,height}=dimensions(bytes)
    const logo=key==='app_logo'
    ensure(width&&height&&width<=2160&&height<=3840&&(!logo||width===height),'图标需为正方形，所有图片最大 2160 × 3840 像素')
    total+=bytes.length
    ensure(bytes.length<=(logo?2:4)*1024*1024&&total<=4.4*1024*1024,'图标最大 2 MB，单图最大 4 MB，合计最大 4.4 MB')
    files[key]={type,value}
  }
  const ordinals=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth']
  function group(key,list,max){
    ensure(Array.isArray(list)&&list.length&&list.length<=max,'请上传 1 至 '+max+' 张对应图片')
    list.forEach((x,i)=>add(ordinals[i]+'_'+key,x))
  }
  add('app_logo',b.logo)
  group('screen_shot',b.screens,5)
  if(b.licenses?.length||b.license||b.company||b.expiry){
    group('license_pic',b.licenses,5)
    fields.license_name=field(b.company,100)
    fields.license_no=licenseNo(b.license)
    fields.license_valid_date=matches(b.expiry,/^\d{4}-\d\d-\d\d$/,'请填写营业执照有效期')
  }
  if(b.door)add('out_door_pic',b.door)
  if(b.specials?.length)group('special_license_pic',b.specials,10)
  return {fields,files}
}
function verifyMaterials(data,materials){
  const req=requirements(data,materials.fields.mini_category_ids)
  const f=materials.files
  ensure(!req.license||f.first_license_pic,'该类目需要营业执照')
  ensure(!req.special||f.first_special_license_pic,'该类目需要特殊资质')
  ensure(!req.door||f.out_door_pic,'该类目需要门头照')
}
module.exports={catalog,appName,shop,application,category,categories,requirements,materials,verifyMaterials}
