'use strict'
// electron tests/experience-journey-scenes.cjs <输出目录>
// 使用实际求值和摘要模型。设备比例、本人帧和点击推断均为本地合成。
const assert=require('node:assert/strict')
const {sample}=require('./experience-auto-fixtures.cjs')
const {decodeLive}=require('../app/game.cjs')
const O=require('../app/build-observation.js')
globalThis.HexShows=require('../app/shows.js')
const pack=HEX_LIBRARY,{pin,paths}=HexBuildRuntime.create(HexPaths,pack)
const ashe='h22-ashe',lantern='h412-lantern'
const ranks={E:{abilityLevel:4},R:{abilityLevel:3}}
const commonPanel={abilities:ranks,championStats:{maxHealth:1900,abilityPower:104,abilityHaste:234}}
function scenario(uid,{phase='start',items=[],picked=[],inferred=[],offer=[],panel,
  show='',corrections,expired=false,partial=false}={}){
  const b=pack.builds.find(b=>b.id===uid)
  const at=phase==='start'?7:200
  const raw=sample(b.hero,at,items,phase==='dead',panel)
  if(partial)raw.allPlayers[0].items.push({})
  const frame=decodeLive(raw),old=Match.blank(),s=Match.live(frame,old)
  pin(s)
  s.pathId=b.legacyId||b.id
  s.pathEdition=paths.edition
  O.observe(s,old,frame,pack.base)
  s.showId=show
  s.picked=[...picked,...inferred]
  s.rounds=inferred.map(name=>({name,inferred:true}))
  s.candidates=offer
  if(corrections){
    s.buildInputs={[uid]:corrections}
    s.inputBasis={[uid]:expired?'earlier':O.basis(s)}
  }
  if(phase==='ended')s.observation.ended=true
  if(phase==='stale')O.stale(s)
  const view=paths.evaluate(HEX_DATA,s),row=view.active
  assert.equal(row?.uid,uid)
  const auto=O.model(s,view,{state:'playing'},{online:phase!=='stale',automatic:true,watching:true})
  assert.equal(auto.phase,phase)
  return {auto,model:{row,items:s.items,picked,inferred,phase,hasOffer:!!offer.length,itemsKnown:s.observation.itemsKnown},
    offer,hero:b.hero}
}
function scenes(){
  const panel=commonPanel
  const basic={show:'maestro',panel}
  const live={...basic,items:[3118],picked:['大法师']}
  const dead={...live,phase:'dead'}
  const gap={...dead,panel:{abilities:ranks},corrections:{hasteE:0,hasteR:0}}
  const choice='h16-crown-wish'
  const values={
    opening:scenario(ashe,basic),
    four:scenario(ashe,{...basic,offer:['灵巧','大法师','装甲冲击','巨人杀手']}),
    guess:scenario(ashe,{...basic,inferred:['大法师']}),
    battle:scenario(ashe,{...live,phase:'battle'}),
    dead:scenario(ashe,dead),gap:scenario(ashe,gap),
    theory:scenario(ashe,{...gap,corrections:{hasteE:234,hasteR:234,check0:true,check1:true}}),
    expired:scenario(ashe,{...gap,expired:true}),
    revived:scenario(ashe,{...live,phase:'battle'}),
    conflict:scenario(ashe,{...dead,picked:['大法师','回归基本功']}),
    ended:scenario(ashe,{...live,phase:'ended'}),
    stale:scenario(ashe,{...live,phase:'stale'}),
    lantern:scenario(lantern),
    three:scenario(lantern,{offer:['装甲冲击','吞噬灵魂','巨像的勇气']}),
    partial:scenario(lantern,{partial:true}),
    partialHit:scenario(lantern,{items:[3119],partial:true}),
    upgrade:scenario(lantern,{items:[3121],phase:'dead',panel}),
    sold:scenario(lantern,{phase:'dead'}),
    armor:scenario('h412-thresh'),
    alternate:scenario('h16-wish',{picked:['终极循环往复']}),
    choice:scenario(choice),oneOf:scenario(choice,{picked:['尤里卡']}),
    combined:scenario(choice,{picked:['王冠之重','尤里卡'],phase:'dead'})
  }
  const long=structuredClone(values.choice)
  const name='极长装备名称和强化文字'.repeat(6)
  long.model.row.order=[name,'Unbroken'.repeat(18),'短名','<img src=x onerror=alert(1)>']
  long.model.row.checks[0].name=name+' · 完整末尾'
  values.long=long
  const empty=structuredClone(values.battle)
  empty.model.row=null
  empty.auto.path=''
  empty.auto.summary='未指定流派，继续自动记录'
  values.unset=empty
  return values
}
module.exports={scenario,scenes}

