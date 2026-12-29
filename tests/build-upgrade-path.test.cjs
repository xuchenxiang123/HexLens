'use strict'
// 所有导入与损坏样例都在临时目录，两个已冻结的真实资料版本用来验证跨版历史。
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const C=require('../tools/build-catalog.cjs'),P=require('../app/build-package.cjs')
const {create}=require('../app/build-store.cjs'),{change,checked,revise}=require('./build-samples.cjs')
const first=C.compile({at:2026122901}),second=C.compile({at:2026122902})
const third=C.compile({at:2026122903}),item=(pack,id)=>pack.builds.find(b=>b.id===id)
async function local(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hexlens-package-upgrade-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  return {dir,open:(bundle=first)=>create(dir,bundle,HEX_DATA)}
}
const install=async(store,pack)=>store.run('apply',await checked(store,pack))
test('跨过仅资料更新的一版，新增与修改保留实际核对版本，重启可回到实际安装的旧版',async t=>{
  const {open}=await local(t),store=open()
  const diff=P.upgrade(first,third)
  assert.equal(diff.added.length,14)
  assert.equal(diff.modified.length,40)
  assert.equal(item(third,P.upgrade(first,second).added[0]).revision,second.version)
  const result=await install(store,third)
  assert.equal(result.version,third.version)
  assert.equal(result.previousVersion,first.version)
  const reopened=open()
  assert.equal((await reopened.run('read')).previousVersion,first.version)
  assert.equal((await reopened.run('rollback')).version,first.version)
  assert.equal((await open().run('read')).previousVersion,null)
})
test('跨版不接受回填旧行、篡改历史、日期倒置、缺漏复核或回填旧 ID',()=>{
  const id=P.upgrade(first,second).modified[0]
  for(const mutate of [
    r=>{r.history[0].note='改写首轮记录'},
    r=>{r.history.at(-1).date='2026-12-28'},
    r=>{r.history.pop();r.revision=r.history.at(-1).version},
    r=>{r.checked='2026-12-28'},
    r=>{r.revision=third.version+1;r.history.at(-1).version=r.revision}
  ]){
    const broken=structuredClone(third)
    mutate(item(broken,id))
    assert.throws(()=>P.upgrade(first,broken),/复核/)
  }
  const added=structuredClone(third),r=item(added,P.upgrade(first,third).added[0])
  r.history[0].version=r.revision=first.version
  assert.throws(()=>P.upgrade(first,added),/复核/)
  const old=structuredClone(third)
  item(old,id).summary='试图继续沿用第二版修订'
  assert.throws(()=>P.upgrade(second,old),/复核/)
})
test('跨版时依赖变动仍须目标版复核，同批无关资料不需伪造新核对日',()=>{
  const m=change(first)
  revise(item(m,'h22-volley'),m)
  const end=change(m)
  end.base.heroes.find(h=>h.id===22).spells.W.modeCooldown[4]++
  end.baseVersion='16.24.1-2'
  assert.throws(()=>P.upgrade(first,end),/复核/)
  const {affected}=P.compare(first,end)
  for(const id of Object.keys(affected))revise(item(end,id),end)
  assert.deepEqual(P.upgrade(first,end).affected,affected)
})
test('程序自带的版本已经追上当前包，旧 bundled 引用不能回退到同一版',async t=>{
  const {open}=await local(t)
  await install(open(),second)
  const next=open(second),state=await next.run('read')
  assert.equal(state.version,second.version)
  assert.equal(state.previous,false)
  assert.equal(state.previousVersion,null)
  await assert.rejects(next.run('rollback'),/没有可恢复/)
  assert.equal((await open(second).run('read')).version,second.version)
})
test('可恢复的旧包比当前程序基线更早时展示真正可用的目标，避免重启后反跳',async t=>{
  const {open}=await local(t),store=open(),fourth=change(third)
  await install(store,second)
  await install(store,fourth)
  const next=open(third),state=await next.run('read')
  assert.equal(state.version,fourth.version)
  assert.equal(state.previousVersion,third.version)
  assert.match(state.notice,/内置库/)
  assert.equal((await next.run('rollback')).version,third.version)
  assert.equal((await open(third).run('read')).version,third.version)
})
test('显示回退目标后旧包被替换，再校验失败不切换，重启可选兼容内置库',async t=>{
  const {open,dir}=await local(t),store=open()
  await install(store,second)
  await install(store,third)
  const next=open()
  assert.equal((await next.run('read')).previousVersion,second.version)
  const ref=P.digest(P.encode(second))
  await fs.writeFile(path.join(dir,ref+'.hxb'),'不完整的包')
  await assert.rejects(next.run('rollback'),/已改变/)
  assert.equal((await next.run('read')).version,third.version)
  const fallback=await open().run('read')
  assert.equal(fallback.version,third.version)
  assert.equal(fallback.previousVersion,first.version)
  assert.match(fallback.notice,/上版无法恢复/)
})

