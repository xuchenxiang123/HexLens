'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const C=require('../tools/build-catalog.cjs'),P=require('../app/build-package.cjs'),V=require('../tools/build-revisions.cjs')
const manifest=require('../data/build-revisions.json'),spec=require('../data/build-version.json')
const initial=C.compile({at:2026122901}),next=C.compile({at:2026122902})
const D=HEX_DATA,release=manifest.releases[0]
const temp=t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-revisions-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return dir
}
test('按原提交的完整摘要重建旧包。首个增量只修改已复核的行，保留来源和历史前缀',()=>{
  const before=P.digest(P.encode(initial))
  assert.equal(before,'7fdd10f02be4ea9903854d6a25017072a547eef4bc5a5e567c08893d5598558f')
  assert.equal(initial.builds.length,292)
  assert.equal(next.builds.length,301)
  assert.equal(P.digest(P.encode(next)),'a2a138b374f3fbe971879deecee21ad1fd5f725b7295dd30dde25f309d0046a2')
  const diff=P.upgrade(initial,next)
  assert.deepEqual([diff.added.length,diff.modified.length,diff.removed.length,diff.changed.length],[9,21,0,0])
  assert.deepEqual(diff.affected,{})
  const lookup=new Map(next.builds.map(r=>[r.id,r]))
  for(const old of initial.builds){
    const current=lookup.get(old.id)
    assert.deepEqual(current.history.slice(0,old.history.length),old.history)
    assert.deepEqual(current.sources.slice(0,old.sources.length),old.sources)
    if(!diff.modified.includes(old.id))assert.deepEqual(current,old)
    else assert.equal(current.revision,next.version)
  }
  assert.match(lookup.get('h526-magnet').mechanism,/轰落能给盾/)
  assert.doesNotMatch(lookup.get('h526-magnet').mechanism,/落地/)
  assert.ok(diff.added.every(id=>lookup.get(id).history.length===1))
  assert.deepEqual(next.builds.filter(r=>r.status==='review').map(r=>r.id),['h8-steel-ap','h85-medic'])
  assert.equal(C.stats(next).ordinaryHeroes,173)
  assert.equal(C.stats(next).evidence.verified,0)
  assert.equal(C.compile({pilot:true,at:initial.version}).version,initial.version)
  assert.equal(P.digest(P.encode(initial)),before)
  assert.throws(()=>P.upgrade(next,initial),/回退/)
  assert.throws(()=>C.compile({at:999999999999}),/历史版本/)
  assert.equal(C.browser(C.compile()),fs.readFileSync(path.join(__dirname,'../app/build-data.js'),'utf8'))
})
test('拒绝目录越界、伪摘要、重复批次、错版、历史变造和没有增量依据的文案覆盖',()=>{
  const run=m=>V.replay(initial,m,spec,C.prepare,D)
  const entry=()=>structuredClone(manifest)
  for(const batch of ['../D2-050','D2-050.json','/D2-050','D0-01']){
    const x=entry()
    x.releases[0].files[0].batch=batch
    assert.throws(()=>run(x),/批次/)
  }
  const changed=entry()
  changed.releases[0].files[0].sha256='0'.repeat(64)
  assert.throws(()=>run(changed),/交接摘要/)
  const repeated=entry()
  repeated.releases[0].files.push(repeated.releases[0].files[0])
  assert.throws(()=>run(repeated),/重复|覆盖/)
  const old=entry()
  old.base.sha256='0'.repeat(64)
  assert.throws(()=>run(old),/基线/)
  const order=entry()
  order.releases.unshift(order.releases[0])
  assert.throws(()=>run(order),/版本/)
  const typo=entry()
  typo.releases[0].clarify['h22-ashe']={mechanism:'新文案',reason:'更正'}
  assert.throws(()=>run(typo),/不在本批/)
  const extra=entry()
  extra.releases[0].clarify['h526-magnet'].gear=[]
  assert.throws(()=>run(extra),/澄清/)
  assert.throws(()=>V.replay(initial,manifest,{...spec,version:initial.version},C.prepare,D),/最后一个批次/)
})
test('候选文件独立校验，未被列入清单的研究稿不影响构建，换行兼容 Windows',t=>{
  const dir=temp(t)
  const filename=path.join(dir,'D9-01.json')
  fs.writeFileSync(path.join(dir,'D9-02.json'),'bad data')
  const run=delta=>{
    const raw=JSON.stringify(delta,null,2)+'\n'
    fs.writeFileSync(filename,raw.replaceAll('\n','\r\n'))
    const files=[{batch:'D9-01',sha256:P.digest(raw)}]
    return V.apply(initial,{version:release.version,updated:release.updated,files},C.prepare,D,dir)
  }
  const draft=structuredClone(require('../data/revisions/D2-050.json'))
  assert.equal(run(draft).builds.length,initial.builds.length+1)
  assert.throws(()=>run({changes:{},additions:[]}),/为空/)
  const mutate=fn=>()=>{const item=structuredClone(draft);fn(item);return run(item)}
  assert.throws(mutate(d=>d.changes['h15-ricochet'].core=['大法师']),/字段/)
  assert.throws(mutate(d=>delete d.changes['h15-ricochet'].pivot),/只有日期/)
  assert.throws(mutate(d=>d.changes['h15-ricochet'].checked='2020-01-01'),/日期/)
  assert.throws(mutate(d=>d.additions[0].status='verified'),/实测/)
  assert.throws(mutate(d=>d.additions[0].tags.push('当前热门')),/热度|标签/)
  assert.throws(mutate(d=>d.additions[0].sources.push(d.additions[0].sources[0])),/同一原帖/)
  assert.throws(mutate(d=>d.additions[0].dependencies=[]),/新增字段/)
})
test('实际包重启应用、回退和旧版复盘共存。个人行与收藏不被局外升级替换',async t=>{
  const dir=temp(t),{create}=require('../app/build-store.cjs')
  for(const file of ['engine','session','paths','build-runtime','build-profile'])require('../app/'+file+'.js')
  // 按旧程序的启动顺序加载客户端，输入是本项目的首包与本次新增量，宿主使用真实临时磁盘。
  globalThis.HEX_LIBRARY=initial
  const client=require('../app/build-client.js'),legacy=HexPaths
  let local=null
  const storage={getItem:()=>local,setItem:(_,value)=>{local=value}}
  const open=()=>{
    const store=create(dir,initial,D)
    return {store,x:client.create(legacy,storage,{builds:store.run})}
  }
  const {x,store}=open()
  await x.init()
  x.profile.confirm(x.profile.preview({name:'守线笔记',hero:'芮尔',gear:['心之钢']},{id:'u-magnet'}))
  x.profile.star('u-magnet');x.preferences()
  const personal=local
  const round=()=>({...Match.blank(),hero:'芮尔',pathId:'h526-magnet'})
  const s=round();x.pin(s)
  const check=await store.run('check',{bytes:P.encode(next)})
  assert.equal(check.changed.length,30)
  await x.command('stage',{sha256:check.sha256,trusted:true})
  await x.command('automatic',{enabled:true})
  assert.equal(x.pack().version,initial.version)
  const active=open().x
  assert.equal(await active.init(),'')
  assert.equal(active.pack().version,next.version)
  assert.equal(local,personal)
  active.pin(s)
  const fresh=round();active.pin(fresh)
  assert.equal(s.buildBook.version,initial.version)
  assert.equal(fresh.buildBook.version,next.version)
  const newer=structuredClone(fresh)
  assert.notEqual(active.paths.evaluate(D,s).active.mechanism,active.paths.evaluate(D,fresh).active.mechanism)
  await active.command('rollback')
  assert.equal(active.pack().version,initial.version)
  assert.equal(active.profile.state().favorites.includes('u-magnet'),true)
  assert.equal(active.profile.record('u-magnet').revision,1)
  assert.equal(local,personal)
  for(const archived of [s,newer]){
    const restored=client.restore(JSON.parse(JSON.stringify(archived)))
    assert.equal(restored.buildWarning,undefined)
    assert.deepEqual(restored.buildBook,archived.buildBook)
  }
  const reopened=open().x;await reopened.init()
  assert.equal(reopened.pack().version,initial.version)
  assert.equal(local,personal)
})

