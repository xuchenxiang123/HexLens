'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
for(const m of ['data','engine','session','paths','insights','card-tips','build-match','build-runtime'])require('../app/'+m+'.js')
const M=Match,D=HEX_DATA,L=HexPaths,B=HexBuildMatch
const pilots=fs.readFileSync(path.join(__dirname,'../data/builds/pilots.jsonl'),'utf8').trim().split('\n')
  .map(line=>JSON.parse(line)).filter(r=>r.hero==='锤石')
const rows=pilots.map(r=>({...r,id:'h412-'+r.id,heroId:412,patch:D.version,status:'theory',aliases:[],
  ...(r.id==='thresh'?{legacyId:'thresh'}:{})}))
const source={version:1,patch:D.version,baseVersion:'1',rulesVersion:1,builds:rows,base:{
  heroes:[{id:412,name:'锤石',spells:{}}],items:[],upgrades:{'凛冬之临':'末日寒冬'},
  cards:Object.keys(D.rarities).map(name=>({name,cue:L.cues[name]||HexCardTips[name]}))}}
const runtime=HexBuildRuntime.create(L,source)
// 在测试进程按真实加载顺序接入旧选人/显示，不修改现有入口。
const P=globalThis.HexPaths=runtime.paths
const draft=require('../app/draft.js'),H=require('../app/hud.js')
const frame=(time,gear=[])=>({time,mode:'KIWI',blue:[{name:'锤石',items:gear,itemIds:[]}],red:[]})
const view=s=>P.evaluate(D,s)
const play=pathId=>{
  const choice={pathId,hero:'锤石'},s=M.live(frame(50),M.blank())
  runtime.pin(s)
  assert.equal(draft.resolve(D,choice,s).confirm,true)
  s.pathEdition=P.edition
  const plan=draft.resolve(D,choice,s)
  assert.equal(plan.pathId,pathId)
  s.pathId=plan.pathId
  return s
}
test('旧版任选入口与参考装不被清单重新解释，旧存档保留原 ID',()=>{
  const s={...M.blank(),hero:'锤石',picked:['装甲冲击'],pathId:'thresh',legacyBuilds:true}
  assert.deepEqual(view(s),L.evaluate(D,s))
  assert.equal(view(s).active.status,'已有核心')
  const old=view({...s,pathId:'hp',picked:['钢化你心']}).active
  assert.equal(old.hits.length,1);assert.ok(old.core.length>1);assert.equal(old.owned.length,0)
  assert.equal(old.complete,undefined)
})
test('无必需强化能预选，升级装备满足前置，出售撤销。关注、可推荐、成型各自独立',()=>{
  let s=play('h412-lantern')
  assert.equal(view(s).active.complete,false)
  assert.ok(view(s).active.eligible)
  assert.equal(view(s).auto,undefined)
  for(const [i,item] of ['凛冬之临','末日寒冬',''].entries()){
    s=M.live(frame(51+i,item?[item]:[]),s)
    const v=view(s)
    assert.ok(v.manual);assert.equal(v.active.complete,!!item)
    assert.equal(H.build(s,Engine.analyze(D,s),v).status.includes(v.active.status),true)
  }
  delete s.pathId;assert.equal(view(s).active,undefined)
})
test('预选锤石，三四列卡位、评级不变，推断、确认和手工撤销都在同一清单反映',()=>{
  let s=play('thresh')
  for(const names of [['巨像的勇气','装甲冲击','吞噬灵魂'],['装甲冲击','灵魂虹吸','吞噬灵魂','回归基本功']]){
    s.candidates=names
    const res=Engine.analyze(D,s),v=view(s),hud=H.build(s,res,v,{names})
    assert.deepEqual(res,Engine.analyze(D,{...s,pathId:'hp'}))
    assert.deepEqual(hud.cards.map(c=>c.name),names)
    assert.deepEqual(hud.cards.map(c=>c.value),names.map(n=>res.cards.find(c=>c.name===n)?.grade||'—'))
    assert.equal(v.active.complete,false);assert.deepEqual(v.active.hits,[])
    assert.match(hud.cards[names.indexOf('装甲冲击')].note,/叠甲重击.*核心/)
  }
  M.pick(s,'装甲冲击',Engine.analyze(D,s))
  assert.equal(view(s).active.complete,false);assert.equal(view(s).active.byState.unknown.length,1)
  s.buildInputs={'h412-thresh':{check0:true}}
  assert.ok(view(s).active.complete)
  assert.ok(M.undoPick(s));assert.equal(view(s).active.complete,false);assert.equal(s.candidates.length,4)
  // 手动撤销的图标本局不能自动加回；在独立局检查计分板确认。
  assert.deepEqual(M.mergeOwned(s,['装甲冲击']),[])
  s=play('thresh');s.buildInputs={'h412-thresh':{check0:true}}
  M.pick(s,'装甲冲击',Engine.analyze(D,s));s.rounds[0].inferred=true
  assert.equal(view(s).active.status,'核心待核对');assert.equal(view(s).auto,undefined)
  assert.match(H.receipt(s,view(s),'推断已选 · 装甲冲击').detail,/待核对/)
  M.mergeOwned(s,['装甲冲击'])
  assert.ok(view(s).active.complete)
  assert.equal(view(s).auto.id,'thresh')
  M.removePick(s,'装甲冲击');assert.equal(view(s).active.complete,false)
})
test('多核心全部需要、单核心替代可替换，冲突和待核对不得冒充满足',()=>{
  const s=play('thresh')
  const single={...rows[0],alt:['巨像的勇气'],need:[],side:[],conflicts:['回归基本功']}
  const multi={...single,core:['装甲冲击','巨像的勇气'],alt:[]}
  const run=r=>B.evaluate(r,s,B.evidence(D,s),s.buildBook)
  s.picked=['巨像的勇气'];assert.ok(run(single).complete);assert.ok(!run(multi).complete)
  s.picked.push('装甲冲击');assert.ok(run(multi).canAuto)
  s.picked.push('回归基本功');s.rounds=[{name:'回归基本功',inferred:true}]
  assert.ok(!run(multi).complete);assert.ok(!run(multi).canAuto);assert.equal(run(multi).conflict,'')
  s.rounds[0].inferred=false;assert.ok(run(multi).conflict);assert.ok(!run(multi).eligible)
  assert.equal(P.card(view({...s,unratedCards:['装甲冲击']}),'装甲冲击'),null)
  assert.ok(!view({...s,cardPool:['巨像的勇气']}).rows.some(r=>r.id==='thresh'))
})
test('换版后同局和复盘保留开局规则，换局无旧关注、输入或已选。经典和跨补丁不套用',()=>{
  const rt=HexBuildRuntime.create(L,source)
  const s=play('thresh');s.picked=['装甲冲击'];s.buildInputs={'h412-thresh':{check0:true}}
  const archived=JSON.parse(JSON.stringify(s))
  rt.use({...source,version:2,builds:rows.map(r=>({...r,name:'新版'}))})
  for(const t of [archived,M.live(frame(51),s)]){
    rt.pin(t);const v=rt.paths.evaluate(D,t)
    assert.equal(v.active.name,'叠甲重击');assert.equal(v.version,1);assert.ok(v.active.complete)
  }
  const n=M.live(frame(1),s);rt.pin(n)
  assert.equal(n.buildBook.version,2);assert.deepEqual(n.picked,[]);assert.ok(!n.pathId&&!n.buildInputs)
  for(const ch of [{mode:'KIWI_JADE'},{nonStandard:true},{cardPatch:'16.25'},{gamePatch:'26.23'}])assert.equal(view({...s,...ch}).rows.length,0)
})
test('独立任选组不能替换必需卡。个人输入超界、非整数或撤销后不能成型',()=>{
  const s=play('thresh')
  const row={...rows[0],need:[],side:[],anyOf:[['巨像的勇气','吞噬灵魂']],
    conditions:[{key:'layers',label:'层数',op:'atLeast',integer:true,max:7,target:3}]}
  const read=()=>B.evaluate(row,s,B.evidence(D,s),s.buildBook)
  assert.deepEqual(B.groupsOf(row),[['装甲冲击'],['巨像的勇气','吞噬灵魂']])
  s.picked=['巨像的勇气','吞噬灵魂']
  assert.equal(read().canAuto,false)
  s.picked=['装甲冲击','吞噬灵魂']
  assert.equal(read().canAuto,true)
  for(const n of [3.1,8,undefined]){
    s.buildInputs={[row.id]:{layers:n}}
    assert.equal(read().byState.unknown.length,1)
    assert.equal(read().complete,false)
  }
  s.buildInputs[row.id].layers=3
  assert.ok(read().complete)
  s.picked.pop()
  assert.equal(read().complete,false)
})
test('艾希双向返还按必需数值判断。空值、零、临界值两侧同传主窗和 HUD，试算不冒充实战',()=>{
  require('../app/build-calculations.js')
  const base=require('../data/mechanics.json')
  const read=id=>JSON.parse(fs.readFileSync(path.join(__dirname,'../data/builds/pilots.jsonl'),'utf8').trim().split('\n')
    .find(line=>JSON.parse(line).id===id))
  const row={...read('ashe'),heroId:22,patch:D.version,legacyId:'ashe',id:'h22-ashe'}
  const rt=HexBuildRuntime.create(L,{...source,base,builds:[row]})
  const s={...M.blank(),hero:'艾希',picked:['大法师'],items:['残疫'],pathId:'ashe'}
  rt.pin(s)
  s.buildInputs={[row.id]:{check0:true,check1:true,rankE:4,rankR:3}}
  for(const haste of [undefined,0,233,233.333,234]){
    Object.assign(s.buildInputs[row.id],{hasteE:haste,hasteR:haste})
    const v=rt.paths.evaluate(D,s),r=v.active
    assert.ok(r.baseComplete)
    assert.equal(r.complete,haste===234)
    assert.equal(r.theoretical,haste===234?'met':haste==null?'unknown':'missing')
    assert.equal(H.build(s,Engine.analyze(D,s),v).status.includes(r.status),true)
    if(haste===0)assert.match(r.status,/R 差 42 秒、E 差 42 秒/)
    if(haste===234)assert.equal(r.status,'理论达标')
    assert.equal(r.evidence,'community')
  }
  delete s.buildInputs[row.id].check1
  assert.equal(rt.paths.evaluate(D,s).active.complete,false)
  const optional={...row,calculators:[{kind:'archmage'}]}
  const measured=B.evaluate(optional,{...s,buildInputs:{[row.id]:{check0:true,check1:true}}},B.evidence(D,s),s.buildBook)
  assert.equal(measured.complete,true);assert.equal(measured.theoretical,'none')
})
test('索拉卡王冠必须另有一组转换，成型和跨轮抽取使用完全相同的目标组',()=>{
  const P=require('../app/build-probability.js')
  const base=require('../data/mechanics.json')
  const r=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/builds/pilots.jsonl'),'utf8').trim().split('\n')
    .find(line=>JSON.parse(line).id==='crown-wish'))
  Object.assign(r,{heroId:16})
  const groups=B.groupsOf(r)
  assert.deepEqual(groups,[['王冠之重'],['纯粹主义者 - 术师','尤里卡']])
  const s={hero:r.hero,items:r.gear,picked:[...groups[1]],buildInputs:{[r.id]:{check0:true}}}
  const book={heroId:r.heroId,parameters:base.parameters,spells:base.heroes.find(h=>h.id===16).spells}
  const check=()=>B.evaluate(r,s,B.evidence(D,s),book)
  assert.equal(check().complete,false)
  const rounds=[{rarity:D.rarities[groups[0][0]]}]
  const trial=()=>P.simulate({cards:base.cards,groups,rounds,owned:s.picked})
  assert.ok(trial().complete>0&&trial().complete<1)
  s.picked=[groups[0][0],groups[1][1]]
  assert.equal(trial().complete,1);assert.ok(check().complete)
})
test('个人互刷目标把大法师提升为实际必需。推断、搭配、任选替代及未持有不能凭急速成型',()=>{
  const schema=require('../app/build-schema.js')
  const pack={base:require('../data/mechanics.json'),patch:D.version}
  const options={id:'u-archmage',patch:D.version}
  for(const variant of [{side:['大法师']},{core:['灵巧'],alt:['大法师']},{anyOf:[['大法师','灵巧']]},{core:['大法师'],alt:['灵巧']}]){
    const raw={hero:'艾希',name:'个人互刷',slots:['E','R'],calculators:[{kind:'archmage',goal:'mutual'}],...variant}
    const {row,warnings}=schema.personal(raw,pack,options)
    assert.ok(warnings.some(w=>w.includes('必须实际持有')))
    assert.deepEqual(B.groupsOf(row),[['大法师']])
    const book=HexBuildRuntime.slice({...pack,builds:[row]},'艾希')
    const s={buildInputs:{[row.id]:{rankE:4,rankR:3,hasteE:234,hasteR:234}}}
    const read=()=>B.evaluate(row,s,B.evidence(D,s),book)
    assert.equal(read().theoretical,'met')
    assert.equal(read().complete,false)
    s.picked=['灵巧'];assert.equal(read().complete,false)
    s.picked=['大法师'];s.rounds=[{name:'大法师',inferred:true}]
    assert.equal(read().complete,false)
    s.rounds=[];assert.equal(read().complete,true)
  }
})

