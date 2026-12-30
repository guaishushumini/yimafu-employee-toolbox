const test=require('node:test')
const assert=require('node:assert/strict')
const feedback=require('../modules/feedback/index.cjs')

const users=[
  {id:'root',name:'总管理员',role:'admin'},
  {id:'manager',name:'部门管理员',role:'manager'},
  {id:'hr',name:'人事管理员',role:'hr'},
  {id:'author',name:'匿名员工',role:'employee'},
  {id:'viewer',name:'普通员工',role:'employee'}
]
const context=()=>({users,changed:false})

test('只有最高管理员可以看到匿名反馈作者',()=>{
  const state={feedback:feedback.seed()}
  const ctx=context()
  const created=feedback.handle(state,users[3],'create',{
    audienceType:'all',category:'建议',authorMode:'anonymous',content:'匿名建议'
  },ctx)
  for(const user of [users[1],users[2],users[3],users[4]]){
    const row=feedback.handle(state,user,'list',{},ctx).find(x=>x.id===created.id)
    assert.equal(row.authorName,'匿名',user.role)
    assert(!('authorId' in row),user.role)
  }
  const admin=feedback.handle(state,users[0],'list',{},ctx).find(x=>x.id===created.id)
  assert.equal(admin.authorName,'匿名员工')
  assert.equal(admin.authorId,'author')
})

test('匿名评论也只向最高管理员显示真实作者',()=>{
  const state={feedback:feedback.seed()}
  const ctx=context()
  const created=feedback.handle(state,users[3],'create',{
    audienceType:'all',category:'建议',authorMode:'real',content:'实名反馈'
  },ctx)
  feedback.handle(state,users[3],'comment',{id:created.id,content:'匿名补充',authorMode:'anonymous'},ctx)
  const managerDetail=feedback.handle(state,users[1],'detail',{id:created.id},ctx)
  assert.equal(managerDetail.comments[0].authorName,'匿名')
  assert(!('authorId' in managerDetail.comments[0]))
  const adminDetail=feedback.handle(state,users[0],'detail',{id:created.id},ctx)
  assert.equal(adminDetail.comments[0].authorName,'匿名员工')
  assert.equal(adminDetail.comments[0].authorId,'author')
})
