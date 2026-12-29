'use strict'
// electron tests/experience-recap-scenes.cjs <独立输出目录>
// 组件只消费宿主模型。这里在隔离主窗中给出合成的记录，不使用真实对局、历史档或用户数据。
const assert=require('node:assert/strict')
const {frame}=require('./experience-signal-scenes.cjs')
const recap=require('../app/build-recap.js')
const {paths}=HexBuildRuntime.create(HexPaths,HEX_LIBRARY)
const view=s=>recap.model(s,paths.evaluate(HEX_DATA,s))
function observed(hero,old,at,items,changes={},partial=false){
  const state=frame(hero,{old,at,items,partial})
  Object.assign(state,{captureId:'offline-recap',...changes})
  state.buildTrail=recap.record(state,old)
  return state
}
function finish(state,interrupted=false){
  return view({...state,observation:{...state.observation,ended:true,interrupted}})
}
// 走已经接线的快照模型。只有玩家意图、游戏内容和时钟为合成信号。
function hostCases(){
  const a=observed('艾希',undefined,0,[],{pathId:'ashe'})
  const b=observed('艾希',a,12,[],{showId:'maestro'})
  const c=observed('艾希',b,24,[],{picked:['大法师'],rounds:[{name:'大法师',inferred:true}]})
  const d=observed('艾希',c,28,[],{picked:['大法师'],rounds:[{name:'大法师',inferred:false}]})
  const panel={rankQ:2,rankW:2,rankE:4,rankR:3,health:1900,ap:104,haste:234}
  const end=observed('艾希',d,266,['残疫'],{panel})
  const partial=observed('艾希',d,254,['残疫'],{panel,picked:['大法师','终极刷新'],
    rounds:[{name:'大法师',inferred:false},{name:'终极刷新',inferred:true}]},true)
  const picks=['大法师','纯粹主义者 - 术师','王冠之重','尤里卡','终极刷新']
  const equipped=observed('艾希',d,314,['残疫','多米尼克领主的致意','斯特拉克的挑战护手',
    '灭世者的死亡之帽','瑞莱的冰晶节杖','海克斯科技火箭腰带'],{panel,picked:picks,
      rounds:picks.map(name=>({name,inferred:name==='终极刷新'}))},true)
  const initial=observed('锤石',undefined,0,[],{pathId:'thresh'})
  const corrected=observed('锤石',initial,8,[],{showId:'heartsteel',showManual:true})
  const switched=observed('锤石',corrected,68,['心之钢','凛冬之临'],{pathId:'h412-lantern',picked:['装甲冲击']})
  const upgrade=observed('锤石',switched,162,['心之钢','末日寒冬'])
  let history=a
  for(let i=1;i<=32;i++)history=observed('艾希',history,i*5,[],{pathId:i%2?'h22-volley':'ashe'})
  return {observed:finish(end),switch:finish(upgrade),incomplete:finish(partial,true),equipped:finish(equipped,true),
    limited:finish(history),
    stopped:finish(observed('艾希',end,299,['残疫'],{pathId:''})),
    withoutTrail:finish({...end,buildTrail:undefined}),oldRules:finish({...end,legacyBuilds:true})}
}
const event=(at,text)=>({at,text})
function cases(){
  const recorded={hero:'艾希',version:HEX_LIBRARY.version,at:266,ended:true,interrupted:false,
    choice:'大法师居家办公',status:'基础已满足 · 数值待核对',show:'音乐大师',showManual:false,
    picked:['大法师'],inferred:[],items:['残疫'],itemsKnown:true,
    details:['通用急速仅供估算，各槽有效急速未知。'],
    events:[event(0,'沿用预选 · 大法师居家办公'),event(12,'城邦 · 音乐大师'),
      event(24,'推断待核 · 大法师'),event(28,'确认强化 · 大法师'),event(266,'新增装备 · 残疫')],omitted:0}
  const lantern={...recorded,hero:'锤石',choice:'灯笼接应',status:'无需核心强化',show:'心之钢',showManual:true,
    picked:['装甲冲击'],items:['心之钢','末日寒冬'],details:[],
    events:[event(0,'沿用预选 · 叠甲重击'),event(8,'城邦修正 · 心之钢'),event(38,'确认强化 · 装甲冲击'),
      event(68,'改选 · 灯笼接应'),event(68,'新增装备 · 心之钢、凛冬之临'),event(162,'凛冬之临 → 末日寒冬')]}
  const absent={...recorded,choice:'',status:'',show:'',picked:[],items:[],itemsKnown:false,details:[],events:[]}
  const partial={...recorded,at:254,itemsKnown:false,inferred:['终极刷新'],events:recorded.events.slice(0,4)
    .concat(event(241,'新增装备 · 残疫'),event(254,'推断待核 · 终极刷新'))}
  const legacy={...absent,version:undefined,at:undefined,ended:false,itemsKnown:true,picked:['大法师']}
  const long='个人流派 · 远程消耗和多次冷却返还的补充记录（备选方案）'
  const stress={...partial,hero:'烈娜塔 · 戈拉斯克',choice:long,version:'本地库'+('W1234567890-').repeat(6),
    status:'条件待核对 · '+long,details:['已读的局内面板不包含各槽有效急速。','示例'+('W'.repeat(120))],
    picked:['纯粹主义者 - 术师','王冠之重','终极技能帽','尤里卡'],inferred:['终极刷新'],
    items:['多米尼克领主的致意','斯特拉克的挑战护手','灭世者的死亡之帽','瑞莱的冰晶节杖','振奋盔甲','心之钢'],
    at:7213,omitted:18,events:Array.from({length:100},(_,i)=>event(7000+i,'读数 '+(i+1)+' · '+long))}
  const crowded={...stress,version:HEX_LIBRARY.version,status:'基础已满足 · 数值待核对',interrupted:true,
    choice:'个人辅助路线甲乙丙丁戊己庚辛壬癸一二三四五六七八九十备选',details:[],
    events:stress.events.slice(-24),omitted:76}
  const unsafe='<img src=x onerror=alert(1)><button data-a="save">保存</button>'
  return {
    ...hostCases(),ashe:recorded,lantern,cancel:{...absent,itemsKnown:true,events:[event(0,'沿用预选 · 大法师居家办公'),event(19,'取消指定')]},
    noChoice:{...absent,at:0},partial,interrupted:{...partial,interrupted:true},legacy,
    snapshot:{...recorded,ended:false,at:200,items:[],status:'缺 残疫',details:[],events:recorded.events.slice(0,4)},
    estimate:{...recorded,details:['通用急速 234 仅供估算。','双向返还待核，不能确认连续施放。']},
    omitted:{...lantern,events:lantern.events.slice(-3),omitted:3},
    long:{...recorded,choice:long,events:[event(3,'指定 · '+long)]},stress,
    crowded,unsafe:{...absent,hero:unsafe,choice:unsafe,status:unsafe,show:unsafe,version:unsafe,picked:[unsafe],
      items:[unsafe],inferred:[unsafe],details:[unsafe],events:[event(0,unsafe)]}
  }
}
function library(){
  const rows=[]
  for(const {name} of HEX_LIBRARY.base.heroes){
    const base=frame(name)
    for(const row of HexBuildMatch.selectable(paths.evaluate(HEX_DATA,base))){
      const first=observed(name,undefined,0,[],{pathId:row.id})
      const items=[...new Set(HexBuildMatch.allItems(row))].slice(0,6)
      const m=finish(observed(name,first,299,items,{showId:'maestro'}))
      assert.equal(m.choice,row.name)
      rows.push(m)
    }
  }
  return rows
}
module.exports={cases,library}

