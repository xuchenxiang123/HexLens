'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {pack}=require('./agent-fixture.cjs')
const {personal}=require('../app/build-schema.js')
const {simulate,timeline,fromClip}=require('../app/agent-research.js')
const cap={requested:true,approved:true,ready:true,online:true,search:true,remaining:1,outcome:'ok'}
const query={hero:'寒冰',card:'大法师'}
test('按能力逐项退回本地，成功同样是零请求的模拟，不接收密钥或原始媒体',()=>{
  const baseline=simulate(pack,query)
  assert.equal(baseline.mode,'local')
  assert.equal(baseline.local.rows[0].uid,'h22-ashe')
  for(const [field,value,match] of [['requested',false,/本地/],['approved',false,/授权/],['ready',false,/密钥/],
    ['online',false,/离线/],['search',false,/搜索/],['remaining',0,/预算/],['remaining',NaN,/预算/],
    ['outcome','timeout',/未自动重试/],['outcome','quota',/额度/],['outcome','unknown',/未获得/]]){
    const result=simulate(pack,query,{...cap,[field]:value})
    assert.equal(result.mode,'local')
    assert.match(result.reason,match)
    assert.equal(result.requests,0)
    assert.deepEqual(result.local,baseline.local)
  }
  const success=simulate(pack,query,cap)
  assert.equal(success.mode,'simulation')
  assert.equal(success.requests,0)
  assert.match(success.reason,/未联网/)
  for(const field of ['key','cookie','video','history','fetch'])assert.throws(()=>simulate(pack,query,{[field]:'禁用'}))
})
const example=()=>({duration:60,coverage:[[35,48],[3,9],[0,6],[9,12],[35,48]],entries:[
  {kind:'subtitle',start:3,end:12,text:'想玩寒冰，核心大法师，必出残疫'},
  {kind:'subtitle',start:10,end:36,text:'跨越跳过的片段'},
  {kind:'frame',start:12,text:'位置未覆盖'},
  {kind:'note',start:28.25,text:'锤石，核心装甲冲击，待核：是否为同一张卡'},
  {kind:'frame',start:35,text:'艾希，必出残疫，反例：该装备已经出售'}
]})
test('重叠、回放与相邻区间合并，跳转和暂停留下空档，人工时间点不增加覆盖率',()=>{
  const sample=example(),before=structuredClone(sample)
  const result=timeline(sample)
  assert.deepEqual(sample,before)
  assert.deepEqual(result.covered,[[0,12],[35,48]])
  assert.deepEqual(result.gaps,[[12,35],[48,60]])
  assert.equal(result.coveredSeconds,25)
  assert.deepEqual(result.clips.map(c=>c.coverage),['covered','gap','gap','manual','covered'])
  assert.deepEqual(timeline({...sample,coverage:[]}).gaps,[[0,60]])
  assert.deepEqual(timeline({...sample,coverage:[[0,60]]}).gaps,[])
})
test('只把选中片段交给已有草稿，时间、字幕、反例和人工标注均可追踪，不传其他字幕',()=>{
  const sample=example(),options={id:'u-clip',personal,source:{title:'合成测试',patch:pack.patch,url:'https://example.org/video'}}
  const editor=fromClip(sample,0,pack,options),shown=editor.preview()
  assert.equal(shown.row.hero,'艾希')
  assert.deepEqual(shown.row.core,['大法师'])
  assert.equal(shown.notes.source.claim,sample.entries[0].text)
  assert.equal(shown.notes.source.start,3)
  assert.equal(shown.notes.source.end,12)
  assert.equal(shown.notes.source.verification,'unverified')
  assert.doesNotMatch(JSON.stringify(shown),/已经出售|跳过|锤石/)
  for(const index of [1,2,-1,0.5,5])assert.throws(()=>fromClip(sample,index,pack,options),/覆盖/)
  const manual=fromClip(sample,3,pack,options).preview()
  assert.equal(manual.notes.source.end,null)
  assert.equal(manual.notes.source.start,28.25)
  assert.match(manual.notes.source.note,/手动笔记/)
  const frame=fromClip(sample,4,pack,options).preview()
  assert.match(frame.notes.source.note,/人工画面标注/)
  assert.equal(frame.notes.disputes.length,1)
  assert.throws(()=>fromClip(sample,0,pack,{...options,source:{claim:'伪造'}}),/字段/)
})
test('时间线拒绝越界、缺失时间、可执行文字、超量输入和意外媒体载荷',()=>{
  for(const extra of [{duration:NaN},{coverage:[[0,61]]},{coverage:[[-1,4]]},{coverage:[[4,4]]},
    {entries:[{kind:'subtitle',start:1,text:'没有终点'}]},{entries:[{kind:'frame',start:1,text:'<script>'}]},
    {entries:Array(513).fill({})},{entries:[{kind:'note',start:0,text:'笔记',image:'禁用'}]},{audio:'禁用'}])
    assert.throws(()=>timeline({...example(),...extra}))
})
