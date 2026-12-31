const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')

test('培训播放器按需加载视频，避免长课进入页面就预加载',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../web/training.js'),'utf8')
  assert.match(source,/preload="none"/)
  assert.match(source,/data-src="\/study\/\$\{pad\(n\)\}\.mp4"/)
  assert.match(source,/const loadMovie=\(\)=>/)
  assert.match(source,/actions\.playMovie=\(\)=>loadMovie\(\)\.then/)
  assert.doesNotMatch(source,/preload="\$\{Number\(c\.sec\)>=900\?'auto':'metadata'\}"/)
})

test('小程序培训视频使用带授权票据的流式地址',()=>{
  const api=fs.readFileSync(path.join(__dirname,'../miniprogram/api.js'),'utf8')
  const page=fs.readFileSync(path.join(__dirname,'../miniprogram/modules/training/index/index.js'),'utf8')
  assert.match(api,/function trainingVideo\(file,mediaToken\)/)
  assert.match(api,/\?access='\+encodeURIComponent\(mediaToken\)/)
  assert.match(page,/trainingVideo\(pad\(c\.n\)\+'\.mp4',this\.data\.school\.mediaToken\)/)
})
