'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
for(const n of ['data','engine','paths','session','build-calculations','build-match','build-runtime'])require('../app/'+n+'.js')
globalThis.HexShows=require('../app/shows.js')
const O=require('../app/build-observation.js'),pack=require('../app/build-data.js')
const {decodeLive}=require('../app/game.cjs')
const {pin,paths}=HexBuildRuntime.create(HexPaths,pack)
const view=s=>paths.evaluate(HEX_DATA,s)
const ashe='h22-ashe'
function frame(hero,time,items=[],haste=234,rank=4){
  const summonerName='Synthetic'
  return decodeLive({gameData:{gameMode:'KIWI',gameTime:time,gameVersion:'16.24.1'},
    activePlayer:{summonerName,championStats:{maxHealth:1900,abilityHaste:haste,abilityPower:104},abilities:{E:{abilityLevel:rank},R:{abilityLevel:3}}},
    allPlayers:[{summonerName,championName:hero,team:'ORDER',isDead:false,
      scores:{kills:0,deaths:0,assists:0,creepScore:0},items:items.map(v=>typeof v==='number'?{itemID:v}:v)}]})
}
function live(f,prev=Match.blank()){
  const s=Match.live(f,prev)
  pin(s)
  s.pathEdition=paths.edition
  O.observe(s,prev,f,pack.base)
  return s
}
function selected(s){
  s.pathId=s.hero==='艾希'?'ashe':'h412-lantern'
  return s
}
function model(s,online=true){return O.model(s,view(s),{state:'playing'},{online,watching:true,automatic:true})}
test('本人已购、卖出和升级来自完整相邻帧，升级不误报卖出，撤销恢复缺口',()=>{
  let s=selected(live(frame('锤石',10)))
  assert.match(model(s).summary,/无需核心强化.*凛冬之临/)
  s=live(frame('锤石',15,[3119]),s)
  assert.deepEqual(s.observation.change.added,['凛冬之临'])
  assert.equal(view(s).active.complete,true)
  const id=pack.base.items.find(v=>v.name==='末日寒冬').id
  s=live(frame('锤石',20,[id]),s)
  assert.equal(view(s).active.complete,true)
  assert.deepEqual(s.observation.change.upgraded,[['凛冬之临','末日寒冬']])
  assert.deepEqual(s.observation.change.removed,[])
  assert.ok(model(s).facts.some(f=>f.value==='凛冬之临 → 末日寒冬'))
  s=live(frame('锤石',39,[id]),s)
  assert.equal(s.observation.change,undefined)
  s=live(frame('锤石',44),s)
  assert.deepEqual(s.observation.change.removed,['末日寒冬'])
  assert.equal(view(s).active.complete,false)
  assert.match(view(s).active.status,/缺 凛冬之临/)
})
test('未知编号、同名编号矛盾、空槽对象均不可声称卖掉。读取恢复只回填能核对的当前项',()=>{
  const initial=selected(live(frame('锤石',9,[3119])))
  for(const item of [null,0,{},10000001,{itemID:10000001,displayName:'凛冬之临'},{itemID:2052,displayName:'凛冬之临'},{itemID:3119,displayName:'残疫'}]){
    const lost=live(frame('锤石',14,[item]),initial)
    assert.equal(lost.observation.itemsKnown,false)
    assert.equal(lost.observation.change,undefined)
    assert.equal(view(lost).active.checks.find(c=>c.kind==='item').state,'unknown')
    assert.equal(view(lost).active.complete,false)
    assert.equal(live(frame('锤石',18),lost).observation.change,undefined)
  }
  for(const id of [2052,3330,3363]){
    const withTrinket=live(frame('锤石',20,[id,3119]),initial)
    assert.equal(withTrinket.observation.itemsKnown,true)
    assert.deepEqual(withTrinket.items,['凛冬之临'])
    const sold=live(frame('锤石',25,[id]),withTrinket)
    assert.deepEqual(sold.observation.change.removed,['凛冬之临'])
    assert.equal(view(sold).active.checks.find(c=>c.kind==='item').state,'missing')
  }
  const mixed=live(frame('锤石',20,[3119,{}]),initial)
  assert.equal(view(mixed).active.complete,true)
  assert.ok(model(mixed).facts.some(f=>f.label==='其他装备'&&f.state==='unknown'))
})
test('饰品名与装备编号双向核对。矛盾不能买入残疫，也不能证明出售，保留同帧其他可信物品',()=>{
  const base=selected(live(frame('艾希',9,[3119])))
  for(const [itemID,displayName] of [[3118,'魄罗佳肴'],[3118,'草间人'],[3118,'远见改造'],[2052,'草间人'],[3363,'残疫']]){
    const mixed=live(frame('艾希',13,[3119,{itemID,displayName}]),base)
    assert.equal(mixed.observation.itemsKnown,false,displayName)
    assert.equal(mixed.observation.change,undefined)
    assert.deepEqual(mixed.items,['凛冬之临'])
    assert.deepEqual(mixed.blue[0].items,mixed.items)
    assert.equal(view(mixed).active.checks.find(c=>c.kind==='item').state,'unknown')
    assert.equal(live(frame('艾希',18,[3118]),mixed).observation.change,undefined)
  }
  for(const [itemID,displayName] of [[2052,'魄罗佳肴'],[3330,'草间人'],[3363,'远见改造']]){
    const seen=live(frame('艾希',19,[{itemID,displayName},{itemID:3118,displayName:'残疫'}]),base)
    assert.equal(seen.observation.itemsKnown,true)
    assert.deepEqual(seen.items,['残疫'])
  }
})
test('手动核对不需要重复抄技能等级。零、门槛两侧、缺读数及仅有通用急速分开',()=>{
  const s=selected(live(frame('艾希',9,[3118])))
  s.picked=['大法师']
  const current=()=>view(s).active
  assert.deepEqual(current().read,{rankE:4,rankR:3})
  assert.equal(current().baseComplete,true)
  assert.equal(current().theoretical,'unknown')
  assert.equal(current().complete,false)
  assert.equal(current().metrics[0].values,null)
  assert.match(current().metrics[0].estimate,/仅按通用急速估算.*差 0 秒/)
  assert.match(model(s).summary,/基础已满足.*数值待核对/)
  assert.equal(s.buildInputs,undefined)
  s.buildInputs={[ashe]:{check0:true,check1:true,hasteE:0,hasteR:0}}
  s.inputBasis={[ashe]:O.basis(s)}
  assert.match(model(s).summary,/基础已满足.*R 差 42 秒.*E 差 42 秒/)
  for(const n of [233,234]){
    s.buildInputs[ashe].hasteE=s.buildInputs[ashe].hasteR=n
    assert.equal(current().complete,n===234)
  }
  const next=live(frame('艾希',14,[3118],250,5),s)
  assert.equal(view(next).active.expired,true)
  assert.equal(view(next).active.complete,false)
  assert.equal(view(next).active.read.rankE,5)
  assert.equal(next.buildInputs[ashe].hasteR,234)
  const missing=frame('艾希',19,[3118])
  delete missing.panel
  const noPanel=live(missing,next)
  assert.equal(view(noPanel).active.metrics[0].estimate,undefined)
  assert.equal(view(noPanel).active.complete,false)
})
test('自动状态只有已确认强化参与基础条件，切换、阵亡与断开不会制造互刷证据',()=>{
  const s=selected(live(frame('艾希',125,[3118])))
  s.picked=['大法师']
  s.rounds=[{name:'大法师',inferred:true}]
  assert.equal(view(s).active.baseComplete,false)
  assert.equal(model(s).phase,'battle')
  assert.ok(model(s).facts.some(f=>f.state==='pending'&&f.label==='推断'))
  s.rounds[0].inferred=false
  s.isDead=true
  assert.equal(model(s).phase,'dead')
  assert.equal(view(s).active.baseComplete,true)
  O.stale(s)
  assert.equal(view(s).active.complete,false)
  assert.equal(view(s).active.baseComplete,false)
  assert.equal(view(s).active.status,'读取中断')
  assert.equal(model(s,false).phase,'stale')
  assert.equal(model(s,false).hero,undefined)
  const next=live(frame('艾希',132,[3118]),s)
  assert.equal(next.observation.fresh,true)
  assert.equal(next.observation.change,undefined)
  assert.equal(view(next).active.baseComplete,true)
  const rolled=live(frame('艾希',2),next)
  assert.equal(rolled.picked.length,0)
  assert.equal(rolled.pathId,undefined)
  assert.equal(rolled.observation.change,undefined)
})
test('演出只在获准当前开场生效，手动更正、版本、晚到、其他模式和跨局不会串用',()=>{
  const s=selected(live(frame('艾希',8)))
  assert.equal(O.applyShow(s,'other','16.24'),false)
  assert.equal(O.applyShow(s,'maestro','16.23'),false)
  for(const patch of [{showManual:true},{time:128},{gamePatch:'16.23'},{nonStandard:true},{mode:'KIWI_JADE'},
    {observation:{fresh:false}},{observation:{fresh:true,ended:true}}]){
    assert.equal(O.applyShow({...s,...patch},'maestro','16.24'),false)
  }
  assert.equal(O.applyShow(s,'maestro','16.24'),true)
  assert.equal(model(s).show,'音乐大师')
  assert.equal(O.applyShow(s,'heartsteel','16.24'),false)
  const current=live(frame('艾希',31),s)
  assert.equal(model(current).show,'音乐大师')
  const next=live(frame('艾希',1),current)
  assert.equal(next.showId,undefined)
  assert.equal(model(next).show,undefined)
  delete next.pathEdition
  assert.equal(model(next).summary,'版本未确定，暂不套用流派')
})
test('手动档不建立自动事实，只有内置公式接收可信字段，名称相同的个人条件不自动满足',()=>{
  const manual={...Match.blank(),hero:'艾希',panel:{rankE:4,rankR:3,haste:234}}
  pin(manual);selected(manual)
  assert.equal(view(manual).active.metrics[0].estimate,undefined)
  const s=selected(live(frame('艾希',7,[3118])))
  const row={...s.buildBook.builds.find(r=>r.id===ashe),calculators:[],conditions:[{key:'ap',label:'自定义统计',op:'atLeast',target:100}]}
  assert.deepEqual(O.project(s,row,s.buildBook).read,{})
  assert.equal(HexBuildMatch.evaluate(row,s,HexBuildMatch.evidence(HEX_DATA,s),s.buildBook).checks.find(c=>c.kind==='value').state,'unknown')
  Match.choose(s,'blue',0,'锤石')
  assert.equal(s.observation,undefined)
  assert.equal(s.panel,undefined)
})

