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
  let closed=false,mode='',timer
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
  function fail(){
    if(closed)return
    stop()
    status('electron')
  }
  child.on('error',fail)
  child.once('close',fail)
  input.on('error',fail)
  child.stdout.on('error',fail)
  createInterface({input:child.stdout}).on('error',fail).on('line',line=>{
    if(closed||line==='ready')return
    if(['readback','missing','unknown','checking'].includes(line)){status(line);return}
    if(line!=='dcomp'&&line!=='layered')return fail()
    clearTimeout(timer)
    if(mode!==line){mode=line;status(line)}
  })
  timer=setTimeout(fail,6500)
  timer.unref()
  return {
    stop,
    show(pid,bounds,view){
      if(closed)return
      const packet=JSON.stringify({...view,...bounds,pid})
      if(input.destroyed||input.writableLength>65536||packet.length>32768)return fail()
      input.write(packet+'\n')
    }
  }
}
module.exports={start}
