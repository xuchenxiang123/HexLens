'use strict'
// 离线时间线。向现有解析、跟随和计算模块送合成输入，测试只构造展示契约，不打开游戏或写入档案。
const assert=require('node:assert/strict')
const {decodeLive}=require('../app/game.cjs')
const {createFollow}=require('../app/draft-follow.cjs')
const {Tracker}=require('../app/tracking.js')
const shows=require('../app/shows.js')
for(const file of ['data','engine','session','shows','paths','tracking','insights','card-tips','build-data','build-match',
  'build-calculations','build-schema','build-runtime','build-profile','build-client','draft','experience-paths'])
  require('../app/'+file+'.js')
const D=HEX_DATA,M=Match,legacy=HexPaths,patch=HEX_LIBRARY.patch
const fact=(label,value,source,state='known')=>({label,value,state,source})
function sample(hero,time,items=[],dead=false,panel={}){
  const summonerName='OfflineFixture'
  return {gameData:{gameMode:'KIWI',gameTime:time,gameVersion:patch+'.1'},
    activePlayer:{summonerName,...panel},allPlayers:[{summonerName,championName:hero,team:'ORDER',
      isDead:dead,scores:{kills:0,deaths:0,assists:0,creepScore:0},items:items.map(itemID=>({itemID}))}]}
}
function offer(cards){
  // 人工标题框、鼠标位置和消失帧只送给内存中的 Tracker。
  const tracker=new Tracker(Object.keys(D.rarities))
  const rect={x:0,y:0,w:1920,h:1080}
  const lines=cards.map((text,i)=>({text,x:.46+(i-(cards.length-1)/2)*.36*rect.h/rect.w,y:.385,w:.08,h:.03}))
  const next=(seq,at)=>tracker.frame({seq,rect,lines:seq<=2?lines:[]},at)
  assert.equal(next(1,1000),null)
  const slots=next(2,1200).slots.map(x=>x.name)
  tracker.click({x:lines[1].x+.04,y:.47},1300)
  next(3,1400)
  const guess=next(4,1660)
  assert.equal(guess?.kind,'guess')
  return {slots,guess:guess.name}
}
function draftStub(){
  let timer,sample,event,closed=false
  const follow=createFollow(D.champions,v=>{event=v},{
    platform:'win32',now:()=>1000,later:fn=>{timer=fn},cancel:()=>{timer=null},
    open:()=>({sample:async()=>sample,close:()=>{closed=true}})
  })
  const send=async(phase,hero)=>{
    sample={phase,id:hero?M.getHero(hero).id:0}
    await timer()
    return event
  }
  return {follow,send,closed:()=>closed}
}
function selected({hero,round},uid){
  const v=HexDraft.paths(D,hero),r=v.rows.find(x=>x.uid===uid)
  assert.ok(r?.flow)
  return {hero,round,uid,pathId:r.id,name:r.name,revision:r.revision,version:v.version,edition:HexPaths.edition}
}
function selectModel({hero},choice){
  const {rows,total}=HexDraft.standings(D,'all'),r=rows.find(x=>x.hero.name===hero)
  const summary=r?.rank?'历史强度 #'+r.rank+'/'+total+' · 历史胜率 '+r.rate.toFixed(1)+'%':'历史样本不足'
  return {phase:'select',hero,path:choice?.name,summary,facts:[
    fact('本人英雄',hero,'本机选人阶段与本人英雄'),
    fact('历史样本',r?.games,'全段位 · 本地历史样本，非本局预测')]}
}
async function scenarios(){
  const c=HexBuildClient.create(legacy,{getItem:()=>null,setItem(){throw Error('不允许写入个人档')}})
  const saved=globalThis.HexPaths
  globalThis.HexPaths=c.paths
  const events=[],stub=draftStub(),{send,follow}=stub
  let game=0,s=M.blank()
  function emit(id,model,action=''){
    events.push({id,game,model:structuredClone(model),action})
  }
  function frame(...args){
    s=M.live(decodeLive(sample(...args)),s)
  }
  async function start(choice){
    const flow=await send('GameStart')
    frame(choice.hero,1)
    c.pin(s)
    const plan=HexDraft.handoff(D,choice,s,flow)
    assert.equal(plan.pathId,choice.pathId)
    Object.assign(s,{pathId:plan.pathId,pathEdition:plan.edition})
  }
  function scene(phase,facts,warning=''){
    // 结束时用锁定快照重读，不在展示组件里推算要求或判定成型。
    const state=phase==='ended'?HexBuildClient.restore(JSON.parse(JSON.stringify(s))):s
    const row=c.paths.evaluate(D,state).active
    assert.ok(row?.flow)
    const summary=HexExperience.brief(row,{scene:phase==='start'?'start':'main'}).status
    return {phase,hero:s.hero,show:shows.get(patch,s.showId)?.name||'',path:row.name,summary,facts,warning}
  }
  const gear=()=>fact('装备',s.items.join('、')||'暂无装备','本机对局 · 当前物品栏')
  const end=id=>{
    const frame=sample(s.hero,s.time+1)
    frame.events={Events:[{EventName:'GameEnd'}]}
    assert.throws(()=>decodeLive(frame),/本局已结束/)
    emit(id,scene('ended',[gear(),fact('复盘','本局快照','模拟结束信号 · 内存重读')]))
  }
  try{
    emit('off',null)
    follow.start()
    assert.equal((await send('Lobby')).state,'idle')
    emit('authorized',{phase:'idle'},'authorize')
    game=1
    emit('unknown-hero',selectModel(await send('ChampSelect')))
    emit('thresh-first',selectModel(await send('ChampSelect','锤石')))
    const ashe=await send('ChampSelect','艾希')
    emit('ashe',selectModel(ashe))
    const plan=selected(ashe,'h22-ashe')
    emit('select-ashe',selectModel(ashe,plan),'choose')
    await start(plan)
    const possible=fact('城邦候选','音乐大师、心之钢','模拟候选标题')
    const undecided=fact('城邦结果','','没有独立结果信号','unknown')
    emit('shows',scene('start',[possible,undecided]))
    const {slots,guess}=offer(['灵巧','大法师','终极唤醒','回归基本功'])
    s.candidates=slots
    emit('offer',scene('battle',[undecided,fact('候选强化',slots.join('、'),'四列标题 · 从左至右')]))
    s.showId='maestro'
    const result=fact('城邦结果',shows.get(patch,s.showId).name,'模拟演出结果文字')
    emit('show-result',scene('battle',[result]))
    M.pick(s,guess,Engine.analyze(D,s))
    s.rounds.at(-1).inferred=true
    emit('guess',scene('battle',[result,fact('强化',guess,'点击推断 · 等待计分板','pending')]))
    assert.deepEqual(M.mergeOwned(s,[guess]),[guess])
    const card=fact('强化',guess,'模拟计分板 · 本人已持有')
    emit('owned',scene('battle',[result,card]))
    const panel={abilities:{E:{abilityLevel:4},R:{abilityLevel:3}},championStats:{abilityHaste:234}}
    frame('艾希',100,[3118],false,panel)
    const ranks=fact('技能等级','E '+s.panel.rankE+' · R '+s.panel.rankR,'本机对局 · 本人技能面板')
    const cast=fact('实际互刷','','尚无独立施法证据','unknown')
    emit('panel',scene('battle',[card,gear(),ranks,fact('通用急速',s.panel.haste,'面板值，非单槽有效急速'),cast]))
    // 两个分支分别模拟可核验的槽位数据，不用上面的通用急速填充。
    const setHaste=haste=>{
      s.buildInputs={[plan.uid]:{rankE:s.panel.rankE,rankR:s.panel.rankR,hasteE:haste,hasteR:haste}}
    }
    const ranksOnly={abilities:panel.abilities}
    frame('艾希',105,[3118],false,ranksOnly)
    assert.equal(s.panel.haste,undefined)
    setHaste(0)
    const gapFacts=[card,gear(),ranks,fact('E / R 有效急速','0 / 0','模拟分槽数据'),cast]
    emit('gap',scene('battle',gapFacts))
    emit('interrupted',scene('stale',gapFacts))
    emit('resumed',scene('battle',gapFacts))
    frame('艾希',123,[3118],true,ranksOnly)
    assert.equal(s.isDead,true)
    emit('dead',scene('dead',gapFacts))
    frame('艾希',139,[3118],false,ranksOnly)
    assert.equal(s.isDead,false)
    emit('revived',scene('battle',gapFacts))
    setHaste(234)
    emit('theory',scene('battle',[gear(),ranks,fact('E / R 有效急速','234 / 234','模拟分槽数据'),cast]))
    emit('one-cast',scene('battle',[fact('最近施法','E → R','模拟单次记录 · 无冷却返还读数'),cast]))
    // 仅验证主控已经提供两项独立证据的展示结果。普通路线不要求玩家补勾选。
    const normal=s
    s=structuredClone(normal)
    Object.assign(s.buildInputs[plan.uid],{check0:true,check1:true})
    emit('evidence',scene('battle',[fact('双向返还','本次有记录','模拟双向施法及冷却读数'),
      fact('持续循环','','单组实测不能外推','unknown')]))
    s=normal
    end('review-ashe')
    assert.equal((await send('EndOfGame')).state,'idle')
    emit('waiting',{phase:'idle'})
    game=2
    const thresh=await send('ChampSelect','锤石')
    assert.equal(HexDraft.belongs(plan,thresh),false)
    const lantern=selected(thresh,'h412-lantern')
    emit('thresh',selectModel(thresh))
    emit('select-thresh',selectModel(thresh,lantern),'choose')
    await start(lantern)
    emit('lantern',scene('start',[undecided]))
    frame('锤石',33,[3084])
    const three=offer(['大力','灵巧','钢化你心'])
    emit('three',scene('battle',[gear(),undecided,fact('候选强化',three.slots.join('、'),'三列标题 · 从左至右')]))
    for(const [id,time,items] of [['buy',70,[3119]],['upgrade',135,[3121]],['sell',140,[]]]){
      frame('锤石',time,items)
      emit(id,scene('battle',[gear(),undecided]))
    }
    const next=selected(thresh,'h412-thresh')
    s.pathId=next.pathId
    emit('change',scene('battle',[gear(),undecided]),'change')
    end('review-thresh')
    await send('EndOfGame')
    emit('after-thresh',{phase:'idle'})
    game=3
    const again=await send('ChampSelect','锤石')
    assert.equal(HexDraft.belongs(lantern,again),false)
    emit('requeue',selectModel(again))
    await send('InProgress')
    frame('锤石',2)
    c.pin(s)
    assert.ok(!s.pathId&&!s.pathEdition&&!s.showId&&!s.buildInputs&&!s.items.length&&!s.picked.length)
    emit('new-game',{phase:'start',hero:s.hero,summary:'等待本局信息',facts:[gear(),undecided]})
    follow.stop()
    assert.ok(stub.closed()&&!follow.active())
    emit('revoked',null)
    return events
  }finally{
    follow.stop()
    globalThis.HexPaths=saved
  }
}
function exceptions(){
  const long='超长名称跨越窄窗'.repeat(8)
  const facts=[fact('城邦结果','心之钢','没有结果文字','unknown'),fact('来源备注','玩家自主更正','本人标注','manual'),
    fact('冲突强化','回归基本功','模拟计分板'),fact('最近读数','0','<img src=x onerror=alert(1)>'),
    fact('长来源',long,'连续标识 '+('ABC123'.repeat(24)),'pending')]
  const battle={phase:'battle',hero:'艾希',path:'大法师居家办公',show:'',summary:'条件冲突 · 回归基本功',
    warning:'本轮结果不确定，暂不计入构筑。',facts}
  return {conflict:battle,correction:{...battle,facts:facts.slice(0,3)},
    dense:{...battle,warning:'',facts:Array.from({length:16},(_,i)=>fact('读数 '+(i+1),'0','模拟长列表'))},stale:{...battle,phase:'stale'},missing:{...battle,phase:'select',hero:''},
    long:{...battle,hero:long,path:long+'流派',show:long+'城邦',summary:long+' · R 差 42 秒、E 差 42 秒'}}
}

