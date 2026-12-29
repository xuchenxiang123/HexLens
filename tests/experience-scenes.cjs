'use strict'
// electron tests/experience-scenes.cjs <截图目录> [缩放倍数]
// 只在隐藏测试页中给现有选人和流派对话框填入主控样例，入口仍由主控接线。
// 悬浮层使用原有页面、布局和 IPC。没有客户端、全局快捷键、网络或抓屏。
const {app,BrowserWindow,session}=require('electron')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {setTimeout:wait}=require('node:timers/promises')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const {experience:X,row,ashe,offers,play,builds}=require('./experience-fixtures.cjs')
const {ribbonBox}=require('../app/assistant.cjs')
const root=path.resolve(__dirname,'../app')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-scenes-'))
const out=path.resolve(process.argv[2]||tmp)
const scale=Number(process.argv[3]||1)
assert.ok([1,1.25,1.5,1.75,2].includes(scale))
fs.mkdirSync(out,{recursive:true})
app.setPath('userData',tmp);app.setPath('sessionData',tmp)
app.disableHardwareAcceleration();app.dock?.hide()
app.on('window-all-closed',()=>{})
app.commandLine.appendSwitch('force-device-scale-factor','1')
const errors=[],results={scale,main:[],draft:[],hud:[],keyboard:[]}
const read=file=>fs.readFileSync(path.join(root,file),'utf8')
const object=(win,fn,...args)=>win.webContents.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')')
function windowFor(overlay=false){
  const win=new BrowserWindow({show:false,frame:false,transparent:overlay,focusable:!overlay,skipTaskbar:true,
    width:454,height:756,useContentSize:true,webPreferences:{sandbox:true,backgroundThrottling:false,
      contextIsolation:true,nodeIntegration:false,offscreen:true,...(overlay?{preload:path.join(root,'overlay-preload.cjs')}:{})}})
  const w=win.webContents
  w.on('console-message',d=>{if(d.level==='error'||d.level===3)errors.push(d.message.slice(0,120))})
  w.on('render-process-gone',()=>errors.push('renderer exited'))
  w.setWindowOpenHandler(()=>({action:'deny'}))
  if(overlay)win.setIgnoreMouseEvents(true)
  return win
}
// macOS 的离屏设备比例不一定遵从启动参数。单独指定当前页的 DPR 并在测量时复核。
async function size(win,width,height){
  win.setContentSize(width,height)
  const driver=win.webContents.debugger
  if(!driver.isAttached())driver.attach('1.3')
  await driver.sendCommand('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false})
  await object(win,frames)
  const actual=await object(win,()=>[innerWidth,innerHeight,devicePixelRatio])
  assert.deepEqual(actual,[width,height,scale])
}
async function capture(win,key){
  assert.ok(!win.isVisible())
  const wc=win.webContents
  wc.invalidate()
  await wait(65)
  const frame=await wc.debugger.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:true})
  const image=Buffer.from(frame.data,'base64')
  const [w,h]=await object(win,()=>[innerWidth,innerHeight])
  assert.ok(Math.abs(image.readUInt32BE(16)-w*scale)<=1&&Math.abs(image.readUInt32BE(20)-h*scale)<=1,key+' DPR')
  fs.writeFileSync(path.join(out,key+'.png'),image)
}
const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))