function mount(fixtures){
  const q=s=>document.querySelector(s),page=q('#page'),target=q('#xpTarget')
  q('#dialog').close()
  q('#tabs [data-v="review"]').click()
  const next=page.querySelector('.block')
  const before=q('#tabs [data-v="review"]')
  const source=document.createElement('div')
  source.id='autoPanel'
  const body=document.createElement('div')
  body.id='autoBody'
  body.append(next)
  page.replaceChildren(source,target,body)
  q('#strip .demoTag').textContent='模拟局'
  const heroName=q('#strip .hero strong').firstChild
  const history=[]
  for(const event of ['click','keydown','input','submit','change'])
    document.addEventListener(event,e=>history.push(e.type),true)

  function show(id,full=false){
    const m=typeof id==='string'?fixtures[id]:id
    if(!m)return HexExperienceRecap.render(target,null)
    const hero=Match.getHero(m.hero)
    if(hero){
      const [wins,games]=hero.stats.all
      heroName.nodeValue=m.hero
      q('#strip .hero small').textContent=hero.title+' · '+(wins/games*100).toFixed(1)+'%'
    }
    // 对照保留旧摘要和独立摘要两种可用高度。停止跟局与后续章节由原页面负责。
    const auto=full?{recap:true,hero:'',path:'',summary:'',phase:'ended',show:'',
      warning:m.interrupted?'结束前读取中断，只保留最后一次可靠记录':'',
      facts:[{label:'英雄',state:'known',value:m.hero,source:'本人对局面板'}]}:null
    HexExperienceAuto.render(source,auto)
    page.scrollTop=0
    return HexExperienceRecap.render(target,m)
  }
  window.recapTest={fixtures,target,show,page,source,before,next,history}
}