test('第二个增量可由两版真实旧库跨版核对，28 位逐一保留出处、历史、实证等级和旧版摘要',()=>{
  const pack=C.compile({at:2026122903})
  assert.equal(P.digest(P.encode(pack)),'18b5defef010b3ab4b19b255ed2a02d430ba0aa7570cb07367ffbd943d1b2349')
  assert.equal(pack.builds.length,306)
  const delta=P.upgrade(next,pack),first=P.upgrade(initial,pack)
  assert.deepEqual(delta.added,['h10-current-health','h82-shield-turn','h101-artillery-axiom','h121-spike-screen','h421-fury-bite'])
  assert.equal(delta.modified.length,23)
  assert.deepEqual([first.added.length,first.modified.length],[14,40])
  for(const report of [delta,first]){
    assert.deepEqual(report.removed,[])
    assert.deepEqual(report.changed,[])
    assert.deepEqual(report.invalidated,[])
    assert.deepEqual(report.restored,[])
  }
  const previous=new Map(next.builds.map(b=>[b.id,b]))
  const changes=pack.builds.filter(r=>r.revision===pack.version)
  assert.equal(new Set(changes.map(r=>r.heroId)).size,28)
  const sources=[]
  for(const row of changes){
    assert.equal(row.status,'theory')
    const old=previous.get(row.id)
    if(old){
      assert.deepEqual(row.sources.slice(0,old.sources.length),old.sources)
      assert.deepEqual(row.history.slice(0,-1),old.history)
    }else assert.equal(row.sample,null)
    sources.push(...row.sources.slice(old?.sources.length||0))
  }
  assert.equal(sources.length,89)
  assert.equal(new Set(sources.map(s=>s.url)).size,75)
  assert.equal(new Set(sources.filter(s=>s.date).map(s=>s.url)).size,25)
  assert.deepEqual(changes.filter(r=>r.history.length===3).map(r=>r.id),
    ['h15-ricochet','h74-turret','h98-spirit-blade','h201-shield-line'])
  assert.equal(C.stats(pack).ordinaryHeroes,173)
  assert.equal(C.stats(pack).evidence.verified,0)
  assert.equal(C.stats(pack).withTrio,244)
  assert.equal(P.digest(P.encode(next)),'a2a138b374f3fbe971879deecee21ad1fd5f725b7295dd30dde25f309d0046a2')
})

