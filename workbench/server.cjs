const http = require('node:http')
const https = require('node:https')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const fsp = fs.promises
const path = require('node:path')
const { spawn } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const PUBLIC = path.join(__dirname, 'public')
const TRAINING = path.join(ROOT, '.private', 'training')
const CATALOG = path.join(TRAINING, 'catalog.json')
const BUILD = path.join(ROOT, '.private', 'build')
const STATE_FILE = path.join(ROOT, '.private', 'workbench.json')
const PORT = Number(process.env.TRAINING_WORKBENCH_PORT || 8790)
const REMOTE = process.env.TRAINING_WORKBENCH_SERVER || 'https://yg.payymf.com'
const MAX_BODY = 80 * 1024 * 1024
const SYNC_CHUNK = 5 * 1024 * 1024
const DESKTOP_DIR = process.env.YMF_WORKBENCH_DESKTOP_DIR || path.join(os.homedir(), 'Desktop')
const DESKTOP_PACKAGE = path.join(DESKTOP_DIR, '易码付工作台-培训更新包.zip')

function json(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': 'http://127.0.0.1:' + PORT,
  })
  res.end(body)
}

function text(res, status, value, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(value)
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw Object.assign(new Error('文件太大，单次上传上限 80MB'), { status: 413 })
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function readJson(req) {
  const body = await readBody(req)
  try { return JSON.parse(body.toString('utf8') || '{}') }
  catch { throw Object.assign(new Error('请求内容不是有效 JSON'), { status: 400 }) }
}

async function readCatalog() {
  return JSON.parse(await fsp.readFile(CATALOG, 'utf8'))
}

async function writeCatalog(catalog) {
  const tmp = CATALOG + '.tmp-' + process.pid
  await fsp.writeFile(tmp, JSON.stringify(catalog, null, 2) + '\n')
  await fsp.rename(tmp, CATALOG)
}

function courseNumber(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > 99) throw Object.assign(new Error('课程编号必须是 1 到 99 的整数'), { status: 400 })
  return n
}

function cleanText(value, max, fallback = '') {
  const out = String(value ?? '').trim()
  if (out.length > max) throw Object.assign(new Error('字段内容过长'), { status: 400 })
  return out || fallback
}

function today() { return new Date().toISOString().slice(0, 10) }

