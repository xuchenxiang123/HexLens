'use strict'
// node --expose-gc tests/build-journey-soak.cjs
// 虚拟五秒采样，不访问游戏、网络、桌面或存档。报告只包含本机计算和内存序列化。
const assert=require('node:assert/strict')
const {sample,selected}=require('./experience-auto-fixtures.cjs')
const {decodeLive}=require('../app/game.cjs')
const O=require('../app/build-observation.js'),R=require('../app/build-recap.js')
globalThis.HexShows=require('../app/shows.js')
for(const file of ['experience-auto','experience-journey','experience-live','experience-signal'])require('../app/'+file+'.js')
const H=require('../app/hud.js')
if(!global.gc)throw Error('请用 node --expose-gc tests/build-journey-soak.cjs')
const pack=HEX_LIBRARY,D=HEX_DATA,M=Match
const runtime=HexBuildRuntime.create(HexPaths,pack)
globalThis.HexPaths=runtime.paths
const rows=pack.builds.filter(r=>!['review','invalid'].includes(r.status))
const itemId=new Map(pack.base.items.map(i=>[i.name,i.id]))
const stats={heroes:new Set(rows.map(r=>r.hero)).size,games:rows.length,frames:0,three:0,four:0,
  related:0,unrelated:0,writes:0,unchanged:0,restored:0,resumed:0,maxEvents:0,maxSnapshotBytes:0}
