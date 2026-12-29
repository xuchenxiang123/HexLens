'use strict'
// electron tests/experience-entry-scenes.cjs <输出目录>
// 使用真实离线页面、表单和键盘。隔离会话中只保存合成样例，不提供桌面预载或外网。
const {app,BrowserWindow}=require('electron')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-entry-'))
const out=path.resolve(process.argv[2]||scratch)
const root=path.resolve(__dirname,'../app')
const sizes=[[396,480],[454,756],[760,756]],dprs=[1,1.25,1.5,1.75,2]
const errors=[],results=[],movements=[],catalog=[]
const name='灯笼接应与开团保护'.repeat(4).slice(0,28)
let step=''
app.disableHardwareAcceleration()
app.setPath('userData',scratch)
app.setPath('sessionData',scratch)
app.commandLine.appendSwitch('force-device-scale-factor','1')
app.on('window-all-closed',()=>{})
app.dock?.hide()
function geometry(){
  const dialog=document.getElementById('dialog')
  const layer=dialog.open?dialog:!document.getElementById('draft').hidden?document.getElementById('draft'):document.getElementById('shell')
  const limits=layer.getBoundingClientRect(),focus=document.activeElement
  const key=el=>el.id||el.dataset?.a||el.className||el.tagName
  const visible=el=>!!el.getClientRects().length&&el.checkVisibility({visibilityProperty:true,opacityProperty:true})
  const over=[],hidden=[],badNames=[]
  const label=el=>String(key(el)).slice(0,60)
  for(const el of layer.querySelectorAll('button,summary,h2,h3,summary b,.xpSignal,.xpFact>div,.xpCheck>div,.blLine,.blRound,.blTools,.blField,.blAlert,.blGroup,.draftPath,.pathStrip strong,.xpDraft dd,.xpCatalogEntry,.xpOdds table,.modalTitle,#inside,#draftPlan,#draftBody,#blResults')){
    if(!visible(el))continue
    const box=el.getBoundingClientRect()
    if(!box.width||!box.height)continue
    if(box.left<limits.left-1||box.right>limits.right+1)over.push('出界 '+label(el))
    if(el.clientWidth&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1&&
      !['auto','scroll'].includes(getComputedStyle(el).overflowY)))hidden.push(label(el))
    if(el.matches('button,summary')&&!el.textContent.trim()&&!el.getAttribute('aria-label')&&!el.title)badNames.push(label(el))
  }
  const inPanel=dialog.open&&dialog.contains(focus)
  const location=focus.getBoundingClientRect()
  const activeVisible=focus!==document.body&&visible(focus)&&location.top>=limits.top-1&&location.bottom<=limits.bottom+1&&
    document.elementFromPoint((location.left+location.right)/2,(location.top+location.bottom)/2)?.closest('button,input,select,summary,textarea,[tabindex]')===focus
  const area=dialog.open?document.getElementById('inside'):layer
  return {over,hidden,badNames,area:area.scrollWidth-area.clientWidth,
    focus:label(focus),inPanel,activeVisible:!!activeVisible,modal:dialog.open,ratio:devicePixelRatio}
}
const state=()=>({dialog:document.getElementById('dialog').open,
  focused:document.activeElement.id||document.activeElement.dataset?.a||document.activeElement.tagName,
  error:document.getElementById('err')?.innerText||'',title:document.querySelector('.modalTitle h2')?.innerText})
