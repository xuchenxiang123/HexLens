'use strict'
const path=require('node:path')
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')

// 使用系统编译器在独立 STA 线程加载固定的本地源码。所有显示内容只走 JSON 数据管道。
const script=`$ErrorActionPreference='Stop'
$dir=$env:HEXLENS_APP
Add-Type -Path @((Join-Path $dir 'dxgi.cs'),(Join-Path $dir 'composition.cs'),(Join-Path $dir 'native.cs')) -ReferencedAssemblies System.Drawing,System.Windows.Forms,System.Web.Extensions,System,System.Core
[LensRibbon]::Run()`
function start(status,launch=spawn){
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  const child=launch(exe,['-NoLogo','-NoProfile','-NonInteractive','-STA','-Command',script],{
    windowsHide:true,env:{...process.env,HEXLENS_APP:__dirname},stdio:['pipe','pipe','ignore'],shell:false
  })
  const input=child.stdin
  let closed=false,mode='',timer,revision=0,drawn=-1
  function stop(){
    if(closed)return
    closed=true
    clearTimeout(timer)
    if(!input.destroyed)input.end()
    if(child.exitCode===null){
      const t=setTimeout(()=>{if(child.exitCode===null)child.kill()},750)
      t.unref()
      child.once('close',()=>clearTimeout(t))
    }
  }
  function fail(reason){
    if(closed)return
    stop()
    status('electron',typeof reason==='string'?reason:'process')
  }
  function guard(ms){
    clearTimeout(timer)
    timer=setTimeout(()=>fail('timeout'),ms)
    timer.unref()
  }
  child.on('error',fail)
  child.once('close',fail)
  input.on('error',fail)
  child.stdout.on('error',fail)
  createInterface({input:child.stdout}).on('error',fail).on('line',line=>{
    if(closed||line==='ready')return
    const tagged=/^([a-z]+):(\d+)$/.exec(line)
    if(tagged){
      if(Number(tagged[2])!==revision)return
      line=tagged[1]
    }else if(revision)return fail('protocol')
    if(['readback','missing','unknown','checking'].includes(line)){status(line);return}
    if(line!=='dcomp'&&line!=='layered')return fail()
    // C# 上一次回读成功后约 4.2 秒重新提交核对，即使输入未变也有回执。
    // 只让当前画面的绘制回执续期，给多次采样留余量。旧无编号协议无此保证。
    if(revision)guard(9000)
    else clearTimeout(timer)
    const changed=mode!==line,newFrame=revision!==drawn
    mode=line;drawn=revision
    if(changed)status(line)
    else if(newFrame)status('drawn')
  })
  guard(6500)
  return {
    stop,
    show(pid,bounds,view){
      if(closed)return
      if(view.revision&&revision!==view.revision){
        // 启动后进程仍可能卡在窗口或驱动调用中，不能只靠 stdin 是否可写。
        if(mode&&drawn===revision)guard(3500)
        revision=view.revision
      }
      const packet=JSON.stringify({...view,...bounds,pid})
      if(input.destroyed||input.writableLength>65536||packet.length>32768)return fail()
      input.write(packet+'\n')
    }
  }
}
module.exports={start}
