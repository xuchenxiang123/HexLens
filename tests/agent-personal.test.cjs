'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {pack,ashe}=require('./agent-fixture.cjs')
const {personal}=require('../app/build-schema.js')
const {suggest,review}=require('../app/agent-personal.js')
test('偏好只预览，区分全局与当前英雄，转换装备与排除沿用原设置',()=>{
  const curr={style:'balanced',priority:['魔宗'],exclude:['残疫'],counters:true}
  const saved=structuredClone(curr)
  const result=suggest('偏向生存，关闭对策，排除魔切，优先残疫、残疫、未知装备，想多拿卡','艾希',curr)
  assert.deepEqual(curr,saved)
  assert.equal(result.heroId,22)
  assert.deepEqual(result.changes.filter(c=>c.scope==='global').map(c=>c.field).sort(),['counters','style'])
  assert.deepEqual(result.changes.filter(c=>c.scope==='hero').map(c=>c.field).sort(),['exclude','priority'])
  assert.deepEqual(result.after,{style:'defense',counters:false,priority:['残疫'],exclude:['魔宗']})
  assert.deepEqual(result.unknown,['未知装备','想多拿卡'])
  assert.deepEqual(suggest('优先残疫，排除魔宗','艾希',result.after).changes,[])
  assert.deepEqual(suggest('移除偏好残疫','艾希',result.after).after.priority,[])
  assert.equal(suggest('清空本英雄','艾希',result.after).after.style,'defense')
  assert.throws(()=>suggest('优先残疫','未选择',curr),/英雄/)
  const before=Engine.analyze(HEX_DATA,ashe())
  const next=Engine.analyze(HEX_DATA,{...ashe(),preferences:result.after})
  assert.deepEqual(next.cards,before.cards)
  assert.deepEqual(next.team,before.team)
})
const row=()=>personal({hero:'艾希',name:'合成个人记录',core:['大法师'],gear:['残疫'],slots:['E','R'],
  calculators:[{kind:'archmage',goal:'mutual'}]},pack,{id:'u-local',patch:pack.patch}).row
test('版本号或无关技能变化不冒充机制变化，换包与回退均不写原个人记录',()=>{
  const record=row(),before=structuredClone(record)
  const next=structuredClone(pack)
  next.version++
  next.base.heroes.find(h=>h.id===22).spells.W.note='无关变动'
  assert.deepEqual(review(record,pack,next).reasons,[])
  next.base.heroes.find(h=>h.id===22).spells.E.recharge[0]++
  next.base.parameters.archmage.ratio=0.25
  const keys=review(record,pack,next).reasons.map(c=>c.key)
  assert.deepEqual(keys,['calc:archmage','hero:22:E'])
  assert.deepEqual(review(record,next,pack).reasons.map(c=>c.key),keys)
  assert.deepEqual(record,before)
})
test('缺卡、升级关系、平衡说明与补丁切换逐项提示，不能拿新包冒充原版本',()=>{
  const record=row(),next=structuredClone(pack)
  next.patch='16.25'
  next.base.cards=next.base.cards.filter(c=>c.name!=='大法师')
  next.base.upgrades['残疫']='模拟升级'
  next.base.balance.push({key:'hero:22:R',note:'模拟平衡说明'})
  const results=review(record,pack,next).reasons
  assert.ok(results.some(c=>c.key.startsWith('card:')&&c.reason.includes('缺少')))
  assert.ok(results.some(c=>c.key.startsWith('item:')))
  assert.ok(results.some(c=>c.key==='patch'))
  assert.ok(results.some(c=>c.key==='hero:22:R'&&c.reason.includes('平衡')))
  assert.throws(()=>review(record,next,pack),/原版本/)
  assert.throws(()=>review(pack.builds[0],pack,next),/个人行/)
})
