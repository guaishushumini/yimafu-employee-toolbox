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
    release:{version:'2.1.26',status:'审核已通过，待正式发布',packageSize:'1.9 MB',updatedAt:'2026-12-30 14:48'},
    design:{name:'小悟空右下角陪伴',version:'2.1.26',status:'已同步',summary:'网页端、移动端和小程序端统一使用右下角紧凑立体悬浮球，避免全局按钮样式把入口拉成横条。',features:['网页端右下紧凑悬浮球','移动端右下安全区','小程序固定右下角','横条样式已修复','小悟空聊天与每日话术']},
    notifications,
    checks:[
      {name:'体验版代码',status:'审核已通过',note:'微信开发者工具已上传 2.1.26，公众平台审核已通过，等待正式发布。'},
      {name:'小悟空右下角陪伴',status:'已同步',note:'网页端、移动端和小程序端的右下浮层位置已统一。'},
      {name:'口令红包',status:'演示流程',note:'当前为金额记录和一次性口令领取，不发放真实微信零钱红包。'}
    ]
  }
}
module.exports={handle}
