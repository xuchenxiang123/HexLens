'use strict'
// 直接从主控已校验数据构造体验流程。样例不改包、存档或用户收藏。
const test=require('node:test'),assert=require('node:assert/strict')
const {compile}=require('../tools/build-catalog.cjs')
const pack=compile(),pilot=compile({pilot:true})
for(const name of ['engine','session','insights','card-tips','build-runtime'])require('../app/'+name+'.js')
const legacy=require('../app/paths.js')
const D=globalThis.HEX_DATA,M=globalThis.Match,B=globalThis.HexBuildMatch
const runtime=HexBuildRuntime.create(legacy,pack)
const paths=globalThis.HexPaths=runtime.paths
const draft=require('../app/draft.js'),hud=require('../app/hud.js'),X=require('../app/experience-paths.js')
const library=require('../app/agent-library.js')
const frame=(name,time,items=[],isDead=false)=>({time,isDead,mode:'KIWI',blue:[{name,items,itemIds:[]}],red:[]})
const normal=r=>!['review','invalid'].includes(r.status)
const heroes=[...new Set([...pilot.builds,...pack.builds].map(r=>r.hero))]
const cards=Object.keys(D.rarities)
function handoff(source,id){
  const hero=source.hero
  const s=M.live(frame(hero,100),M.blank())
  runtime.pin(s)
  const choice={hero,pathId:id,round:33,edition:paths.edition},follow={state:'playing',round:33}
  const plan=draft.handoff(D,choice,s,follow)
  assert.equal(plan.pathId,id,source.id)
  assert.equal(plan.edition,paths.edition)
  assert.ok(!draft.handoff(D,choice,s,{...follow,round:34}).pathId)
  assert.ok(!draft.handoff(D,choice,{...s,nonStandard:true},follow).pathId)
  assert.ok(!draft.handoff(D,choice,{...s,cardPatch:'17.1'},follow).pathId)
  s.pathId=plan.pathId;s.pathEdition=plan.edition
  return s
}
function sameOrder(s,r){
  const related=B.groupsOf(r)[0]?.[0]||r.side[0]||cards[0]
  // 保证目标格与计算分排名无关。组内抽一张作为演练输入，未使用真实局内画面。
  for(const n of [3,4]){
    const names=cards.filter(c=>c!==related).slice(0,n-1)
    names.splice(n===3?1:3,0,related)
    s.candidates=names
    const before=paths.evaluate(D,s)
    assert.equal(before.active.uid,r.id)
    assert.deepEqual(before.active.hits,[])
    const res=Engine.analyze(D,s)
    const untouched=Engine.analyze(D,{...s,pathId:''})
    assert.deepEqual(res.cards,untouched.cards)
    const hints=hud.build(s,res,before,{names})
    assert.deepEqual(hints.cards.map(c=>c.name),names)
    assert.deepEqual(hints.cards.map(c=>c.value),names.map(name=>res.cards.find(c=>c.name===name)?.grade||'—'))
    M.pick(s,related,res)
    const taken=paths.evaluate(D,s).active
    if(B.groupsOf(r).length)assert.ok(taken.hits.includes(related),r.id)
    assert.ok(M.undoPick(s))
    assert.deepEqual(s.candidates,names)
    assert.deepEqual(paths.evaluate(D,s).active.checks,before.active.checks)
  }
  s.candidates=[]
}
function lifecycle(s,r){
  const before=paths.evaluate(D,s).active
  const dead=M.live(frame(s.hero,120,r.gear,true),s)
  const v=paths.evaluate(D,dead)
  assert.equal(v.active.uid,r.id)
  assert.equal(hud.build(dead,Engine.analyze(D,dead),v).dead,true)
  assert.ok(X.brief(v.active,{scene:'dead'}).title)
  for(const item of r.gear)assert.ok(v.active.owned.includes(item),r.id+' 必需装备 '+item)
  const revived=M.live(frame(s.hero,122),dead)
  const after=paths.evaluate(D,revived)
  assert.equal(hud.build(revived,Engine.analyze(D,revived),after).dead,false)
  assert.equal(X.brief(after.active,{scene:'battle'}).detail,'')
  assert.deepEqual(after.active.checks,before.checks)
  const saved=JSON.parse(JSON.stringify(dead))
  const old=paths.evaluate(D,saved).active
  assert.deepEqual(X.brief(old,{scene:'review'}),X.brief(v.active,{scene:'review'}))
  assert.doesNotMatch(X.detail(old,{readOnly:true}),/data-a=|<button/)
  const next=M.live(frame(s.hero,2),revived)
  assert.ok(!next.pathId&&!next.buildInputs&&!next.buildBook)
  // 新局先要求重认版本，此时尚无关注结果。重新确认版本后也不能继承上局选择。
  const waiting=paths.evaluate(D,next)
  assert.equal(waiting.confirm,true)
  assert.deepEqual(waiting.rows,[])
  assert.equal(waiting.active,undefined)
  assert.equal(paths.evaluate(D,{...next,pathEdition:paths.edition}).manual,false)
}
function verify(hero){
  const rows=pack.builds.filter(r=>r.hero===hero)
  const found=library.find(pack,{hero,limit:20})
  assert.equal(found.total,rows.length,hero)
  const plans=draft.paths(D,hero).rows
  const testable=rows.filter(normal)
  assert.ok(testable.length>0,hero)
  assert.equal(plans.filter(r=>r.flow).length,testable.length)
  for(const r of rows){
    const record=found.rows.find(v=>v.uid===r.id)
    assert.ok(record,r.id+' 图鉴')
    assert.equal(record.evidence,r.status)
    assert.deepEqual(record.groups,B.groupsOf(r))
    const allowed=plans.find(p=>p.uid===r.id)
    if(!normal(r)){
      assert.equal(allowed,undefined)
      const blank={...M.blank(),hero}
      const research=B.evaluate(r,blank,B.evidence(D,blank),runtime.current(hero))
      assert.doesNotMatch(X.detail(research),/data-a=/)
      continue
    }
    assert.equal(allowed.id,B.idOf(r))
    const start=X.brief(allowed,{scene:'start'})
    assert.equal(start.title,r.name)
    if(!record.groups.length)assert.equal(start.status,'无需核心强化')
    assert.ok(!start.status.includes('核心任选'))
    const s=handoff(r,allowed.id)
    const view=paths.evaluate(D,s)
    assert.ok(view.manual)
    assert.equal(view.active.uid,r.id)
    runtime.prefer({favorites:[r.id]})
    const marked=paths.evaluate(D,s)
    assert.deepEqual(marked.rows.filter(t=>t.favorite).map(t=>t.uid),[r.id])
    assert.deepEqual(B.query(marked.rows.filter(t=>t.flow),{tag:'我的收藏',favorites:[r.id]}).map(t=>t.uid),[r.id])
    assert.match(X.detail(marked.active),/aria-pressed="true"/)
    runtime.prefer({})
    assert.equal(paths.evaluate(D,s).active.favorite,false)
    assert.deepEqual(view.active.checks,marked.active.checks)
    sameOrder(s,r)
    lifecycle(s,r)
  }
}
test('每位英雄均有可读条目，未锁定流派库的旧档保留原解释',()=>{
  assert.deepEqual([...heroes].sort(),D.champions.map(c=>c.name).sort())
  assert.equal(new Set(pack.builds.map(r=>r.id)).size,pack.builds.length)
  for(const hero of heroes){
    const snapshot={...M.blank(),hero,legacyBuilds:true}
    assert.deepEqual(paths.evaluate(D,snapshot),legacy.evaluate(D,snapshot))
  }
})
let start=0
for(const end of new Set([new Set(pilot.builds.map(r=>r.hero)).size,50,100,heroes.length])){
  const group=heroes.slice(start,end)
  const count=pack.builds.filter(r=>group.includes(r.hero)&&normal(r)).length
  test('累计 '+end+' 位 · 本批 '+group.length+' 位 / '+count+' 条跟随路径，图鉴、收藏、选人到复盘',()=>{
    for(const hero of group)verify(hero)
  })
  start=end
}