function setup(fixtures){
  const q=s=>document.querySelector(s),target=q('#xpTarget'),page=q('#page')
  q('#dialog').close()
  const auto=document.createElement('div'),offers=document.createElement('section')
  auto.id='autoPanel'
  offers.className='journeyView'
  page.replaceChildren(auto,target,offers)
  q('#foot').textContent='离线模拟 · 已指定流派'
  q('#strip .demoTag').textContent='离线局'
  const outside=q('#bar button:not([disabled])')
  const act=id=>HexExperienceJourney.render(target,fixtures[id].model)
  function show(id,keepSource=false){
    const c=fixtures[id],hero=Match.getHero(c.hero)
    const [wins,games]=hero.stats.all
    q('#strip .hero strong').firstChild.nodeValue=c.hero
    q('#strip .hero small').textContent=hero.title+' · '+(wins/games*100).toFixed(1)+'%'
    const current=HexExperienceAuto.render(auto,c.auto)
    const source=current.querySelector('details')
    if(!keepSource)source.open=false
    const fold=act(id)
    offers.replaceChildren()
    if(c.offer.length){
      // 这里只测 E8 给下方卡位保留的位置。卡面、评分、命中和正式入口由原脚本另验。
      const label=document.createElement('h3')
      label.className='block'
      label.textContent='候选位置示意 · '+c.offer.length+' 张'
      const hand=document.createElement('div')
      hand.className='hand hand'+c.offer.length
      for(const name of c.offer){
        const slot=document.createElement('span')
        slot.textContent=name
        hand.append(slot)
      }
      offers.append(label,hand)
    }
    page.scrollTop=0
    return fold
  }
  function measure(id){
    const box=page.getBoundingClientRect(),area=target.getBoundingClientRect(),errors=[]
    const fold=target.querySelector('details')
    if(target.querySelector('button,[data-a],form,input,dialog,select,a,img,svg,iframe,script,[onclick],[onerror]'))
      errors.push('意外操作或非文本节点')
    if(target.scrollWidth>target.clientWidth+1||page.scrollWidth>page.clientWidth+1)errors.push('横向溢出')
    if(/填候选|补记|待填|手动确认|请输入|必然循环/.test(target.textContent))errors.push('误导文案')
    for(const el of target.querySelectorAll('*')){
      if(!el.checkVisibility()||el.classList.contains('xjReader'))continue
      const r=el.getBoundingClientRect(),name=el.className||el.tagName
      if(!r.width||!r.height)continue
      if(r.left<area.left-1||r.right>area.right+1||el.clientWidth&&el.scrollWidth>el.clientWidth+1)errors.push(name+' 横向截断')
      if(el.clientHeight&&el.scrollHeight>el.clientHeight+1)errors.push(name+' 垂直截断')
      if(['absolute','fixed','sticky'].includes(getComputedStyle(el).position))errors.push(name+' 盖住其他区域')
    }
    const end=el=>el&&Math.round(box.bottom-el.getBoundingClientRect().bottom)
    const route=target.querySelector('.xjRoute')
    const first=target.querySelector('.xjList')
    const hand=offers.querySelector('.hand')
    return {id,errors,open:fold?.open||false,height:area.height,first:fold?.open&&first?end(first):null,
      order:fold?.open&&route?end(route):null,remaining:end(target),offer:hand?end(hand):null}
  }
  function sweep(){
    outside.focus()
    const reports=[]
    for(const [id,{model}] of Object.entries(fixtures)){
      const fold=show(id)
      const report=measure(id)
      if((model.phase==='stale'||!model.row)!==!fold)report.errors.push('显示范围有误')
      if(document.activeElement!==outside)report.errors.push('抢焦点')
      if(id==='dead'&&target.querySelectorAll('[data-state="estimate"] .xjBadge').length!==2)
        report.errors.push('缺少分槽估算标记')
      if(id==='dead'&&[...target.querySelectorAll('[data-state="estimate"] .xjBadge')].some(b=>b.innerText!=='通用急速估算'))
        report.errors.push('估算依据不可见')
      if(id==='conflict'&&/估算|理论达标|强化 1\/1/.test(target.innerText))report.errors.push('冲突时出现可用提示')
      if(id==='long'&&!target.innerText.includes('完整末尾'))report.errors.push('丢失长名')
      reports.push(report)
      if(fold&&!fold.open){
        fold.open=true
        reports.push(measure(id+'-expanded'))
      }
    }
    show('battle')
    show('dead',true)
    reports.push(measure('dead-with-source'))
    show('revived')
    return reports
  }
  function inspectRows(batch){
    return batch.map(c=>{
      fixtures.library=c
      show('library')
      const report=measure(c.model.row.uid+'-'+(c.variant||c.model.phase))
      delete fixtures.library
      return report
    })
  }
  window.journeyTest={show,act,measure,sweep,target,inspectRows}
}

