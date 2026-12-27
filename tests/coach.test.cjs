'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
require('../app/data.js')
const Engine=require('../app/engine.js')
require('../app/session.js')
require('../app/coach.js')
const {HexCoach,Match,HEX_DATA}=globalThis
const analyze=s=>Engine.analyze(HEX_DATA,s)
const observe=(coach,s,context)=>coach.observe(s,analyze(s),context)
const team=()=>({...Match.demo(),items:[],picked:[],candidates:[],source:'手动局'})
const idle={event:'',focus:''},start={event:'start',focus:'team'}
const offer={event:'offer',focus:'cards'},equipment=change=>({event:'equipment',focus:'gear',change})

test('单独选英雄或补录阵容不触发开局，实战支持非满编；满编后换人触发阵容解读',()=>{
  const c=HexCoach.create(),s=Match.blank()
  assert.deepEqual(observe(c,s),idle)
  Match.choose(s,'blue',0,'亚索')
  assert.deepEqual(observe(c,s),idle)
  s.blue=team().blue
  assert.deepEqual(observe(c,s),idle)
  s.red=team().red
  assert.deepEqual(observe(c,s),start)
  assert.deepEqual(observe(c,s),idle)
  Match.choose(s,'red',1,'伊泽瑞尔')
  assert.deepEqual(observe(c,s),{event:'team',focus:'team'})
  c.reset()
  const live={...Match.blank(),source:'本机对局'}
  Match.choose(live,'blue',0,'亚索')
  assert.deepEqual(observe(c,live),start)
  assert.deepEqual(observe(c,live),idle)
})

test('只有本轮完整候选才触发选卡，忽略参考榜、残缺识别、重复牌和已选牌',()=>{
  const c=HexCoach.create(),s=team()
  assert.equal(analyze(s).cards.length,3)
  assert.deepEqual(observe(c,s),start)
  for(const group of [[],['灵巧'],['灵巧','巨人杀手'],['灵巧','','巨人杀手'],['灵巧','灵巧','巨人杀手']]){
    s.candidates=group
    assert.deepEqual(observe(c,s),idle)
  }
  s.candidates=Match.demo().candidates
  assert.deepEqual(observe(c,s,{partial:true}),idle)
  assert.deepEqual(observe(c,s),offer)
  assert.deepEqual(observe(c,s),idle)
  s.candidates[1]='灵巧'
  assert.deepEqual(observe(c,s),offer)
  s.candidates.push('秘术冲拳')
  assert.deepEqual(observe(c,s),offer)
  Match.pick(s,'灵巧',analyze(s))
  assert.deepEqual(observe(c,s),{event:'pick',focus:'gear'})
  s.candidates=['灵巧','巨人杀手','秘术冲拳']
  assert.deepEqual(observe(c,s),idle)
})

test('首帧完整候选优先，区分复盘入口、重复渲染、推断确认和撤销',()=>{
  const c=HexCoach.create(),s=Match.demo()
  assert.deepEqual(observe(c,s),offer)
  Match.pick(s,'巨人杀手',analyze(s))
  s.rounds[0].inferred=true
  assert.deepEqual(observe(c,s),{event:'pick',focus:'gear'})
  assert.deepEqual(observe(c,s,{review:true}),{event:'review',focus:'review'})
  s.rounds[0].inferred=false
  assert.deepEqual(observe(c,s,{review:true}),idle)
  assert.deepEqual(observe(c,s),idle)
  assert.deepEqual(observe(c,s,{review:true}),{event:'review',focus:'review'})
  s.rounds=[];s.picked=[]
  assert.deepEqual(observe(c,s),idle)
  assert.deepEqual(observe(c,s,{review:true}),idle)
})

test('普通轮询、玩家行和背包重排既不产生事件，也不改变缓存键',()=>{
  const c=HexCoach.create(),s=team()
  s.red[2].items=['狂徒铠甲','饮血剑']
  s.items=['破败王者之刃','水银之靴']
  const input=structuredClone(s)
  assert.deepEqual(observe(c,s),start)
  const first=c.key(s,analyze(s))
  assert.deepEqual(s,input)
  s.time+=180;s.blue[0].k++;s.red[2].d++;s.blue[1].a++;s.red[2].cs++
  s.red[2].items.reverse()
  s.items.reverse()
  s.red.reverse()
  ;[s.blue[1],s.blue[2]]=[s.blue[2],s.blue[1]]
  assert.deepEqual(observe(c,s),idle)
  assert.equal(c.key(s,analyze(s)),first)
})

