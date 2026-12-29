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
    assert.deepEqual(await js(`[...document.querySelectorAll('#bar,#draft,#draftList,.draftRow,.draftSummary,#draftPins,#draftPlan,.draftPath')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.id)`),[])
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
  win.setSize(396,480);await wait(150)
  await snap('draft-small')
  await click('draftList')
  await snap('draft-small-list')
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
