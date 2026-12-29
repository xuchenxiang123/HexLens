'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const C=require('../app/build-calculations.js')
const base=require('../data/mechanics.json')
const hero=id=>base.heroes.find(h=>h.id===id)
const book=id=>({heroId:id,spells:hero(id).spells,parameters:base.parameters})
function model(heroId,kind,slot){
  return {heroId,slots:['P','Q','W','E','R'],gear:['裂隙制造者'],order:[],swap:[],
    core:['大法师','王冠之重','尤里卡','纯粹主义者 - 术师'],side:[],alt:[],calculators:[{kind,slot}]}
}
const run=(id,k,v,slot)=>C.run(model(id,k,slot),book(id),v)[0]
const near=(v,target)=>assert.ok(Math.abs(v-target)<1e-7,v+' != '+target)
test('等级不足、空值、无效急速与未知机制保持未知，不能以 0 或无限代替',()=>{
  for(const rankQ of [undefined,0,-1,1.5,6,'5',NaN])assert.equal(run(412,'cooldown',{rankQ,hasteQ:0},'Q').values,null)
  for(const hasteQ of [undefined,null,-5,1e9,Infinity,''])assert.equal(run(412,'cooldown',{rankQ:2,hasteQ},'Q').values,null)
  assert.equal(run(22,'cooldown',{rankQ:1,hasteQ:0},'Q'),undefined)
  assert.equal(run(22,'cooldown',{rankE:2,hasteE:100},'E'),undefined)
  const x=run(412,'cooldown',{rankQ:2,hasteQ:100},'Q')
  assert.equal(x.values.time,8.25)
})
test('地形覆盖按技能等级、持续上限和急速确定边界，不按伤害跳数推算',()=>{
  const gap=(id,slot,rank,h)=>run(id,'terrain',{['rank'+slot]:rank,['haste'+slot]:h},slot).values
  const pillar=gap(48,'E',5,150)
  assert.equal(pillar.minimum,150);assert.equal(pillar.gap,0)
  assert.ok(gap(48,'E',5,149).gap>0)
  assert.equal(gap(59,'R',3,0).duration,3.5)
  assert.equal(gap(34,'W',1,0).duration,5)
  assert.equal(gap(516,'Q',5,0).gap,3)
  assert.equal(run(22,'terrain',{},'E'),undefined)
})
test('充能槽只使用回复数组，保留容量和施放间隔',()=>{
  const hawk=run(22,'charge',{rankE:4,hasteE:100},'E').values
  assert.deepEqual(hawk,{time:30,capacity:2,base:60,interval:5})
  for(const [i,capacity] of [3,3,4,4,5].entries()){
    const v=run(41,'charge',{rankE:i+1,hasteE:0},'E').values
    assert.equal(v.capacity,capacity);assert.equal(v.time,17-i)
  }
  assert.equal(run(107,'charge',{rankW:1,hasteW:0},'W').values.time,16)
  assert.equal(run(107,'charge',{rankW:1,hasteW:0},'W').values.interval,.25)
})
test('大法师只开放实际收录的技能对，双向分别计算，不以取整掩盖临界差额',()=>{
  const ashe=(rankE,rankR,hasteE,hasteR)=>run(22,'archmage',{rankE,rankR,hasteE,hasteR}).values.dirs
  for(const [e,r] of [[2,2],[4,3]]){
    const d=ashe(e,r,233,234)
    assert.deepEqual(d.map(x=>x.minimum),[234,234])
    assert.equal(d[0].gap,0);assert.ok(d[1].gap>0)
  }
  assert.deepEqual(ashe(1,3,0,0).map(x=>x.refund),[27,18])
  const v=run(107,'archmage',{rankW:5,rankE:1,hasteW:0,hasteE:0})
  assert.deepEqual(v.values.dirs.map(d=>d.gap),[7,7]);assert.match(v.note,/随机/)
  assert.equal(run(41,'archmage',{}),undefined)
  assert.equal(run(412,'archmage',{}),undefined)
  const invalid=model(22,'archmage');invalid.core=[]
  assert.deepEqual(C.run(invalid,book(22),{}),[])
})
test('血色契约不自循环，生命转法强只取额外生命，蒙多按最大生命',()=>{
  assert.deepEqual(run(8,'pact',{seedHP:900,seedAP:200}).values,{ap:30,hp:320})
  assert.deepEqual(run(8,'rift',{bonusHP:900}).values,{ap:18})
  assert.equal(run(36,'mundo',{rankE:5,health:5000}).values.ad,160)
  assert.equal(run(223,'pact',{}),undefined)
  assert.equal(run(13,'ryze',{ap:100}).values.gain,10)
  assert.equal(run(107,'roar',{damageTaken:1000}).values.heal,500)
})
test('手填王冠层数和治疗原始量，未确认归属时不估算击杀、模式或溢出',()=>{
  assert.deepEqual(run(8,'crown',{burden:0}).values,{gain:10,loss:5})
  assert.deepEqual(run(37,'crown',{burden:18}).values,{gain:100,loss:50})
  assert.equal(run(37,'crown',{burden:66}).values.loss,50)
  assert.equal(run(37,'crown',{burden:1.5}).values,null)
  const v={rankW:5,ap:200,power:20,health:3000}
  const raka=run(16,'soraka',v).values
  near(raka.heal,324);near(raka.cost,150);near(raka.reduced,0)
  near(run(16,'soraka',{...v,rankW:1}).values.reduced,30)
  const sona=run(37,'sona',v).values
  near(sona.heal,180);near(sona.shield,186)
  assert.deepEqual(run(37,'accelerando',{accelerando:59}).values,{haste:29.5,remaining:1})
  assert.deepEqual(run(37,'accelerando',{accelerando:126}).values,{haste:30,remaining:0})
  near(run(37,'boost',{power:30,baseEffect:450}).values.total,585)
  near(run(37,'caster',{bonusAS:60}).values.haste,39)
  near(run(37,'eureka',{ap:150}).values.haste,45)
})
test('海斗覆盖保留通用基值，使用模式值计算，互相矛盾的充能数据暂不计算',()=>{
  assert.deepEqual(hero(22).spells.W.cooldown,[18,14.5,11,7.5,4])
  assert.deepEqual(hero(22).spells.W.modeCooldown,[18,17,16,15,14])
  assert.equal(run(22,'cooldown',{rankW:5,hasteW:100},'W').values.time,7)
  assert.equal(run(412,'cooldown',{rankW:2,hasteW:0},'W').values.time,18)
  assert.equal(run(37,'cooldown',{rankW:3,hasteW:30},'W').values.time,10)
  assert.equal(hero(37).spells.P.modeValues.SonaPassive.AccelerandoCap[1],30)
  assert.equal(hero(16).spells.W.modeValues.SorakaW.PercentHealthCost[1],.05)
  assert.equal(run(432,'charge',{rankW:3,hasteW:0},'W'),undefined)
})
