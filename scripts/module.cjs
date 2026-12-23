const path=require('node:path'),fs=require('node:fs')
const root=path.resolve(__dirname,'..'),mp=path.join(root,'miniprogram')
const [id,title]=process.argv.slice(2)
const save=(p,data)=>fs.writeFileSync(p,JSON.stringify(data,null,2)+'\n')
if(id!=='--sync'){
  if(!/^[a-z][a-z0-9-]{1,29}$/.test(id||'')||!title||title.length>20)throw Error('用法：node scripts/module.cjs travel 出差助手')
  const target=path.join(mp,'modules',id),admin=path.join(root,'modules',id)
  if([target,admin].some(f=>fs.existsSync(f)))throw Error('模块标识已存在')
  fs.mkdirSync(admin);fs.mkdirSync(path.join(target,'index'),{recursive:true})
  save(path.join(admin,'manifest.json'),{id,name:title,summary:'点击进入'+title,route:'/modules/'+id+'/index/index',pages:['index/index'],version:'0.1.0'})
  const prefix=path.join(target,'index/index.')
  fs.writeFileSync(prefix+'js',`const {page,api}=require('../../../api')
page({
  data:{item:null},
  async refresh(){
    const home=await api('home')
    const item=home.catalog.find(m=>m.id==='${id}')
    this.setData({item:item||null})
    if(!item)throw Error('模块已下架')
  }
})
`)
  fs.writeFileSync(prefix+'wxml','<view class="wrap"><view wx:if="{{item}}" class="card"><view class="title">{{item.name}}</view><view class="sub">{{item.summary}}</view></view><view wx:else>{{error}}</view></view>\\n'.replace('\\n','\n'))
  fs.writeFileSync(prefix+'wxss','/* 模块样式 */\n')
  save(prefix+'json',{navigationBarTitleText:title})
}
const app=require('../miniprogram/app.json')
const all=fs.readdirSync(path.join(root,'modules'),{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>{
  const m=require(path.join(root,'modules',x.name,'manifest.json'))
  if(!/^[a-z][a-z0-9-]{1,29}$/.test(m.id)||m.id!==x.name||!m.pages.includes(m.route.replace('/modules/'+x.name+'/',''))||!m.route.startsWith('/modules/'+x.name+'/'))throw Error(x.name+' 模块清单错误')
  for(const p of m.pages){
    if(!/^[a-zA-Z0-9_/-]+$/.test(p))throw Error('页面路径无效')
    for(const ext of ['.js','.wxml','.json','.wxss']){
      const file=path.join(mp,'modules',x.name,p+ext)
      if(!fs.existsSync(file))throw Error('缺少 '+file)
    }
  }
  return m
}).sort((a,b)=>a.id==='hr'?-1:b.id==='hr'?1:a.id.localeCompare(b.id))
app.subPackages=all.map(m=>({root:'modules/'+m.id,name:m.id,pages:m.pages}))
save(path.join(mp,'catalog.json'),all)
save(path.join(mp,'app.json'),app)
console.log('已同步 '+all.length+' 个模块。重启本地服务后重新编译微信小程序。')
