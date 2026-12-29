'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream')
const {setTimeout:wait}=require('node:timers/promises')
const app=name=>require('../app/'+name)
for(const name of ['data','engine','session','paths','build-calculations','build-match','build-runtime',
  'agent-context','coach','insights','analysis'])app(name+'.js')
globalThis.HexShows=app('shows.js')
const {decodeLive}=app('game.cjs'),watcher=app('watcher.cjs')
const O=app('build-observation.js'),library=app('agent-library.js'),schema=app('build-schema.js')
const recap=app('build-recap.js')
const pack=app('build-data.js'),home='h22-ashe',lantern='h412-lantern'
const privateText='SYNTHETIC_PRIVATE',offer=['大法师','灵巧','循环往复']

// 同名的队友排在本人之前，且持有目标装备。只有完整的合成 ID 能确定本人。
function frame(hero,time,items,{ap=104,haste=234,rank=4,panel=true}={}){
  const user=i=>({summonerName:privateText,riotId:privateText+'#'+i})
  const player=(i,championName,gear)=>({...user(i),team:i===3?'CHAOS':'ORDER',championName,
    scores:{kills:0,deaths:0,assists:0,creepScore:time},isDead:false,
    items:gear.map(v=>Number.isInteger(v)?{itemID:v}:v)})
  const stats={championStats:{abilityHaste:haste,abilityPower:ap,maxHealth:1900},
    abilities:{W:{abilityLevel:4},E:{abilityLevel:rank},R:{abilityLevel:3}}}
  return decodeLive({gameData:{gameMode:'KIWI',gameVersion:'16.24.1',gameTime:time},
    activePlayer:{...user(1),...(panel?stats:{}),raw:privateText},image:privateText,credential:privateText,
    allPlayers:[player(2,hero==='索拉卡'?'提莫':'索拉卡',[3118,3119]),player(1,hero,items),
      player(3,hero==='贾克斯'?'凯南':'贾克斯',[])]})
}

// 复用 ui.js 的全程跟局调用次序。没有游戏读取、桌面桥或模型服务，只有测试主动结束的内存请求。
function follow({hero='艾希',mode='smart',ready=true,custom=[]}={}){
  const rt=HexBuildRuntime.create(HexPaths,pack)
  rt.use(pack,custom)
  const requests=[],events=[]
  let cancels=0,s=Match.blank(),paths,result
  const client=HexAnalysis.create({
    ask:payload=>new Promise((resolve,reject)=>requests.push({payload,resolve,reject})),
    cancel:async()=>{cancels++}
  },done=>{if(done)events.push(done)},1)
  function update(){
    O.invalidateCorrections(s)
    paths=rt.paths.evaluate(HEX_DATA,s)
    result=Engine.analyze(HEX_DATA,s)
    client.update(s,result,{paths,mode,ready,limit:2,provider:'ollama',model:'simulated',skip:true,
      review:!!s.observation.ended,paused:!s.observation.fresh||!!s.observation.ended,
      capture:s.candidates.length>=3,partial:s.candidates.length>0&&s.candidates.length<3})
  }
  function tick(time,items=[],opts={}){
    const f=frame(hero,time,items,opts),old=s
    // 主窗另有新选人流水。时钟未回退时也要显式以空局开始，不能靠英雄名识别新局。
    s=Match.live(f,opts.first?Match.blank(old.band):old)
    const changed=s.rounds!==old.rounds
    if(changed)client.reset()
    Match.bindPool(s,{names:Match.cards,patch:pack.patch,release:'simulated',unrated:[]})
    rt.pin(s)
    O.observe(s,old,f,pack.base)
    if(changed){
      s.pathEdition=rt.paths.edition
      s.showId=''
    }
    update()
  }
  function select(id){
    if(id)s.pathId=id
    else delete s.pathId
    update()
    if(id)assert.equal(paths.active?.id,id)
  }
  function stale(){
    O.stale(s)
    client.clearQueue()
    s.candidates=[]
    update()
  }
  function show(id,manual=false){
    if(manual){s.showId=id;s.showManual=!!id;s.showSource=id?'manual':''}
    else if(!O.applyShow(s,id,s.cardPatch))return false
    client.cancel(true)
    update()
    return true
  }
  function correct(){
    s.buildInputs={[home]:{check0:true,check1:true,hasteE:234,hasteR:234}}
    s.inputBasis={[home]:O.basis(s)}
    update()
  }
  const view=(focus='gear')=>client.describe(focus)
  const snap=(focus='gear')=>JSON.parse(client.preview(view(focus)).snapshot)
  return {tick,select,stale,show,correct,update,view,snap,client,requests,events,
    get s(){return s},get paths(){return paths},get cancels(){return cancels}}
}

