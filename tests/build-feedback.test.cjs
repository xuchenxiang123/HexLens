'use strict'
// 从本人数据解码到真实 HUD 与主进程分派，仅窗口、原生进程和游戏事件使用测试替身。
const test=require('node:test'),assert=require('node:assert/strict')
const {frame}=require('./experience-live-scenes.cjs')
const {setup,hints,names3,names4}=require('./experience-channels.cjs')
require('../app/experience-signal.js')
const ashe='h22-ashe',thresh='h412-lantern'
const first=(id=ashe,at=8)=>frame(id,{at,dead:false})
const next=(old,items,at=old.time+5,dead=false,partial=false)=>frame(old.hero==='艾希'?ashe:thresh,{old,items,at,dead,partial})
const show=require('../app/shows.js').get(HEX_LIBRARY.patch,'maestro')
function scene(t,state,options={}){
  t.mock.timers.enable({apis:['Date','setTimeout'],now:10_000})
  const display={},host=setup(state,{display,full:options.full})
  t.after(host.close)
  host.api.permit(true,options.journey!==false)
  const read=(s,info=hints(s),ticket=12)=>{
    host.api.readResult(host.api.readStart(),s)
    assert.equal(host.api.start({...info,labels:['大法师'],opening:true,ticket}),true)
  }
  read(state,options.info)
  if(!options.defer)host.focus()
  return {...host,emit:host.activeEvent,read,display,tick:ms=>t.mock.timers.tick(ms)}
}
function check(host,tag,status){
  const view=host.desktop()
  assert.equal(view.scene,'idle')
  assert.equal(view.tag,tag)
  assert.equal(view.status,status)
  assert.deepEqual(host.panel(),{cards:[]})
  assert.ok(!view.notice&&!view.gear)
}
const ordinary=h=>assert.ok(!['开场','装备'].includes(h.desktop().tag),JSON.stringify(h.desktop()))
test('前台首次显示开始计时，重复轮询不延时。只播已采纳的城邦，手动修正标明来源',t=>{
  const s=first(),h=scene(t,s,{defer:true})
  h.tick(3000);h.focus()
  check(h,'开场','艾希 · 大法师居家办公')
  assert.ok(h.keys.has('Control+Alt+F'))
  assert.ok(h.keys.has('Control+Alt+G'))
  h.tick(3500);h.update(hints(s,[],'smart',{show}))
  check(h,'开场','艾希 · 大法师居家办公')
  h.tick(500);ordinary(h)
  h.read(s);ordinary(h)
  const known={...s,showId:'maestro',showSource:'opening'}
  const data=hints(known,[],'smart',{show})
  h.update(data)
  check(h,'开场','艾希 · 大法师居家办公 · 城邦 音乐大师')
  h.update(hints({...known,showManual:true},[],'smart',{show}))
  check(h,'开场','艾希 · 大法师居家办公 · 城邦修正 音乐大师')
  h.tick(4000);ordinary(h)
  h.read(first(ashe,120));ordinary(h)
})
test('等待前台超时、切出再回、暂停后重连不补播，换局同英雄重新显示',t=>{
  const s=first(),h=scene(t,s,{defer:true})
  h.tick(3501);h.focus();ordinary(h)
  h.emit({kind:'blur'});h.focus();h.read(s);ordinary(h)
  h.api.pause();h.read(s);h.focus();ordinary(h)
  h.read(first(ashe,1),undefined,13);h.focus()
  check(h,'开场','艾希 · 大法师居家办公')
  h.api.update({...hints(s),signal:{},ticket:12})
  check(h,'开场','艾希 · 大法师居家办公')
  h.emit({kind:'blur'});h.focus();ordinary(h)
})
test('连续本人完整读数才提示相关装备，升级和移除识别锁版名称，主进程和原生同文',t=>{
  const s=first(thresh,125),h=scene(t,s,{full:true})
  ordinary(h)
  const a=next(s,['凛冬之临'])
  h.read(a);check(h,'装备','新增 凛冬之临')
  assert.equal(h.packet().status,h.desktop().status)
  h.read(a);h.tick(4000);ordinary(h)
  h.read(next(a,a.items,132));ordinary(h)
  const b=next(a,['末日寒冬'],135)
  h.read(b);check(h,'装备','升级 凛冬之临→末日寒冬')
  const c=next(b,[])
  h.read(c);check(h,'装备','移除 末日寒冬')
  const partial=next(c,['凛冬之临'],145,false,true)
  h.read(partial);ordinary(h)
  const recovered=next(partial,['末日寒冬'])
  h.read(recovered);ordinary(h)
  h.read(next(recovered,['末日寒冬','残疫']));ordinary(h)
})
test('流派切换后不追发之前的装备，取消关注会立刻收起。A→B→A 是两次真实变更',t=>{
  const s=first(ashe,180),h=scene(t,s)
  const a=next(s,['残疫'])
  h.read({...a,pathId:''});ordinary(h)
  h.update(hints(a));ordinary(h)
  const b=next(a,[])
  h.read(b);check(h,'装备','移除 残疫')
  h.update(hints({...b,pathId:''}));ordinary(h)
  h.update(hints(b));ordinary(h)
  const c=next(b,['残疫'])
  h.read(c);check(h,'装备','新增 残疫')
  h.update(hints({...c,pathId:'h22-volley'}));ordinary(h)
  h.update(hints(c));ordinary(h)
  h.update(hints(b));ordinary(h)
})
for(const option of ['静音','临时隐藏','关出装','极简','阵亡','已选回执','主动查看','三列','四列']){
  test(option+'优先，恢复时只显示当前内容，不重放被打断的装备',t=>{
    const s=first(ashe,180),h=scene(t,s)
    const a=next(s,['残疫'])
    if(option==='静音')h.display.quiet=true
    if(option==='临时隐藏')h.api.toggleHidden()
    if(option==='主动查看')h.keys.get('Control+Alt+G')()
    const offer=option==='三列'?names3:option==='四列'?names4:null
    if(offer)h.offer(offer,s)
    const info=hints(option==='阵亡'?{...a,isDead:true}:a,offer||[],option==='极简'?'minimal':'smart',{showGear:option!=='关出装'})
    if(option==='已选回执')info.notice='已选 大法师'
    h.read(a,info)
    ordinary(h)
    if(offer){
      assert.deepEqual(h.desktop().cards.map(c=>c.name),offer)
      assert.equal(h.panel().cards.length,offer.length)
      h.emit({kind:'clear'})
    }
    if(option==='静音')h.display.quiet=false
    if(option==='临时隐藏')h.api.toggleHidden()
    if(option==='主动查看'){assert.equal(h.desktop().scene,'check');h.tick(6000)}
    if(option==='已选回执'){assert.equal(h.desktop().notice,info.notice);h.tick(4500)}
    if(option==='阵亡')assert.equal(h.desktop().scene,'gear')
    h.update(hints(a));ordinary(h)
    const b=next(a,[])
    h.read(b);check(h,'装备','移除 残疫')
  })
}
test('非全程授权、未明确版本、冲突范围和失效读数均无开场或装备反馈',t=>{
  const s=first(),h=scene(t,s,{journey:false})
  ordinary(h)
  h.read(next(s,['残疫']));ordinary(h)
  for(const trial of [{...s,observation:null},{...s,observation:{...s.observation,ended:true}},
      {...s,observation:{...s.observation,fresh:false}},{...s,pathId:''},
      {...s,pathEdition:'',gamePatch:''},{...s,gamePatch:'16.23'}]){
    const {signal}=hints(trial)
    assert.ok(!signal?.opening&&!signal?.gear,JSON.stringify(signal))
  }
})

