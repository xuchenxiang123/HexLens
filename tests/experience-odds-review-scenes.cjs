'use strict'
// electron tests/experience-odds-review-scenes.cjs <独立输出目录>
// 隔离主窗仅在初始装载时预置合成存档。之后经本机复盘入口读取，检查实际页面与存档原文。
const assert=require('node:assert/strict')
const {frame}=require('./experience-signal-scenes.cjs')
const open=require('./experience-browser.cjs')
const recap=require('../app/build-recap.js')
const observation=require('../app/build-observation.js')
const order=['尤里卡','大法师','珠光护手','炼狱导管']
function sample(date,{hero='艾希',pathId='ashe',show=false,held=false,board=false,live=false,invalid=false,missing=false}={}){
  const s=frame(hero)
  s.pathId=pathId
  if(show)assert.ok(observation.applyShow(s,'maestro',HEX_LIBRARY.patch))
  if(hero==='艾希'||date==='partial'){
    s.candidates=board?[]:show?[order[0],order[2],order[3],order[1]]:order.slice(0,3)
    if(date==='no-hit')s.candidates.splice(1,1,order[3])
    Match.pick(s,hero==='艾希'&&date!=='no-hit'?'大法师':'尤里卡',Engine.analyze(HEX_DATA,s))
    const r=s.rounds[0]
    r.inferred=!held
    if(board)r.board=true
    else if(r.name==='大法师')assert.equal(r.options[0].name,'大法师') // 与原始第二格或第四格分开
    if(missing)delete r.candidates
  }
  s.buildTrail=recap.record(s)
  s.observation.ended=!live
  if(invalid)s.gamePatch='16.23'
  if(date==='stale')s.observation.fresh=false
  return {date,state:recap.snapshot(s)}
}
const auto=sample('pending')
Object.assign(auto.state,{captureId:'offline-odds',source:'自动快照'})
const group={hero:'索拉卡',pathId:'h16-crown-wish'}
const history=[sample('maestro',{show:true}),sample('held',{held:true}),sample('board',{held:true,board:true}),
  sample('groups',group),sample('partial',{...group,held:true}),sample('missing',{missing:true}),
  sample('no-hit',{held:true}),sample('stale'),sample('no-core',{hero:'锤石',pathId:'h412-lantern'}),
  sample('live',{live:true}),sample('invalid',{invalid:true}),sample('unbound',{pathId:''})]
