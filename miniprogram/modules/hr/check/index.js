const {api,page,tip}=require('../../../api')
page({
 data:{staff:[],names:[],selected:null,busy:false},
 async refresh(){
  const h=await api('hr/dashboard')
  const staff=h.staff
  this.setData({staff,names:['手动输入',...staff.map(s=>s.name+' · '+s.no+' · '+s.dept)],selected:null})
 },
 change(e){this.setData({selected:this.data.staff[Number(e.detail.value)-1]||null})},
 async submit(e){
  const b=e.detail.value,s=this.data.selected
  if(this.data.busy)return
  if(!b.agree?.length)return tip('请先确认授权')
  this.setData({busy:true})
  try{
    const r=await api('hr/check',{name:s?s.name:b.name,staffId:s?s.id:'',card:s&&s.hasCard?'':b.card,agree:true})
    wx.redirectTo({url:'/modules/hr/record/index?id='+r.id})
  }catch(err){tip(err)}finally{this.setData({busy:false})}
 }
})
