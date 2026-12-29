'use strict'
// electron tests/experience-choice-scenes.cjs <独立输出目录>
// 沿用实际主窗样式、本人帧解码和流派求值。宿主的筛选、打开和关闭用隔离数据模拟。
const assert=require('node:assert/strict')
const {sample}=require('./experience-auto-fixtures.cjs')
const {decodeLive}=require('../app/game.cjs')
const O=require('../app/build-observation.js')
const pack=HEX_LIBRARY,{pin,paths}=HexBuildRuntime.create(HexPaths,pack)
const ids=new Map(pack.base.items.map(i=>[i.name,i.id]))
const ashe='h22-ashe',lantern='h412-lantern'
const panel={abilities:{E:{abilityLevel:4},R:{abilityLevel:3}},
  championStats:{maxHealth:1900,abilityHaste:234,abilityPower:104}}
function scene(uid,{active=false,confirm=false,picked=[],inferred=[],items=[],offer=[],partial=false,corrections,custom}={}){
  const source=pack.builds.find(r=>r.id===uid)
  const raw=sample(source.hero,183,items.map(n=>{assert.ok(ids.has(n),n);return ids.get(n)}),false,panel)
  if(partial)raw.allPlayers[0].items.push({})
  const prev=Match.blank(),frame=decodeLive(raw),s=Match.live(frame,prev)
  pin(s)
  s.pathEdition=paths.edition
  O.observe(s,prev,frame,pack.base)
  s.picked=[...picked,...inferred]
  s.rounds=inferred.map(name=>({name,inferred:true}))
  s.candidates=offer
  if(active)s.pathId=source.legacyId||uid
  if(custom){
    const {row}=HexBuildSchema.personal({...source,...custom},pack,{id:'u-test',patch:pack.patch})
    s.buildBook={...s.buildBook,builds:[...s.buildBook.builds,row]}
    if(active)s.pathId=row.id
  }
  if(corrections){
    s.buildInputs={[uid]:corrections}
    s.inputBasis={[uid]:O.basis(s)}
  }
  const actual=paths.evaluate(HEX_DATA,s)
  const rows=HexBuildMatch.selectable(actual)
  assert.ok(rows.length||actual.active?.conflict,uid)
  return {hero:source.hero,version:actual.version,confirm,rows,activeId:s.pathId||''}
}
function cases(){
  const focus={active:true,picked:['大法师'],items:['残疫']}
  const trio=['大法师','巨像的勇气','装甲冲击']
  const four=[...trio,'吞噬灵魂']
  const name='我的大法师居家办公与前排切换方案'.repeat(2).slice(0,28)
  const w='h16-crown-wish'
  const result={
    opening:scene(ashe),current:scene(ashe,focus),confirm:scene(ashe,{confirm:true}),
    three:scene(ashe,{offer:trio}),four:scene(ashe,{active:true,offer:four}),
    inferred:scene(ashe,{inferred:['大法师']}),partial:scene(ashe,{active:true,partial:true}),
    gap:scene(ashe,{...focus,corrections:{hasteE:0,hasteR:0}}),
    theory:scene(ashe,{...focus,corrections:{hasteE:234,hasteR:234,check0:true,check1:true}}),
    stale:scene(ashe,{...focus,picked:['大法师','回归基本功']}),
    armor:scene(lantern,{picked:['装甲冲击']}),lantern:scene(lantern,{active:true,items:['末日寒冬']}),
    personal:scene(ashe,{custom:{name}}),long:scene(ashe,{active:true,custom:{name}}),
    swap:scene(lantern,{items:['心之钢'],custom:{name:'我的保护路线',gearChoices:[{item:'凛冬之临',any:['心之钢']}]}}),
    choice:scene(w),oneOf:scene(w,{picked:['尤里卡']}),alternate:scene('h16-wish',{picked:['终极循环往复']}),
    multi:scene('h30-crown-requiem',{picked:['王冠之重']}),threshold:scene('h134-twin-sphere',{corrections:{shards:25}}),
    empty:{rows:[],hero:'艾希',activeId:''},removed:{rows:[],hero:'艾希',activeId:'ashe'},
    sparse:{rows:[{id:'lonely',name:'尚无资料'}],hero:'资料待核',confirm:false}
  }
  const unsafe=structuredClone(result.opening)
  Object.assign(unsafe.rows[0],{name:'<img src=x onerror=alert(1)>',risk:'没有空格'.repeat(23),pivot:'',
    tip:'UnbrokenLongName'.repeat(8),id:'value" onclick="alert(1)'})
  result.unsafe=unsafe
  return result
}
function roster(){
  const first=new Map()
  for(const r of pack.builds)if(!['review','invalid'].includes(r.status)&&!first.has(r.hero))first.set(r.hero,r.id)
  return [...first.values()].map(id=>scene(id))
}
module.exports={scene,cases,roster}

