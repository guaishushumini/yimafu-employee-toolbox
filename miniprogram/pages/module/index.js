const {page,api}=require('../../api')
page({async refresh(){
 const home=await api('home')
 const item=home.catalog.find(x=>!x.native&&x.id===this.query.id)
 this.setData({item:item||null})
 if(!item)throw Error('模块已下架')
 wx.setNavigationBarTitle({title:item.name})
}})
