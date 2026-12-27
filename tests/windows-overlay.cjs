'use strict'
// 使用 Electron 在 Windows 上运行。只对本测试创建的透明提示窗模拟丢失置顶，不接触游戏。
const {app}=require('electron')
const path=require('node:path')
const fs=require('node:fs')
const {once}=require('node:events')
const run=require('node:util').promisify(require('node:child_process').execFile)
const assert=require('node:assert/strict')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const root=path.resolve(process.argv[2]||path.join(__dirname,'../app'))
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hexlens-stack-'))
app.setPath('userData',dir)
app.setPath('sessionData',dir)
let emit,ribbon,session
require(path.join(root,'watcher.cjs')).run=(_names,event)=>{emit=event;return {stop(){}}}
app.on('browser-window-created',(_,win)=>{
  ribbon=win
  win.setOpacity(0)
})
async function dropTop(){
  const handle=ribbon.getNativeWindowHandle().readBigUInt64LE()
  const code=`$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class RibbonTest {
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
  [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h,int n);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
  public static bool Drop(IntPtr h,uint expected) {
    uint pid;
    if (GetWindowThreadProcessId(h,out pid)==0 || pid!=expected || (GetWindowLongW(h,-20)&8)==0) return false;
    return SetWindowPos(h,new IntPtr(-2),0,0,0,0,0x213) && (GetWindowLongW(h,-20)&8)==0;
  }
}
'@
if (-not [RibbonTest]::Drop([IntPtr]::new([long]${handle}),${process.pid})) { throw 'native topmost simulation failed' }
`
  await run(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',code],{windowsHide:true,timeout:6000})
}
async function test(){
  assert.equal(process.platform,'win32')
  const owner={isVisible:()=>false,isDestroyed:()=>false,webContents:{setBackgroundThrottling(){},isDestroyed:()=>false}}
  session=require(path.join(root,'assistant.cjs')).attach(owner,()=>{})
  session.permit(true)
  function renew(){
    session.readResult(session.readStart(),{mode:'KIWI',time:410,blue:[{name:'格雷福斯'}],red:[]})
    assert.ok(session.start({ticket:1,status:'模拟置顶恢复',labels:['弹球','拯救','夜狩']}))
  }
  renew()
  await once(ribbon.webContents,'did-finish-load')
  emit({kind:'focus',rect:{x:0,y:0,w:1280,h:720},exclusive:false})
  await wait(120)
  assert.ok(ribbon.isVisible()&&ribbon.isAlwaysOnTop())
  assert.equal(ribbon.isFocused(),false)
  assert.equal(ribbon.getOpacity(),0)
  await dropTop()
  console.log('Removed native WS_EX_TOPMOST. Electron reports',ribbon.isAlwaysOnTop())
  await wait(1200)
  assert.ok(ribbon.isAlwaysOnTop(),'periodic recovery failed')
  assert.equal(ribbon.isFocused(),false)
  console.log('Periodic recovery passed')
  renew()
  emit({kind:'display',exclusive:true})
  await dropTop()
  await wait(950)
  assert.equal(ribbon.isAlwaysOnTop(),true,'fullscreen fallback lost topmost')
  assert.equal(ribbon.isFocused(),false)
  emit({kind:'display',exclusive:false})
  assert.ok(ribbon.isAlwaysOnTop())
  emit({kind:'blur'})
  assert.equal(ribbon.isVisible(),false)
  console.log('WINDOWS OVERLAY PASS')
}
app.whenReady().then(test).then(()=>{session.disable();app.exit(0)}).catch(err=>{console.error(err);app.exit(1)})

