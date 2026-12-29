'use strict'
// 使用真实 Electron 入口、预载、跟随控制器、事件处理和本地快照。只用隔离数据与合成客户端。
// 记录助手 UI 的点击。游戏内选卡、买装、显示计分板均由合成信号代替，测试不会模拟系统输入。
const {app,globalShortcut,net,ipcMain}=require('electron')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {setTimeout:wait}=require('node:timers/promises')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-journey-'))
const out=path.resolve(process.argv[2]||temp),root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
fs.mkdirSync(out,{recursive:true})
app.setPath('userData',temp);app.setPath('sessionData',temp)
app.disableHardwareAcceleration();app.dock?.hide()
const errors=[],clicks=[],permits=[],shots=[],timers=new Set(),keys=new Map(),observers=[],overlays=[]
let sample,clock=0,reads=0,active=0,visible=true,requests=0,frame,step='start'
const game=require(path.join(root,'game.cjs'))
const mock=()=>{requests++;throw Error('全程跟局不应产生外部请求')}
net.fetch=mock
globalShortcut.register=(key,fn)=>{keys.set(key,fn);return true}
globalShortcut.unregister=key=>keys.delete(key)
const handle=ipcMain.handle.bind(ipcMain)
ipcMain.handle=(channel,fn)=>handle(channel,(...args)=>{
  if(channel==='ask')return mock()
  if(channel==='permit')permits.push(args.slice(1))
  if(['watch','update'].includes(channel))overlays.push(args[1])
  return fn(...args)
})
const source=require(path.join(root,'draft-follow.cjs')),real=source.createFollow
source.createFollow=(heroes,send)=>real(heroes,send,{platform:'win32',now:()=>clock,
  open(){active++;return {sample:async()=>sample,close(){active--}}},
  later(fn,ms){const timer={fn,ms};timers.add(timer);return timer},cancel:timer=>timers.delete(timer)})
