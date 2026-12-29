'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {pack}=require('./agent-fixture.cjs')
const {personal}=require('../app/build-schema.js')
const draft=require('../app/agent-draft.js'),preview=require('../app/experience-draft.js')
const X=require('../app/experience-paths.js')
const source={kind:'video',title:'双向返还演示',author:'样例作者',url:'https://example.org/fragment',
  start:0,end:18.5,patch:'16.24',counter:'也可能返给其他技能',checked:'2026-12-29'}
const options={id:'u-hello',personal,source}
const idea='想玩寒冰居家办公，必需强化大法师，替代灵巧，必出残疫。技能槽 E、R，待核：实际等级与急速'
test('预览沿用主控实际必需卡，原声明与差异保留，可选试算仍允许替代',()=>{
  const editor=draft.create(idea,pack,{...options,compareUid:'h22-ashe'})
  editor.raw.calculators=[{kind:'archmage',goal:'mutual'}]
  const shown=editor.preview(),before=JSON.stringify(shown)
  const m=preview.model(shown)
  assert.deepEqual(m.conditions[0],['必需强化','大法师'])
  assert.ok(m.conditions.some(([k,v])=>k==='必需试算'&&v.includes('双向返还')))
  assert.ok(m.alerts.some(n=>n.includes('灵巧')))
  assert.ok(m.changes.some(([k,,v])=>k==='可替强化'&&v==='灵巧'))
  assert.ok(!m.conditions.some(([,v])=>v.includes('灵巧')))
  assert.equal(JSON.stringify(shown),before)
  const rt=HexBuildRuntime.create(HexPaths,{...pack,builds:[shown.row]})
  const active=rt.paths.evaluate(HEX_DATA,{...Match.blank(),hero:'艾希',pathId:shown.row.id}).active
  assert.equal(X.brief(active,{scene:'start'}).status,'必需 大法师')
  editor.raw.calculators=[{kind:'archmage'}]
  const optional=preview.model(editor.preview())
  assert.deepEqual(optional.conditions[0],['核心可替','大法师 或 灵巧'])
  assert.ok(optional.conditions.some(([k])=>k==='参考试算'))
  assert.throws(()=>editor.confirm(shown,{approved:true,pack}),/重新预览/)
})
test('分组、正负方向、零值上限、替代装备与顺序不互换，数据缺失保留未知',()=>{
  const editor=draft.create('英雄索拉卡，必拿王冠之重，任选纯粹主义者 - 术师或尤里卡，必买月石再生器，先出月石再生器，再出黎明核心，手动核对面板',pack,{id:'u-test',personal})
  editor.raw.gearChoices=[{item:'月石再生器',any:['帝国指令']}]
  editor.raw.conditions=[{key:'layers',label:'层数',integer:true,op:'atLeast',target:3,max:9},
    {key:'delay',label:'间隔',op:'atMost',target:0,max:0}]
  const m=preview.model(editor.preview())
  assert.deepEqual(m.conditions,[
    ['必需强化','王冠之重'],['另选其一','纯粹主义者 - 术师 或 尤里卡'],
    ['必需装备','月石再生器 或 帝国指令'],['手动核对','面板'],
    ['数值条件','层数 ≥ 3 · 整数 · 输入上限 9'],['数值条件','间隔 ≤ 0 · 输入上限 0'],
    ['参考顺序','月石再生器 → 黎明核心']])
  assert.ok(m.notes.some(([k,v])=>k==='发布日期'&&v==='未知'))
  assert.deepEqual(m.legacy,[])
  assert.ok(m.alerts.some(n=>n.includes('来源')))
})
test('未知片段、时间点、反例、旧档只作附注，不能声明新局完成',()=>{
  const old=HexPaths.evaluate(HEX_DATA,{...Match.blank(),hero:'艾希',pathId:'ashe',legacyBuilds:true}).active
  const editor=draft.create(idea+'。反例：并非每次返还。待辨认道具',pack,options)
  const shown=editor.preview()
  const m=preview.model(shown,{legacy:old})
  assert.ok(m.legacy.some(([k])=>k==='核心任选'))
  assert.deepEqual(old.gear,[])
  assert.ok(!m.legacy.some(([k])=>k==='装备示例'))
  const ult=HexPaths.evaluate(HEX_DATA,{...Match.blank(),hero:'艾希',pathId:'ult',legacyBuilds:true}).active
  assert.deepEqual(preview.model(shown,{legacy:ult}).legacy.find(([k])=>k==='装备示例'),['装备示例','公理圆弧、残疫'])
  assert.deepEqual(preview.model(shown,{legacy:{...old,hero:'锤石'}}).legacy,[])
  assert.deepEqual(preview.model(shown,{legacy:{...old,flow:true}}).legacy,[])
  assert.ok(m.notes.some(([k,v])=>k==='时间点'&&v==='0 秒 至 18.5 秒'))
  assert.ok(m.notes.some(([k,v])=>k==='待验证'&&v.includes('并非每次')))
  assert.ok(m.notes.some(([k,v])=>k==='未识别'&&v==='待辨认道具'))
  assert.ok(m.notes.some(([k,v])=>k==='反例'&&v===source.counter))
  assert.doesNotMatch(JSON.stringify(m.conditions),/反例|并非|道具|example|已满足|理论达标/)
  editor.cancel()
  assert.throws(()=>editor.confirm(shown,{approved:true,pack}),/重新预览/)
})
test('无核心的灯笼、来源缺失的个人思路和错误输入分别保留原边界',()=>{
  const shown=draft.create('英雄锤石，名称：灯笼接应，必出凛冬之临，备选兰顿之兆',pack,{personal,id:'u-light'}).preview()
  assert.deepEqual(preview.model(shown).conditions,[['强化','无需核心强化'],['必需装备','凛冬之临'],['参考备选','兰顿之兆']])
  const legacy=HexPaths.evaluate(HEX_DATA,{...Match.blank(),hero:'锤石',pathId:'thresh',legacyBuilds:true}).active
  assert.deepEqual(preview.model(shown,{legacy}).legacy.find(([k])=>k==='装备示例'),['装备示例','兰顿之兆、荆棘之甲、千变者贾修'])
  assert.equal(preview,globalThis.HexExperienceDraft)
  assert.deepEqual(Object.keys(preview),['model','render'])
  assert.throws(()=>preview.model(null),/请先/)
  assert.throws(()=>preview.model({...shown,row:{...shown.row,status:'verified'}}),/请先/)
  assert.throws(()=>draft.create(idea,pack,{...options,source:{patch:'16.23'}}).preview(),/补丁/)
})

test('多组选项逐组显示，已填写的时长边界和数值核对与参考试算分开',()=>{
  const editor=draft.create('英雄艾希，必需强化大法师，任选循环往复或灵巧，任选终极刷新或终极循环往复，技能槽E、R',pack,options)
  editor.raw.calculators=[{kind:'charge',slot:'E',goal:'maxTime',seconds:18.5},{kind:'cooldown',slot:'R'}]
  const m=preview.model(editor.preview())
  assert.deepEqual(m.conditions.slice(0,3),[
    ['必需强化','大法师'],['第 1 组选一','循环往复 或 灵巧'],['第 2 组选一','终极刷新 或 终极循环往复']])
  assert.ok(m.conditions.some(([k,v])=>k==='必需试算'&&v==='E · 技能充能 · ≤ 18.5 秒'))
  assert.ok(m.conditions.some(([k,v])=>k==='参考试算'&&v==='R · 技能冷却'))
  assert.ok(m.changes.some(([k,,v])=>k==='试算'&&v.includes('仅参考')))
})
