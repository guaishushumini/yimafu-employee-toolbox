const api=require('./api')
App({
  onHide(){this.hiddenAt=Date.now()},
  onShow(){
    // The server-backed token is stored for 30 days. Returning to the app
    // should reuse that session instead of forcing a fresh login after 15 min.
    this.hiddenAt=0
  }
})
