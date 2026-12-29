'use strict'
// electron.exe tests/fullscreen-e2e.cjs <app directory> <LensFullscreen.exe> <output directory> blt|flip|zorder
// Uses the test window and simulated match state. OCR, DXGI, grading, rendering and readback are real.
// zorder keeps the swap chain windowed. After an independent pixel read it promotes
// only the fixture to topmost, then checks for disappearance and recovery.
const {app}=require('electron')
const fs=require('node:fs')
const path=require('node:path')
const {spawn,execFileSync}=require('node:child_process')
const {createInterface}=require('node:readline')
const {setTimeout:wait}=require('node:timers/promises')

const profile=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hexlens-fullscreen-'))
app.setPath('userData',profile)
app.setPath('sessionData',profile)
app.on('window-all-closed',()=>{}) // leave time to verify restoration and drain the helpers

const [rootArg,fixtureArg,outputArg,mode]=process.argv.slice(2)
const challenge=mode==='zorder'
const root=path.resolve(rootArg||'.'),fixture=path.resolve(fixtureArg||'.')
const output=path.resolve(outputArg||'.')
const local=name=>require(path.join(root,name))
const ps=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
const psArgs=['-NoProfile','-NoLogo','-NonInteractive','-Command']
const readerSource=path.join(__dirname,'fullscreen-readback.ps1')
const stamp=new Date().toISOString().replace(/[:.]/g,'-')
const base=path.join(output,`fullscreen-${challenge?'zorder':mode==='flip'?'flip':'blt'}-${stamp}-${process.pid}`)
const logFile=base+'.jsonl',reportFile=base+'.json',png=base+'.png'
const expected=['无限循环往复','炼狱导管','巨人杀手']
const ticket=1,started=performance.now()
const now=()=>Math.round(performance.now()-started)
const zero='0x00000000'
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((x,i)=>x===b[i])
const validFrame=t=>t.type==='frame'&&t.fullscreen===!challenge&&t.foreground&&t.hr===zero&&t.fullscreenHr===zero&&t.presents>0
const logs=[],errors=[],workers=new Set()
let session,fixtureChild,bound,lease,deadline,skipped=false,stopped=false,recording=false
let expectedCards=[],latestCards=[],fixtureCode=null,readbackCode=null
let sentRaise=false,firstVisibleAt
function record(source,data){
  const entry={at:now(),source,...data}
  logs.push(entry)
  if(recording)fs.appendFileSync(logFile,JSON.stringify(entry)+'\n')
}
function failure(source,e){
  const detail=String(e?.stack||e)
  errors.push(source+' '+detail)
  record('error',{component:source,detail})
}
function stop(){
  if(stopped)return
  stopped=true
  clearInterval(lease)
  clearTimeout(deadline)
  session?.disable()
}
function launch(name,file,args,options={}){
  const child=spawn(file,args,{windowsHide:true,shell:false,...options,stdio:['pipe','pipe','pipe']})
  record('child',{name,pid:child.pid})
  if(name!=='fixture')workers.add(child)
  child.stderr.setEncoding('utf8')
  child.stderr.on('data',text=>record(name+'-stderr',{text}))
  child.on('error',e=>failure(name,e))
  child.once('close',(code,signal)=>{
    workers.delete(child)
    if(name==='readback')readbackCode=code
    record('close',{name,code,signal})
  })
  return child
}
function lines(child,name,callback,json=true){
  const input=createInterface({input:child.stdout,crlfDelay:Infinity})
  input.on('line',line=>{
    if(!line.trim())return
    try{callback(json?JSON.parse(line):line)}
    catch(e){failure(name,e)}
  })
  input.on('error',e=>failure(name,e))
}

// The process-name substitution is confined to this launch. Pin both the newly
// created PID and its HWND, leave the production foreground checks in place,
// and turn all incoming click authorization into disarm operations.
function launchWatcher(file,args,options){
  const marker='!String.Equals(proc.ProcessName, "League of Legends", StringComparison.OrdinalIgnoreCase)'
  const arm='Interlocked.Exchange(ref armUntil, Now + 1450);'
  const script=args.at(-1)
  if(!bound||bound.pid!==fixtureChild.pid||script.split(marker).length!==2||script.split(arm).length!==2)
    throw new Error('Unexpected watcher source or unbound fixture')
  const restricted=script.replace(marker,`pid!=${bound.pid}u || h.ToInt64()!=${bound.hwnd}L || ${marker.replace('League of Legends','LensFullscreen')}`)
    .replace(arm,'Interlocked.Exchange(ref armUntil, 0);')
  const child=launch('watcher',file,[...args.slice(0,-1),restricted],options)
  lines(child,'watcher',msg=>{
    if(msg.type==='click')throw new Error('Unexpected click event')
    // Keep numerical diagnostics and expected fixture words only. No raw icons or arbitrary text.
    const {icons,board,lines:words,...meta}=msg
    const titles=words?.filter(w=>expected.includes(w.text)).sort((a,b)=>a.x-b.x).map(w=>w.text)
    record('capture',{...meta,titles})
  })
  return child
}

