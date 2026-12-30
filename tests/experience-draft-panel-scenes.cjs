'use strict'
// electron tests/experience-draft-panel-scenes.cjs <临时输出目录> [app 目录]
// 只加载实际选人浮层。保留正式预载，主进程发送合成视图，输入仅发给离屏页面。
const {app,BrowserWindow,session,ipcMain}=require('electron')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-draft-panel-'))
const output=path.resolve(process.argv[2]||tmp),root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
app.setPath('userData',tmp)
app.setPath('sessionData',tmp)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('force-device-scale-factor','1')
app.dock?.hide()
require('./experience-auto-fixtures.cjs')
const {create}=require('../app/draft-ui.js')
const {validModel}=require('../app/draft-panel.cjs')
globalThis.HexPaths=HexBuildRuntime.create(HexPaths,HEX_LIBRARY).paths
globalThis.matchMedia=()=>({matches:false,addEventListener(){}})
const client={state:'select',hero:'',round:1}
let selected=null
const ui=create({$:()=>({hidden:true}),bands:{all:'全体',high:'前 5%'},reading:()=>true,
  follow:()=>client,choice:()=>selected,plan:value=>{selected=value}})
function model(hero,band='all'){
  client.hero=hero
  const v=ui.overlay(band).data
  assert.ok(validModel({...v,token:1},hero))
  return v
}
const models=HEX_DATA.champions.map(c=>model(c.name)),find=name=>models.find(v=>v.hero===name)
const ashe=find('艾希'),thresh=find('锤石'),long=model('烈娜塔 · 戈拉斯克','high')
const personal={...ashe.paths[0],id:'u-personal',name:'个人流派 · 118 · '+'远程持续输出'.repeat(6),
  evidence:'个人流派',tip:'先手观察队友位置，再决定是否接技能。'}