test('跟局只使用本人可证实的装备和槽位，计分板确认才改变投影，通用急速不写成达标',()=>{
  const a=follow()
  a.tick(8)
  a.select('ashe')
  assert.equal(a.s.hero,'艾希')
  assert.deepEqual(a.s.items,[])
  assert.ok(a.s.blue[1].items.includes('残疫'))
  assert.equal(a.snap().关注流派.checks.find(c=>c.kind==='item').state,'missing')
  a.s.candidates=[...offer]
  a.update()
  const initial=a.view('cards')
  assert.deepEqual(a.snap('cards').关注流派.confirmed,[])
  Match.pick(a.s,'大法师',Engine.analyze(HEX_DATA,a.s))
  a.s.rounds.at(-1).inferred=true
  a.update()
  assert.deepEqual(a.snap().关注流派.inferred,['大法师'])
  assert.equal(a.snap().关注流派.checks[0].state,'unknown')
  assert.deepEqual(Match.mergeOwned(a.s,['大法师']),['大法师'])
  a.tick(15,[3118])
  const facts=a.snap().关注流派,local=library.explain(a.paths)
  assert.deepEqual(facts,HexAgent.context(a.paths))
  assert.deepEqual(facts.confirmed,['大法师'])
  assert.deepEqual(facts.inferred,[])
  assert.equal(facts.uid,home)
  assert.equal(facts.version,pack.version)
  assert.equal(facts.baseComplete,true)
  assert.equal(facts.complete,false)
  assert.equal(facts.theoretical,'unknown')
  assert.deepEqual(a.paths.active.read,{rankE:4,rankR:3})
  assert.match(local.metrics[0].text,/仅按通用急速估算/)
  assert.equal(facts.metrics[0].values,null)
  assert.deepEqual(facts.metrics[0].missing,['hasteE','hasteR'])
  assert.notEqual(initial.info.scope,a.view().info.scope)
  assert.equal(a.requests.length,0)
})

test('正向购入、升级和移除沿用当前求值，装备缺口与关注解释同步',()=>{
  const a=follow({hero:'锤石'})
  a.tick(10)
  a.select(lantern)
  const before=a.view()
  a.tick(13,[3119])
  assert.deepEqual(a.s.observation.change.added,['凛冬之临'])
  assert.equal(a.snap().关注流派.complete,true)
  assert.notEqual(a.view().key,before.key)
  a.tick(17,[3121])
  assert.deepEqual(a.s.observation.change.upgraded,[['凛冬之临','末日寒冬']])
  assert.deepEqual(a.snap().我的装备,['末日寒冬'])
  assert.equal(a.snap().关注流派.checks[0].state,'met')
  a.tick(21)
  assert.deepEqual(a.s.observation.change.removed,['末日寒冬'])
  assert.equal(a.snap().关注流派.checks[0].state,'missing')
  assert.equal(library.explain(a.paths).complete,false)
})

test('坏槽位或编号矛盾只产生未知，不能被解读为本人移除再新增装备',()=>{
  for(const bad of [{},{itemID:10000001,displayName:'凛冬之临'},{itemID:3119,displayName:'残疫'}]){
    const a=follow({hero:'锤石'})
    a.tick(9,[3119])
    a.select(lantern)
    a.tick(14,[bad])
    assert.equal(a.s.observation.itemsKnown,false)
    assert.equal(a.s.observation.change,undefined)
    assert.equal(a.snap().关注流派.checks[0].state,'unknown')
    assert.match(a.view().details.join(' '),/装备栏缺读/)
    const partial=[a.view().info.change,a.snap().装备变动]
    a.tick(17,[3119])
    assert.equal(a.s.observation.change,undefined)
    assert.equal(a.snap().关注流派.checks[0].state,'met')
    assert.doesNotMatch([...partial,a.view().info.change,a.snap().装备变动].join('|'),/移除|新增/)
  }
})

