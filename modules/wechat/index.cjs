const {allow}=require('../../server/common.cjs')
function handle(state,user,op,b={},ctx={}){
  allow(['status','bind','subscribe'].includes(op))
  // 管理员仍可在系统管理中查看并恢复被隐藏的上架应用。
  // 应用显示开关只影响上架入口。消息中心的绑定和授权不能因为入口隐藏而中断。
  allow(!state.disabled.includes('wechat')||user.role==='admin'||['status','bind','subscribe'].includes(op))
  if(op==='bind')return ctx.wechat.bind(state,user,b,ctx)
  if(op==='subscribe')return ctx.wechat.subscribe(state,user,b,ctx)
  const notifications=ctx.wechat?.status(state,user)||{enabled:false,bound:false,templates:[],channel:'微信服务通知'}
  return {
    projectName:'易码付百宝箱',
    appId:'wx63fe1c1eb7c9eb4d',
    release:{version:'2.1.10',status:'已上传体验版',packageSize:'1.9 MB',updatedAt:'2026-12-29 09:40'},
    design:{name:'小悟空右下角陪伴',version:'2.1.10',status:'已同步',summary:'网页端、移动端和小程序端统一保持在右下安全区，随页面滚动做小幅位移，并避开底部导航。',features:['网页端右下浮层','移动端右下安全区','小程序 onPageScroll 跟随','滚动后保持可见','小悟空聊天与每日话术']},
    notifications,
    checks:[
      {name:'体验版代码',status:'已上传',note:'微信开发者工具已上传 2.1.10，当前体验包可扫码查看。'},
      {name:'小悟空右下角陪伴',status:'已同步',note:'网页端、移动端和小程序端的右下浮层位置已统一。'},
      {name:'口令红包',status:'演示流程',note:'当前为金额记录和一次性口令领取，不发放真实微信零钱红包。'}
    ]
  }
}
module.exports={handle}
