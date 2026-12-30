'use strict'
// 面板仅消费宿主视图。选中、取消与换人均以宿主回传为准，不写档案或推断持有。
;(()=>{
  const bridge=window.draftPanel
  const $=id=>document.getElementById(id)
  const paths=$('paths'),tools=document.querySelectorAll('header button')
  const text=s=>typeof s==='string'?s.trim():''
  const count=n=>Number.isSafeInteger(n)&&n>0
  const join=parts=>parts.filter(Boolean).join(' · ')
  let token=null,hero='',selected='',prior=''
  function add(parent,tag,cls,value){
    const node=document.createElement(tag)
    node.className=cls
    if(value)node.textContent=value
    parent.append(node)
    return node
  }
  function stats(v){
    $('hero').textContent=hero
    $('hero').classList.toggle('long',hero.length>6)
    $('sample').textContent=join([text(v.band),count(v.games)?v.games.toLocaleString('zh-CN')+' 局':'暂无样本'])
    const rank=$('rank')
    rank.textContent=count(v.rank)?'#'+v.rank:'—'
    if(count(v.rank)&&count(v.total))add(rank,'small','','/ '+v.total)
    $('rate').textContent=Number.isFinite(v.rate)&&v.rate>=0&&v.rate<=100?v.rate.toFixed(1)+'%':'—'
    const source=join([text(v.version),text(v.date)])
    $('source').textContent=source?'样本 '+source:''
  }
  function option(parent,row){
    const picked=row.id===selected
    const button=add(parent,'button','path')
    button.type='button'
    button.dataset.a='choose'
    button.dataset.id=row.id
    button.setAttribute('aria-pressed',String(picked))
    const head=add(button,'span','pathHead')
    add(head,'span','pathName',text(row.name))
    if(text(row.evidence))add(head,'span','proof',text(row.evidence))
    add(head,'span','action',picked?'已选 · 取消':selected?'改选':'选用')
    if(Array.isArray(row.terms)){
      const line=add(button,'span','terms')
      for(const t of row.terms){
        if(!text(t?.value))continue
        const cls=['pkCard','pkGear','pkFree'].includes(t.cls)?' '+t.cls:''
        const term=add(line,'span','term'+cls)
        if(text(t.label))add(term,'small','',t.label)
        term.append(text(t.value))
      }
      if(!line.childElementCount)line.remove()
    }
    if(text(row.tip)){
      add(button,'span','tip',text(row.tip))
      button.title=text(row.tip)
    }
    return button
  }
  function notice(value){
    $('message').hidden=!value
    $('message').textContent=value
  }
  function view(data){
    const v=data||{}
    const next=v.state==='ready'?text(v.hero):''
    const rows=next&&Array.isArray(v.paths)?v.paths.filter(r=>text(r?.id)&&text(r.name)):[]
    const active=rows.some(r=>r.id===v.selected)?v.selected:''
    const changed=hero!==next
    // 同英雄新增、撤下或重排个人路线后，旧滚动量可能恰好切掉新首行的选用按钮。
    const reset=changed||paths.childElementCount!==rows.length||rows.some((r,i)=>paths.children[i].dataset.id!==r.id)
    const focused=!changed&&paths.contains(document.activeElement)?document.activeElement.dataset.id:''
    const top=reset?0:paths.scrollTop
    const move=reset||active!==selected
    token=v.token??null
    for(const button of tools)button.disabled=token===null
    hero=next
    selected=active
    $('stats').hidden=!hero
    const tier=hero&&['T0','T1','T2','T3'].includes(v.tier)?v.tier:''
    $('tier').hidden=!tier
    $('tier').textContent=tier
    $('tier').dataset.tier=tier
    $('scope').hidden=!hero
    if(hero)stats(v)
    else for(const id of ['hero','sample','rank','rate','source'])$(id).textContent=''
    $('choice').textContent=selected?'已选 · 可改选':'预选流派'
    $('choice').classList.toggle('picked',!!selected)
    const message=text(v.message)
    $('hint').textContent=!hero?'仅适用国服 26.24 常规海斗':
      selected&&!message?'匹配后进局沿用':rows.length?'可随时改选':''
    notice(rows.length?message:'')
    paths.hidden=!rows.length
    $('empty').hidden=!!rows.length
    $('state').textContent=rows.length?'':hero?'暂无可选流派':v.state==='waiting'?'等待本人英雄':'暂未识别到本人英雄'
    $('explain').textContent=rows.length?'':message||(hero?'可回主窗查看流派资料。':'读到本人英雄后，胜率与流派会自动更新。')
    // 跟随轮询可只更新令牌。内容不变时复用按钮，避免中断一次正在进行的点击或键盘浏览。
    const key=JSON.stringify([hero,selected,rows,token===null])
    if(key===prior)return
    prior=key
    const fragment=document.createDocumentFragment()
    let current,restore
    for(const row of rows){
      const button=option(fragment,row)
      button.disabled=token===null
      if(row.id===selected)current=button
      if(row.id===focused)restore=button
    }
    paths.replaceChildren(fragment)
    paths.scrollTop=top
    restore?.focus({preventScroll:true})
    // 只把行首操作带到视野内。整行可能比窗口更高，滚到卡尾会把取消按钮推走。
    const anchor=move&&current?current:restore
    anchor?.querySelector('.action').scrollIntoView({block:'nearest'})
  }
  async function act(action,id=''){
    if(token===null)return
    const sent=token
    try{await bridge.act({token:sent,action,id})}
    catch{if(sent===token)notice('操作未送达，请重试或回主窗。')}
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('button[data-a]')
    if(button&&!button.disabled&&button.isConnected)act(button.dataset.a,button.dataset.id)
  })
  paths.addEventListener('focusin',event=>{
    if(event.target.matches('.path:focus-visible'))event.target.querySelector('.action').scrollIntoView({block:'nearest'})
  })
  document.addEventListener('keydown',event=>{
    if(event.repeat&&['Enter',' ','Escape'].includes(event.key))return event.preventDefault()
    if(event.key==='Escape'){event.preventDefault();act('hide');return}
    const row=event.target.closest?.('.path')
    if(!row||event.altKey||event.ctrlKey||event.metaKey)return
    const next={ArrowDown:row.nextElementSibling,ArrowUp:row.previousElementSibling,
      Home:paths.firstElementChild,End:paths.lastElementChild}[event.key]
    if(next){event.preventDefault();next.focus({preventScroll:true})}
  })
  for(const button of tools)button.disabled=true
  if(bridge?.onView&&bridge?.act)bridge.onView(view)
  else view({state:'unknown',message:'选人助手未连接，请从海斗镜主窗开启跟随。'})
})()
