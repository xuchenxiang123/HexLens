'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {pack,view,ashe}=require('./agent-fixture.cjs')
const agent=require('../app/agent-context.js')
const facts=s=>agent.context(view(s))
const analyze=s=>Engine.analyze(HEX_DATA,s)

test('无关注、自动推荐、缺失选择和不适用模式都不外传流派，旧版保留任选与参考语义',()=>{
  assert.equal(agent,globalThis.HexAgent)
  for(const pathId of [undefined,'missing']){
    const s={...ashe(),pathId,picked:['灵巧']}
    assert.ok(view(s).auto)
    assert.equal(facts(s),null)
  }
  assert.equal(facts({...ashe(),mode:'KIWI_JADE'}),null)
  const old=facts({...ashe(),legacyBuilds:true})
  assert.equal(old.uid,'ashe')
  assert.deepEqual(old.coreAny,['大法师'])
  assert.equal(old.complete,undefined)
  assert.equal(old.version,HexPaths.edition)
})

test('艾希两条路线稳定 ID、版本与玩家修订独立，轮询、排序、未关注输入不影响缓存',()=>{
  const s=ashe(),v=view(s),a=agent.advance(null,v)
  assert.equal(a.facts.uid,'h22-ashe')
  assert.equal(a.facts.version,pack.version)
  assert.deepEqual(a.facts.checks[0],{kind:'card',state:'missing',any:['大法师']})
  assert.equal(agent.advance(a,view({...s,time:300,buildInputs:{'h22-volley':{rankR:1}}})),a)
  assert.equal(agent.advance(a,{...v,rows:[],active:{...v.active,name:'重命名',favorite:true}}),a)
  for(const v2 of [{...v,version:v.version+1},{...v,book:{...v.book,rulesVersion:v.book.rulesVersion+1}},
    {...v,active:{...v.active,revision:2}},view({...s,pathId:'h22-volley'})])
    assert.notEqual(agent.advance(a,v2),a)
  const other=agent.advance(a,view({...s,pathId:'h22-volley'}))
  assert.equal(other.facts.uid,'h22-volley')
  assert.deepEqual(other.facts.checks.filter(c=>c.kind==='item').map(c=>c.any),[['残疫'],['帝国指令']])
  assert.notEqual(agent.advance(other,v),a)
})

test('候选不等于确认，推断、核实、撤销、冲突与卖出按本局检查变化',()=>{
  const s={...ashe(),candidates:['大法师','灵巧','装甲冲击']}
  const before=facts(s)
  assert.deepEqual(before,facts(ashe()))
  Match.pick(s,'大法师',analyze(s))
  assert.deepEqual(facts(s).confirmed,['大法师'])
  assert.ok(Match.undoPick(s))
  assert.deepEqual(facts(s),before)
  s.picked=['大法师']
  s.rounds=[{name:'大法师',inferred:true}]
  const pending=facts(s)
  assert.deepEqual(pending.confirmed,[])
  assert.deepEqual(pending.inferred,['大法师'])
  assert.equal(pending.checks[0].state,'unknown')
  s.rounds[0].inferred=false
  s.items=['残疫']
  assert.ok(facts(s).baseComplete)
  s.items=[]
  assert.equal(facts(s).checks.find(c=>c.kind==='item').state,'missing')
  s.picked.push('回归基本功')
  assert.ok(facts(s).checks.some(c=>c.state==='conflict'&&c.any[0]==='回归基本功'))
})

test('沿用本地双向试算的原值，急速 233 和 234 不串用，达标不保证循环',()=>{
  const values={rankE:4,rankR:3,hasteR:234,check0:true,check1:true}
  const s={...ashe(),picked:['大法师'],items:['残疫'],buildInputs:{'h22-ashe':values}}
  const missing=facts(s)
  assert.deepEqual(missing.metrics[0].missing,['hasteE'])
  assert.equal(missing.theoretical,'unknown')
  values.hasteE=233
  const short=facts(s)
  assert.deepEqual(short.metrics[0].values,view(s).active.metrics[0].values)
  assert.equal(short.theoretical,'missing')
  assert.equal(short.complete,false)
  values.hasteE=234
  const met=facts(s)
  assert.equal(met.theoretical,'met')
  assert.equal(met.complete,true)
  assert.match(met.boundary,/不保证/)
  assert.notDeepEqual(met,short)
  assert.deepEqual(JSON.parse(JSON.stringify(met)),met)
})

