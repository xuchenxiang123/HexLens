'use strict'
// electron tests/experience-live-scenes.cjs <独立输出目录>
// 上游使用真实本机解码、观察与求值，下游使用已有分派和原生序列化。游戏和系统窗口信号均为离线样例。
const assert=require('node:assert/strict')
const {sample}=require('./experience-auto-fixtures.cjs')
const {decodeLive}=require('../app/game.cjs')
const O=require('../app/build-observation.js')
const pack=HEX_LIBRARY,{pin,paths}=HexBuildRuntime.create(HexPaths,pack)
const {setup,hints,project,names3,names4}=require('./experience-channels.cjs')
const live=require('../app/experience-live.js')
const ids=new Map(pack.base.items.map(i=>[i.name,i.id]))
const ashe='h22-ashe',lantern='h412-lantern'
const panel={abilities:{Q:{abilityLevel:2},W:{abilityLevel:2},E:{abilityLevel:4},R:{abilityLevel:3}},
  championStats:{abilityHaste:234,maxHealth:1900,abilityPower:104}}
function frame(id,{old=Match.blank(),items=[],at=(old.time||180)+2,dead=true,picked,inferred=[],
  partial=false,stats=panel,corrections}={}){
  const original=pack.builds.find(r=>r.id===id)
  const raw=sample(original.hero,at,items.map(n=>{assert.ok(ids.has(n),n);return ids.get(n)}),dead,stats)
  if(partial)raw.allPlayers[0].items.push({})
  const f=decodeLive(raw),s=Match.live(f,old)
  pin(s)
  s.pathId=original.legacyId||id
  s.pathEdition=paths.edition
  O.observe(s,old,f,pack.base)
  if(picked||inferred.length){
    s.picked=[...picked||[],...inferred]
    s.rounds=inferred.map(name=>({name,inferred:true}))
  }
  if(corrections){
    s.buildInputs={[id]:corrections}
    s.inputBasis={[id]:O.basis(s)}
  }
  return s
}
// 模拟主控的调用点，只转交已有指定行。带读数中断的行还会单独送入模块检查防旧数据。
function model(s,{mode='smart',showGear=true,scene=s.isDead&&mode!=='minimal'?'dead':'inspect'}={}){
  const v=paths.evaluate(HEX_DATA,s),o=s.observation
  const row=v.manual&&!v.reason&&o?.fresh&&!o.ended?v.active:null
  return {row,options:{scene,mode,showGear,items:s.items,itemsKnown:o?.itemsKnown,change:o?.change}}
}
function detail(s,extra){
  const {row,options}=model(s,extra)
  return live.detail(row,options)
}
function personal(state,patch,values){
  const s=structuredClone(state)
  const source=s.buildBook.builds.find(r=>(r.legacyId||r.id)===s.pathId)
  const {row}=HexBuildSchema.personal({...source,...patch},pack,{id:'u-live-demo',patch:pack.patch})
  s.pathId=row.id
  s.buildBook.builds.push(row)
  if(values){
    s.buildInputs={[row.id]:values}
    s.inputBasis={[row.id]:O.basis(s)}
  }
  return s
}
function scenes(){
  const basic={picked:['大法师'],items:['残疫']}
  const dead=frame(ashe,basic)
  const gap=frame(ashe,{...basic,corrections:{hasteE:0,hasteR:0}})
  const base=frame(lantern)
  const bought=frame(lantern,{old:base,items:['心之钢','凛冬之临']})
  const upgrade=frame(lantern,{old:bought,items:['心之钢','末日寒冬']})
  const sold=frame(lantern,{old:upgrade,items:['心之钢']})
  const choice='h16-crown-wish'
  const stale=structuredClone(gap)
  O.stale(stale)
  const long=personal(gap,{name:'超长个人居家办公冷却观察'.repeat(2)},{hasteE:0,hasteR:0})
  const alternatives={gearChoices:[{item:'凛冬之临',any:['心之钢']}]}
  const cooldown={calculators:[{kind:'cooldown',slot:'W',goal:'maxTime',seconds:4}]}
  return {
    dead,gap,base,bought,upgrade,sold,stale,long,
    substitute:personal(frame(lantern,{items:['心之钢']}),alternatives),
    original:personal(frame(lantern,{items:['凛冬之临']}),alternatives),
    either:personal(base,alternatives),
    cooldown:personal(upgrade,cooldown,{hasteW:50}),
    estimate:personal(upgrade,cooldown),
    charge:personal(dead,{calculators:[{kind:'charge',slot:'E',goal:'maxTime',seconds:5}]},{hasteE:50}),
    simultaneous:frame(lantern,{old:bought,items:['末日寒冬','狂徒铠甲']}),
    many:frame(ashe,{picked:['大法师'],items:['残疫','帝国指令','公理圆弧','瑞莱的冰晶节杖','兰德里的折磨','灭世者的死亡之帽']}),
    alive:frame(ashe,{...basic,old:dead,dead:false}),
    theory:frame(ashe,{...basic,corrections:{hasteE:234,hasteR:234,check0:true,check1:true}}),
    unknown:frame(ashe,{...basic,stats:{}}),
    inferred:frame(ashe,{inferred:['大法师']}),
    conflict:frame(ashe,{...basic,picked:['大法师','回归基本功']}),
    possible:frame(ashe,{...basic,inferred:['回归基本功']}),
    expired:frame(ashe,{old:gap,items:['残疫','帝国指令']}),
    partial:frame(lantern,{old:upgrade,partial:true}),
    positive:frame(lantern,{old:upgrade,items:['末日寒冬'],partial:true}),
    stable:frame(lantern,{old:upgrade,items:upgrade.items,at:upgrade.time+16}),
    armor:frame('h412-thresh'),
    alternate:frame('h16-wish',{picked:['终极循环往复']}),
    oneOf:frame(choice,{picked:['尤里卡']}),
    choice:frame(choice,{picked:['王冠之重']}),
    multi:frame('h30-crown-requiem',{picked:['王冠之重']}),
    threshold:frame('h134-twin-sphere',{corrections:{shards:25}})
  }
}

