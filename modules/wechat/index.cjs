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
    release:{version:'2.0.0',status:'已上传体验版',packageSize:'210 KB',updatedAt:'刚刚同步'},
    design:{name:'吐槽大会',version:'第一版',status:'已同步',summary:'员工可以对全员、老板或指定同事表达意见，支持实名或匿名发布，并可进行匿名评论。',features:['全员 / 老板 / 指定人下拉选择','实名发布、匿名发布','实名评论、匿名评论','老板打赏与口令领取','消息中心与微信订阅提醒']},
    notifications,
    checks:[
      {name:'体验版代码',status:'已上传',note:'微信开发者工具上传成功，当前体验包可扫码查看。'},
      {name:'吐槽大会设计',status:'已同步',note:'员工端、小程序消息中心和后台管理已接入。'},
      {name:'口令红包',status:'演示流程',note:'当前为金额记录和一次性口令领取，不发放真实微信零钱红包。'}
    ]
  }
}
module.exports={handle}
