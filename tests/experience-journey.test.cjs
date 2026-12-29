'use strict'
// 合成本局、临时内存档和主控实际模块之间的展示契约。无游戏进程、文件写入、模型调用或全局快捷键。
const test=require('node:test'),assert=require('node:assert/strict')
for(const file of ['data','engine','session','paths','insights','card-tips','build-data','build-match','build-calculations',
  'build-schema','build-runtime','build-profile','build-client','draft','agent-draft','agent-review',
  'experience-paths','experience-draft','experience-catalog'])require('../app/'+file+'.js')
const {sample}=require('./build-samples.cjs'),packages=require('../app/build-package.cjs')
const D=HEX_DATA,M=Match,pack=HEX_LIBRARY,legacy=HexPaths,X=HexExperience
function storage(initial=null){
  let saved=initial,writes=0,denied=false
  return {
    writes:()=>writes,read:()=>saved,deny:()=>{denied=true},
    getItem(key){assert.equal(key,'lens.builds.v1');return saved},
    setItem(key,value){
      assert.equal(key,'lens.builds.v1')
      if(denied)throw Error('模拟空间不足')
      saved=value;writes++
    }
  }
}
function open(store,host){
  const c=HexBuildClient.create(legacy,store,host)
  // 与实际页面加载顺序相同，HexDraft 在调用时取当前客户端，HUD 在模块初始化时绑定路径。
  globalThis.HexPaths=c.paths
  return c
}
function listing(c,hero,activeId=''){
  const {available,favorites}=c.profile.state()
  const rows=c.pack().builds.concat(available).filter(r=>r.hero===hero)
  return HexExperienceCatalog.model({rows,total:rows.length,hero,favorites,activeId}).rows
}
function choose(hero,id,round=1){
  const v=HexDraft.paths(D,hero),r=v.rows.find(r=>r.uid===id)
  assert.ok(r?.flow,id+' 必须可以预选')
  return {hero,pathId:r.id,uid:r.uid,version:v.version,revision:r.revision,edition:HexPaths.edition,round}
}
function live(hero,time=120,items=[],isDead=false,old=M.blank()){
  return M.live({mode:'KIWI',time,isDead,blue:[{name:hero,items,itemIds:[]}],red:[]},old)
}
function launch(c,choice){
  const s=live(choice.hero)
  c.pin(s)
  const plan=HexDraft.handoff(D,choice,s,{state:'playing',round:choice.round})
  assert.equal(plan.pathId,choice.pathId)
  assert.equal(plan.edition,choice.edition)
  s.pathId=plan.pathId;s.pathEdition=plan.edition
  return s
}
const review=(c,s)=>c.paths.evaluate(D,HexBuildClient.restore(JSON.parse(JSON.stringify(s))))
function createAshe(c){
  const editor=HexAgentDraft.create('英雄艾希，名称：双向返还练习，必需强化大法师，替代灵巧，必买残疫，技能槽E、R',c.pack(),
    {id:'u-ice',personal:HexBuildSchema.personal,compareUid:'h22-ashe',
      source:{kind:'idea',patch:pack.patch,counter:'还要实测技能的返还对象',note:'个人笔记不可进入局内提示'}})
  editor.raw.calculators=[{kind:'archmage',goal:'mutual'}]
  return editor
}
test('图鉴逐行复制只得到待核的个人预览，不沿用内置样本、证据或收藏，也不改动原记录',()=>{
  const memory=storage(),c=open(memory)
  const raw=JSON.stringify(pack.builds)
  for(const [i,r] of pack.builds.entries()){
    const id='u-copy-'+i
    const check=c.profile.preview(r,{id,patch:r.patch})
    const [clone]=HexExperienceCatalog.model({rows:[check.row],total:1,favorites:[r.id],activeId:r.id,hero:r.hero}).rows
    assert.equal(clone.id,id)
    assert.equal(clone.evidence,HexBuildMatch.labels.custom)
    assert.equal(clone.sample.title,'个人记录')
    assert.equal(check.row.sample,undefined)
    assert.equal(check.row.legacyId,undefined)
    assert.equal(check.row.status,'custom')
    assert.ok(!clone.current&&!clone.favorite)
    assert.equal(clone.name,r.name)
    assert.equal(clone.hero,r.hero)
    c.profile.cancel()
    assert.throws(()=>c.profile.confirm(check),/预览/)
  }
  assert.equal(memory.writes(),0)
  assert.equal(JSON.stringify(pack.builds),raw)
})
test('草稿明确确认后，图鉴、收藏、选人、局内和复盘共用同一条实际互刷条件',()=>{
  const memory=storage(),c=open(memory),editor=createAshe(c)
  const ready=c.profile.prepare(editor)
  const shown=HexExperienceDraft.model(ready.suggestion)
  assert.equal(shown.compare,true)
  assert.ok(shown.alerts.some(v=>v.includes('灵巧')))
  assert.deepEqual(shown.conditions[0],['必需强化','大法师'])
  assert.ok(shown.changes.some(([label,,now])=>label==='可替强化'&&now==='灵巧'))
  assert.ok(shown.notes.some(([,note])=>note.includes('个人笔记不可进入局内提示')))
  assert.equal(memory.writes(),0)
  const id=ready.save()
  assert.equal(memory.writes(),1)
  assert.throws(()=>ready.save(),/预览/)
  c.profile.star(id)
  c.profile.display('always')
  const reopened=open(memory)
  assert.equal(reopened.profile.state().mode,'always')
  const personal=listing(reopened,'艾希').find(v=>v.id===id)
  assert.ok(personal.favorite&&!personal.current)
  const choice=choose('艾希',id,21)
  assert.equal(choice.revision,1)
  const s=launch(reopened,choice)
  const view=state=>reopened.paths.evaluate(D,state)
  const hud=require('../app/hud.js')
  const hints=(state,buildMode)=>hud.build(state,Engine.analyze(D,state),view(state),{buildMode,names:state.candidates})
  const v=view(s)
  assert.equal(v.active.name,shown.title)
  assert.equal(v.active.uid,id)
  assert.equal(X.brief(v.active,{scene:'start'}).status,'必需 大法师')
  assert.equal(v.manual,true)
  assert.deepEqual(listing(reopened,s.hero,v.active.uid).filter(r=>r.current).map(r=>r.id),[id])
  s.candidates=['灵巧','大法师','终极唤醒','回归基本功']
  const offer=hints(s,'always')
  assert.deepEqual(offer.cards.map(r=>r.name),s.candidates)
  assert.notEqual(offer.cards[0].focus,true)
  assert.deepEqual(view(s).active.hits,[])
  M.pick(s,'大法师',Engine.analyze(D,s))
  s.rounds.at(-1).inferred=true
  assert.equal(view(s).active.baseComplete,false)
  assert.match(hints(s,'smart').status,/待核对/)
  const pending=review(reopened,s)
  assert.deepEqual(M.mergeOwned(s,['大法师']),['大法师'])
  const dead=live(s.hero,145,['残疫'],true,s)
  assert.ok(view(dead).active.baseComplete)
  assert.match(X.brief(view(dead).active).status,/基础已满足.*待核对/)
  dead.buildInputs={[id]:{rankE:4,rankR:3,hasteE:0,hasteR:0}}
  const gap=review(reopened,dead)
  assert.equal(gap.active.theoretical,'missing')
  assert.equal(gap.active.complete,false)
  const auto=hints(dead,'smart')
  assert.match(auto.title,/基础已满足.*R 差 42 秒、E 差 42 秒/)
  assert.equal(auto.tracking,true)
  assert.equal(auto.dead,true)
  assert.equal(auto.gear,'必需装备已齐')
  const minimal=hints(dead,'minimal')
  assert.equal(minimal.minimal,true)
  assert.doesNotMatch(minimal.status,/关注|返还练习|基础已满足/)
  const alive=live(s.hero,160,['残疫'],false,dead)
  assert.equal(hints(alive,'smart').dead,false)
  assert.match(hints(alive,'smart').status,/基础已满足.*42 秒/)
  alive.buildInputs={[id]:{...alive.buildInputs[id],hasteE:234,hasteR:234}}
  assert.doesNotMatch(hints(alive,'smart').status,/关注|理论达标/)
  assert.match(hints(alive,'always').status,/理论达标/)
  assert.doesNotMatch(JSON.stringify(hints(alive,'always')),/个人笔记不可进入局内提示|必然循环/)
  const readyView=review(reopened,alive)
  assert.match(X.detail(gap.active,{readOnly:true}),/42 秒/)
  assert.doesNotMatch(X.detail(readyView.active,{readOnly:true}),/<button|data-a=/)
  const saved=[pending,gap,readyView].map((view,index)=>({view,index}))
  assert.throws(()=>HexAgentReview.summarize(saved),/授权/)
  const report=HexAgentReview.summarize([...saved,saved[2]],{approved:true})
  assert.deepEqual([report.unique,report.duplicates,report.groups.length],[3,1,1])
  const [g]=report.groups
  assert.deepEqual([g.uid,g.revision,g.snapshots,g.baseComplete,g.complete,g.pending],[id,1,3,2,1,1])
  assert.deepEqual(g.theoretical,{none:0,unknown:1,missing:1,met:1})
  assert.doesNotMatch(JSON.stringify(report),/笔记|练习|返还对象|来源链接/)
  const next=live(s.hero,3,[],false,alive)
  reopened.pin(next)
  assert.ok(!next.pathId&&!next.buildInputs&&!next.pathEdition)
  assert.equal(view(next).confirm,true)
  assert.ok(listing(reopened,next.hero).some(r=>r.id===id&&r.favorite&&!r.current))
})