test('已失效的手动修正经过 A→B→A 仍停用，未关注也登记，旧快照保留，重新保存才可恢复',()=>{
  require('../app/build-profile.js')
  const client=require('../app/build-client.js')
  const start=selected(live(frame('艾希',80,[3118])))
  start.picked=['大法师']
  start.buildInputs={[ashe]:{check0:true,check1:true,hasteE:234,hasteR:234}}
  start.inputBasis={[ashe]:O.basis(start)}
  const saved=structuredClone(start)
  assert.equal(view(start).active.complete,true)
  for(const f of [frame('艾希',85,[],210),frame('艾希',85,[3118],235),frame('艾希',85,[3118],234,5)]){
    const middle=live(f,{...start,pathId:'another'})
    assert.equal(middle.expiredInputs[ashe],true)
    const end=selected(live(frame('艾希',90,[3118]),middle))
    assert.equal(view(end).active.expired,true)
    assert.equal(view(end).active.complete,false)
    assert.deepEqual(end.buildInputs,start.buildInputs)
    const archive=client.restore(end)
    assert.equal(archive.buildWarning,undefined)
    assert.equal(view(archive).active.complete,false)
    const before=client.restore(saved)
    assert.equal(view(before).active.complete,true)
    assert.equal(start.expiredInputs,undefined)
    delete end.expiredInputs[ashe]
    end.inputBasis[ashe]=O.basis(end)
    assert.equal(view(end).active.complete,true)
  }
})
test('连接暂断或仅丢失部分面板不误判实际变化，确认变更后跨多次中断也不复用',()=>{
  const state=selected(live(frame('艾希',80,[3118])))
  state.picked=['大法师']
  state.buildInputs={[ashe]:{check0:true,check1:true,hasteE:234,hasteR:234}}
  state.inputBasis={[ashe]:O.basis(state)}
  O.stale(state)
  assert.equal(view(state).active.complete,false)
  const missing=frame('艾希',85,[{}])
  delete missing.panel
  const partial=live(missing,state)
  assert.equal(partial.expiredInputs,undefined)
  assert.equal(view(partial).active.complete,false)
  const recovered=live(frame('艾希',90,[3118]),partial)
  assert.equal(view(recovered).active.expired,false)
  assert.equal(view(recovered).active.complete,true)
  recovered.picked=[]
  O.invalidateCorrections(recovered)
  recovered.picked=['大法师']
  O.stale(recovered)
  assert.equal(view(live(frame('艾希',95,[3118]),recovered)).active.complete,false)
})