// 复用原时间线的标题、装备、流派和结论。城邦与选卡的进度单独由模拟宿主给出。
// 同为 checking，漏读的一排没有明确推断，点击线索则另有主控标为「推断」的事实。
function followCases(timeline){
  const byId=Object.fromEntries(timeline.map(e=>[e.id,e.model]))
  function live(id,city,picks,extra={}){
    return {...byId[id],automation:{city,picks},...extra}
  }
  const pending=fact('推断','大法师','仅观察到点击与收起','pending')
  const manual=fact('城邦','K/DA','本局修正','manual')
  const confirmed=fact('已确认','大法师','选卡记录')
  const missing=fact('城邦','','未读到可靠结果','unknown')
  return {
    opening:live('shows','watching','watching'),
    four:live('offer','watching','watching'),
    result:live('show-result','read','watching'),
    inferred:live('guess','read','checking',{facts:[...byId['show-result'].facts,pending]}),
    late:live('owned','read','watching',{facts:[...byId['show-result'].facts,confirmed]}),
    away:live('offer','paused','paused',{warning:'等待可用的前台画面'}),
    back:live('shows','watching','watching'),
    noCity:live('three','unknown','watching'),
    missed:live('three','unknown','checking',{facts:[missing]}),
    unread:live('three','unknown','unknown',{facts:[missing]}),
    corrected:live('change','manual','paused',{show:'K/DA',facts:[manual]}),
    undo:live('change','unknown','watching',{facts:[missing]}),
    defeated:live('dead','read','watching'),
    alive:live('revived','read','watching'),
    disconnected:live('interrupted','read','checking'),
    review:live('review-ashe','read','checking',{recap:true,show:'',hero:'',path:'',summary:''}),
    again:live('new-game','watching','watching')
  }
}
module.exports={scenarios,exceptions,draftStub,sample,selected,followCases}