test('第三次增量只给原来单路线的英雄新增独立思路，按实际可选数和资料总数分别核对',()=>{
  const before=C.compile({at:2026122903}),pack=C.compile({at:2026122904})
  assert.equal(P.digest(P.encode(pack)),'49cd50b79727ee420d8dd5b15f38681023fde84e9409a17a80d135be1cffb076')
  const prior=new Map(before.builds.map(r=>[r.id,r]))
  const changed=pack.builds.filter(r=>!prior.has(r.id))
  assert.equal(changed.length,53)
  for(const r of pack.builds)if(prior.has(r.id))assert.deepEqual(r,prior.get(r.id))
  for(const h of pack.base.heroes){
    const byHero=r=>r.heroId===h.id
    const old=before.builds.filter(byHero),added=changed.filter(byHero)
    assert.equal(added.length,old.length===1?1:0,h.name)
    if(added.length){
      const [r]=added
      assert.notEqual(old[0].name,r.name)
      assert.notEqual(old[0].play,r.play)
      assert.deepEqual(r.history.map(v=>v.version),[pack.version])
      assert.equal(r.sample,null)
      assert.ok(!r.tags.includes('当前热门'))
    }
    const eligible=pack.builds.filter(byHero).filter(r=>!['review','invalid'].includes(r.status))
    assert.ok(eligible.length>=(h.id===85?1:2),h.name)
  }
  assert.deepEqual(pack.builds.filter(r=>r.status==='review').map(r=>r.id).sort(),['h8-steel-ap','h85-medic'])
  assert.equal(changed.filter(r=>r.status==='theory').length,46)
  assert.equal(changed.filter(r=>r.status==='single').length,7)
  assert.equal(changed.filter(r=>!r.core.length&&!r.anyOf.length).length,42)
  assert.equal(changed.filter(r=>r.tags.includes('娱乐整活')).length,22)
  const refs=changed.flatMap(r=>r.sources)
  assert.deepEqual([refs.length,new Set(refs.map(s=>s.url)).size,refs.filter(s=>s.date).length],[210,133,24])
  assert.equal(C.stats(pack).withTrio,244)
  assert.equal(C.stats(pack).evidence.verified,0)
})