function validateCatalog(catalog) {
  const errors = []
  const seen = new Set()
  const groups = Array.isArray(catalog.groups) ? catalog.groups : []
  for (const course of catalog.courses || []) {
    if (seen.has(course.n)) errors.push(`课程 ${course.n} 编号重复`)
    seen.add(course.n)
    if (!groups[course.g]) errors.push(`课程 ${course.n} 的专题不存在`)
    if (!course.title) errors.push(`课程 ${course.n} 缺少标题`)
    if (!Number.isFinite(Number(course.sec)) || Number(course.sec) <= 0) errors.push(`课程 ${course.n} 时长无效`)
    if (!/^\d{2}:\d{2}$/.test(course.length || '')) errors.push(`课程 ${course.n} 显示时长格式无效`)
    if (!course.version) errors.push(`课程 ${course.n} 缺少版本`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(course.updatedAt || '')) errors.push(`课程 ${course.n} 缺少更新时间`)
    if (!course.changeNote) errors.push(`课程 ${course.n} 缺少更新说明`)
    if (!['published', 'draft', 'archived'].includes(course.publishStatus)) errors.push(`课程 ${course.n} 发布状态无效`)
    for (const field of ['activeFrom', 'activeUntil']) if (course[field] && !/^\d{4}-\d{2}-\d{2}$/.test(course[field])) errors.push(`课程 ${course.n} ${field === 'activeFrom' ? '开始日期' : '结束日期'}格式无效`)
    if (course.activeFrom && course.activeUntil && course.activeFrom > course.activeUntil) errors.push(`课程 ${course.n} 有效期范围无效`)
    if (groups[course.g]?.includes('月度活动') && (!course.activeFrom || !course.activeUntil)) errors.push(`月度活动课程 ${course.n} 缺少有效期`)
    const video = path.join(TRAINING, `${String(course.n).padStart(2, '0')}.mp4`)
    const cover = path.join(TRAINING, `${String(course.n).padStart(2, '0')}.jpg`)
    if (!fs.existsSync(video)) errors.push(`课程 ${course.n} 缺少视频`)
    if (!fs.existsSync(cover)) errors.push(`课程 ${course.n} 缺少封面`)
    if (Array.isArray(course.topics)) {
      let last = -1
      for (const [seconds] of course.topics) {
        if (Number(seconds) < 0 || Number(seconds) > Number(course.sec)) errors.push(`课程 ${course.n} 片段时间超出视频范围`)
        if (Number(seconds) < last) errors.push(`课程 ${course.n} 片段时间未按顺序排列`)
        last = Number(seconds)
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

function normalizeTopics(value) {
  if (Array.isArray(value)) return value.map(item => [Number(item[0]) || 0, cleanText(item[1], 100)]).filter(item => item[1])
  return String(value || '').split(/\r?\n/).map(line => {
    const [seconds, ...title] = line.split('|')
    return [Number(seconds) || 0, title.join('|').trim()]
  }).filter(item => item[1])
}

function normalizeCourse(input, existing, n) {
  const course = existing ? { ...existing } : { n, g: 0, topics: [] }
  course.n = n
  course.g = Number.isInteger(Number(input.g)) ? Number(input.g) : Number(course.g || 0)
  course.title = cleanText(input.title, 120, course.title || '新课程')
  course.variant = cleanText(input.variant, 160, course.variant || '本地工作台版')
  course.sec = Math.max(1, Math.round(Number(input.sec || course.sec || 60)))
  course.length = cleanText(input.length, 20, `${String(Math.floor(course.sec / 60)).padStart(2, '0')}:${String(course.sec % 60).padStart(2, '0')}`)
  course.summary = cleanText(input.summary, 500, course.summary || '')
  course.task = cleanText(input.task, 500, course.task || '')
  course.topics = normalizeTopics(input.topics ?? course.topics)
  course.portrait = Boolean(input.portrait ?? course.portrait)
  course.version = cleanText(input.version, 40, course.version || '1.0.0')
  course.updatedAt = cleanText(input.updatedAt, 10, course.updatedAt || today())
  course.changeNote = cleanText(input.changeNote, 300, course.changeNote || '培训内容已确认')
  course.publishStatus = ['published', 'draft', 'archived'].includes(input.publishStatus) ? input.publishStatus : (course.publishStatus || 'published')
  course.activeFrom = cleanText(input.activeFrom, 10, course.activeFrom || '')
  course.activeUntil = cleanText(input.activeUntil, 10, course.activeUntil || '')
  return course
}

async function state() {
  const catalog = await readCatalog()
  const files = {}
  for (const course of catalog.courses) {
    for (const suffix of ['mp4', 'jpg']) {
      const file = path.join(TRAINING, `${String(course.n).padStart(2, '0')}.${suffix}`)
      try { files[`${course.n}.${suffix}`] = (await fsp.stat(file)).size }
      catch { files[`${course.n}.${suffix}`] = 0 }
    }
  }
  let settings = { autoSync: true }
  try { settings = { ...settings, ...JSON.parse(await fsp.readFile(STATE_FILE, 'utf8')) } }
  catch {}
  return { catalog, files, settings, preflight: validateCatalog(catalog), server: 'https://yg.payymf.com', trainingDir: TRAINING }
}

async function uploadAsset(body) {
  const n = courseNumber(body.n)
  const kind = body.kind === 'video' ? 'mp4' : body.kind === 'cover' ? 'jpg' : ''
  if (!kind) throw Object.assign(new Error('文件类型只能是 video 或 cover'), { status: 400 })
  if (typeof body.base64 !== 'string' || body.base64.length < 20) throw Object.assign(new Error('未收到文件内容'), { status: 400 })
  const data = Buffer.from(body.base64, 'base64')
  if (!data.length) throw Object.assign(new Error('文件内容为空'), { status: 400 })
  const target = path.join(TRAINING, `${String(n).padStart(2, '0')}.${kind}`)
  await fsp.writeFile(target, data)
  return { file: path.basename(target), bytes: data.length }
}

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: ROOT, env: process.env, ...options })
    let stdout = '', stderr = ''
    child.stdout?.on('data', x => { stdout += x })
    child.stderr?.on('data', x => { stderr += x })
    child.on('close', code => resolve({ code, stdout, stderr }))
  })
}

