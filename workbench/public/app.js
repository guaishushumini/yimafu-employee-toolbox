let state = null
let selected = null
const $ = s => document.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const pad = n => String(n).padStart(2, '0')
const toast = (msg, good = false) => { const el = $('#toast'); el.textContent = msg; el.className = 'show'; el.style.background = good ? '#16794d' : '#193a63'; setTimeout(() => el.className = '', 3600) }
const fmt = bytes => bytes ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : '缺失'
const duration = sec => `${Math.floor(sec / 3600)}小时${String(Math.floor(sec % 3600 / 60)).padStart(2,'0')}分`

async function api(path, options = {}) {
  const res = await fetch(path, { headers: {'Content-Type':'application/json'}, ...options })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `请求失败 ${res.status}`)
  return data
}

async function load() {
  state = await api('/api/state')
  $('#count').textContent = state.catalog.courses.length
  $('#groups').textContent = state.catalog.groups.length
  $('#duration').textContent = duration(state.catalog.courses.reduce((a,c) => a + Number(c.sec || 0), 0))
  $('#resources').textContent = `${state.catalog.exams?.length || 0} / ${state.catalog.files?.length || 0}`
  $('#preflightStatus').textContent = state.preflight?.ok ? '通过' : '有问题'
  $('#preflightStatus').title = state.preflight?.ok ? '可以同步' : (state.preflight?.errors || []).join('；')
  $('#autoSync').checked = Boolean(state.settings.autoSync)
  renderList()
  if (selected) {
    const found = state.catalog.courses.find(c => c.n === selected.n)
    if (found) { selected = found; renderEditor() }
  }
}

function renderList() {
  const q = ($('#search').value || '').trim().toLowerCase()
  const box = $('#courses')
  box.innerHTML = state.catalog.courses.filter(c => `${c.n} ${c.title} ${c.variant} ${c.changeNote} ${state.catalog.groups[c.g] || ''}`.toLowerCase().includes(q)).map(c => `<button class="course ${selected?.n === c.n ? 'active' : ''}" data-n="${c.n}"><div class="title"><span>${pad(c.n)}　${esc(c.title)}</span><span class="badge">${esc(c.length || '')}</span></div><small>${esc(state.catalog.groups[c.g] || '未分类')} · ${esc(c.variant || '')} · ${esc(c.version || '1.0.0')} · ${c.publishStatus === 'published' ? '已发布' : c.publishStatus === 'draft' ? '草稿' : '已归档'}</small></button>`).join('') || '<div class="empty">没有匹配课程</div>'
  box.querySelectorAll('.course').forEach(btn => btn.onclick = () => { selected = state.catalog.courses.find(c => c.n === Number(btn.dataset.n)); renderList(); renderEditor() })
}