const storage=()=>[localStorage.getItem('lens.lastAuto'),localStorage.getItem('lens.history')]
async function load(run,index){
  await run(i=>{
    document.querySelector('[data-a=history]').click()
    document.querySelector(i<0?'#dialog [data-a=lastAuto]':'#dialog [data-a=load][data-v="'+i+'"]').click()
  },index)
  return run(()=>{
    if(document.querySelector('dialog[open]'))throw Error('载入存档未退出对话框')
    if(document.querySelector('#page').dataset.tab!=='cards'||document.querySelector('.blReviewOdds'))throw Error('选卡页预期无局后试算')
    document.querySelector('#tabs [data-v=review]').click()
    if(document.querySelector('#page').dataset.tab!=='review')throw Error('未进入复盘页')
    return document.querySelector('#page').innerText
  })
}
// 每个样例在同一品质仅有一个剩余目标，独立按列数 / 该品质可用张数核算，避免调用待测计算器。
function verify(label,text){
  const t=text.replace(/\s+/g,''),maestro=label==='maestro'
  const done=['held','board'].includes(label),other=['partial','no-hit'].includes(label)
  const pending=['pending','maestro','missing'].includes(label)
  assert.ok(t.includes('已确认'+(done?'大法师':other?'尤里卡':'暂无确认记录')),label)
  assert.equal(t.includes('推断待核'),pending)
  if(pending)assert.match(t,/推断待核大法师（未计入持有）/)
  const evidence=['missing','board','groups'].includes(label)?'没有可核对的完整卡位':
    label==='no-hit'?'有记录的完整牌面中未见目标':'记录1·第'+(maestro?'4格大法师':other?'1格尤里卡':'2格大法师')
  assert.ok(t.includes('原始候选'+evidence),label+' 使用原列')
  if(done){
    assert.match(t,/必需强化已全部确认/)
    return assert.doesNotMatch(t,/%|静态池|假设再看/)
  }
  assert.match(t,/假设再看一排.*任一未满足目标/)
  assert.match(t,maestro?/音乐大师·4列/:/演出未知，假设普通三列/)
  assert.match(t,/各品质单独假设.*等权.*不放回.*不代表整套成型率/)
  assert.ok(t.includes('静态池'+HEX_LIBRARY.version))
  const targets=label==='groups'?['纯粹主义者 - 术师','王冠之重','尤里卡']:label==='partial'?['王冠之重']:['大法师']
  assert.equal(t.split('%').length-1,targets.length)
  const pool=HEX_LIBRARY.base.cards,names={silver:'白银',gold:'黄金',prismatic:'棱彩'}
  for(const name of targets){
    const rarity=pool.find(c=>c.name===name).rarity
    const n=pool.filter(c=>c.rarity===rarity&&!(other&&c.name==='尤里卡')).length
    const pct=Number(((maestro?400:300)/n).toFixed(1))+'%'
    assert.ok(t.includes(names[rarity]+n+'张中有1张目标'+pct+name.replace(/\s+/g,'')),label+' '+name+' '+pct)
  }
}
open('局后候选与等权试算',[],async({run,resize,key,capture,sizes,densities})=>{
  const saved=[JSON.stringify(auto),JSON.stringify(history)]
  await run(([automatic,manual])=>{
    localStorage.setItem('lens.lastAuto',automatic)
    localStorage.setItem('lens.history',manual)
    location.reload()
  },saved)
  await resize(396,480,1)
  const results=[]
  for(let i=-1;i<history.length;i++){
    const {date:label,state}=history[i]||auto
    const page=await load(run,i)
    const phase=label==='live'?'对局快照':label==='stale'?'结束前读取中断':'对局结束'
    assert.ok(page.includes(state.hero)&&page.includes(phase),label+' '+phase)
    assert.deepEqual(await run(storage),saved)
    assert.equal(await run(()=>!!document.querySelector('dialog[open]')),false)
    const visible=!['no-core','live','invalid','unbound','stale'].includes(label)
    const count=await run(()=>document.querySelectorAll('#page details.blReviewOdds').length)
    assert.equal(count,Number(visible),label+' 折叠栏数量')
    if(!visible){results.push({label,visible,phase,version:state.buildBook.version});continue}
    const views=label==='pending'?sizes.flatMap(([w,h])=>densities.map(d=>[w,h,d])):[[396,480,1]]
    for(const view of views){
      await resize(...view)
      const closed=await run(()=>{
        const box=document.querySelector('details.blReviewOdds'),title=box.querySelector('summary')
        title.scrollIntoView({block:'center'})
        title.focus({preventScroll:true})
        const r=title.getBoundingClientRect()
        return !box.open&&r.top>=0&&r.bottom<=innerHeight&&title.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      })
      assert.ok(closed,label+' 默认收起、标题可达')
      if(label==='pending'&&view.join()==='396,480,1')await capture('collapsed')
      await key('Enter')
      const detail=await run(()=>{
        const box=document.querySelector('details.blReviewOdds')
        box.scrollIntoView({block:'start'})
        const bad=[box,...box.querySelectorAll('*')].filter(el=>{
          const r=el.getBoundingClientRect()
          return r.width>0&&(r.left<0||r.right>innerWidth+1||el.clientWidth>0&&el.scrollWidth>el.clientWidth+1)
        }).map(el=>[el.tagName,el.className])
        return {open:box.open,text:box.innerText,bad,
          extra:!!(document.querySelector('dialog[open]')||box.querySelector('a,button,input,select,textarea,[contenteditable],[data-a]'))}
      })
      assert.ok(detail.open&&!detail.extra,label+' 只读展开')
      assert.deepEqual(detail.bad,[],label+' 横向溢出 '+view)
      assert.deepEqual(await run(storage),saved,label+' 展开时存档保持不变')
      verify(label,detail.text)
      if(view[2]===1||view[2]===2)await capture(label+'-'+view.join('-'))
      const bottom=await run(()=>{
        const end=document.querySelector('details.blReviewOdds').lastElementChild
        end.scrollIntoView({block:'nearest'})
        const r=end.getBoundingClientRect()
        return r.bottom<=innerHeight&&end.contains(document.elementFromPoint(r.x+r.width/2,r.bottom-2))
      })
      assert.ok(bottom,label+' 末行可达')
      if(['pending','groups'].includes(label)&&view.join()==='396,480,1')await capture(label+'-end')
      await key('Space')
      assert.ok(await run(()=>!document.querySelector('details.blReviewOdds').open&&
        document.activeElement.matches('.blReviewOdds summary')&&!document.querySelector('dialog[open]')),label+' 收起和焦点')
      assert.deepEqual(await run(storage),saved,label+' 收起后存档保持不变')
      results.push({label,view,version:state.buildBook.version,text:detail.text})
    }
  }
  return results
})
