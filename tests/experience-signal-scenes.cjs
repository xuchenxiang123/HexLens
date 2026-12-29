'use strict'
// electron tests/experience-signal-scenes.cjs <独立输出目录>
// 只使用离线样例、正式解码与本局求值。没有访问客户端、屏幕、用户目录或网络。
const assert=require('node:assert/strict')
const {sample}=require('./experience-auto-fixtures.cjs')
const {decodeLive}=require('../app/game.cjs')
const shows=require('../app/shows.js')
globalThis.HexShows=shows
const O=require('../app/build-observation.js')
const {brief}=require('../app/experience-signal.js')
const pack=HEX_LIBRARY,{pin,paths}=HexBuildRuntime.create(HexPaths,pack)
const ids=new Map(pack.base.items.map(i=>[i.name,i.id]))
const cities=shows.list(pack.patch).map(s=>s.name)

function frame(hero,{old=Match.blank(),at=(old.time||8)+2,items=[],partial=false}={}){
  const input=sample(hero,at,items.map(n=>{assert.ok(ids.has(n),n);return ids.get(n)}))
  if(partial)input.allPlayers[0].items.push({})
  const f=decodeLive(input),s=Match.live(f,old)
  pin(s)
  s.pathEdition=paths.edition
  O.observe(s,old,f,pack.base)
  return s
}
function input(s,kind='gear',extra={}){
  const v=paths.evaluate(HEX_DATA,s),obs=s.observation
  const active=v.manual&&!v.reason&&obs?.fresh&&!obs.ended?v.active:null
  return {kind,hero:s.hero,mode:'smart',row:active?.flow?{...active,upgrades:v.book.upgrades}:null,
    showName:shows.get(pack.patch,s.showId)?.name,showManual:s.showManual===true,showGear:true,
    items:s.items,itemsKnown:obs?.itemsKnown,change:obs?.change,...extra}
}
function personal(state,patch){
  const s=structuredClone(state),book=s.buildBook
  const source=book.builds.find(r=>(r.legacyId||r.id)===s.pathId)
  const {row}=HexBuildSchema.personal({...source,...patch},pack,{id:'u-signal-demo',patch:pack.patch})
  book.builds.push(row)
  s.pathId=row.id
  return s
}
function cases(){
  const ashe={...frame('艾希'),pathId:'ashe'}
  const opening=input(ashe,'opening')
  assert.ok(O.applyShow(ashe,'maestro',pack.patch))
  const first={...frame('锤石'),pathId:'h412-lantern'}
  const next=(old,items,extra)=>frame(old.hero,{old,items,...extra})
  const bought=next(first,['心之钢','凛冬之临','红水晶'])
  const upgrade=next(bought,['心之钢','末日寒冬'])
  const removed=next(upgrade,['心之钢'])
  const mixed=next(bought,['末日寒冬','狂徒铠甲'])
  const part=next(bought,['狂徒铠甲'],{partial:true})
  const stale=structuredClone(upgrade)
  O.stale(stale)
  const alternate=personal(first,{gearChoices:[{item:'凛冬之临',any:['时光之杖']}]})
  const long=personal(ashe,{name:'居家办公长名称个人路线甲乙丙丁戊己庚辛壬癸双向观察乙版'})
  const widest=frame('烈娜塔 · 戈拉斯克')
  widest.pathId=HexBuildMatch.selectable(paths.evaluate(HEX_DATA,widest))[0].id
  widest.showManual=true
  widest.showId='maestro'
  const named=name=>input(personal(widest,{name}),'opening')
  const group=Object.keys(pack.base.upgrades).slice(0,4)
  const batch=personal(first,{gear:group,order:['多米尼克领主的致意','斯特拉克的挑战护手'],
    swap:['灭世者的死亡之帽','瑞莱的冰晶节杖']})
  const before=next(batch,[...group,'多米尼克领主的致意','斯特拉克的挑战护手'])
  const after=next(before,[...group.map(n=>pack.base.upgrades[n]),'灭世者的死亡之帽','瑞莱的冰晶节杖'])
  return {
    opening,city:input(ashe,'opening'),manual:input({...first,showId:'heartsteel',showManual:true},'opening'),
    long:input({...long,showManual:true},'opening'),lantern:input(first,'opening'),
    family:named('👨‍👨‍👧‍👦'.repeat(2)),emoji:named('👩‍💻'.repeat(5)),combining:named('A\u0301'.repeat(14)),
    wide:named('W'.repeat(28)),single:named('👩‍'.repeat(8)+'👧'),
    bought:input(bought),upgrade:input(upgrade),removed:input(removed),mixed:input(mixed),batch:input(after),
    alternative:input(next(alternate,['时光之杖'])),swap:input(next(first,['兰顿之兆'])),
    reference:input(next({...first,pathId:'thresh'},['千变者贾修'])),
    first:input(first),unrelated:input(next(first,['红水晶','长剑'])),partial:input(part),
    restored:input(next(part,['末日寒冬'])),stale:input(stale),cancelled:input({...upgrade,pathId:''}),
    restart:input(next(upgrade,[],{at:1})),unchanged:input(next(upgrade,upgrade.items,{at:upgrade.time+16}))
  }
}