const perGame=180,ms=new Float64Array(rows.length*perGame),samples=[]
const round=n=>Math.round(1000*n)/1000
function memory(games){
  global.gc()
  const {heapUsed,rss}=process.memoryUsage()
  samples.push({games,heapMiB:round(heapUsed/2**20),rssMiB:round(rss/2**20)})
}
function simulate(r,index){
  const roundId=index+1,hero=r.hero
  const draft=selected({hero,round:roundId},r.id)
  const four=index%2===1,showId=four?'maestro':'kda'
  // 纯装备玩法也走完整选卡流程。无关强化计入本人记录，但不能冒充该玩法的进度。
  const related=HexBuildMatch.groupsOf(r)[0]?.[0]||r.side[0]
  const own=related||M.cards.find(n=>!r.conflicts.includes(n))
  assert.ok(own,r.id+' 无可用的模拟强化')
  stats[related?'related':'unrelated']++
  const offer=[own,...M.cards.filter(n=>n!==own).slice(0,four?3:2)]
  const gear=[...new Set([...r.gear,...r.order])].slice(0,6).map(name=>itemId.get(name))
  const frame=sample(hero,0)
  for(const h of D.champions.filter(h=>h.name!==hero).slice(0,9)){
    const n=frame.allPlayers.length
    frame.allPlayers.push({...frame.allPlayers[0],championName:h.name,summonerName:'Fixture'+n,team:n<5?'ORDER':'CHAOS'})
  }
  frame.activePlayer.abilities={Q:{abilityLevel:4},W:{abilityLevel:4},E:{abilityLevel:4},R:{abilityLevel:3}}
  frame.activePlayer.championStats={maxHealth:2100,abilityPower:118,abilityHaste:80}
  let s=M.blank(),saved,text,key=''
  function commit(checkpoint=false){
    const next=R.changeKey(s,checkpoint)
    if(next===key){stats.unchanged++;return}
    const state=R.snapshot(s)
    state.candidates=[]
    state.source='自动快照'
    if(!s.observation.ended)state.buildTrail=R.record(s,saved)
    text=JSON.stringify(state)
    assert.ok(!text.includes('OfflineFixture'))
    saved=state
    s.buildTrail=state.buildTrail
    assert.ok(s.buildTrail.events.length<=24)
    key=next
    stats.writes++
    stats.maxEvents=Math.max(stats.maxEvents,s.buildTrail.events.length)
    stats.maxSnapshotBytes=Math.max(stats.maxSnapshotBytes,Buffer.byteLength(text))
  }
  for(let i=0;i<perGame;i++){
    const me=frame.allPlayers[0]
    frame.gameData.gameTime=(i+1)*5
    me.items=gear.slice(0,Math.floor(i/25)).map(itemID=>({itemID}))
    if(i===70)me.items.push({})
    me.isDead=i%40>=36
    if(i===94)frame.activePlayer.championStats.abilityHaste=98
    const begin=performance.now()
    const old=s,f=decodeLive(frame)
    s=M.live(f,old)
    M.bindPool(s,{patch:pack.patch,release:'fixture',names:M.cards,unrated:[]})
    runtime.pin(s)
    O.observe(s,old,f,pack.base)
    if(i===0){
      const picked=HexDraft.handoff(D,draft,s,{state:'playing',round:roundId})
      assert.equal(picked.pathId,draft.pathId)
      s.pathId=picked.pathId;s.pathEdition=picked.edition;s.captureId=String(roundId)
      assert.ok(O.applyShow(s,showId,pack.patch))
    }
    if(i===5)s.candidates=offer.slice()
    if(i===6){
      M.pick(s,own,Engine.analyze(D,s))
      s.rounds[0].inferred=true
    }
    if(i===7)assert.deepEqual(M.mergeOwned(s,[own]),[own])
    const paths=HexPaths.evaluate(D,s)
    const hud=H.build(s,Engine.analyze(D,s),paths,{names:s.candidates,show:HexShows.get(pack.patch,showId)})
    assert.equal(paths.active?.uid,r.id)
    if(i===5){
      assert.deepEqual(hud.cards.map(c=>c.name),offer)
      stats[four?'four':'three']++
    }
    if(i===6||i===7){
      const facts=HexBuildMatch.evidence(D,s)
      assert.deepEqual([...facts.pending],i===6?[own]:[],r.id+' 本人推断')
      assert.deepEqual([...facts.confirmed],i===7?[own]:[],r.id+' 本人确认')
      assert.deepEqual(paths.active.inferred,i===6&&related?[own]:[],r.id+' 路线推断')
      assert.deepEqual(paths.active.held,i===7&&related?[own]:[],r.id+' 路线持有')
    }
    assert.equal(s.observation.itemsKnown,i!==70)
    const summary=O.model(s,paths,{state:'playing'},{online:true,watching:true,automatic:true})
    assert.equal(summary.path,r.name)
    commit()
    if(i===110){
      commit('disconnect')
      O.stale(s)
      assert.equal(H.build(s,null,paths).status,'')
    }
    if(i===111){
      assert.equal(s.buildTrail.events.at(-1).kind,'resume')
      stats.resumed++
    }
    ms[stats.frames++]=performance.now()-begin
  }
  s.observation.ended=true
  commit(true)
  const replay=R.beginReview(HexBuildClient.restore(JSON.parse(text)))
  const model=R.model(replay,HexPaths.evaluate(D,replay))
  assert.equal(model.choice,r.name)
  assert.equal(model.ended,true)
  assert.deepEqual(model.picked,[own])
  assert.deepEqual(model.items,s.items)
  assert.ok(model.events.some(e=>e.text.startsWith('恢复读取')))
  assert.equal(model.revised,false)
  stats.restored++
}
memory(0)
const cpu=process.cpuUsage(),started=performance.now()
for(const [i,r] of rows.entries()){
  simulate(r,i)
  if((i+1)%40===0||i+1===rows.length)memory(i+1)
}
const elapsed=performance.now()-started,used=process.cpuUsage(cpu)
assert.equal(stats.frames,ms.length)
assert.equal(stats.heroes,pack.base.heroes.length)
assert.equal(stats.three+stats.four,rows.length)
assert.equal(stats.related+stats.unrelated,rows.length)
assert.equal(stats.resumed,rows.length)
assert.equal(stats.restored,rows.length)
assert.ok(stats.unchanged>0)
ms.sort()
const percentile=p=>round(ms[Math.ceil(ms.length*p)-1])
console.log(JSON.stringify({version:pack.version,node:process.version,platform:process.platform,arch:process.arch,
  ...stats,simulatedHours:round(ms.length*5/3600),wallSeconds:round(elapsed/1000),
  cpuSeconds:round((used.user+used.system)/1e6),frameMs:{p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:percentile(1)},samples}))
