'use strict'
// 只在服务端加载。身份、组织和成员必须来自网站已经验证的会话与通讯录。
const {DatabaseSync}=require('node:sqlite')
const {handle}=require('./calls.cjs')
const {ensure}=require('./support.cjs')

function createService(file){
  ensure(typeof file==='string' && file.length>0,'需要指定数据库位置')
  const db=new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS xwk_calls (
      seq INTEGER PRIMARY KEY, tenant TEXT NOT NULL, id TEXT UNIQUE NOT NULL,
      sender TEXT NOT NULL, recipient TEXT NOT NULL, sent INTEGER NOT NULL,
      ack TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS xwk_sender ON xwk_calls(tenant,sender,seq);
    CREATE INDEX IF NOT EXISTS xwk_recipient ON xwk_calls(tenant,recipient,seq);
    CREATE INDEX IF NOT EXISTS xwk_unread ON xwk_calls(tenant,recipient,ack,seq);
    CREATE INDEX IF NOT EXISTS xwk_order ON xwk_calls(tenant,seq);`)
  const q={
    pending:db.prepare("SELECT payload FROM xwk_calls WHERE tenant=? AND recipient=? AND ack='' ORDER BY seq LIMIT 1"),
    count:db.prepare("SELECT count(*) AS n FROM xwk_calls WHERE tenant=? AND recipient=? AND ack=''"),
    list:db.prepare("SELECT payload FROM xwk_calls WHERE tenant=? AND (sender=? OR recipient=?) ORDER BY seq DESC LIMIT 100"),
    read:db.prepare('SELECT payload FROM xwk_calls WHERE tenant=? AND recipient=? AND id=?'),
    update:db.prepare('UPDATE xwk_calls SET ack=?, payload=? WHERE tenant=? AND recipient=? AND id=?'),
    recent:db.prepare('SELECT payload FROM xwk_calls WHERE tenant=? AND sender=? AND sent>? ORDER BY seq DESC LIMIT 10'),
    add:db.prepare('INSERT INTO xwk_calls(tenant,id,sender,recipient,sent,payload) VALUES(?,?,?,?,?,?)'),
    prune:db.prepare('DELETE FROM xwk_calls WHERE tenant=? AND seq<=(SELECT seq FROM xwk_calls WHERE tenant=? ORDER BY seq DESC LIMIT 1 OFFSET 10000)')
  }
  function run(session,op,body={}){
    const {tenantId:tenant,userId:id,users}=session||{}
    const valid=v=>typeof v==='string' && v.trim() && v.length<=128
    ensure(valid(tenant)&&valid(id)&&Array.isArray(users),'请先登录',401)
    ensure(body&&typeof body==='object'&&!Array.isArray(body),'参数格式错误')
    const roster=users.filter(u=>u&&u.tenantId===tenant&&valid(u.id)&&valid(u.name))
    ensure(new Set(roster.map(u=>u.id)).size===roster.length,'成员标识重复',403)
    const user=roster.find(u=>u.id===id)
    ensure(user&&!user.disabled&&!user.agencyId&&['employee','manager','hr','admin'].includes(user.role),'无权访问此功能',403)
    const ctx={users:roster,changed:false}
    const write=op==='call'||op==='read'
    if(write)db.exec('BEGIN IMMEDIATE')
    else if(op==='pending')db.exec('BEGIN')
    try{
      let rows=[]
      if(op==='pending')rows=q.pending.all(tenant,id)
      if(op==='list')rows=q.list.all(tenant,id,id)
      if(op==='read'){
        ensure(valid(body.id),'请选择有效记录')
        rows=q.read.all(tenant,id,body.id)
      }
      if(op==='call')rows=q.recent.all(tenant,id,Date.now()-60000)
      const calls=rows.map(row=>JSON.parse(row.payload))
      const result=handle({wukong:{calls}},user,op,body,ctx)
      if(op==='pending'&&result.next)result.count=q.count.get(tenant,id).n
      if(op==='call'&&ctx.changed){
        q.add.run(tenant,result.id,id,result.targetUserId,result.sentAt,JSON.stringify(result))
        q.prune.run(tenant,tenant)
      }
      if(op==='read'&&ctx.changed)q.update.run(result.readAt,JSON.stringify(calls[0]),tenant,id,body.id)
      if(write||op==='pending')db.exec('COMMIT')
      return result
    }catch(e){
      if(db.isTransaction)db.exec('ROLLBACK')
      throw e
    }
  }
  return {run,close:()=>db.close()}
}
module.exports={createService}