function startReadback(t){
  const command=`$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$read=[scriptblock]::Create([IO.File]::ReadAllText($env:LENS_TEST_READER))
& $read -TestPid ${t.pid} -Hwnd ${t.hwnd} -X ${t.x} -Y ${t.y} -W ${t.w} -H ${t.h} -Seconds ${challenge?10:7} -Png $env:LENS_TEST_PNG`
  const child=launch('readback',ps,[...psArgs,command],{env:{...process.env,HEXLENS_APP:root,
    LENS_TEST_READER:readerSource,LENS_TEST_PNG:png}})
  child.stdin.end()
  lines(child,'readback',msg=>{
    record('readback',msg)
    if(!challenge||sentRaise||stopped||fixtureChild.exitCode!==null||msg.type!=='sample')return
    if(msg.ok&&msg.visible&&msg.background&&msg.through&&latestCards.length===3&&
       logs.some(x=>x.source==='assistant'&&x.kind==='graphics'&&['dcomp','layered'].includes(x.renderer))&&
       same(msg.grades,latestCards.map(c=>c.value))){
      // Let both readers sample the baseline before challenging the native layer.
      if(firstVisibleAt===undefined)firstVisibleAt=now()
      if(now()-firstVisibleAt<300)return
      sentRaise=true
      fixtureChild.stdin.end('raise\n')
    }
  })
}

function prepare(){
  local('data.js')
  local('session.js')
  const {HEX_DATA:db,Match}=globalThis
  const Engine=local('engine.js'),{cardGuide}=local('insights.js')
  const ids=db.augmentIds||local('../mcp/catalog.json').augments
  const entries=Object.entries(ids).map(([id,name])=>({id:Number(id),name}))
  const labels=entries.map(x=>x.name)
  const matcher=local('icons.cjs').createMatcher(local('icon-index.json'),entries)
  const live={mode:'KIWI',time:150,blue:[{name:'内瑟斯',en:'Nasus',k:0,d:0,a:0,cs:0,
    items:['遗失的章节','鞋子','增幅典籍'],itemIds:[3802,1001,1052]}],red:[]}
  const state=Match.live(live,Match.blank())
  function grade(names){
    const s={...state,candidates:names}
    const rows=Engine.analyze(db,s).cards
    return names.map(name=>{
      const row=rows.find(r=>r.name===name)
      if(!row?.grade)throw new Error('Missing fixture grade for '+name)
      const guide=cardGuide(row,s)
      return {name,value:row.grade,why:guide.why,note:guide.sample,low:row.games>0&&row.games<db.lowSample}
    })
  }
  expectedCards=grade(expected)
  record('expected',{hero:state.hero,items:state.items,cards:expectedCards})
  const watcher=local('watcher.cjs'),run=watcher.run
  watcher.run=(pool,event,fail,_launch,clock,match)=>run(pool,e=>{
    record('tracker',e)
    event(e)
  },fail,launchWatcher,clock,match)
  const native=local('native.cjs'),startNative=native.start
  native.start=status=>startNative(status,(file,args,options)=>{
    const child=launch('native',file,args,options)
    lines(child,'native',line=>record('native',{line}),false)
    return child
  })
  const owner={isVisible:()=>false,isDestroyed:()=>false,webContents:{setBackgroundThrottling(){},isDestroyed:()=>false}}
  let row=0
  function hints(){
    return {ticket,row,status:'海斗镜 0.9 DEV1 · 内瑟斯 · 全屏验证',show:'内瑟斯　已购 '+state.items.join('、'),cards:latestCards}
  }
  function send(channel,event){
    if(stopped||channel!=='watch'||event.ticket!==ticket)return
    record('assistant',event)
    if(event.kind==='disabled')failure('assistant',event.message)
    if(event.kind==='clear'||event.kind==='partial')latestCards=[]
    if(event.kind==='offer'){
      // Never send expected names or grades to the renderer before their actual OCR event.
      if(!same(event.names,expected)){latestCards=[];return}
      row=event.row
      latestCards=grade(event.names)
      record('ratings',{cards:latestCards})
      session.update(hints())
    }
  }
  session=local('assistant.cjs').attach(owner,send,()=>matcher)
  function renew(){
    if(stopped)return
    session.readResult(session.readStart(),live)
    if(!session.start({...hints(),labels}))throw new Error('Assistant did not start')
    live.time+=4
  }
  return t=>{
    session.permit(true)
    renew()
    lease=setInterval(()=>{try{renew()}catch(e){failure('renew',e);stop()}},4000)
    startReadback(t)
  }
}