const catalog=require('../app/experience-catalog.js'),odds=require('../app/experience-odds.js')
const {simulate}=require('../app/build-probability.js')
const {shows}=require('../data/mechanics.json')
test('图鉴按主窗顺序逐页展示，英雄、证据、收藏与当前路线各自独立',()=>{
  const source=pack.builds.slice().reverse()
  for(let start=0;start<source.length;start+=12){
    const rows=source.slice(start,start+12),current=rows.find(normal),star=rows.at(-1)
    const input={rows,total:source.length,hero:current?.hero,activeId:current?.id,favorites:[star.id]}
    const before=JSON.stringify(input)
    const view=catalog.model(input)
    assert.equal(JSON.stringify(input),before)
    assert.equal(view.total,source.length)
    assert.deepEqual(view.rows.map(r=>r.id),rows.map(r=>r.id))
    assert.deepEqual(view.rows.filter(r=>r.current).map(r=>r.id),current?[current.id]:[])
    assert.deepEqual(view.rows.filter(r=>r.favorite).map(r=>r.id),[star.id])
    for(const [i,r] of rows.entries()){
      const item=view.rows[i]
      assert.equal(item.evidence,B.labels[r.status])
      assert.equal(item.readOnly,!normal(r))
      assert.equal(item.sameHero,r.hero===current?.hero)
      assert.equal(item.sample.note,r.popularity)
      if(r.sample){
        assert.ok(item.sample.title.includes(r.sample.ordered?'同序':'不分顺序'))
        assert.ok(item.sample.title.includes(r.sample.games.toLocaleString('zh-CN')))
        assert.ok(item.sample.order.endsWith(r.order.slice(0,3).join(r.sample.ordered?' → ':'、')))
        assert.match(item.sample.order,/全体|前 5%|中分|娱乐/)
      }else assert.equal(item.sample.title,'缺少三件套样本')
      for(const name of r.gear)assert.ok(item.gear.includes(name))
    }
  }
})
test('旧兼容 ID 不能串到库收藏，复核、失效及未知条目不会标为本局关注',()=>{
  const saved=pack.builds.find(r=>r.legacyId)
  const view=(r,config={})=>catalog.model({rows:[r],total:1,activeId:r.id,favorites:[r.id],...config}).rows[0]
  const wrong=view(saved,{activeId:saved.legacyId,favorites:[saved.legacyId]})
  assert.ok(!wrong.current&&!wrong.favorite)
  assert.equal(view(saved,{hero:'另一位'}).current,false)
  for(const status of ['review','invalid','constructor',undefined]){
    const item=view({...saved,status})
    assert.ok(item.readOnly&&!item.current)
  }
  assert.deepEqual(catalog.model().rows,[])
  assert.equal(catalog.model({rows:[],total:0}).total,0)
})
test('个人草稿不会继承内置样本或热度，主装备和可替装备同时可见',()=>{
  const custom={...pack.builds[0],status:'custom',id:'u-example',gear:['第一件','第二件'],
    gearChoices:[{item:'第二件',any:['另一件']}],popularity:'未经验证的整套流行度',sample:{games:30,ordered:true}}
  const {rows}=catalog.model({rows:[custom]})
  assert.equal(rows[0].sample.title,'个人记录')
  assert.doesNotMatch(rows[0].sample.note,/未经验证|30/)
  assert.equal(rows[0].gear,'第一件、（第二件 或 另一件）')
  for(const games of [0,null,'30',-5,3.1,Infinity]){
    const r={...custom,status:'theory',sample:{games,ordered:true}}
    assert.equal(catalog.model({rows:[r]}).rows[0].sample.title,'缺少三件套样本')
  }
})
const small=Array.from('abcdefgh',name=>({name,rarity:'silver'}))
const round={rarity:'silver'}
const input={cards:small,groups:[['a']],rounds:[{...round,redraw:1}],shows}
test('初始排、未中后单刷、整排、按设定续刷与累计估计保持模拟器各自的口径',()=>{
  const simulated=simulate(input)
  const old=structuredClone(simulated),m=odds.model(simulated)
  assert.deepEqual(simulated,old)
  assert.equal(m.row,'37.5%')
  assert.deepEqual(m.refresh.map(r=>r[1]),['20%','60%','60%'])
  assert.equal(m.complete,'75%')
  const seen=odds.model(simulate({...input,seen:['b','c','d']}))
  assert.equal(seen.row,'37.5%')
  assert.match(seen.basis,/已见 3 张未中/)
  assert.match(seen.firstLabel,/基准.*未扣除已见卡/)
  assert.equal(seen.complete,'60%')
  assert.equal(seen.steps[0][1],'白银 × 3')
  assert.equal(seen.assumptions,simulated.assumptions)
})
test('整排不足、落空条件不成立、已持有与无法新增分列，不把不适用当作零',()=>{
  const short={...input,cards:small.slice(0,5),rounds:[round]}
  const under=odds.model(simulate(short))
  assert.deepEqual(under.refresh.map(r=>r[1]),['50%','不适用','0%'])
  assert.match(under.explanation,/不足/)
  assert.equal(under.refresh[2][0],'未设续刷')
  const sure=odds.model(simulate({...short,groups:[['a','b','c']]}))
  assert.equal(sure.row,'100%')
  assert.match(sure.condition,/不成立/)
  assert.ok(sure.refresh.every(r=>r[1]==='不适用'))
  const done=odds.model(simulate({...short,owned:['a']}))
  assert.equal(done.complete,'100%')
  assert.equal(done.any,'0%')
  assert.equal(done.groups[0].text,'100%')
  const blocked=odds.model(simulate({...short,exclude:['a']}))
  assert.equal(blocked.complete,'0%')
})
test('四列、五轮、额外升阶与同时出现多组只展示已返回的概率',()=>{
  const goals=[['a','b'],['c','d']]
  const four=odds.model(simulate({...input,show:'maestro',groups:goals,rounds:[round]}))
  assert.match(four.title,/4 列/)
  assert.equal(four.complete,'0%')
  assert.equal(four.steps[0][1],'白银 × 4')
  const five=odds.model(simulate({...input,show:'kda',groups:goals,extra:true,rounds:Array(5).fill(round)}))
  assert.equal(five.steps.length,5)
  assert.equal(five.steps.at(-1)[3],five.complete)
  assert.equal(five.steps.at(-1)[2],five.any)
  assert.equal(five.groups.length,2)
  const cards=small.map((c,i)=>i<5?c:{...c,rarity:'gold'})
  const result=simulate({...input,cards,groups:[['h']],show:'command-line',rounds:[{...round,refresh:1,upgrade:true}]})
  const m=odds.model(result)
  assert.equal(m.row,'0%')
  assert.deepEqual(m.refresh[0],['单刷一格 · 升阶','33.3%'])
  assert.equal(m.steps[0][1],'白银 × 3、黄金 × 1')
})
test('接近端点的估计保留界限，未计算、缺值与越界均不补造数值',()=>{
  const raw=simulate(input)
  const o=odds.model({...raw,any:.9999999,complete:.000001,perGroup:[NaN,Infinity,1.01,-.01]})
  assert.equal(o.any,'>99.9%')
  assert.equal(o.complete,'<0.1%')
  assert.ok(o.groups.every(g=>g.text==='待核对'&&g.value===null))
  for(const data of [undefined,null,{}, {...raw,columns:5},{...raw,steps:[]},{...raw,first:{...raw.first,observed:-1}}]){
    assert.equal(odds.model(data),null)
  }
})