function mount(samples,all){
  const target=document.querySelector('#xpTarget'),dialog=document.querySelector('#dialog')
  const inside=dialog.querySelector('#inside'),close=dialog.querySelector('[data-a=dismiss]')
  const q=s=>target.querySelector(s),qa=s=>[...target.querySelectorAll(s)]
  const requests=[]
  // 宿主事件记录只在此测试页生效。阻止测试选择进入真实持久化逻辑。
  target.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(!b)return
    e.stopPropagation()
    requests.push([b.dataset.a,b.dataset.v,e.isTrusted])
  })
  function show(input){
    const model=typeof input==='number'?all[input]:samples[input]
    inside.scrollTop=0
    dialog.querySelector('h2').textContent=model.activeId?'改选流派':'选流派'
    const main=HexExperienceChoice.render(target,model)
    const entries=qa('.xcEntry'),ids=qa('.xcEntry[data-v]').map(b=>b.dataset.v)
    const viewport=inside.getBoundingClientRect()
    const bounds=entries.map(node=>{
      const r=node.getBoundingClientRect()
      const end=node.querySelector('.xcTitle').getBoundingClientRect().bottom
      return {top:Math.round(r.top-viewport.top),height:Math.round(r.height),
        title:Math.floor(viewport.bottom-end),end:Math.floor(viewport.bottom-r.bottom)}
    })
    const errors=[]
    // 点击区域被置顶提示覆盖时，即使文字没有溢出也应报错。
    entries.forEach((node,i)=>{
      if(bounds[i].title>=0)point(node.querySelector('.xcSelect'))
      if(node.matches('[aria-current]')&&node.matches('button,[data-a],[tabindex]'))errors.push('已选项仍可重复提交')
    })
    for(const el of qa('*')){
      const r=el.getBoundingClientRect()
      if(!r.height||!r.width)continue
      if(r.left<viewport.left-1||r.right>viewport.right+1||el.scrollWidth>el.clientWidth+1)errors.push(el.className+' 横向越界')
      if(el.matches('button')&&(r.height<28||!el.getAttribute('aria-label')))errors.push('按钮过小或缺失标签')
      if(el.matches('.xcSelect')&&viewport.right-r.right<12)errors.push('操作文字与滚动条过近')
    }
    if(qa('form,textarea,select,input,a,img,script,iframe,[onclick],[onerror]').length)errors.push('出现多余控件或标签')
    if(qa('button').some(b=>!['setPath','journeyChoose'].includes(b.dataset.a)))errors.push('多余的操作')
    if(!!model.confirm!==!!q('.xcScope'))errors.push('适用范围有误')
    if(entries.length!==model.rows.length||JSON.stringify(ids)!==JSON.stringify(model.rows.filter(r=>r.id!==model.activeId).map(r=>r.id)))
      errors.push('选择数量或次序不同')
    if(main.scrollWidth>main.clientWidth+1||inside.scrollWidth>inside.clientWidth+1)errors.push('正文超出范围')
    return {hero:model.hero,width:target.clientWidth,height:inside.clientHeight,total:inside.scrollHeight,bounds,errors}
  }
  function measureAll(){
    const results=[]
    for(const model of all){
      const variants={empty:model,active:{...model,activeId:model.rows.at(-1).id},confirm:{...model,confirm:true}}
      for(const [role,item] of Object.entries(variants)){
        samples.check=item
        results.push({role,...show('check')})
      }
    }
    delete samples.check
    return results
  }
  const origin=document.createElement('div')
  let source=null,trigger=null
  const page=document.querySelector('#page')
  page.prepend(origin)
  function point(node){
    const box=node.getBoundingClientRect()
    const x=Math.floor(box.left+box.width/2),y=Math.floor(box.top+box.height/2)
    const el=document.elementFromPoint(x,y)
    if(!node.contains(el))throw Error(node.className+' 点击被 '+el?.className+' 遮挡')
    return {x,y}
  }
  function begin(id){
    if(dialog.open)dialog.close()
    requests.length=0
    source=id
    const m=samples[id]
    HexExperienceAuto.render(origin,{hero:m.hero,path:m.rows.find(r=>r.id===m.activeId)?.name,phase:'battle'})
    trigger=origin.querySelector('[data-a="paths"]')
    page.scrollTop=0
    return point(trigger)
  }
  origin.addEventListener('click',e=>{
    e.stopPropagation()
    if(e.target.closest('button')!==trigger)return
    requests.push(['paths','',e.isTrusted])
    dialog.showModal()
    close.focus({preventScroll:true})
    show(source)
  })
  target.addEventListener('click',e=>{
    if(source&&e.target.closest('button'))dialog.close()
  })
  function optionPoint(id){
    const b=qa('button').find(el=>el.dataset.v===id)
    if(!b)throw Error(id+' 没有操作')
    return point(b.querySelector('.xcSelect')||b)
  }
  const done=()=>({events:requests.slice(),closed:!dialog.open,back:document.activeElement===trigger})
  function resume(id){
    source=null
    requests.length=0
    if(!dialog.open)dialog.showModal()
    show(id)
    close.focus({preventScroll:true})
  }
  function focusRecord(){
    const f=document.activeElement
    return {value:f.dataset.v,action:f.dataset.a,cls:f.className,active:document.hasFocus(),events:requests.slice()}
  }
  function refresh(){
    const render=m=>HexExperienceChoice.render(target,m)
    const focus=document.activeElement,before=focus.dataset.v
    const initial=samples.opening
    const observer=new MutationObserver(()=>{})
    observer.observe(target,{subtree:true,childList:true,attributes:true,characterData:true})
    const initialTop=inside.scrollTop
    for(let i=0;i<100;i++)render(initial)
    const changes=observer.takeRecords().length
    observer.disconnect()
    const same=focus===document.activeElement&&inside.scrollTop===initialTop
    render({...initial,rows:initial.rows.toReversed()})
    const moved=focus===document.activeElement&&focus.dataset.v===before
    render({...initial,rows:initial.rows.map(r=>({...r,tip:'新读数 '+r.tip}))})
    const refreshed=focus===document.activeElement&&focus.innerText.includes('新读数')
    render({...initial,rows:initial.rows.filter(r=>r.id!==before)})
    const safe=document.activeElement===q('.xpChoice')
    const remaining=qa('.xcRoutes button').length
    render(null)
    const clear=!target.firstChild
    return {changes,same,moved,refreshed,safe,remaining,clear}
  }
  function fullList(){
    const start=samples.long
    const user=start.rows.find(r=>r.id==='u-test')
    const rows=Array.from({length:100},(_,i)=>({...user,id:'u-route-'+i,name:user.name+' '+(i+1)}))
    const m={...start,rows,activeId:rows.at(-1).id}
    const panel=HexExperienceChoice.render(target,m)
    const last=qa('.xcRoutes button').at(-1)
    last.focus()
    const before=inside.scrollTop,visible=point(last.querySelector('.xcSelect'))
    HexExperienceChoice.render(target,m)
    const same=last===document.activeElement&&inside.scrollTop===before
    HexExperienceChoice.render(target,{...m,confirm:true})
    const safe=document.activeElement===q('.xpChoice')
    return {length:rows.length,oldRemoved:!panel.isConnected,same,safe,visible:!!visible}
  }
  window.choicePage={show,measureAll,requests,close,inside,dialog,target,samples,q,qa,point,
    begin,optionPoint,done,resume,focusRecord,refresh,fullList}
}
async function interactions(run,key,samples){
  const {BrowserWindow}=require('electron')
  const windows=BrowserWindow.getAllWindows()
  assert.equal(windows.length,1)
  const win=windows[0]
  assert.ok(!win.isVisible())
  const driver=win.webContents.debugger
  async function click(point){
    for(const type of ['mousePressed','mouseReleased'])
      await driver.sendCommand('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point})
  }
  const actions=[]
  await run(()=>choicePage.resume('current'))
  await click(await run(()=>choicePage.point(choicePage.q('[aria-current=true] .xcSelect'))))
  assert.deepEqual(await run(()=>choicePage.requests),[])
  // 按下与释放之间换英雄，旧按钮不得提交到新列表。
  await run(()=>choicePage.resume('opening'))
  const old=await run(()=>choicePage.optionPoint('ashe'))
  await driver.sendCommand('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...old})
  await run(()=>choicePage.show('lantern'))
  await driver.sendCommand('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...old})
  assert.deepEqual(await run(()=>choicePage.requests),[])
  for(const [id,value] of [['opening','ashe'],['confirm','ashe'],['current','h22-volley'],['current','']]){
    await click(await run(k=>choicePage.begin(k),id))
    await click(await run(v=>choicePage.optionPoint(v),value))
    const result=await run(()=>choicePage.done())
    assert.deepEqual(result.events,[['paths','',true],[samples[id].confirm?'journeyChoose':'setPath',value,true]],id)
    assert.ok(result.closed&&result.back,id+' 关闭后回焦')
    actions.push(result.events)
  }
  const read=()=>run(()=>choicePage.focusRecord())
  await run(()=>choicePage.resume('opening'))
  await key('Tab')
  assert.equal((await read()).value,samples.opening.rows[0].id)
  const stability=await run(()=>choicePage.refresh())
  assert.deepEqual(stability,{changes:0,same:true,moved:true,refreshed:true,safe:true,
    remaining:samples.opening.rows.length-1,clear:true})
  await key('Enter')
  assert.equal((await read()).events.length,0)
  await run(()=>choicePage.resume('current'))
  await key('Tab')
  assert.equal((await read()).value,'')
  await key('Space')
  assert.deepEqual((await read()).events,[['setPath','',true]])
  await key('Tab')
  const chosen=(await read()).value
  assert.equal(chosen,samples.current.rows.find(r=>r.id!==samples.current.activeId).id)
  await key('Enter')
  assert.deepEqual((await read()).events.at(-1),['setPath',chosen,true])
  await key('Tab',true)
  assert.equal((await read()).value,'')
  const long=await run(()=>choicePage.fullList())
  assert.deepEqual(long,{length:100,oldRemoved:true,same:true,safe:true,visible:true})
  await run(()=>choicePage.resume('opening'))
  await key('Tab')
  // 离屏页本身会持续报告焦点，因此这里明确模拟非活动文档，实机焦点另验。
  const blur=await run(()=>{
    const {target,samples}=choicePage
    const saved=Object.getOwnPropertyDescriptor(document,'hasFocus')
    Object.defineProperty(document,'hasFocus',{value:()=>false,configurable:true})
    try{
      const before=document.hasFocus()
      HexExperienceChoice.render(target,samples.lantern)
      return {before,after:document.hasFocus(),inside:target.contains(document.activeElement)}
    }finally{
      if(saved)Object.defineProperty(document,'hasFocus',saved)
      else delete document.hasFocus
    }
  })
  assert.deepEqual(blur,{before:false,after:false,inside:false})
  await run(()=>choicePage.resume('opening'))
  return {actions,stability,long,blur}
}
async function exercise({run,resize,key,capture,check,sizes,densities}){
  const samples=cases(),all=roster(),results=[]
  await run(mount,samples,all)
  for(const [width,height] of sizes)for(const scale of densities){
    await resize(width,height,scale)
    for(const id of Object.keys(samples)){
      const record=await run(k=>choicePage.show(k),id)
      assert.deepEqual(record.errors,[],id)
      results.push({w:width,h:height,scale,id,...record})
      await check(id)
      if(scale===1&&['opening','confirm','current','lantern','choice','long','stale','gap','multi'].includes(id))
        await capture(id+'-'+width)
    }
    const input=await interactions(run,key,samples)
    results.at(-1).input=input
    for(const r of await run(()=>choicePage.measureAll())){
      assert.deepEqual(r.errors,[],r.hero)
      assert.ok(r.bounds.slice(0,3).every(b=>b.title>=0),r.hero+' 前三条标题必须在首屏')
      results.push({w:width,h:height,scale,...r})
    }
  }
  await run(()=>choicePage.begin('opening'))
  await key('Tab')
  await run(()=>{const trigger=document.querySelector('#page .xpAuto [data-a=paths]');trigger.focus();trigger.click()})
  await key('Escape')
  const exit=await run(()=>choicePage.done())
  assert.ok(exit.closed&&exit.back)
  assert.deepEqual(exit.events,[['paths','',false]])
  return results
}
if(process.versions.electron&&process.type==='browser'){
  require('./experience-browser.cjs')('选流派',['experience-choice.js','experience-choice.css'],exercise)
}
