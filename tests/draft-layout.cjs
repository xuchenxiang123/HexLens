'use strict'
// electron tests/draft-layout.cjs [app 目录] [输出目录]
// 独立资料目录，读取随包统计和真实 DOM。无客户端、系统按键、屏幕读取和网络。
const {app,globalShortcut,net}=require('electron')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs')
const {setTimeout:wait}=require('node:timers/promises')
const root=path.resolve(process.argv[2]||path.join(__dirname,'../app'))
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'draft-layout-'))
const out=path.resolve(process.argv[3]||dir)
fs.mkdirSync(out,{recursive:true})
app.setPath('userData',dir);app.setPath('sessionData',dir)
app.disableHardwareAcceleration();app.dock?.hide()
globalShortcut.register=()=>true
globalShortcut.unregister=()=>{}
const errors=[]
const unexpected=()=>{errors.push('unexpected external operation');throw Error(errors[0])}
net.fetch=unexpected
require(path.join(root,'game.cjs')).readLive=unexpected
require(path.join(root,'draft-watch.cjs')).createDraftWatch=unexpected

function inspect(width,band){
  const get=q=>document.querySelector(q),all=q=>Array.from(document.querySelectorAll(q))
  const rect=q=>get(q).getBoundingClientRect()
  const check=(ok,why)=>{if(!ok)throw Error(width+' '+band+' '+why)}
  check(innerWidth===width,'wrong width')
  get('[data-a=draftToggle]').click()
  get('[data-a=draftBand][data-v="'+band+'"]').click()
  const heroes=window.HEX_DATA.champions
  const pins=heroes.slice().sort((a,b)=>b.name.length-a.name.length).slice(0,3)
  for(const h of pins)get('[data-a=draftPin][data-v="'+h.name+'"]').click()
  const rows=all('.draftRow .draftColumns')
  check(rows.length===heroes.length&&all('#draftPins>div').length===3,'ranking')
  for(const tile of all('#draftPins>div')){
    const remove=tile.querySelector('.unpin'),r=remove.getBoundingClientRect()
    check(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===remove,'remove target')
    // 只量文字实际占据的矩形。窄窗允许按钮盒子相交，文字和移除键仍需分开。
    for(const text of [tile.querySelector('button').firstChild,tile.querySelector('small').firstChild]){
      const range=document.createRange()
      range.selectNodeContents(text)
      const a=range.getBoundingClientRect()
      check(a.bottom<=r.top+1||a.right<=r.left+1,'pin overlap '+text.textContent)
    }
  }
  const names=[]
  for(const row of rows){
    const h=heroes.find(x=>x.name===row.dataset.v)
    const [wins,games]=h.stats[band]
    const rank=1+heroes.filter(other=>{
      const [w,g]=other.stats[band]
      return g>=window.HEX_DATA.lowSample&&w*games>wins*g
    }).length
    check(row.querySelector('b').textContent==='#'+rank,h.name+' rank')
    const tier=rank<=18?'T0':rank<=52?'T1':rank<=104?'T2':'T3'
    check(row.querySelector('.draftTier')?.textContent===tier,h.name+' tier')
    check(row.scrollWidth<=row.clientWidth+1,h.name+' overflow')
    check(row.querySelector('strong').textContent===(100*wins/games).toFixed(1)+'%',h.name+' rate')
    check(row.querySelector(':scope>small').textContent===games.toLocaleString('zh')+' 局',h.name+' sample')
    names.push(h.name)
  }
  check(names.length===173&&new Set(names).size===173,'16.24 roster')
  const wide=width>=730
  const issues=[],checkOverflow=hero=>{
    for(const el of all('#bar,#draft,.draftHeader,.draftHeader>.spread,#draftPins,#draftPlan,#draftBody,#draftList,#draftSide,.draftSummary,.draftPath,summary')){
      if(el.scrollWidth>el.clientWidth+1)issues.push([hero,el.id||el.className,el.scrollWidth-el.clientWidth])
    }
  }
  let chosen=0,paths=0
  for(const name of names){
    get('.draftRow .draftColumns[data-v="'+name+'"]').click()
    check(get('.draftSummary h2').textContent===name,name+' detail')
    if(wide){
      const r=rect('#draftSide .current')
      check(r.top>=rect('#draftSide>.draftColumns').bottom-1&&r.bottom<=rect('#draftSide').bottom+1,name+' clipped selection')
    }
    const list=all('[data-a=draftChoose]')
    paths+=list.length
    if(list.length){
      list[0].click()
      chosen++
      check(get('#draftPlan .planned').textContent.includes(name),name+' plan')
      check(get('.draftPath.picked button').textContent.includes('已选'),name+' button')
      const chosenButton=get('.draftPath.picked button')
      const box=chosenButton.getBoundingClientRect()
      check(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)?.closest('button')===chosenButton,name+' plan target')
      const end=rect('#draftList').bottom
      const diff=box.bottom-end
      if(diff>1)issues.push([name,'firstButton',Math.ceil(diff)])
      get('.draftPath summary').click()
      checkOverflow(name)
    }else checkOverflow(name)
    if(!wide)get('[data-a=draftList]').click()
  }
  get('[data-a=draftClear]')?.click()
  get('[data-a=draftToggle]').click()
  check(get('#draft').hidden&&!get('#draft').children.length,'close')
  return {width,height:innerHeight,band,names:names.length,chosen,paths,issues}
}

async function run(win){
  const w=win.webContents,results=[]
  await wait(250)
  for(const [width,height] of [[396,480],[730,480],[454,756],[760,756]]){
    win.setSize(width,height);await wait(130)
    for(const band of ['all','low','mid','high']){
      const call='('+inspect.toString()+')('+width+','+JSON.stringify(band)+')'
      const result=await w.executeJavaScript('(()=>{try{return '+call+'}catch(e){return {error:e.message}}})()')
      assert.ok(!result.error,result.error)
      console.log(width,height,band,result.names,result.chosen,result.paths,result.issues.length,JSON.stringify(result.issues.slice(0,3)))
      results.push(result)
    }
  }
  fs.writeFileSync(path.join(out,'draft-layout.json'),JSON.stringify(results,null,2))
  assert.deepEqual(errors,[])
  assert.ok(results.every(r=>r.chosen===r.names))
  assert.equal(results.reduce((n,r)=>n+r.issues.length,0),0)
  console.log('PASS: four widths, four bands, all heroes, long pins and first path')
}
app.once('browser-window-created',(_,win)=>{
  win.show=win.showInactive=()=>{}
  win.webContents.on('console-message',d=>{if(d.level==='error')errors.push(d.message.slice(0,120))})
  win.webContents.once('did-finish-load',()=>run(win).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)}))
})
setTimeout(()=>{console.error('layout timeout');app.exit(1)},240000)
require(path.join(root,'main.cjs'))