test('已持有组在四轮浮点求和时的小幅越界只处理显示，合法的小概率保留界限',()=>{
  const {cards}=require('../data/mechanics.json')
  const groups=cards.slice(0,5).map(c=>[c.name])
  const raw=simulate({cards,groups,owned:groups[0],rounds:Array(4).fill({rarity:'prismatic',refresh:2})})
  const before=structuredClone(raw)
  const m=odds.model(raw)
  assert.equal(m.groups[0].text,'100%')
  assert.equal(m.groups[0].value,1)
  assert.deepEqual(raw,before)
  const v=odds.model({...raw,perGroup:[1+Number.EPSILON,-Number.EPSILON,Number.EPSILON,1-Number.EPSILON,1.001]})
  assert.deepEqual(v.groups.map(g=>g.text),['100%','0%','<0.1%','>99.9%','待核对'])
})

test('原池耗尽时升阶单刷与普通整排分别解释，不将升阶余池误称原池',()=>{
  const cards=small.slice(0,5).map((c,i)=>({...c,rarity:i<3?'gold':'prismatic'}))
  const result=simulate({...input,cards,groups:[['d']],show:'command-line',seen:['a','b','c'],
    rounds:[{rarity:'gold',refresh:1,upgrade:true}]})
  const m=odds.model(result)
  assert.match(m.condition,/黄金余池 0 张/)
  assert.deepEqual(m.refresh.map(r=>r[1]),['50%','不适用','50%'])
  assert.match(m.explanation,/棱彩池 2 张.*目标 1 张.*整排仍按原品质.*不足/)
  assert.deepEqual(result.first.upgrade,{rarity:'prismatic',size:2,targets:1})
})
