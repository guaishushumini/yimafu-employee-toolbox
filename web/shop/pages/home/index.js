const catalog=require('../../catalog')
// The template itself is reviewed before a merchant ext configuration exists.
// This ID is the public template application, never a merchant application.
const templateAppId='2021007137615161'
const money=cents=>(cents/100).toFixed(2)
const sheet=n=>['/shops.jpg','/devices.jpg','/services.jpg'][Math.floor(n/16)]
function picture(n){
  return 'left:-'+(n%4*100)+'%;top:-'+(Math.floor(n%16/4)*100)+'%;'
}
Page({
  data:{ready:false,cart:false,filter:'全部',search:'',categories:[],visible:[],count:0,amount:'0.00'},
  onLoad(){
    let config={},account
    try{account=my.getAccountInfoSync().miniProgram}catch(e){}
    try{
      const raw=my.getExtConfigSync()||{}
      if(raw.extEnable===false)return
      config=raw.extConfig||raw.ext||raw
      if(typeof config==='string')config=JSON.parse(config)
    }catch(e){config={}}
    if(!config||typeof config!=='object')return
    if(config.appId&&account&&account.appId&&config.appId!==account.appId)return
    const example=!config.shop
    // Alipay opens the uploaded template in its own release application during
    // review. That application has no merchant ext payload, so the safe sample
    // catalog is the only valid review home page. Merchant applications still
    // require an ext.shop payload in release.
    const templateReview=!!account&&account.appId===templateAppId
    if(example){
      if((config.templatePreview!==true&&!templateReview)||config.appId)return
      if(account&&account.envVersion){
        if(!templateReview&&!['develop','trial'].includes(account.envVersion))return
      }else if(!templateReview){
        try{if(my.getSystemInfoSync().platform!=='devtools')return}catch(e){return}
      }
    }
    this.start(config,example)
  },
  previewTheme(e){
    if(!this.data.example)return
    const id=e.currentTarget.dataset.id
    if(id===this.data.theme.id)return
    const selected=catalog.find(t=>t.id===id)
    if(selected)this.start({},true,selected)
  },
  start(config,example,preview=catalog[0]){
    const shop=example?{...preview,address:preview.kind+'模板预览 · 内容及价格仅作示例'}:config.shop
    const theme=catalog.find(t=>t.id===shop.id)
    if(!theme||!Array.isArray(shop.items)||!shop.items.length)return
    const service=theme.kind==='服务'
    const items=shop.items.map((p,i)=>({...p,i,picture:picture(p.image),src:sheet(p.image),
      quantity:0,cents:Math.round(Number(p.price)*100),
      label:p.pricing==='quote'?'面议':'¥'+p.price+(p.pricing==='from'?' 起':'')}))
    const categories=['全部']
    items.forEach(p=>{if(!categories.includes(p.category))categories.push(p.category)})
    const name=example?theme.name+' · 示例':config.merchantName
    my.setNavigationBar({title:name})
    const designs=example?catalog.map(({id,name,kind})=>({id,name,kind})):[]
    this.setData({ready:true,example,name,theme,cover:picture(theme.cover),src:sheet(theme.cover),shop,items,categories,visible:items,
      service,designs,cart:false,filter:'全部',search:'',count:0,amount:'0.00',estimate:''})
  },
  update(patch){
    const d={...this.data,...patch}
    const q=d.search.trim().toLowerCase()
    const selected=d.items.filter(p=>p.quantity)
    const count=selected.reduce((n,p)=>n+p.quantity,0)
    const amount=money(selected.reduce((n,p)=>n+p.cents*p.quantity,0))
    const cart=d.cart&&count>0
    const estimate=selected.some(p=>p.pricing==='quote')?'需询价':
      '¥'+amount+(selected.some(p=>p.pricing==='from')?' 起':'')
    const visible=cart?selected:d.items.filter(p=>(d.filter==='全部'||d.filter===p.category)&&
      [p.title,p.category,p.detail].join(' ').toLowerCase().includes(q))
    this.setData({...patch,amount,estimate,count,cart,visible})
  },
  filter(e){this.update({filter:e.currentTarget.dataset.category})},
  search(e){this.update({search:e.detail.value})},
  reset(){this.update({filter:'全部',search:''})},
  change(e){
    const {i,delta}=e.currentTarget.dataset
    const items=this.data.items.map(p=>p.i===Number(i)?{...p,quantity:this.data.service?
      (p.quantity?0:1):Math.min(99,Math.max(0,p.quantity+Number(delta)))}:p)
    this.update({items})
  },
  toggle(){
    if(!this.data.count)return my.showToast({content:this.data.service?'请先选择服务':'请先选择商品',type:'none'})
    this.update({cart:!this.data.cart})
    my.pageScrollTo({scrollTop:0,duration:120})
  },
  copy(){
    const {items,name,estimate,service}=this.data
    const lines=items.filter(p=>p.quantity).map(p=>p.title+(service?' · '+p.label:' × '+p.quantity)+(p.detail?'（'+p.detail+'）':''))
    const total=service?'咨询清单 · '+estimate+'，以电话确认为准':'合计 '+estimate
    my.setClipboard({text:[name,...lines,total].join('\n'),success:()=>my.showToast({content:'清单已复制'}),
      fail:()=>my.showToast({content:'复制失败，请重试',type:'none'})})
  },
  call(){
    if(this.data.example)return my.showToast({content:'示例门店，暂不支持拨号',type:'none'})
    my.makePhoneCall({number:this.data.shop.phone})
  }
})
