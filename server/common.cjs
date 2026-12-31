const {randomUUID} = require('node:crypto')
function ensure(ok, msg, status=400) {
  if (!ok) throw Object.assign(new Error(msg), {status})
}
function field(value, limit=100, optional=false) {
  const s = typeof value === 'string' ? value.trim() : ''
  ensure((optional || s) && s.length<=limit, '请完整填写信息，并检查文字长度')
  ensure(!/\d{15,}/.test(s.replace(/[\s-]/g,'')), '请移除证件号、账号等长号码')
  return s
}
function pick(value, options) {
  ensure(options.includes(value),'请选择有效选项')
  return value
}
function find(rows,id) {
  const row=rows.find(x=>x.id===id)
  ensure(row,'记录不存在或已移除',404)
  return row
}
function allow(ok) {ensure(ok,'无权访问此功能',403)}
function hasEmployeeFeatures(user){
  return ['admin','manager','hr','employee'].includes(user.role)||
    (user.role==='agent'&&!!user.agencyId&&user.employeeFeatures===true)
}
module.exports={ensure,field,pick,find,allow,hasEmployeeFeatures,uid:randomUUID}
