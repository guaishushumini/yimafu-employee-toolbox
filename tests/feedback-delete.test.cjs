const test=require('node:test')
const assert=require('node:assert/strict')
const feedback=require('../modules/feedback/index.cjs')

const users=[
  {id:'root',name:'总后台',role:'admin'},
  {id:'manager',name:'部门管理员',role:'manager'},
  {id:'manager2',name:'另一位管理员',role:'manager'},
  {id:'employee',name:'员工',role:'employee'}
]
const context=()=>({users,changed:false})
const create=(author,ctx)=>feedback.handle({feedback:feedback.seed()},author,'create',{audienceType:'all',category:'建议',authorMode:'real',content:'测试反馈'},ctx)

test('普通管理员只能删除自己发布的反馈，总后台管理员可删除全部反馈',()=>{
  const state={feedback:feedback.seed()}
  const created=create(users[1],{users,changed:false})
  state.feedback.items.push(created)
  assert.throws(()=>feedback.handle(state,users[2],'delete',{id:created.id},context()),error=>error.status===403)
  feedback.handle(state,users[1],'delete',{id:created.id},context())
  assert.ok(state.feedback.items[0].deletedAt)

  const other=create(users[2],{users,changed:false})
  state.feedback.items.push(other)
  feedback.handle(state,users[0],'delete',{id:other.id},context())
  assert.ok(state.feedback.items.find(x=>x.id===other.id).deletedAt)
})

test('删除反馈会同步隐藏评论、支持和举报记录',()=>{
  const state={feedback:feedback.seed()}
  const ctx={users,changed:false}
  const created=create(users[1],ctx)
  state.feedback.items.push(created)
  state.feedback.comments.push({id:'c',feedbackId:created.id,deletedAt:''})
  state.feedback.reactions.push({id:'r',feedbackId:created.id,deletedAt:''})
  state.feedback.reports.push({id:'p',feedbackId:created.id,deletedAt:''})
  feedback.handle(state,users[1],'delete',{id:created.id},ctx)
  for(const rows of [state.feedback.comments,state.feedback.reactions,state.feedback.reports])assert.ok(rows[0].deletedAt)
})
