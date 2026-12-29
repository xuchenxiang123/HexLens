'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {pack,ashe}=require('./agent-fixture.cjs')
const {personal,validateBase}=require('../app/build-schema.js')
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

const equipment=fields=>personal({hero:'锤石',name:'合成升级复核',...fields},pack,
  {id:'u-equipment',revision:9,patch:pack.patch}).row
function updateBase(edit){
  const next=structuredClone(pack)
  next.version++
  edit(next.base)
  validateBase(next.base,pack.base,HEX_DATA)
  return next
}
function checkBoth(record,next,expected){
  const original=structuredClone(record)
  for(const [from,to] of [[pack,next],[next,pack]]){
    const answer=review(record,from,to)
    assert.deepEqual([answer.uid,answer.revision,answer.from,answer.to],[original.id,original.revision,from.version,to.version])
    assert.deepEqual(answer.reasons,expected)
    assert.deepEqual(record,original)
  }
}

test('四种原件都能追到仅成品内容或平衡说明的变化，更新和回退只列真实变化键',()=>{
  const covered=new Set()
  for(const [base,upgrade] of Object.entries(pack.base.upgrades)){
    const record=equipment({gear:[base]})
    const id=pack.base.items.find(i=>i.name===upgrade).id,key='item:'+id
    covered.add(id)
    assert.ok(!record.dependencies.includes(key))
    const changed=updateBase(b=>b.items.find(i=>i.id===id).passives.push('合成被动说明'))
    checkBoth(record,changed,[{key,reason:'引用内容或规则有变化'}])
    const noted=updateBase(b=>b.balance.push({key,note:'合成平衡备注'}))
    checkBoth(record,noted,[{key,reason:'平衡说明有变化'}])
  }
  for(const id of [3121,3042,3040,2530])assert.ok(covered.has(id),'未核对成品 '+id)
})

test('更换升级关系同时核对旧、新成品，不反推原件，也不牵连无关装备',()=>{
  const original=equipment({gear:['凛冬之临']})
  const removed=updateBase(b=>{delete b.upgrades['凛冬之临']})
  checkBoth(original,removed,[{key:'item:3119',reason:'引用内容或规则有变化'}])
  checkBoth(equipment({gear:['末日寒冬']}),removed,[])
  const switched=updateBase(b=>{
    b.upgrades['凛冬之临']='魔切'
    b.items.find(i=>i.id===3121).passives.push('合成旧成品说明')
    b.balance.push({key:'item:3042',note:'合成新成品备注'})
  })
  checkBoth(original,switched,[{key:'item:3119',reason:'引用内容或规则有变化'},
    {key:'item:3042',reason:'平衡说明有变化'},{key:'item:3121',reason:'引用内容或规则有变化'}])
  checkBoth(equipment({gear:['残疫']}),switched,[])
})

test('备件、顺序和替换候选使用校验后的依赖。成品同时直接与间接引用时只提示一次',()=>{
  const key='item:3121',next=updateBase(b=>b.balance.push({key,note:'合成升级备注'}))
  for(const fields of [{swap:['凛冬之临']},{order:['凛冬之临']},
    {gear:['残疫'],gearChoices:[{item:'残疫',any:['凛冬之临']}]},
    {gear:['凛冬之临'],order:['末日寒冬']}]){
    checkBoth(equipment(fields),next,[{key,reason:'平衡说明有变化'}])
  }
})

test('带演出引用的内置玩法经个人校验另存后，同包复核不误报缺失',()=>{
  const source=require('../app/build-data.js')
  const examples=source.builds.filter(r=>r.showRefs?.length)
  assert.ok(examples.length)
  for(const raw of examples){
    const {row}=personal(raw,source,{id:'u-show',patch:source.patch})
    assert.equal(row.status,'custom')
    assert.deepEqual(review(row,source,source).reasons,[],raw.id)
  }
})
