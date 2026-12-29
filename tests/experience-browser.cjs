'use strict'
// 体验专项的隔离主窗。不加载桌面预载或调用真实业务入口，只在当前页模拟输入与设备比例。
const {app,BrowserWindow,session}=require('electron')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {setTimeout:wait}=require('node:timers/promises')
const root=path.resolve(__dirname,'../app')
const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))
const read=name=>fs.readFileSync(path.join(root,name),'utf8')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-experience-'))
const output=path.resolve(process.argv[2]||tmp)
const sizes=[[396,480],[454,756],[760,756]]
const densities=[1,1.25,1.5,1.75,2]
app.setPath('userData',tmp)
app.setPath('sessionData',tmp)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('force-device-scale-factor','1')
app.dock?.hide()
async function open(title,resources,exercise){
  const errors=[]
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{
    errors.push('检测到外部请求');cb({cancel:true})
  })
  const win=new BrowserWindow({width:454,height:756,show:false,frame:false,skipTaskbar:true,useContentSize:true,
    webPreferences:{offscreen:true,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
  const page=win.webContents
  page.on('console-message',d=>{if(d.level==='error'||d.level===3)errors.push(d.message.slice(0,120))})
  page.on('render-process-gone',()=>errors.push('renderer exited'))
  page.setWindowOpenHandler(()=>({action:'deny'}))
  await win.loadFile(path.join(root,'index.html'))
  for(const file of resources){
    if(file.endsWith('.css'))await page.insertCSS(read(file))
    else await page.executeJavaScript(read(file))
  }
  const run=(fn,...args)=>page.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')')
  await run(name=>{
    document.querySelector('.pathStrip').click()
    const d=document.querySelector('#dialog')
    d.querySelector('h2').textContent=name
    const target=document.createElement('div')
    target.id='xpTarget'
    d.querySelector('#inside').replaceChildren(target)
  },title)
  const driver=page.debugger
  driver.attach('1.3')
  await driver.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true})
  let viewport
  async function resize(width,height,scale){
    win.setContentSize(width,height)
    await driver.sendCommand('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false})
    await run(frame)
    viewport=await run(()=>[innerWidth,innerHeight,devicePixelRatio])
    assert.deepEqual(viewport,[width,height,scale])
  }
  async function key(code,shift=false){
    const controls={Enter:[13,'Enter','\r'],Space:[32,' ',' '],Tab:[9,'Tab',''],Escape:[27,'Escape',''],
      ArrowDown:[40,'ArrowDown',''],ArrowUp:[38,'ArrowUp','']}
    const [windowsVirtualKeyCode,key,text]=controls[code]
    const input={code,key,windowsVirtualKeyCode,modifiers:shift?8:0}
    await driver.sendCommand('Input.dispatchKeyEvent',{...input,type:text?'keyDown':'rawKeyDown',text})
    await driver.sendCommand('Input.dispatchKeyEvent',{...input,type:'keyUp'})
    await run(frame)
  }
  async function capture(name){
    const [width,height,scale]=viewport
    assert.ok(!win.isVisible())
    await run(frame)
    const {data}=await driver.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:true})
    const buffer=Buffer.from(data,'base64')
    assert.ok(Math.abs(buffer.readUInt32BE(16)-width*scale)<=1)
    assert.ok(Math.abs(buffer.readUInt32BE(20)-height*scale)<=1)
    fs.writeFileSync(path.join(output,name+'.png'),buffer)
  }
  function inspect(){
    const region=document.querySelector('#inside')
    const area=region.getBoundingClientRect()
    const errors=[]
    for(const el of region.querySelectorAll('*')){
      const rect=el.getBoundingClientRect()
      if(!rect.width||!rect.height)continue
      if(rect.left<area.left-1||rect.right>area.right+1||el.scrollWidth>el.clientWidth+1)
        errors.push([el.tagName,el.className,el.scrollWidth-el.clientWidth])
    }
    return {errors,inside:region.scrollWidth-region.clientWidth,height:region.scrollHeight,
      unexpected:!!region.querySelector('a,img,script,object,iframe,form,video,audio,[onclick],[onerror]')}
  }
  async function check(label){
    const result=await run(inspect)
    assert.deepEqual(result.errors,[],label+' 出界 '+JSON.stringify(result.errors.slice(0,2)))
    assert.ok(result.inside<=1&&!result.unexpected,label)
    assert.ok(!win.isVisible())
    return result.height
  }
  fs.mkdirSync(output,{recursive:true})
  const result=await exercise({run,resize,key,capture,check,sizes,densities})
  assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify(result,null,2))
  console.log('PASS',title,result.length,'scenes')
  await wait(30)
  driver.detach()
  win.destroy()
}
module.exports=function testDialog(title,resources,exercise){
  const watchdog=setTimeout(()=>{console.error('体验验收超时');app.exit(1)},90000)
  app.whenReady().then(()=>open(title,resources,exercise)).then(()=>{
    clearTimeout(watchdog);app.exit(0)
  }).catch(e=>{console.error(e);app.exit(1)})
}
