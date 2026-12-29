'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const {scene,cases,roster}=require('./experience-choice-scenes.cjs')
const X=require('../app/experience-choice.js')
const samples=cases()
const view=k=>X.model(samples[k])
const row=(k,id)=>view(k).rows.find(r=>r.id===id)
const facts=r=>r.requirements.concat(r.conditions).map(t=>[t.label,t.value].filter(Boolean).join(' ')).join(' / ')
test('选择面板支持浏览器和 CommonJS，宿主决定哪些行可选、顺序和主动指定',()=>{
  assert.equal(X,globalThis.HexExperienceChoice)
  assert.equal(typeof X.render,'function')
  assert.equal(X.model(null),null)
  const isolated=vm.createContext({})
  vm.runInContext(fs.readFileSync(require.resolve('../app/experience-choice.js'),'utf8'),isolated)
  for(const input of Object.values(samples)){
    const before=JSON.stringify(input),m=X.model(input)
    assert.equal(JSON.stringify(m),JSON.stringify(isolated.HexExperienceChoice.model(input)))
    assert.equal(JSON.stringify(input),before)
    assert.deepEqual(m.rows.map(r=>r.id),input.rows.map(r=>r.id))
    assert.equal(m.rows.filter(r=>r.active).length,input.rows.some(r=>r.id===input.activeId)?1:0)
    for(const r of m.rows)
      assert.equal(r.action,r.active?'':input.confirm?'journeyChoose':'setPath')
  }
  const {rows,...options}=samples.current
  const ordered=rows.toReversed().map(r=>({...r,eligible:false,fit:true}))
  const result=X.model({...options,rows:ordered})
  assert.deepEqual(result.rows.map(r=>r.id),ordered.map(r=>r.id))
  assert.equal(result.current,'大法师居家办公')
  assert.equal(result.rows.find(r=>r.active).id,'ashe')
})
test('普通、待确认和无法续用三种入口不多出其他操作，当前项不可重复选择',()=>{
  const initial=view('opening')
  assert.equal(initial.scope,'')
  assert.equal(initial.activeId,'')
  assert.ok(initial.rows.every(r=>r.label==='选用'&&r.action==='setPath'))
  const confirm=view('confirm')
  assert.equal(confirm.scope,'仅适用于 26.24 常规海斗')
  assert.ok(confirm.rows.every(r=>r.label==='确认选用'&&r.action==='journeyChoose'))
  const selected=row('current','ashe')
  assert.equal(selected.active,true)
  assert.equal(selected.action,'')
  assert.equal(row('current','h22-volley').label,'改选')
  for(const k of ['stale','removed']){
    const m=view(k)
    assert.equal(m.unavailable,true)
    assert.equal(m.current,'')
    assert.ok(m.rows.every(r=>!r.active))
  }
  assert.equal(view('empty').rows.length,0)
  assert.equal(X.model({rows:[null,{id:''},{id:' '},{}]}).rows.length,0)
})
test('选卡三四列、推断与已选分开，装备、补丁和候选不替人选择',()=>{
  for(const k of ['three','four']){
    const data=row(k,'ashe')
    assert.match(facts(data),/候选未选 大法师/)
    assert.doesNotMatch(facts(data),/已选 大法师/)
    assert.equal(data.active,k==='four')
    assert.deepEqual(view(k).rows.map(r=>r.id),view('opening').rows.map(r=>r.id))
  }
  assert.match(facts(row('inferred','ashe')),/推断待核 大法师/)
  assert.match(facts(row('current','ashe')),/已选 大法师.+已购 残疫/)
  assert.match(facts(row('partial','ashe')),/装备 待核 残疫/)
  assert.doesNotMatch(facts(row('partial','ashe')),/缺 残疫/)
  for(const mode of [false,true]){
    const v=X.model(scene('h22-ashe',{confirm:mode,picked:['大法师'],items:['残疫']}))
    assert.ok(!v.current&&v.rows.every(r=>!r.active))
  }
})
test('无核心、叠甲、多项必需、可替、独立任选和装备升级都保留有效条件',()=>{
  const lantern=facts(row('lantern','h412-lantern'))
  assert.match(lantern,/无需核心强化.+凛冬之临（已购 末日寒冬）/)
  assert.doesNotMatch(lantern,/必需强化|缺 凛冬之临|核心任选/)
  assert.match(facts(row('armor','thresh')),/必需强化 已选 装甲冲击.+无必需装备/)
  assert.match(facts(row('multi','h30-crown-requiem')),/已选 王冠之重.*缺 物理转魔法.*缺 尤里卡/)
  assert.match(facts(row('choice','h16-crown-wish')),/缺 王冠之重.*另选其一 纯粹主义者 - 术师 或 尤里卡/)
  assert.match(facts(row('oneOf','h16-crown-wish')),/缺 王冠之重.*已选 尤里卡/)
  assert.match(facts(row('alternate','h16-wish')),/核心可替 终极刷新 或 终极循环往复（已选 终极循环往复）/)
  assert.match(facts(row('swap','u-test')),/凛冬之临 或 心之钢（已购 心之钢）/)
})
test('基础满足、试算差值、通用估算和理论状态共用上游数值，缺少资料不要求手填',()=>{
  assert.match(facts(row('gap','ashe')),/基础已满足.+R 差 42 秒、E 差 42 秒/)
  assert.match(facts(row('current','ashe')),/基础已满足.+大法师互刷 待核.+实战待核/)
  assert.doesNotMatch(facts(row('current','ashe')),/差 0 秒|理论达标/)
  assert.match(facts(row('theory','ashe')),/双向返还 理论达标/)
  assert.match(facts(row('threshold','h134-twin-sphere')),/怒法碎晶 ≥ 40 当前 25，还差 15/)
  const sparse=row('sparse','lonely')
  assert.equal(sparse.evidence,'依据待核')
  assert.match(facts(sparse),/强化待核.*装备待核/)
  assert.equal(sparse.trade.value,'资料待核')
  for(const v of Object.values(samples))for(const r of X.model(v).rows)assert.doesNotMatch(facts(r),/待填|手填|补录|自动匹配|必定循环/)
})
test('资料口径明确，保留完整风险或退路、个人长名与原始文本',()=>{
  assert.equal(row('opening','ashe').evidence,'社区案例')
  assert.equal(row('opening','h22-volley').evidence,'机制理论')
  assert.equal(row('choice','h16-crown-wish').evidence,'单一案例')
  assert.equal(row('long','u-test').evidence,'个人流派')
  assert.equal(view('long').current,samples.long.rows.find(r=>r.id==='u-test').name)
  assert.equal(view('unsafe').rows[0].id,samples.unsafe.rows[0].id)
  assert.equal(view('unsafe').rows[0].name,samples.unsafe.rows[0].name)
  for(const input of Object.values(samples)){
    const output=X.model(input)
    for(const [i,r] of input.rows.entries()){
      const {label,value}=output.rows[i].trade
      assert.equal(value,(label==='退路'?r.pivot:r.risk)||'资料待核')
    }
  }
})
test('当前库每位英雄按主控选择顺序独立展示。每个候选可直接指定，非当前项可直接改选',t=>{
  const all=roster(),ids=new Set()
  let changes=0
  for(const input of all){
    const m=X.model(input)
    assert.deepEqual(m.rows.map(r=>r.id),input.rows.map(r=>r.id))
    for(const [i,r] of input.rows.entries()){
      ids.add(r.uid)
      const item=m.rows[i]
      assert.equal(item.name,r.name)
      assert.equal(item.action,'setPath')
      assert.ok(item.tip&&item.trade.value)
      assert.notEqual(item.evidence,'依据待核',r.uid)
      const next=X.model({...input,activeId:r.id})
      assert.equal(next.current,r.name)
      assert.equal(next.rows.filter(x=>x.action==='setPath').length,input.rows.length-1)
      changes+=input.rows.length-1
      for(const c of r.checks.filter(c=>['item','card'].includes(c.kind)))
        assert.ok(facts(item).includes(c.name),r.uid+' '+c.name)
    }
  }
  assert.equal(all.length,HEX_LIBRARY.base.heroes.length)
  assert.equal(ids.size,HEX_LIBRARY.builds.filter(r=>!['invalid','review'].includes(r.status)).length)
  t.diagnostic(JSON.stringify({version:HEX_LIBRARY.version,heroes:all.length,options:ids.size,changes}))
})