test('自身装备、队友重伤、敌方关键成装或引起对策变化的装备才触发装备分析',()=>{
  const c=HexCoach.create(),s=team()
  Match.choose(s,'red',2,'凯特琳')
  assert.deepEqual(observe(c,s),start)
  s.items.push('无尽之刃')
  assert.deepEqual(observe(c,s),equipment('你新增无尽之刃'))
  s.blue[2].items=['红水晶']
  assert.deepEqual(observe(c,s),idle)
  s.blue[2].items.push('莫雷洛秘典')
  assert.deepEqual(observe(c,s),equipment('队友阿狸新增莫雷洛秘典'))
  s.red[1].items=['长剑']
  assert.deepEqual(observe(c,s),idle)
  s.red[1].items=['心之钢']
  assert.deepEqual(observe(c,s),equipment('对手蕾欧娜新增心之钢，对手蕾欧娜移除长剑'))
  s.red[1].items=[]
  assert.deepEqual(observe(c,s),idle)
  s.red[1].items=['布甲']
  assert.deepEqual(observe(c,s),idle)
  s.red[2].items=['布甲']
  const result=analyze(s)
  assert.equal(result.counters[0].name,'多米尼克领主的致意')
  assert.deepEqual(c.observe(s,result),equipment('对手凯特琳新增布甲'))
  s.preferences={counters:false}
  assert.deepEqual(observe(c,s),idle)
})

test('装备事件按英雄汇总同帧变动，优先自己的清单，过滤无关变动且不会重复提示',()=>{
  const c=HexCoach.create(),s=team()
  s.items=['水银之靴']
  s.blue[0].items=[...s.items]
  s.blue[2].items=['莫雷洛秘典']
  s.red[0].items=['振奋盔甲']
  assert.deepEqual(observe(c,s),start)
  s.items.splice(0,1,'破败王者之刃')
  s.blue[2].items=['无用大棒']
  s.red[0].items.push('狂徒铠甲')
  s.red[1].items=['红水晶']
  s.red.reverse()
  const change='你新增破败王者之刃，你移除水银之靴，队友阿狸移除莫雷洛秘典，对手蒙多医生新增狂徒铠甲'
  assert.deepEqual(observe(c,s),equipment(change))
  assert.deepEqual(observe(c,s),idle)
  s.blue[0].items=[...s.items]
  assert.deepEqual(observe(c,s),idle)
  c.reset()
  assert.deepEqual(observe(c,s),start)
})

test('缓存区分模型、主题、问题、装备、偏好、分段、实际和留存候选以及每轮选择依据',()=>{
  const c=HexCoach.create(),s=Match.demo()
  const context={focus:'cards',provider:'ollama',model:'qwen3:8b',question:'比较本轮'}
  const key=(state=s,opts=context)=>c.key(state,analyze(state),opts)
  const first=key()
  const recent={candidates:[...s.candidates],cards:analyze(s).cards,time:445}
  for(const changed of [{focus:'team'},{provider:'openai'},{model:'other'},{question:'针对出装'},{partial:true},{recent}]){
    assert.notEqual(key(s,{...context,...changed}),first)
  }
  for(const changed of [{showId:'maestro'},{band:'high'},{preferences:{style:'defense'}},{items:['水银之靴']},
    {preferences:{priority:['毁坏仪式']}},{candidates:[...s.candidates].reverse()}]){
    assert.notEqual(key({...s,...changed}),first)
  }
  s.candidates=[]
  const recentKey=key(s,{...context,recent})
  recent.time+=10
  assert.equal(key(s,{...context,recent}),recentKey)
  assert.notEqual(key(),recentKey)
  recent.cards[0].score++
  assert.notEqual(key(s,{...context,recent}),recentKey)
  s.candidates=Match.demo().candidates
  Match.pick(s,'巨人杀手',analyze(s))
  const selected=key()
  s.rounds[0].inferred=true
  assert.notEqual(key(),selected)
  const inferred=key()
  s.rounds[0].options[1].score++
  assert.notEqual(key(),inferred)
})

test('自动请求按本局去重和限次，失败和取消也计次，手动答案复用，切局重置',()=>{
  const c=HexCoach.create()
  for(const limit of [undefined,0,-1,NaN,Infinity,1.2,'3'])assert.equal(c.reserve('a',limit),false)
  assert.equal(c.used(),0)
  c.set('manual','本局已有回复')
  assert.equal(c.reserve('manual',2),false)
  assert.equal(c.get('manual'),'本局已有回复')
  assert.equal(c.reserve('failed',2),true)
  assert.equal(c.reserve('failed',2),false)
  assert.equal(c.used(),1)
  assert.equal(c.reserve('done',2),true)
  c.set('done','已返回')
  assert.equal(c.used(),2)
  assert.equal(c.reserve('next',2),false)
  for(let i=0;i<40;i++)c.set('manual'+i,'回复')
  assert.equal(c.get('done'),'')
  assert.equal(c.reserve('done',3),false)
  c.reset()
  assert.equal(c.get('manual39'),'')
  assert.equal(c.used(),0)
  assert.equal(c.reserve('failed',2),true)
})
