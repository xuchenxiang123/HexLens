'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const {pack,ashe}=require('./agent-fixture.cjs')
for(const n of ['insights','analysis','agent-context'])require('../app/'+n+'.js')
const S=require('../app/build-schema.js'),legacy=HexPaths
const runtime=HexBuildRuntime.create(legacy,pack)
globalThis.HexPaths=runtime.paths
const analyze=s=>Engine.analyze(HEX_DATA,s)
const make=()=>{
  const s={...ashe(),candidates:['循环往复','大法师','灵巧'],source:'手动局'}
  runtime.pin(s)
  return s
}
function setup(mode='smart'){
  const requests=[],events=[]
  const client=HexAnalysis.create({ask:payload=>new Promise((resolve,reject)=>requests.push({payload,resolve,reject})),cancel:async()=>{}},event=>events.push(event),1)
  const update=(s,capture=false)=>client.update(s,analyze(s),{paths:HexPaths.evaluate(HEX_DATA,s),mode,provider:'ollama',model:'test',limit:2,ready:true,capture})
  return {client,requests,events,update}
}
test('同一位英雄仅切换流派时，快照和教练键同步改变。个人来源、标签和草稿不外传',()=>{
  const s=make(),coach=HexCoach.create()
  const read=()=>[JSON.parse(Match.snapshot(s,analyze(s))),coach.key(s,analyze(s))]
  const [a,ka]=read()
  assert.equal(a.关注流派.uid,'h22-ashe')
  s.pathId='h22-volley'
  const [b,kb]=read()
  assert.equal(b.关注流派.uid,'h22-volley');assert.notEqual(ka,kb)
  assert.doesNotMatch(JSON.stringify([a,b]),/https?:|lolwin|亲自|先看两槽/)
  delete s.pathId
  assert.equal(read()[0].关注流派,undefined)
  assert.equal(JSON.parse(Match.snapshot(s,analyze(s),{scope:{facts:{secret:'伪造'}}})).关注流派,undefined)
})
test('关注变化使回看失效，A→B→A 的迟到成功或失败都不写入；空闲轮询不新增请求',async()=>{
  for(const fail of [true,false]){
    const s=make(),{client,requests,update,events}=setup()
    update(s,true)
    const sending=client.send(client.describe('cards'))
    assert.equal(requests.length,1)
    s.pathId='h22-volley';s.candidates=[]
    update(s);assert.equal(client.describe('cards').pending,false)
    s.pathId='ashe';update(s)
    if(fail)requests[0].reject(Error('上次失败'))
    else requests[0].resolve('上次答案')
    await sending
    assert.equal(events.at(-1),null)
    assert.ok(!client.describe('cards').answer&&!client.describe('cards').error)
    s.candidates=make().candidates
    update(s,true)
    assert.ok(!client.describe('cards').answer&&!client.describe('cards').error)
    const pending=client.send(client.describe('cards'))
    requests[1].resolve('当前答案');await pending
    s.candidates=[];update(s)
    assert.equal(client.describe('cards').answer.text,'当前答案')
    s.pathId='h22-volley';update(s)
    assert.ok(!client.describe('cards').answer)
  }
  const s=make(),{update,requests,client}=setup('auto')
  s.candidates=[];update(s)
  for(let i=0;i<50;i++){s.pathId=i%2?'h22-volley':'ashe';update(s)}
  await wait(12);assert.equal(requests.length,0);assert.equal(client.used(),0)
})
test('摘要省略第九个试算时，尾部数值独立参与本地键、回看和迟到请求隔离',async()=>{
  const calculators=[{kind:'archmage'},{kind:'cooldown',slot:'W'},{kind:'cooldown',slot:'R'},
    {kind:'charge',slot:'E'},{kind:'crown'},{kind:'eureka'},{kind:'caster'},{kind:'rift'},{kind:'boost'}]
  const {row}=S.personal({name:'私有玩法',hero:'艾希',slots:['W','E','R'],core:['大法师'],side:['王冠之重','尤里卡','纯粹主义者 - 术师'],
    swap:['裂隙制造者'],calculators},pack,{id:'u-many',patch:pack.patch})
  const rt=HexBuildRuntime.create(legacy,{...pack,builds:[row]})
  const s=make()
  delete s.buildBook;rt.pin(s);s.pathId=row.id
  const input={baseEffect:1,power:0}
  s.buildInputs={[row.id]:input}
  const a=Match.buildScope(s)
  assert.equal(a.facts.limited,true)
  assert.equal(a.facts.metrics.length,8)
  const {client,requests,update}=setup()
  update(s,true)
  const sending=client.send(client.describe('cards'))
  input.baseEffect=99
  const b=Match.buildScope(s,null,a)
  assert.notEqual(a.key,b.key)
  assert.deepEqual(a.facts,b.facts)
  s.candidates=[];update(s)
  assert.ok(!client.describe('cards').pending)
  requests[0].resolve('旧答案')
  await sending
  assert.ok(!client.describe('cards').answer)
  assert.doesNotMatch(requests[0].payload.snapshot,/私有玩法|baseEffect|https?:/)
})
