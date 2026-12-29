'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
require('./experience-auto-fixtures.cjs')
const {pickInfo}=require('../app/draft-ui.js')
const pack=HEX_LIBRARY,runtime=HexBuildRuntime.create(HexPaths,pack)
globalThis.HexPaths=runtime.paths
const get=name=>HexDraft.paths(HEX_DATA,name)
const row=(hero,id)=>get(hero).rows.find(r=>r.id===id)
const terms=r=>pickInfo(r).terms.map(t=>[t.label,t.value])
const playing={round:23,state:'playing'}
const local=hero=>({...Match.blank(),hero,source:'本机对局',mode:'KIWI'})
function stamp(r){
  return {hero:r.hero,pathId:r.id,name:r.name,round:23,edition:HexPaths.edition,
    uid:r.uid,revision:r.revision,version:pack.version}
}
function personal(patch,id='u-pick'){
  const source=pack.builds.find(r=>r.id==='h22-ashe')
  return HexBuildSchema.personal({...source,...patch},pack,{id,patch:pack.patch,revision:2}).row
}
function evaluate(source){
  const {paths}=HexBuildRuntime.create(require('../app/paths.js'),{...pack,builds:[source]})
  return paths.evaluate(HEX_DATA,{...Match.blank(),hero:source.hero}).rows.find(r=>r.uid===source.id)
}

test('开局前直接比较艾希的必需装备，参考顺序、实战条件和试算目标保持分开',()=>{
  const first=terms(row('艾希','h22-onhit')),second=terms(row('艾希','h22-volley'))
  assert.deepEqual(first.slice(0,2),[['必需装备','破败王者之刃'],['','无必需强化']])
  assert.deepEqual(second,[['必需装备','残疫、帝国指令'],['','无必需强化']])
  const a=row('艾希','ashe')
  assert.deepEqual(terms(a),[['必需强化','大法师'],['必需装备','残疫'],['试算目标','大法师互刷'],['','实战待核 2 项']])
  assert.deepEqual(pickInfo(a).checks,a.need)
  assert.doesNotMatch(JSON.stringify(terms(a)),/已满足|必然|公理圆弧|无限循环|已购/)
  assert.equal(pickInfo(a).evidence,'社区案例')
})
test('锤石灯笼只要求凛冬之临，叠甲只要求装甲冲击。两者均保留原预选 ID',()=>{
  const a=row('锤石','h412-lantern'),b=row('锤石','thresh')
  assert.deepEqual(terms(a),[['必需装备','凛冬之临'],['','无必需强化']])
  assert.deepEqual(terms(b).slice(0,2),[['必需强化','装甲冲击'],['','无必需装备']])
  for(const r of [a,b])assert.equal(HexDraft.handoff(HEX_DATA,stamp(r),local(r.hero),playing).pathId,r.id)
})
test('必需和额外任选不能混成一组，可替核心、数值要求分别显示',()=>{
  const group=get('索拉卡').rows.find(r=>r.name==='王冠全图祈愿')
  assert.deepEqual(terms(group).slice(0,3),[['必需强化','王冠之重'],
    ['另选其一','纯粹主义者 - 术师 或 尤里卡'],['必需装备','月石再生器']])
  const alt=get('伊泽瑞尔').rows.find(r=>r.name==='法爆精准弹幕')
  assert.deepEqual(terms(alt)[0],['核心可替','珠光护手 或 珠光手镯'])
  const value=get('卡莎').rows.find(r=>r.name==='虚空索敌消耗')
  assert.ok(terms(value).some(([label,name])=>label==='数值要求'&&name.includes('≥ 100')))
})
test('个人路线沿用求值后的双向返还与可替装备，不复用原声明的无效替代',()=>{
  const raw=personal({alt:['终极刷新'],gear:['残疫','帝国指令'],gearChoices:[{item:'残疫',any:['破败王者之刃']}]})
  const r=evaluate(raw)
  assert.deepEqual(raw.alt,['终极刷新'])
  assert.deepEqual(r.alt,[])
  assert.equal(pickInfo(r).evidence,'个人流派')
  assert.deepEqual(terms(r).slice(0,2),[['必需强化','大法师'],['必需装备','（残疫 或 破败王者之刃）、帝国指令']])
  const empty=HexBuildSchema.personal({name:'我的参考',hero:'艾希'},pack,{id:'u-ref',patch:pack.patch}).row
  assert.deepEqual(terms(evaluate(empty)),[['','无必需强化'],['','无必需装备']])
})
test('所有当前玩法的姓名、求值顺序、预选 ID 与实战交接保持对应',t=>{
  const heroes=pack.base.heroes
  let rows=0,legacy=0
  for(const {name} of heroes){
    const view=get(name),before=JSON.stringify(view.rows)
    assert.equal(new Set(view.rows.map(r=>r.id)).size,view.rows.length)
    for(const r of view.rows){
      const choice=r.flow?stamp(r):{hero:name,pathId:r.id,round:23,edition:HexPaths.edition}
      const handoff=HexDraft.handoff(HEX_DATA,choice,local(name),playing)
      assert.equal(handoff.pathId,r.id)
      assert.equal(handoff.name,r.name)
      if(!r.flow){legacy++;continue}
      const {terms,checks,evidence}=pickInfo(r)
      assert.ok(!/待核$/.test(evidence)||r.evidence==='single')
      assert.deepEqual(checks,r.need)
      const details=terms.map(t=>t.value).join('、')
      for(const c of r.checks.filter(c=>c.kind!=='check'))assert.ok(details.includes(c.name),name+' '+r.id+' '+c.name)
      assert.equal(terms.some(t=>t.value==='无必需强化'),!r.checks.some(c=>c.kind==='card'))
      assert.equal(terms.some(t=>t.value==='无必需装备'),!r.checks.some(c=>c.kind==='item'))
      rows++
    }
    assert.equal(JSON.stringify(view.rows),before)
  }
  assert.equal(rows,pack.builds.filter(r=>!['review','invalid'].includes(r.status)).length)
  t.diagnostic(JSON.stringify({version:pack.version,heroes:heroes.length,rows,legacy}))
})
test('同名换轮、换人、离开选人、错模式、错版本和修订变化均不交接',()=>{
  const choice=stamp(row('艾希','ashe')),s=local('艾希')
  for(const f of [{round:24,state:'select',hero:'艾希'},{round:23,state:'select',hero:'锤石'},
    {state:'idle',round:23},{state:'unavailable',round:23},{state:'off'}])assert.equal(HexDraft.belongs(choice,f),false)
  for(const [p,state,client] of [[choice,s,{...playing,round:24}],[choice,local('锤石'),playing],
    [choice,{...s,mode:'CLASSIC'},playing],[{...choice,version:choice.version+1},s,playing],
    [{...choice,revision:999999},s,playing],[{...choice,uid:'other'},s,playing]]){
    const result=HexDraft.handoff(HEX_DATA,p,state,client)
    assert.ok(result.reason)
    assert.equal(result.pathId,undefined)
  }
})