async function sha256(file) {
  const hash = crypto.createHash('sha256')
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function syncToken() {
  try {
    const config = JSON.parse(await fsp.readFile(path.join(ROOT, '.private', 'build', 'login.json'), 'utf8'))
    const seed = config.trainingSyncToken || config.users?.find(user => user.tokenHash)?.tokenHash
    return seed ? crypto.createHmac('sha256', String(seed)).update('employee-box-training-sync-v1').digest('hex') : ''
  } catch { return '' }
}

function remoteRequest(target, options, bodyStream = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(target, options, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    if (bodyStream) {
      bodyStream.on('error', reject)
      bodyStream.pipe(req)
    } else req.end()
  })
}

async function remoteStatus(token) {
  const target = new URL('/internal/training-sync/status', REMOTE)
  const result = await remoteRequest(target, { method: 'GET', headers: { Authorization: `Bearer ${token}` } })
  if (result.status < 200 || result.status >= 300) throw new Error(`线上接收端不可用（${result.status}）`)
  try { return JSON.parse(result.body) }
  catch { throw new Error('线上接收端返回了无效状态') }
}

async function uploadRemoteChunk(file, name, token, digest, start, end, total) {
  const target = new URL(`/internal/training-sync/${encodeURIComponent(name)}`, REMOTE)
  const result = await remoteRequest(target, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'X-Training-Sync-Digest': digest,
    },
  }, fs.createReadStream(file, { start, end }))
  if (result.status < 200 || result.status >= 300) throw new Error(`${name} 上传失败（${result.status}）${result.body.slice(0, 160)}`)
}

async function uploadRemoteFile(name, token) {
  const file = path.join(TRAINING, name)
  const total = (await fsp.stat(file)).size
  const digest = await sha256(file)
  for (let start = 0; start < total; start += SYNC_CHUNK) {
    const end = Math.min(total - 1, start + SYNC_CHUNK - 1)
    await uploadRemoteChunk(file, name, token, digest, start, end, total)
  }
  return { name, bytes: total, sha256: digest }
}