// 使用实际可选集合，不把上一版的路线数、某次排序或上限当成契约。
function roster(visit){
  const heroes=new Set(),seen=new Set()
  let references=0,groups=0
  for(const {name} of pack.base.heroes){
    const first=frame(name)
    for(const r of HexBuildMatch.selectable(paths.evaluate(HEX_DATA,first))){
      const base={...first,pathId:r.id}
      const opening=input(base,'opening')
      assert.equal(opening.row.uid,r.uid)
      assert.ok(!seen.has(r.uid),r.uid)
      seen.add(r.uid)
      heroes.add(name)
      const relevant=[...new Set(HexBuildMatch.allItems(r))]
      references+=relevant.length
      for(let i=0;i<Math.max(relevant.length,1);i+=6){
        const items=relevant.slice(i,i+6)
        const held=frame(name,{old:base,items})
        const cleared=frame(name,{old:held})
        visit({id:r.uid,opening,items,index:i,bought:input(held),removed:input(cleared)})
        groups++
      }
    }
  }
  return {version:pack.version,heroes:heroes.size,rows:seen.size,references,groups}
}
// 六个装备位，枚举四组升级的所有组合及余下位置的新增、移除。额外物品优先取最长名称。
function* batches(base){
  const upgrades=HEX_LIBRARY.base.upgrades
  const pairs=Object.entries(upgrades).slice(0,4)
  const excluded=new Set(pairs.flat())
  const pool=[...new Set(HEX_LIBRARY.builds.flatMap(r=>HexBuildMatch.allItems(r)))]
    .filter(n=>!excluded.has(n)).sort((a,b)=>b.length-a.length)
  const order=pool.slice(0,6),swap=pool.slice(6,12)
  const row={...base.row,order,swap}
  for(let mask=0;mask<2**pairs.length;mask++){
    const changes=pairs.filter((_,i)=>mask&(1<<i))
    const free=6-changes.length
    for(let add=0;add<=free;add++)for(let remove=0;remove<=free;remove++){
      const before=[...changes.map(p=>p[0]),...swap.slice(0,remove)]
      const items=[...changes.map(p=>p[1]),...order.slice(0,add)]
      const change=O.gearChange(before,items,upgrades)
      yield {model:{...base,row,items,change},changes,changed:!!(add||remove||changes.length)}
    }
  }
}
module.exports={cases,frame,input,personal,roster,cities,batches}

