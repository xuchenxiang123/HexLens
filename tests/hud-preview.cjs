'use strict'
// Electron 离屏验收。使用真实局内文案、卡位配对、IPC 和页面，仅模拟识别和按键。
// electron tests/hud-preview.cjs <输出目录> [应用目录]
const {app,globalShortcut}=require('electron')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-hud-'))
const dir=path.resolve(process.argv[2]||tmp)
fs.mkdirSync(dir,{recursive:true})
app.setPath('userData',tmp);app.setPath('sessionData',tmp)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('force-device-scale-factor','1')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const shortcuts=new Map()
globalShortcut.register=(key,fn)=>{shortcuts.set(key,fn);return true}
globalShortcut.unregister=key=>shortcuts.delete(key)
let emit,win
require(path.join(root,'watcher.cjs')).run=(_names,fn)=>{emit=fn;return {stop(){}}}
app.on('browser-window-created',(_,w)=>{
  win=w
  w.show=w.showInactive=w.moveTop=()=>{}
  w.setBounds=box=>{w.testBox=box;w.setContentSize(box.width,box.height)}
})
for(const m of ['data','engine','session','paths','insights','card-tips','hud'])require(path.join(root,m+'.js'))
const D=globalThis.HEX_DATA,M=globalThis.Match,P=globalThis.HexPaths
let display={}
const controls={display:()=>display,key:id=>'Control+Alt+'+id,active(){},stateChanged(){}}
const session=require(path.join(root,'assistant.cjs')).attach({
  isVisible:()=>false,isDestroyed:()=>false,webContents:{setBackgroundThrottling(){},isDestroyed:()=>false}
},()=>{},null,null,controls)
const labels=['回归基本功','你摸不到','双发快射']
const frame={mode:'KIWI',time:150,blue:[{name:'普朗克'}],red:[]}
const refresh=()=>{session.readResult(session.readStart(),frame);session.start({labels,ticket:1})}
const update=(s,notice='')=>{
  const v=P.evaluate(D,s)
  session.update({ticket:1,...HexHUD.build(s,Engine.analyze(D,s),v,{names:s.candidates}),
    notice,receipt:HexHUD.receipt(s,v,notice)})
}
async function picture(file,expected){
  const page=win.webContents
  await wait(100)
  const result=await page.executeJavaScript(`(()=>{
    const nodes=[...document.querySelectorAll('aside,section')]
    const rects=nodes.map(n=>n.getBoundingClientRect())
    const lines=[...document.querySelectorAll('b,span,small,footer')]
    const overlap=nodes.some(n=>{
      const badge=n.querySelector('strong')?.getBoundingClientRect()
      return badge&&[...n.querySelectorAll('b,span,small')].some(el=>{
        const r=el.getBoundingClientRect()
        const end=el.firstChild?document.createRange():null
        if(!end)return false
        end.selectNodeContents(el)
        const text=end.getBoundingClientRect()
        // 徽章可在文字任一侧。分别验证文字不相交，以及左列徽章与文字之间的实测留白。
        return r.bottom>badge.top&&r.top<badge.bottom&&text.right>badge.left&&text.left<badge.right
      })
    })
    return {count:rects.length,clearance:nodes.filter(n=>n.matches('aside')).every(n=>{
      const badge=n.querySelector('strong').getBoundingClientRect()
      return [...n.querySelectorAll('em,b,span,small')].every(el=>el.getBoundingClientRect().left>=badge.right+1)
    }),visible:rects.every((r,i)=>r.left>=0&&r.bottom<=innerHeight+.5&&r.right<=innerWidth+.5&&(!i||r.left>rects[i-1].right)),
      overlap,tiers:nodes.map(n=>n.dataset.rarity),
      overflow:lines.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.innerText),text:document.body.innerText,
      names:nodes.map(n=>n.querySelector('b').textContent)}
  })()`)
  assert.equal(result.visible,true,file)
  assert.equal(result.overlap,false,file+' 徽章与文字重叠')
  assert.equal(result.clearance,true,file+' 徽章未固定在文字左侧')
  assert.deepEqual(result.overflow,[],file+' '+result.overflow)
  if(Array.isArray(expected)){
    assert.ok(win.testBox.y+win.testBox.height<=Math.floor(win.testBox.width*9/16*.158),file+' 进入卡框')
    const marks=await page.executeJavaScript("Array.from(document.querySelectorAll('aside'),el=>el.querySelectorAll('.marks i').length)")
    assert.deepEqual(marks,expected.map(n=>({silver:1,gold:2,prismatic:3})[D.rarities[n]]))
    assert.deepEqual(result.names,expected)
    assert.deepEqual(result.tiers,expected.map(n=>D.rarities[n]))
  }
  else assert.match(result.text,expected)
  await page.capturePage(undefined,{stayHidden:true,stayAwake:true})
  page.invalidate();await wait(100)
  const shot=await page.capturePage(undefined,{stayHidden:true,stayAwake:true})
  fs.writeFileSync(path.join(dir,file+'.png'),shot.toPNG())
  console.log(file,shot.getSize())
}
async function run(){
  session.permit(true);refresh()
  await once(win.webContents,'did-finish-load')
  for(const w of [1280,1920,3840]){
    refresh()
    const s={...M.blank(),source:'本机对局',hero:'普朗克',mode:'KIWI',time:150,pathId:'barrel',
      pathEdition:P.edition,candidates:[...labels]}
    emit({kind:'focus',rect:{x:0,y:0,w,h:w*9/16}})
    const offer=()=>{emit({kind:'offer',slots:s.candidates.map((name,i)=>({name,
      x:.5+(i-(s.candidates.length-1)/2)*(s.candidates.length===3?.20:.185)}))});update(s)}
    for(const [tier,names] of [
      ['silver',['大力','双生火焰','物理转魔法']],
      ['gold',['易损','循环往复','关键暴击']]
    ]){
      assert.ok(names.every(n=>D.rarities[n]===tier))
      s.candidates=names
      offer()
      await picture(tier+'-'+w,names)
    }
    s.candidates=[...labels]
    offer()
    await picture('three-'+w,labels)
    emit({kind:'guess',name:labels[0],slots:labels.map(name=>({name}))})
    M.pick(s,labels[0],Engine.analyze(D,s));s.rounds[0].inferred=true
    update(s,'推断已选 · '+labels[0])
    await picture('pending-'+w,/核心待核对/)
    M.mergeOwned(s,[labels[0]])
    update(s,'计分板识别 · '+labels[0])
    await picture('picked-'+w,/已有核心/)
    s.candidates=['无限循环往复','你摸不到','双发快射','巨人杀手']
    offer()
    await picture('four-'+w,s.candidates)
    for(const scale of [80,125]){
      display={scale,lift:scale===80?4:0,left:true}
      update(s)
      await picture('four-'+scale+'-'+w,s.candidates)
      assert.ok(win.testBox.y+win.testBox.height<=Math.floor(w*9/16*(.158-display.lift/100)))
    }
    display={}
    emit({kind:'blur'})
    const y=M.demo();y.candidates=[];y.blue[2].items=['莫雷洛秘典'];y.isDead=true
    update(y)
    emit({kind:'focus',rect:{x:0,y:0,w,h:w*9/16}})
    await picture('gear-'+w,/阿狸已有重伤装/)
    display={scale:125,lift:4,left:true}
    update(y)
    await picture('left-'+w,/阿狸已有重伤装/)
    assert.ok(await win.webContents.executeJavaScript("document.querySelector('section').getBoundingClientRect().left<innerWidth*.1"))
    display={}
    y.isDead=false;update(y)
    await picture('idle-'+w,/Ctrl\+Alt\+G/)
    emit({kind:'blur'})
  }
  console.log('HUD PREVIEW PASS',dir)
}
app.whenReady().then(run).then(()=>{session.disable();app.exit(0)}).catch(e=>{console.error(e);app.exit(1)})
