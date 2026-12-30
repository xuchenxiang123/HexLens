'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
require('../app/data.js')
require('../app/session.js')
require('../app/engine.js')
const paths=require('../app/paths.js'),draft=require('../app/draft.js')
const D=globalThis.HEX_DATA
test('常规海斗四个分段按原始胜场和样本量排名，不混用全体数据',()=>{
  for(const band of ['all','low','mid','high']){
    const {rows,total}=draft.standings(D,band)
    assert.equal(total,173)
    const row=rows.find(r=>r.hero.name==='亚索')
    const [wins,games]=Match.getHero('亚索').stats[band]
    assert.equal(row.games,games)
    assert.equal(row.rate,wins/games*100)
    assert.equal(row.rank,1+D.champions.filter(h=>{
      const [w,g]=h.stats[band]
      return w*games>wins*g
    }).length)
  }
})
test('同率并列，缺失、非法与不足样本不参与排名，不将未知标成零胜率',()=>{
  const stats=[[3,4],[0,10],[1,1],[6,8],undefined,[2,1],[2,-1],[1.1,3],[0,0],[4,8],[7501,10000]]
  const {rows,total}=draft.standings({lowSample:4,champions:stats.map((high,id)=>({id,stats:{high,all:[10,10]}}))},'high')
  assert.equal(total,5)
  assert.deepEqual(rows.map(r=>r.rank).filter(Boolean),[1,2,2,4,5])
  assert.equal(rows[0].hero.id,10)
  assert.equal(rows[4].rate,0)
  assert.equal(rows[5].rate,100)
  for(const row of rows.slice(6)){assert.equal(row.rate,null);assert.equal(row.games,null)}
})
test('搜索支持英雄名、称号、英文、别名和拼音，保留分段名次',()=>{
  const {rows}=draft.standings(D,'mid')
  for(const text of ['亚索','疾风剑豪','Yasuo','剑豪','jifengjianhao']){
    assert.equal(draft.search(rows,text)[0],rows.find(r=>r.hero.name==='亚索'))
  }
  assert.equal(draft.search(rows,'易')[0].hero.name,'易')
  assert.equal(draft.search(rows,'不存在的英雄').length,0)
  assert.equal(draft.search(rows,'').length,rows.length)
})
test('预选复用现有英雄流派库，仅相同常规对局且明确确认版本后可跟随',()=>{
  const choice={hero:'亚索',pathId:'hit'}
  const live={...Match.blank(),source:'本机对局',hero:'亚索',mode:'KIWI',gamePatch:'26.24'}
  assert.ok(draft.paths(D,choice.hero).rows.some(r=>r.id===choice.pathId))
  assert.deepEqual(draft.resolve(D,choice,live),{confirm:true})
  const valid={...live,pathEdition:paths.edition}
  for(const mode of ['KIWI','ARAM_MAYHEM'])assert.deepEqual(draft.resolve(D,choice,{...valid,mode}),{pathId:'hit',name:'普攻特效'})
  for(const change of [{hero:'阿狸'},{source:'手动局'},{mode:''},{mode:'KIWI_JADE'},{mode:'CLASSIC'},{nonStandard:true},
    {gamePatch:'26.25'},{cardPatch:'16.22'},{cardPool:['回归基本功']},{pathEdition:'old'}]){
    const result=draft.resolve(D,choice,{...valid,...change})
    assert.ok(result.reason,JSON.stringify(change));assert.equal(result.pathId,undefined)
  }
  assert.ok(draft.resolve(D,{...choice,pathId:'tahm'},valid).reason)
  assert.equal(valid.pathId,undefined)
})

test('分档基于同分段全部有效席位，取整边界和并列一致，搜索、备选与小样本不会改变原排名',()=>{
  const stats=Array.from({length:10},(_,i)=>[10-i,10])
  stats[1]=[10,10]
  const book=draft.standings({lowSample:4,champions:[...stats,[1,1],undefined].map((high,i)=>({name:'英雄'+i,stats:{high}}))},'high')
  assert.deepEqual(book.rows.map(row=>row.tier),['T0','T0','T1','T2','T2','T2','T3','T3','T3','T3','',''])
  assert.deepEqual(draft.benchRows(book,['英雄9','英雄10','','英雄0','英雄11']),[
    {hero:'英雄9',rate:10,tier:'T3'},{hero:'英雄10',rate:100,tier:''},{hero:'未收录',rate:null,tier:''},
    {hero:'英雄0',rate:100,tier:'T0'},{hero:'英雄11',rate:null,tier:''}
  ])
  for(const [rank,total] of [[0,3],[-1,2],[4,3],[null,1],[2,NaN]])assert.equal(draft.tier(rank,total),'')
  for(const [name,tier] of [['all','T0'],['high','T1']]){
    const board=draft.standings(D,name)
    assert.equal(draft.benchRows(board,['凯尔'])[0].tier,tier)
    assert.equal(draft.search(board.rows,'凯尔')[0].tier,tier)
    assert.deepEqual(['T0','T1','T2','T3'].map(mark=>board.rows.filter(r=>r.tier===mark).length),[18,34,52,69])
  }
})