function install(rows){
  const {show,page,fixtures,target,history,before}=recapTest
  function read(id,m,expanded){
    const panel=target.querySelector('.xpRecap')
    const q=sel=>panel.querySelector(sel)
    const errors=[],box=page.getBoundingClientRect()
    const end=el=>Math.floor(box.bottom-el.getBoundingClientRect().bottom)
    for(const el of target.querySelectorAll('*')){
      const b=el.getBoundingClientRect()
      if(!b.width||!b.height)continue
      if(b.right>box.right+1||b.left<box.left-1||el.scrollWidth>el.clientWidth+1)
        errors.push((el.className||el.tagName)+' 越界')
      if(el.childNodes.length&&parseFloat(getComputedStyle(el).fontSize)<12)errors.push('字号过小 '+el.className)
    }
    if(!page.contains(panel)||page.scrollLeft||page.scrollWidth>page.clientWidth+1)errors.push('主窗横向滚动')
    if(panel.querySelector('button,a,form,input,select,textarea,script,img,iframe,svg,object,[data-a],[onclick],[onerror],[tabindex]'))
      errors.push('出现动作或注入')
    if(q('.xrHero').textContent!==m.hero||q('.xrTitle span:last-child').textContent!==(m.choice||'未指定流派'))
      errors.push('标题与最终指定不符')
    if((q('.xrStatus')?.textContent||'')!==(m.status||''))errors.push('状态被改写')
    if(m.interrupted&&(!q('.xrPhase').textContent.includes('中断')||q('.xrTitle').textContent.includes('最终选择')))
      errors.push('中断误作完整结束')
    const facts=Object.fromEntries([...q('.xrFacts').children].map(n=>[n.firstChild.textContent,n.lastChild.textContent]))
    if(facts['已选强化']!==(m.picked.join('、')||'暂无确认记录')||
      (facts['推断待核']||'')!==m.inferred.join('、'))errors.push('强化混淆')
    if(facts['已读装备']!==(m.items.join('、')+(m.itemsKnown?m.items.length?'':'未见装备':m.items.length?'其余未知':'未知')))
      errors.push('装备状态不符')
    if(facts['城邦']!==((m.show||'未知')+(m.showManual&&m.show?'手动修正':'')))errors.push('城邦来源不符')
    const notes=[...panel.querySelectorAll('.xrNotes li')].map(n=>n.textContent)
    if(JSON.stringify(notes)!==JSON.stringify(m.details||[]))errors.push('备注被截断')
    const fold=q('details')
    if(!!fold!==!!m.events.length||!!fold?.open!==expanded)errors.push('时间线状态错误')
    if(fold){
      const events=[...fold.querySelectorAll('li')]
      if(events.length!==m.events.length||events.some((item,i)=>item.lastChild.textContent!==m.events[i].text))
        errors.push('时间线顺序或内容错误')
      if(m.omitted&&!fold.querySelector('summary').textContent.includes('更早的 '+m.omitted+' 条'))errors.push('漏掉省略数')
    }
    if(page.scrollTop!==0||document.activeElement!==before)errors.push('意外滚动或焦点移动')
    return {id,expanded,errors,remaining:end(panel),facts:end(q('.xrFacts')),notes:end(q('.xrBody')),
      title:end(q('.xrTitle')),panelHeight:Math.ceil(panel.getBoundingClientRect().height)}
  }
  function sweep(catalog){
    const variants=catalog?rows.map((m,i)=>['library-'+i,m]):Object.entries(fixtures)
    before.focus({preventScroll:true})
    const start=history.length
    const results=[]
    for(const [id,m] of variants){
      HexExperienceRecap.render(target,null)
      if(!m){
        if(show(id)||target.firstChild)throw Error('空模型应清空容器')
        continue
      }
      const panel=show(m,m.ended&&id!=='withoutTrail')
      results.push(read(id,m,false))
      if(!catalog&&m.events.length){
        panel.querySelector('details').open=true
        results.push(read(id,m,true))
      }
    }
    if(history.length!==start)throw Error('预览产生额外操作')
    return results
  }
  recapTest.sweep=sweep
}
function setupCapture(id,expanded){
  const {target,show,fixtures}=recapTest
  HexExperienceRecap.render(target,null)
  const panel=show(id,fixtures[id].ended&&id!=='withoutTrail')
  if(expanded)panel.querySelector('details').open=true
  if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
}

