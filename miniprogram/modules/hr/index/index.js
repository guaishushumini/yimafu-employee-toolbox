const {page,api,tip}=require('../../../api')
page({
 data:{home:null,h:null,tasks:[],rows:[],tab:0,term:''},
 async refresh(){
   const home=await api('home')
   if(!home.catalog.some(x=>x.id==='hr'))throw Error('人事百宝箱已下架')
   const h=home.canHR?await api('hr/dashboard'):null
   this.setData({home,h,tasks:home.tasks,count:h?h.records.filter(r=>r.state==='待复核'||r.invalid).length:0})
   this.search()
 },
 search(e){
   const term=e?e.detail.value.trim():this.data.term
   const rows=this.data.h?this.data.h.records.filter(r=>
    (!this.data.tab||r.state==='待复核'||r.invalid)&&(r.name+' '+r.no+' '+r.dept).includes(term)):[]
   this.setData({term,rows:rows.slice(0,80)})
 },
 tab(e){this.setData({tab:Number(e.currentTarget.dataset.tab)});this.search()},
 openRecord(e){wx.navigateTo({url:'/modules/hr/record/index?id='+e.currentTarget.dataset.id})},
 guide(){wx.navigateTo({url:'/modules/hr/task/index'})},
 check(){wx.navigateTo({url:'/modules/hr/check/index'})}
})
