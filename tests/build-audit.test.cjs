'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {resolve}=require('node:path')
const drafts=require('../tools/data-audit-coverage.cjs')
const {main,provenance}=require('../tools/build-audit.cjs')
const {compile}=require('../tools/build-catalog.cjs'),P=require('../app/build-package.cjs')
const versions=require('../data/build-revisions.json'),current=require('../data/build-version.json')
const root=resolve(__dirname,'..')
test('冻结原稿只标注基础版本。更新当前清单不能冒充新库已经纳入所有增量',()=>{
  const result=drafts.audit(drafts.readInputs(root))
  assert.equal(result.scope,'drafts')
  assert.equal(result.version,versions.base.version)
  assert.equal(result.asOf,versions.base.updated)
  assert.equal(result.catalogVersion,current.version)
  assert.deepEqual([result.summary.routes,result.summary.citations],[292,585])
  assert.equal(result.summary.hot,52)
  assert.match(result.sha256['data/build-revisions.json'],/^[a-f0-9]{64}$/)
})
test('逐版审计只使用入包路线，逐一匹配重建摘要、版本、引用及来源去重',()=>{
  for(const [at,rows,selectable,refs,origins,trios] of [
    [2026122901,292,290,585,491,240],[2026122902,301,299,663,539,244],[2026122903,306,304,752,608,244],
    [2026122904,359,357,962,681,244],[2026122905,360,358,972,689,244],[2026122906,360,358,1116,804,244]]){
    const result=main(['--at',String(at),'--json']),s=result.summary
    const pack=compile({at})
    assert.equal(result.scope,'compiled')
    assert.equal(result.version,at)
    assert.equal(result.sha256,P.digest(P.encode(pack)))
    assert.deepEqual([s.rows,s.selectable,s.references,s.origins,s.trios],[rows,selectable,refs,origins,trios])
    assert.deepEqual(s.withoutSelectable,[])
    assert.equal(s.hotTag,0)
    assert.equal(s.recentTag,0)
    assert.equal(Object.keys(result.heroes).length,173)
    assert.equal(Object.keys(result.routes).length,rows)
    for(const row of pack.builds){
      const route=result.routes[row.id]
      assert.equal(route.revision,row.revision)
      assert.equal(route.refs.length,row.sources.length)
      assert.equal(route.selectable,!['review','invalid'].includes(row.status))
      assert.ok(result.heroes[row.heroId].ids.includes(row.id))
      assert.ok(route.refs.every((ref,i)=>ref.date===(row.sources[i].date||null)))
    }
  }
})
test('有公告日期不表示有同日社区案例，持有与三件套不合成整套热度',()=>{
  const {summary:s,routes}=main(['--at','2026122903','--json'])
  assert.deepEqual(s.dated,{other:16,officialOnly:85,unknown:205})
  assert.deepEqual(s.heroDates,{other:16,officialOnly:80,unknown:77})
  assert.deepEqual(s.dateBuckets,{'7d':0,'30d':46,'90d':24,older:43,unknown:639})
  assert.equal(s.noDatedNonOfficial.length,157)
  assert.equal(s.oneRoute.length,53)
  assert.deepEqual(s.oneRoute.filter(name=>s.noDatedSource.includes(name)),[])
  assert.equal(routes['h22-ashe'].groups[0][0].held,889094)
  assert.equal(routes['h22-ashe'].trio.games,17961)
  assert.equal(routes['h22-ashe'].dated,'other')
  assert.equal(routes['h8-steel-ap'].selectable,false)
  assert.equal(routes['h85-medic'].selectable,false)
  assert.equal(s.coreRows,91)
  assert.equal(s.allGroupsHaveHoldings,s.coreRows)
})
test('时效窗口按发布日期而非核对日，旧链接与带追踪参数的同源引用可重核',()=>{
  const asOf='2026-12-29'
  const data=[null,0,6,7,29,30,89,90].map((days,i)=>({
    url:'https://lol.qq.com/news/'+(i||1)+'?utm_source='+i+'#anchor',
    checked:asOf,date:days===null?undefined:new Date(Date.parse(asOf)-days*86400000).toISOString().slice(0,10)}))
  const p=provenance(data,asOf)
  assert.equal(p.origins,7)
  assert.equal(p.dated,'officialOnly')
  assert.deepEqual(p.refs.map(v=>v.age),['unknown','7d','7d','30d','30d','90d','90d','older'])
  assert.equal(p.refs[1].sameOriginAs,1)
  assert.equal(provenance([{url:'https://lol.qq.com.example.org/video',date:asOf}],asOf).dated,'other')
  assert.throws(()=>provenance([{...data[0],date:'2026-12-30'}],asOf),/日期/)
  assert.throws(()=>main(['--as-of','2026-02-30']),/核对日/)
  assert.throws(()=>main(['--as-of','2025-12-28']),/核对日/)
  assert.throws(()=>main(['--at','2026122903abc']),/版本/)
  const later=main(['--as-of','2027-06-30','--at','2026122903'])
  assert.equal(later.summary.dateBuckets.older,113)
  assert.equal(later.summary.dateBuckets.unknown,639)
  assert.ok(!Object.hasOwn(later,'routes'))
})

test('第六版英雄至少有一处带日期引用，仍保留无日期行和只见公告的路线',()=>{
  const {summary:s,routes}=main(['--at','2026122906','--as-of','2026-12-29','--json'])
  assert.deepEqual(s.dated,{other:143,officialOnly:98,unknown:119})
  assert.deepEqual(s.heroDates,{other:108,officialOnly:65,unknown:0})
  assert.deepEqual(s.dateBuckets,{'7d':13,'30d':97,'90d':93,older:109,unknown:804})
  assert.deepEqual(s.noDatedSource,[])
  assert.equal(s.noDatedNonOfficial.length,65)
  assert.equal(s.links,811)
  assert.equal(routes['h23-rage-bolts'].dated,'other')
  assert.equal(routes['h23-rage-bolts'].refs[0].date,null)
  assert.equal(routes['h23-hydra-quest'].dated,'officialOnly')
  assert.equal(routes['h85-spark-weave'].dated,'officialOnly')
  assert.equal(routes['h85-spark-weave'].status,'single')
})
