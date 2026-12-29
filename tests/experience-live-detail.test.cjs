'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const {scenes,detail,frame,model,channels,allRows,paths}=require('./experience-live-scenes.cjs')
const {setup,hints,names3,names4}=require('./experience-channels.cjs')
const X=require('../app/experience-live.js')
const c=scenes()
const full=v=>Object.values(v).join(' / ')
const check=v=>{
  assert.deepEqual(Object.keys(v),['title','gear','counter'])
  assert.ok(v.title&&v.gear)
  for(const text of Object.values(v)){
    assert.equal(typeof text,'string')
    assert.ok(text.length<=80,text)
    assert.doesNotMatch(text,/[\r\n\u2028\u2029]|待填|必定|无限循环|请在主窗|undefined|NaN|补录|按住 Tab/)
    assert.doesNotMatch(text,/ 或$| 差$| · $| →$/)
  }
}
test('浏览器全局和 CommonJS 一致，只生成三行文字，重复读取不改求值行或事实',()=>{
  assert.equal(X,globalThis.HexExperienceLive)
  const context=vm.createContext({})
  for(const name of ['paths','journey','live'])
    vm.runInContext(fs.readFileSync(require.resolve('../app/experience-'+name+'.js'),'utf8'),context)
  for(const state of Object.values(c)){
    const {row,options}=model(state)
    const json=JSON.stringify([row,options])
    const web=context.HexExperienceLive.detail(row,options)
    assert.equal(JSON.stringify(web),JSON.stringify(X.detail(row,options)))
    assert.equal(JSON.stringify([row,options]),json)
    if(web)check(web)
  }
})
test('只有本局玩家指定的有效行才有详情。中断、结束、同英雄新局、隐藏和极简不自动展开',()=>{
  const {row,options}=model(c.dead)
  for(const v of [null,{},[]])assert.equal(X.detail(v,options),null)
  for(const shape of [{flow:false},{flow:'true'},{checks:null},{available:false},{evidence:'review'},{evidence:'invalid'}])
    assert.equal(X.detail({...row,...shape},options),null)
  for(const patch of [{showGear:false},{showGear:undefined},{scene:'battle'},{scene:'idle'},{scene:'stale'},
    {scene:'ended'},{scene:'dead',mode:'minimal'},{mode:'invalid'}])assert.equal(X.detail(row,{...options,...patch}),null)
  assert.equal(X.detail(row,null),null)
  assert.deepEqual(detail(c.dead,{scene:'inspect',mode:'minimal'}),detail(c.dead))
  assert.deepEqual(detail(c.dead,{mode:'always'}),detail(c.dead))
  assert.equal(detail(c.stale),null)
  assert.equal(X.detail(paths.evaluate(HEX_DATA,c.stale).active,options),null)
  assert.equal(detail({...c.dead,observation:{...c.dead.observation,ended:true}}),null)
  assert.equal(detail({...c.dead,pathId:''}),null)
  const restart=frame('h22-ashe',{old:c.gap,at:1})
  assert.equal(restart.observation.change,undefined)
  assert.doesNotMatch(full(detail(restart)),/42 秒|已购|基础已满足/)
  assert.equal(detail({...restart,pathId:undefined}),null)
})
test('艾希同时保留基础与双槽缺口，通用估算、实际修正和旧值过期分开',()=>{
  for(const state of [c.gap,c.long]){
    const gap=detail(state)
    assert.match(gap.title,/基础已满足 · R 差 42 秒、E 差 42 秒/)
    assert.match(gap.gear,/已购 残疫 · 下件参考 帝国指令/)
    assert.match(gap.counter,/R 需 234 急速、E 需 234 急速.*理论/)
  }
  assert.match(detail(c.long).title,/…/)
  assert.match(detail(c.dead).title,/基础已满足 · 数值待核对/)
  assert.match(detail(c.dead).counter,/^E4 R3 · /)
  assert.match(detail(c.dead).counter,/E 总有效急速、R 总有效急速待核.*估算/)
  assert.doesNotMatch(full(detail(c.dead)),/差 0 秒|理论达标/)
  assert.match(detail(c.unknown).counter,/待核/)
  assert.match(detail(c.theory).title,/理论达标/)
  assert.match(detail(c.theory).counter,/实战效果待核/)
  assert.match(detail(c.expired).counter,/旧修正已停用/)
  assert.doesNotMatch(full(detail(c.expired)),/42 秒/)
  assert.match(detail(c.threshold).counter,/怒法碎晶 ≥ 40.*当前 25，还差 15/)
})
test('灯笼无必需强化。买入、相邻完整读数的升级与移除、过期事件和下件参考不混在一起',()=>{
  assert.match(detail(c.base).title,/无需核心强化/)
  assert.equal(detail(c.base).gear,'缺 凛冬之临 · 下件参考 心之钢')
  assert.equal(detail(c.bought).gear,'已购 凛冬之临、心之钢 · 下件参考 狂徒铠甲')
  assert.match(detail(c.upgrade).gear,/升级 凛冬之临 → 末日寒冬.*下件参考 狂徒铠甲/)
  assert.doesNotMatch(detail(c.upgrade).gear,/缺 |移除|参考 凛冬之临/)
  assert.match(detail(c.stable).gear,/已购 末日寒冬/)
  assert.doesNotMatch(detail(c.stable).gear,/升级|凛冬之临/)
  assert.match(detail(c.sold).gear,/缺 凛冬之临.*移除 末日寒冬/)
  assert.doesNotMatch(detail(c.sold).gear,/卖出/)
  assert.match(detail(c.armor).title,/缺 装甲冲击/)
  assert.equal(detail(c.armor).gear,'下件参考 心之钢')
  assert.match(detail(c.armor).counter,/通用急速估算.*Q2 冷却/)
})
test('半栏、推断、明确冲突、疑似冲突都不升级为已确认，冲突下不给继续出装或试算的暗示',()=>{
  assert.match(detail(c.partial).gear,/装备待核 凛冬之临/)
  assert.match(detail(c.positive).gear,/其余槽位待核.*已购 末日寒冬/)
  for(const state of [c.partial,c.positive]){
    const {row,options}=model(state)
    const view=X.detail(row,{...options,change:c.upgrade.observation.change})
    assert.doesNotMatch(view.gear,/缺 |升级|移除|下件参考/)
  }
  const {row,options}=model(c.base)
  assert.doesNotMatch(X.detail(row,{...options,change:c.upgrade.observation.change}).gear,/升级/)
  assert.match(detail(c.inferred).title,/推断待核 大法师/)
  assert.doesNotMatch(detail(c.inferred).title,/已选|已满足/)
  assert.match(detail(c.conflict).title,/回归基本功冲突/)
  assert.match(detail(c.possible).title,/冲突待核/)
  for(const state of [c.conflict,c.possible])
    assert.doesNotMatch(full(detail(state)),/基础已满足|理论达标|下件参考|急速|差 \d+ 秒/)
})
test('多项必需、单核可替与额外任选组都沿用原检查项。长选项整组换到补充行',()=>{
  assert.match(detail(c.alternate).counter,/已选 · 终极循环往复/)
  assert.doesNotMatch(full(detail(c.alternate)),/缺 终极刷新/)
  assert.match(detail(c.choice).title,/强化 1\/2/)
  assert.match(full(detail(c.choice)),/另选其一 纯粹主义者 - 术师 或 尤里卡/)
  assert.match(detail(c.oneOf).title,/强化 1\/2 · 缺 王冠之重/)
  assert.match(full(detail(c.multi)),/强化 1\/3 · 缺 物理转魔法.*缺 尤里卡/)
  const s=frame('h16-wish')
  assert.match(full(detail(s)),/待选其一 终极刷新 或 终极循环往复/)
})
test('窗口、无边框和独占信号的现有分派。阵亡自动展开，出卡让位，复活撤下，极简只主动看',()=>{
  const result=Object.fromEntries(channels(c).map(r=>[r.id,r.view]))
  for(const id of ['dead','base','upgrade','sold','gap','closed']){
    const view=result[id]
    assert.equal(view.scene,'gear')
    assert.equal(view.tag,'复活前')
    assert.equal(view.gear,detail(id==='closed'?c.base:c[id]).gear)
    assert.ok(!view.status.includes('Ctrl'))
  }
  for(const [id,names] of [['three',names3],['four',names4]]){
    const expected=hints(c.base,names)
    assert.deepEqual(result[id].cards.map(c=>c.name),names)
    assert.deepEqual(result[id].cards.map(c=>c.value),expected.cards.map(c=>c.value))
    assert.deepEqual(result[id].cards.map(c=>c.focus),expected.cards.map(c=>!!c.focus))
  }
  for(const id of ['three','four','revived','minimal','hidden','stale']){
    assert.equal(result[id].gear,'',id)
    assert.equal(result[id].counter,'',id)
    assert.equal(result[id].scene,'idle')
  }
  assert.equal(result.inspect.scene,'check')
  assert.equal(result.inspect.gear,result.dead.gear)
  assert.doesNotMatch(result.stale.status,/42 秒|帝国指令/)
})
test('全量本版可用行均由本人合成帧求值，初始、买入、移除与半栏检查不漏掉必需装备',t=>{
  const ids=new Set(),heroes=new Set()
  let total=0
  allRows((name,s,r,options,v)=>{
    ids.add(r.uid);heroes.add(r.hero);total++
    check(v)
    const checks=r.checks.filter(c=>c.kind==='item')
    if(!r.checks.some(c=>c.kind==='card')&&name==='first')assert.match(v.title,/无需核心强化/,r.uid)
    if(name==='sold'&&options.change?.removed.length)assert.match(v.gear,/移除/,r.uid)
    if(name==='bought'&&checks.length)assert.match(v.gear,/已购/,r.uid)
    if(name==='first'||name==='sold'){
      if(checks.length)assert.match(v.gear,/缺 /,r.uid)
      for(const check of checks)assert.equal(check.state,'missing',r.uid)
    }
    if(name==='partial'){
      assert.doesNotMatch(v.gear,/缺 |移除|下件参考|升级/,r.uid)
      assert.match(v.gear,/待核/,r.uid)
    }
  })
  const eligible=HEX_LIBRARY.builds.filter(b=>!['review','invalid'].includes(b.status))
  assert.equal(ids.size,eligible.length)
  assert.equal(total,eligible.length*4)
  t.diagnostic(JSON.stringify({version:HEX_LIBRARY.version,heroes:heroes.size,rows:ids.size,total}))
})
test('个人替代装备只算一个目标，已达成后不把同组另一件列成下一步',()=>{
  assert.equal(detail(c.either).gear,'缺 凛冬之临 或 心之钢')
  assert.equal(detail(c.original).gear,'已购 凛冬之临 · 下件参考 狂徒铠甲')
  assert.equal(detail(c.substitute).gear,'已购 心之钢 · 下件参考 狂徒铠甲')
  assert.equal(detail(c.simultaneous).gear,'升级 凛冬之临 → 末日寒冬 · 移除 心之钢 · 已购 狂徒铠甲')
  assert.equal(detail(c.many).gear,'已购 残疫等 6 件')
  const prior=frame('h16-wish',{items:['月石再生器','歌之权冠'],picked:['终极循环往复']})
  assert.match(detail(prior).gear,/已购 月石再生器、歌之权冠/)
  assert.doesNotMatch(detail(prior).gear,/升级|参考 耳语头环/)
})
test('个人目标的冷却和每层充能分开显示，未核实的急速不能声称达标或未达标',()=>{
  assert.match(detail(c.cooldown).title,/W 冷却 ≤ 4 秒 未达标/)
  assert.equal(detail(c.cooldown).counter,'当前 12 秒，超出 8 秒')
  assert.match(detail(c.charge).title,/E 每层 ≤ 5 秒 未达标/)
  assert.match(detail(c.charge).title,/个人.*基础已满足.*每层/)
  const {row,options}=model(c.charge)
  const longer=X.detail({...row,displayName:'个人118 · 辅助出门试算',shortName:'个人118·鬼索的狂暴之刃'},options)
  assert.match(longer.title,/个人118.*E 每层 ≤ 5 秒 未达标/)
  assert.equal(detail(c.charge).counter,'当前 40 秒，超出 35 秒')
  assert.match(detail(c.estimate).counter,/W 总有效急速待核.*通用急速仅供估算/)
  assert.doesNotMatch(full(detail(c.estimate)),/未达标|超出|理论达标/)
})
test('合成全程跟局许可后，阵亡和复活不依赖查看键。撤销后窗口与可选快捷键释放',()=>{
  const host=setup(c.alive)
  try{
    const {api}=host
    const payload=s=>({...hints(s),ticket:49})
    api.permit(true,true)
    api.readResult(api.readStart(),c.alive)
    assert.ok(api.start({...payload(c.alive),labels:Object.keys(HEX_DATA.rarities),opening:true}))
    host.focus()
    assert.equal(host.desktop().gear,'')
    for(const state of [c.dead,c.gap]){
      api.update(payload(state))
      const view=host.desktop(),v=detail(state)
      assert.deepEqual([view.scene,view.status,view.gear,view.counter],['gear',v.title,v.gear,v.counter])
      assert.equal(host.keys.has('Control+Alt+G'),false)
      assert.deepEqual(host.panel(),{cards:[]})
    }
    api.update(payload(c.alive))
    assert.equal(host.desktop().gear,'')
    assert.equal(host.desktop().counter,'')
    assert.equal(host.events.some(e=>e.kind==='follow'),false)
    api.permit(false)
    assert.ok(!api.active()&&host.window().isDestroyed())
    assert.equal(host.keys.size,0)
    assert.deepEqual(host.panel(),{cards:[]})
  }finally{host.close()}
})