async function controls(run,key){
  await run(()=>{
    const {target,show}=recapTest
    HexExperienceRecap.render(target,null)
    show('switch',true).querySelector('summary').focus()
  })
  const focus=()=>run(()=>{
    const {target,page}=recapTest,q=target.querySelector('summary')
    const r=q.getBoundingClientRect(),p=page.getBoundingClientRect()
    return {open:q.parentNode.open,focused:document.activeElement===q,visible:r.top>=p.top&&r.bottom<=p.bottom}
  })
  await key('Tab',true)
  assert.ok(!(await focus()).focused)
  await key('Tab')
  assert.deepEqual(await focus(),{open:false,focused:true,visible:true})
  await key('Enter')
  assert.deepEqual(await focus(),{open:true,focused:true,visible:true})
  const reused=await run(()=>{
    const {target,fixtures}=recapTest
    const q=target.querySelector('summary'),m=fixtures.switch
    const watch=new MutationObserver(()=>{})
    watch.observe(target,{childList:true,subtree:true,attributes:true,characterData:true})
    for(let n=0;n<100;n++)HexExperienceRecap.render(target,structuredClone(m))
    const writes=watch.takeRecords().length
    watch.disconnect()
    HexExperienceRecap.render(target,{...m,details:['条件只读']})
    const kept=q===target.querySelector('summary')&&q.parentNode.open&&q===document.activeElement
    HexExperienceRecap.render(target,{...m,events:m.events.slice(1),omitted:1})
    return {kept,writes,updated:q===target.querySelector('summary')&&q.parentNode.open&&q===document.activeElement}
  })
  assert.deepEqual(reused,{kept:true,writes:0,updated:true})
  await key('Space')
  assert.deepEqual(await focus(),{open:false,focused:true,visible:true})
  await key('Tab')
  assert.ok(await run(()=>recapTest.next.contains(document.activeElement)))
  await key('Tab',true)
  assert.deepEqual(await focus(),{open:false,focused:true,visible:true})
  const result=await run(()=>{
    const {target,fixtures,show,page,before}=recapTest
    before.focus()
    const draw=m=>HexExperienceRecap.render(target,m)
    const stress=show('stress')
    stress.querySelector('details').open=true
    page.scrollTop=250
    const prior=page.scrollTop
    draw({...fixtures.stress,events:fixtures.stress.events.concat([{at:7210,text:'最后一项'}])})
    const stable=page.scrollTop===prior&&prior>0&&target.querySelectorAll('li .xrWhen').length===101
    const hero=draw(fixtures.observed)
    const reset=!hero.querySelector('details').open
    hero.querySelector('details').open=true
    const cleared=draw(null)===null&&!target.firstChild
    const restart=!draw(fixtures.observed).querySelector('details').open
    const old=draw(fixtures.withoutTrail)
    const noTrail=!old.querySelector('details')&&!old.querySelector('.xrEvent')
    const inactive=document.activeElement===before
    return {stable,reset,cleared,restart,noTrail,inactive}
  })
  assert.deepEqual(result,{stable:true,reset:true,cleared:true,restart:true,noTrail:true,inactive:true})
  return {reused,...result}
}

