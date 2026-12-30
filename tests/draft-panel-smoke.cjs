'use strict'
// electron tests/draft-panel-smoke.cjs 输出目录 [app 目录]
// 真主窗、独立选人窗、备选条、三套预载与 IPC。窗口显隐和物理坐标为替身，无客户端、联网或游戏输入。
const {app,globalShortcut,net,ipcMain}=require('electron')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-panel-'))
const out=path.resolve(process.argv[2]||tmp),root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
app.setPath('userData',tmp);app.setPath('sessionData',tmp);app.disableHardwareAcceleration();app.dock?.hide()
fs.mkdirSync(out,{recursive:true})
const errors=[],shots=[],keys=new Map(),timers=new Set(),views=[]
const blocked=()=>{errors.push('不应外呼、框选或自动运行 AI');throw Error(errors.at(-1))}
net.fetch=blocked
globalShortcut.register=(k,fn)=>{keys.set(k,fn);return true}
globalShortcut.unregister=k=>keys.delete(k)
const get=file=>require(path.join(root,file))
get('draft-watch.cjs').createDraftWatch=blocked
const handles=ipcMain.handle.bind(ipcMain)
ipcMain.handle=(key,fn)=>handles(key,(...args)=>{
  if(key==='ask')return blocked()
  if(key==='draftPanel')views.push(args[2])
  return fn(...args)
})
let now=0,sample,front,failed,stops=0,reads=0,host,window2,frame,stage='启动',focusCalls=0
let minimized=false,restored=0,strip,benchReads=0,passthrough=0,seats=[]
const source=get('draft-follow.cjs'),follow=source.createFollow
source.createFollow=(heroes,send,options)=>follow(heroes,send,{...options,platform:'win32',now:()=>now,
  open:()=>({sample:async()=>sample,bench:async()=>{
    benchReads++
    if(seats===null)throw Error('模拟备选席缺失')
    return seats
  },close(){}}),
  later(fn,ms){const timer={fn,ms};timers.add(timer);return timer},cancel:t=>timers.delete(t)})
const panel=get('draft-panel.cjs'),attach=panel.create
panel.create=opts=>attach({...opts,platform:'win32',
  screen:{screenToDipRect:(_,r)=>({x:r.x/2,y:r.y/2,width:r.width/2,height:r.height/2}),
    getDisplayMatching:box=>({workArea:{x:box.x<0?-1600:0,y:0,width:1600,height:900}})},
  watch(onRect,onFailure){front=onRect;failed=onFailure;return ()=>{stops++;front=null}}})
