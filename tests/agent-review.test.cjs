'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {ashe,view}=require('./agent-fixture.cjs')
const {summarize}=require('../app/agent-review.js')
const allowed={approved:true}
const saved=(index,extra={})=>({index,view:view({...ashe(),...extra})})
const ready={picked:['大法师'],items:['残疫'],buildInputs:{'h22-ashe':{check0:true,check1:true,rankE:4,rankR:3,hasteE:234,hasteR:234}}}
test('没有授权不读取样本，只接受本批序号与求值视图，不输出历史、昵称、备注或链接',()=>{
  let reads=0
  const item={index:1,get view(){reads++;return view(ashe())}}
  for(const approved of [undefined,null,0,1,'true',false])assert.throws(()=>summarize([item],{approved}),/授权/)
  assert.equal(reads,0)
  assert.throws(()=>summarize([{index:0,state:{}}],allowed),/求值/)
  assert.throws(()=>summarize(Array(13).fill(item),allowed),/12/)
  const sample=saved(0)
  sample.view.active.name='测试备注'
  sample.view.active.author='测试昵称'
  assert.doesNotMatch(JSON.stringify(summarize([sample],allowed)),/测试|https?:|sources|大法师|index/)
})
test('以快照为单位去重，缺口、未知、冲突可并存，理论门槛与实际选择独立',()=>{
  const good=saved(0,ready)
  const pending=saved(1,{picked:['大法师','回归基本功'],rounds:[{name:'大法师',inferred:true}]})
  const samples=[good,pending,saved(2),good]
  const summary=summarize(samples,allowed)
  assert.deepEqual([summary.selected,summary.unique,summary.duplicates,summary.unavailable],[4,3,1,0])
  const [group]=summary.groups
  assert.equal(group.snapshots,3)
  assert.equal(group.complete,1)
  assert.equal(group.baseComplete,1)
  assert.equal(group.unknown,2)
  assert.equal(group.missing,2)
  assert.equal(group.conflict,1)
  assert.equal(group.pending,1)
  assert.deepEqual(group.theoretical,{none:0,met:1,missing:0,unknown:2})
  assert.match(summary.explanation,/不能推断/)
  assert.throws(()=>summarize([good,saved(0)],allowed),/不同结果/)
})
test('不同关注、数据包和个人修订各自统计，旧档与无关注不按本版补算',()=>{
  const newer=saved(1)
  newer.view.version++
  const custom=(index,revision)=>{
    const x=saved(index)
    Object.assign(x.view.active,{uid:'u-test',revision})
    return x
  }
  const result=summarize([saved(0),newer,saved(2,{pathId:'h22-volley'}),custom(3,1),custom(4,2),
    saved(5,{legacyBuilds:true}),saved(6,{pathId:''}),{index:7,view:null},custom(8,undefined)],allowed)
  assert.equal(result.groups.length,5)
  assert.equal(result.unavailable,4)
  assert.ok(result.groups.every(g=>g.snapshots===1))
})
test('原行判断优先，摘要外的缺口不会遗漏，没有硬条件不会被称为达标',()=>{
  const sample=saved(0)
  const r=sample.view.active
  r.checks=[...Array(32).fill({kind:'check',state:'met'}),{kind:'check',state:'missing'}]
  r.complete=false
  const [group]=summarize([sample],allowed).groups
  assert.equal(group.missing,1)
  assert.equal(group.complete,0)
  r.checks=[]
  r.theoretical='none'
  const [none]=summarize([sample],allowed).groups
  assert.equal(none.noChecks,1)
  assert.equal(none.complete,0)
})