async function mapLimit(items, limit, worker) {
  const output = []
  let next = 0
  async function consume() {
    while (true) {
      const index = next++
      if (index >= items.length) return
      output[index] = await worker(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, consume))
  return output
}

async function mirrorPackageToDesktop(packagePath) {
  try {
    await fsp.mkdir(DESKTOP_DIR, { recursive: true })
    await fsp.copyFile(packagePath, DESKTOP_PACKAGE)
    return { desktopPath: DESKTOP_PACKAGE, desktopError: '' }
  } catch (error) {
    return { desktopPath: '', desktopError: error.message || '无法复制到桌面' }
  }
}

async function sync() {
  await fsp.mkdir(BUILD, { recursive: true })
  const packagePath = path.join(BUILD, 'training-update.zip')
  const currentCatalog = await readCatalog()
  const check = validateCatalog(currentCatalog)
  if (!check.ok) return { ok: false, stage: 'preflight', packagePath, message: '同步前检查未通过', errors: check.errors }
  const fileNames = ['grading.json']
  for (const entry of await fsp.readdir(TRAINING)) {
    if (/^\d{2}\.(?:mp4|jpg)$/.test(entry) || /^doc\d+\.pdf$/.test(entry)) fileNames.push(entry)
  }
  fileNames.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  fileNames.push('catalog.json')
  const pack = await run('python3', ['-c', `from zipfile import ZipFile, ZIP_DEFLATED\nfrom pathlib import Path\nroot=Path('.private/training')\nout=Path('.private/build/training-update.zip')\nfiles=${JSON.stringify(fileNames)}\nwith ZipFile(out,'w',ZIP_DEFLATED) as z:\n    for name in files:\n        z.write(root/name, arcname=name)\nprint(out)`])
  if (pack.code !== 0) return { ok: false, stage: 'package', message: pack.stderr || '同步包生成失败' }
  const desktop = await mirrorPackageToDesktop(packagePath)
  const token = await syncToken()
  if (!token) return { ok: false, stage: 'transport', packagePath, ...desktop, message: desktop.desktopPath ? '本地缺少线上同步凭证，培训包已生成并下载到桌面。' : `本地缺少线上同步凭证，培训包已生成，但${desktop.desktopError}。` }
  try {
    const remote = await remoteStatus(token)
    const local = {}
    await mapLimit(fileNames, 4, async name => { local[name] = { bytes: (await fsp.stat(path.join(TRAINING, name))).size, sha256: await sha256(path.join(TRAINING, name)) } })
    const changed = fileNames.filter(name => remote.files?.[name]?.bytes !== local[name].bytes || remote.files?.[name]?.sha256 !== local[name].sha256)
    const beforeCatalog = changed.filter(name => name !== 'catalog.json')
    await mapLimit(beforeCatalog, 4, name => uploadRemoteFile(name, token))
    if (changed.includes('catalog.json')) await uploadRemoteFile('catalog.json', token)
    return { ok: true, packagePath, ...desktop, files: changed, remote: REMOTE, message: desktop.desktopPath ? '服务器同步完成，培训更新包已下载到桌面。' : `服务器同步完成，但${desktop.desktopError}。` }
  } catch (error) {
    return { ok: false, stage: 'transport', packagePath, ...desktop, message: desktop.desktopPath ? `${error.message || '线上同步失败'} 培训更新包已下载到桌面。` : `${error.message || '线上同步失败'} 培训包已生成，但${desktop.desktopError}。` }
  }
}

async function handle(req, res) {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
  try {
    if (req.method === 'GET' && url.pathname === '/api/state') return json(res, 200, await state())
    if (req.method === 'GET' && url.pathname === '/api/preflight') return json(res, 200, validateCatalog(await readCatalog()))
    if (req.method === 'POST' && url.pathname === '/api/course') {
      const body = await readJson(req)
      const catalog = await readCatalog()
      const n = courseNumber(body.n || Math.max(0, ...catalog.courses.map(c => c.n)) + 1)
      const index = catalog.courses.findIndex(c => c.n === n)
      const updated = normalizeCourse(body, index >= 0 ? catalog.courses[index] : null, n)
      if (index >= 0) catalog.courses[index] = updated
      else catalog.courses.push(updated)
      catalog.courses.sort((a, b) => a.n - b.n)
      await writeCatalog(catalog)
      return json(res, 200, { ok: true, course: updated })
    }
    if (req.method === 'POST' && url.pathname === '/api/asset') return json(res, 200, { ok: true, ...(await uploadAsset(await readJson(req))) })
    if (req.method === 'DELETE' && /^\/api\/asset\/\d+\/(video|cover)$/.test(url.pathname)) {
      const [, rawN, assetKind] = url.pathname.match(/^\/api\/asset\/(\d+)\/(video|cover)$/)
      const n = courseNumber(rawN)
      const suffix = assetKind === 'video' ? 'mp4' : 'jpg'
      const target = path.join(TRAINING, `${String(n).padStart(2, '0')}.${suffix}`)
      await fsp.rm(target, { force: true })
      return json(res, 200, { ok: true, file: path.basename(target) })
    }
    if (req.method === 'DELETE' && /^\/api\/course\/\d+$/.test(url.pathname)) {
      const n = courseNumber(url.pathname.split('/').pop())
      const catalog = await readCatalog()
      const max = Math.max(...catalog.courses.map(c => c.n))
      if (n !== max) throw Object.assign(new Error('为保护学习记录，本地工作台只允许删除最后一节课程'), { status: 409 })
      catalog.courses = catalog.courses.filter(c => c.n !== n)
      await writeCatalog(catalog)
      for (const suffix of ['mp4', 'jpg']) await fsp.rm(path.join(TRAINING, `${String(n).padStart(2, '0')}.${suffix}`), { force: true })
      return json(res, 200, { ok: true, deleted: n })
    }
    if (req.method === 'POST' && url.pathname === '/api/settings') {
      const body = await readJson(req)
      await fsp.writeFile(STATE_FILE, JSON.stringify({ autoSync: Boolean(body.autoSync) }, null, 2) + '\n')
      return json(res, 200, { ok: true })
    }
    if (req.method === 'POST' && url.pathname === '/api/sync') return json(res, 200, await sync())
    if (req.method === 'GET') {
      const relative = url.pathname === '/' ? '/index.html' : url.pathname
      const file = path.resolve(PUBLIC, '.' + relative)
      if (!file.startsWith(PUBLIC + path.sep)) return text(res, 403, 'Forbidden')
      const ext = path.extname(file)
      const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }
      return text(res, 200, await fsp.readFile(file), types[ext] || 'application/octet-stream')
    }
    return json(res, 404, { error: '未找到接口' })
  } catch (error) {
    return json(res, error.status || 500, { error: error.message || '工作台操作失败' })
  }
}

fs.mkdirSync(PUBLIC, { recursive: true })
http.createServer(handle).listen(PORT, '127.0.0.1', () => console.log(`培训内容工作台 http://127.0.0.1:${PORT}`))
