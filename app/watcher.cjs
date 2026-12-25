'use strict'
const path=require('node:path')
const fs=require('node:fs')
const {spawn}=require('node:child_process')
const {Tracker,rectOk}=require('./tracking.js')
const problems={language:'缺少系统简体中文文字识别组件，可切回手动模式。',system:'Windows 本机 OCR 未能启动，请检查系统组件。',capture:'无法读取前台游戏画面，请检查无边框或窗口模式。',failed:'OCR 进程响应异常。已停用自动识别，请重新开启。',timeout:'读取器长时间没有响应，已停止识别。',game:'当前窗口未通过游戏识别。'}

// 每次启用只启动一个后台进程。当前会话失效时先断开回调，随后回收进程。
function run(labels,onEvent,onFailure,launch=spawn,now=()=>performance.now(),match=null){
  const tracker=new Tracker(labels,match)
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  const script=fs.readFileSync(path.join(__dirname,'watch.ps1'),'utf8')
  const child=launch(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true,stdio:['pipe','pipe','ignore'],shell:false})
  let buf='',ended=false,armed=false,foreground=false,timer,box,lastActivity=now()
  function stop(){
    if(ended)return
    ended=true;tracker.reset();clearInterval(timer)
    if(!child.stdin.destroyed)child.stdin.end('{"stop":true}\n')
    if(child.exitCode===null){
      const kill=setTimeout(()=>{if(child.exitCode===null)child.kill()},700)
      kill.unref();child.once('close',()=>clearTimeout(kill))
    }
  }
  function fail(code){
    if(ended)return
    stop();onFailure(typeof code==='string'&&Object.hasOwn(problems,code)?problems[code]:problems.failed)
  }
  function arm(value){
    if(ended||child.stdin.destroyed)return
    if(value||armed) {
      if(child.stdin.writableLength>2048)return fail('failed')
      child.stdin.write(value?'{"arm":true}\n':'{"arm":false}\n')
    }
    armed=value
  }
  function blur() {
    arm(false);tracker.reset()
    if(!ended&&foreground)onEvent({kind:'blur'})
    foreground=false;box=undefined
  }
  function consume(msg) {
    const t=now();lastActivity=t
    if(msg.type==='blur')return blur()
    if(msg.type==='error')return fail(msg.code)
    if(msg.type==='click'){
      if(armed&&foreground){
        tracker.click(msg,t)
        if(tracker.tap)arm(false)
      }
      return
    }
    if(msg.type!=='frame'||!rectOk(msg.rect))return fail('failed')
    const {x,y,w,h}=msg.rect
    const move=!box||x!==box.x||y!==box.y||w!==box.w||h!==box.h
    if(move){
      blur()
      if(ended)return
      foreground=true;box={x,y,w,h}
      onEvent({kind:'focus',rect:box})
      if(ended)return
    }
    const event=tracker.frame(msg,t)
    arm(tracker.armed)
    if(!ended&&event)onEvent(event)
  }
  child.stdin.on('error',()=>fail('failed'))
  child.stdout.on('error',()=>fail('failed'))
  child.on('error',()=>fail('system'))
  child.once('close',()=>fail('failed'))
  child.stdout.setEncoding('utf8')
  child.stdout.on('data',chunk=>{
    if(ended)return
    buf+=chunk
    if(buf.length>256*1024)return fail('failed')
    let br
    while(!ended&&(br=buf.indexOf('\n'))>=0){
      const line=buf.slice(0,br).trim();buf=buf.slice(br+1)
      if(!line)continue
      try{consume(JSON.parse(line))}catch{return fail('failed')}
    }
  })
  timer=setInterval(()=>{
    const age=now()-lastActivity
    if(age>18000)fail('timeout')
    else if(age>2150&&foreground)blur()
  },600)
  timer.unref()
  return {stop}
}
module.exports={run}

