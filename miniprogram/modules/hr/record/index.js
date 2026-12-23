const {api,page,tip}=require('../../../api')
const urls=['https://zxgk.court.gov.cn/','https://wenshu.court.gov.cn/','https://rmfygg.court.gov.cn/','https://www.creditchina.gov.cn/']
page({
 data:{record:null,o:null,mode:'',c:0,date:'',result:-1,outcome:0,finding:-1,busy:false},
 async refresh(){
  const h=await api('hr/dashboard')
  const record=h.records.find(r=>r.id===this.query.id)
  if(!record){this.setData({record:null});throw Error('未找到核验记录')}
  this.setData({record,o:h.options,today:h.today,date:h.today,mode:'',c:0,result:-1,outcome:0,finding:-1})
 },
 show(e){this.setData({mode:e.currentTarget.dataset.mode})},
 change(e){
  const key=e.currentTarget.dataset.field
  this.setData({[key]:key==='date'?e.detail.value:Number(e.detail.value)})
 },
 copy(){wx.setClipboardData({data:urls[this.data.c]})},
 async submit(e){
   const {mode,record,o,c,date,result,outcome,finding,busy}=this.data
   if(busy||!mode)return
   const values=e.detail.value
   const b={id:record.id,version:record.version,agree:!!(values.agree&&values.agree.length),note:values.note}
   if(mode==='official')Object.assign(b,{channel:o.channels[c],date,result:o.results[result],ref:values.ref})
   else Object.assign(b,{outcome:o.outcomes[outcome],finding:o.findings[finding]})
   this.setData({busy:true})
   try{await api('hr/'+mode,b);await this.retry();tip('已保存')}
   catch(err){tip(err)}finally{this.setData({busy:false})}
 }
})
