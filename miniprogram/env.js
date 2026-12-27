// Replaced by a production-only module when packaging for WeChat.
const device=wx.getDeviceInfo?wx.getDeviceInfo():wx.getSystemInfoSync()
const isIDE=device.platform==='devtools'&&wx.getAccountInfoSync().miniProgram.envVersion==='develop'
const local=isIDE&&wx.getStorageSync('env')!=='live'
const base=local?'http://127.0.0.1:8788':'https://yg.payymf.com'
function demoLogin(id){return {demoUser:id||wx.getStorageSync('demoUser')||'member'}}
function remember(data){wx.setStorageSync('demoUser',data.demoUser)}
module.exports={local,isIDE,base,demoLogin,remember}