function renderEditor() {
  const c = selected
  if (!c) { $('#editor').innerHTML = '<div class="empty">从左侧选择课程，或新增一节课程</div>'; return }
  const topics = (c.topics || []).map(([s,t]) => `${s}|${t}`).join('\n')
  const isLast = c.n === Math.max(...state.catalog.courses.map(x => x.n))
  $('#editor').innerHTML = `<h2>${pad(c.n)}　${esc(c.title)}</h2><p class="sub">${esc(c.variant || '')}</p>
    <div class="grid">
      <label class="field">课程编号<input name="n" value="${c.n}" ${c.n ? 'readonly' : ''}></label>
      <label class="field">专题<select name="g">${state.catalog.groups.map((g,i) => `<option value="${i}" ${i === c.g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <label class="field">课程标题<input name="title" value="${esc(c.title)}"></label>
      <label class="field">课程版本<input name="variant" value="${esc(c.variant || '')}"></label>
      <label class="field">内容版本号<input name="version" value="${esc(c.version || '1.0.0')}" placeholder="例如 2.0.0"></label>
      <label class="field">更新时间<input name="updatedAt" type="date" value="${esc(c.updatedAt || '')}"></label>
      <label class="field">发布状态<select name="publishStatus"><option value="published" ${c.publishStatus === 'published' ? 'selected' : ''}>已发布</option><option value="draft" ${c.publishStatus === 'draft' ? 'selected' : ''}>草稿</option><option value="archived" ${c.publishStatus === 'archived' ? 'selected' : ''}>已归档</option></select></label>
      <label class="field">活动开始<input name="activeFrom" type="date" value="${esc(c.activeFrom || '')}"></label>
      <label class="field">活动结束<input name="activeUntil" type="date" value="${esc(c.activeUntil || '')}"></label>
      <label class="field">时长（秒）<input name="sec" type="number" min="1" value="${Number(c.sec || 60)}"></label>
      <label class="field">显示时长<input name="length" value="${esc(c.length || '')}" placeholder="05:01"></label>
      <label class="field full">课程简介<textarea name="summary">${esc(c.summary || '')}</textarea></label>
      <label class="field full">课后练习<textarea name="task">${esc(c.task || '')}</textarea></label>
      <label class="field full">更新说明<textarea name="changeNote" placeholder="写清本次更新了什么">${esc(c.changeNote || '')}</textarea></label>
      <label class="field full">课程片段<span class="hint">每行格式为 秒|片段标题</span><textarea name="topics">${esc(topics)}</textarea></label>
    </div>
    <div class="section"><h3>媒体文件</h3><div class="grid">
      <label class="filebox">视频文件<span class="hint">当前 ${fmt(state.files[`${c.n}.mp4`])}</span><input id="video" type="file" accept="video/mp4,video/*">${state.files[`${c.n}.mp4`] ? '<button type="button" class="danger clear-asset" data-kind="video">删除当前视频</button>' : ''}</label>
      <label class="filebox">封面图片<span class="hint">当前 ${fmt(state.files[`${c.n}.jpg`])}</span><input id="cover" type="file" accept="image/jpeg,image/png">${state.files[`${c.n}.jpg`] ? '<button type="button" class="danger clear-asset" data-kind="cover">删除当前封面</button>' : ''}</label>
    </div></div>
    <div class="actions"><div><button class="primary" id="save">保存本地</button><button id="saveUpload">保存并上传文件</button></div>${isLast && c.n > 1 ? '<button class="danger" id="delete">删除最后一节</button>' : ''}</div>
    <p class="hint">本地保存会更新工作台目录。开启“保存后自动同步”后，工作台会把变更文件分片传到正式站并校验哈希。</p>`
  $('#save').onclick = () => save(false)
  $('#saveUpload').onclick = () => save(true)
  $('#delete')?.addEventListener('click', removeLast)
  $('#editor').querySelectorAll('.clear-asset').forEach(button => button.onclick = () => clearAsset(button.dataset.kind))
}

function formCourse() {
  const fields = [...$('#editor').querySelectorAll('input[name],select[name],textarea[name]')]
  const data = Object.fromEntries(fields.map(x => [x.name, x.value]))
  data.g = Number(data.g); data.n = Number(data.n); data.sec = Number(data.sec)
  return data
}

async function fileBase64(file) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',').pop()); r.onerror = reject; r.readAsDataURL(file) })
}

async function save(withFiles) {
  try {
    selected = (await api('/api/course', {method:'POST', body:JSON.stringify(formCourse())})).course
    if (withFiles) {
      for (const [id, kind] of [['video','video'],['cover','cover']]) {
        const file = $('#' + id).files[0]
        if (file) { toast(`正在上传${kind === 'video' ? '视频' : '封面'}…`); await api('/api/asset', {method:'POST', body:JSON.stringify({n:selected.n,kind,base64:await fileBase64(file)})}) }
      }
    }
    await load()
    const check = await runPreflight(false)
    const savedMessage = withFiles ? '本地内容已保存并写入媒体文件' : '本地课程已保存'
    toast(check.ok ? savedMessage : `${savedMessage}，检查未通过：${check.errors.join('；')}`, check.ok)
    if ($('#autoSync').checked && check.ok) await doSync()
  } catch (e) { toast(e.message) }
}

async function removeLast() {
  if (!confirm('确定删除最后一节课程及其视频、封面吗？')) return
  try { await api('/api/course/' + selected.n, {method:'DELETE'}); selected = null; await load(); toast('最后一节课程已删除', true) }
  catch (e) { toast(e.message) }
}

async function clearAsset(kind) {
  const label = kind === 'video' ? '视频' : '封面'
  if (!confirm(`确定删除这节课的${label}文件吗？`)) return
  try {
    await api(`/api/asset/${selected.n}/${kind}`, {method:'DELETE'})
    await load(); toast(`当前${label}已删除`, true)
    if ($('#autoSync').checked) await doSync()
  } catch (e) { toast(e.message) }
}

async function doSync() {
  $('#lastSync').textContent = '同步中'
  try { const result = await api('/api/sync', {method:'POST'}); $('#lastSync').textContent = result.ok ? '已同步' : '待检查'; const message = result.stage === 'preflight' ? `${result.message}：${(result.errors || []).join('；')}` : result.message; toast(result.ok ? '服务器同步完成' : message, result.ok) }
  catch (e) { $('#lastSync').textContent = '失败'; toast(e.message) }
}

async function runPreflight(show = true) {
  const result = await api('/api/preflight')
  $('#preflightStatus').textContent = result.ok ? '通过' : '有问题'
  $('#preflightStatus').title = result.ok ? '可以同步' : (result.errors || []).join('；')
  if (show) toast(result.ok ? '内容检查通过' : `检查未通过：${(result.errors || []).join('；')}`, result.ok)
  return result
}

$('#refresh').onclick = () => load().catch(e => toast(e.message))
$('#search').oninput = renderList
$('#preflight').onclick = () => runPreflight(true).catch(e => toast(e.message))
$('#package').onclick = async () => { try { const r = await api('/api/sync', {method:'POST'}); const message = r.stage === 'preflight' ? `${r.message}：${(r.errors || []).join('；')}` : (r.packagePath ? `同步包已生成：${r.packagePath}` : r.message); toast(message, r.ok) } catch (e) { toast(e.message) } }
$('#sync').onclick = doSync
$('#autoSync').onchange = async e => { try { await api('/api/settings', {method:'POST', body:JSON.stringify({autoSync:e.target.checked})}); toast(e.target.checked ? '已开启保存后自动同步' : '已关闭自动同步', true) } catch (err) { toast(err.message) } }
$('#add').onclick = () => { selected = {n:Math.max(0,...state.catalog.courses.map(c=>c.n))+1,g:state.catalog.groups.length-1,title:'新课程',variant:'本地工作台版',version:'1.0.0',updatedAt:new Date().toISOString().slice(0,10),changeNote:'',publishStatus:'published',activeFrom:'',activeUntil:'',sec:60,length:'01:00',summary:'',task:'',topics:[],portrait:false}; renderList(); renderEditor() }
load().catch(e => toast(e.message))