async function controls(run,key){
  const head=()=>run(()=>{
    const s=journeyTest.target.querySelector('summary')
    return {open:s.parentElement.open,focused:document.activeElement===s,
      visible:s.matches(':focus-visible')&&getComputedStyle(s).outlineStyle!=='none'}
  })
  await run(()=>{
    const panel=journeyTest.show('four')
    panel.querySelector('summary').focus()
  })
  await key('Tab',true)
  await key('Tab')
  assert.deepEqual(await head(),{open:false,focused:true,visible:true})
  await key('Enter')
  assert.equal((await head()).open,true)
  const changes=await run(()=>{
    const {target,act}=journeyTest,watch=new MutationObserver(()=>{})
    watch.observe(target,{childList:true,attributes:true,characterData:true,subtree:true})
    for(let i=0;i<100;i++)act('four')
    const count=watch.takeRecords().length
    watch.disconnect()
    return count
  })
  assert.equal(changes,0)
  await key('Space')
  assert.equal((await head()).open,false)
  await run(()=>{journeyTest.act('dead')})
  assert.deepEqual(await head(),{open:true,focused:true,visible:true})
  await key('Space')
  await run(()=>{journeyTest.act('gap')})
  assert.deepEqual(await head(),{open:false,focused:true,visible:true})
}
if(process.versions.electron&&process.type==='browser'){
  const open=require('./experience-browser.cjs')
  const resources=['experience-auto.js','experience-auto.css','experience-journey.js','experience-journey.css']
  open('自动模式构筑层级',resources,async({run,key,resize,capture,sizes,densities})=>{
    const reports=[]
    await run(setup,scenes())
    for(const [w,h] of sizes)for(const dpr of densities){
      const name=w+'-'+dpr
      await resize(w,h,dpr)
      const cases=await run(()=>journeyTest.sweep())
      for(const r of cases){
        assert.deepEqual(r.errors,[],name+' '+r.id+' '+r.errors.join('、'))
        if(['four','three','battle','revived','ended'].includes(r.id))assert.ok(!r.open&&r.height<=42,name+' '+r.id)
        if(['opening','choice','dead','gap','upgrade','lantern'].includes(r.id))assert.ok(r.open&&r.first>=0,name+' '+r.id)
        if(['four','three'].includes(r.id)){
          assert.ok(r.offer>=0,name+' 候选位置')
          if(h<=520)assert.ok(r.height>=24&&r.height<=28,name+' 短窗保留可点击的构筑折叠行')
        }
        if(['opening','choice','dead','gap','lantern','upgrade','conflict'].includes(r.id))
          assert.ok(r.remaining>=0,name+' '+r.id+' 首屏不完整')
        reports.push({w,h,dpr,...r})
      }
      if(w===396&&dpr===1){
        // 逐批交给真实排版，避免一次向渲染进程发送整库。
        const rows=pack.builds.filter(b=>!['invalid','review'].includes(b.status))
        for(let i=0;i<rows.length;i+=12){
          const batch=rows.slice(i,i+12).flatMap(b=>[scenario(b.id),scenario(b.id,{phase:'dead'}),
            {...scenario(b.id,{phase:'dead',panel:commonPanel}),variant:'panel'}])
          for(const r of await run(batch=>journeyTest.inspectRows(batch),batch)){
            assert.deepEqual(r.errors,[],r.id+' '+r.errors.join('、'))
            assert.ok(r.open&&r.height>0,r.id+' 未实际展开')
            assert.ok(r.first===null||r.first>=0,r.id+' 首组条件超出可视区')
            assert.ok(r.order===null||r.order>=0,r.id+' 参考顺序不在首屏')
            reports.push({w,h,dpr,library:true,...r})
          }
        }
      }
      await controls(run,key)
      if(dpr===1||dpr===2&&w===454){
        for(const id of ['opening','choice','four','dead','gap','expired','lantern','upgrade','conflict','long']){
          await run(id=>{document.activeElement.blur();journeyTest.show(id)},id)
          await capture(id+'-'+name)
        }
      }
    }
    return reports
  })
}