test('同一局的同名标签取自锁定顺序，筛选、装备、偏好和卡位不改变对应关系',()=>{
  const s=play('h412-lantern')
  const row=s.buildBook.builds.find(r=>r.id==='h412-lantern')
  const a={...row,id:'u-lamp-a',status:'custom',gear:['中娅沙漏'],conflicts:['灵巧']},
    b={...row,id:'u-lamp-b',status:'custom',gear:['大天使之杖']}
  const initial=structuredClone(s.buildBook)
  const book={...s.buildBook,builds:[...s.buildBook.builds,a,b]}
  const baseline=structuredClone(book)
  const collision=B.displayNames(book)
  assert.deepEqual([...collision.keys()],[row.id,a.id,b.id])
  assert.equal(collision.get(row.id).displayName,'内置 · '+row.name)
  assert.deepEqual([collision.get(a.id).shortName,collision.get(b.id).shortName],['个人1·中娅沙漏','个人2·大天使之杖'])
  const facts={...s,buildBook:book,pathId:b.id}
  for(const changed of [{},{items:['大天使之杖']},{picked:['灵巧']},{preferences:{priority:['大天使之杖']}},{candidates:['灵巧','装甲冲击','吞噬灵魂']}]){
    const v=view({...facts,...changed})
    assert.equal(v.active.name,row.name)
    assert.equal(v.active.displayName,'个人2 · '+row.name)
    assert.equal(v.active.uid,b.id)
    assert.equal(v.active.shortName,collision.get(b.id).shortName)
    if(changed.picked)assert.ok(!B.selectable(v).some(r=>r.id===a.id))
  }
  assert.deepEqual(book,baseline)
  assert.deepEqual(s.buildBook,initial)
  assert.equal(B.displayNames(initial).size,0)
  assert.equal(view(s).active.displayName,undefined)
  const historical=structuredClone(facts)
  const switched={...facts,buildBook:{...book,builds:[row,b]}}
  assert.equal(view(switched).active.displayName,'个人 · '+row.name)
  assert.equal(view(historical).active.displayName,'个人2 · '+row.name)
})
