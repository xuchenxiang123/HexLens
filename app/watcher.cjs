'use strict'
const path=require('node:path')
const fs=require('node:fs')
const {spawn}=require('node:child_process')
const {Tracker,rectOk}=require('./tracking.js')
const problems={language:'缺少系统简体中文文字识别组件，可切回手动模式。',system:'Windows 本机 OCR 未能启动，请检查系统组件。',capture:'已检测到游戏窗口，无法读取前台游戏画面，请检查无边框或窗口模式。',failed:'OCR 进程响应异常。已停用自动识别，请重新开启。',timeout:'读取器长时间没有响应，已停止识别。',game:'当前窗口未通过游戏识别。'}

// 每次启用只启动一个后台进程。当前会话失效时先断开回调，随后回收进程。
function run(labels,onEvent,onFailure,launch=spawn,now=()=>performance.now(),match=null,openingMs=0){
  const ms=Number.isSafeInteger(openingMs)&&openingMs>0&&openingMs<=120000?openingMs:0
  const allowed=ms?new Set(require('./shows.js').list('16.24').map(v=>v.id)):null
  const until=ms?now()+ms:0
  let intro=null,settled=false
  function confirmOpening(msg,t){
    if(!ms||settled||t>until)return
    if(msg.openingIssue==='ocr'||msg.type==='openingIssue'){
      settled=true
      onEvent({kind:'openingIssue'})
      return
    }
    if(msg.panel==='open'||msg.board||msg.blank){intro=null;return}
    if(!Object.hasOwn(msg,'opening'))return
    if(!allowed.has(msg.opening)||!Number.isSafeInteger(msg.seq)||msg.seq<0){intro=null;return}
    const first=intro
    if(first&&msg.seq<=first.seq)return
    intro={id:msg.opening,seq:msg.seq,t}
    if(first?.id!==intro.id||t-first.t<250||t-first.t>2500)return
    settled=true
    // 双帧确认后只停额外的开场 OCR，保留常规卡面和计分板观察。
    if(!ended&&!child.stdin.destroyed)child.stdin.write('{"intro":false}\n')
    onEvent({kind:'opening',id:intro.id})
  }
  const tracker=new Tracker(labels,match)
  const known=new Set(labels)
  let previous=null
  function confirmOwned(msg,t){
    const board=msg.board
    // 短按 Tab 有时只采到一帧。允许同一前台会话内短时间再次展开时交叉核对。
    if(!board&&msg.panel==='closed'&&previous&&t-previous.t<=5000&&msg.seq>previous.seq)return
    // 只接受计分板上唯一带本人麦克风标志的行。没有明确匹配的卡位留空。
    if(!match||msg.panel!=='unknown'||!Number.isSafeInteger(msg.seq)||msg.seq<0||
       !Number.isInteger(board?.row)||board.row<0||board.row>9||!Array.isArray(board.icons)||
       !board.icons.length||board.icons.length>5){previous=null;return}
    if(previous?.seq===msg.seq)return
    let manual=false
    const groups=board.icons.map(tile=>{
      const hit=tile&&(match.board||match)(tile)
      // 共用图标只产生待核对列表，必须再有本轮卡名或本人确认。
      if(Array.isArray(hit?.review)&&hit.review.length>1&&hit.review.length<=16&&hit.review.every(n=>known.has(n))){
        manual=true
        return hit.review
      }
      const shared=hit?.names?.length>1&&hit.score>=.915&&hit.margin>=.012
      return (hit?.strong||shared)&&Array.isArray(hit.names)&&hit.names.length<=16&&hit.names.every(n=>known.has(n))?hit.names:[]
    })
    const names=groups.map(a=>a.length===1?a[0]:'')
    const prior=previous
    previous={names,groups,seq:msg.seq,row:board.row,t,manual}
    if(!prior||prior.row!==board.row||names.length!==prior.names.length||msg.seq<=prior.seq||
       t-prior.t<60||t-prior.t>5000)return
    const stable=names.filter((name,i)=>name&&prior.names[i]===name&&names.indexOf(name)===names.lastIndexOf(name))
    const slots=groups.map((a,i)=>a.length===prior.groups[i].length&&a.every((n,k)=>n===prior.groups[i][k])?a:[])
    const confirm=manual||prior.manual
    previous.shared=JSON.stringify([slots,confirm])
    if(slots.some(a=>a.length>1)&&previous.shared!==prior.shared)onEvent({kind:'shared',slots,...(confirm?{manual:true}:{})})
    const key=stable.join('|')
    previous.key=key
    if(stable.length&&key!==prior.key)onEvent({kind:'owned',names:stable})
  }
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  const script=fs.readFileSync(path.join(__dirname,'watch.ps1'),'utf8').replace(/\r\n/g,'\n').replace(/^ +/gm,'')
  const child=launch(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{
    env:{...process.env,HEXLENS_APP:__dirname,HEXLENS_OPENING_MS:ms?String(ms):''},windowsHide:true,stdio:['pipe','pipe','ignore'],shell:false})
  let buf='',ended=false,armed=false,foreground=false,timer,box,exclusive,pid,full,gpu,blank,lastActivity=now()
  let changedSource=0,sourceSeq,session,signalKnown,dxError
  function stop(){
    if(ended)return
    ended=true;tracker.reset();match?.clear?.();clearInterval(timer)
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
    previous=null;intro=null
    arm(false);tracker.reset();match?.clear?.()
    if(!ended&&foreground)onEvent({kind:'blur'})
    foreground=false;box=session=signalKnown=dxError=sourceSeq=undefined;exclusive=pid=full=gpu=blank=undefined
  }
  function consume(msg) {
    const t=now();lastActivity=t
    if(msg.type==='blur')return blur()
    if(msg.type==='openingIssue')return confirmOpening(msg,t)
    if(msg.type==='error')return fail(msg.code)
    if(msg.type==='attached'&&rectOk(msg.rect)){
      blur()
      if(!ended)onEvent({kind:'attached',width:msg.rect.w,height:msg.rect.h})
      return
    }
    if(msg.type==='refresh'){
      if(!foreground)return
      previous=null
      arm(false)
      const event=tracker.refresh(msg.changed,msg.all===true)
      if(!ended&&event)onEvent(event)
      return
    }
    if(msg.type==='click'){
      if(armed&&foreground){
        tracker.click(msg,t)
        if(tracker.tap)arm(false)
      }
      return
    }
    if(msg.type!=='frame'||!rectOk(msg.rect))return fail('failed')
    const {x,y,w,h}=msg.rect
    const owner=Number.isSafeInteger(msg.pid)&&msg.pid>0?msg.pid:undefined
    // 同一进程可在原位重建窗口，不能跨前台会话累计两帧证据。
    const generation=Number.isSafeInteger(msg.session)?msg.session:undefined
    const move=!box||session!==generation||pid!==owner||x!==box.x||y!==box.y||w!==box.w||h!==box.h
    if(move){
      blur()
      if(ended)return
      foreground=true;box={x,y,w,h};pid=owner;session=generation
      onEvent({kind:'focus',rect:box,exclusive:msg.exclusive===true,...(pid?{pid,full:msg.full===true}:{})})
      if(ended)return
    }
    // 采集诊断只在新帧连续切换来源后刷新。失焦、模式变化和持续黑屏仍然立即上报。
    const displayChange=msg.exclusive!==exclusive||full!==msg.full||blank!==msg.blank||signalKnown!==msg.known
    if(move||displayChange||gpu===msg.gpu)changedSource=0
    else if(msg.seq!==sourceSeq)changedSource++
    sourceSeq=msg.seq
    if(typeof msg.exclusive==='boolean'&&(displayChange||changedSource>=3)){
      exclusive=msg.exclusive
      full=msg.full;gpu=msg.gpu;blank=msg.blank;signalKnown=msg.known
      dxError=!gpu&&typeof msg.dxError==='string'&&/^(?:0x[\dA-F]{8}|unavailable)$/.test(msg.dxError)?msg.dxError:''
      onEvent({kind:'display',exclusive,...(pid?{full:!!full,gpu:!!gpu,blank:!!blank,known:signalKnown!==false,dxError}:{})})
      if(ended)return
    }
    const event=tracker.frame(msg,t)
    arm(tracker.armed)
    if(!ended&&event){
      if(event.kind==='clear'&&msg.panel!==undefined&&msg.panel!=='closed')event.obscured=true
      // 只转发确认这一排的实采帧耗时。旧协议或异常计时不影响原有识别。
      const {sampleMs,ocrMs}=msg
      if(event.kind==='offer'&&msg.panel==='open'&&Number.isSafeInteger(sampleMs)&&Number.isSafeInteger(ocrMs)&&
        ocrMs>=0&&ocrMs<=sampleMs&&sampleMs<=18000)event.timing={sampleMs,ocrMs}
      onEvent(event)
    }
    if(!ended)confirmOwned(msg,t)
    if(!ended&&foreground)confirmOpening(msg,t)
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

