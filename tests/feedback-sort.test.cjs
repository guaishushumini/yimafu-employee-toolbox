const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const feedback=require('../modules/feedback/index.cjs')

const users=[
  {id:'admin',name:'管理员',role:'admin'},
  {id:'one',name:'员工一',role:'employee'},
  {id:'two',name:'员工二',role:'employee'},
  {id:'three',name:'员工三',role:'employee'}
]
const ctx=()=>({users,changed:false})
const create=(state,author,content)=>feedback.handle(state,author,'create',{audienceType:'all',category:'建议',authorMode:'real',content},ctx())

test('吐槽大会支持最新和最热排序',()=>{
  const state={feedback:feedback.seed()}
  const old=create(state,users[1],'旧反馈')
  const hot=create(state,users[2],'高热度反馈')
  const latest=create(state,users[3],'最新反馈')
  const byId=id=>state.feedback.items.find(x=>x.id===id)
  byId(old.id).createdAt='2026-12-01 09:00'
  byId(hot.id).createdAt='2026-12-02 09:00'
  byId(latest.id).createdAt='2026-12-03 09:00'
  byId(old.id).category='吐槽'
  byId(hot.id).category='建议'
  byId(latest.id).category='表扬'
  state.feedback.reactions.push({id:'r1',feedbackId:hot.id,userId:'one',createdAt:'2026-12-03 09:01'})
  state.feedback.reactions.push({id:'r2',feedbackId:hot.id,userId:'two',createdAt:'2026-12-03 09:02'})
  state.feedback.comments.push({id:'c1',feedbackId:hot.id,authorId:'one',authorMode:'real',content:'补充',createdAt:'2026-12-03 09:03',deletedAt:''})
  const latestRows=feedback.handle(state,users[1],'list',{sort:'latest'},ctx())
  assert.deepEqual(latestRows.map(x=>x.id),[latest.id,hot.id,old.id])
  const hotRows=feedback.handle(state,users[1],'list',{sort:'hot'},ctx())
  assert.equal(hotRows[0].id,hot.id)
  assert.equal(hotRows[0].reactions,2)
  assert.equal(hotRows[0].comments,1)
  const categoryRows=feedback.handle(state,users[1],'list',{category:'表扬'},ctx())
  assert.deepEqual(categoryRows.map(x=>x.id),[latest.id])
})

test('网页端和小程序端都提供最新最热入口',()=>{
  const web=fs.readFileSync(path.join(__dirname,'..','web/feedback.js'),'utf8')
  const mini=fs.readFileSync(path.join(__dirname,'..','miniprogram/modules/feedback/index/index.wxml'),'utf8')
  assert.match(web,/反馈.*最新/s)
  assert.match(web,/feedbackSort/)
  assert.match(web,/feedbackCategory/)
  assert.match(mini,/最新/)
  assert.match(mini,/最热/)
  assert.match(mini,/全部想法/)
  assert.match(mini,/表扬/)
  assert.match(fs.readFileSync(path.join(__dirname,'..','miniprogram/modules/feedback/index/index.js'),'utf8'),/k==='tab'\|\|k==='sort'\|\|k==='categoryFilter'/)
})