const selector=(a,v)=>'[data-a="'+a+'"]'+(v===undefined?'':'[data-v="'+v+'"]')
function searchRoster(){
  // 每次从图鉴顶端输入一条真实的英雄与玩法名。报告操作入口的可见范围，避免把仅存在于 DOM 当作可点击。
  const q=document.getElementById('blSearch'),box=document.getElementById('inside')
  const summary={rows:0,wrong:[],clipped:[],minRoom:Infinity}
  const enter=text=>{
    q.value=text
    q.dispatchEvent(new Event('input',{bubbles:true}))
    box.scrollTop=0
  }
  for(const r of HexBuilds.pack().builds){
    enter(r.hero+' '+r.name)
    const list=document.querySelectorAll('#blResults .xpCatalogEntry')
    summary.rows++
    const first=list[0]
    if(!first||first.dataset.uid!==r.id){summary.wrong.push(r.id);continue}
    const buttons=[...first.querySelectorAll('.xpCatalogActions button')]
    const area=box.getBoundingClientRect()
    const room=Math.floor(area.bottom-first.querySelector('.xpCatalogActions').getBoundingClientRect().bottom)
    summary.minRoom=Math.min(summary.minRoom,room)
    if(room<0||buttons.length!==3||!buttons.every(b=>{
      const rect=b.getBoundingClientRect()
      return document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)===b
    }))summary.clipped.push([r.id,room])
  }
  enter('')
  return summary
}
async function exercise(w,h,dpr){
  const id=[w,h,dpr].join('-'),title=t=>id+' '+t
  const win=new BrowserWindow({width:w,height:h,useContentSize:true,show:false,frame:false,skipTaskbar:true,
    webPreferences:{partition:'experience-entry-'+id,offscreen:true,sandbox:true,nodeIntegration:false,
      contextIsolation:true,backgroundThrottling:false}})
  const page=win.webContents,driver=page.debugger
  page.setWindowOpenHandler(()=>({action:'deny'}))
  page.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{errors.push('外部请求');cb({cancel:true})})
  page.on('console-message',d=>{if(d.level==='error'||d.level===3)errors.push(d.message.slice(0,140))})
  page.on('render-process-gone',()=>errors.push('渲染进程退出'))
  const run=(fn,...args)=>page.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')')
  const flush=()=>run(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true)))))
  const text=q=>run(q=>document.querySelector(q)?.innerText||'',q)
  async function focus(q){
    const seen=await run(q=>{
      const el=document.querySelector(q)
      if(!el||el.disabled||!el.checkVisibility())return [false,'未显示或不可用']
      el.scrollIntoView({block:'center',behavior:'instant'})
      el.focus({preventScroll:true})
      const b=el.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)
      return [el===document.activeElement&&(hit===el||el.contains(hit)),hit?.tagName]
    },q)
    assert.ok(seen[0],title(q+' 未命中 '+seen[1]))
  }
  async function key(code,shift=false){
    const [windowsVirtualKeyCode,key,text]={Tab:[9,'Tab',''],Enter:[13,'Enter','\r'],Space:[32,' ',' '],Escape:[27,'Escape','']}[code]
    const p={code,key,windowsVirtualKeyCode,modifiers:shift?8:0}
    await driver.sendCommand('Input.dispatchKeyEvent',{...p,type:text?'keyDown':'rawKeyDown',text})
    await driver.sendCommand('Input.dispatchKeyEvent',{...p,type:'keyUp'})
    await run(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(true))))
  }
  async function action(a,v,how='Enter',scope=''){
    const q=scope+selector(a,v)
    step=title(a+' '+(v||''))
    await focus(q)
    await key(how)
    const after=await run(state)
    if(after.error)throw Error(step+' '+after.error)
    movements.push({id,a,focus:after.focused,dialog:after.dialog})
  }
  async function enter(q,value){
    step=title(q)
    await focus(q)
    await run(q=>document.querySelector(q).select(),q)
    await driver.sendCommand('Input.insertText',{text:value})
    assert.equal(await run(q=>document.querySelector(q).value,q),value,title(q))
    assert.ok(await run(q=>document.activeElement===document.querySelector(q),q),title(q+' 输入后失焦'))
  }
  async function shot(label,save=false){
    step=title(label)
    await flush()
    const seen=await run(geometry)
    assert.equal(seen.ratio,dpr)
    results.push({id,label,...seen})
    if(save&&(dpr===1&&w!==760||dpr===2&&w===760)){
      assert.ok(!win.isVisible())
      const {data}=await driver.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:true})
      const png=Buffer.from(data,'base64')
      assert.ok(Math.abs(png.readUInt32BE(16)-w*dpr)<=1&&Math.abs(png.readUInt32BE(20)-h*dpr)<=1)
      fs.writeFileSync(path.join(out,label+'-'+w+'.png'),png)
    }
    return seen
  }
  try{
    await win.loadFile(path.join(root,'index.html'))
    driver.attach('1.3')
    await driver.sendCommand('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:dpr,mobile:false})
    await driver.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true})
    await flush()
    assert.deepEqual(await run(()=>[innerWidth,innerHeight,devicePixelRatio]),[w,h,dpr])
    assert.ok(await run(()=>!window.lens&&document.querySelector('.pathStrip')!==null))
    await action('paths',undefined,'Enter','.pathStrip')
    await shot('paths',true)
    await key('Tab')
    assert.equal((await run(state)).focused,'buildBrowse')
    await key('Enter')
    await shot('catalog',true)
    const measured=await run(searchRoster)
    catalog.push({id,...measured})
    assert.deepEqual(measured.wrong,[],title('组合检索结果与原条目不一致'))
    assert.deepEqual(measured.clipped,[],title('内置玩法首条操作应在首屏且可点'))
    await action('buildNext')
    assert.equal((await run(state)).focused,'blSearch')
    await key('Tab')
    assert.equal((await run(state)).focused,'blTag')
    await key('Tab',true)
    assert.equal((await run(state)).focused,'blSearch')
    await action('buildPrev')
    await enter('#blSearch','本期未收录的英雄')
    assert.match(await text('#blResults'),/暂无匹配/)
    await shot('empty')
    await enter('#blSearch','寒冰')
    assert.match(await text('#blResults'),/大法师居家办公/)
    await action('buildStarRaw','h22-ashe','Space')
    assert.ok(await run(()=>document.activeElement.getAttribute('aria-pressed')==='true'))
    const starred=await shot('starred',true)
    assert.ok(starred.activeVisible&&starred.inPanel)
    await action('buildListFavorites')
    const count=()=>run(()=>document.querySelectorAll('#blResults article').length)
    assert.equal(await count(),1)
    await action('buildStarRaw','h22-ashe','Space')
    assert.equal(await count(),0)
    const empty=await shot('unstarred')
    assert.equal(empty.focus,'xpCatalogHead')
    await action('buildBrowse')
    await enter('#blSearch','艾希')
    await action('buildSee','h22-ashe')
    await shot('library-detail',true)
    await action('buildOddsRaw','h22-ashe')
    assert.match(await text('#blOdds'),/累计结果/)
    await shot('odds-input',true)
    await enter('#blGroups','不在本期的强化')
    assert.match(await text('#blOddsError'),/不在|无效/)
    assert.doesNotMatch(await text('#blOdds'),/%/)
    await enter('#blGroups','大法师')
    assert.match(await text('#blOdds'),/全部集齐/)
    await focus('#blOdds summary')
    await key('Space')
    assert.ok(await run(()=>document.querySelector('#blOdds details').open))
    await shot('odds-result',true)

    await action('buildBrowse')
    await enter('#blSearch','锤石')
    await action('buildCloneRaw','h412-lantern')
    await enter('#bl-name',name)
    await shot('clone',true)
    await action('buildPreview')
    assert.match(await text('#blPreview'),/无需核心强化/)
    assert.ok(await run(()=>!document.getElementById('blConfirm').hidden))
    await shot('preview',true)
    await enter('#bl-summary','按本局情况决定由谁接灯笼。')
    assert.ok(await run(()=>document.getElementById('blConfirm').hidden&&!document.getElementById('blPreview').childElementCount))
    await action('buildPreview')
    await action('buildCommit')
    assert.ok((await text('#inside')).includes(name))
    await shot('personal',true)
    const mine=await run(()=>document.querySelector('#inside [data-a="buildEdit"]').dataset.v)
    assert.match(mine,/^u-/)
    await action('buildSee',mine)
    await shot('long-title',true)
    await action('buildBack')
    await action('buildPersonal')
    await action('buildIdea')
    await enter('#blIdea','英雄索拉卡，名称：王冠祈愿，必拿王冠之重，任选纯粹主义者 - 术师或尤里卡，必买月石再生器，待核大招面板')
    await action('buildParse')
    const preview=await text('#blPreview')
    assert.match(preview,/王冠之重/)
    assert.match(preview,/另选其一/)
    await shot('research',true)
    await key('Escape')
    assert.ok(!(await run(state)).dialog)
    await action('settings')
    await action('buildCenter')
    assert.match(await text('#inside'),/本局固定在/)
    assert.ok(await run(()=>!document.querySelector('[data-a="buildCheck"]')))
    await action('buildMode','minimal')
    await shot('center',true)
    await action('buildMode','smart')
    await key('Escape')
    assert.ok(!(await run(state)).dialog)
    await action('draftToggle')
    assert.equal((await run(state)).focused,'draftQuery')
    await enter('#draftQuery','锤石')
    await key('Enter')
    assert.match(await text('.draftSummary'),/强度排名[\s\S]*历史胜率/)
    const draftPlan=selector('draftChoose',mine)
    await focus(draftPlan)
    await key('Tab',true)
    assert.ok(await run(()=>document.activeElement.tagName==='SUMMARY'))
    await key('Space')
    await shot('draft-expand',true)
    await key('Tab')
    assert.ok(await run(id=>document.activeElement.dataset.v===id,mine))
    await key('Enter')
    assert.ok((await text('#draftPlan')).includes(name))
    await shot('draft-chosen',true)
    await action('draftManual')
    if(await run(()=>!!document.querySelector('[data-a="discard"]')))await action('discard')
    assert.ok((await text('.pathStrip')).includes(name))
    await shot('main-long',true)
    await action('paths',undefined,'Enter','.pathStrip')
    assert.match(await text('.xpPath[open]'),/无需核心强化/)
    await shot('selected',true)
    await key('Escape')
    await action('archive')
    await action('tab','review')
    assert.match(await text('#page'),/流派复盘/)
    assert.ok(await run(()=>!document.querySelector('#page .xpPath button')))
    await shot('review',true)
    await action('buildHistory')
    await focus('#blHist0')
    await key('Space')
    assert.ok(await run(()=>document.getElementById('blHist0').checked))
    await action('buildCompare')
    assert.match(await text('#blHistory'),/共 1 条快照/)
    assert.ok((await text('#blHistory')).includes(name))
    await shot('compare',true)
    await key('Escape')
    assert.ok(!(await run(state)).dialog)
    assert.ok(!win.isVisible())
  }catch(e){
    console.error(step,await run(state))
    throw e
  }finally{
    if(driver.isAttached())driver.detach()
    win.destroy()
  }
}
async function main(){
  fs.mkdirSync(out,{recursive:true})
  try{
    for(const dpr of dprs)for(const [w,h] of sizes)await exercise(w,h,dpr)
    assert.deepEqual(errors,[])
    const issues=results.filter(v=>v.over.length||v.badNames.length||v.area>1)
    assert.deepEqual(issues.slice(0,2),[])
    assert.deepEqual(results.filter(v=>!v.activeVisible||v.hidden.length).slice(0,2),[])
    console.log('PASS',results.length,'入口场景，',catalog.reduce((n,x)=>n+x.rows,0),'次图鉴组合检索，焦点与首屏余量见 checks.json')
  }finally{
    fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({results,movements,errors,catalog},null,2))
  }
}
const timeout=setTimeout(()=>{console.error(step+' 超时');app.exit(1)},120000)
app.whenReady().then(main).then(()=>{clearTimeout(timeout);app.exit(0)}).catch(e=>{console.error(e);app.exit(1)})
