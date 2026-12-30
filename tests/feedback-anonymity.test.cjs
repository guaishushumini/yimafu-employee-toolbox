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

test('发布反馈默认匿名并分配随机角色名',()=>{
  const state={feedback:feedback.seed()}
  const ctx=context()
  const created=feedback.handle(state,users[3],'create',{audienceType:'all',category:'建议',content:'默认匿名建议'},ctx)
  const stored=state.feedback.items[0]
  assert.equal(stored.authorMode,'anonymous')
  assert.ok(feedback.anonymousAliases.includes(stored.anonymousAlias))
  assert.ok(feedback.anonymousAliases.includes(created.authorName))
})

test('历史匿名内容读取时会补上随机角色名',()=>{
  const state={feedback:feedback.seed()}
  state.feedback.items.push({id:'legacy',authorId:'author',authorMode:'anonymous',audienceType:'all',targetUserId:'',category:'吐槽',content:'历史内容',status:'待查看',createdAt:'2026-01-01 10:00',deletedAt:''})
  const ctx=context()
  const row=feedback.handle(state,users[4],'list',{},ctx)[0]
  assert.ok(feedback.anonymousAliases.includes(row.authorName))
  assert.ok(state.feedback.items[0].anonymousAlias)
  assert.equal(ctx.changed,true)
})

test('只有最高管理员可以看到匿名反馈作者',()=>{
  const state={feedback:feedback.seed()}
  const ctx=context()
  const created=feedback.handle(state,users[3],'create',{
    audienceType:'all',category:'建议',authorMode:'anonymous',content:'匿名建议'
  },ctx)
  for(const user of [users[1],users[2],users[3],users[4]]){
    const row=feedback.handle(state,user,'list',{},ctx).find(x=>x.id===created.id)
    assert.ok(feedback.anonymousAliases.includes(row.authorName),user.role)
    assert(!('authorId' in row),user.role)
    assert(!('authorMode' in row),user.role)
    assert(!('anonymousAlias' in row),user.role)
  }
  const admin=feedback.handle(state,users[0],'list',{},ctx).find(x=>x.id===created.id)
  assert.equal(admin.authorName,'匿名员工')
  assert.equal(admin.authorId,'author')
  assert.equal(admin.authorMode,'anonymous')
  assert.ok(feedback.anonymousAliases.includes(admin.anonymousAlias))
})

test('匿名评论也只向最高管理员显示真实作者',()=>{
  const state={feedback:feedback.seed()}
  const ctx=context()
  const created=feedback.handle(state,users[3],'create',{
    audienceType:'all',category:'建议',authorMode:'real',content:'实名反馈'
  },ctx)
  feedback.handle(state,users[3],'comment',{id:created.id,content:'匿名补充',authorMode:'anonymous'},ctx)
  const managerDetail=feedback.handle(state,users[1],'detail',{id:created.id},ctx)
  assert.ok(feedback.anonymousAliases.includes(managerDetail.comments[0].authorName))
  assert(!('authorId' in managerDetail.comments[0]))
  assert(!('authorMode' in managerDetail.comments[0]))
  assert(!('anonymousAlias' in managerDetail.comments[0]))
  const adminDetail=feedback.handle(state,users[0],'detail',{id:created.id},ctx)
  assert.equal(adminDetail.comments[0].authorName,'匿名员工')
  assert.equal(adminDetail.comments[0].authorId,'author')
  assert.equal(adminDetail.comments[0].authorMode,'anonymous')
  assert.ok(feedback.anonymousAliases.includes(adminDetail.comments[0].anonymousAlias))
})
