'use strict'
// electron tests/experience-catalog-scenes.cjs <输出目录>
// 在隔离的现有主窗 dialog 中验证列表和概率。从主控库读原始行，不调用用户设备上的存档或实际事件。
const assert=require('node:assert/strict')
const testDialog=require('./experience-browser.cjs')
const {compile}=require('../tools/build-catalog.cjs')
const {simulate}=require('../app/build-probability.js')
const {shows,cards}=require('../data/mechanics.json')
const pack=compile()
for(const file of ['engine','session','build-calculations','build-runtime'])require('../app/'+file+'.js')
const legacy=require('../app/paths.js'),B=HexBuildMatch
const runtime=HexBuildRuntime.create(legacy,pack)
const inputs=pack.builds.map(source=>{
  const s={...Match.blank(),hero:source.hero,pathId:B.idOf(source)}
  runtime.prefer({favorites:[source.id]})
  const row=runtime.paths.evaluate(HEX_DATA,s).rows.find(r=>r.uid===source.id)
  const isolated=['invalid','review'].includes(source.status)
  assert.equal(!row,isolated,source.id)
  return {source,isolated,row:row||B.evaluate(source,s,B.evidence(HEX_DATA,s),runtime.current(s.hero))}
})
const item=id=>pack.builds.find(row=>row.id===id)
const special=[item('h22-ashe'),item('h412-lantern'),item('h8-steel-ap'),item('h85-medic'),item('h234-possession')]
assert.ok(special.every(Boolean))
const cases={
  favorite:{rows:special,total:special.length,activeId:special[0].id,favorites:[special[1].id],hero:'艾希'},
  review:{rows:special.slice(2),total:3,activeId:special[2].id,hero:'弗拉基米尔'},
  empty:{rows:[],total:0},
  personal:{rows:[{id:'u-sample',hero:'烈娜塔 · 戈拉斯克',status:'custom',name:'长'.repeat(28),
    summary:'含符号的个人笔记 <img src=x onerror=bad> '+'X'.repeat(63),gear:['凛冬之临','兰顿之兆'],
    gearChoices:[{item:'凛冬之临',any:['狂徒铠甲']}]}],total:1},
  history:{rows:[{...special[2],status:'invalid',popularity:'仅保留供查阅。'}],total:1}
}
const pool=Array.from('abcdefgh',name=>({name,rarity:'silver'}))
const turn={rarity:'silver'},gold={rarity:'gold'},prism={rarity:'prismatic'}
const basic={cards:pool,groups:[['a']],shows,rounds:[{...turn,redraw:1}]}
const goal=[['大法师'],['终极唤醒','终极循环往复']]
const simulations={
  initial:simulate(basic),
  missed:simulate({...basic,seen:['b','c','d']}),
  held:simulate({...basic,owned:['a']}),
  short:simulate({...basic,cards:pool.slice(0,5),rounds:[turn]}),
  guaranteed:simulate({...basic,cards:pool.slice(0,5),groups:[['a','b','c']],rounds:[turn]}),
  upgrade:simulate({cards,shows,show:'command-line',groups:goal,rounds:[{...gold,refresh:1,upgrade:true},{...prism,redraw:1}]}),
  four:simulate({cards,shows,show:'maestro',groups:goal,rounds:[{...prism,refresh:2},prism]}),
  five:simulate({cards,shows,show:'kda',extra:true,groups:[...goal,['巨像的勇气'],['歌利亚巨人'],['高压锅']],
    rounds:[turn,gold,prism,gold,prism]}),
  empty:null
}
function storeFixtures(data){
  // 仅当前隔离页面可见，减少每次变更 DPR 时的重复传输。
  window.experienceRows=data
  return data.length
}
function inspectAll(){
  const host=document.getElementById('xpTarget'),inside=document.getElementById('inside')
  const failures=[]
  const flag=(ok,id,why)=>{if(!ok&&failures.length<6)failures.push([id,why])}
  let pages=0,entries=0,details=0,readonly=0
  function geometry(id){
    const rect=inside.getBoundingClientRect()
    flag(inside.scrollWidth<=inside.clientWidth+1,id,'滚动区超宽')
    for(const el of host.querySelectorAll('*')){
      const b=el.getBoundingClientRect()
      if(!b.width||!b.height)continue
      flag(b.left>=rect.left-1&&b.right<=rect.right+1&&el.scrollWidth<=el.clientWidth+1,
        id,el.tagName+'.'+el.className+' 超宽 '+(el.scrollWidth-el.clientWidth))
    }
  }
  for(let start=0;start<window.experienceRows.length;start+=12){
    const group=window.experienceRows.slice(start,start+12)
    const rows=group.map(r=>r.source)
    const activeId=rows[0].id,favorites=rows.filter((_,i)=>i%2).map(r=>r.id)
    const list=HexExperienceCatalog.render(host,{rows,activeId,favorites,hero:rows[0].hero,total:window.experienceRows.length})
    const nodes=Array.from(list.querySelectorAll('article'))
    flag(nodes.length===rows.length,activeId,'本页行数')
    for(const [i,node] of nodes.entries()){
      const {source:r,isolated}=group[i]
      const buttons=Array.from(node.querySelectorAll('button'))
      flag(buttons.map(b=>b.dataset.a).join(' ')==='buildSee buildStarRaw buildCloneRaw',r.id,'按钮协议')
      flag(buttons.every(b=>b.dataset.v===r.id&&b.type==='button'&&b.getAttribute('aria-label').includes(r.name)),r.id,'稳定 ID')
      flag(buttons[1].getAttribute('aria-pressed')===String(favorites.includes(r.id)),r.id,'收藏')
      const text=node.innerText
      flag(text.includes(r.hero)&&text.includes(r.name)&&text.includes(HexBuildMatch.labels[r.status]),r.id,'名称或证据')
      flag(text.includes('仅查阅')===isolated,r.id,'状态隔离')
      flag(text.includes('本局关注')===(i===0&&!isolated),r.id,'当前行')
      flag(buttons.every(b=>b.getBoundingClientRect().height>=30),r.id,'操作过小')
      entries++
    }
    geometry(activeId)
    for(const [i,node] of nodes.entries()){
      node.querySelector('details').open=true
      const r=rows[i]
      if(r.sample)flag(node.innerText.includes(r.order.slice(0,3).join(r.sample.ordered?' → ':'、')),r.id,'三件套')
    }
    geometry(activeId)
    pages++
  }
  for(const {source:r,isolated,row} of window.experienceRows){
    host.innerHTML=HexExperience.detail(row,{open:true,manual:!isolated,active:!isolated})
    const el=host.querySelector('details.xpPath')
    flag(el?.open&&el.querySelector('.xpHead')?.textContent.includes(r.name),r.id,'详情')
    const buttons=Array.from(host.querySelectorAll('button'))
    if(isolated){
      flag(!buttons.length,r.id,'只读操作')
      readonly++
    }else{
      flag(!!buttons.length&&buttons.every(b=>b.dataset.v===row.id),r.id,'兼容 ID')
      flag(el.querySelector('[data-a="buildStar"]')?.getAttribute('aria-pressed')==='true',r.id,'详情收藏')
    }
    for(const d of el.querySelectorAll('details'))d.open=true
    geometry(r.id)
    details++
  }
  host.replaceChildren()
  return {pages,entries,details,readonly,failures}
}
function show(kind,data){
  const host=document.getElementById('xpTarget')
  document.querySelector('#dialog h2').textContent=kind==='catalog'?'流派图鉴':'强化目标试算'
  const panel=kind==='catalog'?HexExperienceCatalog.render(host,data):HexExperienceOdds.render(host,data)
  const inside=document.getElementById('inside')
  inside.scrollTop=0
  const first=panel.querySelector('article .xpCatalogActions,.xpOddsRefresh')
  const within=!first||first.getBoundingClientRect().bottom<=inside.getBoundingClientRect().bottom+1
  return {text:panel.innerText,within,actions:panel.querySelectorAll('[data-a]').length,
    selected:panel.contains(document.activeElement),meters:panel.querySelectorAll('meter').length}
}
function expand(){
  const root=document.getElementById('xpTarget')
  for(const details of root.querySelectorAll('details'))details.open=true
  return root.innerText
}
function reset(){
  const host=document.getElementById('xpTarget')
  host.replaceChildren()
  document.getElementById('inside').scrollTop=0
}

