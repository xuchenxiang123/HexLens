'use strict'
// electron tests/experience-unconfirmed-scenes.cjs <全新输出目录> [应用目录] [--repeat]
// 仅向离屏窗口、合成客户端和读取器的内存管道发送信号，不打开游戏或操作系统快捷键。
const {app,net,globalShortcut,ipcMain}=require('electron')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream')
const {setTimeout:delay}=require('node:timers/promises')
const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hexlens-pending-'))
const out=path.resolve(process.argv[2]||home)
if(out!==home)fs.mkdirSync(out)
app.setPath('userData',home)
app.setPath('sessionData',home)
app.disableHardwareAcceleration()
app.dock?.hide()
const root=path.resolve(process.argv[3]&&!process.argv[3].startsWith('--')?process.argv[3]:path.join(__dirname,'../app'))
const local=file=>require(path.join(root,file))
const {sample}=require('./experience-auto-fixtures.cjs')
const hero='艾希',card='大法师',item='残疫'
const id=HexBuildMatch.idOf(HEX_LIBRARY.builds.find(r=>r.id==='h22-ashe'))
const expected=[]
const report={repeat:process.argv.includes('--repeat'),version:HEX_LIBRARY.version,electron:process.versions.electron,reads:[],phases:[],permits:[],clicks:[],
  events:[],boards:[],screens:{},hits:[],shots:[],errors:[],issues:[],requests:0}
let packet,pending,poll,mainVisible=false,hud,layer,view,reader
const forbid=()=>{report.requests++;throw Error('禁止真实外部调用')}
net.fetch=forbid
local('native.cjs').start=forbid
local('draft-watch.cjs').createDraftWatch=forbid
// 记录是否意外注册了补记动作，测试不会触发任何快捷键。
globalShortcut.register=key=>{
  if(/^Control\+Alt\+[1-4]$/.test(key))report.errors.push('全程跟局出现补记键')
  return true
}
globalShortcut.unregister=()=>{}
// 不探测本机前台窗口。选人浮层的真实页面和预载在独立三窗用例中验证。
local('draft-anchor.cjs').watch=()=>()=>{}
const follow=local('draft-follow.cjs'),create=follow.createFollow
follow.createFollow=(heroes,send)=>create(heroes,send,{platform:'win32',now:()=>1000,
  open:()=>({sample:async()=>{report.phases.push(pending.phase);return pending},close(){}}),
  later(fn){poll=fn;return fn},cancel(){poll=null}})
const game=local('game.cjs')
game.readLive=async()=>{
  report.reads.push(packet.gameData.gameTime)
  return game.decodeLive(packet)
}
const handle=ipcMain.handle.bind(ipcMain)
ipcMain.handle=(op,run)=>handle(op,(sender,...args)=>{
  if(['ask','gameAssist','scan','lexicon'].includes(op))return forbid()
  if(op==='watch'||op==='update')hud=args[0]
  if(op==='permit')report.permits.push(args)
  return run(sender,...args)
})

