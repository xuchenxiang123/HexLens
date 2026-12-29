'use strict'
// electron tests/experience-channels-scenes.cjs <独立输出目录>
// 不创建服务，不经过真实凭据和桌面抓屏。上游用隔离系统端点，下游绘制项目的原页面。
const {app,BrowserWindow,session}=require('electron')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {setTimeout:wait}=require('node:timers/promises')
const {setup,ashe,thresh,hints,slots,names3,names4}=require('./experience-channels.cjs')
const {ribbonBox}=require('../app/assistant.cjs')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-channels-'))
const output=path.resolve(process.argv[2]||temp)
const appRoot=path.join(__dirname,'../app')
const scales=[1,1.25,1.5,1.75,2],errors=[]
app.setPath('userData',temp)
app.setPath('sessionData',temp)
app.commandLine.appendSwitch('force-device-scale-factor','1')
app.disableHardwareAcceleration()
app.dock?.hide()
app.on('window-all-closed',()=>{})
function longRecord(){
  const s=thresh()
  const raw=s.buildBook.builds.find(r=>r.id==='h412-thresh')
  const name='装甲冲击叠甲重击'.repeat(4).slice(0,28)
  const {row}=HexBuildSchema.personal({...raw,name},HEX_LIBRARY,{id:'u-long',patch:HEX_LIBRARY.patch})
  return {...s,pathId:row.id,buildBook:{...s.buildBook,builds:[...s.buildBook.builds,row]}}
}
function collect(){
  const result=[]
  function pair(state,script){
    const desktop=setup(state),native=setup(state,{full:true})
    try{
      native.layer().ack('dcomp')
      const save=(id,change)=>{
        for(const host of [desktop,native])change(host)
        const {x,y,w,h,pid,revision,exclusive,...view}=native.packet()
        assert.deepEqual(view,desktop.desktop(),id+' 原生 JSON 与 Electron 提交内容')
        assert.deepEqual(desktop.panel(),native.panel())
        result.push({id,view,panel:desktop.panel()})
      }
      script(save)
    }finally{desktop.close();native.close()}
  }
  pair(thresh(true),save=>{
    save('armor-3',host=>host.offer(names3))
    save('armor-refresh',host=>host.emit({kind:'partial',slots:slots(names3.with(1,''))}))
    save('armor-4',host=>host.offer(names4))
    save('armor-dead',host=>host.emit({kind:'clear',obscured:true}))
  })
  pair(ashe(),save=>{
    save('ashe-battle',host=>host.update(hints(ashe())))
    save('ashe-dead',host=>host.update(hints(ashe(true))))
    save('ashe-revive',host=>host.update(hints(ashe())))
    save('ashe-inspect',host=>host.keys.get('Control+Alt+G')())
    save('ashe-minimal',host=>{host.keys.get('Control+Alt+G')();host.update(hints(ashe(true),[],'minimal'))})
    save('ashe-complete',host=>host.update(hints(ashe(false,234),[],'always')))
  })
  pair(longRecord(),save=>save('long-4',host=>host.offer(names4)))
  return result
}
async function open(overlay){
  const win=new BrowserWindow({width:900,height:170,show:false,frame:false,skipTaskbar:true,
    transparent:overlay,focusable:false,useContentSize:true,
    webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false,
      offscreen:true,...(overlay?{preload:path.join(appRoot,'overlay-preload.cjs')}:{})}})
  if(overlay)win.setIgnoreMouseEvents(true)
  const page=win.webContents,driver=page.debugger
  page.setWindowOpenHandler(()=>({action:'deny'}))
  page.on('render-process-gone',()=>errors.push('渲染器退出'))
  page.on('console-message',d=>{if(d.level==='error'||d.level===3)errors.push(d.message.slice(0,120))})
  await win.loadFile(path.join(appRoot,overlay?'overlay.html':'game-assist.html'))
  driver.attach('1.3')
  let viewport
  const run=(fn,...args)=>page.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')')
  const flush=()=>run(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))
  async function resize(width,height,scale){
    if(viewport&&viewport[0]===width&&viewport[1]===height&&viewport[2]===scale)return
    win.setContentSize(width,height)
    await driver.sendCommand('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false})
    await flush()
    viewport=await run(()=>[innerWidth,innerHeight,devicePixelRatio])
    assert.deepEqual(viewport,[width,height,scale])
  }
  async function capture(id){
    assert.ok(!win.isVisible())
    page.invalidate()
    await wait(50)
    const {data}=await driver.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:true})
    const png=Buffer.from(data,'base64'),[w,h,scale]=viewport
    assert.ok(Math.abs(png.readUInt32BE(16)-w*scale)<=1)
    assert.ok(Math.abs(png.readUInt32BE(20)-h*scale)<=1)
    fs.writeFileSync(path.join(output,id+'.png'),png)
  }
  return {page,resize,capture,run,close(){assert.ok(!win.isVisible());driver.detach();win.destroy()}}
}
function geometry(assist){
  const root=document.documentElement
  const cardList=Array.from(document.querySelectorAll(assist?'article':'aside'))
  const flags=[],clipped=[]
  const labels=document.querySelectorAll(assist?'h2,article p,small,#line,footer':'b,span,small,footer')
  for(const el of labels){
    if(!el.clientWidth)continue
    if(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)
      clipped.push({label:el.id||el.tagName,text:el.innerText})
  }
  const stack=assist&&innerWidth<516&&innerHeight>=215
  let prev
  const cards=cardList.map(el=>{
    const box=el.getBoundingClientRect(),badge=el.querySelector('strong'),grade=badge.getBoundingClientRect()
    const name=el.querySelector(assist?'h2':'b'),title=name.getBoundingClientRect()
    if(box.left<-.5||box.right>innerWidth+1||box.top<-.5||box.bottom>innerHeight+1)flags.push('卡片越界')
    if(prev&&(stack?prev.bottom>box.top+.5:prev.right>box.left+.5))flags.push('卡片重叠')
    if(grade.width&&(assist?grade.left<title.right-.5:grade.right>title.left+.5))flags.push('评级覆盖卡名')
    if(!title.width||!title.height||!grade.width&&badge.textContent)flags.push('卡名或评级被隐藏')
    prev=box
    return {name:assist?name.lastChild.textContent:name.textContent,grade:badge.textContent,
      note:el.querySelector('small').textContent,focus:el.classList.contains('focus'),
      x:(box.left+box.right)/2/innerWidth,w:box.width}
  })
  if(assist&&(root.scrollWidth>innerWidth+1||root.scrollHeight>innerHeight+1))flags.push('面板出现滚动')
  const title=document.querySelector('section b')
  return {cards,clipped,flags,status:title?.textContent,empty:assist&&!document.querySelector('section').hidden,
    offline:document.body.classList.contains('offline'),size:[innerWidth,innerHeight,devicePixelRatio]}
}
function record(kind,id,m,view,expected,details={}){
  const signature=m.cards.map(c=>[c.name,c.grade,c.focus,c.note])
  const wanted=expected.cards.map(c=>[c.name,c.value||(kind==='panel'?'—':''),!!c.focus,c.note])
  assert.deepEqual(signature,wanted,kind+' '+id)
  if(kind==='panel'){
    assert.equal(m.empty,expected.cards.length===0)
    assert.equal(m.offline,false)
  }else if(view.cards.length){
    for(const [i,c] of m.cards.entries())assert.ok(Math.abs(c.x-view.cards[i].x)*m.size[0]<=1)
  }else assert.equal(m.status,view.status)
  const clipped=m.clipped.map(r=>r.label)
  // 标题、关键关系词和数值不能被省略。其他说明按原视觉规范允许压缩，但计入汇总。
  const critical=m.clipped.filter(({label,text})=>['B','H2'].includes(label)||
    label==='SMALL'&&/核心|搭配|替代|冲突|任选/.test(text))
  return {kind,id,size:m.size,...details,flags:m.flags,clipped,critical}
}
async function ribbons(list,results){
  const window=await open(true)
  let serial=0
  try{
    for(const dpr of scales)for(const [w,h] of [[1280,720],[1920,1080],[3840,2160]]){
      const area={x:0,y:0,width:Math.round(w/dpr),height:Math.round(h/dpr)}
      for(const {id,view} of list){
        const box=ribbonBox({w,h},area,view.cards.length,view)
        assert.ok((box.y+box.height)*dpr<h*(view.cards.length?.158:.17))
        await window.resize(box.width,box.height,dpr)
        const reply=once(window.page.ipc,'ribbon-layout')
        window.page.send('ribbon',view,++serial)
        const [,ack]=await reply
        assert.equal(ack,serial)
        const layout=await window.run(geometry,false)
        results.push(record('electron',id,layout,view,view,{resolution:[w,h]}))
        if(w===1920&&dpr===1||w===1280&&dpr===2&&['long-4','ashe-battle','armor-4'].includes(id))
          await window.capture('overlay-'+id+'-'+w)
      }
    }
  }finally{window.close()}
}
async function panels(list,results){
  const window=await open(false)
  try{
    // 页面以无令牌的文件方式打开，初始即断开。只调用它自己的纯绘制函数，绝不启动轮询。
    assert.ok((await window.run(geometry,true)).offline)
    const sizes=[[900,170],[400,310],[640,180],[360,264],[1280,220]]
    for(const dpr of scales)for(const [w,h] of sizes){
      await window.resize(w,h,dpr)
      for(const {id,view,panel} of list){
        if(!panel.cards.length&&id!=='armor-dead')continue
        await window.run(data=>{draw(data,true)},panel)
        const layout=await window.run(geometry,true)
        results.push(record('panel',id,layout,view,panel))
        if(dpr===1&&[360,900].includes(w)||dpr===2&&w===640&&id==='armor-4')await window.capture('assist-'+id+'-'+w)
      }
      await window.run(()=>{draw({},false)})
      const end=await window.run(geometry,true)
      assert.ok(end.empty&&end.offline&&!end.cards.length)
    }
  }finally{window.close()}
}
async function run(){
  fs.mkdirSync(output,{recursive:true})
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{
    errors.push('出现未预期的外部请求');cb({cancel:true})
  })
  const list=collect(),results=[]
  await ribbons(list,results)
  await panels(list,results)
  assert.deepEqual(errors,[])
  const issues=results.filter(r=>r.flags.length||r.critical.length)
  const summary={count:results.length,issues:issues.length,secondary:results.filter(r=>r.clipped.length&&!r.critical.length).length}
  fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify({summary,results},null,2))
  console.log(JSON.stringify(summary))
  assert.equal(issues.length,0,JSON.stringify(issues.slice(0,2)))
}
const timer=setTimeout(()=>{console.error('显示通道测试超时');app.exit(1)},100000)
app.whenReady().then(run).then(()=>{clearTimeout(timer);app.exit(0)}).catch(e=>{console.error(e);app.exit(1)})
