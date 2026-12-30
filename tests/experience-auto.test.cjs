'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {scenarios,exceptions,draftStub,sample,selected,followCases}=require('./experience-auto-fixtures.cjs')
const X=require('../app/experience-auto.js')
let timeline,steps
test.before(async()=>{
  timeline=await scenarios()
  steps=Object.fromEntries(timeline.map(e=>[e.id,X.model(e.model)]))
  assert.equal(Object.keys(steps).length,timeline.length)
})
const field=(id,label)=>steps[id].facts.find(f=>f.label===label)

test('仅在开局、战斗和阵亡消费两项跟随状态，全部组合与原有结论相互独立',()=>{
  for(const phase of ['start','battle','dead']){
    for(const city of ['watching','read','manual','unknown','paused']){
      for(const picks of ['watching','checking','paused','unknown']){
        const input={...exceptions().conflict,phase,show:['read','manual'].includes(city)?'音乐大师':''}
        const automation={city,picks},snapshot=structuredClone(input)
        const result=X.model({...input,automation:Object.freeze(automation)})
        assert.deepEqual(result,{...X.model(snapshot),automation})
        assert.deepEqual(input,snapshot)
      }
    }
  }
  for(const phase of ['select','idle','stale','ended','other']){
    const input={...exceptions().conflict,phase}
    assert.deepEqual(X.model({...input,automation:{city:'read',picks:'checking'}}),X.model(input))
  }
})
test('无跟随字段时沿用旧模型，缺项不假装在读，空城邦不能报已读或已修正',()=>{
  const input=exceptions().conflict
  const old=X.model(input)
  assert.ok(!Object.hasOwn(old,'automation'))
  for(const automation of [undefined,null,true,{},'watching',[],{city:'toString',picks:['checking']},
    {city:'<img src=x>',picks:'read'},{city:'checking',picks:'manual'}])
    assert.deepEqual(X.model({...input,automation}),old)
  const view=automation=>X.model({...input,automation}).automation
  assert.deepEqual(view({city:'watching'}),{city:'watching',picks:''})
  assert.deepEqual(view({picks:'paused'}),{city:'',picks:'paused'})
  for(const city of ['read','manual'])assert.equal(view({city}).city,'unknown')
})
test('三四列、漏记、推断、迟到证据、切出与换局按宿主更新，不据候选补全事实',()=>{
  const cases=followCases(timeline)
  const read=id=>X.model(cases[id])
  assert.deepEqual(read('opening'),read('back'))
  assert.equal(read('four').show,'')
  assert.equal(read('noCity').show,'')
  assert.equal(read('result').show,'音乐大师')
  assert.equal(read('missed').automation.picks,'checking')
  assert.equal(read('inferred').automation.picks,'checking')
  assert.equal(read('inferred').facts.at(-1).state,'pending')
  assert.equal(read('inferred').summary,steps.guess.summary)
  assert.equal(read('late').facts.at(-1).state,'known')
  assert.equal(read('late').summary,steps.owned.summary)
  assert.equal(read('corrected').show,'K/DA')
  assert.equal(read('undo').show,'')
  assert.equal(read('away').warning,'等待可用的前台画面')
  assert.ok(!read('disconnected').automation&&!read('review').automation)
  assert.doesNotMatch(JSON.stringify(read('again')),/音乐大师|K\/DA|大法师|推断|已确认/)
})

