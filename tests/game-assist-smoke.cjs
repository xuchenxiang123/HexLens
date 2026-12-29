'use strict'
// electron.exe tests/game-assist-smoke.cjs app dist/验证/07-display
// Only our own hidden, sandboxed WebContents. No game, clipboard or desktop capture.
const {app,BrowserWindow,session}=require('electron')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {setTimeout:wait}=require('node:timers/promises')
const [rootArg,outputArg]=process.argv.slice(2)
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hexlens-game-assist-'))
app.setPath('userData',dir)
app.setPath('sessionData',dir)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('force-device-scale-factor','1')
const sizes=[[900,170],[400,310],[640,180],[360,264],[1280,220]]
const demo={
  show:'模拟对局 · 内瑟斯　第一轮强化',
  brief:'优先考虑无限循环往复，配合当前装备提升技能急速。',
  cards:[
    {name:'无限循环往复',value:'A',why:'已有法力与急速散件',note:'装备加成 +1.5 分',focus:true,rarity:'prismatic'},
    {name:'炼狱导管',value:'B',why:'已有技能急速散件',note:'装备加成 +1.5 分',rarity:'gold'},
    {name:'巨人杀手',value:'A',why:'历史高于英雄基准',note:'综合评分 58.8',rarity:'silver'}
  ]
}
function observe(){
  const get=s=>document.querySelector(s)
  const box=el=>el.getBoundingClientRect().toJSON()
  const root=document.documentElement
  return {size:[innerWidth,innerHeight],scroll:[root.scrollWidth,root.scrollHeight],
    state:get('#state').textContent,show:get('#line').textContent,brief:get('footer').textContent,
    empty:!get('section').hidden,offline:document.body.classList.contains('offline'),
    text:document.body.textContent,unsafe:!!get('main b,main img,main svg,footer b,#line b'),
    cards:Array.from(document.querySelectorAll('article'),a=>{
      const q=s=>a.querySelector(s)
      return {box:box(a),title:box(q('h2')),badge:box(q('strong')),name:q('h2').textContent,
        grade:q('strong').textContent,why:q('p').textContent,note:q('small').textContent,
        tier:a.dataset.tier,focus:a.classList.contains('focus'),warn:a.classList.contains('warn')}
    })}
}
async function read(win){
  assert.ok(!win.isVisible(),'The test window must stay hidden')
  return win.webContents.executeJavaScript('('+observe.toString()+')()')
}
async function until(win,label,fn,timeout=3500){
  const end=Date.now()+timeout
  while(Date.now()<end){
    const page=await read(win)
    if(fn(page))return page
    await wait(60)
  }
  throw Error('Panel did not reach '+label)
}
function checkLayout(page,index){
  const [w,h]=sizes[index]
  assert.deepEqual(page.size,[w,h])
  assert.ok(page.scroll[0]<=w&&page.scroll[1]<=h,'Overflow at '+w+'x'+h+' with '+page.cards.length+' cards: '+page.scroll)
  const inside=(b,r)=>b.width>0&&b.height>0&&b.left>=r.left-1&&b.right<=r.right+1&&b.top>=r.top-1&&b.bottom<=r.bottom+1
  for(const [i,c] of page.cards.entries()){
    assert.ok(inside(c.box,{top:0,left:0,right:w,bottom:h})&&inside(c.title,c.box)&&inside(c.badge,c.box))
    assert.ok(c.badge.left>=c.title.right,'Badge overlaps card name')
    if(!i)continue
    const prev=page.cards[i-1].box
    if(w>=516)assert.ok(c.box.left>=prev.right&&c.box.top===prev.top,'Expected one horizontal row')
    else assert.ok(c.box.top>=prev.bottom&&c.box.left===prev.left,'Expected stacked cards')
  }
}
async function main(){
  assert.ok(rootArg&&outputArg,'Expected app and output directories')
  const output=path.resolve(outputArg)
  fs.mkdirSync(output,{recursive:true})
  const {createGameAssist}=require(path.resolve(rootArg,'game-assist.cjs'))
  const service=createGameAssist(),windows=[],policies=[]
  const profile=session.fromPartition('game-assist-smoke',{cache:false})
  let rejected=false,shown=false
  try{
    const url=new URL(await service.start())
    assert.ok(/^http:\/\/127\.0\.0\.1:\d+\/#[A-Za-z0-9_-]{43}$/.test(url.href),'Expected loopback URL and fragment')
    profile.webRequest.onBeforeRequest((request,done)=>{
      const u=new URL(request.url)
      const valid=u.origin===url.origin&&request.method==='GET'&&!u.search&&
        ['/', '/view', '/favicon.ico'].includes(u.pathname)
      if(!valid)rejected=true
      done({cancel:!valid})
    })
    profile.webRequest.onResponseStarted(details=>{
      if(details.resourceType!=='mainFrame')return
      const headers=Object.fromEntries(Object.entries(details.responseHeaders||{}).map(([k,v])=>[k.toLowerCase(),v.join(' ')]))
      policies.push(headers)
    })
    for(const [width,height] of sizes){
      const win=new BrowserWindow({show:false,frame:false,skipTaskbar:true,useContentSize:true,width,height,
        webPreferences:{session:profile,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
      windows.push(win)
      win.on('show',()=>{shown=true})
      win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
      await win.loadURL(url.href)
      const page=await until(win,'connected',p=>p.state==='已连接')
      assert.ok(page.empty&&!page.cards.length&&!page.offline)
      assert.ok(!page.text.includes(url.hash.slice(1)))
    }
    assert.equal(policies.length,sizes.length)
    for(const h of policies){
      const policy=h['content-security-policy']
      assert.match(policy,/default-src 'none'/)
      assert.match(policy,/connect-src 'self'/)
      assert.match(policy,/frame-ancestors 'none'/)
      assert.match(policy,/script-src 'sha256-/)
      assert.match(policy,/style-src 'sha256-/)
      assert.doesNotMatch(policy,/unsafe-inline|unsafe-eval/)
      assert.equal(h['referrer-policy'],'no-referrer')
      assert.equal(h['cache-control'],'no-store')
    }
    async function publish(view,stale=[]){
      service.publish(view)
      const checks=await Promise.allSettled(windows.map(async(win,index)=>{
        const page=await until(win,'new ratings',p=>p.cards.length===view.cards.length&&p.show===view.show&&
          p.cards.every((c,i)=>c.name==='0'+(i+1)+view.cards[i].name&&c.grade===view.cards[i].value))
        assert.ok(!page.empty&&!page.offline&&!page.unsafe)
        assert.equal(page.state,'本轮评级')
        assert.equal(page.brief,view.brief)
        for(const old of stale)assert.ok(!page.text.includes(old),'Stale text after card replacement')
        for(const [i,c] of page.cards.entries()){
          const card=view.cards[i]
          assert.equal(c.why,card.why)
          assert.equal(c.note,card.note)
          assert.equal(c.tier,card.rarity)
          assert.equal(c.focus,!!card.focus)
          assert.equal(c.warn,!!(card.low||card.caution))
        }
        checkLayout(page,index)
      }))
      const failures=checks.filter(x=>x.status==='rejected')
      if(failures.length)throw Error(failures.map(x=>x.reason.message).join(' | '))
    }
    await publish(demo)
    await Promise.all(windows.map(async(win,i)=>{
      const [width,height]=sizes[i]
      await win.webContents.executeJavaScript('document.fonts.ready.then(()=>true)')
      await wait(120)
      const png=await win.webContents.capturePage()
      // 截图是物理像素，布局是 DIP。独立校验设备缩放和视口，避免 Retina 下误报。
      const metrics=await win.webContents.executeJavaScript('({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})')
      assert.deepEqual([metrics.width,metrics.height],[width,height])
      const scale=process.platform==='darwin'?require('electron').screen.getDisplayMatching(win.getBounds()).scaleFactor:metrics.dpr
      assert.deepEqual(png.getSize(),{width:Math.round(width*scale),height:Math.round(height*scale)})
      const name='game-assist-'+width+'x'+height+'.png'
      fs.writeFileSync(path.join(output,name),png.toPNG())
      console.log('Captured',name)
    }))
    service.publish({...demo,cards:[demo.cards[0],{name:'识别中',note:'等待卡面稳定'},demo.cards[2]]})
    for(const win of windows){
      const p=await until(win,'replacement pending',v=>v.cards[1]?.name==='02识别中')
      assert.deepEqual(p.cards.map(c=>c.grade),['A','—','A'])
      assert.equal(p.cards[1].tier,'')
      assert.ok(!p.text.includes('炼狱导管'))
    }
    const swapped={...demo,cards:demo.cards.slice()}
    swapped.cards[1]={name:'神射法师',value:'S',why:'<b>文本</b>',note:'<img>低样本',caution:true,rarity:'gold'}
    await publish(swapped,['炼狱导管','已有技能急速散件'])
    const four={show:'<b>四选一</b>',brief:'<b>模拟说明</b>',cards:[...swapped.cards,
      {name:'沃格勒特的巫师帽',value:'C',why:'先拿大棒，集齐大帽和中娅完成任务',note:'样本较少',low:true,rarity:'silver'}]}
    await publish({...four,cards:[
      {...four.cards[0],name:'属性叠属性叠属性！',why:'四个锻造器，下轮每格多一次刷新'},
      {...four.cards[1],name:'亮出你的剑',why:'转为近战，失去的射程越多加成越高'},
      {...four.cards[2],name:'巨人杀手',why:'缩小提速，对体型更大的英雄增伤'},
      four.cards[3]
    ]},[demo.show,demo.brief])
    await publish(four,['属性叠属性叠属性！','亮出你的剑'])
    const cleared=async(offline,timeout)=>Promise.all(windows.map(async win=>{
      const page=await until(win,offline?'disconnected':'cleared',p=>p.empty&&p.offline===offline,timeout)
      assert.equal(page.state,offline?'已断开':'已连接')
      assert.equal(page.cards.length,0)
      assert.equal(page.brief,'')
      for(const old of [...four.cards.map(c=>c.name),four.brief,four.show,demo.show,demo.brief])assert.ok(!page.text.includes(old))
    }))
    service.publish(null)
    await cleared(false)
    await publish(demo)
    await cleared(false,5500) // production four-second expiry with polling still active
    await publish(four)
    service.stop()
    await cleared(true)
    assert.ok(!shown&&!rejected,'Window shown or unexpected request')
    console.log('PASS: hidden panel, URL/CSP, 3/4 cards, layout, text, replacement, clear, expiry, disconnect')
  }finally{
    for(const win of windows)if(!win.isDestroyed())win.destroy()
    service.stop()
  }
}
app.whenReady().then(main).then(()=>app.exit(0)).catch(e=>{
  console.error(String(e.stack||e).replace(/#[A-Za-z0-9_-]{43}/g,'#redacted'))
  app.exit(1)
})

