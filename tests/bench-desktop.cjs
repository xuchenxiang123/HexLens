'use strict'
// electron tests/bench-desktop.cjs [app 目录] [稳定观察秒数]
// 隔离主窗 + 真透明页和 IPC，对局与采样入口使用固定输入。窗口保持隐藏，禁止联机。
const {app,globalShortcut,ipcMain,net}=require('electron')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const root=path.resolve(process.argv[2]||path.join(__dirname,'../app'))
const seconds=Number(process.argv[3]||10)
assert.ok(Number.isInteger(seconds)&&seconds>=5&&seconds<=7200)
const user=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-bench-'))
app.setPath('userData',user);app.setPath('sessionData',user)
app.dock?.hide()
app.disableHardwareAcceleration()
const wait=n=>new Promise(resolve=>setTimeout(resolve,n))
const round=n=>Number(n.toFixed(3))
const now=()=>performance.now()
const stats=xs=>{
  const a=xs.slice().sort((x,y)=>x-y)
  return {count:a.length,p50:round(a[Math.ceil(a.length*.5)-1]),p95:round(a[Math.ceil(a.length*.95)-1])}
}
const keys=new Map()
globalShortcut.register=(key,fn)=>{if(keys.has(key))return false;keys.set(key,fn);return true}
globalShortcut.unregister=k=>keys.delete(k)
let requests=0
net.fetch=async()=>{requests++;throw Error('network disabled')}
const team=names=>names.map(name=>({name,k:2,d:1,a:2,cs:37,items:[],itemIds:[]}))
let reads=0,stops=0,emit,lastUpdate,ui,hud,bounds=0,packets=0,graded
require(path.join(root,'game.cjs')).readLive=async()=>({
  time:120+(reads++)*5,mode:'KIWI',blue:team(['亚索','妮蔻','奥恩','易','阿狸']),
  red:team(['永恩','菲奥娜','蒙多医生','艾希','娑娜'])
})
require(path.join(root,'watcher.cjs')).run=(_labels,fn)=>{
  emit=fn
  return {stop(){stops++;emit=null}}
}
const handle=ipcMain.handle.bind(ipcMain)
ipcMain.handle=(key,handler)=>handle(key,(ev,...args)=>{
  if(key==='update')lastUpdate=args[0]
  return handler(ev,...args)
})
function usage(){
  const metrics=app.getAppMetrics(),main=process.cpuUsage()
  const cpu=metrics.every(m=>Number.isFinite(m.cpu.cumulativeCPUUsage))?
    metrics.reduce((sum,m)=>sum+m.cpu.cumulativeCPUUsage,0):null
  return {at:now(),cpu,main:(main.user+main.system)/1e6,
    processes:metrics.length,workingMiB:round(metrics.reduce((sum,m)=>sum+m.memory.workingSetSize,0)/1024)}
}
function cost(a,b){
  const duration=(b.at-a.at)/1000
  return {seconds:round(duration),mainCorePct:round((b.main-a.main)*100/duration),
    totalCorePct:a.cpu!==null&&b.cpu!==null&&a.processes===b.processes&&b.cpu>=a.cpu?round((b.cpu-a.cpu)*100/duration):null,
    processes:b.processes,workingMiB:b.workingMiB}
}
async function until(check){
  const end=now()+4500
  while(!check()){
    if(now()>end)throw Error('timeout waiting for '+check)
    await wait(15)
  }
}
const js=src=>ui.executeJavaScript(src)
const click=a=>js("document.querySelector('[data-a="+a+"]').click()")
const hand=['巨人杀手','秘术冲拳','泰坦的坚决']
async function offer(i){
  const names=hand.slice(i%3).concat(hand.slice(0,i%3))
  const slots=names.map((name,i)=>({name,x:.3+i*.2,y:.43}))
  const begin=now()
  const submitted=new Promise(done=>{
    graded=view=>{
      if(view.cards.length===3&&view.cards.every((c,i)=>c.name===names[i]&&c.value)){
        graded=null;done(now()-begin)
      }
    }
  })
  emit({kind:'offer',slots})
  const sent=await submitted
  // 主进程发出 IPC 与页面执行脚本在不同队列。等对应卡名和非空评级实际布局后才结束。
  const marks=await hud.executeJavaScript("new Promise(done=>{const names="+JSON.stringify(names)+
    ",observer=new MutationObserver(check);function check(){"+
    "const r=Array.from(document.querySelectorAll('aside'),el=>[el.querySelector('b').textContent,el.querySelector('strong').textContent,el.offsetWidth]);"+
    "if(r.length===names.length&&r.every((v,i)=>v[0]===names[i]&&v[1]&&v[2])){observer.disconnect();done(r)}}"+
    "observer.observe(document.body,{childList:true,subtree:true});check()})")
  const layout=now()-begin
  assert.deepEqual(marks.map(c=>c[0]),names)
  assert.ok(marks.every(c=>c[1]&&c[2]>0))
  return {sent,layout}
}
async function run(){
  const startupMs=round(process.uptime()*1000)
  await wait(650)
  assert.ok(await js("document.querySelectorAll('#page .augment').length===3"))
  const cold=usage()
  await wait(3500)
  const idle=cost(cold,usage())
  assert.equal(reads,0)
  await click('connection')
  await js("document.getElementById('pathEdition').click()")
  await click('toggleAuto')
  await until(()=>emit&&hud&&!hud.isLoading())
  await wait(150)
  emit({kind:'focus',rect:{x:0,y:0,w:1600,h:900}})
  const times=[]
  for(let i=0;i<10;i++)await offer(i)
  const begin=usage()
  for(let i=10;i<90;i++)times.push(await offer(i))
  const offers=cost(begin,usage())
  assert.ok(lastUpdate?.cards.length===3)
  const start={bounds,packets,at:now()}
  await js('(async()=>{const data='+JSON.stringify(lastUpdate)+';for(let i=0;i<200;i++)await window.lens.update(data)})()')
  const repeated={bounds:bounds-start.bounds,packets:packets-start.packets,ms:round(now()-start.at)}
  const steady=[],source=reads
  for(let n=0;n<seconds;n+=5){
    const a=usage(),before=packets
    await wait(5000)
    assert.ok(emit)
    const sample={...cost(a,usage()),packets:packets-before,
      mainHeapMiB:round(process.memoryUsage().heapUsed/1048576),keys:keys.size}
    steady.push(sample)
    if(seconds>120&&(n+5)%60===0)console.error('steady',n+5,JSON.stringify(sample))
  }
  assert.ok(reads>source)
  assert.deepEqual(await hud.executeJavaScript("Array.from(document.querySelectorAll('aside b'),el=>el.textContent)"),['泰坦的坚决','巨人杀手','秘术冲拳'])
  await click('connection')
  await click('toggleLive')
  await wait(250)
  await until(()=>!emit)
  assert.equal(stops,1)
  assert.equal(requests,0)
  assert.ok(hud.isDestroyed())
  assert.equal(keys.size,3)
  console.log(JSON.stringify({electron:process.versions.electron,startupMs,idle,offers,
    submitMs:stats(times.map(t=>t.sent)),layoutMs:stats(times.map(t=>t.layout)),repeated,steady,reads,stops}))
}
app.on('browser-window-created',(_,win)=>{
  // 记录主进程要求的显隐，不在用户桌面上真实切换焦点。
  let visible=false
  win.show=win.showInactive=()=>{visible=true}
  win.hide=()=>{visible=false}
  win.isVisible=()=>visible
  win.moveTop=()=>{}
  const wc=win.webContents
  if(ui){
    hud=wc
    const set=win.setBounds.bind(win)
    win.setBounds=box=>{bounds++;set(box)}
    const send=wc.send.bind(wc)
    wc.send=(type,view,id)=>{
      send(type,view,id)
      if(type==='ribbon'){packets++;graded?.(view)}
    }
    return
  }
  ui=wc
  wc.once('did-finish-load',()=>run().then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)}))
})
setTimeout(()=>{console.error('timeout',{reads,stops,packets});app.exit(1)},(seconds+40)*1000)
require(path.join(root,'main.cjs'))
