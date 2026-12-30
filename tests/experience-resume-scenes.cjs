'use strict'
// 复用全程跟局桌面测试的入口与控制器替身，仅测错过选人、读数中断和恢复。所有输入均在进程内生成。
const {app,globalShortcut,net,ipcMain}=require('electron')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {setTimeout:wait}=require('node:timers/promises')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-resume-'))
const out=path.resolve(process.argv[2]||temp),root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
fs.mkdirSync(out,{recursive:true})
app.setPath('userData',temp);app.setPath('sessionData',temp)
app.disableHardwareAcceleration();app.dock?.hide()
const errors=[],permits=[],shots=[],actions=[],hits=[],windows=[],observers=[],overlays=[]
const timers=new Set(),keys=new Map(),pressed=[]
let clientSample,clock=0,reads=0,active=0,visible=true,requests=0,frame,focused=true,step='start'
const game=require(path.join(root,'game.cjs'))
const mock=()=>{requests++;throw Error('禁止真实读取或外部请求')}
net.fetch=mock
require(path.join(root,'native.cjs')).start=mock
globalShortcut.register=(key,fn)=>{
  // 过期回调也故意送到原处理器，验证其自身门控。只有当前注册的触发计作玩家操作。
  const handler=()=>{if(keys.get(key)===handler)pressed.push(key);return fn()}
  keys.set(key,handler)
  return true
}
globalShortcut.unregister=key=>keys.delete(key)
const handle=ipcMain.handle.bind(ipcMain)
ipcMain.handle=(channel,fn)=>handle(channel,(...args)=>{
  if(['ask','scan','gameAssist','lexicon'].includes(channel))return mock()
  if(channel==='permit')permits.push(args.slice(1))
  if(['watch','update'].includes(channel))overlays.push(args[1])
  return fn(...args)
})
// 不探测本机前台窗口。选人浮层的真实页面和预载在独立三窗用例中验证。
require(path.join(root,'draft-anchor.cjs')).watch=()=>()=>{}
const source=require(path.join(root,'draft-follow.cjs')),real=source.createFollow
source.createFollow=(heroes,send)=>real(heroes,send,{platform:'win32',now:()=>clock,
  open(){active++;return {sample:async()=>{
    if(clientSample instanceof Error)throw clientSample
    return clientSample
  },close(){active--}}},
  later(fn,ms){const timer={fn,ms};timers.add(timer);return timer},cancel:timer=>timers.delete(timer)})