test('断开时不把上一次本人装备和变动作为当前事实传出，恢复时不跨断点推断买卖',async()=>{
  const a=follow({hero:'锤石'})
  a.tick(9)
  a.select(lantern)
  a.tick(12,[3119])
  a.stale()
  const p=a.snap()
  assert.equal(library.explain(a.paths).status,'读取中断')
  assert.equal(p.关注流派.complete,false)
  assert.equal(p.关注流派.checks[0].state,'unknown')
  assert.match(p.读取范围,/中断.*装备未知/)
  assert.equal(p.我的装备,undefined)
  assert.ok([...p.我方,...p.对手].every(r=>r.装备===undefined))
  assert.ok(!p.对策&&!p.备选装备)
  assert.deepEqual(a.s.items,['凛冬之临'])
  assert.ok(!p.装备变动&&!a.view().info.change)
  for(const topic of ['cards','team','gear']){
    const v=a.view(topic)
    assert.equal(v.ready,false)
    assert.match(v.title,/读取中断/)
    assert.deepEqual(v.rows,[])
    const blocked=a.client.send(v)
    assert.equal(a.requests.length,0)
    await blocked
  }
  a.tick(18,[3121])
  assert.equal(a.s.observation.change,undefined)
  assert.equal(a.s.observation.resumedFrom,12)
  assert.deepEqual(a.snap().我的装备,['末日寒冬'])
  assert.equal(a.view().ready,true)
  assert.doesNotMatch(a.snap().装备变动||'',/移除|新增|升级/)
})

for(const fail of [false,true]){
  test('未关注时也要隔离失联缓存，旧帧的'+(fail?'失败':'成功')+'不能在重连后写回',async()=>{
    const a=follow()
    a.tick(10,[3118])
    const original=a.view(),sent=a.client.send(original)
    assert.equal(a.requests.length,1)
    a.stale()
    const offline=a.view()
    a.tick(15,[3118])
    if(fail)a.requests[0].reject(Error('失联前的错误'))
    else a.requests[0].resolve('失联前的回复')
    await sent
    const now=a.view()
    assert.deepEqual([offline.key===original.key,!!offline.pending,!!now.answer,!!now.error,a.events.length],
      [false,false,false,false,0])
    assert.equal(a.snap().关注流派,undefined)
    assert.equal(a.requests.length,1)
  })
}

test('必需装备可见但其余槽位缺读时，保留已确认项，停用旧牌面答案与待回写请求',async()=>{
  const a=follow({hero:'锤石'})
  a.tick(10,[3119])
  a.select(lantern)
  a.s.candidates=[...offer]
  a.update()
  const cards=a.view('cards'),sent=a.client.send(cards)
  a.s.candidates=[]
  a.tick(12,[3119,{}])
  assert.equal(a.s.observation.itemsKnown,false)
  assert.equal(a.snap().关注流派.checks[0].state,'met')
  assert.deepEqual(a.snap().我的装备,['凛冬之临'])
  assert.match(a.snap().读取范围,/装备栏不完整/)
  const partial=a.view('cards')
  a.requests[0].resolve('基于完整背包的旧牌面答复')
  await sent
  assert.deepEqual([!!partial.pending,!!a.view('cards').answer,a.events.length],[false,false,0])
  assert.equal(a.requests.length,1)
})

test('已缓存的牌面答案只在证据相同的轮询和背包重排中复用，缺槽后回看仍保留原卡位',async()=>{
  const a=follow()
  a.tick(21,[3118,4005])
  a.select('ashe')
  a.s.candidates=[...offer]
  a.update()
  const live=a.view('cards'),sent=a.client.send(live)
  a.requests[0].resolve('当时的解读')
  await sent
  a.s.candidates=[]
  a.tick(22,[4005,3118])
  const recent=a.view('cards')
  assert.equal(recent.info.scope,live.info.scope)
  assert.equal(recent.answer.text,'当时的解读')
  a.tick(23,[4005,3118,{}])
  assert.ok(!a.view('cards').answer)
  const p=a.snap('cards')
  assert.equal(p.自选候选卡,undefined)
  assert.deepEqual(p['最近完整候选（非当前）'].候选.map(c=>c.名称),offer)
  assert.equal(p['最近完整候选（非当前）'].对局秒数,21)
  assert.equal(a.requests.length,1)
})

