'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {createFollow}=require('../app/draft-follow.cjs')
const {DraftIssue}=require('../app/draft-client.cjs')
require('../app/data.js')
require('../app/session.js')
require('../app/engine.js')
const paths=require('../app/paths.js'),draft=require('../app/draft.js')
const D=globalThis.HEX_DATA
function session(platform='win32'){
  const events=[],timers=new Set()
  let at=0,answer,created=0,closed=0,active=0,signal
  const follow=createFollow(D.champions,v=>events.push(v),{platform,now:()=>at,later(fn,ms){
    const timer={fn,ms}
    timers.add(timer)
    return timer
  },cancel:timer=>timers.delete(timer),open(){
    created++
    return {sample:async s=>{
      active++;signal=s
      try{if(answer instanceof Error)throw answer;return await answer}
      finally{active--}
    },close(){closed++}}
  }})
  function tick(phase,id){
    assert.equal(timers.size,1)
    const timer=Array.from(timers)[0]
    timers.delete(timer);at+=timer.ms
    answer=typeof phase==='string'?{phase,id}:phase
    return timer.fn()
  }
  return {follow,events,tick,timers,step:ms=>{at+=ms},signal:()=>signal,
    last:()=>events.at(-1),metrics:()=>({created,closed,active,timers:timers.size})}
}
test('跟随从不默认启动，仅限 Windows 本次授权，停止后再次授权分配新轮次',async()=>{
  const unsupported=session('darwin')
  assert.throws(()=>unsupported.follow.start(),/Windows/)
  assert.equal(unsupported.metrics().created,0)
  const h=session()
  assert.equal(h.follow.active(),false)
  h.follow.start();assert.throws(()=>h.follow.start(),/已开启/)
  await h.tick('ChampSelect',157)
  const old=h.last().round
  h.follow.stop();h.follow.stop()
  assert.equal(h.signal().aborted,true)
  assert.equal(h.last().state,'off')
  assert.deepEqual(h.metrics(),{created:1,closed:1,active:0,timers:0})
  h.follow.start();await h.tick('ChampSelect',157)
  assert.ok(h.last().round>old)
  h.follow.stop()
})
test('确认阶段后立即跟随本人编号，多次相同状态只推一次，未知和清空不展示上次英雄',async()=>{
  const h=session()
  h.follow.start()
  for(const name of ['None','Lobby','Matchmaking','ReadyCheck'])await h.tick(name)
  assert.equal(h.events.length,2)
  await h.tick('ChampSelect',0)
  assert.deepEqual(h.last(),{state:'select',hero:'',issue:'',round:1})
  for(const [id,hero] of [[157,'亚索'],[103,'阿狸'],[11,'易']]){
    await h.tick('ChampSelect',id)
    assert.deepEqual(h.last(),{state:'select',hero,issue:'',round:1})
    const count=h.events.length
    for(let i=0;i<5;i++)await h.tick('ChampSelect',id)
    assert.equal(h.events.length,count)
  }
  await h.tick('ChampSelect',987654)
  assert.deepEqual(h.last(),{state:'select',hero:'',issue:'unknown',round:1})
  await h.tick('ChampSelect',0)
  assert.equal(h.last().hero,'')
  await h.tick('ChampSelect',157)
  for(const name of ['GameStart','InProgress','Reconnect'])await h.tick(name)
  assert.deepEqual(h.last(),{state:'playing',hero:'',issue:'',round:1})
  for(const name of ['WaitingForStats','PreEndOfGame','EndOfGame','Lobby'])await h.tick(name)
  assert.equal(h.last().round,0)
  h.follow.stop()
})
test('退出选人、踢回大厅、休眠、未知阶段及失联重排，旧预选不跟到同名新局',async()=>{
  const h=session()
  h.follow.start()
  for(const next of ['ReadyCheck','Lobby','None','Matchmaking','TerminatedInError','Other','sleep',
    new Error('private-connection'),new DraftIssue('certificate'),new DraftIssue('untrusted-message')]){
    await h.tick('ChampSelect',157)
    const choice={round:h.last().round,hero:'亚索'}
    assert.equal(draft.belongs(choice,h.last()),true)
    if(next==='sleep')h.step(100000)
    else{
      await h.tick(next)
      assert.equal(draft.belongs(choice,h.last()),false)
      assert.doesNotMatch(JSON.stringify(h.events),/private|untrusted-message/)
    }
    await h.tick('ChampSelect',157)
    assert.equal(draft.belongs(choice,h.last()),false)
    assert.ok(h.last().round>choice.round)
  }
  h.follow.stop()
})
test('读取未返回时保持单请求，先撤销再启动，旧结果作废且不重新排队',async()=>{
  const h=session()
  h.follow.start()
  let resolve
  const pending=h.tick(new Promise(done=>{resolve=done}))
  assert.equal(h.timers.size,0)
  assert.equal(h.metrics().active,1)
  const old=h.signal()
  h.follow.stop();h.follow.start()
  assert.equal(old.aborted,true)
  await h.tick('ChampSelect',103)
  resolve({phase:'ChampSelect',id:157})
  await pending
  assert.equal(h.last().hero,'阿狸')
  assert.equal(h.timers.size,1)
  h.follow.stop()
  assert.deepEqual(h.metrics(),{created:2,closed:2,active:0,timers:0})
})
test('新旧回合绑定和显式确认独立于评分，模式、版本、英雄或卡池冲突一律拒绝',()=>{
  const choice={hero:'亚索',pathId:'hit',name:'普攻特效',round:1,edition:paths.edition}
  const flow={state:'playing',round:1}
  const live={...Match.blank(),source:'本机对局',hero:'亚索',mode:'KIWI',gamePatch:'26.24'}
  assert.equal(draft.belongs(choice,{state:'select',round:1,hero:'阿狸'}),false)
  assert.equal(draft.belongs(choice,{state:'select',round:1,hero:''}),false)
  assert.equal(draft.belongs(choice,flow),true)
  assert.deepEqual(draft.handoff(D,choice,live,flow),{pathId:'hit',name:'普攻特效',edition:paths.edition})
  assert.equal(draft.handoff(D,choice,{...live,mode:'ARAM_MAYHEM',gamePatch:'16.24'},flow).pathId,'hit')
  assert.deepEqual(draft.handoff(D,{...choice,edition:undefined},live,flow),{confirm:true})
  for(const change of [{hero:'阿狸'},{mode:'KIWI_JADE'},{mode:'CLASSIC'},{mode:''},{gamePatch:'26.25'},
    {nonStandard:true},{cardPatch:'16.22'},{cardPool:['回归基本功']},{pathEdition:'other'},{source:'手动局'}])
    assert.ok(draft.handoff(D,choice,{...live,...change},flow).reason)
  for(const bad of [{state:'idle',round:1},{state:'select',round:1},{...flow,round:2},{}])
    assert.ok(draft.handoff(D,choice,live,bad).reason)
  assert.equal(live.pathEdition,undefined)
  assert.equal(live.pathId,undefined)
})
