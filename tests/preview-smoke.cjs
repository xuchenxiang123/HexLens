'use strict'
// electron tests/preview-smoke.cjs <单文件 HTML> [截图目录]
// 使用独立的 file: 数据目录，无预载、无网络或本机游戏权限。
const {app,BrowserWindow,session}=require('electron')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs')
const {setTimeout:wait}=require('node:timers/promises')
const {pathToFileURL}=require('node:url')
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hexlens-preview-'))
const page=pathToFileURL(path.resolve(process.argv[2])).href
const out=path.resolve(process.argv[3]||tmp)
app.setPath('userData',tmp);app.setPath('sessionData',tmp)
app.disableHardwareAcceleration()
app.dock?.hide()
fs.mkdirSync(out,{recursive:true})
async function run(){
  const errors=[]
  session.defaultSession.webRequest.onBeforeRequest((d,cb)=>{
    if(d.url!==page)errors.push('unexpected dependency '+d.resourceType)
    cb({cancel:d.url!==page})
  })
  const win=new BrowserWindow({show:false,width:1100,height:810,useContentSize:true,frame:false,
    webPreferences:{offscreen:true,sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true}})
  const w=win.webContents
  w.on('console-message',d=>{if(d.level==='error')errors.push(d.message.slice(0,160))})
  const js=s=>w.executeJavaScript(s)
  const text=q=>js('document.querySelector('+JSON.stringify(q)+')?.innerText')
  async function click(a,v){
    const selector='[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')
    await js('document.querySelector('+JSON.stringify(selector)+').click()')
    await wait(40)
  }
  async function snap(name){
    await wait(130)
    const img=await w.capturePage()
    assert.ok(!img.isEmpty())
    assert.deepEqual(await js(`[...document.querySelectorAll('#shell,#bar,#strip,#draft,#draftList,#draftBody,#draftSide,.draftRow,#draftPlan,#tabs,#page,#foot')].filter(el=>el.scrollWidth>el.clientWidth+1).map(n=>n.id)`),[])
    assert.ok(await js(`[...document.querySelectorAll('#draftSide .current')].every(row=>{
      const rect=row.getBoundingClientRect()
      return rect.top>=document.querySelector('#draftSide>div.draftColumns').getBoundingClientRect().bottom-1 &&
        rect.bottom<=document.querySelector('#draftSide').getBoundingClientRect().bottom+1
    })`),'selected hero is clipped in '+name)
    fs.writeFileSync(path.join(out,'preview-'+name+'.png'),img.toPNG())
  }
  await win.loadURL(page)
  assert.deepEqual(errors,[])
  assert.equal(await js('typeof lens'), 'undefined')
  assert.equal(await js('typeof require'), 'undefined')
  assert.equal(await js('document.querySelectorAll("script[src],link[rel=stylesheet]").length'),0)
  const version=require('../app/package.json').version.replace(/\.0(?:-(rc|dev)\.(\d+))?$/,(_,kind,n)=>kind?' '+kind.toUpperCase()+n:'')
  assert.equal(await js('document.title'),'海斗镜 '+version+' · HexLens')
  assert.match(await text('#page'),/秘术冲拳/)
  await snap('home')
  await click('draftToggle')
  assert.equal(await js('document.querySelectorAll(".draftRow").length'),173)
  assert.equal(await js('document.querySelectorAll("#draftSignal,[data-a=draftRequest],[data-a=draftConnect]").length'),0)
  for(const name of ['卢锡安','塔姆','亚索'])await click('draftPin',name)
  assert.equal(await js('document.querySelectorAll("#draftPins>div").length'),3)
  await click('draftHero','卢锡安')
  await click('draftChoose','lucian')
  await snap('draft')
  assert.equal(await js('document.querySelectorAll("#draftSide .draftRow").length'),173)
  assert.match(await text('#draftSide .current'),/卢锡安/)
  await js(`const q=document.querySelector('#draftQuery')
    q.value='亚索'
    q.dispatchEvent(new Event('input'))
    q.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))`)
  assert.match(await text('.draftSummary'),/亚索/)
  assert.match(await text('#draftPlan'),/卢锡安 \/ 扫大流/)
  await js("document.querySelector('#draftPlan .planned').click()")
  assert.match(await text('.draftSummary'),/卢锡安/)
  win.setContentSize(396,480)
  await snap('compact')
  assert.equal(await js('document.querySelectorAll("#draftSide .draftRow").length'),0)
  win.setContentSize(730,510)
  await snap('threshold')
  assert.equal(await js('document.querySelectorAll("#draftSide .draftRow").length'),173)
  assert.match(await text('#draftPlan'),/卢锡安 \/ 扫大流/)
  await click('draftManual')
  assert.match(await text('#strip'),/卢锡安/)
  assert.match(await text('.pathStrip'),/关注/)
  await click('archive')
  assert.match(await text('#toast'),/已存入/)
  assert.deepEqual(errors,[])
  console.log('PASS: standalone HTML, CSP, offline comparison, planned manual game and local history')
  win.destroy()
}
setTimeout(()=>{console.error('preview timeout');app.exit(1)},20000)
app.whenReady().then(run).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)})
