const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')

test('网页端和小程序端相册支持一次选择多张照片',()=>{
  const web=read('web/album.js')
  const mini=read('miniprogram/modules/album/index/index.js')
  const wxml=read('miniprogram/modules/album/index/index.wxml')
  assert.match(web,/type="file"[^>]*multiple/)
  assert.match(web,/const files=\[\.\.\.\(form\.querySelector\('input\[type=file\]'\)\?\.files\|\|\[\]\)\]/)
  assert.match(web,/for\(let i=0;i<files\.length;i\+\+\)/)
  assert.match(mini,/chooseImage\(\{count:9/)
  assert.match(mini,/for\(let index=0;index<files\.length;index\+\+\)/)
  assert.match(wxml,/批量上传照片/)
})