for(const timing of ['同帧','随后']){
  test('城邦与装备'+timing+'到达，先显示装备。下一次有效读数复核后显示一次城邦',t=>{
    const s=first(thresh,10),h=scene(t,s)
    h.tick(4000)
    const gear=next(s,['凛冬之临'])
    const city={...gear,showId:'maestro',showSource:'opening'}
    const info=v=>hints(v,[],'smart',{show})
    if(timing==='随后'){
      h.read(gear)
      h.tick(500)
      h.update(info(city))
    }else h.read(city,info(city))
    check(h,'装备','新增 凛冬之临')
    h.tick(4000);ordinary(h)
    h.update(info(city));ordinary(h)
    const later=next(city,city.items)
    h.read(later,info(later))
    check(h,'开场','锤石 · 灯笼接应 · 城邦 音乐大师')
    h.tick(4000);ordinary(h)
    h.read(later,info(later));ordinary(h)
  })
}
for(const action of ['静音','失焦','已选','断线','选卡','改选','超时']){
  test('装备与开场相遇后遇到'+action+'，不补发被打断的开场',t=>{
    const s=first(thresh,10),h=scene(t,s)
    const city={...next(s,['凛冬之临']),showId:'maestro',showSource:'opening'}
    const info=v=>hints(v,[],'smart',{show})
    h.read(city,info(city))
    check(h,'装备','新增 凛冬之临')
    if(action==='失焦'){h.emit({kind:'blur'});h.focus()}
    if(action==='已选')h.update({...info(city),notice:'已选 大法师'})
    if(action==='选卡'){h.offer(names3,city);h.emit({kind:'clear'})}
    if(action==='静音'){h.display.quiet=true;h.update(info(city));h.display.quiet=false}
    if(action==='断线')h.api.pause()
    if(action==='改选')h.update(info({...city,pathId:''}))
    h.tick(4500)
    const later=next(city,city.items,action==='超时'?120:20)
    h.read(later,info(later));h.focus();ordinary(h)
  })
}