for(const interrupted of [false,true]){
  test((interrupted?'结束前中断的最后快照':'普通结算')+'保留装备完整性，未知槽位不能冒充空背包',()=>{
    const snapshots=[[],[{}],[3119,{}]].map(items=>{
      const a=follow({hero:'锤石'})
      a.tick(67,items)
      const live=a.view()
      if(interrupted){
        // 只模拟由入口核对过的同局最后快照，测试不打开存档或重建任何装备。
        const saved=recap.snapshot(a.s)
        a.stale()
        Object.assign(a.s,saved)
        a.s.observation.interrupted=true
      }
      a.s.observation.ended=true
      recap.beginReview(a.s)
      a.update()
      const p=a.snap()
      assert.notEqual(a.view().key,live.key)
      assert.match(p.读取范围,interrupted?/中断.*快照/:/结束.*快照/)
      const detail=a.view().details.join(' ')
      assert.match(detail,interrupted?/中断.*快照/:/结束.*快照/)
      assert.equal(/装备栏缺读/.test(detail),!a.s.observation.itemsKnown)
      assert.equal(p.装备变动,undefined)
      assert.equal(p.关注流派,undefined)
      return p
    })
    const [empty,unread,mixed]=snapshots
    assert.deepEqual(empty.我的装备,[])
    assert.deepEqual(mixed.我的装备,['凛冬之临'])
    assert.notEqual(unread.读取范围,empty.读取范围)
    for(const p of [unread,mixed])assert.match(p.读取范围,/装备.*不完整/)
  })
}

// 给原观察器注入内存管道和合成的时间。没有启动子进程，也不采集真实画面。
function opening(t,a){
  const pipe=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:0})
  const errors=[],events=[]
  let now=0,seq=0
  const reader=watcher.run(offer,event=>{
    if(event.kind!=='opening')return
    events.push(event)
    a.show(event.id)
  },error=>errors.push(error),()=>pipe,()=>now,null,60000)
  t.after(()=>{reader.stop();pipe.stdout.end();assert.deepEqual(errors,[])})
  return (id,session=1)=>{
    now+=700
    pipe.stdout.write(JSON.stringify({type:'frame',seq:++seq,pid:901,session,panel:'closed',
      rect:{x:0,y:0,w:1920,h:1080},lines:[],opening:id,raw:privateText})+'\n')
    return events
  }
}

test('同会话双帧才把城邦传入解读，纠正优先，旧回复和旧错误不能覆盖新依据',async t=>{
  const a=follow()
  a.tick(8,[3084])
  a.select('ashe')
  const read=opening(t,a)
  const unknown=a.view(),first=a.client.send(unknown)
  assert.equal(a.snap().本局演出,undefined)
  assert.deepEqual(read('maestro'),[])
  assert.deepEqual(read('maestro',2),[])
  assert.equal(a.view().key,unknown.key)
  assert.deepEqual(read('maestro',2),[{kind:'opening',id:'maestro'}])
  assert.equal(a.s.showSource,'opening')
  assert.equal(a.snap().本局演出,'音乐大师')
  assert.notEqual(a.view().key,unknown.key)
  a.requests[0].resolve('未读城邦时的答复')
  await first
  assert.ok(!a.view().answer)
  Match.mergeOwned(a.s,['大法师'])
  a.tick(12,[3118])
  a.correct()
  const known=a.view(),second=a.client.send(known)
  assert.equal(a.snap().关注流派.complete,true)
  assert.equal(a.show('heartsteel',true),true)
  assert.equal(a.s.showSource,'manual')
  assert.equal(a.snap().本局演出,'心之钢')
  assert.notEqual(a.view().key,known.key)
  assert.equal(a.show('maestro'),false)
  assert.equal(a.paths.active.expired,true)
  assert.equal(a.snap().关注流派.complete,false)
  a.requests[1].reject(Error('旧演出请求失败'))
  await second
  assert.equal(a.cancels,2)
  assert.equal(a.s.showId,'heartsteel')
  assert.ok(!a.view().error&&!a.view().answer)
  assert.equal(a.events.length,0)
  assert.doesNotMatch(JSON.stringify(a.requests),/SYNTHETIC_PRIVATE|riotId|rawChampionName|https?:/)
})

