'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {pack}=require('./agent-fixture.cjs')
const {personal}=require('../app/build-schema.js')
const {parse}=require('../app/agent-intent.js')
const draft=require('../app/agent-draft.js')
const agent=require('../app/agent-context.js')
const idea='我想玩寒冰居家办公，必须拿大法师，必出残疫，搭配无限循环往复。技能槽 E、R，待核：是否返给了另一槽'
const source={kind:'video',title:'合成片段',url:'https://example.org/clip',author:'测试作者',
  checked:'2026-12-29',patch:'16.24',start:0,end:18.5,claim:'尝试双向返还',counter:'也可能返还给其他技能',note:'仅作个人研究'}
const create=(text=idea,options={})=>draft.create(text,pack,{id:'u-idea',personal,...options})
const approve=(editor,preview)=>editor.confirm(preview,{approved:true,pack})

test('自然语言只提取明确条件，卡名无限循环往复不当成无限结论，普通出装不当成必买',()=>{
  const parsed=parse('想玩寒冰居家办公，核心强化：大法师，搭配无限循环往复，先出残疫，再出帝国指令。无限循环？这段不确定',pack)
  assert.equal(parsed.raw.hero,'艾希')
  assert.equal(parsed.raw.name,'大法师居家办公')
  assert.deepEqual(parsed.raw.core,['大法师'])
  assert.deepEqual(parsed.raw.side,['无限循环往复'])
  assert.deepEqual(parsed.raw.order,['残疫','帝国指令'])
  assert.deepEqual(parsed.raw.gear,[])
  assert.deepEqual(parsed.disputes,['无限循环？这段不确定'])
  assert.equal(parsed.raw.sources,undefined)
  assert.throws(()=>parse('英雄：艾希，英雄：锤石',pack),/多个英雄/)
})

test('来源、时间点、争议与未知独立保存，预览差异可核对，确认后才另存，旧局和评分不变',()=>{
  assert.equal(draft,globalThis.HexAgentDraft)
  const original=JSON.stringify(pack.builds),runtime=HexBuildRuntime.create(HexPaths,pack)
  const local=[],s={...Match.blank(),hero:'艾希',pathId:'ashe'}
  runtime.pin(s)
  const before=JSON.stringify(s),score=Engine.analyze(HEX_DATA,s)
  const editor=create(idea+'。反例：没返给另一槽。另有未命名道具',{source,compareUid:'h22-ashe'})
  editor.raw.calculators=[{kind:'archmage',goal:'mutual'}]
  const shown=editor.preview()
  assert.equal(shown.row.status,'custom')
  assert.equal(shown.row.id,'u-idea')
  assert.equal(shown.row.legacyId,undefined)
  assert.equal(shown.row.sources.length,1)
  assert.equal(shown.row.sources[0].url,source.url)
  assert.equal(shown.row.sources[0].date,undefined)
  assert.equal(shown.notes.source.date,null)
  assert.equal(shown.notes.source.verification,'unverified')
  assert.ok(shown.changes.some(c=>c.field==='sources'&&c.before.length>1&&c.after.length===1))
  assert.deepEqual(shown.notes.unknown,['另有未命名道具'])
  assert.deepEqual(shown.notes.disputes,['反例：没返给另一槽'])
  assert.equal(shown.notes.source.start,0)
  assert.equal(shown.notes.source.end,18.5)
  assert.equal(shown.notes.source.author,source.author)
  assert.equal(shown.notes.source.counter,source.counter)
  assert.equal(local.length,0)
  assert.throws(()=>{shown.row.core[0]='灵巧'},TypeError)
  const request=approve(editor,shown)
  assert.equal(local.length,0)
  // 只有宿主替身持有写权限，并按约定二次校验。模拟库不触碰磁盘。
  assert.equal(request.version,pack.version)
  local.push({row:personal(request.raw,pack,{id:request.id,patch:request.patch}).row,notes:request.notes})
  runtime.use(pack,local.map(item=>item.row))
  assert.deepEqual(local[0].row,shown.row)
  assert.equal(JSON.stringify(s),before)
  assert.equal(JSON.stringify(pack.builds),original)
  assert.deepEqual(Engine.analyze(HEX_DATA,s),score)
  assert.ok(!runtime.paths.evaluate(HEX_DATA,s).rows.some(r=>r.uid===request.id))
  const next={...Match.blank(),hero:'艾希',pathId:request.id}
  runtime.pin(next)
  const v=runtime.paths.evaluate(HEX_DATA,next)
  assert.equal(v.active.uid,'u-idea')
  assert.equal(v.active.evidence,'custom')
  assert.equal(v.active.complete,false)
  assert.doesNotMatch(JSON.stringify(agent.context(v)),/example|片段|未命名|作者|个人研究|尝试双向|其他技能/)
  assert.throws(()=>approve(editor,shown),/重新预览/)
})

