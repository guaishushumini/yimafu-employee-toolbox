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
    release:{version:'2.1.40',status:'已上传微信开发者工具，待提交审核',packageSize:'2.0 MB',updatedAt:'2026-12-31 11:10'},
    design:{name:'消息提醒与培训加载修复',version:'2.1.40',status:'已同步',summary:'登录前主动勾选隐私政策，培训中心提供稳定目录加载和网络异常提示，消息中心接入微信提醒。',features:['主动勾选用户服务协议','主动勾选隐私政策','培训目录异常降级展示','课程页面加载提示','消息中心保存全员提醒','小悟空右下紧凑悬浮球']},
    notifications,
    checks:[
      {name:'体验版代码',status:'已上传，待提交审核',note:'2.1.40 已上传微信开发者工具，吐槽大会默认显示未读消息，打开反馈后标记已读，易码付作业端支持置顶跳转。'},
      {name:'小悟空右下角陪伴',status:'已同步',note:'网页端、移动端和小程序端的右下浮层位置已统一。'},
      {name:'口令红包',status:'演示流程',note:'当前为金额记录和一次性口令领取，不发放真实微信零钱红包。'}
    ]
  }
}
module.exports={handle}
