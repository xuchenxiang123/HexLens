'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
require('../app/data.js')
const Engine=require('../app/engine.js')
require('../app/session.js')
const {decodeLive}=require('../app/game.cjs')
const P=require('../app/paths.js'),D=globalThis.HEX_DATA,M=globalThis.Match
const evaluate=(hero,rest={})=>P.evaluate(D,{...M.blank(),hero,...rest})

test('按英雄和本版单卡样本筛选，禁止把其他英雄的案例当作通用路线',()=>{
  const names=new Set(),cards=new Set(),heroes=new Set()
  for(const h of D.champions){
    const {rows,active}=evaluate(h.name)
    assert.ok(rows.length)
    assert.equal(active,undefined)
    for(const r of rows){
      assert.ok(r.core.length)
      names.add(r.id)
      if(r.hero){assert.equal(r.hero,h.name);heroes.add(r.hero)}
      for(const n of [...r.core,...r.side]){
        assert.ok(D.rarities[n]&&h.augments[n].all[1]>=D.lowSample,n)
        cards.add(n)
      }
      assert.ok(r.gear.every(n=>Object.hasOwn(D.itemTypes,n)))
    }
  }
  assert.equal(names.size,20)
  assert.equal(heroes.size,9)
  assert.equal(cards.size,79)
  for(const n of ['暴击飞弹','大招工具人','电涌力场'])assert.equal(cards.has(n),false)
  const garen=evaluate('盖伦',{pathId:'mana',candidates:['蓝色屏障'],picked:['溢流']})
  assert.equal(garen.rows.some(r=>r.id==='mana'),false)
  assert.equal(garen.active,undefined)
})

test('不靠候选或装备猜已选，手动关注不改变本轮分数或原卡位',()=>{
  const s=M.demo(),first=Engine.analyze(D,s)
  assert.equal(P.evaluate(D,s).active.id,'hit')
  s.pathId='crit'
  const v=P.evaluate(D,s)
  assert.equal(v.manual,true)
  assert.equal(v.active.hits.length,0)
  assert.equal(v.active.status,'仅有搭配')
  assert.equal(P.card(v,'双发快射').role,'核心')
  assert.deepEqual(Engine.analyze(D,s),first)
  delete s.pathId
  M.removePick(s,'灵巧')
  s.candidates=['灵巧','双发快射','回归基本功']
  assert.equal(P.evaluate(D,s).active,undefined)
  M.pick(s,'灵巧',Engine.analyze(D,s))
  assert.equal(P.evaluate(D,s).active.id,'hit')
  M.undoPick(s)
  assert.equal(P.evaluate(D,s).active,undefined)
  s.pathId='burn';M.choose(s,'blue',0,'普朗克')
  assert.equal(s.pathId,undefined)
})

test('推断与实选分开，已确认核心才启用英雄具体玩法；同名异 ID 不认',()=>{
  const s={...M.blank(),hero:'卡莎',picked:['虚幻武器'],rounds:[{name:'虚幻武器',inferred:true}]}
  assert.equal(P.evaluate(D,s).active,undefined)
  assert.equal(P.evaluate(D,{...s,pathId:'kaisa'}).active.status,'核心待核对')
  s.rounds[0].inferred=false
  assert.equal(P.evaluate(D,s).active.id,'kaisa')
  s.unratedCards=['虚幻武器']
  assert.equal(P.evaluate(D,s).active,undefined)
  assert.equal(P.card(P.evaluate(D,s),'虚幻武器'),null)
  assert.equal(evaluate('锤石',{picked:['装甲冲击']}).active.id,'thresh')
  assert.equal(evaluate('崔斯特',{picked:['反冲']}).active.id,'twisted')
  assert.equal(evaluate('布兰德',{picked:['炼狱导管']}).active.id,'brand')
  assert.equal(evaluate('贾克斯',{picked:['秘术冲拳']}).active.id,'jax')
})

test('本版玩法冲突只标实际需要大招的卡，保留已购装备事实',()=>{
  const gp=evaluate('普朗克',{picked:['回归基本功']})
  assert.equal(gp.active.id,'barrel')
  assert.equal(P.card(gp,'你摸不到').conflict,'大招已封锁')
  assert.equal(P.card(gp,'双发快射').conflict,'')
  const lucian=evaluate('卢锡安',{picked:['珠光手镯']})
  assert.notEqual(lucian.active?.id,'lucian')
  assert.equal(P.card(lucian,'回归基本功').conflict,'')
  const v=evaluate('卢锡安',{pathId:'lucian',picked:['回归基本功']})
  assert.equal(v.active.status,'条件冲突')
  assert.equal(P.card(v,'关键暴击').conflict,'')
  const tahm=evaluate('塔姆',{picked:['钢化你心'],items:['心之钢'],preferences:{exclude:['心之钢','裂隙制造者']}})
  assert.equal(tahm.active.status,'待转化装备')
  assert.deepEqual(tahm.active.owned,['心之钢'])
  assert.ok(!tahm.active.gear.includes('裂隙制造者'))
})

test('国服公告版本、数据补丁、词库、活动、经典、旧复盘各自检查',()=>{
  const live={...M.demo(),source:'本机对局',mode:'KIWI'}
  assert.equal(P.evaluate(D,live).confirm,true)
  live.pathEdition=P.edition
  for(const gamePatch of ['16.24','26.24'])assert.ok(P.evaluate(D,{...live,gamePatch}).active)
  for(const extra of [{mode:'kiwi_jade'},{mode:'ARAM'},{mode:'CHERRY'},{nonStandard:true},{gamePatch:'16.25'},{cardPatch:'16.23'}]){
    const x={...live,...extra}
    assert.equal(P.evaluate(D,x).rows.length,0)
    assert.equal(Engine.card(D,x,'秘术冲拳').score,null)
  }
  assert.ok(P.evaluate({...D,version:'16.25'},live).reason)
  assert.ok(P.evaluate(D,{...live,rounds:[{version:'16.21'}]}).reason)
  assert.ok(P.evaluate(D,{...live,pathEdition:'16.23-normal'}).reason)
})

test('能从接口读到补丁或特殊队列时使用白名单字段，换局不继承手动选择和版本确认',()=>{
  const gameData={gameMode:'KIWI',gameTime:11,gameVersion:'16.24.123.456',queueId:2410}
  const p={team:'ORDER',riotId:'test',championName:'亚索',scores:{kills:0,deaths:0,assists:0,creepScore:0},items:[]}
  const raw={gameData,allPlayers:[p],activePlayer:p}
  const live=M.live(decodeLive(raw),M.blank())
  assert.equal(live.gamePatch,'16.24')
  assert.equal(live.nonStandard,true)
  const old={...live,pathId:'hit',pathEdition:P.edition}
  assert.equal(M.live(decodeLive(raw),old).pathId,'hit')
  Object.assign(gameData,{gameTime:1,queueId:2400,gameVersion:'bad data'})
  const next=M.live(decodeLive(raw),old)
  for(const name of ['nonStandard','gamePatch','pathId','pathEdition'])assert.equal(next[name],undefined)
  assert.equal(P.evaluate(D,next).confirm,true)
})