require(path.join(root,'draft-watch.cjs')).createDraftWatch=mock
require(path.join(root,'watcher.cjs')).run=(labels,event,_fail,_launch,_now,_match,openingMs)=>{
  const watcher={event,openingMs,stopped:false,stop(){watcher.stopped=true}}
  observers.push(watcher)
  return watcher
}
game.readLive=async()=>{
  reads++
  if(frame instanceof Error)throw frame
  return game.decodeLive(frame)
}
function session(hero,at,gear=[],dead=false){
  const summonerName='Synthetic'
  return {gameData:{gameMode:'KIWI',gameTime:at,gameVersion:'16.24.1'},
    activePlayer:{summonerName,championStats:{maxHealth:1900,abilityHaste:234,abilityPower:104},abilities:{E:{abilityLevel:4},R:{abilityLevel:3}}},
    allPlayers:[{summonerName,championName:hero,team:'ORDER',isDead:dead,
      scores:{kills:0,deaths:0,assists:0,creepScore:0},items:gear.map(itemID=>({itemID}))}]}
}
async function tick(phase,id=0){
  step=phase+'/'+id
  assert.equal(timers.size,1)
  const [timer]=timers
  timers.delete(timer);clock+=timer.ms
  sample={phase,id};await timer.fn()
  await wait(115)
}
app.once('browser-window-created',(_,win)=>{
  win.show=win.showInactive=()=>{visible=true;win.emit('show')}
  win.hide=()=>{visible=false;win.emit('hide')}
  win.isVisible=()=>visible
  win.isFocused=()=>true;win.moveTop=()=>{};win.setSize(454,756)
  const w=win.webContents
  w.setBackgroundThrottling(false)
  w.on('console-message',d=>{if(d.level==='error')errors.push(d.message.slice(0,170))})
  w.once('did-finish-load',()=>exercise(win,w).then(()=>{
    console.log('AUTOMATIC PASS',JSON.stringify({reads,requests,permits,clicks,shots}))
    fs.writeFileSync(path.join(out,'journey.json'),JSON.stringify({reads,requests,permits,clicks,shots},null,2))
    app.exit(0)
  }).catch(async e=>{
    console.error(step,e,errors)
    console.error((await w.executeJavaScript('document.body.innerText')).slice(0,440))
    app.exit(1)
  }))
})
async function exercise(win,w){
  const js=code=>w.executeJavaScript(code)
  const query=q=>'document.querySelector('+JSON.stringify(q)+')'
  const text=q=>js(query(q)+'?.innerText')
  const auto=()=>js('JSON.parse(localStorage.getItem("lens.lastAuto")||"null")?.state')
  const until=async expr=>{
    for(let i=0;i<70;i++){if(await js(expr))return;await wait(45)}
    throw Error('等待超时 '+expr)
  }
  async function click(a,v){
    const scope=await js('document.getElementById("dialog").open')?'#dialog ':''
    const q=scope+'[data-a="'+a+'"]'+(v===undefined?'':'[data-v="'+v+'"]')
    step=a+' '+(v??'')
    const valid=await js('(()=>{const b='+query(q)+';if(!b||b.disabled||!b.getClientRects().length)return false;'+
      'b.scrollIntoView({block:"nearest"});const r=b.getBoundingClientRect();if(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest("button")!==b)return false;b.click();return true})()')
    assert.ok(valid,q)
    clicks.push([a,v].filter(Boolean).join('/'))
    await wait(105)
  }
  async function read(next){
    frame=next;step=next instanceof Error?'disconnect':'read '+next.gameData.gameTime
    await js('window.readOnce()');await wait(90)
  }
  async function shot(name){
    step=name
    await w.capturePage(undefined,{stayHidden:true,stayAwake:true});await wait(135)
    const overflow=await js('[...document.querySelectorAll("#shell,#bar,#draft,#draftList,#page,#inside,#autoPanel,.xpAuto,.xpAutoHead,#journeySteps,.xpJourney,.xjBody")].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.className)')
    assert.deepEqual(overflow,[],name+' 横向溢出 '+JSON.stringify(overflow))
    const pic=await w.capturePage(undefined,{stayHidden:true,stayAwake:true})
    assert.ok(!pic.isEmpty())
    fs.writeFileSync(path.join(out,'journey-'+name+'.png'),pic.toPNG())
    shots.push(name)
  }
  await wait(250)
  assert.equal(active+reads+observers.length,0)
  // 控制真实轮询调度的时钟，每次读取仍走真实 IPC、解析与渲染。停用后已排队的回调也要失效。
  await js('(()=>{const original=window.setInterval;window.setInterval=(fn,delay,...args)=>{if(delay===5000&&fn.name==="sync"){window.readOnce=fn;return original(fn,600000)}return original(fn,delay,...args)}})()')
  win.setSize(396,480);await wait(90)
  await shot('entry-small')
  await click('fullAsk')
  await shot('consent-small')
  win.setSize(454,756);await wait(100)
  await shot('consent')
  assert.equal(active+reads+observers.length,0)
  await click('draftFollowAccept','full')
  assert.deepEqual(permits,[[true,true,true]])
  await tick('Lobby')
  assert.equal(reads,0)
  await tick('ChampSelect',412)
  assert.equal(await text('.draftSummary h2'),'锤石')
  await tick('ChampSelect',22)
  assert.equal(await text('.draftSummary h2'),'艾希')
  await shot('ashe-select')
  const first=clicks.length
  await click('draftChoose','ashe')
  assert.match(await text('#draftPlan'),/大法师居家办公/)
  frame=session('艾希',7)
  delete frame.gameData.gameVersion
  await tick('InProgress')
  await until('document.querySelector(".xpAuto[data-phase=start]")')
  assert.equal(visible,false)
  assert.equal(observers.length,1)
  const old=observers[0]
  assert.ok(old.openingMs>0&&old.openingMs<=113000)
  assert.equal((await auto()).pathId,'ashe')
  old.event({kind:'focus',rect:{x:0,y:0,w:1600,h:900}})
  old.event({kind:'opening',id:'maestro'})
  await until('document.querySelector(".xpAutoShow")?.textContent.includes("音乐大师")')
  assert.doesNotMatch(await text('#page'),/填候选|手动核对候选|补记已选|高价值强化|记为已选/)
  assert.equal(await js('!!document.querySelector("#autoPanel .xpAuto")'),true)
  assert.ok(await js('document.querySelector(".xpJourney")?.open'))
  assert.match(await text('.xpJourney'),/残疫/)
  await shot('opening')
  // 先检查最小高度。长名、评级和强调不可被装饰推到可视区之外，保留实际卡位。
  win.setSize(396,480);await wait(100)
  for(const count of [3,4]){
    const long=['纯粹主义者 - 术师','鼓声暴起 低音轰鸣','大法师','巨人杀手'].slice(0,count)
    old.event({kind:'offer',slots:long.map((name,i)=>({name,x:.185+i*.21,y:.38,w:.09,h:.035}))})
    await wait(175)
    assert.deepEqual(await js('[...document.querySelectorAll(".augment .face")].map(el=>el.dataset.v)'),long)
    const gap=await js('Math.min(...[...document.querySelectorAll(".journeyView .grade,.journeyView .cardTitle")].map(el=>document.querySelector("#page").getBoundingClientRect().bottom-el.getBoundingClientRect().bottom))')
    assert.ok(gap>=8,'长卡名须在首屏内，底边剩余 '+gap)
    await shot('long-'+count)
  }
  win.setSize(454,756);await wait(100)
  const slots=['灵巧','大法师','装甲冲击','巨人杀手'].map((name,i)=>({name,x:.185+i*.21,y:.38,w:.09,h:.035}))
  old.event({kind:'offer',slots});await wait(180)
  assert.equal(await js('document.querySelectorAll(".augment").length'),4)
  assert.deepEqual(await js('[...document.querySelectorAll(".augment .face")].map(el=>el.dataset.v)'),slots.map(x=>x.name))
  assert.doesNotMatch(await text('#page'),/填候选|记为已选|补记已选|修改候选/)
  assert.equal(await js('document.querySelectorAll(".augment .take").length'),0)
  assert.equal(await js('document.querySelector(".xpJourney").open'),false)
  assert.doesNotMatch(await text('.hand'),/普攻特效/)
  await shot('four')
  old.event({kind:'guess',name:'大法师',slots});await wait(140)
  assert.equal((await auto()).rounds[0].inferred,true)
  await read(session('艾希',41,[3118]))
  assert.doesNotMatch(await text('.xpAutoStatus'),/基础已满足|理论达标/)
  old.event({kind:'owned',names:['大法师']});await wait(180)
  assert.ok(!(await auto()).rounds[0].inferred)
  assert.match(await text('.xpAutoStatus'),/基础已满足.*数值待核对/)
  await read(session('艾希',200,[3118],true))
  assert.equal(await js('document.querySelector(".xpAuto details").open'),false)
  assert.ok(await js('document.querySelector(".xpJourney").open'))
  const facts=await js('document.querySelector(".xpAuto").textContent')
  assert.match(facts,/E4.*R3/)
  assert.match(facts,/仅按通用急速估算/)
  assert.match(await text('.xpJourney'),/已购/)
  assert.match(await text('.xpJourney'),/E4/)
  assert.match(await text('.xpJourney'),/估算/)
  assert.doesNotMatch(await text('.xpJourney'),/理论达标/)
  assert.equal((await auto()).buildInputs,undefined)
  assert.equal(overlays.at(-1).dead,true)
  assert.equal(overlays.at(-1).tracking,true)
  assert.match(overlays.at(-1).title,/大法师居家办公.*数值待核/)
  assert.match(overlays.at(-1).gear,/已购 残疫/)
  assert.match(overlays.at(-1).counter,/E4 R3.*待核.*估算/)
  assert.doesNotMatch(overlays.at(-1).counter,/理论达标|差 0 秒/)
  await shot('dead')
  win.setSize(396,480);await wait(100)
  assert.ok(await js('document.querySelector(".xjBody").getBoundingClientRect().top+24<=document.querySelector("#page").getBoundingClientRect().bottom'))
  await shot('dead-small')
  win.setSize(454,756);await wait(100)
  await read(session('艾希',240,[]))
  assert.equal(await js('document.querySelector(".xpAuto details").open'),false)
  assert.match(await text('.xpAutoStatus'),/缺 残疫/)
  await read(new Error('合成连接中断'))
  assert.equal(old.stopped,true)
  assert.doesNotMatch(await text('#page'),/艾希|残疫|大法师/)
  await shot('stale')
  await read(session('艾希',266,[3118]))
  assert.match(await text('.xpAutoStatus'),/基础已满足/)
  assert.equal(observers[1].openingMs,0)
  old.event({kind:'opening',id:'kda'});old.event({kind:'owned',names:['灵巧']})
  await wait(90)
  assert.deepEqual((await auto()).picked,['大法师'])
  assert.equal((await auto()).showId,'maestro')
  const ended=session('艾希',370,[3118])
  ended.events={Events:[{EventName:'GameEnd'}]}
  await read(ended)
  assert.equal(visible,true,'结束帧先到时，自动收起的主窗自动回到复盘')
  const endReads=reads
  await js('window.readOnce()')
  assert.equal(reads,endReads,'结算阶段不重复覆盖自动快照')
  await tick('EndOfGame')
  assert.ok((await auto()).observation.ended)
  assert.equal(await js('document.querySelector("#page").dataset.tab'),'review')
  assert.match(await text('#page'),/流派复盘/)
  assert.equal(await js('localStorage.getItem("lens.history")'),null)
  await shot('review')
  assert.deepEqual(clicks.slice(first),['draftChoose/ashe'])
  await tick('ChampSelect',412)
  const second=clicks.length
  await click('draftChoose','thresh')
  await click('draftChoose','h412-lantern')
  frame=session('锤石',3)
  await tick('GameStart')
  await until('document.querySelector(".xpAutoStatus")?.innerText.includes("无需核心强化")')
  assert.equal((await auto()).showId,'')
  assert.deepEqual((await auto()).picked,[])
  await read(session('锤石',23,[3119]))
  assert.match(await text('.xpAutoStatus'),/条件已满足/)
  await read(session('锤石',60,[3121],true))
  assert.match(await js('document.querySelector(".xpAuto").textContent'),/凛冬之临 → 末日寒冬/)
  assert.match(await text('.xpJourney'),/末日寒冬/)
  assert.match(await text('.xpJourney'),/已购/)
  assert.equal(overlays.at(-1).dead,true)
  assert.match(overlays.at(-1).title,/灯笼接应.*无需核心强化/)
  assert.match(overlays.at(-1).gear,/升级 凛冬之临 → 末日寒冬/)
  assert.doesNotMatch(overlays.at(-1).show,/自动匹配/)
  await shot('upgrade')
  await read(session('锤石',72,[]))
  assert.match(await text('.xpAutoStatus'),/缺 凛冬之临/)
  assert.equal(overlays.at(-1).dead,false)
  assert.match(overlays.at(-1).gear,/缺 凛冬之临.*移除 末日寒冬/)
  await tick('WaitingForStats')
  assert.ok((await auto()).observation.ended)
  assert.deepEqual(clicks.slice(second),['draftChoose/thresh','draftChoose/h412-lantern'])
  // 跳过选人预选。客户端没有补丁时，只在明确选取适用范围内的流派后启用，不能自动宣称版本一致。
  await tick('ChampSelect',22)
  frame=session('艾希',6)
  delete frame.gameData.gameVersion
  await tick('InProgress')
  await until('document.querySelector(".xpAutoStatus")?.textContent.includes("版本未确定")')
  assert.equal((await auto()).pathId,undefined)
  assert.equal(await js('document.querySelector("#dialog").open'),false)
  const late=clicks.length
  assert.ok(observers.at(-1).openingMs>0,'晚进局可以接收已授权的开场证据')
  observers.at(-1).event({kind:'focus',rect:{x:0,y:0,w:1600,h:900}})
  observers.at(-1).event({kind:'opening',id:'maestro'})
  await until('document.querySelector(".xpAutoShow")?.textContent.includes("音乐大师")')
  assert.equal((await auto()).pathId,undefined)
  await click('journeyChoose','ashe')
  assert.equal((await auto()).pathId,'ashe')
  assert.deepEqual(clicks.slice(late),['journeyChoose/ashe'])
  observers.at(-1).event({kind:'focus',rect:{x:0,y:0,w:1600,h:900}})
  await wait(400)
  const hotkey=keys.get('Control+Alt+F')
  assert.equal(typeof hotkey,'function','无卡面时可以主动改选')
  hotkey();await wait(150)
  assert.notEqual((await auto()).pathId,'ashe')
  assert.deepEqual((await auto()).picked,[])
  const button=await js('document.querySelector(".xpAuto details summary").tagName')
  assert.equal(button,'SUMMARY')
  await js('document.querySelector(".xpAuto details summary").click()')
  await read(session('艾希',200,[],true))
  // 可选的来源核对单独测试，不计入以上无操作的正常跟局。
  if(!await js('document.querySelector(".xpAuto details").open'))await js('document.querySelector(".xpAuto details summary").click()')
  await read(session('艾希',205,[],true))
  assert.ok(await js('document.querySelector(".xpAuto details").open'))
  await click('autoInspect')
  await until('document.querySelector("#dialog").open')
  await click('connection')
  await js('(()=>{const el=document.getElementById("showRule");el.value="kda";el.dispatchEvent(new Event("change",{bubbles:true}))})()')
  await click('dismiss')
  await until('document.querySelector(".xpAutoShow")?.innerText.includes("K/DA")')
  assert.equal((await auto()).showManual,true)
  const changed=observers.at(-1)
  changed.event({kind:'opening',id:'maestro'})
  await wait(80)
  assert.equal((await auto()).showId,'kda')
  const last=(await auto()).captureId
  await read(new Error('结束前中断'))
  assert.equal(await js('!!document.querySelector(".xpJourney")'),false)
  await tick('EndOfGame')
  const interrupted=await auto()
  assert.equal(interrupted.captureId,last)
  assert.equal(interrupted.showId,'kda')
  assert.equal(interrupted.observation.ended,true)
  assert.equal(interrupted.observation.interrupted,true)
  assert.match(await text('.xpAuto'),/最后一次可靠记录/)
  // 跳过预选，也不切出游戏。F 显示适用范围及将选择的玩法，按一次才关注。
  await tick('ChampSelect',22)
  frame=session('艾希',15)
  delete frame.gameData.gameVersion
  await tick('GameStart')
  await until('document.querySelector(".xpAuto[data-phase=start]")')
  const initial=overlays.at(-1)
  assert.match(initial.next,/26\.24 常规/)
  assert.equal(initial.chooseEdition,true)
  assert.equal((await auto()).pathId,undefined)
  assert.equal((await auto()).pathEdition,undefined)
  observers.at(-1).event({kind:'focus',rect:{x:0,y:0,w:1600,h:900}})
  await wait(320)
  const choose=keys.get('Control+Alt+F')
  assert.equal(typeof choose,'function')
  choose();await wait(170)
  assert.equal((await auto()).pathId,initial.nextId)
  assert.equal((await auto()).pathEdition,'16.24-normal')
  assert.equal(overlays.at(-1).chooseEdition,false)
  assert.equal((await auto()).showManual,undefined)
  await tick('WaitingForStats')
  // 客户端恢复时已经在对局中。即使又是同一英雄，也不能要求先观察到新选人，或沿用旧预选。
  const previous=(await auto()).captureId
  frame=session('艾希',51,[3118])
  await tick('InProgress')
  await until('document.querySelector(".xpAuto[data-phase=start]")')
  assert.notEqual((await auto()).captureId,previous)
  assert.equal((await auto()).pathId,undefined)
  assert.deepEqual((await auto()).items,['残疫'])
  assert.deepEqual((await auto()).picked,[])
  await tick('EndOfGame')
  // 新一局已知是另一活动规则，不能启动原授权的观察或覆盖上一份自动记录。
  await tick('ChampSelect',412)
  const watchers=observers.length
  frame=session('锤石',16)
  frame.gameData.queueId=3280
  await tick('GameStart')
  await until('document.querySelector(".xpAutoStatus")?.textContent.includes("队列")')
  assert.equal(observers.length,watchers)
  assert.equal((await auto()).hero,'艾希')
  await click('autoStop')
  const count=reads
  await js('window.readOnce()');await wait(100)
  assert.equal(reads,count)
  assert.equal(timers.size,0);assert.equal(active,0)
  assert.ok(observers.every(o=>o.stopped))
  assert.equal(await js('!!document.querySelector("#autoPanel")'),false)
  assert.deepEqual(permits.at(-1),[false])
  assert.deepEqual(errors,[])
  assert.equal(requests,0)
}
setTimeout(()=>{console.error(step+' timed out',errors);app.exit(1)},38000)
require(path.join(root,'main.cjs'))