test('智能模式收起已满足的战斗摘要，三四列脚注仍是指定流派，极简不补提示',()=>{
  for(const names of [names3,names4]){
    const selected=hints(c.upgrade,names)
    assert.match(selected.show,/关注 · 灯笼接应/)
    assert.doesNotMatch(selected.show,/自动匹配/)
    const quiet=hints(c.upgrade,names,'minimal')
    assert.doesNotMatch(quiet.show,/自动匹配|关注 · 灯笼接应/)
    const idle=hints(c.upgrade,[])
    assert.doesNotMatch(idle.show,/自动匹配|关注 · 灯笼接应/)
    const host=setup(c.upgrade)
    try{
      host.offer(names,c.upgrade)
      assert.match(host.desktop().show,/关注 · 灯笼接应/)
      assert.doesNotMatch(host.desktop().show,/自动匹配/)
      assert.deepEqual(host.panel(),require('./experience-channels.cjs').project(host.desktop()))
      assert.equal(host.desktop().gear,'')
      assert.equal(host.desktop().counter,'')
    }finally{host.close()}
  }
})
test('失联和结算清空最后的实时提示、动作和可见装备，不影响最后有效快照',()=>{
  const before=structuredClone(c.dead)
  for(const frame of [c.stale,{...c.dead,observation:{...c.dead.observation,ended:true}}]){
    const v=hints(frame,names4)
    assert.deepEqual(v.cards,[])
    assert.deepEqual(v.options,[])
    assert.equal(v.showGear,false)
    assert.doesNotMatch(JSON.stringify(v),/残疫|艾希|大法师|返还|帝国指令|自动匹配/)
  }
  assert.deepEqual(before,c.dead)
  assert.match(hints(c.dead).gear,/已购 残疫/)
})
