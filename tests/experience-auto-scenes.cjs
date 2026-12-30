'use strict'
// electron tests/experience-auto-scenes.cjs <输出目录>
// 在真实主窗样式中隔离一个内联区域。所有信号和授权来自离线样例，不连接桌面预载。
const assert=require('node:assert/strict')
const testDialog=require('./experience-browser.cjs')
const {scenarios,exceptions,followCases}=require('./experience-auto-fixtures.cjs')
function prepare(timeline,extra,follow){
  const slot=document.querySelector('#xpTarget'),page=document.querySelector('#page')
  document.querySelector('#dialog').close()
  page.replaceChildren(slot)
  for(const id of ['hud','strip','tabs','foot'])document.getElementById(id).style.display='none'
  const title=document.createElement('div')
  title.className='block'
  title.innerHTML='<h3>自动跟随</h3><span class="demoTag">离线模拟</span>'
  page.prepend(title)
  const events=[],calls=[],outside=document.querySelector('#bar button:not([disabled])')
  slot.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(!b)return
    e.stopPropagation()
    calls.push({key:b.dataset.a,trusted:e.isTrusted})
  })
  const cases={...Object.fromEntries(timeline.map(e=>[e.id,e.model])),...extra,...follow}
  const render=id=>HexExperienceAuto.render(slot,cases[id])
  const q=s=>slot.querySelector(s)
  function inspect(id){
    const panel=render(id),errors=[],ellipses=[]
    const area=slot.getBoundingClientRect()
    if(panel){
      for(const el of slot.querySelectorAll('*')){
        const r=el.getBoundingClientRect()
        if(!r.width||!r.height||!el.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue
        const css=getComputedStyle(el)
        const label=el.className||el.tagName
        if(r.left<area.left-1||r.right>area.right+1||['fixed','absolute','sticky'].includes(css.position))
          errors.push(label+' 越界或覆盖')
        if(el.scrollWidth>el.clientWidth+1){
          if(el.matches('.xpAutoName>*,.xpAutoShow')&&css.textOverflow==='ellipsis')ellipses.push(label)
          else errors.push(label+' 横向截断')
        }
        if(el.clientHeight&&el.scrollHeight>el.clientHeight+1&&css.overflowY!=='auto')errors.push(label+' 垂直截断')
        if(el.matches('dd>b')&&q('dl').scrollHeight>q('dl').clientHeight&&
          q('dl').getBoundingClientRect().right-r.right<12)errors.push('状态将被系统滚动条遮挡')
        if(el.matches('button,summary')&&(!el.innerText.trim()||r.height<24))errors.push(label+' 按钮不可读 '+el.dataset.a)
      }
      if(!q('[data-a="autoStop"]')?.checkVisibility())errors.push('停止不可达')
      const canInspect=HexExperienceAuto.model(cases[id]).canInspect
      if(q('[data-a="autoInspect"]').checkVisibility()!==(q('details').open&&canInspect))errors.push('纠错入口显隐错误')
      if(q('input,form,select,dialog,textarea,a,img,iframe,script,[contenteditable],[onclick],[onerror]'))errors.push('意外输入或节点')
      const recap=cases[id].phase==='ended'&&cases[id].recap===true
      if(q('.xpAutoStatus').textContent!==(recap?'':HexExperienceAuto.model(cases[id]).summary))errors.push('摘要不一致')
      if(q('.xpAutoStatus').getAttribute('role')!=='status')errors.push('非礼貌播报')
    }else if(slot.childNodes.length)errors.push('撤销后残留')
    if(document.querySelector('dialog[open]')||slot.scrollWidth>slot.clientWidth+1)errors.push('弹窗或横向滚动')
    return {id,errors,ellipses,height:area.height,expanded:!!q('details[open]')}
  }
  window.scene={cases,slot,q,render,inspect,calls,outside,
    sweep(){
      calls.length=0
      outside.focus()
      page.scrollTop=0
      for(const {id} of timeline){
        const report=inspect(id)
        if(document.activeElement!==outside)report.errors.push('打断其他操作')
        if(report.expanded!==(id==='dead'))report.errors.push('自动展开状态错误')
        if(calls.length)report.errors.push('自动触发动作')
        events.push(report)
      }
      for(const id of Object.keys(extra)){
        events.push(inspect(id))
        if(q('details:not([hidden])')){
          q('details').open=true
          const report=inspect(id)
          const m=HexExperienceAuto.model(cases[id])
          if(q('.xpAutoName').textContent!==m.hero+m.path||report.ellipses.length)
            report.errors.push('详情缺少完整名称')
          if(!m.path&&slot.textContent.includes(cases[id].path))report.errors.push('显示了过期流派')
          report.id+='-open'
          events.push(report)
        }
        render('off')
      }
      return events.splice(0)
    },
    compare(ids){
      for(const old of page.querySelectorAll('.xpComparisonFixture'))old.remove()
      render(ids[0])
      for(const id of ids.slice(1)){
        const item=document.createElement('div')
        item.className='xpComparisonFixture'
        item.style.marginTop='15px'
        page.append(item)
        HexExperienceAuto.render(item,cases[id])
      }
      page.scrollTop=0
      return page.scrollHeight<=page.clientHeight+1
    }}
}
function followSweep(){
  const {q,slot,cases,calls,render,inspect,outside}=scene
  const rows=[]
  const hit=el=>{
    const r=el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
  }
  const watching='选卡跟随中',read='城邦已读 · 音乐大师',opening='城邦识别中',missing='城邦未读到'
  render('off')
  outside.focus()
  calls.length=0
  const checks=[
    ['opening',opening,watching],['four',opening,watching],['result',read,watching],
    ['inferred',read,'选卡推断待核'],['late',read,watching],['away','城邦与选卡识别暂停',''],
    ['back',opening,watching],['noCity',missing,watching],['missed',missing,'选卡线索待核'],
    ['unread',missing,'选卡未读到'],['corrected','城邦已修正 · K/DA','选卡跟随暂停'],
    ['undo',missing,watching],['defeated',read,watching],['alive',read,watching],
    ['disconnected'],['review'],['again',opening,watching]
  ]
  // 组合覆盖时故意保留旧名称。未明确已读或修正的状态不能从 show 取回旧结果。
  const cities={watching:opening,read,manual:'城邦已修正 · 音乐大师',unknown:missing,paused:'城邦识别暂停'}
  const cards={watching,checking:'选卡线索待核',paused:'选卡跟随暂停',unknown:'选卡未读到'}
  for(const [city,left] of Object.entries(cities))for(const [picks,right] of Object.entries(cards)){
    const id=city+'-'+picks
    cases[id]={...cases.noCity,show:'音乐大师',automation:{city,picks}}
    const both=city==='paused'&&picks==='paused'
    checks.push([id,both?'城邦与选卡识别暂停':left,both?'':right])
  }
  for(const [id,automation,left,right] of [
    ['only-city',{city:'watching'},opening,''],
    ['only-picks',{picks:'checking'},'','选卡线索待核'],
    ['no-name',{city:'read',picks:'watching'},missing,watching],
    ['invalid',{city:'manual',picks:'<button>改选</button>'},missing,'']
  ]){
    cases[id]={...cases.noCity,automation}
    checks.push([id,left,right])
  }
  for(const [id,city,picks] of checks){
    const report=inspect(id),{errors}=report,toggle=q('summary')
    const label=toggle.innerText
    if(calls.length||document.activeElement!==outside)errors.push('自动调用或抢焦点')
    if(report.expanded!==(id==='defeated'))errors.push('详情展开错误')
    if(slot.querySelectorAll('button').length!==3||!hit(toggle)||!hit(q('[data-a="autoStop"]')))errors.push('入口变化或不可达')
    if(!q('[data-a="paths"]').hidden&&!hit(q('[data-a="paths"]')))errors.push('改选不可达')
    if(city!==undefined){
      if(q('.xpAutoShow').innerText!==city||q('.xpAutoPicks').textContent!==picks||
        !label.includes(city)||!label.includes(picks))errors.push('错报进度 '+label)
      const hint=q('.xpAutoCount')
      if(hint.checkVisibility()===report.expanded||!report.expanded&&!label.includes('来源 · 可纠错'))errors.push('纠错入口提示错误')
      if(/已选|已持有|已确认|请|按键|补记|手填|框选|计分板|Tab|Ctrl/.test(label))errors.push('误报持有或要求操作')
      if(report.expanded&&!hit(q('[data-a="autoInspect"]')))errors.push('纠错不可达')
      if(slot.querySelectorAll('[role="status"],[role="alert"],[aria-live]').length!==1)errors.push('重复播报区域')
      // 相同数据切回旧契约，连带有原始警告的场景也不应多占一行。
      const {automation,...legacy}=cases[id]
      HexExperienceAuto.render(slot,legacy)
      if(slot.getBoundingClientRect().height!==report.height)errors.push('进度改变占高')
      render(id)
      if(q('summary')!==toggle||q('summary').innerText!==label)errors.push('刷新替换或遗漏来源')
    }else if(q('.xpAutoProgress')||q('.xpAutoPicks').textContent||/音乐大师|跟随中|识别中|线索|推断/.test(label)){
      errors.push('断线或复盘仍在跟随')
    }
    rows.push({...report,label})
  }
  render('off')
  return rows
}
function verifyRefresh(){
  const {calls,render,q,slot,outside,cases}=scene
  const seen=[]
  const watch=new MutationObserver(()=>{})
  const panel=render('dense')
  q('details').open=true
  q('dl').scrollTop=35
  const offset=q('dl').scrollTop
  if(offset<=0)seen.push('未覆盖长列表滚动')
  const list=q('dl')
  list.focus()
  if(document.activeElement!==list)seen.push('键盘无法滚动长来源')
  const btn=q('[data-a="autoInspect"]')
  btn.focus()
  watch.observe(slot,{attributes:true,characterData:true,childList:true,subtree:true})
  for(let i=0;i<100;i++)if(render('dense')!==panel)seen.push('替换外壳')
  if(watch.takeRecords().length)seen.push('相同事实重建 DOM')
  watch.disconnect()
  if(!q('details').open||document.activeElement!==btn||q('dl').scrollTop!==offset)seen.push('轮询打断查看')
  render('theory')
  if(document.activeElement!==btn||!q('details').open)seen.push('读数更新打断查看')
  render('dead')
  q('details').open=false
  render('dead')
  if(q('details').open)seen.push('重复打开阵亡详情')
  q('details').open=true
  btn.focus()
  render('revived')
  if(q('details').open||document.activeElement!==q('summary'))seen.push('复活焦点未接续')
  render('conflict')
  q('details').open=true
  if(!q('dd small')||!slot.textContent.includes('玩家标注')||!slot.textContent.includes('<img')||
    slot.textContent.includes('心之钢'))seen.push('错误转义、来源或未知状态')
  render('stale')
  if(/回归基本功|艾希|居家办公/.test(slot.textContent))seen.push('失联残留')
  outside.focus()
  // 模拟非活动文档。不能据此推断 Windows 游戏窗口的焦点行为。
  const prior=document.hasFocus
  Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>false})
  try{
    const stop=q('[data-a="autoStop"]'),toggle=q('summary')
    for(const [down,up] of [['dead','revived'],['defeated','alive']]){
      render(down);btn.focus()
      render(up)
      if([stop,toggle].includes(document.activeElement))seen.push('后台强制聚焦 '+up)
    }
  }finally{delete document.hasFocus}
  if(document.hasFocus!==prior)seen.push('未恢复测试环境')
  render('inferred')
  const summary=q('summary')
  summary.focus()
  watch.observe(slot,{attributes:true,characterData:true,childList:true,subtree:true})
  for(let i=0;i<100;i++)render('inferred')
  if(watch.takeRecords().length)seen.push('重复刷新推断进度')
  watch.disconnect()
  const status=q('.xpAutoStatus')
  watch.observe(status,{childList:true,characterData:true,subtree:true})
  watch.observe(q('dl'),{childList:true,characterData:true,subtree:true})
  HexExperienceAuto.render(slot,{...cases.inferred,automation:{city:'read',picks:'paused'}})
  if(watch.takeRecords().length||document.activeElement!==summary)seen.push('进度变化改动结论、事实或焦点')
  watch.disconnect()
  render('inferred')
  render('late')
  if(document.activeElement!==summary||q('details').open||slot.textContent.includes('推断'))seen.push('迟到核实打断查看')
  q('details').open=true
  btn.focus()
  render('away')
  if(document.activeElement!==btn||!q('details').open||slot.textContent.includes('音乐大师'))seen.push('暂停残留或丢失焦点')
  render('gap')
  if(q('.xpAutoProgress')||q('.xpAutoCount').innerText!=='含未确定项'||q('.xpAutoPicks').textContent)
    seen.push('回退旧模型时进度残留')
  render('off');render('gap')
  if(q('details').open||calls.length)seen.push('再次开始时状态残留')
  return seen
}
async function keyboard(run,key){
  const focus=()=>run(()=>document.activeElement.dataset.a||document.activeElement.tagName)
  await run(()=>{
    scene.render('ashe')
    scene.calls.length=0
    scene.q('[data-a="paths"]').focus()
  })
  await key('Enter')
  await run(()=>{scene.render('select-ashe')})
  assert.equal(await focus(),'paths')
  await key('Tab')
  assert.equal(await focus(),'autoStop')
  await key('Tab')
  assert.equal(await focus(),'SUMMARY')
  await key('Space')
  assert.equal(await run(()=>scene.q('details').open),true)
  await key('Tab')
  if(await focus()==='DL')await key('Tab')
  assert.equal(await focus(),'autoInspect')
  await key('Enter')
  await run(()=>{scene.render('upgrade');scene.q('[data-a="paths"]').focus()})
  await key('Space')
  await key('Tab')
  await key('Enter')
  assert.deepEqual(await run(()=>scene.calls),['paths','autoInspect','paths','autoStop'].map(key=>({key,trusted:true})))
  await run(()=>{scene.render('revoked');scene.calls.length=0})
  // 以下是自愿查看来源的独立路径。正常局的 followSweep 不产生任何动作。
  await run(()=>{scene.render('inferred');scene.q('summary').focus()})
  await key('Space')
  await run(()=>{scene.render('late')})
  assert.equal(await focus(),'SUMMARY')
  assert.equal(await run(()=>scene.q('details').open),true)
  assert.equal(await run(()=>scene.q('dl').innerText.includes('已确认')),true)
  await key('Tab')
  if(await focus()==='DL')await key('Tab')
  assert.equal(await focus(),'autoInspect')
  await key('Enter')
  assert.deepEqual(await run(()=>scene.calls),[{key:'autoInspect',trusted:true}])
  await run(()=>{scene.render('revoked');scene.calls.length=0})
}
testDialog('跟随摘要',['experience-auto.js','experience-auto.css'],async({run,key,resize,capture,sizes,densities})=>{
  const results=[]
  const timeline=await scenarios()
  await run(prepare,timeline,exceptions(),followCases(timeline))
  for(const [w,h] of sizes)for(const dpr of densities){
    const name=w+'-'+dpr
    await resize(w,h,dpr)
    const cases=await run(()=>scene.sweep())
    for(const row of cases){
      assert.deepEqual(row.errors,[],name+' '+row.id+' '+row.errors.join('、'))
      if(!row.id.startsWith('long'))assert.deepEqual(row.ellipses,[],name+' '+row.id)
      if(!['dead','conflict','correction','long'].includes(row.id)&&!row.expanded)
        assert.ok(row.height<=94,name+' '+row.id+' 占高 '+row.height)
      results.push({w,h,dpr,...row})
    }
    for(const row of await run(followSweep)){
      assert.deepEqual(row.errors,[],name+' '+row.id+' '+row.errors.join('、'))
      assert.deepEqual(row.ellipses,[],name+' '+row.id)
      if(!row.expanded)assert.ok(row.height<=(row.id==='away'?114:94),name+' '+row.id+' 占高 '+row.height)
      results.push({w,h,dpr,...row})
    }
    assert.deepEqual(await run(verifyRefresh),[],name)
    await keyboard(run,key)
    if(dpr===1||dpr===2){
      for(const [title,ids] of [['select',['authorized','thresh-first','ashe','select-ashe']],
        ['battle',['guess','panel','gap','theory']],['gear',['lantern','upgrade','sell','change']],
        ['dead',['dead']],['unknown',['correction']],
        ['city',['opening','result','inferred']],['picks',['missed','late','unread']],
        ['pause',['away','corrected','undo']]]){
        const group=w===396&&ids.length===4?ids.slice(1):ids
        assert.ok(await run(selected=>scene.compare(selected),group),name+' '+title+' 对照出界')
        if(title==='unknown')await run(()=>{scene.q('details').open=true})
        await capture(title+'-'+name)
      }
      await run(()=>{scene.compare(['off'])})
    }
  }
  return results
})
