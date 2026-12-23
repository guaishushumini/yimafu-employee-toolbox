const {page,api}=require('../../../api')
const status={pending:'等待 API 接入',offline:'连接失败，请下拉重试',unbound:'请联系管理员绑定商家',sample:'示例数据',scope:'等待商家授权',live:'已连接'}
const tabs=[['stats','核验概览'],['records','核验记录'],['devices','核验设备'],['shops','核验商家']]
page({
 data:{op:'stats',preview:false,shop:'',page:1,tabs,result:null},
 async refresh(){
   const n=this.seq=(this.seq||0)+1
   const {op,preview,page,shop}=this.data
   this.setData({result:null})
   const r=await api('verify/'+op,{preview,page,shop})
   if(n!==this.seq)return
   const d=r.data,stats=d&&op==='stats'?[['今日核验',d.today.total],['核验通过',d.today.pass],['禁止通行',d.today.deny],['核验异常',d.today.error],['今日开卡',d.today.issued],['在线设备',d.devices.online+' / '+d.devices.total],['累计会员卡',d.cards],['刷脸会员',d.members]]:[]
   this.setData({result:r,shop:r.shop,stats,label:status[r.status],tabs:r.manager?tabs:tabs.slice(0,1)})
 },
 openTab(e){this.setData({op:e.currentTarget.dataset.op,page:1});return this.retry()},
 change(e){this.setData({shop:this.data.result.ids[Number(e.detail.value)],page:1});return this.retry()},
 sample(){this.setData({preview:!this.data.preview,page:1});return this.retry()},
 move(e){this.setData({page:this.data.page+Number(e.currentTarget.dataset.step)});return this.retry()}
})
