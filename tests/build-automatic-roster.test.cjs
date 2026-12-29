'use strict'
// 从目录逐条驱动真实解码、预选、版本锁定、局中求值和历史回读。信号均合成，不估计 OCR 通过率。
const test=require('node:test'),assert=require('node:assert/strict')
for(const file of ['data','engine','session','paths','insights','card-tips','build-data','build-calculations',
  'build-observation','build-match','build-schema','build-runtime','build-profile','build-client','draft',
  'experience-paths','experience-auto','experience-journey'])require('../app/'+file+'.js')
globalThis.HexShows=require('../app/shows.js')
const {decodeLive}=require('../app/game.cjs')
const D=HEX_DATA,M=Match,P=HEX_LIBRARY,O=HexObservation,B=HexBuildMatch
const runtime=HexBuildRuntime.create(HexPaths,P)
const L=globalThis.HexPaths=runtime.paths
const H=require('../app/hud.js')
const ids=new Map(P.base.items.map(r=>[r.name,r.id]))
const view=s=>L.evaluate(D,s)
const from=(hero,at,names=[],old=M.blank(),isDead=false)=>{
  const summonerName='合成玩家'
  const f=decodeLive({gameData:{gameTime:at,gameMode:'KIWI',gameVersion:'16.24.1'},
    activePlayer:{summonerName,abilities:{Q:{abilityLevel:2},W:{abilityLevel:2},E:{abilityLevel:3},R:{abilityLevel:1}},
      championStats:{maxHealth:1720,abilityHaste:48,abilityPower:77}},
    allPlayers:[{summonerName,championName:hero,team:'ORDER',isDead,scores:{kills:0,deaths:0,assists:0,creepScore:0},
      items:names.map(n=>({itemID:ids.get(n)}))}]})
  const s=M.live(f,old)
  runtime.pin(s)
  O.observe(s,old,f,P.base)
  return s
}
const inspect=s=>{
  const v=view(s),a=v.active
  const status=O.model(s,v,{state:'playing'},{online:true,watching:true,automatic:true})
  const inferred=s.rounds.filter(r=>r.inferred).map(r=>r.name)
  const hand=HexExperienceJourney.model({row:a,picked:s.picked.filter(n=>!inferred.includes(n)),inferred,
    items:s.items,itemsKnown:s.observation.itemsKnown,phase:status.phase,hasOffer:!!s.candidates.length})
  assert.equal(status.path,a.name,a.uid)
  assert.ok(status.summary.includes(a.status),a.uid)
  for(const [key,kind] of [['cards','card'],['gear','item']]){
    const wanted=a.checks.filter(c=>c.kind===kind).map(c=>[c.name,c.state])
    assert.deepEqual(hand[key].map(c=>[c.name,c.status]),wanted,a.uid)
  }
  assert.equal(!!a.complete,!!a.checks.length&&a.checks.every(c=>c.state==='met'),a.uid)
  return {hand,row:a}
}
test('全英雄每一条可预选流派的自动跟局从本人信号贯通复盘，三四列卡位和评级独立',t=>{
  const proofs=[]
  const heroes=new Set(),excluded=[],totals={rows:0,hands:0,pending:0,gear:0}
  for(const r of P.builds){
    const {hero,id}=r,draft=HexDraft.paths(D,hero),plan=draft.rows.find(x=>x.uid===id)
    const proof={uid:id,hero,status:r.status,revision:r.revision}
    if(['review','invalid'].includes(r.status)){
      assert.equal(plan,undefined,id)
      excluded.push(id);proofs.push({...proof,isolated:true});continue
    }
    assert.ok(plan?.eligible,id)
    const choice={hero,uid:id,pathId:plan.id,version:draft.version,revision:r.revision,edition:L.edition,round:1}
    let s=from(hero,4)
    const transfer=HexDraft.handoff(D,choice,s,{state:'playing',round:1})
    assert.equal(transfer.pathId,plan.id,id)
    s.pathEdition=transfer.edition;s.pathId=transfer.pathId
    const start=inspect(s)
    const order=B.selectable(view(s)).map(r=>r.id)
    assert.ok(order.includes(plan.id),id)
    assert.deepEqual(order,view(s).book.builds.map(b=>b.legacyId||b.id).filter(x=>order.includes(x)),id)
    assert.ok(start.hand.expand,id)
    assert.equal(start.row.uid,id)
    const targets=B.groupsOf(r).map(g=>g[0])
    const name=targets[0]||r.side[0]||M.cards[0]
    const neutral=M.cards.filter(n=>n!==name)
    for(const n of [3,4]){
      s.candidates=[neutral[0],name,...neutral.slice(1,n-1)]
      const result=Engine.analyze(D,s)
      const hud=H.build(s,result,view(s),{names:s.candidates})
      const free=Engine.analyze(D,{...s,pathId:''})
      assert.deepEqual(hud.options,order,id)
      assert.deepEqual(hud.cards.map(c=>c.name),s.candidates,id)
      assert.deepEqual(hud.cards.map(c=>c.value),s.candidates.map(x=>free.cards.find(c=>c.name===x).grade||'—'),id)
      assert.deepEqual(result.cards.map(c=>c.score),free.cards.map(c=>c.score),id)
      assert.equal(inspect(s).hand.expand,false,id)
      if(targets.length){
        assert.equal(inspect(s).hand.cards[0].status,'missing',id)
        assert.equal(hud.cards[1].focus,true,id)
      }
      totals.hands++
    }
    if(targets.length){
      M.pick(s,name,Engine.analyze(D,s));s.rounds[0].inferred=true
      const pending=inspect(s)
      assert.equal(pending.row.complete,false,id)
      assert.equal(pending.hand.cards[0].status,'unknown',id)
      assert.ok(pending.hand.cards[0].note.includes(name),id)
      assert.deepEqual(M.mergeOwned(s,targets),targets,id)
      assert.ok(inspect(s).hand.cards.every(c=>c.status==='met'),id)
      totals.pending++
    }else s.candidates=[]
    const gear=[...new Set([...r.gear,...r.order])].slice(0,6)
    s=from(hero,189,gear,s,true)
    assert.deepEqual(s.items,gear,id)
    const dead=inspect(s)
    assert.ok(dead.hand.expand,id)
    assert.ok(dead.hand.gear.every(x=>x.status==='met'),id)
    assert.equal(dead.row.uid,id)
    // 排除新产生的冲突后，改选页与 F 的相对顺序不随装备变化。
    const choices=B.selectable(view(s)).map(r=>r.id)
    assert.deepEqual(choices,order.filter(x=>choices.includes(x)),id)
    assert.deepEqual(H.build(s,Engine.analyze(D,s),view(s)).options,choices,id)
    assert.equal(s.buildInputs,undefined,id)
    if(r.gear.length)totals.gear++
    const snapshot=HexBuildClient.restore(JSON.parse(JSON.stringify({...s,source:'自动快照'})))
    assert.equal(snapshot.buildWarning,undefined,id)
    assert.equal(view(snapshot).active.uid,id)
    assert.deepEqual(view(snapshot).active.checks,dead.row.checks,id)
    s=from(hero,195,[],s)
    const sold=inspect(s)
    assert.equal(sold.hand.expand,false,id)
    assert.ok(sold.hand.gear.every(x=>x.status==='missing'),id)
    if(r.gear.length)assert.equal(sold.row.complete,false,id)
    assert.equal(s.pathId,plan.id,id)
    assert.deepEqual(view(snapshot).active.checks,dead.row.checks,id)
    proofs.push({...proof,slots:[3,4],groups:targets.length,gear:r.gear.length,readback:true})
    heroes.add(hero);totals.rows++
  }
  assert.equal(heroes.size,P.base.heroes.length)
  assert.equal(totals.rows+excluded.length,P.builds.length)
  // 需要按行对照桌面回归时显式指定新文件。未跑完全部断言不能写入结果。
  if(process.env.HEXLENS_AUTO_REPORT){
    const packages=require('../app/build-package.cjs')
    const report={version:P.version,sha256:packages.digest(packages.encode(P)),rows:proofs}
    require('node:fs').writeFileSync(process.env.HEXLENS_AUTO_REPORT,JSON.stringify(report,null,2),{flag:'wx'})
  }
  t.diagnostic(JSON.stringify({heroes:heroes.size,...totals,excluded}))
})
