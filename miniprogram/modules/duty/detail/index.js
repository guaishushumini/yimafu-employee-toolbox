const {page,api,tip}=require('../../../api')
page({
  data:{record:null,busy:false},
  async refresh(){this.setData({record:await api('duty/detail',{id:this.query.id})})},
  async complete(){if(this.data.busy)return;this.setData({busy:true});try{await api('duty/complete',{id:this.data.record.entry.id});tip('已标记完成');await this.refresh()}catch(e){tip(e)}finally{this.setData({busy:false})}}
})
