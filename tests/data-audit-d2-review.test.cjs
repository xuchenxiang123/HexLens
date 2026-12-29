'use strict'
const test=require('node:test'), assert=require('node:assert/strict'),path=require('node:path')
const {readInputs}=require('../tools/data-audit-coverage.cjs')
const {review,project}=require('../tools/data-audit-d2-review.cjs')
const first=require('../data/revisions/D2-050.json')
const input=readInputs(path.resolve(__dirname,'..'))
const copy=()=>JSON.parse(JSON.stringify(first))
test('先读 D1 再叠增量，不改原稿或基线样本',()=>{
  const before=JSON.stringify(input.rows)
  const r=review(input,first,50)
  assert.equal(r.selected.length,38)
  assert.equal(r.original.baseline,38)
  assert.equal(r.result.length,3)
  const u=r.result.find(row=>row.uid==='h6-purge-medic')
  assert.equal(u.status,'community')
  assert.equal(u.sample,null)
  assert.deepEqual(u.sparse,[])
  assert.equal(JSON.stringify(input.rows),before)
})
test('批次边界、重复 ID 和越界字段有诊断',()=>{
  assert.throws(()=>review(input,first,100),/分组/)
  const r=copy()
  r.additions[0].id='purge-ring'
  assert.throws(()=>review(input,r,50),/重复/)
  const t=copy()
  t.changes['h15-ricochet'].core=[]
  assert.throws(()=>review(input,t,50),/字段/)
  assert.throws(()=>project({}, {checked:'2026-02-30',reason:'核对'}),/日期/)
})
test('同帖转载、虚构实测、未知卡和来源日期冲突不进入审计结果',()=>{
  for(const [change,error] of [
    [r=>{r.sources[1].url=r.sources[0].url+'?utm_source=test'},/同一原帖/],
    [r=>{r.status='verified'},/实测/],
    [r=>{r.core=['不存在的强化']},/未识别/],
    [r=>{r.sources[0].date='2027-12-21'},/日期/]
  ]){
    const d=copy()
    change(d.additions[0])
    assert.throws(()=>review(input,d,50),error)
  }
})
test('单卡缺记录只报告稀疏，不当作零或确认不可选',()=>{
  const d=copy()
  d.additions[0].side=['升级：花晓之剑']
  const r=review(input,d,50).result.at(-1)
  assert.deepEqual(r.sparse,['升级：花晓之剑'])
  assert.equal(r.cards[0].held,null)
})