test('补发文日只变更原始依据，凯南新增独立普攻路线，所有英雄各有至少两条可选',()=>{
  const before=C.compile({at:2026122904}),pack=C.compile({at:2026122905})
  const prior=new Map(before.builds.map(r=>[r.id,r]))
  assert.equal(P.digest(P.encode(before)),'49cd50b79727ee420d8dd5b15f38681023fde84e9409a17a80d135be1cffb076')
  const diff=P.upgrade(before,pack)
  assert.deepEqual(diff.added,['h85-spark-weave'])
  assert.deepEqual(diff.modified.sort(),['h8-pool','h13-mana-tank','h16-renewal','h16-wish','h36-steel','h37-butterfly','h41-barrel','h48-pillar','h59-cataclysm','h222-missile'].sort())
  const strip=({sources,history,revision,...r})=>r
  let newCitations=0,filled=0
  for(const r of pack.builds){
    const old=prior.get(r.id)
    if(!old)continue
    if(!diff.modified.includes(r.id)){assert.deepEqual(r,old,r.id);continue}
    assert.deepEqual(strip(r),strip(old),r.id)
    assert.deepEqual(r.history.slice(0,-1),old.history)
    assert.equal(r.history.at(-1).version,pack.version)
    assert.equal(r.revision,pack.version)
    const added=r.sources.slice(old.sources.length)
    assert.ok(added.every(s=>s.date&&s.date<=s.checked))
    newCitations+=added.length
    for(const [i,src] of old.sources.entries()){
      const updated=r.sources[i]
      if(!src.date&&updated.date){
        filled++
        assert.deepEqual(updated,{...src,date:updated.date})
        assert.ok(updated.date<=src.checked)
      }else assert.deepEqual(updated,src)
    }
  }
  assert.deepEqual([newCitations,filled],[7,3])
  const ids=new Set(pack.base.heroes.map(h=>h.id))
  assert.equal(ids.size,173)
  for(const id of ids)assert.ok(pack.builds.filter(r=>r.heroId===id&&!['review','invalid'].includes(r.status)).length>=2,String(id))
  const row=pack.builds.find(r=>r.id==='h85-spark-weave')
  assert.equal(row.status,'single')
  assert.deepEqual(row.gear,['纳什之牙','鬼索的狂暴之刃'])
  assert.deepEqual(row.core,[])
  assert.ok(!row.sample)
  assert.ok(!row.sources.some(s=>s.date))
  assert.equal(pack.builds.find(r=>r.id==='h85-medic').status,'review')
})

test('第六版只补出处和风险，不改成型规则、推荐等级、原始日期或旧局',()=>{
  const base=C.compile({at:2026122905}),p=C.compile({at:2026122906}),diff=P.upgrade(base,p)
  assert.equal(P.digest(P.encode(base)),'fa966a49cfe45f2c991e7dcbea8c0a4b6d10b3b8522d832a63c6a0c7d293fdcd')
  assert.equal(P.digest(P.encode(p)),'19f70405ff695ddef19522a61200a7de4533b2c7b4dd0afc41036080c2e60fdc')
  assert.equal(diff.modified.length,109)
  for(const k of ['added','removed','changed','invalidated','restored'])assert.deepEqual(diff[k],[])
  assert.deepEqual(base.base,p.base)
  const stable=({risk,sources,history,revision,...r})=>r,ids=new Set()
  let risks=0,added=0,dated=0,filled=0
  for(const [index,r] of p.builds.entries()){
    const old=base.builds[index]
    if(!diff.modified.includes(r.id)){assert.deepEqual(r,old);continue}
    ids.add(r.heroId)
    assert.deepEqual(stable(r),stable(old),r.id)
    assert.equal(r.revision,p.version)
    assert.equal(r.history.at(-1).version,p.version)
    assert.deepEqual(r.history.slice(0,-1),old.history)
    if(r.risk!==old.risk)risks++
    const extra=r.sources.slice(old.sources.length)
    for(const [i,src] of old.sources.entries()){
      const now=r.sources[i]
      if(!src.date&&now.date){
        assert.deepEqual(now,{...src,date:now.date})
        assert.ok(now.date<=src.checked)
        filled++
      }else assert.deepEqual(now,src)
    }
    assert.ok(extra.every(x=>x.checked===p.updated&&(!x.date||x.date<=x.checked)))
    added+=extra.length
    dated+=extra.filter(x=>x.date).length
  }
  assert.deepEqual([ids.size,risks,added,dated,filled],[69,20,144,105,60])
  const risk=id=>p.builds.find(r=>r.id===id).risk
  assert.match(risk('h85-spark-weave'),/退出 E.*5 秒/)
  assert.match(risk('h23-rage-bolts'),/8 秒.*3 次/)
  assert.match(risk('h23-hydra-quest'),/仅有强化不算完成/)
})
