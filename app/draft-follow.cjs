'use strict'
const {createClient,DraftIssue}=require('./draft-client.cjs')
const playing=new Set(['GameStart','InProgress','Reconnect'])
const standby=new Set(['None','Lobby','Matchmaking','CheckedIntoTournament','ReadyCheck','FailedToLaunch',
  'WaitingForStats','PreEndOfGame','EndOfGame','TerminatedInError','WatchInProgress'])
const issues=new Set(['discovery','client','connection','timeout','certificate','auth','invalid','endpoint'])

// 这里的 round 是进程内的选人流水号，不是游戏 ID。无法证明连续性时重新编号，
// 取消、重排、断开和重新授权都不能通过同名英雄沿用上一次的预选。
function createFollow(heroes,send,{open=createClient,platform=process.platform,now=Date.now,
  later=setTimeout,cancel=clearTimeout,onBench}={}){
  const names=new Map(heroes.map(h=>[h.id,h.name]))
  let session,serial=0
  function emit(s,state,hero='',issue=''){
    if(session!==s)return
    if(state==='select'&&s.state!=='select')s.round=++serial
    if(state!=='select'&&state!=='playing')s.round=0
    const next={state,hero,issue,round:s.round}
    if(state==='select'&&s.includeBench)next.withBench=true
    const key=JSON.stringify(next)
    if(key===s.last)return
    s.last=key
    s.benchKey=''
    if(state!=='select')s.retryAt=0
    s.state=state
    send(next)
  }
  async function updateBench(s,id){
    if(session!==s||!s.includeBench)return
    const start=now()
    let seats=null
    if(start>=s.retryAt){
      try{
        const ids=await s.client.bench(s.controller.signal)
        if(session!==s)return
        if(now()<start||now()-start>650)throw new DraftIssue('timeout')
        // 选人和备选是两次读取。若刚换人，不能把当前本人也标为可换。
        seats=ids.filter(other=>other!==id).map(other=>names.get(other)||'')
        s.retryAt=0
      }catch{
        // 备选不可用时只撤下过时名单，保留本人的连续场次和预选。
        if(session!==s)return
        s.retryAt=now()+3500
      }
    }
    const key=JSON.stringify(seats)
    if(key===s.benchKey)return
    s.benchKey=key
    onBench({round:s.round,seats})
  }
  async function poll(s){
    if(session!==s)return
    const started=now()
    let delay=1800
    try{
      // 睡眠唤醒、失去调度时，不把间隔两侧的选人场景当作同一局。
      if(s.state==='select'&&(started<s.at||started-s.at>5500))emit(s,'unavailable','','timeout')
      const sample=await s.client.sample(s.controller.signal)
      if(session!==s)return
      const end=now()
      if(end<started||end-started>(s.state==='select'?3000:8000))throw new DraftIssue('timeout')
      s.at=end
      if(sample.phase==='ChampSelect'){
        emit(s,'select',names.get(sample.id)||'',sample.id&&!names.has(sample.id)?'unknown':'')
        await updateBench(s,sample.id)
        delay=Math.max(100,700-Math.max(0,now()-end))
      }else{
        if(playing.has(sample.phase)){emit(s,'playing');delay=3200}
        else if(standby.has(sample.phase))emit(s,'idle')
        else throw new DraftIssue('invalid')
      }
      s.errors=0
    }catch(e){
      if(session!==s)return
      const issue=e instanceof DraftIssue&&issues.has(e.message)?e.message:'connection'
      const wasSelecting=s.state==='select'
      emit(s,'unavailable','',issue)
      // 持续没有客户端时不反复启动定位进程。重新连接时重新验证文件和客户端身份。
      delay=wasSelecting?1200:Math.min(15000,2500*2**Math.min(3,s.errors++))
    }
    if(session===s)s.timer=later(()=>poll(s),delay)
  }
  function start(includeBench=false){
    if(platform!=='win32')throw Error('自动跟随仅支持 Windows。')
    if(session)throw Error('已开启选人跟随。')
    const s=session={client:open(),controller:new AbortController(),state:'off',errors:0,round:0,at:now(),
      includeBench:includeBench===true&&typeof onBench==='function',retryAt:0}
    emit(s,'starting')
    s.timer=later(()=>poll(s),0)
  }
  function stop(){
    if(!session)return
    const s=session
    session=null
    cancel(s.timer)
    s.controller.abort()
    s.client.close()
    send({state:'off',hero:'',issue:'',round:0})
  }
  return {start,stop,active:()=>!!session,state:()=>session?.state||'off'}
}
module.exports={createFollow}
