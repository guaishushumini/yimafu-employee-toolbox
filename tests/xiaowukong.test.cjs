const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const content=require('../miniprogram/xiaowukong-content.js')

test('小悟空内容库至少一千条并按周轮换',()=>{
  assert.equal(content.resonance.length,1008)
  assert.equal(new Set(content.resonance).size,1008)
  assert.equal(content.weeklyAt(new Date('2026-12-28T00:00:00Z')).length,7)
  assert.notDeepEqual(content.weeklyAt(new Date('2026-12-28T00:00:00Z')),content.weeklyAt(new Date('2027-01-04T00:00:00Z')))
})

test('漂浮话术每十分钟切换并接入网页和小程序',()=>{
  const start=new Date('2026-12-28T00:00:00Z')
  assert.notEqual(content.floatingAt(start),content.floatingAt(new Date(start.getTime()+10*60*1000)))
  const web=fs.readFileSync('web/app.js','utf8')
  const mini=fs.readFileSync('miniprogram/pages/home/index.js','utf8')
  assert.match(web,/xiaowukong-content\.js/)
  assert.match(web,/Date\.now\(\)\/600000/)
  assert.match(mini,/wukongFloating/)
  assert.match(mini,/floatingAt\(now\)/)
})