test('仅个人玩法引用的强化也保留本次机制差异，核准待用、重启与回退只传公开键',async t=>{
  const {open,dir}=await local(t),store=open()
  const modified=structuredClone(first)
  modified.version++
  modified.baseVersion='16.24.1-2'
  modified.base.balance.push({key:'card:1001',note:'仅测试泰坦的坚决的说明变化'})
  const diff=P.upgrade(first,modified)
  assert.deepEqual(diff.affected,{})
  assert.deepEqual(diff.changed,['card:1001'])
  const forward={from:first.version,to:modified.version,changed:diff.changed}
  assert.equal((await store.run('read')).comparison,null)
  assert.equal((await store.run('stage',await checked(store,modified))).comparison,null)
  assert.equal((await store.run('automatic',{enabled:true})).comparison,null)
  const applied=open()
  assert.deepEqual((await applied.run('read')).comparison,forward)
  assert.deepEqual((await applied.run('automatic',{enabled:false})).comparison,forward)
  const reopened=open()
  assert.deepEqual((await reopened.run('read')).comparison,forward)
  const reverted=await reopened.run('rollback')
  assert.deepEqual(reverted.comparison,{...forward,from:forward.to,to:forward.from})
  assert.equal(reverted.previous,false)
  // 索引不存个人引用和比较结果。回退后再重启没有对应包，不推断历史差异。
  assert.deepEqual(Object.keys(JSON.parse(await fs.readFile(path.join(dir,'state.json'),'utf8'))).sort(),
    ['active','automatic','pending','previous'])
  assert.equal((await open().run('read')).comparison,null)
})
test('不相关更新不会复用先前的机制差异，无效包和取消预览不改变当前比较',async t=>{
  const {open}=await local(t),store=open()
  const a=change(first,p=>{p.baseVersion='16.24.1-2';p.base.balance.push({key:'card:1001',note:'演练'})})
  const b=change(a)
  const applied=await install(store,a)
  assert.deepEqual(applied.comparison.changed,['card:1001'])
  await checked(store,b)
  assert.deepEqual((await store.run('cancel')).comparison,applied.comparison)
  await assert.rejects(store.run('check',{bytes:Buffer.from('not-json')}),/JSON/)
  assert.deepEqual((await store.run('read')).comparison,applied.comparison)
  const changed=await install(store,b)
  assert.deepEqual(changed.comparison,{from:a.version,to:b.version,changed:[]})
  assert.deepEqual((await open().run('read')).comparison,changed.comparison)
})

test('新增 53 条的完整资料包逐一从前三版装入，重启后可恢复各自的真实基线',async t=>{
  const fourth=C.compile({at:2026122904})
  for(const [base,added,modified] of [[first,67,40],[second,58,23],[third,53,0]]){
    const diff=P.upgrade(base,fourth)
    assert.deepEqual([diff.added.length,diff.modified.length],[added,modified])
    for(const k of ['removed','changed','invalidated','restored'])assert.deepEqual(diff[k],[])
    const {open}=await local(t),store=open(base)
    const result=await install(store,fourth)
    assert.deepEqual([result.version,result.previousVersion],[fourth.version,base.version])
    const reopened=open(base)
    const current=await reopened.run('read')
    assert.deepEqual([current.version,current.previousVersion],[fourth.version,base.version])
    assert.equal((await reopened.run('rollback')).version,base.version)
    const recovered=await open(base).run('read')
    assert.deepEqual([recovered.version,recovered.previousVersion],[base.version,null])
  }
})

test('含补证和单例的第五版由前四份完整包分别装入，重启和回退恢复原有来源与行历史',async t=>{
  const fourth=C.compile({at:2026122904}),next=C.compile({at:2026122905})
  for(const [base,added,modified] of [[first,68,50],[second,59,33],[third,54,10],[fourth,1,10]]){
    const diff=P.upgrade(base,next)
    assert.deepEqual([diff.added.length,diff.modified.length],[added,modified])
    for(const k of ['removed','changed','invalidated','restored'])assert.deepEqual(diff[k],[])
    const {open}=await local(t)
    await install(open(base),next)
    const reopened=open(base)
    const active=await reopened.run('read')
    assert.deepEqual([active.version,active.previousVersion],[next.version,base.version])
    assert.deepEqual(item(active.pack,'h48-pillar').sources,item(next,'h48-pillar').sources)
    assert.deepEqual(item(active.pack,'h85-spark-weave'),item(next,'h85-spark-weave'))
    assert.equal((await reopened.run('rollback')).version,base.version)
    const old=await open(base).run('read')
    assert.deepEqual([old.version,old.previousVersion],[base.version,null])
    assert.equal(old.pack,null,'已切回该次安装的内置包')
    const restored=old.pack||base
    assert.ok(!item(restored,'h85-spark-weave'))
    assert.deepEqual(item(restored,'h48-pillar'),item(C.compile({at:base.version}),'h48-pillar'))
  }
})

test('第六版从五个真实基线直接更新，重启与回退保留相应版本的原始来源',async t=>{
  const next=C.compile({at:2026122906})
  for(const [version,added,modified] of [[2026122901,68,154],[2026122902,59,141],
    [2026122903,54,118],[2026122904,1,118],[2026122905,0,109]]){
    const base=C.compile({at:version}),diff=P.upgrade(base,next)
    assert.deepEqual([diff.added.length,diff.modified.length],[added,modified])
    for(const k of ['removed','changed','invalidated','restored'])assert.deepEqual(diff[k],[])
    const {open}=await local(t)
    await install(open(base),next)
    const after=open(base),active=await after.run('read')
    assert.deepEqual([active.version,active.previousVersion],[next.version,version])
    assert.deepEqual(active.pack,next)
    assert.equal((await after.run('rollback')).version,version)
    const prior=await open(base).run('read')
    assert.deepEqual([prior.version,prior.previousVersion,prior.pack],[version,null,null])
    assert.deepEqual(base,C.compile({at:version}))
  }
})
