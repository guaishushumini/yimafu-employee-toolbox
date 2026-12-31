import {esc,icon,roleName as roles} from './ui.js'

export const pickerMarkup=`<div class="people-picker">
  <label class="people-search">${icon('Search',18)}<input type="search" autocomplete="off" aria-label="搜索人员" placeholder="搜索姓名、编号或登录账号"></label>
  <div class="people-title"><strong data-count aria-live="polite"></strong><small>点击姓名移除</small></div>
  <div class="people-picked"></div>
  <div class="people-title"><strong>可添加人员</strong><small data-matches aria-live="polite"></small></div>
  <div class="people-options"></div>
</div>`

export function bindPeoplePicker(dialog,people,ids){
  const root=dialog.querySelector('.people-picker')
  const input=root.querySelector('input')
  const peopleById=new Map(people.map(p=>[p.id,p]))
  const selected=new Set(ids.filter(id=>peopleById.has(id)))
  const results=root.querySelector('.people-options')
  const picked=root.querySelector('.people-picked')
  const identity=p=>[roles[p.role],p.no,p.username!==p.no?p.username:''].filter(Boolean).join(' · ')
  const normalize=s=>s.toLowerCase().replace(/\s+/g,'')
  function render(){
    const query=normalize(input.value)
    const available=people.filter(p=>!selected.has(p.id)&&[p.name,p.no,p.username,roles[p.role]].some(x=>x&&normalize(String(x)).includes(query)))
    root.querySelector('[data-count]').textContent='已选 '+selected.size+' 人'
    root.querySelector('[data-matches]').textContent=available.length+' 人'
    picked.innerHTML=[...selected].map(id=>{
      const p=peopleById.get(id)
      return `<button type="button" title="${esc(identity(p))}" aria-label="移除 ${esc(p.name)} ${esc(identity(p))}" data-remove="${esc(id)}">${esc(p.name)}${icon('X',14)}</button>`
    }).join('')||'<small>可从下方添加多人</small>'
    results.innerHTML=available.map(p=>`<button type="button" data-pick="${esc(p.id)}">
      <span class="people-avatar">${esc([...p.name].slice(-1).join(''))}</span>
      <span class="people-name"><b>${esc(p.name)}</b><small>${esc(identity(p))}</small></span>
      <span class="people-add">${icon('Plus',14)} 添加</span></button>`).join('')||
      '<div class="people-none">'+(query?'没有匹配的人员，请换个关键词':'暂无可添加人员')+'</div>'
  }
  input.addEventListener('input',()=>{render();results.scrollTop=0})
  input.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.isComposing)return
    e.preventDefault()
    const options=results.querySelectorAll('[data-pick]')
    if(input.value.trim()&&options.length===1)options[0].click()
  })
  root.addEventListener('click',e=>{
    const b=e.target.closest('[data-pick],[data-remove]')
    if(!b)return
    if(b.dataset.pick){selected.add(b.dataset.pick);input.value='';results.scrollTop=0}
    else selected.delete(b.dataset.remove)
    render()
    input.focus({preventScroll:true})
  })
  render()
  input.focus({preventScroll:true})
  return ()=>[...selected]
}