async function main(){
  if(process.platform!=='win32'||!rootArg||!fixtureArg||!outputArg||!['blt','flip','zorder'].includes(mode)||
     path.basename(fixture).toLowerCase()!=='lensfullscreen.exe'||!fs.statSync(fixture).isFile())
    throw new Error('Expected Windows, app directory, LensFullscreen.exe, output directory, blt, flip or zorder')
  fs.mkdirSync(output,{recursive:true})
  fs.writeFileSync(logFile,'',{flag:'wx'})
  recording=true
  const run=prepare()
  // Avoid interrupting even a background game. The test has no need for real match data.
  const check=execFileSync(ps,[...psArgs,"[Diagnostics.Process]::GetProcessesByName('League of Legends').Length"],
    {windowsHide:true,encoding:'utf8',timeout:5000})
  if(check.trim()!=='0'){skipped=true;record('skip',{reason:'Game active'});return}
  fixtureChild=launch('fixture',fixture,[challenge?'12':'9',mode])
  fixtureChild.stdin.on('error',e=>failure('fixture-stdin',e))
  if(!challenge)fixtureChild.stdin.end()
  deadline=setTimeout(stop,challenge?12500:9500)
  lines(fixtureChild,'fixture',t=>{
    if(t.pid!==fixtureChild.pid||!/^\d+$/.test(t.hwnd)||![t.x,t.y,t.w,t.h].every(Number.isSafeInteger)||
       t.mode!==mode||t.w<640||t.h<360)throw new Error('Fixture identity or bounds mismatch')
    record('fixture',t)
    if(t.type==='exit'){stop();return}
    if(validFrame(t)&&!bound&&!stopped){bound=t;run(t)}
  })
  // The fixture owns its deadline and restores windowed mode in finally.
  // Do not terminate a D3D application in the middle of its display transition.
  fixtureCode=await new Promise(resolve=>fixtureChild.once('close',resolve))
}