require(path.join(root,'draft-watch.cjs')).createDraftWatch=mock
require(path.join(root,'watcher.cjs')).run=(labels,event,_fail,_launch,_now,_match,openingMs)=>{
  const watcher={event,openingMs,stopped:false,stop(){watcher.stopped=true}}
  observers.push(watcher)
  return watcher
}
game.readLive=async()=>{
  reads++
  const next=await frame
  if(next instanceof Error)throw next
  return game.decodeLive(next)
}
const {sample}=require(path.join(root,'../tests/experience-auto-fixtures.cjs'))
// 同名队友排在前面，带有不同的装备。完整标识出现前不能从位置、名字、物品猜测本人。
function packet(time,ids=[],ambiguous=false){
  const v=sample('艾希',time,ids,false,{championStats:{abilityHaste:234,abilityPower:104},abilities:{R:{abilityLevel:3}}})
  const self=v.allPlayers[0],mate=sample('锤石',time,[3121]).allPlayers[0]
  mate.riotId='Fixture#B'
  self.riotId='Fixture#A'
  if(!ambiguous)v.activePlayer.riotId=self.riotId
  v.allPlayers.unshift(mate)
  return v
}
async function tick(phase){
  step=phase||'client-offline'
  assert.equal(timers.size,1)
  const [timer]=timers
  timers.delete(timer);clock+=timer.ms
  clientSample=phase?{phase,id:0}:new Error('模拟客户端中断')
  await timer.fn()
  await wait(125)
}
function report(){
  return {platform:process.platform,electron:process.versions.electron,version:HEX_LIBRARY.version,
    reads,requests,permits,actions,hits,windows,shots,errors,
    observers:observers.map(({openingMs,stopped})=>({openingMs,stopped}))}
}
// 真实页面和预载，窗口留在离屏环境。单独记录激活与非激活显示，避免偏移用户的桌面焦点。
app.once('browser-window-created',(_,win)=>{
  function shown(action){
    visible=true;windows.push([step,action]);win.emit('show')
  }
  win.show=()=>shown('show')
  win.showInactive=()=>shown('showInactive')
  win.hide=()=>{visible=false;windows.push([step,'hide']);win.emit('hide')}
  win.isVisible=()=>visible
  win.isFocused=()=>visible&&focused
  win.moveTop=()=>{}
  win.setSize(396,480)
  app.on('browser-window-created',(_,overlay)=>{
    overlay.showInactive=()=>{}
    overlay.show=()=>errors.push('悬浮提示请求主动激活')
    overlay.moveTop=()=>{}
  })
  const w=win.webContents
  w.setBackgroundThrottling(false)
  w.on('console-message',d=>{if(d.level==='error')errors.push(d.message.slice(0,170))})
  w.once('did-finish-load',()=>exercise(w).then(()=>{
    fs.writeFileSync(path.join(out,'resume.json'),JSON.stringify(report(),null,2))
    console.log('RESUME PASS',JSON.stringify({version:HEX_LIBRARY.version,reads,requests,permits,shots:shots.length,hits:hits.length,actions:actions.length}))
    app.exit(0)
  }).catch(async e=>{
    console.error(step,e,errors)
    fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify(report(),null,2))
    if(!w.isDestroyed())try{
      console.error((await w.executeJavaScript('document.body.innerText')).slice(0,440))
    }catch(diag){console.error('读取页面诊断失败',diag.message)}
    app.exit(1)
  }))
})
async function exercise(w){
  const js=code=>w.executeJavaScript(code)
  const query=q=>'document.querySelector('+JSON.stringify(q)+')'
  const text=q=>js(query(q)+'?.innerText')
  const auto=()=>js('JSON.parse(localStorage.getItem("lens.lastAuto")||"null")?.state')
  const phase=()=>js(query('.xpAuto')+'?.dataset.phase')
  const facts=()=>js(query('.xpAuto dl')+'?.textContent')
  const opened=()=>js(query('#dialog')+'.open')
  const current=()=>observers.at(-1)
  const focus={kind:'focus',rect:{x:0,y:0,w:1600,h:900}}
  const binding='Control+Alt+F'
  const until=async(test,why)=>{
    for(let i=0;i<65;i++){
      if(await test())return
      await wait(45)
    }
    throw Error('等待超时 '+why)
  }
  const hud=()=>overlays.at(-1)
  const read=async next=>{
    step=next instanceof Error?'disconnect':'read '+next.gameData.gameTime
    const n=reads
    frame=next
    await js('window.readOnce()');await wait(95)
    assert.equal(reads,n+1,'每轮只读取一次')
  }
  // 一次正常命中要求按钮在原始视口中可见，中心点由本按钮接收，不能靠自动滚动放行。
  async function check(q){
    const result=await js('('+function(selector){
      const b=document.querySelector(selector)
      if(!b||b.disabled||!b.getClientRects().length)return null
      const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
      const hit=(x,y)=>document.elementFromPoint(x,y)?.closest('button')===b
      const action=b.querySelector('.xcSelect')?.getBoundingClientRect()
      const rect=[r.left,r.top,r.right,r.bottom].map(Math.round)
      const area=(b.closest('#page,#inside,#hud')||document.body).getBoundingClientRect()
      const inside=r.left>=area.left-1&&r.right<=area.right+1&&r.top>=area.top-1&&r.bottom<=area.bottom+1
      return {rect,inside,hit:hit(x,y),actionHit:action?hit(action.x+action.width/2,action.y+action.height/2):null,
        top:document.querySelector('#page').scrollTop,
        modal:document.querySelector('#inside')?.scrollTop||0}
    }+')('+JSON.stringify(q)+')')
    hits.push({step,q,...result})
    return result
  }
  async function click(a,v,scope=''){
    step=[a,v].filter(Boolean).join('/')
    const q=scope+'[data-a="'+a+'"]'+(v===undefined?'':'[data-v="'+v+'"]')
    const result=await check(q)
    assert.ok(result?.hit&&result.inside&&result.actionHit!==false,q+' '+JSON.stringify(result))
    assert.equal(result.top,0,step+' 不能靠页面自动滚动')
    assert.equal(result.modal,0,step+' 不能靠弹窗自动滚动')
    assert.ok(visible,'不能模拟点击已收起的主窗口')
    focused=true
    await js('(()=>{const b='+query(q)+';b.focus({preventScroll:true});b.click()})()')
    if(a==='draftFollowAccept')await until(async()=>timers.size===1&&!await opened()&&await phase()==='idle',step)
    if(a==='autoStop')await until(async()=>!active&&!await phase(),step)
    if(a==='paths'||a==='compactPaths')await until(opened,step)
    if(a==='dismiss')await until(async()=>!await opened(),step)
    if(a==='setPath')await until(async()=>!await opened()&&(await auto())?.pathId===v,step)
    if(['compact','hudtab','compactPaths'].includes(a)){
      const height=a==='compact'?202:480
      await until(()=>js('innerHeight==='+height),step)
    }
  }
  async function shot(name){
    step=name
    const overflow=await js(`[...document.querySelectorAll('#shell,#page,#bar,#hud,.xpAuto,.xpChoice,.xpJourney,.xpRecap,#inside')]
      .filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className)`)
    assert.deepEqual(overflow,[],name+' 横向溢出')
    const opts={stayHidden:true,stayAwake:true}
    await w.capturePage(undefined,opts);await wait(100)
    const pic=await w.capturePage(undefined,opts)
    assert.ok(!pic.isEmpty())
    fs.writeFileSync(path.join(out,'resume-'+name+'.png'),pic.toPNG())
    shots.push({name,phase:await phase(),visible,reads,size:await js('[innerWidth,innerHeight]')})
  }
  await until(async()=>windows.length>0&&await js('!!document.querySelector("#launch [data-a=draftFollowAccept]:enabled")'),'显示授权入口')
  await js('document.fonts.ready.then(()=>true)')
  if(process.argv[4])assert.equal(String(HEX_LIBRARY.version),process.argv[4],'本次资料包版本不符')
  const initialWindows=windows.length
  assert.equal(active+reads+observers.length,0)
  assert.deepEqual(await js('[innerWidth,innerHeight]'),[396,480])
  // 用原始同步回调推进轮询，观察真实 DOM 输入和意外弹窗，区别于游戏信号。
  await js(`(()=>{
    const original=window.setInterval
    window.setInterval=(fn,delay,...args)=>{
      if(delay===5000&&fn.name==="sync"){window.readOnce=fn;return original(fn,600000)}
      return original(fn,delay,...args)
    }
    const seen=window.resumeInputs=[]
    for(const type of ['keydown','input','change','submit','click']){
      document.addEventListener(type,e=>{
        const data=e.target.closest('button')?.dataset
        seen.push(type==='click'&&data?.a?[data.a,data.v].filter(Boolean).join('/'):type)
      },true)
    }
    new MutationObserver(es=>{for(const e of es)if(e.oldValue===null)seen.push('dialog')})
      .observe(document.querySelector('#dialog'),{attributeFilter:['open'],attributeOldValue:true})
  })()`)
  async function inputs(scene,expected=[],shortcuts=[]){
    const actual=await js('window.resumeInputs.splice(0)')
    const hotkeys=pressed.splice(0)
    actions.push({scene,actual,hotkeys,clicks:actual.filter(a=>a!=='dialog').length})
    assert.deepEqual(hotkeys,shortcuts,scene+' 按键次数不一致')
    assert.deepEqual(actual,expected,scene+' 出现额外操作')
  }

  async function stale(reason){
    assert.equal(await phase(),'stale')
    assert.equal(await opened(),false)
    assert.ok(await js(query('#strip')+'.hidden'))
    assert.ok(await js(query('.xpAuto [data-a=paths]')+'.hidden'))
    assert.match(await text('.xpAuto'),reason)
    assert.doesNotMatch(await text('body'),/艾希|锤石|大法师|残疫|炽天使|等待下局|手动录入/)
    assert.equal(await facts(),'')
    assert.ok((await check('.xpAuto [data-a=autoStop]'))?.hit)
    assert.ok(observers.every(o=>o.stopped))
    assert.ok(!keys.has(binding))
  }
  async function running(when){
    await until(async()=>await phase()===when&&current()&&!current().stopped,when)
    assert.equal(await opened(),false)
    assert.equal(active,1)
    assert.equal(observers.filter(o=>!o.stopped).length,1)
    const s=await auto()
    assert.equal(s.hero,'艾希')
    assert.equal(s.buildBook.version,HEX_LIBRARY.version)
    assert.equal(s.observation.fresh,true)
    assert.ok(s.captureId)
    assert.equal(s.showId,'')
    assert.match(await facts(),/英雄已知艾希本机对局/)
    assert.doesNotMatch(await facts(),/锤石|末日寒冬|Fixture#|OfflineFixture/)
    assert.doesNotMatch(JSON.stringify(s),/Fixture#|OfflineFixture/)
    return s
  }
  async function stopped(){
    assert.equal(active,0)
    assert.equal(timers.size,0)
    assert.deepEqual(permits.at(-1),[false])
    assert.ok(observers.every(o=>o.stopped))
    assert.equal(await phase(),undefined)
    assert.ok(!keys.has(binding))
    const before=reads
    await js('window.readOnce()')
    assert.equal(reads,before,'停止后，排队的同步回调不得再读取')
  }

  // 直接接入已打了三分钟的对局，跳过大厅和选人。身份暂不可用时不能让玩家补填。
  assert.equal(await js('document.querySelectorAll("#launch [data-a=draftFollowAccept]:enabled").length'),1)
  assert.equal(await js('document.querySelector("#dialog").open'),false)
  await shot('consent')
  assert.equal(active+reads+observers.length,0)
  await click('draftFollowAccept','full','#launch ')
  assert.deepEqual(permits,[[true,true,true]])
  await inputs('本次运行授权',['draftFollowAccept/full'])
  frame=packet(180,[3118],true)
  await tick('InProgress')
  await until(async()=>await phase()==='stale','等待本人')
  await stale(/本人|英雄/)
  assert.doesNotMatch(await text('.xpAuto'),/手动选择|手动录入|手动框选/)
  assert.equal(await auto(),undefined)
  assert.equal(observers.length,0)
  await shot('ambiguous')
  await read(packet(185,[3118,3003]))
  const first=await running('battle')
  assert.deepEqual(first.items,['残疫','大天使之杖'])
  assert.equal(first.pathId,undefined)
  assert.equal(current().openingMs,0,'错过开场后不补采城邦')
  assert.match(await facts(),/城邦未知未读到可靠结果/)
  assert.match(await facts(),/已购已知残疫、大天使之杖本人对局面板/)
  assert.equal(await js(query('#page')+'.scrollTop'),0)
  await shot('late-join')
  await inputs('本人核对与错过开场')
  const ids=await js('[...document.querySelectorAll("#journeyInline .xcEntry")].map(b=>b.dataset.v)')
  assert.deepEqual(ids,hud().options)
  assert.ok(ids.includes('ashe')&&ids.includes('h22-volley')&&ids.includes('h22-onhit'))
  for(const id of ids){
    const hit=await check('#journeyInline [data-v="'+id+'"]')
    assert.ok(hit?.hit&&hit.actionHit&&hit.inside&&hit.top===0,id+' 首屏整行和选用文字都须在可点击的区域')
  }
  assert.match(await text('#journeyInline'),/必需强化[\s\S]*大法师[\s\S]*已购 残疫/)
  assert.ok((await check('.xpAuto [data-a=paths]'))?.hit)
  await click('setPath','ashe','#journeyInline ')
  assert.equal((await auto()).pathId,'ashe')
  assert.equal(await opened(),false)
  await inputs('首次选择',['setPath/ashe'])

  // 残疫所在槽位漏读。之后看到升级件也不能推断中间发生了出售、购买或升级。
  await read(packet(190,[3003,0]))
  const gap=await running('battle')
  assert.equal(gap.observation.itemsKnown,false)
  assert.deepEqual(gap.items,['大天使之杖'])
  assert.match(await facts(),/其他装备未知部分槽位暂时无法核对/)
  assert.match(await text('.xpJourney'),/装备待核/)
  assert.doesNotMatch([await text('.xpAuto'),hud().gear,hud().counter].join(' '),/缺 残疫|移除|已购 残疫/)
  assert.equal(hud().signal.gear,undefined)
  await shot('item-gap')
  await read(packet(195,[3040]))
  const complete=await running('battle')
  assert.equal(complete.observation.itemsKnown,true)
  assert.deepEqual(complete.items,['炽天使之拥'])
  assert.equal(complete.observation.change,undefined)
  assert.equal(hud().signal.gear,undefined)
  assert.match(await text('.xpAutoStatus'),/缺 残疫/)
  assert.deepEqual(complete.buildTrail.events,[
    {at:185,kind:'choose',value:'ashe'},{at:195,kind:'inventory',value:190}])
  await inputs('装备缺读与恢复')

  // 短断时两个信号分别失效。保留快照，停观察，客户端未恢复前不主动反复发出读取。
  const old=current(),saved=first.captureId
  focused=false
  step='game-focus'
  old.event(focus)
  await until(()=>keys.has(binding),'注册局内改选键')
  assert.equal(visible,false)
  const staleKey=keys.get(binding)
  await read(new Error('合成连接中断'))
  await stale(/中断/)
  await tick(null)
  const paused=reads,count=overlays.length
  await js('window.readOnce()')
  old.event(focus)
  old.event({kind:'owned',names:['灵巧']})
  staleKey()
  await wait(95)
  assert.equal(reads,paused)
  assert.equal(overlays.length,count,'已失效的观察和按键不得再生成提示')
  assert.equal(visible,true)
  assert.deepEqual((await auto()).picked,[])
  await shot('offline')
  frame=packet(205,[3118])
  await tick('Reconnect')
  const restored=await running('battle')
  assert.notEqual(current(),old)
  assert.equal(current().openingMs,0)
  assert.equal(restored.captureId,saved)
  assert.equal(restored.pathId,'ashe')
  assert.deepEqual(restored.items,['残疫'])
  assert.equal(restored.observation.change,undefined)
  assert.equal(restored.observation.resumedFrom,195)
  assert.deepEqual(restored.buildTrail.events,[...complete.buildTrail.events,{at:205,kind:'resume',value:195}])
  assert.equal(hud().signal.gear,undefined)
  await inputs('双路短断、过期事件与自动恢复')
  await shot('resumed')

  // 玩家自愿改选，轮询期间不得替换焦点或额外要求确认。
  await click('paths',undefined,'.xpAuto ')
  const target='#journeyChoice [data-v="h22-volley"]'
  await js(query(target)+'.focus({preventScroll:true})')
  await read(packet(210,[3118,0]))
  assert.equal(await js('document.activeElement.dataset.v'),'h22-volley')
  assert.match(await text(target),/待核 帝国指令/)
  assert.equal(current().stopped,false)
  await shot('switch')
  await click('setPath','h22-volley','#journeyChoice ')
  assert.equal(await opened(),false)
  assert.equal(await js('document.activeElement.dataset.a'),'paths')
  assert.equal((await auto()).pathId,'h22-volley')
  await inputs('主窗自愿改选',['paths','dialog','setPath/h22-volley'])
  focused=false
  step='game-switch'
  current().event(focus)
  await until(()=>keys.has(binding),'游戏返回前台')
  assert.equal(visible,false)
  const cycle=keys.get(binding),advertised=hud().nextId
  assert.ok(ids.includes(advertised)&&advertised!=='h22-volley')
  cycle()
  await until(async()=>(await auto()).pathId===advertised,'改选为提示中的下一条')
  assert.equal(visible,false)
  await inputs('局内自愿改选',[],[binding])
  step='game-blur'
  current().event({kind:'blur'})
  await until(()=>visible&&!keys.has(binding),'失焦撤下改选键')
  cycle()
  await wait(100)
  assert.equal((await auto()).pathId,advertised)
  assert.equal(windows.at(-1)[1],'showInactive')
  await inputs('失焦后旧回调无效')

  // 结束帧先到，客户端仍在本局时保留复盘。下一局直接 InProgress，阵容相同且时钟更大。
  const end=packet(215,[3118])
  end.events={Events:[{EventName:'GameEnd'}]}
  await read(end)
  const finished=await auto()
  assert.equal(finished.captureId,saved)
  assert.equal(finished.observation.ended,true)
  assert.equal(finished.pathId,advertised)
  assert.equal(await phase(),'ended')
  assert.match(await text('.xpRecap'),/艾希[\s\S]*对局结束/)
  await shot('review')
  const atEnd=reads
  await js('window.readOnce()')
  assert.equal(reads,atEnd)
  await tick('EndOfGame')
  assert.equal(await phase(),'ended')
  await inputs('自动复盘')

  // 连第一份回包都没到时，上一局的档案只能留在存储，不能出现在实时视图和来源。
  let deliver
  frame=new Promise(resolve=>{deliver=resolve})
  await tick('InProgress')
  await until(()=>reads===atEnd+1,'下一局第一次读取')
  assert.equal(await phase(),'idle')
  assert.match(await text('.xpAuto'),/正在读取本局英雄/)
  assert.doesNotMatch(await text('body'),/艾希|残疫|等待下局|大法师/)
  assert.equal(await facts(),'')
  assert.ok((await check('.xpAuto [data-a=autoStop]'))?.hit)
  await shot('new-wait')
  deliver(packet(300,[3003],true))
  await until(async()=>await phase()==='stale','新局同名未确定')
  await stale(/本人|英雄/)
  assert.deepEqual(await auto(),finished)
  await shot('new-ambiguous')
  await read(packet(305,[3003]))
  const second=await running('battle')
  assert.notEqual(second.captureId,saved)
  assert.equal(second.pathId,undefined)
  assert.deepEqual(second.items,['大天使之杖'])
  assert.deepEqual(second.picked,[])
  assert.deepEqual(second.buildTrail.events,[])
  assert.equal(second.observation.resumedFrom,undefined)
  assert.equal(second.observation.change,undefined)
  assert.doesNotMatch(await facts(),/残疫|大法师|炽天使/)
  assert.match(await text('.xpAutoStatus'),/未指定流派/)
  await inputs('同英雄新局，迟到的首帧与新快照')
  await shot('new-confirmed')

  // 主动停止，包括一条未完成的局内读取。重新授权后旧响应也不能启动观察或改写存档。
  await click('setPath','h22-onhit','#journeyInline ')
  assert.equal((await auto()).pathId,'h22-onhit')
  await inputs('新局独立选择',['setPath/h22-onhit'])
  const pendingState=await auto(),watcher=current(),beforeRead=reads
  frame=new Promise(resolve=>{deliver=resolve})
  const late=js('window.readOnce()')
  await until(()=>reads===beforeRead+1,'停止前请求已发出')
  await click('autoStop',undefined,'.xpAuto ')
  await stopped()
  assert.match(await text('#foot'),/本机快照/)
  await inputs('主动停止',['autoStop'])
  await shot('stopped')
  assert.equal(await js('document.querySelector("#launch").hidden'),false)
  assert.equal(await js('document.querySelector("#dialog").open'),false)
  assert.equal(active,0)
  await click('draftFollowAccept','full','#launch ')
  assert.deepEqual(permits,[[true,true,true],[false],[true,true,true]])
  await inputs('主动重新授权',['draftFollowAccept/full'])
  const beforeRelease=overlays.length
  watcher.event(focus)
  watcher.event({kind:'owned',names:['灵巧']})
  deliver(packet(310,[3157]))
  await late
  await wait(90)
  assert.equal(overlays.length,beforeRelease)
  assert.ok(observers.every(o=>o.stopped))
  assert.deepEqual(await auto(),pendingState)
  assert.doesNotMatch(await text('body'),/中娅沙漏|艾希|灵巧/)
  frame=packet(315,[3003])
  await tick('InProgress')
  const returned=await running('battle')
  assert.notEqual(returned.captureId,second.captureId)
  assert.equal(returned.pathId,undefined)
  assert.deepEqual(returned.picked,[])
  assert.deepEqual(returned.items,['大天使之杖'])
  assert.deepEqual(returned.buildTrail.events,[])
  await inputs('已撤销的迟到读数与重新接入')
  await shot('rejoined')

  // 本局只剩 3 秒开场识别窗口。来源需区别于彻底错过开场，不能把失败变成某个城邦。
  await tick('WaitingForStats')
  frame=packet(117,[3118])
  await tick('GameStart')
  const opening=await running('start')
  assert.notEqual(opening.captureId,returned.captureId)
  assert.equal(current().openingMs,3000)
  assert.match(await facts(),/城邦未知等待开场结果/)
  current().event({kind:'openingIssue'})
  await until(async()=>(await facts()).includes('开场识别不可用'),'城邦来源待核')
  await read(packet(122,[3118]))
  assert.equal(await phase(),'battle')
  assert.match(await facts(),/城邦未知开场识别不可用/)
  // HUD 的 show 同时显示已购物品和城邦。检查全部演出名，已知装备须继续展示。
  assert.match(hud().show,/已购 1 · 残疫/)
  const shows=require(path.join(root,'shows.js')).list(HEX_LIBRARY.patch)
  assert.ok(shows.length)
  for(const rule of shows)assert.ok(!hud().show.includes(rule.name),'未知演出误写为 '+rule.name)
  assert.equal((await auto()).showId,'')
  assert.equal((await auto()).pathId,undefined)
  await inputs('未能读出演出，无需修正')
  await shot('opening-unread')

  // 精简窗是玩家自行打开的主程序视图。需核对眼前的 #hud，不能只测隐藏的 #page。
  async function compact(expected){
    assert.deepEqual(await js('[innerWidth,innerHeight]'),[396,202])
    assert.equal(await js(query('#hud .miniFollow')+'.dataset.phase'),expected)
    assert.equal(await js(query('#hud')+'.scrollTop'),0)
    assert.ok(await js(query('#hud')+'.scrollHeight<='+query('#hud')+'.clientHeight+1'))
    assert.ok((await check('#hud [data-a=autoStop]'))?.hit)
    const body=await text('body')
    assert.doesNotMatch(body,/本机对局|识别选卡|手动录入|参考/)
    return body
  }
  await click('setPath','ashe','#journeyInline ')
  await click('compact',undefined,'#bar ')
  await inputs('本局主动选择并切换精简窗',['setPath/ashe','compact'])
  assert.match(await compact('battle'),/艾希 · 大法师居家办公[\s\S]*已购 残疫/)
  await shot('compact-active')
  const focusButton=a=>js(query('#hud [data-a='+a+']')+'.focus({preventScroll:true})')
  await focusButton('compactPaths')
  await read(packet(127,[3003,0]))
  const partial=await compact('battle')
  assert.match(partial,/大天使之杖[\s\S]*装备缺读/)
  assert.doesNotMatch(partial,/缺 残疫|已购 残疫/)
  assert.equal(await js('document.activeElement.dataset.a'),'compactPaths')
  await shot('compact-gap')
  await focusButton('autoStop')
  for(const [next,name] of [[packet(132,[3118],true),'compact-unknown'],[new Error('模拟中断'),'compact-offline']]){
    await read(next)
    const staleText=await compact('stale')
    assert.match(staleText,/读取中断|等待恢复/)
    assert.doesNotMatch(staleText,/艾希|锤石|大法师|残疫|大天使|帝国指令|改选流派/)
    assert.ok(current().stopped)
    assert.equal(await js('document.activeElement.dataset.a'),'autoStop')
    await shot(name)
  }
  await read(packet(142,[3040]))
  assert.match(await compact('battle'),/艾希 · 大法师居家办公[\s\S]*已购 炽天使之拥/)
  assert.equal(await js('document.activeElement.dataset.a'),'autoStop')
  assert.equal((await auto()).captureId,opening.captureId)
  assert.ok((await check('#hud [data-a=compactPaths]'))?.hit)
  await shot('compact-restored')
  await inputs('精简窗连续缺读、失联和恢复')

  // 从精简窗打开对话框后原按钮消失，关闭时应落到展开主窗的同一决策入口。
  for(const choose of [false,true]){
    await click('compactPaths',undefined,'#hud ')
    assert.match(await text('#journeyChoice'),/当前[\s\S]*大法师居家办公/)
    if(choose)await click('setPath','h22-volley','#journeyChoice ')
    else await click('dismiss',undefined,'#dialog ')
    assert.equal(await opened(),false)
    assert.ok(await js('document.activeElement===document.querySelector(".xpAuto [data-a=paths]")'))
    assert.equal((await auto()).pathId,choose?'h22-volley':'ashe')
    await inputs(choose?'精简窗自愿改选':'精简窗自愿取消改选',
      ['compactPaths','dialog',choose?'setPath/h22-volley':'dismiss'])
    await click('compact',undefined,'#bar ')
    await inputs('主动返回精简窗',['compact'])
  }
  await focusButton('autoStop')
  await tick('EndOfGame')
  assert.match(await compact('ended'),/本局结束[\s\S]*查看复盘[\s\S]*已停止更新/)
  assert.equal(await js('document.activeElement.dataset.a'),'autoStop')
  assert.ok((await check('#hud [data-a=hudtab][data-v=review]'))?.hit)
  await shot('compact-review')
  await inputs('精简窗自动结算')
  await click('hudtab','review','#hud ')
  assert.deepEqual(await js('[innerWidth,innerHeight]'),[396,480])
  assert.match(await text('.xpRecap'),/艾希[\s\S]*对局结束/)
  assert.ok(await js('document.activeElement===document.querySelector("#tabs [data-a=tab][data-v=review]")'))
  await inputs('自愿展开完整复盘',['hudtab/review'])
  await click('autoStop',undefined,'.xpAuto ')
  await stopped()
  await inputs('结束测试与撤销授权',['autoStop'])
  assert.deepEqual(permits,[[true,true,true],[false],[true,true,true],[false]])
  assert.equal(await js('localStorage.getItem("lens.history")'),null)
  assert.ok(windows.slice(initialWindows).every(([,event])=>event!=='show'),'自动恢复时不得前置抢焦')
  for(const hit of hits){
    assert.ok(hit.inside&&hit.hit&&hit.actionHit!==false,hit.step+' 入口不可点 '+hit.q)
    assert.equal(hit.top+hit.modal,0,hit.step+' 首屏操作不能依赖滚动')
  }
  assert.deepEqual(errors,[])
  assert.equal(requests,0)
}
setTimeout(()=>{console.error(step+' timed out',errors);app.exit(1)},80000)
require(path.join(root,'main.cjs'))
