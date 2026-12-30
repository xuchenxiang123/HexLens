'use strict'
// electron tests/experience-draft-bench-scenes.cjs <临时输出目录> [app 目录]
// 正式预载接收离屏主进程合成的备选顺序，不读取游戏或玩家数据，不模拟游戏按键。
const {app,BrowserWindow,session,ipcMain,nativeImage}=require('electron')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-bench-'))
const out=path.resolve(process.argv[2]||tmp)
const root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
app.setPath('userData',tmp)
app.setPath('sessionData',tmp)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('force-device-scale-factor','1')
app.dock?.hide()
const preload=path.join(root,'draft-bench-preload.cjs')
const heroes=['烈娜塔 · 戈拉斯克','锤石','艾希','奥瑞利安索尔','努努和威朗普','弗拉基米尔','卡西奥佩娅','','亚索','金克丝']
require('../app/data.js')
const draft=require('../app/draft.js')
const fromBoard=(names,band='high')=>draft.benchRows(draft.standings(HEX_DATA,band),names)
const actual=fromBoard(heroes)
// 另造数值边界和缺失字段，分段阈值始终由宿主计算。
const rates=[52.5,51.6,44,49.3,55.5,null,0,null,100,48.1]
const tiers=['T1','T1','T3','T2','T0','','T3','','T0','']
const sample=heroes.map((hero,i)=>({hero,rate:rates[i],tier:tiers[i]}))
async function test(){
  fs.mkdirSync(out,{recursive:true})
  const errors=[],results=[]
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{
    errors.push('外部请求');cb({cancel:true})
  })
  const win=new BrowserWindow({show:false,frame:false,transparent:true,skipTaskbar:true,width:640,height:108,useContentSize:true,
    webPreferences:{offscreen:true,preload,nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}})
  const page=win.webContents,debug=page.debugger
  page.setWindowOpenHandler(()=>{errors.push('弹窗');return {action:'deny'}})
  page.on('console-message',e=>{if(e.level==='error'||e.level===3)errors.push(e.message.slice(0,120))})
  await win.loadFile(path.join(root,'experience-draft-bench.html'))
  debug.attach('1.3')
  const send=(name,params)=>debug.sendCommand(name,params)
  const run=fn=>page.executeJavaScript('('+fn.toString()+')()')
  const frame=()=>run(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))
  let token=0
  async function show(rows,band='前 5%'){
    const current=++token
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{ipcMain.off('draft-bench-drawn',done);reject(Error('备选视图超时 '+errors.join(' ')))},3000)
      function done(event,received){
        if(event.sender!==page||received!==current)return
        clearTimeout(timeout)
        ipcMain.off('draft-bench-drawn',done)
        resolve()
      }
      ipcMain.on('draft-bench-drawn',done)
      page.send('draft-bench-view',{token:current,band,rows})
    })
  }
  async function resize(width,height,scale){
    win.setContentSize(width,height)
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false})
    await frame()
    assert.deepEqual(await run(()=>[innerWidth,innerHeight,devicePixelRatio]),[width,height,scale])
  }
  async function shot(name){
    await frame()
    const {data}=await send('Page.captureScreenshot',{format:'png',fromSurface:true})
    const png=Buffer.from(data,'base64')
    fs.writeFileSync(path.join(out,name+'.png'),png)
    return nativeImage.createFromBuffer(png)
  }
  function inspect(){
    const q=id=>document.getElementById(id),bench=q('bench'),slots=Array.from(q('rows').children)
    const names=slots.map(el=>el.querySelector('.hero').textContent)
    const rates=slots.map(el=>el.querySelector('.rate').textContent)
    const tiers=slots.map(el=>el.querySelector('.tier')?.textContent||'')
    const rect=el=>el.getBoundingClientRect()
    const outside=[...document.querySelectorAll('body *')].filter(el=>{
      const r=rect(el)
      return r.width>0&&(r.left<-.01||r.right>innerWidth+.01||r.top<-.01||r.bottom>innerHeight+.01||
        el.clientWidth>0&&el.scrollWidth>el.clientWidth+1)
    }).map(el=>el.id||el.className||el.tagName)
    const interactive=!!document.querySelector('button,input,a,[tabindex],[contenteditable],select,img,iframe')||
      [document.documentElement,document.body,...document.querySelectorAll('body *')].some(el=>getComputedStyle(el).pointerEvents!=='none')
    const boxes=slots.map(el=>{const {x,y,width,height}=rect(el);return [x,y,width,height]})
    return {names,rates,tiers,boxes,outside,interactive,hidden:bench.hidden,header:document.querySelector('h1').innerText,
      width:rect(bench).width,height:rect(bench).height,version:document.querySelector('header>span').innerText}
  }
  async function check(rows,band='前 5%'){
    await show(rows,band)
    const v=await run(inspect)
    assert.deepEqual(v.outside,[],JSON.stringify([v.names,v.outside]))
    assert.equal(v.interactive,false)
    assert.equal(v.hidden,!rows.length)
    assert.deepEqual(v.names,rows.map(r=>r.hero||'未知英雄'))
    assert.deepEqual(v.rates,rows.map(r=>r.rate===null?'—':r.rate.toFixed(1)+'%'))
    assert.deepEqual(v.tiers,rows.map(r=>r.tier))
    if(!rows.length)return v
    assert.equal(v.header,'备选 · '+(band||'分段未知')+' · 历史胜率')
    assert.match(v.version,/26\.24 常规/)
    for(const [i,[x,y,width,height]] of v.boxes.entries()){
      if(i%5){
        const [left,top,w]=v.boxes[i-1]
        assert.ok(x>=left+w-.01&&y===top)
      }
      if(i>=5){
        const [left,top,w,h]=v.boxes[i-5]
        assert.ok(y>=top+h-.01&&x===left&&width===w&&height===h)
      }
    }
    return v
  }
  const all=fromBoard(HEX_DATA.champions.map(c=>c.name),'all')
  for(const width of [640,544])for(const scale of [1,1.25,1.5,1.75,2]){
    const save=scale===1||scale===2
    for(const n of [1,2,3,4,5,6,7,8,9,10]){
      const height=n>5?108:60
      if(n===1||n===6)await resize(width,height,scale)
      const v=await check(actual.slice(0,n))
      assert.equal(v.height,height)
      if(n<5)assert.ok(v.width<width)
      if(save&&[1,5,6,10].includes(n)){
        const image=await shot([width,scale,n].join('-'))
        assert.deepEqual(image.getSize(),{width:width*scale,height:height*scale})
        // 短名单两侧和第二行未用的格子应保留真实透明像素，不靠深色背景伪装。
        const data=image.toBitmap()
        assert.equal(data[3],n<5?0:255)
        assert.equal(data.at(-1),n<5||n===6?0:255)
      }
      results.push({width,height,scale,n,contentWidth:v.width})
    }
    await check(fromBoard(heroes,'all'),'全体')
    if(save)await shot(width+'-'+scale+'-all')
    await check(sample,'中分')
    if(save)await shot(width+'-'+scale+'-missing')
    await check([...sample].reverse(),'娱乐')
    for(let i=0;i<all.length;i+=10){
      const group=all.slice(i,i+10)
      if(group.length<=5)await resize(width,60,scale)
      await check(group,'全体')
    }
    await resize(width,60,scale)
    await check([sample[2],sample[2],sample[7],sample[1]],'')
    await check([actual[0]],'')
    await show([{hero:'未收录',tier:'T1',rate:100},{hero:'测试',rate:-1,tier:'T4'},
      {hero:'<img src=x>',rate:101,tier:null},null,{hero:'末项',rate:'42',tier:''}])
    const bad=await run(inspect)
    assert.deepEqual(bad.names,['未收录','测试','<img src=x>','未知英雄','末项'])
    assert.deepEqual(bad.tiers,Array(5).fill(''))
    assert.deepEqual(bad.rates,Array(5).fill('—'))
    assert.equal(bad.interactive,false)
    await resize(width,108,scale)
    await show([...actual,actual[0]])
    const capped=await run(inspect)
    assert.deepEqual(capped.names,actual.map(r=>r.hero))
    assert.deepEqual(capped.outside,[])
    const empty=await check([])
    assert.equal(empty.width,0)
    assert.equal(await run(()=>document.body.innerText),'')
  }
  assert.deepEqual(errors,[])
  assert.ok(!win.isVisible())
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify(results,null,2))
  console.log('BENCH PASS',results.length,'checks',token,'views',all.length,'heroes',errors.length,'errors')
  debug.detach()
  win.destroy()
}
const watchdog=setTimeout(()=>{console.error('横条测试超时');app.exit(1)},90000)
app.whenReady().then(test).then(()=>{clearTimeout(watchdog);app.exit(0)}).catch(e=>{console.error(e);app.exit(1)})