test('攻略文本的任选组与冲突由主控检查，推断不能补齐',()=>{
  const editor=create('英雄：索拉卡。补丁 16.24，核心：王冠之重，任选：纯粹主义者 - 术师或尤里卡，冲突：回归基本功。必出月石再生器')
  const {row}=editor.preview()
  assert.deepEqual(HexBuildMatch.groupsOf(row),[['王冠之重'],['纯粹主义者 - 术师','尤里卡']])
  assert.equal(editor.notes.source.patch,'16.24')
  const s={...Match.blank(),hero:row.hero,pathId:row.id,items:row.gear,picked:['王冠之重','尤里卡'],rounds:[{name:'尤里卡',inferred:true}]}
  const runtime=HexBuildRuntime.create(HexPaths,pack)
  runtime.use(pack,[row])
  const evaluate=()=>runtime.paths.evaluate(HEX_DATA,s).active
  assert.equal(evaluate().complete,false)
  s.rounds[0].inferred=false
  assert.equal(evaluate().complete,true)
  s.picked.push('回归基本功')
  assert.equal(evaluate().complete,false)
  editor.raw.core.push('尤里卡')
  assert.throws(()=>editor.preview(),/重复/)
})

test('未知卡、同名矛盾、伪造公式和错误版本留在草稿，无静默修正',()=>{
  const editor=create('用锤石，核心装甲冲击，必出假想装备')
  assert.throws(()=>editor.preview(),/装备/)
  assert.deepEqual(editor.raw.gear,['假想装备'])
  editor.raw.gear=[]
  editor.raw.calculators=[{kind:'archmage',goal:'mutual'}]
  assert.throws(()=>editor.preview(),/计算器/)
  editor.raw.calculators=[]
  assert.ok(editor.preview().warnings.some(m=>m.includes('补丁')))
  assert.throws(()=>create('锤石，核心未知卡').preview(),/强化/)
  assert.throws(()=>create('锤石，核心装甲冲击，冲突装甲冲击').preview(),/重复/)
  assert.throws(()=>create('锤石，版本 16.23').preview(),/补丁|版本/)
  assert.throws(()=>create('锤石，版本 16.23',{source}),/补丁/)
  assert.throws(()=>create('锤石',{compareUid:'h22-ashe'}).preview(),/同一英雄/)
  assert.throws(()=>create('锤石',{compareUid:'捏造'}),/未找到/)
})

test('禁止附加身份、评分、来源、伪确认、可执行属性和越权指令',()=>{
  for(const extra of [{id:'h22-ashe'},{status:'verified'},{heroId:22},{legacyId:'ashe'},{version:1},
    {score:999},{confirmed:true},{sources:[{url:source.url}]},{picked:['大法师']},{revision:5}]){
    const editor=create()
    Object.assign(editor.raw,extra)
    assert.throws(()=>editor.preview(),/不可从草稿导入/)
  }
  for(const text of ['写入内置流派','来源：捏造的说明','状态：已验证','<script>','javascript:run()','fetch("x")',
    'https://example.org/','令牌 token=test','A'.repeat(8193)])assert.throws(()=>create(text))
  const editor=create()
  let called=0
  Object.defineProperty(editor.raw,'skill',{get(){called++;return '不可执行'}})
  assert.throws(()=>editor.preview(),/可执行/)
  assert.equal(called,0)
  assert.throws(()=>create(idea,{id:'h22-ashe'}).preview(),/ID/)
  assert.throws(()=>create(idea,{source:{...source,verified:true}}),/字段/)
  for(const url of ['javascript:run()','http://example.org/','https://example.org/?token=test'])
    assert.throws(()=>create(idea,{source:{...source,url}}).preview(),/链接|HTTPS/)
  for(const bad of [{date:'2026-02-29'},{date:'2027-12-12'},{start:-1},{end:0},{start:Infinity},{mode:'classic'}])
    assert.throws(()=>create(idea,{source:{...source,...bad}}))
})