test('短暂缺读后相同读数可恢复修正，切到别处时发生真实变化则切回也不能复用旧答案',async()=>{
  for(const path of [null,'h22-volley']){
    const a=follow()
    a.tick(45,[3118])
    a.select('ashe')
    Match.mergeOwned(a.s,['大法师'])
    a.correct()
    const original=a.view(),sent=a.client.send(original)
    assert.equal(a.snap().关注流派.complete,true)
    a.requests[0].resolve('基于本局修正')
    await sent
    assert.equal(a.view().answer.text,'基于本局修正')
    a.tick(46,[{}],{panel:false})
    assert.equal(a.snap().关注流派.complete,false)
    assert.equal(a.paths.active.expired,false)
    a.tick(47,[3118])
    assert.equal(a.snap().关注流派.complete,true)
    a.select(path)
    a.tick(50,[3118],{rank:5})
    assert.equal(a.s.expiredInputs[home],true)
    a.tick(55,[3118])
    a.select('ashe')
    assert.equal(a.s.buildInputs[home].hasteE,234)
    assert.equal(a.paths.active.expired,true)
    assert.equal(a.snap().关注流派.theoretical,'unknown')
    assert.equal(a.snap().关注流派.metrics[0].values,null)
    assert.equal(library.explain(a.paths).complete,false)
    assert.notEqual(a.view().key,original.key)
    assert.ok(!a.view().answer)
    assert.equal(a.requests.length,1)
  }
})

test('同英雄下一局回拨或显式新选人均独立，清确认、修正、城邦、回看和在途回复',async()=>{
  for(const first of [false,true]){
    const a=follow()
    a.tick(42,[3118])
    a.select('ashe')
    a.show('maestro')
    Match.mergeOwned(a.s,['大法师'])
    a.correct()
    a.s.candidates=['双刀流','灵巧','循环往复']
    a.update()
    const old=a.view('cards'),sent=a.client.send(old)
    a.tick(first?54:3,[3118],{first})
    assert.equal(a.s.hero,'艾希')
    assert.deepEqual(a.s.picked,[])
    assert.ok(!a.s.buildInputs&&!a.s.inputBasis&&!a.s.expiredInputs&&!a.s.showId&&!a.s.pathId)
    assert.ok(!a.client.recentOffer())
    assert.equal(a.snap().关注流派,undefined)
    // 两局重新获得相同事实，不能只用不同英雄或不同键规避迟到写入。
    a.select('ashe')
    a.show('maestro')
    Match.mergeOwned(a.s,['大法师'])
    a.correct()
    a.s.candidates=['双刀流','灵巧','循环往复']
    a.update()
    assert.equal(a.view('cards').key,old.key)
    a.requests[0].resolve('上一局')
    await sent
    assert.equal(a.cancels,1)
    assert.ok(!a.view('cards').answer&&!a.view('cards').pending)
    assert.equal(a.events.length,0)
  }
})

test('本人法强只影响第九项试算时，预览限 32 项检查和 8 项试算，本地仍分辨后续变化',async()=>{
  const calculators=[{kind:'archmage',goal:'mutual'},
    ...['W','R','E'].map(slot=>({slot,kind:slot==='E'?'charge':'cooldown',goal:'maxTime',seconds:10})),
    ...['crown','caster','rift','boost','eureka'].map(kind=>({kind}))]
  const {row}=schema.personal({hero:'艾希',name:privateText,summary:privateText,slots:['W','E','R'],calculators,
    core:['大法师','灵巧','双刀流','火上浇油','循环往复'],side:['王冠之重','尤里卡','纯粹主义者 - 术师'],
    gear:['残疫','帝国指令','公理圆弧','凛冬之临','心之钢','裂隙制造者'],
    need:Array.from({length:10},(_,i)=>privateText+i),
    conditions:Array.from({length:8},(_,i)=>({key:'privateKey'+i,label:privateText+i,op:'atLeast',target:i})),
    sources:[{title:privateText,note:privateText,url:'https://example.invalid/note'}]},
    pack,{id:'u-observed',patch:pack.patch,revision:3})
  const a=follow({custom:[row]})
  a.tick(41,[3118])
  a.select(row.id)
  a.s.blue[0].recent=[[901,902,903]]
  a.s.history=[privateText]
  a.s.captureId=privateText
  a.s.buildTrail={events:[{value:privateText}]}
  a.update()
  const old=a.view(),sent=a.client.send(old)
  const {payload}=a.requests[0],facts=JSON.parse(payload.snapshot).关注流派
  assert.ok(payload.snapshot.length<=16000)
  assert.equal(facts.uid,row.id)
  assert.equal(facts.revision,3)
  assert.equal(facts.limited,true)
  assert.equal(facts.checks.length,32)
  assert.equal(facts.metrics.length,8)
  assert.equal(a.paths.active.checks.length,33)
  assert.equal(a.paths.active.metrics.length,9)
  const request=JSON.stringify({...payload,snapshot:JSON.parse(payload.snapshot)})
  assert.doesNotMatch(request,/SYNTHETIC_PRIVATE|privateKey|https?:|riotId|credential|history|901,902,903|inputBasis|buildBook|buildTrail|captureId/)
  assert.doesNotMatch(old.key,/SYNTHETIC_PRIVATE|privateKey|https?:|riotId|901,902,903/)
  const ninth=a.paths.active.metrics[8].values
  assert.ok(Number.isFinite(ninth.haste))
  a.tick(42,[3118],{ap:204})
  assert.notDeepEqual(a.paths.active.metrics[8].values,ninth)
  assert.deepEqual(a.snap().关注流派,facts)
  assert.notEqual(a.view().key,old.key)
  a.requests[0].resolve('旧法强')
  await sent
  assert.ok(!a.view().answer)
  assert.equal(a.events.length,0)
})