if(process.versions.electron&&process.type==='browser'&&process.argv.some(arg=>require('node:path').resolve(arg)===__filename)){
  const open=require('./experience-browser.cjs')
  open('本局复盘',[],async({run,key,resize,capture,sizes,densities})=>{
    const reports=[]
    await run(mount,cases())
    await run(install,library())
    const regular=sizes.flatMap(([w,h])=>densities.map(dpr=>[w,h,dpr]))
    // 主窗上栏会独立换行。最小窗和常用窗都通过时，中间宽度仍可能把时间线挤出首屏。
    const edges=[[396,601],...[435,454,460,603,604,605,620,760].map(w=>[w,480])]
    for(const [width,height,dpr=1] of [...regular,...edges]){
      const edge=edges.some(([w,h])=>w===width&&h===height)
      const name=width+'×'+height+'-'+dpr
      await resize(width,height,dpr)
      for(const catalog of edge?[false]:[false,true]){
        const records=await run(v=>recapTest.sweep(v),catalog)
        for(const row of records){
          const label=name+' '+row.id
          assert.deepEqual(row.errors,[],label+' '+JSON.stringify(row.errors.slice(0,2)))
          assert.ok(row.title>=0,label+' 最终选择应在首屏')
          // 人工注入的超长字串和百条事件可沿主窗继续阅读。正常档与所有内置路线首屏直接看全。
          if(row.id!=='unsafe')assert.ok(row.facts>=0,label+' 事实不应被遮住 '+row.facts)
          if(!['unsafe','stress'].includes(row.id)){
            assert.ok(row.notes>=0,label+' 条件与未知项应直接可见 '+row.notes)
            if(!row.expanded)assert.ok(row.remaining>=0,label+' 摘要应在首屏 '+row.remaining)
          }
          reports.push({width,height,dpr,...row})
        }
      }
      if(edge)continue
      const keyboard=await controls(run,key)
      reports.push({width,height,dpr,keyboard})
      if(dpr===1)for(const id of ['observed','switch','incomplete','stopped','noChoice','withoutTrail','long','omitted','crowded','equipped','limited']){
        await run(setupCapture,id,false)
        await capture(id+'-'+width)
        if(['observed','switch','omitted'].includes(id)){
          await run(setupCapture,id,true)
          await capture(id+'-'+width+'-expanded')
        }
      }
      if(dpr===2){
        await run(setupCapture,'incomplete',false)
        await capture('incomplete-'+width+'-2x')
      }
    }
    return reports
  })
}