function matrix(base){
  const rows=[]
  function push(id,m){
    const detail=brief(m)
    assert.ok(detail,id)
    rows.push({id,view:{cards:[],scene:'idle',...detail}})
  }
  const totals=roster(({id,opening,items,index,bought,removed})=>{
    if(!index){
      push(id+'-opening',opening)
      for(const [i,showName] of cities.entries())for(const showManual of [true,false])
        push(id+'-'+i+(showManual?'-manual':'-show'),{...opening,showName,showManual})
    }
    if(!items.length)return
    for(const [op,v] of [['add',bought],['remove',removed]]){
      push(id+'-'+op+'-group-'+index,v)
      for(const [j,item] of items.entries()){
        const [before,after]=op==='add'?[[],[item]]:[[item],[]]
        push(id+'-'+op+'-'+(index+j),{...v,items:after,change:O.gearChange(before,after,v.row.upgrades)})
      }
    }
  })
  let simultaneous=0
  for(const {model,changed} of batches(base))if(changed)push('batch-'+(++simultaneous),model)
  return {rows,totals:{...totals,simultaneous}}
}
function measure(batch){
  function read(bar){
    const label=bar.querySelector('b'),tag=bar.querySelector('em')
    const rect=bar.getBoundingClientRect()
    const inside=rect.left>=-1&&rect.right<=innerWidth+1&&rect.top>=-1&&rect.bottom<=innerHeight+1
    const crop=[tag,label].some(el=>el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)
    return {inside,crop,width:Math.round(rect.width*84/innerHeight),height:Math.round(rect.height*84/innerHeight),
      left:rect.left<innerWidth-rect.right,font:parseFloat(getComputedStyle(label).fontSize)}
  }
  return batch.map(view=>{
    if(view)draw(view)
    const bar=document.querySelector('section.idle')
    const actual=read(bar),probe=bar.cloneNode(true)
    // 保留原页面与回执，在不可见副本额外按 16px 测量。生产样式与原生绘制不做任何修改。
    probe.style.visibility='hidden'
    probe.querySelector('b').style.fontSize='16px'
    bar.after(probe)
    const at16=read(probe)
    probe.remove()
    return {actual,at16,tag:bar.querySelector('em').textContent,status:bar.querySelector('b').textContent,
      shrink:!!bar.querySelector('b').style.fontSize,only:bar.children.length===2&&document.body.children.length===1,
      pointer:getComputedStyle(bar).pointerEvents}
  })
}
function verify(record,view,id){
  assert.equal(record.tag,view.tag,id)
  assert.equal(record.status,view.status,id)
  assert.ok(record.only&&!record.shrink&&record.pointer==='none',id+' 单行不缩字、无交互 '+JSON.stringify(record))
  for(const metrics of [record.actual,record.at16]){
    assert.ok(metrics.inside&&!metrics.crop&&metrics.width<=520&&metrics.height<=36,id+' 显示边界 '+JSON.stringify(record))
    assert.equal(metrics.left,view.left,id)
  }
  assert.ok(record.actual.font>=14,id)
  assert.equal(record.at16.font,16,id)
}
async function render(){
  const {app,BrowserWindow,session}=require('electron')
  const {ribbonBox}=require('../app/assistant.cjs')
  const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
  const {once}=require('node:events')
  const base=path.join(__dirname,'../app')
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-signal-'))
  const dest=path.resolve(process.argv[2]||tmp)
  fs.mkdirSync(dest,{recursive:true})
  app.setPath('userData',tmp)
  app.setPath('sessionData',tmp)
  app.commandLine.appendSwitch('force-device-scale-factor','1')
  app.disableHardwareAcceleration()
  app.dock?.hide()
  app.on('window-all-closed',()=>{})
  await app.whenReady()
  const errors=[],results=[]
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,reply)=>{
    errors.push('意外网络请求');reply({cancel:true})
  })
  const models=cases(),{rows,totals}=matrix(models.batch)
  const examples=Object.entries(models).flatMap(([id,m])=>{
    const line=brief(m)
    return line?[{id,view:{cards:[],scene:'idle',...line}}]:[]
  })
  const win=new BrowserWindow({show:false,focusable:false,transparent:true,frame:false,useContentSize:true,skipTaskbar:true,
    webPreferences:{offscreen:true,sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false,
      preload:path.join(base,'overlay-preload.cjs')}})
  win.setIgnoreMouseEvents(true)
  const page=win.webContents,driver=page.debugger
  const run=(fn,arg)=>page.executeJavaScript('('+fn.toString()+')('+JSON.stringify(arg)+')')
  page.setWindowOpenHandler(()=>({action:'deny'}))
  page.on('render-process-gone',()=>errors.push('渲染器退出'))
  page.on('console-message',d=>{if(d.level==='error'||d.level===3)errors.push(d.message.slice(0,160))})
  let serial=0,shots=0
  async function push(view,id){
    const reply=once(page.ipc,'ribbon-layout')
    page.send('ribbon',view,++serial)
    const [,ack]=await reply
    assert.equal(ack,serial)
    verify((await run(measure,[null]))[0],view,id)
  }
  async function capture(id,width,height,dpr,detail){
    assert.ok(!win.isVisible()&&!win.isFocused())
    const clip=detail?await run(()=>{
      const r=document.querySelector('section').getBoundingClientRect()
      return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.right)-Math.floor(r.x),
        height:Math.ceil(r.bottom)-Math.floor(r.y),scale:1}
    }):null
    const {data}=await driver.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:true,...(clip?{clip}:{})})
    const png=Buffer.from(data,'base64')
    assert.ok(Math.abs(png.readUInt32BE(16)-(clip?.width||width)*dpr)<=1)
    assert.ok(Math.abs(png.readUInt32BE(20)-(clip?.height||height)*dpr)<=1)
    fs.writeFileSync(path.join(dest,id+'.png'),png)
    shots++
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
      const stamp=[w,h,dpr,scale].join('-')
      const full=w===800&&dpr===2&&scale===125
      const detail=w===2560&&dpr===1.5&&scale===125
      await push({...examples[0].view,...display},stamp+' IPC')
      assert.deepEqual(await run(()=>[innerWidth,innerHeight,devicePixelRatio]),[width,height,dpr])
      const sampleRows=full?examples.concat(rows):examples
      for(let i=0;i<sampleRows.length;i+=250){
        const chunk=sampleRows.slice(i,i+250)
        const views=chunk.map(({view})=>({...view,...display}))
        const records=await run(measure,views)
        assert.equal(records.length,views.length)
        records.forEach((record,j)=>{
          const id=chunk[j].id
          verify(record,views[j],stamp+' '+id)
          results.push({id,stamp,...record})
        })
      }
      for(const {id,view} of examples){
        if(!(detail||full&&['mixed','batch','long','manual'].includes(id)||
          w===1920&&dpr===1&&scale===100&&['city','mixed','removed'].includes(id)||
          w===1280&&dpr===1.5&&scale===80&&['bought','upgrade'].includes(id)))continue
        await push({...view,...display},stamp+' '+id)
        await capture(detail?id:stamp+'-'+id,width,height,dpr,detail)
      }
    }
    assert.deepEqual(errors,[])
    const summary={...totals,cities:cities.length,viewports:sizes.length*5*3,examples:examples.length,roster:rows.length,
      checks:results.length,receipts:serial,shots,maxWidth:Math.max(...results.map(r=>r.actual.width)),
      maxAt16:Math.max(...results.map(r=>r.at16.width)),font:[...new Set(results.map(r=>r.actual.font))],errors}
    fs.writeFileSync(path.join(dest,'checks.json'),JSON.stringify({summary,results}))
    console.log('PASS',JSON.stringify(summary))
  }finally{
    if(driver.isAttached())driver.detach()
    win.destroy()
  }
}
// Electron 默认启动器占用 require.main。只在命令行指定本文件时执行，供 Node 用例直接复用样例。
if(process.versions.electron&&process.type==='browser'&&
  process.argv.some(arg=>require('node:path').resolve(arg)===__filename)){
  const {app}=require('electron')
  const timer=setTimeout(()=>{console.error('反馈测试超时');app.exit(1)},100000)
  render().then(()=>{clearTimeout(timer);app.exit(0)}).catch(e=>{console.error(e);app.exit(1)})
}