async function exercise(){
  fs.mkdirSync(output,{recursive:true})
  const errors=[]
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{
    errors.push('外部请求');cb({cancel:true})
  })
  const win=new BrowserWindow({width:328,height:390,show:false,frame:false,skipTaskbar:true,useContentSize:true,
    webPreferences:{preload:path.join(root,'draft-panel-preload.cjs'),offscreen:true,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
  const page=win.webContents,driver=page.debugger
  page.on('console-message',d=>{if(d.level==='error'||d.level===3)errors.push(d.message.slice(0,140))})
  page.setWindowOpenHandler(()=>{errors.push('弹窗');return {action:'deny'}})
  const actions=[]
  ipcMain.on('draft-panel-click',(event,data)=>{assert.equal(event.sender,page);actions.push(data)})
  await win.loadFile(path.join(root,'experience-draft-panel.html'))
  driver.attach('1.3')
  const send=(command,params={})=>driver.sendCommand(command,params)
  await send('Emulation.setFocusEmulationEnabled',{enabled:true})
  const run=(fn,...args)=>page.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')')
  const frame=()=>run(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))
  let token=0
  async function show(data){
    const expected=++token
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{ipcMain.off('draft-panel-drawn',done);reject(Error('未收到浮层绘制回执 '+expected+' '+errors.join(' ')))},3500)
      function done(event,drawn){
        if(event.sender!==page||drawn!==expected)return
        clearTimeout(timer)
        ipcMain.off('draft-panel-drawn',done)
        resolve(expected)
      }
      ipcMain.on('draft-panel-drawn',done)
      page.send('draft-panel-view',{...data,token:expected})
    })
  }
  const results=[]
  let size
  async function resize(width,height,scale){
    win.setContentSize(width,height)
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false})
    await frame()
    size=await run(()=>[innerWidth,innerHeight,devicePixelRatio])
    assert.deepEqual(size,[width,height,scale])
  }
  async function shot(name){
    await frame()
    const {data}=await send('Page.captureScreenshot',{format:'png',fromSurface:true})
    const bytes=Buffer.from(data,'base64')
    assert.ok(!win.isVisible())
    for(let i=0;i<2;i++)assert.ok(Math.abs(bytes.readUInt32BE(16+i*4)-size[i]*size[2])<=1)
    fs.writeFileSync(path.join(output,name+'.png'),bytes)
  }
  // 统计区和版本必须固定，个人长名与更多玩法可滚动。命中检查使用实际按钮的中心点。
  function inspect(){
    const q=id=>document.getElementById(id),region=q('paths').getBoundingClientRect()
    const visible=el=>{
      const b=el.getBoundingClientRect()
      return b.top>=region.top-1&&b.bottom<=region.bottom+1&&b.width>0&&
        el.closest('button').contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
    }
    const rows=Array.from(q('paths').children)
    const overflow=Array.from(document.querySelectorAll('body,body *')).filter(el=>
      el.clientWidth>0&&el.scrollWidth>el.clientWidth+1&&el.getBoundingClientRect().height).map(el=>el.id||el.className||el.tagName)
    return {hero:q('hero').innerText,tier:q('tier').textContent,sample:q('sample').innerText,rate:q('rate').innerText,
      scope:q('scope').innerText,rank:q('rank').innerText,ids:rows.map(r=>r.dataset.id),overflow,
      count:rows.filter(r=>visible(r.querySelector('.action'))&&visible(r.querySelector('.pathName'))).length,
      first:rows.slice(0,2).every(r=>visible(r.querySelector('.action'))&&visible(r.querySelector('.pathName'))),
      selected:rows.filter(r=>r.getAttribute('aria-pressed')==='true').map(r=>r.dataset.id),
      top:q('paths').scrollTop,extra:q('paths').scrollHeight-q('paths').clientHeight}
  }
  async function layout(){
    let full=0,shown=0
    for(const input of models){
      await show(input)
      const v=await run(inspect),label=input.hero+' '+size
      assert.equal(v.hero,input.hero,label)
      assert.equal(v.tier,input.tier||'',label+' 分档')
      assert.equal(v.rate,input.rate===null?'—':input.rate.toFixed(1)+'%',label)
      const samples=input.games?input.games.toLocaleString('zh-CN')+' 局':'暂无样本'
      assert.ok(v.sample.includes(input.band)&&v.sample.includes(samples),label)
      assert.equal(v.rank.replace(/\s/g,''),input.rank?'#'+input.rank+'/'+input.total:'—',label+' 排名')
      assert.ok(v.scope.includes('26.24 常规'),label)
      assert.deepEqual(v.overflow,[],label)
      assert.deepEqual(v.ids,input.paths.map(p=>p.id),label)
      assert.deepEqual(v.selected,[],label)
      assert.ok(v.first,label+' 首两条可见')
      if(v.extra<=1)full++
      if(v.count===v.ids.length)shown++
    }
    assert.deepEqual(actions,[])
    return {heroes:models.length,full,shown}
  }
  async function key(code){
    const [windowsVirtualKeyCode,key,text='']={Tab:[9,'Tab'],Enter:[13,'Enter','\r'],Space:[32,' ',' '],
      Home:[36,'Home'],End:[35,'End'],ArrowUp:[38,'ArrowUp'],ArrowDown:[40,'ArrowDown'],Escape:[27,'Escape']}[code]
    const input={code,key,windowsVirtualKeyCode,text}
    await send('Input.dispatchKeyEvent',{...input,type:text?'keyDown':'rawKeyDown'})
    await send('Input.dispatchKeyEvent',{...input,type:'keyUp'})
    await frame()
  }
  async function point(action,id=''){
    const pos=await run((a,id)=>{
      const button=Array.from(document.querySelectorAll('button')).find(b=>b.dataset.a===a&&(b.dataset.id||'')===id)
      const box=(button.querySelector('.action')||button).getBoundingClientRect()
      const x=box.x+box.width/2,y=box.y+box.height/2
      return button.contains(document.elementFromPoint(x,y))?{x,y}:null
    },action,id)
    assert.ok(pos,'未命中 '+action+' '+id+' '+size)
    return pos
  }
  const mouse=(pos,type)=>send('Input.dispatchMouseEvent',{...pos,type,button:'left',clickCount:1})
  function expect(action,id=''){
    assert.deepEqual(actions.splice(0),[{token,action,id}])
  }
  async function click(action,id=''){
    const pos=await point(action,id)
    await mouse(pos,'mousePressed')
    await mouse(pos,'mouseReleased')
    await frame()
    expect(action,id)
  }
  async function picked(id){
    const v=await run(inspect)
    assert.deepEqual(v.selected,id?[id]:[])
    assert.deepEqual(v.overflow,[])
    return v
  }
  async function exerciseSelection(prefix){
    selected=null
    const waiting=model('')
    await show(waiting)
    assert.match(await run(()=>document.body.innerText),/等待本人英雄/)
    if(prefix)await shot(prefix+'-waiting')
    await show(model('艾希'))
    const initial=await picked('')
    assert.equal(initial.top,0)
    if(prefix)await shot(prefix+'-ashe')
    await click('choose','ashe')
    await picked('') // 收到动作不等于确认，宿主尚未送回新视图。
    ui.chooseOverlay('ashe')
    assert.equal(selected.hero,'艾希')
    await show(model('艾希'))
    const chosen=await picked('ashe')
    assert.equal(chosen.top,0,'已在首屏的选项不应整体跳动')
    await point('choose','ashe')
    if(prefix)await shot(prefix+'-selected')
    await key('ArrowUp')
    assert.equal(await run(()=>document.activeElement.dataset.id),'h22-volley')
    await key('Enter')
    expect('choose','h22-volley')
    await picked('ashe')
    ui.chooseOverlay('h22-volley')
    await show(model('艾希'))
    await picked('h22-volley')
    await key('Space')
    expect('choose','h22-volley')
    ui.chooseOverlay('h22-volley')
    assert.equal(selected,null)
    await show(model('艾希'))
    await picked('')
    await key('Home')
    assert.equal(await run(()=>document.activeElement.dataset.id),ashe.paths[0].id)
    await key('End')
    assert.equal(await run(()=>document.activeElement.dataset.id),ashe.paths.at(-1).id)
    // 在按下与松开之间发生换人，不能把这次点击改发给新英雄。
    const down=await point('choose','ashe')
    await mouse(down,'mousePressed')
    await show(model('锤石'))
    await mouse(down,'mouseReleased')
    await frame()
    assert.deepEqual(actions,[])
    assert.deepEqual((await picked('')).ids,thresh.paths.map(r=>r.id))
    await click('choose','h412-lantern')
    ui.chooseOverlay('h412-lantern')
    await show(model('锤石'))
    await picked('h412-lantern')
    if(prefix)await shot(prefix+'-thresh')
    // 即使输入仍含旧内容，未知与等待也必须撤下所有姓名、数值和流派。
    for(const state of ['unknown','waiting']){
      await show({...thresh,state,selected:'h412-lantern'})
      const clean=await picked('')
      assert.deepEqual([clean.hero,clean.rate,clean.rank,clean.sample,clean.ids],['','','','',[]])
      assert.doesNotMatch(await run(()=>document.body.innerText),/锤石|凛冬之临|灯笼接应|%/)
      if(prefix&&state==='unknown')await shot(prefix+'-unknown')
    }
    for(const action of ['side','expand','hide'])await click(action)
    await key('Escape')
    expect('hide')
    selected=null
    await show(model('艾希'))
    await picked('')
  }
  async function tiers(prefix){
    // 这里只验证可选文字的传递，不按胜率、排名或颜色重新计算档位。
    for(const tier of ['T0','T1','T2','T3']){
      await show({...long,tier})
      const result=await picked('')
      assert.equal(result.tier,tier)
      assert.ok(result.first)
      if(prefix&&tier==='T1')await shot(prefix+'-tier-long')
    }
    for(const value of [{...long,tier:'T1',state:'unknown'},{...ashe,tier:'T4'},{...ashe,tier:''},{...thresh,tier:undefined}]){
      await show(value)
      assert.equal((await picked('')).tier,'')
      assert.equal(await run(()=>document.getElementById('tier').hidden),true)
    }
  }
  async function edges(prefix){
    await show(long)
    assert.match((await picked('')).sample,/前 5%/)
    if(prefix)await shot(prefix+'-long-hero')
    const none={...ashe,paths:[],rate:null,games:null,rank:null,message:'暂无本版流派，可回主窗查阅其他玩法。'}
    await show(none)
    const v=await picked('')
    assert.deepEqual([v.rate,v.rank,v.ids],['—','—',[]])
    assert.match(v.sample,/暂无样本/)
    if(prefix)await shot(prefix+'-no-data')
    await show({...ashe,selected:'ashe',message:'仅跟随选人，未开启局内读取'})
    assert.doesNotMatch(await run(()=>document.body.innerText),/进局沿用/)
    const custom={...ashe,paths:[personal,...ashe.paths]}
    await show(custom)
    assert.equal((await picked('')).top,0,'同英雄重排后要从新首行显示')
    if(prefix)await shot(prefix+'-personal')
    await click('choose',personal.id)
    await show({...custom,selected:personal.id})
    await picked(personal.id)
    await point('choose',personal.id)
    await key('End')
    await point('choose','ashe')
    assert.ok(await run(()=>document.getElementById('paths').scrollTop>0))
    await show({...custom,selected:personal.id})
    assert.ok(await run(()=>document.activeElement.dataset.id==='ashe'&&document.getElementById('paths').scrollTop>0))
    await show(thresh)
    assert.equal((await picked('')).top,0)
    const unsafe={...personal,name:'长'.repeat(160),tip:'<script>0</script>',terms:[
      {label:'参考',value:'<img src=x onerror=bad>'+'X'.repeat(150),cls:'pkGear injected'}]}
    await show({...ashe,paths:[unsafe],selected:unsafe.id})
    await picked(unsafe.id)
    await point('choose',unsafe.id)
    assert.ok(await run(()=>{
      const root=document.getElementById('paths')
      return root.textContent.includes('<img')&&!root.querySelector('script,img,.injected')
    }))
    await show({...ashe,rate:0,games:1,rank:null})
    assert.equal((await picked('')).rate,'0.0%')
    await show({...ashe,rate:100})
    assert.equal((await picked('')).rate,'100.0%')
    assert.deepEqual(actions,[])
  }
  for(const [w,h] of [[328,390],[286,280]])for(const scale of [1,1.25,1.5,1.75,2]){
    await resize(w,h,scale)
    const metrics=await layout()
    const prefix=[1,2].includes(scale)?w+'x'+h+'-'+scale:''
    await exerciseSelection(prefix)
    await edges(prefix)
    await tiers(prefix)
    results.push({size,version:HEX_LIBRARY.version,...metrics})
  }
  assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify(results,null,2))
  console.log('PASS',HEX_LIBRARY.version,models.length,'heroes',results.length,'views',errors.length,'errors')
  driver.detach()
  win.destroy()
}
const timeout=setTimeout(()=>{console.error('选人面板验收超时');app.exit(1)},90000)
app.whenReady().then(exercise).then(()=>{clearTimeout(timeout);app.exit(0)}).catch(error=>{console.error(error);app.exit(1)})