test('跟局状态区分识别、待核、暂停和未知，不把未读到城邦或强化变成玩家的必填项',()=>{
  let s=selected(live(frame('艾希',4)))
  const state=(args={})=>O.model(s,view(s),{state:'playing'},{online:true,automatic:true,watching:true,...args}).automation
  assert.deepEqual(state(),{city:'watching',picks:'watching'})
  assert.deepEqual(state({checking:true}),{city:'watching',picks:'checking'})
  assert.deepEqual(state({automatic:false}),{city:'paused',picks:'paused'})
  assert.deepEqual(state({watching:false}),{city:'unknown',picks:'unknown'})
  s.observation.issue=true
  assert.deepEqual(state(),{city:'unknown',picks:'watching'})
  assert.equal(O.applyShow(s,'maestro','16.24'),true)
  assert.equal(s.observation.issue,undefined)
  assert.deepEqual(state(),{city:'read',picks:'watching'})
  Match.pick(s,'大法师',{cards:[]})
  s.rounds[0].inferred=true
  assert.deepEqual(state(),{city:'read',picks:'checking'})
  assert.equal(view(s).active.complete,false)
  Match.mergeOwned(s,['大法师'])
  assert.deepEqual(state(),{city:'read',picks:'watching'})
  s=live(frame('艾希',125),s)
  assert.equal(state().city,'read')
  s.observation.ended=true
  assert.equal(state(),undefined)
  assert.equal(O.correctShow(s,'kda','16.24'),false)
  s=selected(live(frame('艾希',0),s))
  assert.equal(s.observation.openingId,undefined)
  assert.deepEqual(state(),{city:'watching',picks:'watching'})
  s=live(frame('艾希',120),s)
  assert.equal(state().city,'unknown')
  O.stale(s)
  assert.equal(state(),undefined)
})
test('清除城邦更正可在开场结束后恢复本局双帧证据，未曾识别则保持未知',()=>{
  let s=selected(live(frame('艾希',14)))
  assert.equal(O.applyShow(s,'maestro','16.24'),true)
  assert.equal(O.correctShow(s,'kda','16.24'),true)
  assert.equal(model(s).automation.city,'manual')
  assert.equal(s.showId,'kda')
  assert.equal(O.applyShow(s,'bees','16.24'),false)
  assert.equal(O.correctShow(s,'error','16.24'),false)
  assert.equal(s.showId,'kda')
  s=live(frame('艾希',333),s)
  assert.equal(s.showId,'kda')
  assert.equal(O.correctShow(s,'','16.24'),true)
  assert.equal(s.showSource,'opening')
  assert.equal(s.showManual,false)
  assert.equal(model(s).automation.city,'read')
  assert.equal(model(s).show,'音乐大师')
  s=selected(live(frame('艾希',5),s))
  assert.equal(s.observation.openingId,undefined)
  assert.equal(O.correctShow(s,'kda','16.24'),true)
  assert.equal(O.correctShow(s,'','16.24'),true)
  assert.equal(s.showId,'')
  assert.equal(model(s).automation.city,'watching')
  assert.equal(O.applyShow(s,'bees','16.24'),true)
  O.stale(s)
  assert.equal(O.correctShow(s,'kda','16.24'),false)
  assert.equal(s.showId,'bees')
  for(const t of [undefined,null,NaN,Infinity,-1,'9']){
    const malformed={...s,showId:'',observation:{fresh:true},time:t}
    assert.equal(O.applyShow(malformed,'maestro','16.24'),false)
  }
})
