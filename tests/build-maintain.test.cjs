'use strict'
// 只构建内存与临时目录内的演练包，不写入工作树、应用配置或真实资料。
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const C=require('../tools/build-catalog.cjs'),M=require('../tools/build-maintain.cjs')
const P=require('../app/build-package.cjs'),S=require('../app/build-schema.js')
const base=C.compile({at:2026122902}),target='h412-lantern'
const get=(p,id=target)=>p.builds.find(r=>r.id===id)
const plan=(p=base)=>({from:p.version,version:p.version+1,updated:p.updated,changes:{}})
const edit=(p=base,id=target,set={})=>({revision:get(p,id).revision,checked:p.updated,reason:'隔离演练，重新核对适配条件。',set})
const make=(a,p=base)=>M.build(p,a,C.prepare,HEX_DATA)
test('维护既有流派的核心、装备、顺序和成型条件时重新生成引用与样本，历史前缀不变',()=>{
  const draft=plan(),old=get(base),hash=P.fingerprint(base)
  draft.changes[target]=edit(base,target,{core:[old.side[0]],side:old.side.slice(1),order:[...old.order].reverse(),
    gear:['心之钢','凛冬之临'],conditions:[{key:'shieldTimes',op:'atLeast',target:2,integer:true,label:'护盾次数'}]})
  const {pack,diff}=make(draft)
  const row=get(pack)
  assert.deepEqual(diff.modified,[target])
  assert.deepEqual(row.history.slice(0,-1),old.history)
  assert.equal(row.revision,draft.version)
  assert.deepEqual(row.dependencies,S.references(row,S.mapping(pack)))
  assert.deepEqual(row.sample,S.sample(HEX_DATA.champions.find(x=>x.id===412),row.order))
  assert.match(row.popularity,/热度待复核/)
  assert.equal(P.fingerprint(base),hash)
  assert.deepEqual(P.decode(P.encode(pack),base,HEX_DATA),pack)
})
test('新增条目、失效和重新启用分别生成差异，方案不得重写历史、伪造证据或升级已变更的行',()=>{
  const a=plan(),copy=get(base)
  const row=Object.fromEntries(S.fields.split(' ').filter(k=>Object.hasOwn(copy,k)).map(k=>[k,copy[k]]))
  a.additions=[{row:{...row,id:'trial-only',name:'演练灯笼'},checked:a.updated,reason:'仅核对新增。'}]
  a.changes[target]=edit(base,target,{status:'invalid'})
  const {pack,diff}=make(a)
  assert.deepEqual(diff.invalidated,[target])
  assert.deepEqual(diff.added,['h412-trial-only'])
  assert.equal(get(pack,'h412-trial-only').history.length,1)
  const b=plan(pack)
  b.changes[target]=edit(pack,target,{status:'theory'})
  assert.deepEqual(make(b,pack).diff.restored,[target])
  assert.throws(()=>make(b),/基线/)
  b.changes[target].revision--
  assert.throws(()=>make(b,pack),/修订号/)
  for(const [set,pattern] of [[{history:[]},/派生/],[{hero:'艾希'},/编号/],[{id:'h22-ashe'},/编号/],
    [{status:'verified',verifiedPatch:'26.24'},/验证记录/],[{tags:['当前热门']},/热度证据/],
    [{core:['无效测试卡']},/未识别/],[{calculators:[{kind:'new-code'}]},/计算器/]]){
    const change=plan()
    change.changes[target]=edit(base,target,set)
    assert.throws(()=>make(change),pattern)
  }
  assert.throws(()=>make({...a,script:'untrusted'}),/未知字段/)
  assert.throws(()=>make(plan()),/没有维护内容/)
})
test('机制变更定位旧新依赖，未逐一核对不能写出。仅用合成参数，不改变真实互刷公式',()=>{
  const a=plan(),pairs=base.base.parameters.archmage.pairs
  a.base={parameters:{archmage:{ratio:0.29,pairs}}}
  assert.throws(()=>make(a),/基础版本/)
  a.baseVersion='16.24.1-2'
  assert.throws(()=>make(a),e=>['h22-ashe','h107-roar'].every(id=>e.message.includes(id)))
  a.changes['h22-ashe']=edit(base,'h22-ashe')
  assert.throws(()=>make(a),/h107-roar/)
  a.changes['h107-roar']=edit(base,'h107-roar',{status:'review'})
  const {diff,pack}=make(a)
  assert.deepEqual(diff.changed,['calc:archmage'])
  assert.deepEqual(Object.keys(diff.affected).sort(),['h107-roar','h22-ashe'])
  assert.deepEqual(diff.invalidated,['h107-roar'])
  assert.equal(pack.base.parameters.archmage.ratio,0.29)
  assert.equal(base.base.parameters.archmage.ratio,0.3)
  a.base.parameters.archmage.pairs={}
  assert.throws(()=>make(a),/互刷组合/)
  a.base.parameters.archmage={ratio:1.1,pairs}
  assert.throws(()=>make(a),/参数/)
})
test('命令行默认只读，可串接旧包和新维护方案，写入失败或已有文件不会覆盖原包',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-maintain-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const cli=(...args)=>spawnSync(process.execPath,[path.resolve(__dirname,'../tools/build-catalog.cjs'),...args],
    {cwd:dir,encoding:'utf8',timeout:30000})
  const input=path.join(dir,'source.hxb'),output=path.join(dir,'trial.hxb'),a=plan()
  a.changes[target]=edit(base,target,{risk:'只在隔离演练中使用。'})
  fs.writeFileSync(input,P.encode(base))
  fs.writeFileSync(path.join(dir,'trial.json'),JSON.stringify(a))
  const args=['--from',input,'--plan','trial.json']
  const before=cli(...args)
  assert.equal(before.status,0,before.stderr)
  assert.deepEqual(JSON.parse(before.stdout).maintenance.modified,[target])
  assert.deepEqual(fs.readdirSync(dir).sort(),['source.hxb','trial.json'])
  const result=cli(...args,'--output',output)
  assert.equal(result.status,0,result.stderr)
  const verified=C.read(output,base),digest=P.digest(fs.readFileSync(output))
  assert.equal(verified.version,a.version)
  assert.equal(JSON.parse(result.stdout).sha256,digest)
  assert.notEqual(cli(...args,'--output',output).status,0)
  assert.equal(P.digest(fs.readFileSync(output)),digest)
  assert.deepEqual(fs.readFileSync(input),P.encode(base))
  assert.notEqual(cli('--from',input).status,0)
  assert.notEqual(cli('--from',output,'--plan','trial.json','--output','wrong.hxb').status,0)
  assert.equal(fs.existsSync(path.join(dir,'wrong.hxb')),false)
})