function submit(host,s,settings={}){
  const result=detail(s,settings)
  const out=hints(s,[],settings.mode,{showGear:settings.showGear!==false})
  // 用真实 HUD 输出分派，额外与独立投影比对，避免测试注入的文案掩盖入口缺失。
  if(result)assert.deepEqual({title:out.title,gear:out.gear,counter:out.counter},result)
  else assert.ok(!out.tracking&&!out.gear&&!out.counter)
  host.update(out)
  return result
}
function channels(values){
  const out=[]
  const window=setup(values.dead)
  const layers=[false,true].map(exclusive=>setup(values.dead,{full:true,exclusive}))
  try{
    for(const host of layers)host.layer().ack('dcomp')
    const save=(id,act)=>{
      for(const h of [window,...layers])act(h)
      const view=window.desktop()
      for(const h of layers){
        const {pid,x,y,w,h:height,revision,exclusive,...packet}=h.packet()
        // 独占信号禁用快捷键，卡片说明不会附加切换键提示。卡位、评分和三个详情字段仍须完全相同。
        const expected=exclusive?{...view,show:view.show.replace(/　Ctrl\+Alt\+F 切换流派$/,''),
          status:view.status.replace(/　Ctrl\+Alt\+G 流派$/,'')}:view
        assert.deepEqual(packet,expected,id+' 原生序列化与桌面分派')
        assert.deepEqual(h.panel(),expected.cards.length?project(expected):{cards:[]})
      }
      assert.deepEqual(window.panel(),view.cards.length?project(view):{cards:[]})
      out.push({id,view})
    }
    for(const [id,s] of Object.entries(values)){
      if(['stale','alive'].includes(id))continue
      save(id,h=>submit(h,s))
    }
    save('three',h=>h.offer(names3,values.base))
    save('four',h=>h.offer(names4,values.base))
    save('closed',h=>{h.emit({kind:'clear',obscured:true});submit(h,values.base)})
    save('revived',h=>submit(h,values.alive))
    save('hidden',h=>submit(h,values.dead,{showGear:false}))
    save('minimal',h=>submit(h,values.dead,{mode:'minimal'}))
    // 主动查看是既有可选动作，仅在可注册该快捷键的窗口分支触发。
    window.keys.get('Control+Alt+G')()
    out.push({id:'inspect',view:window.desktop()})
    window.keys.get('Control+Alt+G')()
    save('stale',h=>submit(h,values.stale))
    return out
  }finally{
    for(const h of [window,...layers])h.close()
  }
}
function allRows(visit){
  for(const source of pack.builds){
    if(['invalid','review'].includes(source.status))continue
    const first=frame(source.id,{stats:{}})
    const targets=HexBuildMatch.groupsOf(source).map(g=>g[0])
    const items=[...new Set([...source.gear,...source.order])].slice(0,6)
    const bought=frame(source.id,{old:first,items,picked:targets})
    const sold=frame(source.id,{old:bought})
    const partial=frame(source.id,{old:bought,partial:true})
    for(const [name,s] of Object.entries({first,bought,sold,partial})){
      const {row,options}=model(s)
      assert.equal(row?.uid,source.id)
      visit(name,s,row,options,live.detail(row,options))
    }
  }
}
module.exports={scenes,model,frame,detail,channels,allRows,paths}