// 走正式换列、点击、面板关闭、共用图标和双帧校验。仅替换子进程与图标分类输出。
const watcher=local('watcher.cjs'),start=watcher.run
const rect={x:0,y:0,w:1600,h:900}
let serial=0
watcher.run=(labels,event,fail,_launch,_clock,_match,openingMs)=>{
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:0})
  const owner=++serial
  let ms=0,seq=0,armed=false
  child.stdin.on('data',bytes=>{
    const msg=JSON.parse(bytes.toString())
    if('arm' in msg)armed=msg.arm
  })
  function send(row,delta=200){
    ms+=delta
    child.stdout.write(JSON.stringify(row)+'\n')
  }
  function frame(data,delta,duplicate=false){
    if(!duplicate)seq++
    send({type:'frame',seq,rect,session:owner,lines:[],...data},delta)
  }
  function cards(names,changed=[]){
    const centers=names.map((_,i)=>.5+(i-(names.length-1)/2)*.2)
    const lines=names.map((text,i)=>({text,x:centers[i]-.04,y:.38,w:.08,h:.035}))
    frame({panel:'open',columns:names.length,centers,lines,changed})
    return centers
  }
  function board(icon,duplicate=false,interval=220){
    report.boards.push({owner,icon,duplicate,interval})
    frame({panel:'unknown',board:{row:1,icons:[icon]}},interval,duplicate)
  }
  function tap(center){
    assert.ok(armed,'必须先有稳定的完整候选')
    send({type:'click',x:center,y:.47},100)
    assert.ok(!armed)
    for(const gap of [150,380,410])frame({panel:'closed'},gap)
  }
  const match=icon=>icon==='shared'?{review:[card,'灵巧']}:icon==='own'?{strong:true,names:[card]}:null
  reader={owner,send,frame,cards,board,tap,armed:()=>armed,stopped:()=>child.stdin.writableEnded,late:event}
  return start(labels,v=>{
    report.events.push({owner,kind:v.kind,seq,ms,names:v.names||v.slots?.map(x=>Array.isArray(x)?x:x.name),name:v.name})
    event(v)
  },fail,()=>child,()=>ms,match,openingMs)
}
function done(error){
  if(error)console.error(error)
  fs.writeFileSync(path.join(out,error?'failure.json':'unconfirmed.json'),JSON.stringify(report,null,2))
  if(!error)console.log('UNCONFIRMED PASS',JSON.stringify({version:report.version,reads:report.reads,clicks:report.clicks,shots:report.shots.length}))
  app.exit(error?1:0)
}
async function until(fn,label,timeout=3500){
  const limit=Date.now()+timeout
  do{
    if(await fn())return
    await delay(32)
  }while(Date.now()<limit)
  throw Error('未等到 '+label)
}

