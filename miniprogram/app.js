const api=require('./api')
App({
  onHide(){this.hiddenAt=Date.now()},
  onShow(){
    if(this.hiddenAt&&Date.now()-this.hiddenAt>15*60*1000)api.clear()
  }
})