test('关 AI、未配置及跟局跳过自动提问，持续轮询、装备与关注变化均零调用零配额',async()=>{
  for(const options of [{mode:'local',ready:true},{mode:'auto',ready:false},{mode:'auto',ready:true}]){
    const a=follow(options)
    a.tick(5)
    a.select('ashe')
    a.tick(10,[3118])
    const original=a.view()
    for(let i=11;i<31;i++)a.tick(i,[3118])
    assert.equal(a.view().key,original.key)
    assert.equal(a.view().info.scope,original.info.scope)
    a.show('maestro')
    a.select('h22-volley')
    a.tick(32,[3118,4005])
    a.s.candidates=[...offer]
    a.update()
    assert.ok(library.explain(a.paths))
    if(options.mode==='local'||!options.ready){
      const blocked=a.client.send(a.view('cards'))
      assert.equal(a.requests.length,0)
      await blocked
    }
    await wait(10)
    assert.equal(a.requests.length,0)
    assert.equal(a.client.used(),0)
    assert.equal(a.client.busy(),false)
  }
})

test('仅主动提问模拟断网，保留本地解释，不轮询重试，不回退到上一关注的答案',async()=>{
  const a=follow({mode:'auto'})
  a.tick(30,[3118])
  a.select('ashe')
  const first=a.client.send(a.view())
  a.requests[0].resolve('原来关注的答案')
  await first
  a.select('h22-volley')
  assert.ok(!a.view().answer)
  const second=a.client.send(a.view())
  a.requests[1].reject(Error('模拟断网'))
  await second
  for(let time=31;time<=40;time++)a.tick(time,[3118])
  await wait(10)
  assert.equal(a.view().error,'模拟断网')
  assert.ok(!a.view().answer)
  assert.equal(library.explain(a.paths).uid,'h22-volley')
  assert.equal(a.snap().关注流派.checks.find(c=>c.any?.includes('帝国指令')).state,'missing')
  assert.equal(a.requests.length,2)
  assert.equal(a.client.used(),0)
})

test('全库可选行逐一经过本人持有、缺槽、恢复、中断、重连五种状态，预览沿用同次求值',()=>{
  const rows=pack.builds.filter(r=>!['review','invalid'].includes(r.status))
  assert.equal(new Set(rows.map(r=>r.hero)).size,pack.base.heroes.length)
  const byName=new Map(pack.base.items.map(item=>[item.name,item.id]))
  for(const row of rows){
    const a=follow({hero:row.hero,mode:'local'})
    const name=row.gear[0]||'残疫',id=byName.get(name)
    function verify(){
      const text=a.client.preview(a.view()).snapshot
      assert.ok(text.length<=16000,row.id)
      const p=JSON.parse(text)
      assert.equal(p.关注流派.uid,row.id)
      assert.deepEqual(p.关注流派,HexAgent.context(a.paths),row.id)
      assert.ok(!p.装备变动&&!a.view().info.change,row.id)
      return p
    }
    a.tick(10,[id])
    a.select(HexBuildMatch.idOf(row))
    const first=verify()
    assert.deepEqual(first.我的装备,[name],row.id)
    a.tick(13,[{}])
    const lost=verify()
    if(row.gear.length){
      assert.equal(first.关注流派.checks.find(c=>c.kind==='item').state,'met',row.id)
      assert.equal(lost.关注流派.checks.find(c=>c.kind==='item').state,'unknown',row.id)
    }
    a.tick(16,[id])
    assert.deepEqual(verify().我的装备,[name],row.id)
    a.stale()
    const stale=verify()
    assert.equal(stale.我的装备,undefined,row.id)
    assert.equal(stale.关注流派.complete,false,row.id)
    a.tick(20)
    assert.deepEqual(verify().我的装备,[],row.id)
    assert.equal(a.requests.length,0,row.id)
  }
})