// 比较前后用同一个选人容器和同一条已求值路线，按钮由原有预选逻辑管理。
function choose(data){
  const q=selector=>document.querySelector(selector)
  const {hero,id}=data
  const baseline=HexPaths
  window.HexPaths={...baseline,evaluate:(D,s)=>{
    const v=baseline.evaluate(D,s)
    return s.hero===hero?{...v,rows:data.rows}:v
  }}
  if(q('#draft').hidden)q('[data-a=draftToggle]').click()
  q('[data-a=draftClear]')?.click()
  if(!q('.draftRow'))q('[data-a=draftList]')?.click()
  q('.draftRow [data-a=draftHero][data-v="'+hero+'"]').click()
  q('.draftPath [data-v="'+id+'"]').click()
  window.HexPaths=baseline
  return q('#draftPlan').textContent
}
function draftPreview(rows){
  const main=document.getElementById('draftList')
  for(const r of rows){
    const b=HexExperience.brief(r,{scene:'start'})
    const path=main.querySelector('[data-v="'+r.id+'"]').closest('.draftPath')
    const requirement=path.querySelector('summary small')
    requirement.classList.add('xpRequirement')
    requirement.textContent=r.gear.length?b.status+' · '+b.detail:b.status
    // 用文本范围复核真实字形。常用短牌名不能被均衡换行拆散。
    for(const name of [...r.core,...r.alt,...(r.anyOf||[]).flat(),...r.gear]){
      const i=requirement.textContent.indexOf(name)
      if(i<0||name.length>10||name.includes(' '))continue
      const range=document.createRange()
      range.setStart(requirement.firstChild,i);range.setEnd(requirement.firstChild,i+name.length)
      if(range.getClientRects().length>1)throw Error('名称被拆分 '+name)
    }
    const info=path.querySelectorAll('p')
    if(info[1])info[1].textContent=b.status
    if(info[2]&&r.gear.length)info[2].textContent=b.detail
  }
  const button=main.querySelector('.draftPath.picked button')
  const {left,top,width,height,bottom}=button.getBoundingClientRect()
  return {overflow:main.scrollWidth-main.clientWidth,visible:bottom<=main.getBoundingClientRect().bottom+1,
    label:button.previousElementSibling.querySelector('small').textContent,
    target:document.elementFromPoint(left+width/2,top+height/2)?.closest('button')===button}
}
function render(records,options){
  const d=document.getElementById('dialog')
  if(!d.open)document.querySelector('.pathStrip').click()
  const inside=document.getElementById('inside')
  if(!inside)throw Error('需要现有流派对话框')
  d.querySelector('h2').textContent=options.readOnly?'复盘 · 当时的条件':'选择流派'
  inside.innerHTML=records.map((r,i)=>HexExperience.detail(r,{...options,active:i===0&&!!r.id,open:i===0})).join('')
  inside.scrollTop=0
  return inside.querySelector('.xpPath').outerHTML
}
function inspect(){
  const main=document.querySelector('#inside')
  const area=main.getBoundingClientRect()
  const issues=[]
  for(const el of main.querySelectorAll('.xpPath,.xpPath *')){
    const r=el.getBoundingClientRect()
    if(!r.width||!r.height)continue
    if(r.left<area.left-1||r.right>area.right+1||el.scrollWidth>el.clientWidth+1)issues.push('overflow '+el.className+' '+el.tagName)
    if(el.matches('button')&&(r.height<28||r.width<28))issues.push('small button')
    if(el.matches('.xpCheck')){
      const rects=Array.from(el.children,node=>node.getBoundingClientRect())
      if(rects.slice(1).some((n,i)=>n.left<rects[i].right-1))issues.push('overlap')
    }
  }
  const buttons=[...main.querySelectorAll('.xpPath[open] button')]
  const hit=buttons.every(el=>{
    const r=el.getBoundingClientRect()
    return r.bottom<area.bottom+1&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===el
  })
  return {width:innerWidth,height:innerHeight,ratio:devicePixelRatio,issues,hit,buttons:buttons.map(b=>b.dataset.a),
    signal:main.querySelector('.xpSignal')?.textContent,unsafe:!!main.querySelector('img,iframe,a,script,[onclick],[onerror]')}
}
async function keyboard(win){
  const w=win.webContents
  // 隐藏页不接管操作系统焦点。在本测试页内模拟键盘焦点和浏览器默认按键行为。
  const browser=w.debugger
  assert.ok(browser.isAttached())
  await browser.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true})
  const key=async code=>{
    const key=code==='Space'?' ':code,windowsVirtualKeyCode={Enter:13,Tab:9,Space:32}[code]
    const text={Enter:'\r',Space:' ',Tab:''}[code]
    const input={code,key,windowsVirtualKeyCode}
    await browser.sendCommand('Input.dispatchKeyEvent',{...input,type:text?'keyDown':'rawKeyDown',text})
    await browser.sendCommand('Input.dispatchKeyEvent',{...input,type:'keyUp'})
    await wait(35)
  }
  const state=()=>object(win,()=>({open:[...document.querySelectorAll('details.xpPath')].map(n=>n.open),
    focused:document.activeElement.dataset.a||document.activeElement.tagName,
    visible:document.activeElement.matches(':focus-visible')}))
  await object(win,()=>document.querySelector('.xpPath>summary').focus())
  await key('Enter')
  const closed=await state()
  assert.deepEqual(closed.open,[false,false])
  await key('Space')
  const expanded=await state()
  assert.deepEqual(expanded.open,[true,false])
  await key('Tab')
  const star=await state()
  assert.equal(star.focused,'buildStar')
  assert.ok(star.visible)
  await object(win,()=>document.querySelectorAll('.xpPath>summary')[1].focus())
  await key('Enter')
  const next=await state()
  assert.deepEqual(next.open,[false,true])
  assert.equal(next.focused,'SUMMARY')
  results.keyboard.push(closed,expanded,star,next)
  await browser.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:false})
}
async function main(){
  const win=windowFor(),w=win.webContents
  await win.loadFile(path.join(root,'index.html'))
  for(const file of ['build-match.js','experience-paths.js'])await w.executeJavaScript(read(file))
  await w.insertCSS(read('experience-paths.css'))
  const usable=builds.filter(b=>!['review','invalid'].includes(b.status))
  const examples=usable.map(b=>row(play(b.id)))
  const thresh=row(offers(3).s),lantern=row(play('h412-lantern'))
  const crown=row(play('h16-crown-wish',{picked:['王冠之重'],items:['月石再生器']}))
  const long='非常长的个人流派名称'.repeat(5)+'<img src=x onerror=bad>'
  const pending=ashe();delete pending.buildInputs['h22-ashe'].hasteR
  const cases=[
    ['thresh',[thresh,lantern]],['lantern',[lantern,thresh]],['ashe',[row(ashe())]],
    ['unknown',[row(pending)]],['crown',[crown]],['review',[row(ashe(234,234))]],
    ['long',[{...thresh,name:long,tip:'X'.repeat(400),summary:'中'.repeat(50)}]],
    ['empty',[{flow:true}]]
  ]
  for(const [width,height] of [[396,480],[454,756],[760,756]]){
    await size(win,width,height)
    for(const target of [lantern,thresh,crown,row(ashe())]){
      const rows=[target,...examples.filter(r=>r.hero===target.hero&&r.id!==target.id)]
      const selected=await object(win,choose,{hero:target.hero,id:target.id,rows})
      assert.ok(selected.includes(target.name))
      const v=await object(win,draftPreview,rows)
      const start=X.brief(target,{scene:'start'})
      assert.equal(v.label,target.gear.length?start.status+' · '+start.detail:start.status)
      assert.ok(v.overflow<=1&&v.visible&&v.target,JSON.stringify(v))
      results.draft.push({width,height,id:target.id,...v})
      if(target===lantern&&width===396||target===crown&&width===760)await capture(win,'draft-'+width)
    }
    await object(win,()=>document.querySelector('[data-a=draftToggle]').click())
    for(const [label,items] of cases){
      const options={manual:true,readOnly:label==='review',favorite:label==='thresh'}
      await object(win,render,items,options)
      const info=await object(win,inspect)
      assert.deepEqual([info.width,info.height],[width,height])
      assert.ok(!info.unsafe,JSON.stringify(info))
      assert.deepEqual(info.issues,[],label+' '+width+' '+info.issues)
      if(label!=='long')assert.ok(info.hit,label+' '+width+' actions')
      assert.equal(info.signal,X.brief(items[0]).status)
      if(options.readOnly)assert.equal(info.buttons.length,0)
      results.main.push({label,...info})
      if(width===454||width===396&&['ashe','lantern','crown'].includes(label))await capture(win,label+'-'+width)
      if(label==='thresh'&&width===396)await keyboard(win)
      if(label==='ashe'){
        await object(win,()=>{for(const node of document.querySelectorAll('.xpMore'))node.open=true})
        assert.deepEqual((await object(win,inspect)).issues,[])
      }
    }
    // 每位首批英雄直接检查完整清单，没有联网上下文。
    const failures=await object(win,models=>{
      const area=document.getElementById('inside'),fail=[]
      for(const r of models){
        area.innerHTML=HexExperience.detail(r,{open:true})
        for(const el of area.querySelectorAll('details'))el.open=true
        if(area.scrollWidth>area.clientWidth+1||[...area.querySelectorAll('.xpPath *')].some(el=>
          el.clientWidth>0&&el.scrollWidth>el.clientWidth+1))fail.push(r.id)
      }
      return fail
    },examples)
    assert.deepEqual(failures,[])
    await object(win,()=>document.querySelector('#dialog').close())
  }
  results.routes=examples.length
  win.destroy()
}
function layout(){
  const labels=[...document.querySelectorAll('b,span,small,footer')]
  const cards=[...document.querySelectorAll('aside')]
  const clipped=labels.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.innerText)
  const positions=cards.map(el=>el.getBoundingClientRect())
  return {names:cards.map(el=>el.querySelector('b').textContent),grades:cards.map(el=>el.querySelector('strong').textContent),
    clipped,clear:positions.every((r,i)=>r.left>=0&&r.right<=innerWidth+1&&(!i||r.left>positions[i-1].right)),
    lines:labels.map(n=>n.textContent),ratio:devicePixelRatio}
}
async function overlay(){
  const win=windowFor(true),wc=win.webContents
  await win.loadFile(path.join(root,'overlay.html'))
  const focus=row(ashe()),model=[]
  for(const n of [3,4]){
    const {data}=offers(n)
    const cards=data.cards.map((c,i)=>({...c,x:.5+(i-(n-1)/2)*(n===3?.33:.28)*9/16}))
    model.push(['cards-'+n,{cards,show:data.show}])
  }
  for(const scene of ['battle','dead','inspect','revive']){
    const s=X.brief(focus,{scene:scene==='revive'?'battle':scene})
    const detail=['dead','inspect'].includes(scene)
    model.push([scene,{cards:[],scene:detail?'gear':'idle',tag:scene==='dead'?'复活前':scene==='inspect'?'查看':'关注',
      status:detail?s.title:[s.title,s.status].join(' · '),gear:detail?s.status:'',counter:s.detail}])
  }
  let id=0
  for(const [width,height] of [[1280,720],[1920,1080],[3840,2160]]){
    const area={x:0,y:0,width:Math.round(width/scale),height:Math.round(height/scale)}
    for(const [label,payload] of model){
      const {cards}=payload
      const box=ribbonBox({w:width,h:height},area,cards.length)
      await size(win,box.width,box.height)
      const reply=once(wc.ipc,'ribbon-layout')
      wc.send('ribbon',payload,++id)
      const [,ack]=await reply
      assert.equal(ack,id)
      const info=await object(win,layout)
      assert.deepEqual(info.names,cards.map(c=>c.name))
      assert.deepEqual(info.grades,cards.map(c=>c.value))
      assert.ok(info.clear&&box.y+box.height<=Math.floor(area.height*(cards.length?.158:.17)))
      assert.deepEqual(info.clipped,[],JSON.stringify({label,width,scale,clipped:info.clipped}))
      if(!cards.length){
        assert.match(info.lines.join(' '),/R 差 42 秒、E 差 42 秒/)
        assert.equal(info.lines.length,['dead','inspect'].includes(label)?3:1)
      }
      results.hud.push({label,width,height,box,...info})
      if(width===1920)await capture(win,'hud-'+label)
    }
  }
  win.destroy()
}
async function run(){
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{
    errors.push('意外外部请求');cb({cancel:true})
  })
  await main()
  await overlay()
  assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(out,'scenes.json'),JSON.stringify(results,null,2))
  console.log('PASS',JSON.stringify({scale,dpr:results.main[0].ratio,main:results.main.length,
    draft:results.draft.length,hud:results.hud.length,keyboard:results.keyboard.length,routes:results.routes}))
}
setTimeout(()=>{console.error('experience scene timeout');app.exit(1)},45000)
app.whenReady().then(run).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)})
