'use strict'
// electron tests/build-roster-smoke.cjs <输出目录> [app 目录]
// 用应用的真实按钮和本地记录逐条验收。只用隔离页面和模拟局，不接触客户端、用户档案或外网。
const {app,BrowserWindow,session}=require('electron')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {pathToFileURL}=require('node:url')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-roster-'))
const out=path.resolve(process.argv[2]||temp),root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
app.setPath('userData',temp);app.setPath('sessionData',temp);app.disableHardwareAcceleration();app.dock?.hide()
fs.mkdirSync(out,{recursive:true})
const {compile}=require('../tools/build-catalog.cjs')
const key=pack=>JSON.stringify(pack)
const packages=require('../app/build-package.cjs')
const pack=require(path.join(root,'build-data.js'))
assert.equal(key(pack)===key(compile()),true,'打包用库需要重新生成')
const first=[...new Set(compile({pilot:true}).builds.map(r=>r.heroId))]
const heroes=first.concat(pack.base.heroes.map(h=>h.id).filter(id=>!first.includes(id)).sort((a,b)=>a-b))
async function exercise(uid){
  const find=q=>document.querySelector(q),B=HexBuildMatch
  const src=HEX_LIBRARY.builds.find(r=>r.id===uid)
  const id=B.idOf(src),groups=B.groupsOf(src)
  const expect=(ok,detail)=>{if(!ok)throw Error(uid+' '+detail+' '+(find('#err')?.textContent||''))}
  const button=(a,v)=>find('[data-a="'+a+'"]'+(v===undefined?'':'[data-v="'+CSS.escape(v)+'"]'))
  async function click(a,v){
    const b=button(a,v)
    expect(b&&!b.disabled,a+' '+(v??''))
    const parent=b.closest('details')
    if(parent)parent.open=true
    b.click()
    await Promise.resolve()
  }
  async function list(kind,values){
    await click('more',kind);await click('clearList')
    for(const value of values)await click('option',value)
    await click('applyList')
  }
  const proof={uid,hero:src.hero,status:src.status,revision:src.revision}
  await click('draftToggle');await click('draftHero',src.hero)
  if(['invalid','review'].includes(src.status)){
    expect(!button('draftChoose',id),'隔离行进入预选')
    await click('draftToggle')
    return {...proof,isolated:true}
  }
  const route=button('draftChoose',id)?.closest('.draftPath')
  expect(route?.textContent.includes(src.name),'选人缺少流派名')
  expect(groups.length||route.textContent.includes('无需核心强化'),'无核心语义错误')
  await click('draftChoose',id)
  expect(find('#draftPlan').textContent.includes(src.name),'预选未出现')
  await click('draftManual')
  expect(find('.pathStrip')?.textContent.includes('关注 · '+src.name),'开局未沿用')
  await click('paths')
  const detail=find('#inside .xpPath[open]')
  expect(detail?.textContent.includes(src.name)&&detail.textContent.includes(B.labels[src.status]),'流派或等级不匹配')
  expect(!src.gear.length||detail.textContent.includes('必需装备'),'把必需装备当示例')
  await click('dismiss')
  const card=groups[0]?.[0]||src.side[0]
  if(card){
    const hand=[card,...Object.keys(HEX_DATA.rarities).filter(n=>n!==card).slice(0,uid.length%2?2:3)]
    const grades=()=>JSON.stringify(Array.from(document.querySelectorAll('.augment'),el=>[el.querySelector('.face').dataset.v,el.dataset.grade,el.dataset.baseGrade]))
    await list('candidates',hand)
    const before=grades()
    expect(JSON.stringify(JSON.parse(before).map(x=>x[0]))===JSON.stringify(hand),'卡序变化')
    expect(button('details',card).querySelector('.pathTag')?.textContent.includes(src.name),'缺少关注关系')
    await click('paths');await click('setPath','')
    expect(before===grades(),'取消关注变动评分或卡序')
    await click('paths');await click('setPath',id)
    expect(before===grades(),'重新关注变动评分或卡序')
    await click('pick',card)
    expect(button('undoPick'),'确认后不能撤销')
    await click('undoPick')
    expect(grades()===before,'撤销未复原')
    await click('pick',card)
    proof.slots=hand.length
  }
  if(src.gear.length){
    await click('tab','gear');await list('items',src.gear)
    expect(button('remove','items:0'),'装备未被采用')
    await click('remove','items:0');await click('paths')
    expect(find('#inside .xpPath[open]').textContent.includes(src.gear[0]),'缺少售出后的装备条件')
    await click('dismiss');await list('items',src.gear)
    proof.gear=src.gear.length
  }
  await click('archive')
  const saved=JSON.parse(localStorage.getItem('lens.history'))[0].state
  expect(saved.pathId===id&&saved.buildBook.version===HEX_LIBRARY.version,'存档缺少锁版')
  if(card)expect(saved.picked.includes(card),'存档漏记所选强化')
  expect(src.gear.every(n=>saved.items.includes(n)),'存档漏记装备')
  const expected=HexPaths.evaluate(HEX_DATA,HexBuildClient.restore(saved)).active
  expect(expected?.uid===uid,'恢复后身份不同')
  await click('history');await click('load',0);await click('tab','review')
  const review=find('#page .xpPath')
  expect(review?.textContent.includes(src.name)&&review.textContent.includes(expected.summary),'复盘未恢复原有条件')
  expect(review.querySelectorAll('.xpCheck').length===expected.checks.length,'复盘条件数不符')
  const status=review.querySelector('.xpSignal').textContent
  const brief=HexExperience.brief(expected,{scene:'review'})
  expect(brief.status===status,'复盘与摘要不符')
  expect(!find('#dialog').open,'存在未处理的弹窗')
  return {...proof,reviewed:true,checks:expected.checks.length,complete:expected.complete}
}
async function run(){
  const errors=[],base=pathToFileURL(root+path.sep).href
  session.defaultSession.webRequest.onBeforeRequest((d,cb)=>{
    const allowed=d.url.startsWith(base)
    if(!allowed)errors.push('非应用资源 '+d.resourceType)
    cb({cancel:!allowed})
  })
  const win=new BrowserWindow({show:false,frame:false,width:454,height:756,webPreferences:{
    offscreen:true,contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}})
  const w=win.webContents
  w.on('console-message',e=>{if(e.level==='error')errors.push(e.message.slice(0,150))})
  await win.loadFile(path.join(root,'index.html'))
  const seen=[]
  for(const [start,end] of [[0,12],[12,50],[50,100],[100,heroes.length]]){
    const ids=new Set(heroes.slice(start,end)),rows=pack.builds.filter(r=>ids.has(r.heroId))
    for(const r of rows){
      try{seen.push(await w.executeJavaScript('('+exercise.toString()+')('+JSON.stringify(r.id)+')'))}
      catch(e){console.error('失败行',r.id,errors);throw e}
    }
    const eligible=seen.filter(r=>r.reviewed)
    assert.equal(new Set(eligible.map(r=>r.hero)).size,end)
    console.log('累计',end,'人，已核',eligible.length,'条，隔离',seen.length-eligible.length,'条')
  }
  assert.equal(seen.length,pack.builds.length)
  assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(out,'flow-roster.json'),JSON.stringify({version:pack.version,sha256:packages.digest(packages.encode(pack)),rows:seen},null,2))
  console.log('ROSTER PASS',JSON.stringify({version:pack.version,rows:seen.length,reviewed:seen.filter(v=>v.reviewed).length,
    gear:seen.filter(v=>v.gear).length,three:seen.filter(v=>v.slots===3).length,four:seen.filter(v=>v.slots===4).length}))
}
app.whenReady().then(run).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)})
