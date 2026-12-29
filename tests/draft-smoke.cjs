'use strict'
// 运行真实主窗和沙箱预载，仅使用隔离数据。禁止系统快捷键、联网和真实本机对局。
const {app,globalShortcut,net}=require('electron')
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hexlens-draft-'))
const out=path.resolve(process.argv[2]||dir),root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
app.setPath('userData',dir)
app.setPath('sessionData',dir)
app.dock?.hide()
app.disableHardwareAcceleration()
fs.mkdirSync(out,{recursive:true})
globalShortcut.register=()=>true
globalShortcut.unregister=()=>{}
const errors=[]
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream')
const watcher=require(path.join(root,'draft-watch.cjs')),factory=watcher.createDraftWatch
let child,t=0,seq=0,count=0
// 只替换 Win32 管道的另一端，真实控制器、IPC、渲染器与前台限制仍在运行。
watcher.createDraftWatch=(heroes,send)=>factory(heroes,send,{platform:'win32',now:()=>t,launch(){
  count++;seq=0
  child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:null,
    kill(){this.exitCode=0;this.emit('close')}})
  child.stdin.once('finish',()=>child.kill())
  return child
}})
async function frame(kind,id=0){
  t+=450
  child.stdout.write(JSON.stringify({kind,id,seq:++seq,ms:t})+'\n')
  await wait(55)
}
net.fetch=async()=>{errors.push('联网');throw Error('unexpected network')}
let player='亚索',reads=0
require(path.join(root,'game.cjs')).readLive=async()=>{
  reads++
  return {time:17,mode:'KIWI',blue:[{name:player,items:[],itemIds:[]}],red:[],gamePatch:'26.24'}
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
app.once('browser-window-created',(_,win)=>{
  win.show=win.showInactive=()=>{}
  const w=win.webContents
  win.setSize(454,756)
  w.on('console-message',d=>{if(d.level==='error')errors.push(d.message)})
  w.once('did-finish-load',()=>run(win,w).then(()=>{console.log('DRAFT PASS');app.exit(0)})
    .catch(e=>{console.error(e,errors);app.exit(1)}))
})
async function run(win,w){
  const js=source=>w.executeJavaScript(source)
  const click=async(a,v)=>{
    const q='[data-a="'+a+'"]'+(v===undefined?'':'[data-v="'+v+'"]')
    await js('document.querySelector('+JSON.stringify(q)+').click()')
    await wait(45)
  }
  const search=text=>js('document.querySelector("#draftQuery").value='+JSON.stringify(text)+';document.querySelector("#draftQuery").dispatchEvent(new Event("input"))')
  const contents=q=>js('document.querySelector('+JSON.stringify(q)+')?.innerText')
  const snap=async name=>{
    await w.capturePage(undefined,{stayHidden:true,stayAwake:true})
    await wait(150)
    assert.deepEqual(await js(`[...document.querySelectorAll('#bar,#draft,#draftList,#draftSide,#draftBody,.draftRow,.draftSummary,#draftPins,#draftPlan,.draftPath')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.id)`),[])
    const img=await w.capturePage()
    assert.ok(!img.isEmpty())
    fs.writeFileSync(path.join(out,name+'.png'),img.toPNG())
  }
  await wait(300)
  const before=await contents('#page')
  await snap('draft-home')
  await click('draftToggle')
  assert.equal(await js('document.querySelectorAll(".draftRow").length'),173)
  await snap('draft-ranking')
  assert.equal(count,0)
  await click('draftRequest')
  assert.match(await contents('#inside'),/不保存、不上传/)
  await snap('draft-permission')
  await click('dismiss')
  assert.equal(count,0)
  await click('draftRequest')
  const visible=win.isVisible,focused=win.isFocused
  win.isVisible=win.isFocused=()=>true
  await click('draftAccept')
  win.isVisible=visible;win.isFocused=focused
  assert.equal(count,1)
  await frame('waiting');await frame('selecting')
  await frame('frame',157)
  assert.equal(await contents('.draftSummary'),undefined)
  await frame('frame',157)
  assert.match(await contents('.draftSummary'),/亚索/)
  assert.match(await contents('#draftSignal'),/识别到 亚索/)
  await snap('draft-recognized')
  await frame('frame',103)
  assert.equal(await contents('.draftSummary'),undefined)
  await frame('frame',103)
  assert.match(await contents('.draftSummary'),/阿狸/)
  await frame('frame',0)
  assert.equal(await contents('.draftSummary'),undefined)
  await frame('frame',157);await frame('frame',157);await frame('paused')
  assert.match(await contents('#draftSignal'),/暂停/)
  assert.doesNotMatch(await contents('#draftSignal'),/识别到/)
  await frame('frame',157);await frame('frame',157);await frame('covered')
  assert.equal(await contents('.draftSummary'),undefined)
  await click('draftStop')
  assert.ok(child.stdin.writableEnded)
  await frame('frame',157);await frame('frame',157)
  assert.equal(await contents('.draftSummary'),undefined)
  await click('draftRequest')
  win.isVisible=win.isFocused=()=>true
  await click('draftAccept')
  win.isVisible=visible;win.isFocused=focused
  assert.equal(count,2)
  await click('draftToggle')
  assert.ok(child.stdin.writableEnded)
  await click('draftToggle')
  for(const name of ['亚索','阿狸','易'])await click('draftPin',name)
  await click('draftPin','盖伦')
  assert.match(await contents('#toast'),/最多/)
  assert.equal(await js('document.querySelectorAll("#draftPins>div").length'),3)
  await click('draftBand','high')
  await search('yASUo')
  await js(`document.querySelector('#draftQuery').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))`)
  assert.match(await contents('.draftSummary'),/61\.8%/)
  await click('draftChoose','hit')
  assert.match(await contents('#draftPlan'),/亚索 \/ 普攻特效/)
  await js('document.querySelector(".draftPath summary").click()')
  await snap('draft-path')
  win.setSize(760,756);await wait(150)
  assert.equal(await js('document.querySelectorAll("#draftSide .draftRow").length'),173)
  assert.match(await contents('#draftSide .current'),/亚索/)
  assert.equal(await js('document.querySelector(".draftPath details").open'),true)
  await snap('draft-split')
  await search('阿狸')
  assert.match(await contents('#draftSide .draftRow'),/阿狸/)
  assert.match(await contents('.draftSummary'),/亚索/)
  await js("document.querySelector('#draftSide .draftRow button').click()")
  assert.match(await contents('.draftSummary'),/阿狸/)
  assert.match(await contents('#draftPlan'),/亚索 \/ 普攻特效/)
  await js("document.querySelector('#draftPlan .planned').click()")
  assert.match(await contents('.draftSummary'),/亚索/)
  await js('document.querySelector(".draftPath summary").click()')
  win.setSize(396,480);await wait(150)
  assert.equal(await js('document.querySelectorAll("#draftSide .draftRow").length'),0)
  assert.equal(await js('document.querySelector(".draftPath details").open'),true)
  await snap('draft-small')
  assert.ok(await js(`document.querySelector('.draftPath button').getBoundingClientRect().bottom<=document.querySelector('#draftList').getBoundingClientRect().bottom`))
  await click('draftList')
  await snap('draft-small-list')
  await click('draftRequest')
  assert.ok(await js(`document.querySelector('[data-a=draftAccept]').getBoundingClientRect().bottom<=document.querySelector('#inside').getBoundingClientRect().bottom`))
  await snap('draft-small-consent')
  await click('dismiss')
  await click('draftToggle')
  assert.equal(await contents('#page'),before)
  assert.equal(reads,0)
  assert.equal(await js('localStorage.length'),0)
  await click('draftToggle')
  await click('draftConnect')
  await click('toggleLive')
  assert.equal(await js('document.querySelector("#draft").hidden'),true)
  assert.match(await contents('.pathStrip'),/待确认 · 普攻特效/)
  await click('paths')
  await click('verifyPaths')
  await click('dismiss')
  assert.match(await contents('.pathStrip'),/关注 · 普攻特效/)
  await click('connection');await click('toggleLive')
  // 同一位英雄再次开局也不能隐式复用前一份预选或版本确认。
  await click('new')
  if(await js('document.querySelector("dialog").open'))await click('discard')
  await click('connection');await click('toggleLive')
  assert.match(await contents('.pathStrip'),/流派未开启/)
  await click('connection');await click('toggleLive')
  await click('draftToggle')
  await click('draftHero','亚索')
  await click('draftChoose','hit')
  player='阿狸'
  await click('draftConnect')
  await js('document.querySelector("#pathEdition").click()')
  await click('toggleLive')
  assert.match(await contents('.pathStrip'),/自动匹配/)
  assert.match(await contents('#toast'),/英雄与预选不同/)
  await click('connection');await click('toggleLive')
  await click('draftToggle')
  await click('draftHero','亚索')
  await click('draftChoose','hit')
  await click('draftManual')
  assert.match(await contents('.pathStrip'),/关注 · 普攻特效/)
  assert.match(await contents('#strip'),/亚索/)
  assert.deepEqual(errors,[])
}
setTimeout(()=>{console.error('timeout',errors);app.exit(1)},30000)
require(path.join(root,'main.cjs'))