test('仅投影已知字段，来源和个人文字不进入上下文，试点 12 位全部可序列化',()=>{
  const v=view(ashe()),r=v.active,secret='测试私有字段'
  Object.assign(r,{name:secret,tip:secret,need:[secret],sources:[{url:secret}],raw:secret,apiKey:secret,history:[secret]})
  r.held.push(secret)
  r.checks.push({kind:'check',name:secret,detail:secret,state:'met'})
  r.metrics.push({label:secret,note:secret,text:secret,values:{token:1,dirs:[{slot:secret,to:secret}]},missing:[secret]})
  assert.doesNotMatch(JSON.stringify(agent.context(v)),/测试私有字段|token|https?:|已核对两槽/)
  const heroes=new Set()
  for(const row of pack.builds){
    const f=facts({...Match.blank(),hero:row.hero,pathId:HexBuildMatch.idOf(row)})
    if(['review','invalid'].includes(row.status)){
      assert.equal(f,null,row.id+' 不可被自动替换成可用流派')
      continue
    }
    assert.equal(f.uid,row.id)
    assert.ok(JSON.stringify(f).length<2400)
    assert.equal(f.limited,false)
    heroes.add(row.hero)
  }
  assert.equal(heroes.size,12)
})

test('同一状态的不同数值可分辨，只接受结构化数据，不解析面板提示',()=>{
  const v=view(ashe()),r=v.active
  r.conditions=[{label:'自定义备注',op:'atLeast',target:300}]
  const check={kind:'value',state:'missing',detail:'当前 42，自定义备注'}
  r.checks.push(check)
  const before=agent.advance(null,v)
  assert.equal(before.facts.checks.at(-1).value,undefined)
  assert.doesNotMatch(before.key,/自定义备注|当前 42/)
  check.value=1
  const one=agent.advance(before,v)
  check.value=299
  assert.notEqual(agent.advance(one,v),one)
})

// 本地接线样例。复用真实观察器、快照和额度，仅模拟 analysis 的队列边界与异步回调。
function fixture(){
  const coach=HexCoach.create(),sent=[]
  let scope,recent,offer,error
  function update(s,{ready=true,limit=1}={}){
    const res=analyze(s)
    const next=agent.advance(scope,view(s))
    if(scope!==next){offer=null;error=null}
    scope=next
    const {event,focus}=coach.observe(s,res)
    const key=JSON.stringify([coach.key(s,res,{focus:'cards'}),scope.facts])
    if(s.candidates.length){recent=Match.captureOffer(s,res);offer=key}
    if(event&&ready&&coach.reserve(key,limit)){
      const snapshot={...JSON.parse(Match.snapshot(s,res,{focus})),关注流派:scope.facts}
      sent.push({snapshot,answer:text=>{if(scope===next)coach.set(key,text)},
        fail:message=>{if(scope===next)error=message}})
    }
    return {key,answer:coach.get(key)||(!s.candidates.length&&recent&&offer?coach.get(offer):''),error}
  }
  return {update,sent,used:coach.used}
}

test('模拟 recent 保留同一关注的回复，切换和轮询零新增，A→B→A 的晚到成功和失败都丢弃',()=>{
  const {update,sent,used}=fixture(),s=ashe()
  update(s)
  s.candidates=['大法师','装甲冲击','灵巧']
  const first=update(s)
  assert.equal(sent[0].snapshot.关注流派.uid,'h22-ashe')
  s.candidates=[]
  update(s)
  sent[0].answer('原回答')
  assert.equal(update(s).answer,'原回答')
  s.pathId='h22-volley'
  for(let i=0;i<50;i++)assert.equal(update({...s,time:i}).answer,'')
  s.candidates=['大法师','装甲冲击','灵巧']
  assert.notEqual(update(s,{limit:2}).key,first.key)
  assert.equal(sent[1].snapshot.关注流派.uid,'h22-volley')
  s.pathId='ashe'
  update(s,{limit:5})
  s.pathId='h22-volley'
  update(s,{limit:5})
  sent[1].answer('晚到回复')
  sent[1].fail('晚到错误')
  const current=update(s,{limit:5})
  assert.equal(current.answer,'')
  assert.equal(current.error,null)
  assert.equal(sent.length,2)
  assert.equal(used(),2)
})

test('模拟无 Key、断网、耗尽额度都保留本地结果，失败不重试、不退回旧回答',()=>{
  const {update,sent,used}=fixture(),s=ashe()
  update(s)
  s.candidates=['大法师','装甲冲击','灵巧']
  update(s,{ready:false})
  update(s)
  assert.equal(sent.length,0)
  s.candidates=['大法师','装甲冲击','巨人杀手']
  update(s)
  sent[0].fail('断网')
  assert.equal(update(s).error,'断网')
  s.pathId='h22-volley'
  s.candidates=['大法师','装甲冲击','灵巧']
  const current=update(s)
  assert.equal(used(),1)
  assert.equal(sent.length,1)
  assert.equal(current.answer,'')
  assert.equal(current.error,null)
  assert.ok(facts(s).checks.some(c=>c.state==='missing'))
})
