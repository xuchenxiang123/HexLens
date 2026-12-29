'use strict'
// 只改隔离包内的模拟数值和备注。以第六个冻结版的手工预期核对升级方向和影响范围。
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const C=require('../tools/build-catalog.cjs'),M=require('../tools/build-maintain.cjs')
const P=require('../app/build-package.cjs'),B=require('../app/build-match.js')
const {create}=require('../app/build-store.cjs'),{checked,revise}=require('./build-samples.cjs')
const source=C.compile({at:2026122906}),hash=P.fingerprint(source)
const keys=[['item:3119','item:3121',7],['item:3004','item:3042',9],
  ['item:3003','item:3040',14],['item:2526','item:2530',14]]
function example(){
  const p=structuredClone(source)
  p.version+=2
  p.baseVersion='16.24.1-2'
  return p
}
const winter=()=>{
  const p=example()
  p.base.balance.push({key:'item:3121',note:'演练升级装备平衡变更'})
  return p
}
const using=(rows,id)=>rows.filter(r=>r.dependencies.includes(id))
test('只改成品的属性或说明，四种原装都需逐条复核，不能把原装写入机制变更',()=>{
  const union=new Set()
  for(const [from,to,count] of keys){
    const p=example()
    p.base.items.find(i=>'item:'+i.id===to).stats.push('演练属性')
    const rows=using(p.builds,from)
    assert.equal(rows.length,count)
    assert.equal(using(p.builds,to).length,0)
    const expected=Object.fromEntries(rows.map(r=>[r.id,[to]]))
    const d=P.compare(source,p)
    assert.deepEqual(d.changed,[to])
    assert.deepEqual(d.upgradeLinks,{[from]:[to]})
    assert.deepEqual(d.affected,expected)
    assert.deepEqual(P.compare(p,source).affected,expected)
    assert.throws(()=>P.upgrade(source,p),/缺少对应版本/)
    for(const r of rows){revise(r,p);union.add(r.id)}
    assert.deepEqual(P.upgrade(source,P.decode(P.encode(p),source,HEX_DATA)).affected,expected)
  }
  assert.equal(union.size,41)
  assert.equal(hash,P.fingerprint(source))
})
test('更换关系同时核对两个端点，直接与间接去重，同名可能成品不静默丢弃',()=>{
  const p=winter()
  p.base.upgrades['凛冬之临']='魔切'
  p.base.balance.push({key:'item:3042',note:'演练说明'})
  const d=P.compare(source,p)
  assert.deepEqual(d.upgradeLinks['item:3119'],['item:3042','item:3121'])
  assert.deepEqual(d.affected['h412-lantern'],['item:3119','item:3042','item:3121'])
  assert.equal(d.affected['h22-ashe'],undefined)
  assert.deepEqual(B.relatedKeys(['item:3119','item:3042'],d.upgradeLinks),['item:3119','item:3042','item:3121'])
  assert.deepEqual(B.relatedKeys(['item:3121'],d.upgradeLinks),['item:3121'])
  const b=example().base
  b.upgrades['凛冬之临']='卡莉丝塔的黑色长矛'
  assert.deepEqual(B.upgradeLinks(b,b)['item:3119'],['item:3599','item:3600'])
  const only=example()
  only.base.balance.push({key:'item:3119',note:'演练修改原装'})
  assert.equal(Object.hasOwn(P.compare(source,only),'upgradeLinks'),false)
})
test('跨版新增的玩法依赖变化成品时，不能拿中间版历史代替当前复核',()=>{
  const p=winter()
  for(const r of using(p.builds,'item:3119'))revise(r,p)
  const extra=structuredClone(p.builds.find(r=>r.id==='h412-lantern'))
  extra.id='h412-winter'
  extra.name='冬季试算'
  extra.history=[extra.history.at(-1)]
  extra.history[0].version=--extra.revision
  p.builds.push(extra)
  assert.throws(()=>P.upgrade(source,p),/h412-winter 条目或依赖已变/)
  revise(extra,p)
  assert.deepEqual(P.upgrade(source,P.decode(P.encode(p),source,HEX_DATA)).added,['h412-winter'])
})
test('维护工具拦下漏复核，核准待用、重启和回退只传有关的公开机制键',async t=>{
  const p=winter(),plan={from:source.version,version:p.version,updated:p.updated,baseVersion:p.baseVersion,
    base:{balance:p.base.balance},changes:{}}
  const make=()=>M.build(source,plan,C.prepare,HEX_DATA)
  const rows=using(source.builds,'item:3119')
  assert.throws(make,e=>rows.every(r=>e.message.includes(r.id)))
  for(const r of rows)plan.changes[r.id]={revision:r.revision,reason:'演练复核升级装备',checked:p.updated}
  const {pack,diff}=make()
  assert.deepEqual(diff.changed,['item:3121'])
  assert.deepEqual(Object.keys(diff.affected).sort(),rows.map(r=>r.id).sort())
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hexlens-upgrade-items-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const open=()=>create(dir,source,HEX_DATA),store=open()
  const expected={from:source.version,to:p.version,changed:['item:3121'],upgradeLinks:{'item:3119':['item:3121']}}
  await assert.rejects(checked(store,p),/缺少对应版本/)
  assert.equal((await store.run('read')).version,source.version)
  assert.equal((await store.run('stage',await checked(store,pack))).comparison,null)
  await store.run('automatic',{enabled:true})
  assert.deepEqual((await open().run('read')).comparison,expected)
  const reopened=open()
  assert.deepEqual((await reopened.run('read')).comparison,expected)
  assert.deepEqual((await reopened.run('rollback')).comparison,{...expected,from:expected.to,to:expected.from})
  assert.equal((await open().run('read')).comparison,null)
  assert.equal(hash,P.fingerprint(source))
})
