Page({
  data:{url:'',error:false},
  onLoad({ticket}){
    if(!/^[a-f0-9]{48}$/.test(ticket||''))return this.setData({error:true})
    this.setData({url:'https://yg.payymf.com/wechat/service?pair='+ticket})
  },
  problem(){this.setData({error:true})},
  back(){wx.navigateBack()}
})