async function keyboard({run,key,check}){
  await run(reset)
  const input=cases.favorite
  await run(show,'catalog',input)
  await run(()=>{
    const host=document.getElementById('xpTarget')
    host.querySelector('summary').focus()
    host.addEventListener('click',e=>{
      e.preventDefault()
      e.stopPropagation()
      const {a,v}=e.target.dataset
      host.dataset.mockAction=a+' '+v
    },{once:true})
  })
  await key('Tab')
  assert.equal(await run(()=>document.activeElement.dataset.a),'buildSee')
  await key('Tab')
  assert.equal(await run(()=>document.activeElement.dataset.a),'buildStarRaw')
  await key('Space')
  assert.equal(await run(()=>document.getElementById('xpTarget').dataset.mockAction),'buildStarRaw '+input.rows[0].id)
  await run(show,'catalog',{...input,favorites:[input.rows[0].id]})
  assert.ok(await run(()=>document.activeElement.getAttribute('aria-pressed')==='true'&&document.activeElement.matches(':focus-visible')))
  await key('Tab')
  assert.equal(await run(()=>document.activeElement.dataset.a),'buildCloneRaw')
  await key('Tab',true)
  await run(show,'catalog',{...input,rows:input.rows.slice(1),total:input.rows.length-1})
  assert.deepEqual(await run(()=>[document.activeElement.dataset.a,document.activeElement.dataset.v]),['buildStarRaw',input.rows[1].id])
  await run(show,'catalog',cases.empty)
  assert.ok(await run(()=>document.activeElement.classList.contains('xpCatalogHead')))
  await run(reset)
  // 操作页底时保留同一条目的展开状态与可见焦点。外部表单焦点交还宿主。
  const continuity=await run(()=>{
    const host=document.getElementById('xpTarget')
    const rows=window.experienceRows.slice(0,12).map(v=>v.source)
    const render=favorites=>HexExperienceCatalog.render(host,{rows,total:rows.length,favorites})
    const last=render([]).querySelector('article:last-child')
    last.querySelector('details').open=true
    last.querySelector('[data-a="buildStarRaw"]').focus()
    const panel=render([rows[11].id])
    const region=document.getElementById('inside').getBoundingClientRect()
    const active=document.activeElement
    const rect=active.getBoundingClientRect()
    const focus=active.dataset.v===rows[11].id&&active.getAttribute('aria-pressed')==='true'
    const open=panel.querySelector('article:last-child details').open
    const outside=document.querySelector('#dialog .modalTitle button')
    outside.focus()
    render([])
    return {focus,open,visible:rect.top>=region.top-1&&rect.bottom<=region.bottom+1,outside:document.activeElement===outside}
  })
  assert.deepEqual(continuity,{focus:true,open:true,visible:true,outside:true})
  await run(reset)
  await run(show,'odds',simulations.initial)
  await run(()=>document.querySelector('#xpTarget summary').focus())
  await key('Enter')
  assert.ok(await run(()=>document.querySelector('#xpTarget details').open))
  const updated=await run(show,'odds',simulations.missed)
  assert.ok(updated.selected&&updated.text.includes(simulations.missed.assumptions))
  await key('Space')
  assert.ok(await run(()=>!document.querySelector('#xpTarget details').open))
  await run(show,'odds',null)
  assert.ok(await run(()=>document.activeElement.classList.contains('xpOdds')))
  await check('空试算焦点')
  await run(reset)
}
testDialog('流派图鉴',['build-match.js','experience-paths.js','experience-paths.css',
  'experience-catalog.js','experience-catalog.css','experience-odds.js','experience-odds.css'],
async(driver)=>{
  const {run,resize,capture,check,sizes,densities}=driver
  const records=[]
  assert.equal(await run(storeFixtures,inputs),inputs.length)
  for(const scale of densities)for(const [w,h] of sizes){
    await resize(w,h,scale)
    const all=await run(inspectAll)
    assert.deepEqual(all.failures,[],JSON.stringify({w,h,scale,errors:all.failures}))
    assert.equal(all.entries,inputs.length)
    assert.equal(all.details,inputs.length)
    assert.equal(all.readonly,inputs.filter(r=>r.isolated).length)
    records.push({id:'all',w,h,scale,...all})
    for(const [id,input] of Object.entries(cases)){
      await run(reset)
      const info=await run(show,'catalog',input)
      assert.equal(info.selected,false)
      assert.equal(info.actions,input.rows.length*3)
      if(id==='favorite')assert.ok(info.within,'首条按钮需在首屏')
      if(id==='history'||id==='review')assert.doesNotMatch(info.text,/本局关注/)
      if(id==='personal')assert.match(info.text,/<img/)
      const closed=await check('图鉴 '+id)
      if(scale===1&&w===396||scale===1&&w===760&&id==='favorite'||scale===2&&w===454&&id==='review')
        await capture('catalog-'+id+'-'+w)
      const expanded=await run(expand)
      if(id==='favorite')assert.ok(expanded.includes(input.rows[0].popularity))
      const opened=await check('图鉴展开 '+id)
      if(scale===1&&w===454&&id==='favorite')await capture('catalog-samples')
      records.push({w,h,scale,id:'catalog-'+id,closed,opened})
    }
    for(const [id,input] of Object.entries(simulations)){
      await run(reset)
      const info=await run(show,'odds',input)
      assert.equal(info.actions,0)
      assert.equal(info.selected,false)
      if(!input)assert.match(info.text,/暂无试算/)
      else{
        assert.equal(info.meters,input.perGroup.length)
        assert.ok(info.within,'首屏需同时显示单刷与整排 '+id)
      }
      if(id==='held')assert.match(info.text,/0%[\s\S]*100%/)
      if(id==='guaranteed')assert.match(info.text,/不适用/)
      if(id==='missed')assert.match(info.text,/已见 3 张未中[\s\S]*首排命中基准/)
      const closed=await check('试算 '+id)
      if(scale===1&&(w===396&&['missed','guaranteed','held','upgrade'].includes(id)||
        w===454&&['initial','four','short'].includes(id))||scale===2&&w===454&&id==='upgrade')
        await capture('odds-'+id+'-'+w)
      const expanded=await run(expand)
      if(input)assert.ok(expanded.includes(input.assumptions))
      const opened=await check('试算展开 '+id)
      if(scale===1&&w===454&&id==='five'){
        await run(()=>{const d=document.getElementById('inside');d.scrollTop=d.scrollHeight})
        await capture('odds-five-bottom')
      }
      records.push({w,h,scale,id:'odds-'+id,closed,opened})
    }
    await keyboard(driver)
    records.push({w,h,scale,id:'keyboard'})
  }
  await run(show,'odds',{...simulations.initial,assumptions:'<img src=x onerror=bad>'})
  assert.match(await run(expand),/<img/)
  await check('纯文本假设')
  return records
})