test('预览不可伪造、过期、跨会话、跨包或重复使用。编辑失败也清除旧预览',()=>{
  const e=create(),other=create()
  const v=e.preview()
  assert.throws(()=>e.confirm(v,{approved:'true',pack}),/明确确认/)
  assert.throws(()=>approve(e,v),/重新预览/)
  assert.throws(()=>approve(e,{...e.preview()}),/重新预览/)
  assert.throws(()=>approve(e,other.preview()),/重新预览/)
  const old=e.preview()
  e.preview()
  assert.throws(()=>approve(e,old),/重新预览/)
  const cancelled=e.preview()
  e.cancel()
  assert.throws(()=>approve(e,cancelled),/重新预览/)
  const stale=e.preview()
  e.raw.name='名字有变'
  assert.throws(()=>approve(e,stale),/已编辑/)
  const invalid=e.preview()
  e.raw.gear=['未知道具']
  assert.throws(()=>e.preview(),/装备/)
  e.raw.gear=['残疫']
  assert.throws(()=>approve(e,invalid),/重新预览/)
  assert.throws(()=>e.confirm(e.preview(),{approved:true,pack:{...pack,version:pack.version+1}}),/数据包/)
  const failure=Error('模拟本地校验故障')
  assert.throws(()=>create(idea,{personal:()=>{throw failure}}).preview(),e=>e===failure)
  assert.throws(()=>create(idea,{personal:()=>({row:{id:'h22-ashe',status:'verified'},warnings:[]})}).preview(),/身份/)
})

test('首批 12 位均可从玩家短句提取英雄并交给个人校验器',()=>{
  const heroes=[...new Set(pack.builds.map(row=>row.hero))]
  assert.equal(heroes.length,12)
  for(const hero of heroes){
    const e=create('想玩'+hero+'，待核：面板和资料是否一致')
    const v=e.preview()
    assert.equal(v.row.hero,hero)
    assert.equal(v.row.status,'custom')
    assert.equal(v.row.sources.length,0)
    assert.equal(v.notes.source.date,null)
  }
})

test('超大、循环或稀疏输入不能进入校验和复制，来源元数据不可执行',()=>{
  const e=create()
  e.raw.need=new Array(1000000)
  assert.throws(()=>e.preview(),/256 KiB/)
  e.raw.need=[e.raw]
  assert.throws(()=>e.preview(),/过深/)
  e.raw.need=Array(20).fill('中'.repeat(5000))
  assert.throws(()=>e.preview(),/256 KiB/)
  let reads=0
  assert.throws(()=>create(idea,{source:{get url(){reads++;return 'test'}}}),/可执行/)
  assert.equal(reads,0)
})

test('浏览器全局模式无需 require、模型或网络，使用同一校验器与确认路径',()=>{
  const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path')
  const sandbox=vm.createContext({URL,TextEncoder,data:JSON.stringify(pack)})
  for(const name of ['build-match','build-calculations','build-schema','agent-library','agent-intent','agent-draft']){
    const file=path.join(__dirname,'../app/'+name+'.js')
    vm.runInContext(fs.readFileSync(file,'utf8'),sandbox,{filename:name})
  }
  assert.equal(vm.runInContext(`
    const pack=JSON.parse(data)
    const e=HexAgentDraft.create('我想玩锤石，核心装甲冲击',pack,{id:'u-b',personal:HexBuildSchema.personal})
    e.confirm(e.preview(),{approved:true,pack}).raw.core[0]
  `,sandbox),'装甲冲击')
})
