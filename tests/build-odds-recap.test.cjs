'use strict'
// 真实的求值、锁版与局后显示。合成输入不建立连接，不修改资料库或用户快照。
const test=require('node:test'),assert=require('node:assert/strict')
const {compile}=require('../tools/build-catalog.cjs'),pack=compile({at:2026122906})
for(const name of ['engine','session','build-runtime','build-probability','build-odds-ui','experience-odds'])
  require('../app/'+name+'.js')
const D=HEX_DATA,rt=HexBuildRuntime.create(require('../app/paths.js'),pack)
function make(id='ashe',hero='艾希'){
  const s=Match.live({time:185,mode:'KIWI',blue:[{name:hero,items:[],itemIds:[]}],red:[]},Match.blank())
  rt.pin(s)
  s.observation={ended:true,fresh:true,at:185}
  s.pathId=id
  s.pathEdition=rt.paths.edition
  return s
}
const model=(s,p=pack)=>HexBuildOddsUI.history(s,rt.paths.evaluate(D,s),p)
const draw=s=>HexBuildOddsUI.review({get:()=>({s,paths:rt.paths.evaluate(D,s)}),pack:()=>pack,esc:String})
test('候选记录按原位展示，推断不扣池，已确认才满足，试算不改选择和历史',()=>{
  const s=make()
  s.picked=['大法师']
  s.rounds=[{name:'大法师',version:D.version,inferred:true,candidates:['巨人杀手','大法师','灵巧'],
    options:[{name:'灵巧'},{name:'巨人杀手'},{name:'大法师'}]}]
  const before=structuredClone(s),m=model(s)
  assert.deepEqual(m.pending,['大法师'])
  assert.deepEqual(m.owned,[])
  assert.deepEqual(m.seen,[{record:1,slot:2,name:'大法师'}])
  assert.equal(m.rows[0].size,71)
  assert.ok(Math.abs(m.rows[0].chance-3/71)<1e-12)
  assert.match(draw(s),/推断待核.*第 2 格 大法师.*演出未知.*三列.*4\.2%/)
  assert.deepEqual(s,before)
  s.showId='maestro'
  assert.equal(model(s).columns,4)
  assert.match(draw(s),/音乐大师.*4 列.*5\.6%/)
  s.rounds[0].inferred=false
  const done=model(s)
  assert.deepEqual(done.rows,[])
  assert.deepEqual(done.owned,['大法师'])
  assert.doesNotMatch(draw(s),/%|推断待核|成型率/)
  assert.match(draw(s),/必需强化已全部确认/)
})
test('保留锁定目标的原始版本，历史选项、残缺候选和重名不能反推原卡位',()=>{
  const s=make(),old=compile({at:2026122905})
  s.buildBook=HexBuildRuntime.slice(old,s.hero)
  s.rounds=[{name:'大法师',options:[{name:'大法师'}]},{candidates:['大法师','灵巧']},
    {candidates:['灵巧','灵巧','大法师']},{candidates:['未知卡','大法师','灵巧']}]
  assert.equal(model(s).recorded,0)
  assert.deepEqual(model(s).seen,[])
  assert.match(draw(s),/没有可核对的完整卡位.*记录库 2026122905 · 静态池 2026122906/)
  assert.equal(model(s,{...pack,patch:'16.25'}),null)
})
test('组内任选跨三个品质，不把多个独立池百分比相加，持有任一替代后整组退出',()=>{
  const s=make('h16-crown-wish','索拉卡')
  const all=model(s)
  assert.deepEqual(all.rows.map(x=>[x.rarity,x.targets]),[
    ['silver',['纯粹主义者 - 术师']],['gold',['王冠之重']],['prismatic',['尤里卡']]])
  const extra=pack.base.cards.find(c=>c.rarity==='gold'&&c.name!=='王冠之重').name
  s.picked=['尤里卡',extra]
  const remaining=model(s)
  assert.equal(remaining.rows.length,1)
  assert.equal(remaining.rows[0].size,all.rows[1].size-1)
  assert.deepEqual(remaining.rows[0].targets,['王冠之重'])
  assert.equal(remaining.rows[0].rarity,'gold')
  s.picked.push('王冠之重')
  assert.deepEqual(model(s).rows,[])
})
test('无核心、未指定、冲突、不适用、旧版、断线无快照或未结束时不出局后试算',()=>{
  const s=make()
  for(const state of [make('h22-volley'),make(''),{...s,legacyBuilds:true},{...s,buildBook:null},
    {...s,observation:null},{...s,observation:{fresh:true,ended:false}},
    {...s,observation:{fresh:false,ended:true}},{...s,cardPatch:'17.1'},
    {...s,picked:['回归基本功']},{...s,cardPool:['灵巧']}]){
    assert.equal(model(state),null,state.pathId)
    assert.equal(draw(state),'')
  }
})