app.once('browser-window-created',(_,win)=>{
  win.show=win.showInactive=()=>{mainVisible=true;win.emit('show')}
  win.hide=()=>{mainVisible=false;win.emit('hide')}
  win.isVisible=win.isFocused=()=>mainVisible
  win.moveTop=()=>{}
  win.setSize(396,480)
  const w=win.webContents
  const log=e=>{if(e.level==='error')report.errors.push(e.message.slice(0,200))}
  w.on('console-message',log)
  w.setBackgroundThrottling(false)
  app.on('browser-window-created',(_,hint)=>{
    layer=hint.webContents
    view=null
    layer.on('console-message',log)
    const send=layer.send.bind(layer)
    layer.send=(channel,...args)=>{
      if(channel==='ribbon')view=args[0]
      return send(channel,...args)
    }
    hint.showInactive=hint.moveTop=()=>{}
    hint.show=()=>report.errors.push('提示窗意外获取焦点')
  })
  w.once('did-finish-load',()=>exercise(w).then(()=>done(),done))
})
async function exercise(w){
  const js=code=>w.executeJavaScript(code)
  const txt=q=>js('document.querySelector('+JSON.stringify(q)+')?.innerText')
  const saved=()=>js('JSON.parse(localStorage.getItem("lens.lastAuto")||"null")?.state')
  const capture=wc=>wc.capturePage(undefined,{stayHidden:true,stayAwake:true})
  async function picture(wc,name){
    await capture(wc)
    const image=await capture(wc)
    assert.ok(!image.isEmpty())
    const png=image.toPNG(),size=await wc.executeJavaScript('[innerWidth,innerHeight,devicePixelRatio]')
    assert.equal(size[2],report.dpr)
    assert.ok([0,1].every(i=>Math.abs(png.readUInt32BE(i*4+16)-size[i]*size[2])<=1),name+' 截图尺寸')
    fs.writeFileSync(path.join(out,name+'.png'),png)
    report.shots.push(name)
  }
  async function click(action,value,scope=''){
    const q=scope+'[data-a="'+action+'"]'+(value?'[data-v="'+value+'"]':'')
    await until(()=>txt(q),q)
    await capture(w)
    const pos=await js('('+function(selector){
      const el=document.querySelector(selector),r=el.getBoundingClientRect()
      const area=el.closest('#draftList,#inside,#page')||document.body
      const box=area.getBoundingClientRect()
      const hit=el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
      return {hit,inside:r.top>=box.top-1&&r.bottom<=box.bottom+1,scroll:area.scrollTop}
    }+')('+JSON.stringify(q)+')')
    report.hits.push({q,...pos})
    assert.ok(mainVisible&&pos.hit&&pos.inside&&!pos.scroll,q+' '+JSON.stringify(pos))
    await js('document.querySelector('+JSON.stringify(q)+').click()')
    await capture(w)
  }
  async function phase(phase){
    pending={phase,id:phase==='ChampSelect'?Match.getHero(hero).id:0}
    assert.equal(typeof poll,'function')
    await poll()
    if(pending.id)await until(async()=>await txt('.pkHero h2')===hero,phase)
    else if(phase==='InProgress')await until(async()=>reader&&!reader.stopped()&&(await saved())?.observation?.at===packet.gameData.gameTime,phase)
    else if(phase==='EndOfGame')await until(async()=>mainVisible&&(await saved())?.observation?.ended&&await txt('.xrChoice'),phase)
  }
  function equipment(at,items=[],dead=false){
    packet=sample(hero,at,items.map(name=>HEX_LIBRARY.base.items.find(i=>i.name===name).id),dead,
      {abilities:{E:{abilityLevel:4},R:{abilityLevel:3}},championStats:{abilityHaste:234,abilityPower:104,maxHealth:1900}})
  }
  async function read(at,items,dead=false){
    equipment(at,items,dead)
    await js('window.seeGame()')
    assert.equal(report.reads.at(-1),at)
  }
  await until(async()=>mainVisible&&await txt('#launch [data-a=draftFollowAccept]:enabled'),'首次启动')
  await js('('+function(){
    const schedule=window.setInterval
    window.setInterval=(fn,ms,...args)=>{
      if(ms!==5000||fn.name!=='sync')return schedule(fn,ms,...args)
      window.seeGame=fn
      return schedule(fn,600000)
    }
    const seen=window.monitorInputs=[]
    for(const type of ['click','keydown','input','change','submit'])document.addEventListener(type,e=>{
      const data=e.target.closest('button')?.dataset
      seen.push(type==='click'&&data?.a?[data.a,data.v].filter(Boolean).join('/'):type)
    },true)
    new MutationObserver(rows=>{if(rows.some(r=>r.oldValue===null))seen.push('dialog')})
      .observe(document.querySelector('#dialog'),{attributeFilter:['open'],attributeOldValue:true})
  }+')()')
  report.dpr=await js('devicePixelRatio')
  const scale=process.argv.find(v=>v.startsWith('--force-device-scale-factor='))
  if(scale)assert.equal(report.dpr,Number(scale.split('=')[1]))
  assert.equal(await js('HEX_LIBRARY.version'),report.version)
  assert.equal(await js('document.querySelectorAll("#launch [data-a=draftFollowAccept]:enabled").length'),1)
  assert.equal(await js('document.querySelector("#dialog").open'),false)
  assert.ok(!poll&&!reader&&!report.reads.length)
  await click('draftFollowAccept','full','#launch ')
  await until(()=>!!poll,'跟局授权')
  assert.deepEqual(report.permits,[[true,true,true]])
  expected.push('draftFollowAccept/full')
  async function begin(at){
    await phase('ChampSelect')
    await click('draftChoose',id,'.pkRoutes ')
    expected.push('draftChoose/'+id)
    equipment(at)
    await phase('InProgress')
    assert.equal((await saved()).pathId,id)
    assert.equal(mainVisible,false)
    reader.frame({panel:'closed'})
    await until(()=>view?.scene==='idle','游戏内提示')
  }
  async function record(key){
    await picture(w,key)
    const state=await saved()
    let overlay,scene,tag
    if(!mainVisible){
      assert.ok(layer&&!layer.isDestroyed(),key+' 提示进程不可用')
      await picture(layer,key+'-hud')
      overlay=await layer.executeJavaScript('document.body.innerText')
      scene=view.scene
      tag=view.tag
    }
    const r=report.screens[key]={mainVisible,path:state?.pathId,at:state?.observation?.at,items:state?.items,
      cards:state?.picked,rounds:state?.rounds?.map(({name,candidates,board,inferred})=>({name,candidates,board,inferred})),
      trail:state?.buildTrail?.events,inputs:await js('window.monitorInputs'),page:(await txt('#page'))?.slice(0,600),
      summary:await txt('.xpAutoStatus'),recap:await txt('.xpRecap'),live:await txt('.xpJourney'),overlay,
      hud:{status:hud?.status,gear:hud?.gear,title:hud?.title,dead:hud?.dead,notice:hud?.notice},
      scene,tag}
    assert.equal(r.path,id)
    assert.equal(mainVisible,!!state.observation.ended,key+' 主窗显示状态')
    assert.deepEqual(r.inputs,expected,'流程额外请求了输入 '+key)
    assert.equal(await js('document.querySelector("#dialog").open'),false)
    assert.doesNotMatch(overlay||'',/按住 Tab|数字补记|确认选择|请手动|请在主窗/)
    return r
  }

  // 可见性问题在两局末统一报告，存档、证据门槛和卡位异常立即中止。
  function inspect(ok,description){
    if(!ok)report.issues.push(description)
  }
  async function observeRow(names){
    await until(()=>view.cards.length===names.length&&view.cards.every((c,i)=>
      c.name===(names[i]||'识别中')&&(names[i]?!!c.value:!c.value)),'实际卡位 '+names)
    const labels=await layer.executeJavaScript('Array.from(document.querySelectorAll("aside b"),el=>el.innerText)')
    assert.deepEqual(labels,names.map(n=>n||'识别中'))
    return view.cards.map(c=>[c.name,c.value])
  }
  async function choose(n){
    const before=['灵巧','巨人杀手','装甲冲击','吞噬灵魂'].slice(0,n)
    reader.cards(before)
    assert.ok(!reader.armed())
    reader.cards(before)
    const grades=await observeRow(before)
    assert.ok(reader.armed())
    await record(n+'-before')
    reader.send({type:'refresh',changed:[1]})
    const pending=before.slice()
    pending[1]=''
    const vacant=await observeRow(pending)
    assert.ok(!reader.armed())
    assert.deepEqual(vacant,grades.map((row,i)=>i===1?['识别中','']:row))
    await record(n+'-refresh')
    const after=before.slice()
    after[1]=card
    reader.cards(after,[1])
    assert.ok(!reader.armed())
    const centers=reader.cards(after)
    const final=await observeRow(after)
    for(const i of [0,2,3])if(i<n)assert.deepEqual(final[i],grades[i])
    const offered=await record(n+'-after')
    assert.deepEqual(offered.rounds,[])
    assert.doesNotMatch(offered.overlay,/巨人杀手/)
    reader.tap(centers[1])
    await until(async()=>view?.scene==='pick'&&(await saved())?.rounds[0]?.inferred,'推断回执')
    const when=Date.now()
    const r=await record(n+'-guess')
    assert.match(r.overlay,/推断.*大法师/)
    const state=await saved()
    assert.deepEqual(state.rounds[0].candidates,after)
    assert.deepEqual(state.rounds[0].options.map(o=>o.name),after)
    return {when,round:state.rounds[0]}
  }
  function evidence(r,confirmed=false){
    // UI 内部 picked 同时存放待核和已核。分别验证原始标记、展示口径和时间线。
    assert.deepEqual(r.cards,[card])
    assert.equal(r.rounds.length,1)
    assert.equal(!!r.rounds[0].inferred,!confirmed)
    assert.equal(!!r.rounds[0].board,confirmed)
    assert.equal(r.trail.filter(e=>e.kind==='pending'&&e.value===card).length,1)
    assert.equal(r.trail.filter(e=>e.kind==='picked'&&e.value===card).length,Number(confirmed))
    const shown=r.recap||r.summary
    assert.match(shown,confirmed?/基础已满足.*数值待核对/:/核心待核对/)
    if(!confirmed)assert.doesNotMatch([shown,r.overlay,r.hud.title].join(' '),/基础已满足|条件已满足|已经成型/)
    assert.doesNotMatch([shown,r.overlay,r.hud.title].join(' '),/理论达标|必然循环|无限循环/)
    if(shown.includes('差 0 秒'))assert.match(shown,/仅按通用急速估算.*实际.*待核对/)
  }
  async function death(key,confirmed,when){
    const r=await record(key)
    evidence(r,confirmed)
    assert.equal(r.hud.dead,true)
    assert.match(r.hud.gear,/已购 残疫/)
    assert.match(r.live,/已购/)
    assert.match(r.live,/E4[\s\S]*R3/)
    assert.ok(await js('document.querySelector(".xpJourney").open'))
    if(when){
      r.afterReceiptMs=Date.now()-when
      assert.ok(r.afterReceiptMs<4500,key+' 本次采样没有覆盖回执重叠窗口')
    }
    inspect(r.scene==='gear'&&/已购 残疫/.test(r.overlay)&&/E4.*R3/.test(r.overlay),key+' 当帧未接管装备和技能')
    inspect((confirmed?/基础已满足.*数值待核/:/推断待核.*大法师/).test(r.overlay),key+' 缺少当前强化依据')
    inspect(!/等待本人已选记录|计分板识别/.test(r.overlay),key+' 仍显示旧回执')
  }
  async function revive(key,confirmed){
    const r=await record(key)
    evidence(r,confirmed)
    assert.equal(r.hud.dead,false)
    assert.ok(!await js('document.querySelector(".xpJourney").open'))
    inspect(r.scene==='idle'&&!/复活前|计分板识别|等待本人已选记录/.test(r.overlay),key+' 复活后残留阵亡详情或旧回执')
  }
  async function end(key,confirmed,round,events){
    await phase('EndOfGame')
    const r=await record(key)
    evidence(r,confirmed)
    assert.ok(mainVisible&&reader.stopped())
    assert.equal(await js('document.querySelector("#dialog").open'),false)
    assert.match(r.recap,/对局结束[\s\S]*已读装备\s*残疫/)
    if(confirmed){
      assert.match(r.recap,/已选强化\s*大法师/)
      assert.doesNotMatch(r.recap,/推断待核\s*大法师/)
    }else assert.match(r.recap,/已选强化\s*暂无确认记录[\s\S]*推断待核\s*大法师/)
    assert.deepEqual(r.trail.map(e=>[e.at,e.kind,e.value]),events)
    const state=await saved()
    assert.ok(state.captureId&&state.observation.ended)
    assert.equal(state.buildBook.version,report.version)
    assert.deepEqual(state.rounds[0].candidates,round.candidates)
    assert.deepEqual(state.rounds[0].options,round.options)
    assert.deepEqual(state.items,[item])
    return state
  }

  // 单独复核可能误推断后的同名新候选。重复标题不证明已经拥有，也不能拖住相邻列。
  async function repeatedTitle(){
    await begin(325)
    const original=await choose(3)
    await read(330,[item])
    const pending=await saved()
    const names=[card,'巨人杀手','灵巧']
    reader.cards(names)
    const positions=reader.cards(names)
    await until(()=>view.cards.length===3&&view.cards[0].name===card,'出现同名新候选')
    await capture(w)
    const same=await record('repeated')
    evidence(same)
    same.slots=view.cards.map(({name,value})=>({name,value}))
    const main=()=>js('Array.from(document.querySelectorAll(".hand .augment"),e=>({name:e.querySelector(".cardTitle").innerText,value:e.dataset.grade||""}))')
    assert.deepEqual(same.slots[0],{name:card,value:''})
    assert.match(same.page,/此前推断待核对/)
    assert.match(same.overlay,/此前推断待核对/)
    assert.deepEqual(await main(),same.slots)
    assert.deepEqual((await saved()).candidates,[])
    inspect([1,2].every(i=>same.slots[i].name===names[i]&&/^[SABCD]$/.test(same.slots[i].value)),
      '重复标题阻塞旁边两列的评级')
    inspect(/巨人杀手[\s\S]*灵巧/.test(same.page),'主窗没有保留同排其他两列')
    inspect(!/已选\s*1/.test(same.overlay)&&/推断|待核/.test(same.overlay),'脚注把推断计入了已选数量')
    // 重复标题上合成点击，即使卡面关闭也不能再添加一条或据此转为可靠持有。
    reader.tap(positions[0])
    await capture(w)
    const after=await record('repeated-click')
    evidence(after)
    assert.equal(await js('document.querySelectorAll(".hand .augment").length'),0,'点击重名列后主窗应撤下本排')
    assert.deepEqual(view.cards,[],'点击重名列后悬浮应撤下本排')
    assert.deepEqual((await saved()).rounds,pending.rounds)
    assert.deepEqual((await saved()).buildTrail,pending.buildTrail)
    // 另一列同样只读。把重名移到四列末位，确保不会按固定卡位过滤。
    const four=['灵巧','巨人杀手','吞噬灵魂',card]
    reader.cards(four)
    const positions4=reader.cards(four)
    await until(()=>view.cards.length===4&&view.cards[3].note==='此前推断待核对','四列末位重名')
    const last=await record('repeated-four')
    last.slots=view.cards.map(({name,value})=>({name,value}))
    assert.deepEqual(last.slots.map(c=>c.name),four)
    assert.deepEqual(last.slots[3],{name:card,value:''})
    assert.ok(last.slots.slice(0,3).every(c=>/^[SABCD]$/.test(c.value)))
    assert.deepEqual(await main(),last.slots)
    assert.match(last.overlay,/此前推断待核对/)
    assert.doesNotMatch(last.overlay,/已选\s*1/)
    reader.tap(positions4[1])
    await capture(w)
    evidence(await record('repeated-neighbor'))
    assert.equal(await js('document.querySelectorAll(".hand .augment").length'),0,'点击相邻列后主窗应撤下本排')
    assert.deepEqual(view.cards,[],'点击相邻列后悬浮应撤下本排')
    assert.deepEqual(await saved(),pending)
    await read(335,[item])
    const clean=['吞噬灵魂',...names.slice(1)]
    reader.cards(clean)
    const next=reader.cards(clean)
    const grades=await observeRow(clean)
    const recovered=await record('recovered')
    inspect(!/已选\s*1/.test(recovered.overlay),'新一轮脚注仍声称已确认')
    inspect(same.slots.slice(1).every((c,i)=>c.value===grades[i+1][1]),'重复标题改变了相邻列的评级')
    reader.tap(next[2])
    await until(async()=>(await saved()).rounds.length===2,'新一轮独立推断')
    const second=await record('two-pending')
    assert.deepEqual(second.cards,[card,'灵巧'])
    assert.ok(second.rounds.every(r=>r.inferred&&!r.board))
    await phase('EndOfGame')
    const review=await record('review-repeat')
    assert.match(review.recap,/核心待核对[\s\S]*暂无确认记录[\s\S]*推断待核\s*大法师、灵巧/)
    assert.doesNotMatch(review.recap,/基础已满足|条件已满足|理论达标/)
    const s=await saved()
    assert.deepEqual(report.events.filter(e=>e.kind==='guess').map(e=>e.name),[card,card,'巨人杀手','灵巧'])
    assert.deepEqual(s.rounds[0],original.round)
    assert.deepEqual(s.rounds[1].candidates,clean)
    assert.deepEqual(s.buildTrail.events.map(e=>[e.at,e.kind,e.value]),[
      [325,'choose',id],[325,'pending',card],[330,'add',item],[335,'pending','灵巧']])
    assert.deepEqual(report.boards,[])
    assert.deepEqual(report.reads,[325,330,335])
    assert.deepEqual(report.phases,['ChampSelect','InProgress','EndOfGame'])
    await finish(s)
  }
  if(report.repeat)return repeatedTitle()

  // 第一局没有任何计分板帧。控制器的 4.5 秒临时回执计时保持原样，主动让下一帧与其重叠。
  await begin(125)
  const first=await choose(3)
  await read(130,[item],true)
  await death('dead-pending',false,first.when)
  await read(135,[item])
  await revive('alive-pending',false)
  await read(140,[])
  const removed=await record('sold')
  evidence(removed)
  assert.deepEqual(removed.items,[])
  inspect(/移除 残疫/.test(removed.overlay),'残疫移除不可见')
  await read(145,[item])
  const back=await record('bought')
  evidence(back)
  inspect(/新增 残疫/.test(back.overlay),'重新购入不可见')
  const one=await end('review-pending',false,first.round,[
    [125,'choose',id],[125,'pending',card],[130,'add',item],[140,'remove',item],[145,'add',item]])
  assert.deepEqual(report.boards,[])
  const old=reader
  assert.ok(old.stopped())
  assert.deepEqual(report.events.map(e=>e.kind),['focus','offer','partial','offer','uncertain','guess'])

  // 第二局同英雄、同流派、时间更大。让已关闭的管道和已派发的回调各迟到一次。
  await begin(205)
  const next=await saved()
  assert.notEqual(next.captureId,one.captureId)
  assert.deepEqual(next.rounds,[])
  assert.deepEqual(next.items,[])
  assert.deepEqual(next.buildTrail.events,[{at:205,kind:'choose',value:id}])
  old.cards(['灵巧','巨人杀手','装甲冲击'])
  old.cards(['灵巧','巨人杀手','装甲冲击'])
  old.late({kind:'owned',names:['灵巧']})
  const fresh=await record('late')
  assert.deepEqual(await saved(),next)
  assert.deepEqual(view.cards,[])
  assert.doesNotMatch(fresh.overlay,/灵巧|推断|复活前/)
  const second=await choose(4)
  const guessed=await saved()
  reader.board('shared')
  reader.board('shared')
  assert.equal(report.events.at(-1).kind,'shared')
  evidence(await record('ambiguous'))
  reader.board('own')
  reader.board('own',true)
  const duplicate=await record('duplicate')
  evidence(duplicate)
  assert.deepEqual(await saved(),guessed)
  await read(210,[item])
  const purchase=await record('bought-pending')
  purchase.afterReceiptMs=Date.now()-second.when
  assert.ok(purchase.afterReceiptMs<4500)
  evidence(purchase)
  assert.match(purchase.hud.gear,/已购 残疫/)
  inspect(/(新增|已购) 残疫/.test(purchase.overlay),'相关新装备被前一帧回执遮挡')

  // 超过旧证据的 5 秒窗口后须重新累计两次。首次重复帧和过期帧都不能升格为持有。
  reader.board('own',false,5100)
  evidence(await record('expired'))
  // 采集间隔超过 2.1 秒会清空旧牌面。清空不是对上一帧图标的第二次确认。
  assert.deepEqual(report.events.slice(-2).map(v=>v.kind),['shared','clear'])
  assert.ok(!report.events.some(v=>v.kind==='owned'))
  reader.board('own')
  await until(async()=>(await saved())?.rounds[0]?.board&&view?.scene==='pick','本人持有核实')
  const confirmedAt=Date.now()
  const confirmed=await record('confirmed')
  evidence(confirmed,true)
  assert.match(confirmed.overlay,/计分板识别.*大法师/)
  assert.match(confirmed.overlay,/新增 残疫/,'同一读数获得确认时保留新装备')
  await read(215,[item],true)
  await death('dead-confirmed',true,confirmedAt)
  await read(220,[item])
  await revive('alive-confirmed',true)
  const two=await end('review-confirmed',true,second.round,[
    [205,'choose',id],[205,'pending',card],[210,'add',item],[210,'picked',card]])
  assert.ok(report.boards.every(v=>v.owner===reader.owner))
  assert.deepEqual(report.events.filter(v=>v.owner===reader.owner).map(v=>v.kind),
    ['focus','offer','partial','offer','uncertain','guess','shared','clear','owned'])
  assert.deepEqual(report.reads,[125,130,135,140,145,205,210,215,220])
  assert.deepEqual(report.phases,['ChampSelect','InProgress','EndOfGame','ChampSelect','InProgress','EndOfGame'])
  await finish(two)
  async function finish(last){
    await click('autoStop',undefined,'.xpAuto ')
    await until(()=>!poll&&reader.stopped(),'停止跟局')
    expected.push('autoStop')
    const actions=await js('window.monitorInputs')
    assert.deepEqual(actions,expected)
    report.clicks=actions.filter(a=>a!=='dialog')
    assert.deepEqual(report.permits,[[true,true,true],[false]])
    reader.late({kind:'owned',names:['吞噬灵魂']})
    await capture(w)
    assert.deepEqual(await saved(),last)
    assert.equal(await js('localStorage.getItem("lens.history")'),null)
    assert.deepEqual(report.errors,[])
    assert.equal(report.requests,0)
    assert.deepEqual(report.issues,[],'局内可见结果')
  }
}
setTimeout(()=>done(Error('离屏验证超时')),60000)
local('main.cjs')