function measure(rows){
  return rows.map(row=>{
    // 空参数检查由实际预载收到的帧。其余场景在相同尺寸下调用悬浮页的同一 draw，避免逐帧往返。
    if(row)draw(row)
    const el=document.querySelector('section')
    const box=el.getBoundingClientRect()
    const labels=Array.from(el.querySelectorAll('b,span,small'))
    const crop=labels.filter(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1).map(n=>n.tagName)
    const fonts=labels.map(n=>parseFloat(getComputedStyle(n).fontSize))
    const inside=box.left>=-1&&box.top>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1
    return {crop,inside,fonts,lines:labels.map(n=>n.innerText),left:box.left<innerWidth-box.right,
      width:Math.round(box.width*84/innerHeight),height:Math.round(box.height*84/innerHeight)}
  })
}
function verify(record,view,id){
  assert.deepEqual(record.lines,[view.status,view.gear,view.counter].filter(Boolean),id)
  assert.deepEqual(record.crop,[],id+' 文字截断')
  assert.ok(record.inside&&record.width<=820&&record.height<=84,id+' 画面边界')
  assert.equal(record.left,view.left,id+' 对齐方向')
  assert.ok(record.fonts.every(n=>n>=12),id+' 字号')
  if(['gear','check'].includes(view.scene))
    assert.deepEqual(record.fonts,[16,15,14].slice(0,record.lines.length),id+' 详情不应缩字')
}
async function render(){
  const {app,BrowserWindow,session}=require('electron')
  const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
  const {once}=require('node:events')
  const {ribbonBox}=require('../app/assistant.cjs')
  const base=path.join(__dirname,'../app')
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-live-'))
  const dest=path.resolve(process.argv[2]||temp)
  fs.mkdirSync(dest,{recursive:true})
  app.setPath('userData',temp)
  app.setPath('sessionData',temp)
  app.commandLine.appendSwitch('force-device-scale-factor','1')
  app.disableHardwareAcceleration()
  app.dock?.hide()
  app.on('window-all-closed',()=>{})
  await app.whenReady()
  const errors=[]
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,reply)=>{
    errors.push('意外网络访问');reply({cancel:true})
  })
  const scenesList=channels(scenes()).filter(r=>!r.view.cards.length)
  const roster=[]
  allRows((id,s,row,options,view)=>roster.push({id:row.uid+'-'+id,view:{cards:[],tag:'复活前',scene:'gear',status:view.title,
    gear:view.gear,counter:view.counter,left:false}}))
  const win=new BrowserWindow({show:false,focusable:false,transparent:true,frame:false,useContentSize:true,skipTaskbar:true,
    webPreferences:{offscreen:true,sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false,
      preload:path.join(base,'overlay-preload.cjs')}})
  win.setIgnoreMouseEvents(true)
  const page=win.webContents,driver=page.debugger
  const run=(fn,arg)=>page.executeJavaScript('('+fn.toString()+')('+JSON.stringify(arg)+')')
  page.setWindowOpenHandler(()=>({action:'deny'}))
  page.on('render-process-gone',()=>errors.push('渲染器退出'))
  page.on('console-message',d=>{if(d.level==='error'||d.level===3)errors.push(d.message.slice(0,160))})
  const results=[]
  let serial=0
  async function push(view){
    const reply=once(page.ipc,'ribbon-layout')
    page.send('ribbon',view,++serial)
    const [,ack]=await reply
    assert.equal(ack,serial)
    return (await run(measure,[null]))[0]
  }
  async function capture(id,w,h,dpr){
    assert.ok(!win.isVisible()&&!win.isFocused())
    const {data}=await driver.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:true})
    const png=Buffer.from(data,'base64')
    assert.ok(Math.abs(png.readUInt32BE(16)-w*dpr)<=1&&Math.abs(png.readUInt32BE(20)-h*dpr)<=1)
    fs.writeFileSync(path.join(dest,id+'.png'),png)
  }
  const sizes=[[800,600],[1024,768],[1280,720],[1920,1080],[2560,1440],[3440,1440],[3840,2160]]
  try{
    await win.loadFile(path.join(base,'overlay.html'))
    driver.attach('1.3')
    for(const [w,h] of sizes)for(const dpr of [1,1.25,1.5,1.75,2])for(const scale of [80,100,125]){
      const display={scale,lift:scale===125?4:0,left:scale===80}
      const area={x:0,y:0,width:Math.round(w/dpr),height:Math.round(h/dpr)}
      const {width,height,y}=ribbonBox({w,h},area,false,display)
      assert.ok((y+height)*dpr<h*(.17-display.lift/100))
      win.setContentSize(width,height)
      await driver.sendCommand('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false})
      const views=scenesList.map(r=>({...r.view,...display}))
      const stamp=[w,h,dpr,scale].join('-')
      const initial=await push(views[0])
      assert.deepEqual(await run(()=>[innerWidth,innerHeight,devicePixelRatio]),[width,height,dpr])
      verify(initial,views[0],stamp+' IPC')
      const matrix=w===800&&dpr===2&&scale===125
      const batch=matrix?scenesList.concat(roster):scenesList
      const all=matrix?views.concat(roster.map(r=>r.view)):views
      const printed=await run(measure,all)
      assert.equal(printed.length,all.length)
      printed.forEach((record,i)=>{
        const id=batch[i].id
        verify(record,all[i],stamp+' '+id)
        results.push({id,stamp,...record})
      })
      for(const [i,{id}] of scenesList.entries()){
        if(!(w===1920&&dpr===1&&scale===100||matrix&&['upgrade','gap','long','choice','dead'].includes(id)||
          w===1280&&dpr===1.5&&scale===80&&['sold','revived'].includes(id)))continue
        verify(await push(views[i]),views[i],stamp+' '+id+' 截图')
        await capture(stamp+'-'+id,width,height,dpr)
      }
    }
    assert.deepEqual(errors,[])
    const summary={version:pack.version,viewports:sizes.length*5*3,scenes:scenesList.length,roster:roster.length,
      checks:results.length,receipts:serial,maxWidth:Math.max(...results.map(r=>r.width)),errors}
    fs.writeFileSync(path.join(dest,'checks.json'),JSON.stringify({summary,results}))
    console.log('PASS',JSON.stringify(summary))
  }finally{
    if(driver.isAttached())driver.detach()
    win.destroy()
  }
}
if(process.versions.electron&&process.type==='browser'){
  const {app}=require('electron')
  const timer=setTimeout(()=>{console.error('悬浮测试超时');app.exit(1)},100000)
  render().then(()=>{clearTimeout(timer);app.exit(0)}).catch(e=>{console.error(e);app.exit(1)})
}
