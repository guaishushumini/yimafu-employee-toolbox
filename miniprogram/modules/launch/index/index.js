const {page,api}=require('../../../api')
page({
 data:{rows:[]},
 async refresh(){
   this.setData({rows:[]})
   const {rows}=await api('launch/list')
   this.setData({rows:rows.map(({name,version,stage,updated})=>({name,version,stage,updated}))})
 }
})
