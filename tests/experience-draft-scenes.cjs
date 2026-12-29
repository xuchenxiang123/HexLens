'use strict'
// electron tests/experience-draft-scenes.cjs <输出目录>
const assert=require('node:assert/strict')
const testDialog=require('./experience-browser.cjs')
const {pack}=require('./agent-fixture.cjs')
const {personal}=require('../app/build-schema.js')
const draft=require('../app/agent-draft.js')
const old=(hero,pathId)=>HexPaths.evaluate(HEX_DATA,{...Match.blank(),hero,pathId,legacyBuilds:true}).active
const create=(idea,options={})=>draft.create(idea,pack,{id:'u-example',personal,...options})
const video={kind:'video',title:'冷却与充能的核对示例',start:0,end:18.5,patch:'16.24',
  url:'https://example.org/example',claim:'返给另一个技能',counter:'其他技能也可能成为返还目标',checked:'2026-12-29'}
const ashe=create('想玩寒冰居家办公，必拿大法师，替代灵巧，必买残疫，技能槽E、R，手动核对施放后返给了哪一槽。反例：未返给对应技能。奖励时间未知',
  {source:video,compareUid:'h22-ashe'})
ashe.raw.calculators=[{kind:'archmage',goal:'mutual'},{kind:'charge',slot:'E'}]
const crown=create('英雄索拉卡，名称：王冠祈愿，必拿王冠之重，任选纯粹主义者 - 术师或尤里卡，必买月石再生器，冲突回归基本功，待核大招面板',{source:{patch:'16.24'}})
crown.raw.conditions=[{key:'rank',label:'面板层数',op:'atLeast',target:3,max:10,integer:true}]
const lantern=create('英雄锤石，名称：灯笼保护，必需装备凛冬之临，备选兰顿之兆，简介：用灯笼给队友留退路。',{source:{patch:'16.24'}})
const unknown=create('英雄锤石。未知想法')
const long=create('英雄锤石。名称：'+'甲'.repeat(28),{source:{...video,note:'A'.repeat(280)}})
const cases=[['ashe',ashe.preview(),old('艾希','ashe')],['crown',crown.preview()],
  ['lantern',lantern.preview(),old('锤石','thresh')],['unknown',unknown.preview()],['long',long.preview()]]
function render(shown,legacy){
  const host=document.getElementById('xpTarget')
  const result=HexExperienceDraft.render(host,shown,{legacy})
  const main=document.getElementById('inside')
  main.scrollTop=0
  return {text:result.innerText,buttons:result.querySelectorAll('button,input,[data-a]').length,
    active:result.contains(document.activeElement),focus:document.activeElement.tagName}
}
function expand(){
  for(const d of document.querySelectorAll('#xpTarget details'))d.open=true
  return document.getElementById('xpTarget').innerText
}
testDialog('核对个人草稿',['build-match.js','build-calculations.js','experience-draft.js','experience-draft.css'],
async({run,resize,key,capture,check,sizes,densities})=>{
  const result=[]
  for(const scale of densities)for(const [w,h] of sizes){
    await resize(w,h,scale)
    for(const [id,shown,legacy] of cases){
      const info=await run(render,shown,legacy)
      assert.equal(info.active,false)
      assert.equal(info.buttons,0)
      assert.match(info.text,/个人草稿.*尚未另存/)
      const closed=await check(id)
      if(scale===1&&w===396||scale===2&&w===454&&id==='ashe')await capture(id+'-'+w)
      if(id==='ashe'){
        await run(()=>document.querySelector('#xpTarget summary').focus())
        await key('Enter')
        assert.ok(await run(()=>document.querySelector('#xpTarget details').open))
        await key('Tab')
        assert.ok(await run(()=>document.querySelectorAll('#xpTarget summary')[1]===document.activeElement&&document.activeElement.matches(':focus-visible')))
        await key('Space')
        assert.ok(await run(()=>document.querySelectorAll('#xpTarget details')[1].open))
        await key('Tab',true)
        assert.ok(await run(()=>document.querySelector('#xpTarget summary')===document.activeElement))
      }
      if(scale===1&&w===454&&id==='lantern'){
        await run(()=>{document.querySelector('#xpTarget details').open=true})
        await capture('lantern-compare')
      }
      const labels=await run(expand)
      if(legacy)assert.match(labels,/核心任选/)
      else assert.doesNotMatch(labels,/核心任选/)
      if(id==='ashe'){
        assert.match(labels,/0 秒 至 18.5 秒/)
        assert.match(labels,/奖励时间未知/)
        assert.match(labels,/原有/)
      }
      if(id==='crown')assert.match(labels,/另选其一/)
      if(id==='lantern')assert.match(labels,/装备示例/)
      const opened=await check(id+' 展开')
      if(scale===1&&w===454&&['ashe','lantern'].includes(id)){
        await run(name=>{
          const root=document.getElementById('inside')
          const node=document.querySelector(name==='ashe'?'#xpTarget details:last-of-type':'#xpTarget details')
          root.scrollTop+=node.getBoundingClientRect().top-root.getBoundingClientRect().top-5
        },id)
        await capture(id+'-notes')
      }
      result.push({scale,w,h,id,closed,opened})
    }
  }
  const defensive=await run(shown=>{
    shown.row.name='<img src=x onerror=bad>'
    shown.notes.source.url='javascript:bad'
    const panel=HexExperienceDraft.render(document.getElementById('xpTarget'),shown)
    return !panel.querySelector('img,a,[onerror]')&&panel.textContent.includes('<img')
  },ashe.preview())
  assert.ok(defensive)
  assert.ok(await run(()=>{
    const container=document.getElementById('xpTarget')
    try{HexExperienceDraft.render(container,null)}catch{return !container.childElementCount}
    return false
  }))
  return result
})