const game=get('game.cjs')
game.readLive=async()=>{reads++;return game.decodeLive(frame)}
get('watcher.cjs').run=()=>({stop(){}})
const rect={x:160,y:160,width:2560,height:1440}
const js=(w,expr)=>w.webContents.executeJavaScript(expr)
async function until(test){
  for(let n=0;n<100;n++){if(await test())return;await wait(25)}
  throw Error('超时 · '+stage)
}
async function tick(phase,id=0){
  stage=phase+' '+id
  assert.equal(timers.size,1)
  const [timer]=timers
  timers.delete(timer);now+=timer.ms;sample={phase,id}
  await timer.fn()
  await js(host,'true')
}
async function click(w,a,id){
  stage='点击 '+a+' '+(id||'')
  const sel='[data-a="'+a+'"]'+(id?'[data-'+(w===host?'v':'id')+'="'+id+'"]':'')
  const ok=await js(w,'(()=>{const b=document.querySelector('+JSON.stringify(sel)+');'+
    'if(!b||b.disabled)return false;b.scrollIntoView({block:"nearest"});const r=b.getBoundingClientRect();'+
    'if(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest("button")!==b)return false;b.click();return true})()')
  assert.ok(ok,stage)
}
const txt=(w,q)=>js(w,'document.querySelector('+JSON.stringify(q)+')?.innerText')
async function snap(w,name){
  await w.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})
  await js(w,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))')
  const image=await w.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})
  assert.ok(!image.isEmpty())
  fs.writeFileSync(path.join(out,name+'.png'),image.toPNG())
  shots.push(name)
}
const visible=()=>window2&&!window2.isDestroyed()&&window2.isVisible()
const bench=()=>!!strip&&!strip.isDestroyed()&&strip.isVisible()
async function hero(name){
  await until(async()=>visible()&&(await txt(window2,'#hero'))===name)
  assert.equal(host.isVisible(),false)
}
async function run(){
  await until(()=>js(host,'!!document.querySelector("#launch [data-a=draftFollowAccept]:enabled")'))
  await snap(host,'start')
  assert.equal(timers.size+reads,0)
  assert.equal(await js(host,'document.querySelector("#dialog").open'),false)
  assert.equal(await js(host,'[...document.querySelectorAll("#shell button")].filter(b=>b.checkVisibility()&&/^(启动|自动识别|全程跟局|自动跟随)$/.test(b.textContent.trim())).length'),1)
  assert.equal(timers.size+reads,0)
  assert.equal(await js(host,'document.querySelector("#draftAllowBench").checked'),true)
  // 不能依赖 click() 助手里的滚动。最小主窗和两侧布局断点都要能直接看到权限与主操作。
  for(const [width,height] of [[396,480],[396,570],[396,571],[454,480],[760,480],[454,756]]){
    host.setSize(width,height)
    await until(()=>js(host,'innerWidth==='+width+'&&innerHeight==='+height))
    const scope=await js(host,`(()=>{
      const box=document.getElementById('launch'),area=box.getBoundingClientRect()
      const parts=['#launchGrant','#draftAllowBench','#benchScope','.draftScope .usageRisk','[data-a="draftFollowAccept"][data-v="full"]']
      return {at:box.scrollTop,overflow:box.scrollWidth-box.clientWidth,items:parts.map(q=>{
        const e=document.querySelector(q),r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
        return r.top>=area.top&&r.bottom<=area.bottom&&r.width>0&&r.height>0&&e.contains(hit)
      })}
    })()`)
    assert.equal(scope.at,0)
    assert.ok(scope.overflow<=1&&scope.items.every(Boolean),[width,height,JSON.stringify(scope)].join(' '))
    if(height===480&&width===396)await snap(host,'consent-small')
  }
  await snap(host,'consent')
  assert.equal(timers.size+reads,0)
  await click(host,'draftFollowAccept','full')
  await until(()=>timers.size===1)
  await tick('Lobby')
  assert.equal(front,undefined)
  assert.equal(benchReads,0)
  await tick('ChampSelect',0)
  assert.equal(visible()||false,false)
  front(rect)
  await until(visible)
  assert.equal(await js(window2,'typeof window.lens+" "+typeof require'),'undefined undefined')
  assert.equal(await js(window2,'document.querySelector("#stats").hidden'),true)
  await snap(window2,'waiting')
  assert.equal(bench(),false)
  seats=[10,157,412,99,22,99999]
  await tick('ChampSelect',22);await hero('艾希')
  await until(bench)
  assert.equal(passthrough,1)
  assert.equal(await js(strip,'typeof window.lens+" "+typeof window.draftPanel+" "+typeof require'),'undefined undefined undefined')
  assert.deepEqual(await js(strip,'[...document.querySelectorAll(".hero")].map(e=>e.textContent)'),['凯尔','亚索','锤石','拉克丝','未收录'])
  assert.equal(await txt(strip,'.slot .tier'),'T0')
  assert.equal(await txt(strip,'.slot .rate'),'55.5%')
  assert.equal(await txt(strip,'.slot:last-child .rate'),'—')
  assert.equal(await txt(window2,'#tier'),'T3')
  await snap(strip,'bench')
  assert.equal(await txt(window2,'#rate'),await txt(host,'.pkHero>div:last-child strong'))
  assert.equal(await js(window2,'document.querySelectorAll("[data-a=choose]").length'),3)
  assert.equal(await js(window2,'document.documentElement.scrollWidth<=innerWidth'),true)
  await snap(window2,'ashe')
  await click(window2,'choose','ashe')
  await until(async()=>views.at(-1)?.selected==='ashe'&&/大法师居家办公/.test(await txt(host,'#draftPlan')))
  await snap(window2,'selected')
  await click(window2,'choose','h22-volley')
  await until(()=>views.at(-1)?.selected==='h22-volley')
  await click(window2,'choose','h22-volley')
  await until(()=>views.at(-1)?.selected==='')
  await click(window2,'choose','ashe')
  await until(()=>views.at(-1)?.selected==='ashe')
  const prior=views.at(-1),before=window2.getBounds()
  seats=[10,157,412,99,122,54,421,236,35,64]
  await tick('ChampSelect',22)
  await until(()=>bench()&&js(strip,'document.querySelectorAll(".slot").length===10'))
  assert.equal(prior,views.at(-1))
  assert.equal(await txt(window2,'#tier'),'T3')
  await snap(strip,'bench-ten')
  await click(window2,'side')
  await until(()=>window2.getBounds().x<before.x)
  front(null)
  assert.equal(visible(),false)
  assert.equal(bench(),false)
  assert.ok(host.isVisible())
  await click(host,'draftList')
  await click(host,'draftTier','T0')
  assert.equal(await js(host,'document.querySelectorAll(".draftRow").length'),18)
  await snap(host,'tiers')
  await click(host,'draftTier','bench')
  assert.equal(await js(host,'document.querySelectorAll(".draftRow").length'),10)
  await click(host,'draftBand','high')
  await snap(host,'bench-rank')
  front({...rect,x:-3040,width:1600,height:920})
  await hero('艾希')
  assert.ok(window2.getBounds().x<0)
  await until(async()=>bench()&&(await txt(strip,'#band'))==='前 5%')
  assert.equal(await txt(strip,'.slot .tier'),'T1')
  assert.equal(await txt(strip,'.slot .rate'),'53.9%')
  assert.equal(views.at(-1).selected,'ashe')
  await snap(strip,'bench-high')
  await snap(window2,'secondary')
  front({...rect,x:-3040,width:1024,height:576})
  await until(()=>js(window2,'innerWidth>=285&&innerHeight>=279&&document.documentElement.scrollWidth<=innerWidth'))
  const small=window2.getBounds()
  assert.ok(small.width<256&&small.height<=272&&small.x>=-1520&&small.x+small.width<=-1008)
  assert.ok(window2.webContents.getZoomFactor()<.8)
  assert.equal(host.webContents.getZoomFactor(),1)
  await snap(window2,'small')
  assert.ok(bench())
  assert.ok(strip.getBounds().y+strip.getBounds().height<=window2.getBounds().y)
  await snap(strip,'bench-small')
  seats=null
  await tick('ChampSelect',22)
  await until(()=>!bench())
  assert.equal(views.at(-1).selected,'ashe')
  assert.equal(visible(),true)
  const requests=benchReads
  seats=[157,10]
  await tick('ChampSelect',22)
  assert.equal(benchReads,requests)
  for(let i=0;i<5&&!bench();i++)await tick('ChampSelect',22)
  await until(bench)
  front({...rect,x:-3040,width:1600,height:920})
  await until(()=>window2.webContents.getZoomFactor()===1)
  await tick('ChampSelect',412);await hero('锤石')
  assert.equal(views.at(-1).selected,'')
  assert.doesNotMatch(await txt(window2,'body'),/大法师居家办公|艾希/)
  assert.match(await txt(window2,'body'),/叠甲重击|灯笼接应/)
  await snap(window2,'thresh')
  await tick('ChampSelect',999999)
  await until(()=>visible()&&views.at(-1)?.state==='unknown')
  assert.doesNotMatch(await txt(window2,'body'),/灯笼接应|锤石/)
  await tick('ChampSelect',22);await hero('艾希')
  await js(window2,'window.draftPanel.act('+JSON.stringify({token:prior.token,action:'choose',id:'ashe'})+')')
  await js(host,'true')
  assert.equal(views.at(-1).selected,'')
  front(rect)
  await click(window2,'choose','ashe')
  await until(()=>views.at(-1)?.selected==='ashe')
  assert.equal(focusCalls,0)
  assert.equal(reads,0)
  const prev=window2,oldFront=front
  frame={gameData:{gameMode:'KIWI',gameTime:18,gameVersion:'16.24.1'},activePlayer:{summonerName:'test'},
    allPlayers:[{summonerName:'test',championName:'艾希',team:'ORDER',isDead:false,scores:{kills:0,deaths:0,assists:0,creepScore:0},items:[]}]}
  await tick('InProgress')
  await until(()=>js(host,'JSON.parse(localStorage.getItem("lens.lastAuto")||"null")?.state.pathId==="ashe"'))
  assert.ok(prev.isDestroyed()&&strip.isDestroyed())
  assert.equal(stops,1)
  oldFront(rect)
  assert.ok(!visible()&&!host.isVisible())
  await tick('Lobby')
  await until(()=>host.isVisible())
  await tick('ChampSelect',412)
  front(rect);await hero('锤石')
  await click(window2,'hide')
  await until(()=>!visible())
  front(rect)
  assert.equal(host.isVisible(),false)
  front(null)
  await until(()=>host.isVisible()&&js(host,'!!document.querySelector("[data-a=draftResumePanel]")'))
  front(rect)
  assert.ok(!visible())
  front(null)
  await click(host,'draftResumePanel')
  await until(()=>js(host,'document.querySelector("#draftPanelStatus").hidden'))
  front(rect);await hero('锤石')
  await tick('Lobby')
  await tick('ChampSelect',22);front(rect);await hero('艾希')
  failed()
  await until(()=>!visible()&&host.isVisible())
  assert.match(await txt(host,'.draftSummary'),/艾希/)
  await until(()=>js(host,'!!document.querySelector("[data-a=draftResumePanel]")'))
  await snap(host,'recovery')
  await click(host,'draftResumePanel')
  await until(()=>!!front)
  front(rect);await hero('艾希')
  front(null)
  await click(host,'draftUnfollow')
  await until(()=>timers.size===0)
  assert.equal(front,null)
  assert.equal(stops,4)
  const lastRead=reads,lastBench=benchReads
  await until(()=>js(host,'!!document.querySelector("#launch:not([hidden]) .xlStart:enabled")'))
  assert.equal(await js(host,'document.querySelector("#draft").hidden'),true)
  assert.equal(await txt(host,'.xlStart'),'启动')
  await click(host,'draftToggle')
  await until(()=>js(host,'!!document.querySelector("[data-a=draftFollowAsk]")'))
  await click(host,'draftFollowAsk')
  await js(host,'document.querySelector("#draftAllowBench").click()')
  await click(host,'draftFollowAccept','only')
  await until(()=>timers.size===1)
  minimized=true;host.hide();host.emit('minimize')
  await tick('ChampSelect',22)
  front(rect);await hero('艾希')
  assert.match(await txt(window2,'body'),/仅跟随选人/)
  await click(window2,'choose','ashe')
  await until(()=>views.at(-1)?.selected==='ashe')
  assert.equal(restored,0)
  assert.equal(minimized,true)
  front(null)
  assert.equal(host.isVisible(),false)
  await tick('ChampSelect',412)
  front(rect);await hero('锤石')
  assert.equal(views.at(-1).selected,'')
  await click(window2,'expand')
  await until(()=>!visible()&&host.isVisible()&&!minimized)
  assert.equal(restored,1)
  await click(host,'draftToggle')
  await until(()=>views.at(-1)===null)
  front(rect)
  assert.equal(visible(),false)
  front(null)
  await click(host,'draftToggle')
  await until(()=>views.at(-1)?.hero==='锤石')
  front(rect);await hero('锤石')
  front(null)
  await click(host,'draftUnfollow')
  await until(()=>timers.size===0)
  assert.equal(stops,5)
  assert.equal(reads,lastRead)
  assert.equal(benchReads,lastBench)
  assert.equal(bench(),false)
  assert.equal(focusCalls,0)
  assert.deepEqual(errors,[])
  console.log('DRAFT PANEL PASS',JSON.stringify({shots,views:views.length,reads,benchReads,passthrough,stops,focusCalls}))
}
app.on('browser-window-created',(_,win)=>{
  const main=!host
  let shown=main,box={x:100,y:100,width:454,height:756}
  const w=win.webContents
  w.setBackgroundThrottling(false)
  w.on('console-message',d=>{if(d.level==='error')errors.push(d.message.slice(0,112))})
  win.isVisible=()=>shown
  win.isFocused=()=>main&&shown
  win.show=()=>{if(!main)focusCalls++;shown=true;win.emit('show')}
  win.showInactive=()=>{shown=true;win.emit('show')}
  win.hide=()=>{shown=false;win.emit('hide')}
  if(main){
    host=win
    win.isMinimized=()=>minimized
    win.restore=()=>{restored++;minimized=false;win.emit('restore')}
    win.setSize(454,756)
    w.once('did-finish-load',()=>run().then(()=>app.exit(0)).catch(async e=>{
      console.error(stage,e,errors,views.at(-1)?.state,views.at(-1)?.selected)
      console.error((await txt(host,'body')).slice(0,220))
      app.exit(1)
    }))
  }else if([328,640].includes(win.getSize()[0])){
    if(win.getSize()[0]===328)window2=win
    else{
      strip=win
      win.setIgnoreMouseEvents=on=>{assert.equal(on,true);passthrough++}
    }
    const resize=win.setSize.bind(win)
    win.setBounds=b=>{box=b;resize(b.width,b.height)}
    win.getBounds=()=>box
  }
})
setTimeout(()=>{console.error('选人联调超时',stage,errors);app.exit(1)},30000)
get('main.cjs')
