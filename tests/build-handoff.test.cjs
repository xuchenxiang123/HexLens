'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
for(const name of ['data','engine','session','paths','build-match','build-runtime','build-calculations'])require('../app/'+name+'.js')
const pack={...require('../data/build-version.json'),base:require('../data/mechanics.json')}
const schema=require('../app/build-schema.js')
const X=require('../app/experience-paths.js'),A=require('../app/agent-context.js')
function plan(variation,goal){
  const raw={hero:'艾希',name:'试验组合',slots:['E','R'],calculators:[{kind:'archmage',...goal}],...variation}
  const {row}=schema.personal(raw,pack,{id:'u-test',patch:pack.patch})
  const rt=HexBuildRuntime.create(HexPaths,{...pack,builds:[row]})
  const s={...Match.blank(),hero:row.hero,pathId:row.id,picked:['灵巧']}
  rt.pin(s)
  s.buildInputs={[row.id]:{rankE:4,rankR:3,hasteE:234,hasteR:234}}
  return {row,rt,s,read:()=>rt.paths.evaluate(HEX_DATA,s)}
}
test('强制互刷的路径声明可编辑，开局、卡位、详情、缺口与上下文读取实际必需卡',()=>{
  for(const variation of [{core:['大法师'],alt:['灵巧']},{core:['灵巧'],alt:['大法师']},
    {anyOf:[['灵巧','大法师']]},{side:['大法师']}]){
    const {row,rt,s,read}=plan(variation,{goal:'mutual'})
    const v=read(),r=v.active
    assert.equal(r.status,'缺 大法师')
    assert.deepEqual(r.core,['大法师']);assert.deepEqual(r.side,[])
    assert.equal(X.brief(r,{scene:'start'}).status,'必需 大法师')
    assert.equal(rt.paths.card(v,'大法师').role,'核心')
    assert.notEqual(rt.paths.card(v,'灵巧')?.focus,true)
    const detail=X.detail(r,{active:true,manual:true,open:true})
    assert.match(detail,/必需强化/);assert.doesNotMatch(detail,/可替为|灵巧|可选搭配/)
    for(const k of Object.keys(variation))assert.deepEqual(row[k],variation[k])
    s.rounds=[{name:'大法师',inferred:true}];s.picked=['大法师']
    assert.deepEqual(read().active.inferred,['大法师'])
    assert.deepEqual(A.context(read()).inferred,['大法师'])
    assert.equal(read().active.complete,false)
    s.rounds=[];assert.equal(read().active.complete,true)
  }
})
test('只作参考的互刷试算不收窄替代关系',()=>{
  const {read,rt}=plan({core:['大法师'],alt:['灵巧']})
  const v=read()
  assert.equal(v.active.complete,true)
  assert.equal(rt.paths.card(v,'灵巧').role,'替代')
  assert.match(X.brief(v.active,{scene:'start'}).status,/可替为灵巧/)
})
