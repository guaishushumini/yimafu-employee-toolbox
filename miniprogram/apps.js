const {tip}=require('./api')
const built={
  hr:{icon:'ShieldCheck'},
  verify:{icon:'ScanSearch',summary:'查看门店核验、设备状态和会员到访'},
  launch:{icon:'Boxes',summary:'跟踪支付宝小程序审核与上架进度'},
  wechat:{icon:'Boxes',summary:'查看微信体验版、上架版本和最新设计同步状态'},
  training:{icon:'BookOpen',summary:'课程学习、视频进度、学习资料与考试入口'},
  feedback:{icon:'MessageSquare',summary:'向全员、老板或指定同事表达建议与反馈'},
  duty:{icon:'ClipboardCheck',summary:'发布每日和每周值日安排，提醒对应员工'},
  appeals:{icon:'FileText',summary:'提交机器账单申诉，负责人回复并跟进'},
  work:{icon:'ClipboardCheck',summary:'进入易码付作业端处理日常作业'}
}
const logoClass={feedback:'feedback',hr:'hr',launch:'launch',wechat:'wechat',verify:'verify',training:'training',duty:'duty',work:'work'}
function apps(home){
  const result=home.catalog.map(m=>{
    const info=m.native&&built[m.id]
    return {id:m.id,name:m.name,summary:info&&info.summary||m.summary,
      icon:'/assets/'+(info?info.icon:m.native?'Boxes':'BookOpen')+'.png',
      logo:logoClass[m.id]||'custom',
      url:m.native?m.route:'/pages/module/index?id='+encodeURIComponent(m.id),
      appId:m.appId||'',path:m.path||'',envVersion:m.envVersion||'release',pinned:!!m.pinned}
  })
  return result
}
function open(e){
  const m=this.data.catalog.find(x=>x.id===e.currentTarget.dataset.id)
  if(!m)return
  if(m.appId){
    // Omitting path lets the target mini program use its own configured
    // startup page. Passing '/' can land on a blank root route instead of its
    // home page.
    const envVersion=m.envVersion||'release'
    const options={
      appId:m.appId,
      envVersion,
      success:res=>console.info('[mini-jump] success',{appId:m.appId,envVersion,path:m.path||'(default)',errMsg:res?.errMsg||'ok'}),
      fail:err=>{
        const errMsg=String(err?.errMsg||'未知错误').replace(/wx[0-9a-f]{16}/ig,'wx********').slice(0,160)
        console.warn('[mini-jump] fail',{appId:m.appId,envVersion,path:m.path||'(default)',errMsg})
        tip('暂时无法打开易码付作业端，请稍后重试')
      },
      complete:res=>console.info('[mini-jump] complete',{appId:m.appId,envVersion,path:m.path||'(default)',errMsg:res?.errMsg||'completed'})
    }
    if(m.path)options.path=m.path
    return wx.navigateToMiniProgram(options)
  }
  wx.navigateTo({url:m.url,fail:()=>tip('请更新小程序后再试')})
}
module.exports={apps,open}
