'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {frame,paths}=require('./experience-live-scenes.cjs')
const O=require('../app/build-observation.js'),R=require('../app/build-recap.js')
const view=s=>paths.evaluate(HEX_DATA,s),read=s=>R.model(s,view(s))
const ashe='h22-ashe',thresh='h412-lantern'
function capture(s,old){
  const state={...s,captureId:s.captureId||'one'}
  state.buildTrail=R.record(state,old)
  return state
}
const initial=(id=ashe,options={})=>capture(frame(id,{at:7,dead:false,...options}))
const advance=(old,at,items=[],options={})=>capture(frame(old.hero==='锤石'?thresh:ashe,{old,at,items,dead:false,...options}),old)
const kinds=s=>s.buildTrail.events.map(e=>e.kind)
test('有最终指定才列为自主选择，空意向不继承自动匹配。反复改选、取消和同秒恢复保留顺序',()=>{
  const a=initial()
  const b=capture({...a,pathId:'h22-volley'},a)
  const c=capture({...b,pathId:'',picked:['大法师']},b)
  assert.equal(read(c).choice,'')
  assert.equal(read(c).status,'')
  assert.deepEqual(kinds(c),['choose','switch','cancel','picked'])
  const d=capture({...c,pathId:'ashe'},c)
  assert.equal(read(d).choice,'大法师居家办公')
  assert.ok(read(d).events.every(e=>e.at===7))
  assert.equal(kinds(a).length,1)
  assert.deepEqual(read(d).picked,['大法师'])
})
test('推断、实际确认、撤销和更正按当时证据入账。重复刷新不生成新事件',()=>{
  const a=initial(ashe,{inferred:['大法师']})
  assert.deepEqual(read(a).picked,[])
  assert.deepEqual(read(a).inferred,['大法师'])
  const b=capture({...a,showId:'maestro',showSource:'opening'},a)
  const c=capture({...b,rounds:[{name:'大法师',inferred:false}]},b)
  assert.deepEqual(read(c).inferred,[])
  assert.deepEqual(read(c).picked,['大法师'])
  assert.equal(read(c).show,'音乐大师')
  const d=capture({...c,showManual:true,showId:'kda',picked:[],rounds:[]},c)
  assert.deepEqual(kinds(d),['choose','pending','show','picked','correct','undo'])
  assert.deepEqual(capture(d,d).buildTrail,d.buildTrail)
  assert.equal(read(d).showManual,true)
  const e=capture({...d,showManual:false,showId:''},d)
  assert.equal(kinds(e).at(-1),'reset')
  assert.equal(read(e).show,'')
  const cancelled=capture({...a,picked:[],rounds:[]},a)
  assert.equal(kinds(cancelled).at(-1),'discard')
})
test('已有库存不视为刚买到，升级、移除与部分槽位分开，读数恢复不补造购买',()=>{
  const a=initial(thresh,{items:['凛冬之临']})
  const b=advance(a,50,['末日寒冬'])
  const c=advance(b,55,['末日寒冬'])
  const d=advance(c,60)
  assert.deepEqual(kinds(d),['choose','upgrade','remove'])
  assert.match(read(d).events[1].text,/凛冬之临 → 末日寒冬/)
  const e=advance(d,65,['凛冬之临'],{partial:true})
  assert.equal(read(e).itemsKnown,false)
  assert.deepEqual(read(e).items,['凛冬之临'])
  const f=advance(e,70,['末日寒冬'])
  assert.equal(kinds(f).at(-1),'inventory')
  const stale=structuredClone(f)
  O.stale(stale)
  const resumed=frame(thresh,{old:stale,at:90,items:[],dead:false})
  const g=capture(resumed,f)
  assert.equal(kinds(g).at(-1),'resume')
  assert.deepEqual(kinds(capture({...g,showId:'maestro'},g)),['choose','upgrade','remove','inventory','resume','show'])
  assert.deepEqual(kinds(advance(g,95,['凛冬之临'])).slice(-2),['resume','add'])
})
test('中断快照只使用最近可信时间和指定。零差额估算不改变成型、评分和模型输入',()=>{
  const a=initial(ashe,{at:33,picked:['大法师'],items:['残疫']})
  const s={...a,observation:{...a.observation,interrupted:true,ended:true}}
  const before=structuredClone(s)
  const m=read(s)
  assert.equal(m.at,33)
  assert.ok(m.interrupted&&m.ended)
  assert.match(m.details[0],/通用急速估算.*差 0 秒.*待核对/)
  assert.match(m.status,/数值待核对/)
  assert.equal(view(s).active.complete,false)
  assert.deepEqual(s,before)
  const hidden={...s};delete hidden.buildTrail
  const score=v=>Engine.analyze(HEX_DATA,v)
  assert.deepEqual(score(s),score(hidden))
  assert.deepEqual(Match.snapshot(s,score(s)),Match.snapshot(hidden,score(hidden)))
})
test('时间线受限且快照独立，最多最近二十四条。旧档无记录时不推测发生过的事件',()=>{
  let s=initial()
  for(let i=0;i<50;i++)s=capture({...s,pathId:i%2?'ashe':'h22-volley'},s)
  const m=read(s)
  assert.equal(m.events.length,24)
  assert.equal(m.omitted,27)
  const plain={...s};delete plain.buildTrail
  assert.deepEqual(read(plain).events,[])
  assert.equal(read({...s,observation:undefined}),null)
  const replay=HexBuildClient.restore(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(read(replay),m)
  const fresh=capture({...s,captureId:'another'},s)
  assert.deepEqual(kinds(fresh),['choose'])
  assert.equal(fresh.buildTrail.omitted,0)
  Match.choose(fresh,'blue',0,'锤石')
  assert.equal(fresh.buildTrail,undefined)
  assert.equal(read(fresh),null)
})
test('不接受跨英雄、错版、乱序、未知、超长或未校验的事件文字。现有卡和最终条件仍可回读',()=>{
  const a=initial()
  const s=advance(a,20,['残疫'])
  const copy=read(s)
  for(const patch of [{hero:'锤石'},{version:1},{omitted:-1},{events:[null]},
      {events:s.buildTrail.events.slice().reverse()},
      {events:Array(25).fill({at:1,kind:'picked',value:'大法师'})},
      ...[{at:21,kind:'show',value:'kda'},{at:15,kind:'choose',value:'h412-lantern'},
        {at:14,kind:'add',value:'任意外部文字'},{at:12,kind:'picked',value:'不存在的卡'},
        {at:13,kind:'upgrade',value:'残疫',to:'末日寒冬'},{at:12,kind:{toString:false}}].map(e=>({events:[e]}))]){
    const m=read({...s,buildTrail:{...s.buildTrail,...patch}})
    assert.deepEqual(m.events,[])
    assert.equal(m.status,copy.status)
    assert.deepEqual(m.items,['残疫'])
  }
  const forged=structuredClone(s)
  forged.buildTrail.events[0].text='未核实的外来说明'
  assert.deepEqual(read(forged),copy)
})

test('局后纠正与当时事实分开。另存和回读保留修订，未保存改动还原后去掉提示',()=>{
  const a=initial(ashe,{inferred:['大法师']})
  a.observation.ended=true
  const original=structuredClone(a),events=read(a).events
  const s=R.beginReview(a)
  assert.deepEqual(s,original)
  assert.equal(read(s).revised,false)
  s.rounds[0].inferred=false
  assert.deepEqual(read(s).picked,['大法师'])
  assert.ok(read(s).revised)
  assert.match(read(s).details[0],/复盘调整.*保留当时记录/)
  assert.deepEqual(read(s).events,events)
  R.beginReview(s)
  const archive=R.snapshot(s)
  assert.equal(archive.reviewAdjusted,true)
  assert.equal(s.reviewAdjusted,undefined)
  const opened=R.beginReview(HexBuildClient.restore(JSON.parse(JSON.stringify(archive))))
  assert.ok(read(opened).revised)
  assert.deepEqual(read(opened).events,events)
  s.rounds[0].inferred=true
  assert.equal(read(s).revised,false)
  assert.deepEqual(R.snapshot(s),original)
  s.pathId='h22-volley'
  assert.ok(read(s).revised)
  assert.equal(read(s).choice,'冰箭减速消耗')
  assert.deepEqual(read(s).events,events)
  Match.choose(opened,'blue',0,'锤石')
  assert.equal(opened.reviewAdjusted,undefined)
  assert.equal(read(opened),null)
})

test('识别回执和轮询复用同一份变化标识。读数相同不落盘，中断、确认、更正与结局分别保存',()=>{
  const s=initial(ashe,{inferred:['大法师'],items:['残疫']})
  const key=R.changeKey(s)
  const b={...s,time:s.time+5,observation:{...s.observation,at:s.time+5}}
  assert.equal(R.changeKey(b),key)
  assert.equal(R.changeKey({...s,isDead:true,candidates:['灵巧']}),key)
  const disconnect=R.changeKey(b,'disconnect'),end=R.changeKey(b,true)
  assert.equal(new Set([key,disconnect,end]).size,3)
  for(const fields of [{rounds:[{name:'大法师',inferred:false,board:true}]},{pathId:''},{pathEdition:''},
    {showId:'maestro'},{showManual:true},{items:[]},{picked:[]},{panel:{}},{nonStandard:true},
    {observation:{...s.observation,itemsKnown:false}},{expiredInputs:{[ashe]:true}},
    {buildInputs:{[ashe]:{hasteE:234}}},{inputBasis:{[ashe]:O.basis(s)}}]){
    assert.notEqual(R.changeKey({...s,...fields}),key)
  }
})
