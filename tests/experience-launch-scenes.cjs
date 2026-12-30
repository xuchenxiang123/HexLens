'use strict'
// electron tests/experience-launch-scenes.cjs <临时输出目录>
// 仅给现有离屏页装入首屏组件。使用合成状态和隔离事件，不加载桌面预载或启动真实读取。
const assert=require('node:assert/strict')
const {BrowserWindow}=require('electron')
const testPage=require('./experience-browser.cjs')
function prepare(){
  document.getElementById('dialog').close()
  const bar=document.getElementById('bar'),shell=document.getElementById('shell')
  const slot=document.getElementById('launch')||document.createElement('section')
  slot.id='launch'
  slot.hidden=true
  bar.after(slot)
  // 模拟宿主切到启动页。保留真实标题栏高度，不依赖主流程的接线时序。
  document.body.classList.add('launching')
  for(const el of shell.children)if(el!==bar&&el!==slot)el.style.display='none'
  for(const el of bar.querySelectorAll('.webVersion,.draftLink'))el.style.display='none'
  const q=s=>slot.querySelector(s),events=[]
  let state
  function render(model){
    state=model
    return HexExperienceLaunch.render(slot,model)
  }
  slot.addEventListener('click',e=>{
    e.stopPropagation()
    const button=e.target.closest('button')
    if(button)events.push([button.dataset.a,button.dataset.v||'',e.isTrusted])
  })
  slot.addEventListener('change',e=>{
    e.stopPropagation()
    if(e.target.id==='draftAllowBench'){
      events.push(['bench',e.target.checked,e.isTrusted])
      render({...state,bench:e.target.checked})
    }
  })
  const rect=el=>el.getBoundingClientRect()
  function point(el){
    const r=rect(el)
    return {x:r.x+r.width/2,y:r.y+r.height/2}
  }
  function hit(el){
    const {x,y}=point(el)
    return el.contains(document.elementFromPoint(x,y))
  }
  function measure(model){
    const before=rect(bar),errors=[]
    const root=render(model)
    const {following,bench,busy,live}=model
    const bounds=rect(slot),button=q('[data-a="draftFollowAccept"][data-v="full"]')
    const scope=q('.draftScope'),risk=q('.draftScope .usageRisk'),allow=q('#draftAllowBench'),note=q('#benchScope')
    if(window.lens||document.querySelector('dialog[open]')||events.length)errors.push('意外接入、弹窗或动作')
    if(slot.querySelectorAll('button').length!==3||button?.innerText!=='启动'||
      q('[data-a="connection"]')?.innerText!=='跟局设置'||q('[data-a="launchOffline"]')?.innerText!==(following||live?'返回当前局面':'离线使用'))
      errors.push('入口或数量变化')
    if(q('a,form,select,textarea,script,img,iframe,[autofocus],[onclick],[onerror]'))errors.push('额外控件或资源')
    if(!scope||!risk||!note||!button)throw Error('缺少授权范围或启动入口')
    if(slot.querySelectorAll('#benchScope').length!==1||slot.querySelectorAll('input').length!==(following?0:1))
      errors.push('重复的备选授权标识')
    const text=root.innerText
    for(const term of ['本次运行','跨局有效','可随时停止','临时口令','只读阶段和本人英雄','定位前台客户端',
      '胜率与流派','切出收起','每 5 秒','对局、装备和面板','前台识别','城邦开场演出','卡面和本人计分板',
      '短时观察选卡点击','仅本机保留最近快照','口令和画面不保存、不上传','不代选、不买装','不触发自动 AI'])
      if(!text.includes(term))errors.push('授权遗漏 '+term)
    if(!risk.innerText.includes('国服 26.24 常规海斗')||!risk.innerText.includes('实验功能未获官方批准')||
      !risk.innerText.includes('区服政策'))errors.push('缺少版本或风险')
    if(live!==q('.xlLive').innerText.includes('继续'))errors.push('现有读取状态错误')
    if(following){
      if(allow||q('input')||!note.innerText.includes('沿用原授权'))errors.push('重新申请备选')
    }else{
      if(!allow||allow.checked!==bench||allow.type!=='checkbox'||allow.getAttribute('aria-describedby')!==note.id||
        !allow.labels.length||!allow.labels[0].innerText.includes('备选席胜率和 T 档'))errors.push('复选框授权错误')
      for(const term of ['只读本机选人会话','可能含其他玩家信息','仅取备选英雄编号','其余立即丢弃',
        '不保存、不上传','取消勾选仍跟随本人'])if(!note.innerText.includes(term))errors.push('备选范围遗漏 '+term)
    }
    if(before.height!==rect(bar).height||Math.abs(bounds.top-before.bottom)>1||bounds.bottom>innerHeight||
      slot.scrollTop||slot.scrollWidth>slot.clientWidth+1||slot.scrollHeight>slot.clientHeight+1)
      errors.push('不滚动无法读全 '+[slot.clientWidth,slot.clientHeight,slot.scrollWidth,slot.scrollHeight].join('/'))
    for(const el of slot.querySelectorAll('h1,p,b,.xlRow span,.usageRisk,label,input,button')){
      const r=rect(el),name=el.id||el.className||el.tagName
      if(!el.checkVisibility({visibilityProperty:true,opacityProperty:true})||!r.width||!r.height||
        r.left<bounds.left-.5||r.right>bounds.right+.5||r.top<bounds.top-.5||r.bottom>bounds.bottom+.5||
        el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)errors.push(name+' 溢出或不可见')
      if(!hit(el))errors.push(name+' 被遮挡')
      if(el.matches('button,input')&&el.disabled!==busy)errors.push(name+' 忙碌态错误')
      if(el.matches('label,button')&&r.height<24)errors.push(name+' 点击区域过小')
    }
    if(rect(button).height<40||rect(risk).bottom>rect(button).top||rect(note).bottom>rect(button).top)
      errors.push('启动与授权顺序或高度异常')
    if(root.getAttribute('aria-busy')!==String(busy))errors.push('缺少忙碌状态')
    if(q('h1').innerText!==(busy?'正在连接…':'全程跟局'))errors.push('启动状态不清楚')
    return {...model,errors,bar:before.height,top:rect(root).top,start:rect(button).top,
      bottom:rect(button).bottom,height:rect(root).height,scroll:slot.scrollHeight-slot.clientHeight}
  }
  window.launchTest={slot,q,render,events,point,measure}
  render({bench:true})
  const hidden=slot.hidden&&!slot.getClientRects().length
  slot.hidden=false
  return hidden
}
function sweep(){
  const {measure,events}=launchTest
  events.length=0
  const results=[]
  for(const following of [false,true])for(const live of [false,true])
    for(const bench of [true,false])for(const busy of [false,true])
      results.push(measure({busy,bench,following,live}))
  return results
}
function stable(){
  const {render,q,events,slot}=launchTest
  const state=Object.freeze({busy:false,bench:true,following:false,live:false})
  const first=render(state),check=q('input'),start=q('.xlStart')
  check.focus()
  const watch=new MutationObserver(()=>{})
  watch.observe(slot,{subtree:true,childList:true,characterData:true,attributes:true})
  for(let i=0;i<100;i++)render(state)
  const changes=watch.takeRecords().length
  watch.disconnect()
  const same=document.activeElement===check&&check===q('input')&&start===q('.xlStart')
  render({...state,live:true,bench:false})
  const preserved=document.activeElement===check&&!check.checked
  start.focus()
  render({...state,following:true})
  const following=!q('input')&&!check.isConnected&&document.activeElement===start
  const clear=render(null)===null&&!slot.firstChild&&!first.isConnected
  render({bench:false})
  const clean=!q('input').checked&&q('input')!==check&&document.activeElement!==q('.xlStart')
  return {changes,same,preserved,following,clear,clean,actions:events.length}
}
async function interactions(run,key){
  const windows=BrowserWindow.getAllWindows()
  assert.equal(windows.length,1)
  assert.ok(!windows[0].isVisible())
  const driver=windows[0].webContents.debugger
  const action=['draftFollowAccept','full',true]
  const show=m=>run(model=>{launchTest.render(model)},m)
  const take=()=>run(()=>launchTest.events.splice(0))
  const checked=()=>run(()=>launchTest.q('#draftAllowBench')?.checked)
  const focus=()=>run(()=>document.activeElement.dataset.a||document.activeElement.id)
  const mouse=(type,point)=>driver.sendCommand('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point})
  const click=async selector=>{
    const p=await run(s=>launchTest.point(launchTest.q(s)),selector)
    await mouse('mousePressed',p)
    await mouse('mouseReleased',p)
  }
  assert.deepEqual(await run(stable),{changes:0,same:true,preserved:true,following:true,clear:true,clean:true,actions:0})
  await show({bench:true})
  await click('.xlStart')
  assert.deepEqual(await take(),[action])
  await show({bench:true,busy:true})
  for(const selector of ['.xlStart','input','[data-a=launchOffline]','[data-a=connection]'])await click(selector)
  assert.deepEqual(await take(),[])
  assert.equal(await checked(),true)
  await show({bench:true})
  await click('#draftAllowBench')
  assert.equal(await checked(),false)
  await click('.xlStart')
  assert.deepEqual(await take(),[['bench',false,true],action])
  await click('label')
  assert.equal(await checked(),true)
  assert.deepEqual(await take(),[['bench',true,true]])
  await run(()=>{launchTest.q('input').focus()})
  await key('Space')
  assert.equal(await checked(),false)
  assert.equal(await focus(),'draftAllowBench')
  await key('Tab')
  assert.equal(await focus(),'draftFollowAccept')
  await key('Enter')
  assert.deepEqual(await take(),[['bench',false,true],action])
  for(const entry of ['launchOffline','connection']){
    await key('Tab')
    assert.equal(await focus(),entry)
    await key('Enter')
    assert.deepEqual(await take(),[[entry,'',true]])
  }
  await show({following:true,live:true,bench:true})
  assert.equal(await checked(),undefined)
  await click('.xlStart')
  assert.deepEqual(await take(),[action])
  await show({bench:true})
  const p=await run(()=>launchTest.point(launchTest.q('.xlStart')))
  await mouse('mousePressed',p)
  await show({bench:true,busy:true})
  await mouse('mouseReleased',p)
  assert.deepEqual(await take(),[])
  assert.equal(await run(()=>!document.querySelector('dialog[open]')&&!launchTest.slot.scrollTop),true)
  await driver.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1})
}
testPage('单按钮启动',['experience-launch.js','experience-launch.css'],async({run,key,resize,capture,sizes,densities})=>{
  const results=[]
  assert.equal(await run(prepare),true)
  const windows=[...sizes,[396,756],[454,480],[760,480],[509,641],[510,641],[509,711],[510,711],
    ...[560,561,570,571,640,641,665,666,710,711,736,737].map(h=>[396,h])]
  for(const [w,h] of windows)for(const scale of densities){
    await resize(w,h,scale)
    const name=w+'x'+h+'-'+scale
    const rows=await run(sweep)
    if([1,2].includes(scale)&&[480,756].includes(h)){
      await run(()=>{launchTest.render({bench:true})})
      await capture('start-'+name)
      if(w===396&&h===480){
        for(const [key,options] of [['off',{bench:false}],['busy',{bench:true,busy:true}],
          ['following',{following:true,live:true,bench:true}]]){
          await run(m=>{launchTest.render(m)},options)
          await capture(key+'-'+name)
        }
      }
    }
    for(const row of rows){
      results.push({w,h,scale,...row})
      assert.deepEqual(row.errors,[],name+' '+JSON.stringify(row))
    }
    if(sizes.some(([width,height])=>w===width&&h===height))await interactions(run,key)
  }
  assert.equal(await run(()=>{launchTest.render(null);return launchTest.slot.childNodes.length}),0)
  return results
})
