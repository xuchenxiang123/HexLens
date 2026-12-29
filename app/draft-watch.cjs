'use strict'
const path=require('node:path')
const fs=require('node:fs')
const {spawn}=require('node:child_process')
const problems={
  system:'无法启动选人识别，请检查 Windows PowerShell 和系统 OCR。',
  language:'未找到简体中文 OCR，请检查 Windows 语言选项。',
  client:'未找到前台英雄联盟客户端，请重新开始并切到选人页。',
  select:'框选窗口启动失败，可重试或手动查询。',
  capture:'无法读取名称区域，请重新框选或手动查询。',
  ocr:'系统文字识别失败，请重试或手动查询。',
  cancelled:'已取消框选。',
  changed:'客户端窗口已变化，请重新框选。',
  expired:'本次选人识别已结束。',
  empty:'持续未读到英雄名，已停止。可重新框选。',
  timeout:'选人识别未响应，已停止。',
  failed:'选人识别异常，已停止。'
}
// 只将随包词典下发给独立的本地识别进程。主窗收不到 OCR 原文和窗口信息。
function createDraftWatch(heroes,send,{launch=spawn,platform=process.platform,now=Date.now,
  every=setInterval,clear=clearInterval}={}){
  const names=new Map(heroes.map(h=>[h.id,h.name]))
  let session
  function stop(reason=''){
    if(!session)return
    const {child,timer}=session
    session=null
    clear(timer)
    if(!child.stdin.destroyed)child.stdin.end('\n')
    if(child.exitCode===null){
      const kill=setTimeout(()=>{if(child.exitCode===null)child.kill()},650)
      kill.unref()
      child.once('close',()=>clearTimeout(kill))
    }
    send({state:'off',message:reason})
  }
  function start(){
    if(platform!=='win32')throw Error('自动选人识别仅支持 Windows。')
    if(session)throw Error('选人识别已在运行。')
    const table=heroes.map(({id,name,title})=>({id,name,title}))
    const payload=Buffer.from(JSON.stringify(table)).toString('base64')
    if(!names.size||payload.length>65536)throw Error('选人词典不可用。')
    const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
    let child
    try{
      const script=fs.readFileSync(path.join(__dirname,'draft-watch.ps1'),'utf8')
      child=launch(exe,['-NoLogo','-NoProfile','-NonInteractive','-STA','-Command',script],
        {env:{...process.env,HEXLENS_APP:__dirname},windowsHide:true,stdio:['pipe','pipe','ignore'],shell:false})
    }catch{throw Error(problems.system)}
    let buffer='',phase='boot',last='',prior=null,seq=0,ms=-1,offset=Infinity
    let lastAt=now(),deadline=lastAt+20000,emptyAt=null
    const current=()=>session?.child===child
    function report(state,name=''){
      if(!current()||last===state+'|'+name)return
      last=state+'|'+name
      send({state,name})
    }
    function fail(key){if(current())stop(Object.hasOwn(problems,key)?problems[key]:problems.failed)}
    function check(){
      if(!current())return
      const t=now()
      if(t>deadline)return fail(phase==='scan'?'expired':'timeout')
      if(phase!=='scan')return
      if(t-lastAt>8000)return fail('timeout')
      if(prior&&t-lastAt>1500){prior=null;report('unknown')}
    }
    function receive({kind,id,seq:n,ms:time}){
      if(typeof kind!=='string'||!Number.isSafeInteger(n)||n!==seq+1||
        !Number.isSafeInteger(time)||time<ms||time<0||!Number.isSafeInteger(id))return fail('failed')
      if(Object.hasOwn(problems,kind))return fail(kind)
      check()
      if(!current())return
      const t=now()
      seq=n;ms=time;lastAt=t
      offset=Math.min(offset,t-time)
      if(phase==='boot'&&kind==='waiting'){
        phase='waiting';deadline=t+35000;return report('waiting')
      }
      if(phase==='waiting'&&kind==='selecting'){
        phase='selecting';deadline=t+35000;return report('selecting')
      }
      if(phase==='selecting'){phase='scan';deadline=t+600000}
      if(phase!=='scan')return fail('failed')
      if(kind==='paused'||kind==='covered'){prior=null;emptyAt=null;return report(kind)}
      if(kind!=='frame')return fail('failed')
      // 仅连续两帧的同一已知编号可以展示。未知、焦点切换、积压管道都撤回旧结果。
      if(!names.has(id)||t-time-offset>1200){
        prior=null;emptyAt??=t
        if(t-emptyAt>=30000)return fail('empty')
        return report('unknown')
      }
      emptyAt=null
      const stable=prior?.id===id&&time-prior.time>=150&&time-prior.time<=1500&&t-prior.t>=100
      prior={id,time,t}
      if(stable)report('hero',names.get(id))
      else report('checking')
    }
    session={child,timer:every(check,150)}
    child.once('error',()=>fail('system'))
    child.once('close',()=>fail('failed'))
    child.stdin.on('error',()=>fail('failed'))
    child.stdout.on('error',()=>fail('failed'))
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',data=>{
      if(!current())return
      buffer+=data
      if(buffer.length>8192)return fail('failed')
      const lines=buffer.split('\n')
      buffer=lines.pop()
      for(const line of lines){
        if(!current())return
        try{receive(JSON.parse(line))}
        catch{return fail('failed')}
      }
    })
    report('boot')
    child.stdin.write(payload+'\n')
  }
  return {start,stop,active:()=>!!session}
}
module.exports={createDraftWatch}