function summarize(){
  const all=name=>logs.filter(x=>x.source===name)
  const frames=all('fixture'),active=frames.filter(validFrame),end=frames.find(x=>x.type==='exit')
  const hit=all('tracker').find(x=>x.kind==='offer'&&same(x.slots.map(y=>y.name),expected)&&
    x.slots.every((s,i)=>['text','both'].includes(s.via)&&Math.abs(s.x-(.3+.2*i))<.015))
  const rated=all('ratings').find(x=>x.at>=hit?.at&&same(x.cards.map(c=>c.name),expected))
  const grades=expectedCards.map(c=>c.value)
  const captures=all('capture').filter(f=>f.type==='frame'&&f.pid===bound?.pid&&
    f.full&&!f.blank&&f.panel==='open'&&same(f.titles,expected))
  const gpuFrames=new Set(captures.filter(f=>f.gpu).map(f=>f.seq))
  const gdiFrames=new Set(captures.filter(f=>f.gpu===false).map(f=>f.seq))
  const native=all('assistant').filter(x=>x.kind==='graphics'&&['dcomp','layered'].includes(x.renderer))
  const samples=all('readback').filter(x=>x.type==='sample')
  const visible=samples.filter(s=>s.at>=rated?.at&&s.ok&&s.background&&s.through&&s.visible&&same(s.grades,grades)&&
    native.some(n=>n.at<=s.at)&&active.some(f=>f.at<=s.at&&s.at-f.at<750)&&active.some(f=>f.at>s.at&&f.at-s.at<750))
  const quns3=visible.some(s=>active.some(f=>f.at<=s.at&&s.at-f.at<400&&f.quns===3)&&
    active.some(f=>f.at>s.at&&f.at-s.at<400&&f.quns===3))
  const evidence=visible.some(x=>x.saved)&&fs.existsSync(png)
  const checks={
    dxgi:frames.some(f=>f.type==='request'&&f.fullscreen===!challenge&&f.hr===zero&&f.fullscreenHr===zero)&&active.length>1,
    capture:challenge?new Set(captures.map(f=>f.seq)).size>=2:gpuFrames.size>=2,
    ocr:!!hit,
    ratings:!!rated&&grades.length===3&&same(rated.cards.map(c=>c.value),grades),
    native:native.length>0,
    visibleAndClickThrough:visible.length>0,
    restored:fixtureCode===0&&end?.hr===zero&&end.fullscreenHr===zero&&end.fullscreen===false,
    readback:readbackCode===0, png:evidence
  }
  let recovery
  if(challenge){
    const raised=frames.find(f=>f.type==='raise'&&f.topmost&&f.foreground&&!f.fullscreen)
    const holdEnd=frames.find(f=>f.type==='holdEnd'&&f.topmost&&f.foreground&&!f.fullscreen&&f.at>raised?.at)
    // Compare like with like. A capture API which never sees the ribbon
    // cannot establish its disappearance just because the other one sees it.
    const stages=['gdi','dxgi'].map(api=>{
      const before=visible.find(s=>s.api===api&&s.at<=raised?.at)
      const covered=samples.find(s=>s.api===api&&s.at>raised?.at&&s.at<holdEnd?.at&&s.ok&&s.background&&s.through&&s.uncovered)
      const after=visible.filter(s=>s.api===api&&s.at>holdEnd?.at&&active.some(f=>f.at>s.at&&f.at-s.at<750&&f.topmost))
      const sustained=after.some(s=>s.at-after[0].at>=300)
      return {api,before,covered,after,sustained}
    })
    const {api,before,covered,after,sustained}=stages.find(s=>s.before&&s.covered&&s.sustained)||
      stages.find(s=>s.before&&s.covered)||stages.find(s=>s.before)||stages[0]
    checks.reclaimed=!!before&&!!covered&&!!holdEnd
    checks.recovered=sustained&&end?.reason==='timeout'
    recovery={api,beforeMs:before?.at,topmostMs:raised?.at,coveredMs:covered?.at,holdEndMs:holdEnd?.at,
      restoredMs:after[0]?.at,delayMs:after.length?after[0].at-holdEnd.at:null,verifiedSamples:after.length}
  }
  const passed=!skipped&&!errors.length&&Object.values(checks).every(Boolean)
  // 即使全部通过，机器只验证了坐标、回读和穿透，不能报告玩家实际看见。
  const result={mode,passed,skipped,checks,playerVisible:null,fixtureCode,readbackCode,recovery,
    timing:all('assistant').find(x=>x.kind==='evidence'&&x.timing?.first)?.timing||null,
    quns3DuringReadback:quns3,
    assessment:skipped?'game-active':!passed?'incomplete':challenge?'DXGI borderless, topmost recovery verified':
      quns3?'DXGI fullscreen, QUNS=3':'DXGI fullscreen, no simultaneous QUNS=3',
    quns:[...new Set(active.map(x=>x.quns))],composition:[...new Set(active.map(x=>x.composition))],
    size:bound&&[bound.w,bound.h],presents:active.at(-1)?.presents,
    renderers:[...new Set(native.map(x=>x.renderer))],gpuFrames:gpuFrames.size,gdiFrames:gdiFrames.size,
    nativeVisibility:[...new Set(native.map(x=>x.visibility).filter(Boolean))],
    ocr:hit?.slots.map(x=>x.name),grades:rated?.cards.map(c=>c.value),
    samples:samples.length,verifiedSamples:visible.length,apis:[...new Set(visible.map(x=>x.api))],
    errors,report:reportFile,log:logFile,png:evidence?png:null}
  if(recording)fs.writeFileSync(reportFile,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
  console.log(JSON.stringify(result))
  return passed?0:skipped?2:1
}
app.whenReady().then(main).catch(e=>failure('main',e)).finally(async()=>{
  stop()
  for(let i=0;workers.size&&i<25;i++)await wait(100)
  for(const worker of workers){
    failure('cleanup','Helper did not close, PID '+worker.pid)
    if(worker.exitCode===null)worker.kill()
  }
  app.exit(summarize())
})
