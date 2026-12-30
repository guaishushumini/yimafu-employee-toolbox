const {page,api,tip}=require('../../../api')
const names=['周一','周二','周三','周四','周五','周六','周日']
page({
  data:{names,plans:[],people:[],form:false,cycle:'daily',title:'',startDate:'',endDate:'',remindAt:'08:00',assigneeId:'',assigneeName:'',task:'值日检查',location:'',time:'',weekly:[...Array(7)].map((_,i)=>({weekday:i+1,assigneeId:''})),busy:false},
  async refresh(){
    const [plans,people]=await Promise.all([api('duty/list'),api('duty/people')])
    this.setData({plans,people})
  },
  showForm(){this.setData({form:true})},
  hideForm(){this.setData({form:false,busy:false})},
  choose(e){const k=e.currentTarget.dataset.k,v=e.currentTarget.dataset.v??e.detail?.value;this.setData({[k]:v})},
  input(e){this.setData({[e.currentTarget.dataset.k]:e.detail.value})},
  person(e){const p=this.data.people[Number(e.detail.value)];if(p)this.setData({assigneeId:p.id,assigneeName:p.name})},
  weeklyPerson(e){const i=Number(e.currentTarget.dataset.i),weekly=this.data.weekly.slice();weekly[i]={...weekly[i],assigneeId:this.data.people[Number(e.detail.value)]?.id||'',assigneeName:this.data.people[Number(e.detail.value)]?.name||''};this.setData({weekly})},
  async submit(){
    if(this.data.busy)return
    const d=this.data
    if(!d.title||!d.startDate||!d.endDate)return tip('请填写值日表名称和日期')
    if(d.cycle==='daily'&&!d.assigneeId)return tip('请选择值日员工')
    if(d.cycle==='weekly'&&!d.weekly.some(x=>x.assigneeId))return tip('请至少安排一天值日')
    this.setData({busy:true})
    try{
      await api('duty/create',{title:d.title,cycle:d.cycle,startDate:d.startDate,endDate:d.endDate,remindAt:d.remindAt,assigneeId:d.assigneeId,task:d.task,location:d.location,time:d.time,weekly:d.weekly.map(x=>({...x,task:d.task,location:d.location,time:d.time}))})
      tip('值日表已发布');this.setData({form:false});await this.refresh()
    }catch(e){tip(e)}finally{this.setData({busy:false})}
  },
  open(e){const p=this.data.plans[Number(e.currentTarget.dataset.i)];if(p)wx.navigateTo({url:'/modules/duty/detail/index?id='+p.entries[0]?.id})},
})
