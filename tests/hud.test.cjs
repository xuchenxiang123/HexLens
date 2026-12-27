'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const m of ['data','engine','session','paths','card-tips','insights','hud'])require('../app/'+m+'.js')
const D=globalThis.HEX_DATA,M=globalThis.Match,P=globalThis.HexPaths,H=globalThis.HexHUD
const offer=['回归基本功','你摸不到','双发快射']
const gp=()=>({...M.blank(),source:'本机对局',hero:'普朗克',mode:'KIWI',pathId:'barrel',pathEdition:P.edition,candidates:[...offer]})
const hud=(s,opts)=>H.build(s,Engine.analyze(D,s),P.evaluate(D,s),{names:s.candidates,...opts})

test('本版卡池机制短句全覆盖，不把流派以外的单卡塞进流派',()=>{
  const entries=[...Object.entries(P.cues),...Object.entries(HexCardTips)]
  assert.deepEqual(entries.map(([n])=>n).sort(),Object.keys(D.rarities).sort())
  for(const [,c] of entries)assert.ok(c&&c.length<=16&&!/[%％]/.test(c),c)
  const s={...gp(),hero:'亚索',candidates:['狂徒豪气','巨人杀手','泰坦的坚决']}
  const [c]=hud(s).cards
  assert.match(c.why,/双抗/)
  assert.doesNotMatch(c.note,/生命转伤/)
  assert.ok(!Engine.cardContext(D,{...s,picked:['狂徒豪气']},'重量级打击手').includes('已有生命值路线'))
})

test('选前按游戏原序对齐，换牌原位保留空格，已封锁的大招触发条件醒目显示',()=>{
  const s=gp()
  const {cards}=hud(s)
  assert.deepEqual(cards.map(c=>c.name),offer)
  assert.deepEqual(cards.map(c=>c.value),['S','D','C'])
  assert.deepEqual(cards.map(c=>c.rarity),['prismatic','prismatic','prismatic'])
  assert.deepEqual(cards.map(c=>c.focus),[true,false,false])
  for(const pathId of ['barrel','ult','crit',''])assert.deepEqual(hud({...s,pathId}).options,['barrel','ult','crit'])
  assert.match(cards[0].why,/失去大招炮幕/)
  assert.match(cards[0].note,/火药桶专精.*核心/)
  assert.match(cards[1].why,/自身免伤/)
  assert.match(cards[2].why,/攻击特效/)
  const names=['关键暴击','','你摸不到','循环往复']
  M.pick(s,offer[0],Engine.analyze(D,s))
  const next=hud(s,{partial:true,names}).cards
  assert.deepEqual(hud(s,{partial:true,names}).options,[])
  assert.deepEqual(next.map(c=>c.name),names)
  assert.equal(next[1].value,'')
  assert.equal(next[2].caution,true)
  assert.match(next[2].note,/大招已封锁/)
  assert.ok(!next[2].focus)
})

test('选后只有点击推断时显示核对指引，计分板确认后才说明已获核心与代价',()=>{
  const s=gp(),name=offer[0]
  M.pick(s,name,Engine.analyze(D,s))
  s.rounds[0].inferred=true
  const first=H.receipt(s,P.evaluate(D,s),'推断已选 · '+name)
  assert.match(first.detail,/核心待核对/)
  assert.match(first.tip,/Tab/)
  M.mergeOwned(s,[name])
  const next=H.receipt(s,P.evaluate(D,s),'计分板识别 · '+name)
  assert.match(next.detail,/已有核心/)
  assert.match(next.tip,/放弃大招/)
  assert.deepEqual(H.receipt(s,P.evaluate(D,s),'已记录 · 灵巧'),{})
})

test('未知版本不套流派，已知不匹配时关闭相关提示和版本确认入口',()=>{
  const s=gp()
  delete s.pathEdition
  assert.ok(hud(s).confirm)
  assert.ok(hud(s).cards.every(c=>!c.rarity))
  assert.ok(!hud(s).cards[0].focus)
  for(const mismatch of [{gamePatch:'16.25'},{nonStandard:true},{mode:'KIWI_JADE'},{cardPatch:'16.23'}]){
    const view=hud({...gp(),...mismatch})
    assert.equal(view.confirm,false)
    assert.equal(view.gear,undefined)
    assert.ok(view.cards.every(c=>!c.focus&&c.value==='—'))
    assert.ok(view.cards.every(c=>!c.rarity))
    assert.doesNotMatch(JSON.stringify(view),/失去大招|火药桶专精/)
  }
  const v=hud({...gp(),unratedCards:[offer[0]]})
  assert.equal(v.cards[0].value,'—')
  assert.equal(v.cards[0].rarity,'')
  assert.ok(!v.cards[0].focus)
})

test('装备以队友当前持有为准，重伤覆盖只表达为条件，开关关掉后不发装备',()=>{
  const s=M.demo()
  assert.match(hud(s).title,/蒙多医生、索拉卡/)
  s.blue[2].items=['莫雷洛秘典']
  const v=hud(s)
  assert.match(v.title,/阿狸已有重伤装.*能否覆盖蒙多/)
  assert.match(v.gear,/覆盖不足.*凡性的提醒/)
  assert.match(v.counter,/覆盖稳定.*育恩塔尔/)
  assert.doesNotMatch(JSON.stringify(v),/[％%]/)
  const off=hud(s,{showGear:false})
  assert.ok(!off.gear&&!off.counter&&!off.title&&!off.show.includes('已购'))
  s.blue[2].items=[]
  assert.doesNotMatch(hud(s).title,/阿狸/)
})

test('当帧复活或状态缺失时收起复活前信息，同局死亡数不能维持展开',()=>{
  const f={time:120,mode:'KIWI',blue:[{name:'亚索',items:[],itemIds:[],d:1}],red:[]}
  const s=M.live({...f,isDead:true},M.blank())
  assert.equal(hud(s).dead,true)
  assert.equal(hud(M.live({...f,isDead:false},s)).dead,false)
  assert.equal(hud(M.live(f,s)).dead,false)
})
