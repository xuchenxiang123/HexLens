'use strict'
const path=require('node:path'),fs=require('node:fs')
const {spawn}=require('node:child_process')

// 只在选人阶段启动一个本地进程。主进程核对心跳新鲜度，窗口坐标不下发到网页。
function watch(onFrame,onFailure,{launch=spawn,now=Date.now,every=setInterval,clear=clearInterval}={}){
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  const script=fs.readFileSync(path.join(__dirname,'draft-anchor.ps1'),'utf8')
  const child=launch(exe,['-NoLogo','-NoProfile','-NonInteractive','-STA','-Command',script],
    {env:{...process.env,HEXLENS_APP:__dirname},stdio:['pipe','pipe','ignore'],shell:false,windowsHide:true})
  let buffer='',active=true,last=now(),tick=-1,offset=Infinity,timer
  function stop(){
    if(!active)return
    active=false
    clear(timer)
    if(child.stdin?.writable)child.stdin.end('\n')
    if(child.exitCode===null){
      const timeout=setTimeout(()=>{if(child.exitCode===null)child.kill()},650)
      timeout.unref()
      child.once('close',()=>clearTimeout(timeout))
    }
  }
  function failed(){
    if(!active)return
    stop()
    onFailure()
  }
  child.once('error',failed)
  child.once('close',failed)
  child.stdin.on('error',failed)
  child.stdout.on('error',failed)
  child.stdout.on('data',chunk=>{
    if(!active)return
    buffer+=chunk.toString('utf8')
    if(buffer.length>8192)return failed()
    const lines=buffer.split('\n')
    buffer=lines.pop()
    if(!lines.length)return
    // 恢复调度时只取最新的完整行。切出信号不能被缓冲区里的旧位置覆盖。
    let box=null
    const at=now()
    if(at<last||at-last>(tick<0?12000:3500))return failed()
    for(const line of lines){
      const m=/^(\d{1,12}) (?:-|(-?\d{1,6}) (-?\d{1,6}) (\d{1,5}) (\d{1,5}))\r?$/.exec(line)
      if(!m||+m[1]<=tick)return failed()
      tick=+m[1]
      offset=Math.min(offset,at-tick)
      box=m[2]===undefined?null:{x:+m[2],y:+m[3],width:+m[4],height:+m[5]}
      if(box&&(box.width<320||box.height<180||box.width>32768||box.height>32768||
        Math.abs(box.x)>131072||Math.abs(box.y)>131072))return failed()
    }
    last=at
    onFrame(at-tick-offset<=650?box:null)
  })
  timer=every(()=>{
    if(!active)return
    const age=now()-last
    if(age<0||age>(tick<0?12000:3500))failed()
    else if(tick>=0&&age>650)onFrame(null)
  },200)
  return stop
}
module.exports={watch}