test('授权、选定与自主改选是独立的意图，模拟两局不插入确认、框选或保存',()=>{
  assert.equal(globalThis.HexExperienceAuto,X)
  assert.equal(typeof X.render,'function')
  assert.equal(steps.off,null)
  assert.equal(steps.revoked,null)
  for(const [game,list] of [['0',['authorize']],['1',['choose']],['2',['choose','change']],['3',[]]]){
    const group=timeline.filter(e=>String(e.game)===game)
    assert.ok(group.length)
    assert.deepEqual(group.map(e=>e.action).filter(Boolean),list)
  }
  for(const {id,action} of timeline){
    if(['choose','change'].includes(action))assert.ok(steps[id].canChoose)
    if(steps[id])assert.doesNotMatch(steps[id].summary,/请确认|请填写|请核对|手动选择|请框选|打开快捷键|手动保存/)
  }
})
test('客户端换人清除旧预选，取消重排与重新授权不接续上一轮',async()=>{
  const {follow,send,closed}=draftStub()
  try{
    follow.start()
    const first=await send('ChampSelect','锤石')
    const other=await send('ChampSelect','艾希')
    assert.equal(first.round,other.round)
    assert.equal(HexDraft.belongs(first,other),false)
    assert.equal(HexDraft.belongs(first,await send('Lobby')),false)
    assert.equal(HexDraft.belongs(first,await send('ChampSelect','锤石')),false)
    follow.stop()
    assert.ok(closed())
    follow.start()
    assert.equal(HexDraft.belongs(first,await send('ChampSelect','锤石')),false)
  }finally{follow.stop()}
})
test('本人未确定时撤下旧值，选人显示本人历史样本，进局只带刚刚选定的流派',()=>{
  assert.equal(steps['unknown-hero'].canChoose,false)
  assert.deepEqual(steps['unknown-hero'].facts,[])
  assert.equal(steps['thresh-first'].hero,'锤石')
  assert.equal(steps.ashe.hero,'艾希')
  assert.match(steps.ashe.summary,/历史强度 #\d+\/\d+ · 历史胜率 \d+\.\d%/)
  assert.notEqual(steps.ashe.summary,steps['thresh-first'].summary)
  assert.equal(steps.ashe.path,'')
  assert.equal(steps['select-ashe'].path,'大法师居家办公')
  assert.equal(steps.shows.path,steps['select-ashe'].path)
  assert.equal(steps.shows.summary,'必需 大法师')
  assert.equal(steps.lantern.path,steps['select-thresh'].path)
  assert.equal(steps.lantern.summary,'无需核心强化')
})
test('城邦只采用结果，四列候选、同名装备与三列标题都不决定城邦',()=>{
  assert.match(field('shows','城邦候选').value,/音乐大师/)
  for(const id of ['shows','offer','three']){
    assert.equal(steps[id].show,'')
    assert.equal(field(id,'城邦结果').state,'unknown')
  }
  assert.equal(steps['show-result'].show,'音乐大师')
  assert.equal(field('offer','候选强化').value,'灵巧、大法师、终极唤醒、回归基本功')
  assert.equal(field('three','候选强化').value,'大力、灵巧、钢化你心')
  assert.equal(field('three','装备').value,'心之钢')
})
test('标题出现、点击推断和本人计分板是三步，未确认不误报已持有',()=>{
  assert.equal(steps.offer.summary,'缺 大法师')
  assert.equal(field('guess','强化').state,'pending')
  assert.equal(steps.guess.count,1)
  assert.match(steps.guess.summary,/待核对/)
  assert.equal(field('owned','强化').state,'known')
  assert.equal(steps.owned.summary,'缺 残疫')
  assert.equal(steps.owned.count,0)
})
test('通用急速、分槽有效值、施法和实际返还分开，缺 42 秒与基础已满足可共存',()=>{
  assert.equal(field('panel','通用急速').value,'234')
  assert.match(steps.panel.summary,/基础已满足.*数值待核对/)
  for(const id of ['gap','dead','revived'])
    assert.equal(steps[id].summary,'基础已满足 · R 差 42 秒、E 差 42 秒')
  assert.deepEqual([steps.dead.phase,steps.revived.phase],['dead','battle'])
  for(const id of ['panel','gap','theory','one-cast']){
    assert.equal(field(id,'实际互刷').state,'unknown')
    assert.doesNotMatch(steps[id].summary,/理论达标|必定|连发/)
  }
  assert.match(steps.theory.summary,/待核 2 项/)
  assert.equal(steps.evidence.summary,'理论达标')
  assert.equal(field('evidence','持续循环').state,'unknown')
  assert.equal(steps['review-ashe'].summary,steps['one-cast'].summary)
  assert.deepEqual(steps.gap,steps.resumed)
  assert.deepEqual(steps.interrupted.facts,[])
})
test('锤石无必需强化仍需装备，装备升级保留满足，卖出撤回，改选与新局不串用',()=>{
  for(const [id,item] of [['buy','凛冬之临'],['upgrade','末日寒冬']]){
    assert.equal(field(id,'装备').value,item)
    assert.equal(steps[id].summary,'条件已满足')
  }
  assert.equal(steps.sell.summary,'缺 凛冬之临')
  assert.equal(steps.change.path,'叠甲重击')
  const review=steps['review-thresh']
  assert.equal(review.path,steps.change.path)
  assert.ok(!review.canChoose&&!review.canInspect)
  for(const id of ['requeue','new-game']){
    assert.equal(steps[id].hero,review.hero)
    assert.equal(steps[id].path,'')
    assert.doesNotMatch(JSON.stringify(steps[id]),/叠甲重击|灯笼接应|末日寒冬|音乐大师/)
  }
})
test('失联、退出、空英雄和非法阶段不沿用上一次的流派、读数和警告',()=>{
  const {stale,missing,conflict}=exceptions()
  for(const input of [stale,missing,...['idle','other','toString',['battle'],{}].map(phase=>({...conflict,phase}))]){
    const result=X.model(input)
    assert.ok(!result.canChoose)
    assert.equal(result.canInspect,result.phase!=='idle')
    assert.deepEqual(result.facts,[])
    assert.doesNotMatch(JSON.stringify(result),/艾希|冲突|心之钢|本轮结果|居家办公|玩家自主更正/)
  }
  assert.equal(X.model({phase:'stale',warning:'客户端暂不可用'}).warning,'客户端暂不可用')
})
test('未知与玩家标注各自标明，0 有效，污染输入不作为文字或可执行内容',()=>{
  const {conflict}=exceptions()
  const facts=[...conflict.facts,null,{},...[[0,'known'],[{},'known'],[true,'known'],['脏数据','other'],
    ['脏数据',['known']]].map(([value,state])=>({label:'数值',value,state,source:{}}))]
  const input={...conflict,facts},before=structuredClone(input),out=X.model(input)
  assert.deepEqual(input,before)
  assert.equal(out.facts[0].value,'')
  assert.equal(out.facts[1].state,'manual')
  assert.equal(out.facts[5].value,'0')
  assert.ok(out.facts.slice(6).every(f=>!f.value&&f.state==='unknown'&&f.source==='来源未注明'))
  assert.equal(out.count,6)
  assert.match(out.warning,/暂不计入/)
  assert.deepEqual(X.model({...input,facts:{}}).facts,[])
})

test('预选只有同轮、本人、模式、版本和流派修订均匹配时接续，缺证明不代填确认',()=>{
  const {decodeLive}=require('../app/game.cjs')
  const previous=globalThis.HexPaths,c=HexBuildClient.create(previous,{getItem:()=>null})
  globalThis.HexPaths=c.paths
  try{
    const choice=selected({hero:'艾希',round:9},'h22-ashe'),flow={state:'playing',round:9}
    const s=Match.live(decodeLive(sample('艾希',1)),Match.blank())
    c.pin(s)
    const plan=(options={},live={},follow={})=>HexDraft.handoff(HEX_DATA,{...choice,...options},{...s,...live},{...flow,...follow})
    assert.equal(plan().pathId,choice.pathId)
    for(const bad of [{revision:choice.revision+1},{version:'其他包'},{uid:'h412-lantern'},{edition:undefined}])
      assert.ok(!plan(bad).pathId)
    for(const bad of [{hero:'锤石'},{nonStandard:true},{mode:'KIWI_JADE'},{gamePatch:'16.25'},{source:'手动局'}])
      assert.ok(!plan({},bad).pathId)
    assert.ok(!plan({},{},{round:10}).pathId)
    assert.ok(!s.pathId&&!s.pathEdition)
  }finally{globalThis.HexPaths=previous}
})
