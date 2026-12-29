'use strict'
// electron tests/hud-matrix.cjs <输出目录> [app 目录]
// 使用实际渲染页和布局函数，缩放由物理客户区换算成离屏 DIP，不会修改系统显示设置。
const {app,BrowserWindow}=require('electron')
const {once}=require('node:events')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-matrix-'))
const dir=path.resolve(process.argv[2]||temp)
const root=path.resolve(process.argv[3]||path.join(__dirname,'../app'))
fs.mkdirSync(dir,{recursive:true})
app.setPath('userData',temp);app.setPath('sessionData',temp)
app.disableHardwareAcceleration();app.dock?.hide()
const {ribbonBox}=require(path.join(root,'assistant.cjs'))
const names=['纯粹主义者 - 术师','属性叠属性叠属性！','鼓声暴起 低音轰鸣','沃格勒特的巫师帽']
const measure=String.raw`(()=>{
  const rect=el=>el.getBoundingClientRect()
  const cards=Array.from(document.querySelectorAll('aside'),node=>{
    const card=rect(node),badge=rect(node.querySelector('strong')),b=node.querySelector('b')
    const labels=[...node.querySelectorAll('b,span,small,em')]
    return {x:(card.left+card.right)/2,l:card.left,r:card.right,y:card.bottom,
      text:b.textContent,grade:node.querySelector('strong').textContent,
      inset:Math.min(...labels.map(el=>rect(el).left-badge.right)),
      clipped:labels.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.tagName)}
  })
  return {cards,w:innerWidth,h:innerHeight,footer:rect(document.querySelector('footer')).top}
})()`
async function run(){
  const win=new BrowserWindow({show:false,frame:false,transparent:true,focusable:false,skipTaskbar:true,
    webPreferences:{preload:path.join(root,'overlay-preload.cjs'),sandbox:true,
      nodeIntegration:false,contextIsolation:true,backgroundThrottling:false,offscreen:true}})
  win.setIgnoreMouseEvents(true)
  await win.loadFile(path.join(root,'overlay.html'))
  const wc=win.webContents
  let id=0,maxError=0,minGap=Infinity
  const failures=[],samples=[]
  for(const [w,h] of [[1366,768],[1920,1080],[2560,1440],[3440,1440],[3840,2160]]){
    for(const dpi of [1,1.25,1.5,1.75,2]){
      const area={x:0,y:0,width:Math.round(w/dpi),height:Math.round(h/dpi)}
      for(const n of [3,4])for(const [scale,lift] of [[80,4],[100,0],[125,0],[125,4]]){
        const box=ribbonBox({w,h},area,n,{scale,lift})
        const cards=names.slice(0,n).map((name,i)=>({name,value:'SABC'[i],
          x:.5+(i-(n-1)/2)*(n===3?.33:.28)*h/w,rarity:['prismatic','silver','gold','gold'][i],
          why:'连续攻击追加伤害',note:i===0?'普攻流 · 核心':'留意触发条件',focus:i===0,caution:i!==0}))
        const ready=once(wc.ipc,'ribbon-layout')
        win.setContentSize(box.width,box.height)
        wc.send('ribbon',{cards,show:'模拟预览 · 校准卡位'},++id)
        const watchdog=setTimeout(()=>{console.error('layout timeout',id,w,h,dpi,n,scale,lift);app.exit(1)},5000)
        const [,ack]=await ready
        clearTimeout(watchdog)
        assert.equal(ack,id)
        const m=await wc.executeJavaScript(measure)
        const label=[w,h,dpi,n,scale,lift].join('-')
        assert.equal(m.w,box.width,label)
        assert.equal(m.h,box.height,label)
        assert.equal(m.cards.length,n,label)
        assert.ok((box.y+box.height)*dpi<h*.158,label)
        for(const [i,c] of m.cards.entries()){
          const error=Math.abs(c.x*dpi-cards[i].x*w)
          maxError=Math.max(maxError,error)
          const gap=(c.l-(i?m.cards[i-1].r:0))*dpi
          minGap=Math.min(minGap,gap)
          assert.ok(c.r<=m.w&&c.inset>0&&gap>0&&c.y<m.footer&&error<1,label)
          assert.equal(c.text,names[i])
          assert.equal(c.grade,cards[i].value)
          if(c.clipped.length)failures.push({label,index:i,clipped:c.clipped})
        }
        if(dpi===1.5&&scale===125&&!lift){
          const image=await wc.capturePage(undefined,{stayHidden:true,stayAwake:true})
          fs.writeFileSync(path.join(dir,label+'.png'),image.toPNG())
        }
        samples.push({label,w,h,dpi,n,scale,lift,width:m.w,height:m.h,top:box.y})
        if(id%40===0)console.log('rendered',id)
      }
    }
  }
  win.destroy()
  fs.writeFileSync(path.join(dir,'matrix.json'),JSON.stringify({maxError,minGap,failures,samples},null,2))
  console.log(JSON.stringify({views:id,maxError,minGap,clipped:failures.length,first:failures.slice(0,4)}))
  assert.equal(id,200)
  assert.deepEqual(failures,[])
}
setTimeout(()=>{console.error('matrix timeout');app.exit(1)},60000)
app.whenReady().then(run).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)})
