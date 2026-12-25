'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
require('../app/data.js')
require('../app/session.js')
const {Match,HEX_DATA:db}=globalThis
const {analyze,card}=require('../app/engine.js')
const {matchCards}=require('../app/game.cjs')
const {Tracker}=require('../app/tracking.js')
const lexicon={names:['秘术冲拳','新版强化','泰坦的坚决'],unrated:['新版强化'],patch:db.version,release:db.seq+1}

test('本局绑定后，后续更新只影响新局。停用项无法入选，同版本新增项可记录但没有旧分',()=>{
  const s=Match.demo()
  Match.bindPool(s,lexicon)
  Match.bindPool(s,{...lexicon,names:['意外切换']})
  assert.deepEqual(s.cardPool,lexicon.names)
  assert.notEqual(s.cardPool,lexicon.names)
  assert.ok(card(db,s,'秘术冲拳').games>0)
  assert.equal(card(db,s,'巨人杀手').score,null)
  assert.throws(()=>Match.pick(s,'巨人杀手',analyze(db,s)),/无效/)
  s.candidates=lexicon.names
  Match.pick(s,'新版强化',analyze(db,s))
  assert.ok(s.picked.includes('新版强化'))
  assert.equal(s.rounds.at(-1).options.find(o=>o.name==='新版强化').rate,null)
  assert.ok(analyze(db,s).cards.every(r=>lexicon.names.includes(r.name)))
})
test('跨补丁、同名换编号均不沿用旧统计，离线示例不受影响',()=>{
  const first=Match.demo()
  Match.bindPool(first,{...lexicon,patch:db.version+'.next'})
  assert.ok(analyze(db,first).cards.every(r=>!r.games&&r.score===null&&r.rate===null))
  const second=Match.demo()
  Match.bindPool(second,{...lexicon,unrated:['秘术冲拳']})
  assert.equal(card(db,second,'秘术冲拳').score,null)
  assert.ok(card(db,Match.demo(),'秘术冲拳').games>0)
})
test('同版本单次扫描区分中英文感叹号、保留重名卡并核对任务前缀',()=>{
  const labels=['罪恶快感','罪恶快感！','海牛阿福的勇士']
  const rows=['罪恶快感','罪恶快感!','任务：海牛阿福的勇士'].map((text,slot)=>({slot,text}))
  assert.deepEqual(matchCards(labels,rows,true),labels)
})
test('当前常规卡池每个精确标题均可在原列确认，覆盖符号差异',()=>{
  const centers=[.31,.5,.69]
  const tracker=new Tracker(Match.cards)
  for(const name of Match.cards){
    tracker.reset()
    const titles=Match.cards.filter(n=>n!==name).slice(0,2)
    titles.splice(1,0,name)
    const msg={panel:'open',centers,columns:3,rect:{x:0,y:0,w:1920,h:1080},
      lines:titles.map((text,i)=>({text,x:centers[i]-.04,y:.396,w:.08,h:.024}))}
    tracker.frame({...msg,seq:1},0)
    assert.equal(tracker.frame({...msg,seq:2},185)?.slots[1].name,name)
  }
})