test('个人修订不把相同稳定 ID 的新名称带回老对局，预选发生变化时须重新核对',()=>{
  const memory=storage(),c=open(memory),p=c.profile
  const source=pack.builds.find(r=>r.id==='h412-lantern')
  const id=p.confirm(p.preview(source,{id:'u-lantern',patch:pack.patch}))
  p.star(id);c.preferences()
  const chosen=choose('锤石',id,2),old=launch(c,chosen)
  const oldRow=c.paths.evaluate(D,old).active
  assert.equal(X.brief(oldRow,{scene:'start'}).status,'无需核心强化')
  const record=p.record(id)
  const updated=p.preview({...record.raw,name:'灯笼备选',core:['装甲冲击']},{id,edit:true,patch:pack.patch})
  p.confirm(updated);c.preferences()
  const fresh=live(old.hero)
  c.pin(fresh)
  assert.match(HexDraft.handoff(D,chosen,fresh,{state:'playing',round:chosen.round}).reason,/变更/)
  const newer=choose('锤石',id,2)
  assert.equal(newer.revision,2)
  const now=launch(c,newer)
  assert.equal(X.brief(c.paths.evaluate(D,now).active,{scene:'start'}).status,'必需 装甲冲击')
  const then=review(c,old)
  assert.equal(then.active.name,source.name)
  assert.equal(then.active.revision,1)
  assert.equal(X.brief(then.active,{scene:'start'}).status,'无需核心强化')
  assert.match(X.detail(then.active,{readOnly:true}),/无需核心强化/)
  assert.doesNotMatch(X.detail(then.active,{readOnly:true}),/灯笼备选|data-a=/)
  const today=review(c,now)
  assert.equal(today.active.name,'灯笼备选')
  assert.ok(today.active.favorite&&then.active.favorite)
  const oldFile=review(c,{...M.blank(),hero:'锤石',pathId:'thresh'})
  assert.equal(oldFile.manual,true)
  assert.equal(oldFile.active.id,'thresh')
  assert.equal(X.detail(oldFile.active),'')
  const result=HexAgentReview.summarize([then,today,oldFile].map((view,index)=>({index,view})),{approved:true})
  assert.deepEqual(result.groups.map(g=>[g.uid,g.revision,g.snapshots]),[[id,1,1],[id,2,1]])
  assert.equal(result.unavailable,1)
  const transferred=HexBuildProfile.decode(p.exportOne(id))
  const imported=p.preview(transferred.raw,{id:'u-import',patch:transferred.patch,notes:transferred.notes})
  assert.equal(imported.row.revision,1)
  assert.equal(imported.row.id,'u-import')
  assert.deepEqual(imported.row.core,updated.row.core)
  p.cancel()
  assert.equal(p.state().available.length,1)
})
test('收藏写入失败、预览过期和取消另存不制造个人条目或选人入口',()=>{
  const memory=storage(),c=open(memory),p=c.profile
  const id='h412-lantern',row=()=>listing(c,'锤石').find(r=>r.id===id)
  const editor=createAshe(c),stale=p.prepare(editor)
  editor.raw.name='新名字'
  assert.throws(()=>stale.save(),/编辑|预览/)
  const cancel=p.prepare(editor)
  p.cancel()
  assert.throws(()=>cancel.save(),/预览/)
  const denied=p.prepare(editor)
  memory.deny()
  assert.throws(()=>denied.save(),/空间|权限/)
  assert.throws(()=>p.star(id),/空间|权限/)
  assert.equal(memory.writes(),0)
  assert.equal(memory.read(),null)
  assert.equal(row().favorite,false)
  assert.equal(p.state().available.length,0)
  assert.ok(!HexDraft.paths(D,'艾希').rows.some(r=>r.uid==='u-ice'))
  const broken=storage('无法解析的演练数据')
  const safe=open(broken)
  assert.match(safe.profile.state().problem,/暂停写入/)
  assert.throws(()=>safe.profile.star(id),/暂停写入/)
  assert.equal(broken.read(),'无法解析的演练数据')
  assert.equal(listing(safe,'锤石').find(r=>r.id===id).favorite,false)
})
test('更新与回退后图鉴、选人和只读复盘保持各自版本，失效收藏不成为本局关注',async()=>{
  const newer=sample(pack),memory=storage()
  const report=packages.compare(pack,newer)
  assert.deepEqual(report.added,['h412-simulation'])
  assert.deepEqual(report.invalidated,['h22-volley'])
  const host={builds:async op=>{
    assert.ok(['read','rollback'].includes(op))
    const current=op==='read'?newer:pack
    return {version:current.version,pack:current,notice:''}
  }}
  const c=open(memory,host)
  const id='h22-volley'
  c.profile.star(id)
  c.preferences()
  const oldChoice=choose('艾希',id,13),old=launch(c,oldChoice)
  const lantern=choose('锤石','h412-lantern',13)
  const then=X.detail(c.paths.evaluate(D,old).active,{readOnly:true})
  const edit=c.profile.prepare(createAshe(c))
  const before=memory.writes()
  assert.equal(await c.init(),'')
  assert.equal(c.pack().version,newer.version)
  assert.throws(()=>edit.save(),/变.*预览|重新预览/)
  assert.equal(memory.writes(),before)
  const blocked=listing(c,'艾希',c.paths.evaluate(D,old).active.uid).find(r=>r.id===id)
  assert.ok(blocked.readOnly&&blocked.favorite&&!blocked.current)
  assert.equal(blocked.evidence,HexBuildMatch.labels.invalid)
  assert.ok(!HexDraft.paths(D,'艾希').rows.some(r=>r.uid===id))
  assert.ok(listing(c,'锤石').some(r=>r.id===report.added[0]))
  assert.ok(HexDraft.paths(D,'锤石').rows.some(r=>r.uid===report.added[0]))
  const fresh=live('锤石')
  c.pin(fresh)
  assert.match(HexDraft.handoff(D,lantern,fresh,{state:'playing',round:13}).reason,/变更/)
  assert.equal(review(c,old).version,pack.version)
  assert.equal(X.detail(review(c,old).active,{readOnly:true}),then)
  await c.command('rollback')
  assert.equal(c.pack().version,pack.version)
  assert.equal(packages.compare(newer,pack).restored.includes(id),true)
  const restored=listing(c,'艾希').find(r=>r.id===id)
  assert.ok(!restored.readOnly&&restored.favorite&&!restored.current)
  assert.ok(!listing(c,'锤石').some(r=>r.id===report.added[0]))
  assert.equal(X.detail(review(c,old).active,{readOnly:true}),then)
  assert.equal(memory.writes(),before)
})
