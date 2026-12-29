'use strict'
;((root)=>{
  // 识别、选卡、对局轮询都可能更新界面。只有语义事件进入此队列，不在渲染函数里发请求。
  function create(host,paint,delay=650){
    const coach=root.HexCoach.create()
    let s,res,options={},context={},capture=null,change='',scene=''
    let active=null,queued=null,timer,error=null,lastOfferKey=''
    function describe(focus='auto',question=''){
      // 新装备优先于已收起的旧卡组。「选卡」仍可单独回看上次牌面。
      if(focus==='auto'&&!context.review&&!s.candidates.length){
        if(change)focus='gear'
        else if(scene==='team'&&s.red.some(p=>p.name)&&options.mode==='auto')focus='team'
      }
      const view=root.HexInsights.explain(s,res,focus,context)
      const {provider,model}=options
      const extra=question.trim()
      const info={...context,focus:view.focus,recent:view.focus==='cards'?context.recent:null,change}
      const query=extra||view.question
      const key=coach.key(s,res,{...info,provider,model,question:query})+(extra?'|custom':'')
      // 切出游戏后只复用同一组牌在屏幕上时的回答，保留原时间并标明为回看。
      const cached=coach.get(key)||(!extra&&info.recent&&coach.get(lastOfferKey))
      const answer=cached?JSON.parse(cached):null
      const pending=active&&active.scope===context.scope&&(active.key===key||!extra&&!!info.recent&&active.key===lastOfferKey)
      return {...view,info,key,query,answer,pending,waiting:!!active,used:coach.used(),
        error:error&&(error.key===key||!extra&&info.recent&&error.key===lastOfferKey)?error.message:'',custom:!!extra}
    }
    function preview(view){
      return {id:options.provider,model:options.model,snapshot:root.Match.snapshot(s,res,view.info),question:view.query}
    }
    function clearQueue(){
      clearTimeout(timer)
      queued=null
    }
    function cancel(silent=false){
      clearQueue()
      if(!active)return
      error=silent?null:{key:active.key,message:'已取消请求，服务商可能已计费。'}
      active=null
      host.cancel().catch(()=>{})
      if(!silent)paint()
    }
    function reset(){
      cancel(true)
      error=null;change='';scene='';capture=null;context={};lastOfferKey=''
      coach.reset()
    }
    function canAuto(){
      return host&&options.mode==='auto'&&options.ready&&!options.paused&&
        s.hero&&s.source!=='示例局'&&!context.partial&&coach.used()<options.limit
    }
    async function send(view,automatic=false){
      if(view.info.scope!==context.scope||!host||active||!s.hero||!options.ready||options.mode==='local'||!view.ready&&!view.custom)return
      if(!automatic)clearQueue()
      if(automatic&&(!canAuto()||view.answer||!coach.reserve(view.key,options.limit)))return
      const payload=preview(view)
      const request={key:view.key,focus:view.focus,at:s.time,scope:context.scope}
      active=request;error=null
      paint()
      try{
        const text=await host.ask(payload)
        if(active===request&&request.scope===context.scope)coach.set(view.key,JSON.stringify({text,at:request.at,automatic}))
      }catch(e){
        if(active===request&&request.scope===context.scope)error={key:view.key,message:e.message||'请求失败，请稍后重试。'}
      }finally{
        if(active===request){
          active=null
          // 过期回复留在对应快照的缓存里，不覆盖后来一轮的解读。
          const current=describe(request.focus,view.custom?view.query:'')
          paint(request.scope===context.scope&&(current.key===request.key||current.info.recent&&request.key===lastOfferKey)?
            {focus:view.focus,failed:!!error,automatic}:null)
          if(queued?.due)flush()
        }
      }
    }
    function flush(){
      if(!queued)return
      if(active){queued.due=true;return}
      const {focus,key}=queued
      clearQueue()
      if(!canAuto())return
      const current=describe(focus)
      if(current.key===key&&current.ready)send(current,true)
    }
    function update(state,result,next){
      s=state;res=result
      const reconfigured=next.mode!==options.mode||next.provider!==options.provider||
        next.model!==options.model||next.ready!==options.ready
      if(reconfigured){cancel(true);error=null;lastOfferKey=''}
      options=next
      if(next.partial||s.candidates.length&&!next.capture||capture&&(
        capture.band!==s.band||capture.round!==s.picked.join('|')||capture.show!==s.showId)){
        capture=null;lastOfferKey=''
      }
      if(next.capture&&!next.partial){
        const recent=root.Match.captureOffer(s,res)
        capture=recent&&{...recent,band:s.band,round:s.picked.join('|'),show:s.showId}
      }
      const scope=root.Match.buildScope(s,next.paths,context.scope)
      if(scope!==context.scope){
        // 旧流派、失联和装备缺读都不能复用在途与回看引用。保留本局配额，不因这些变化发起请求。
        lastOfferKey='';error=null;clearQueue()
      }
      context={scope,review:!!next.review,partial:!!next.partial,recent:!s.candidates.length&&capture||null}
      if(next.capture&&capture)lastOfferKey=describe('cards').key
      const {focus,event,change:delta}=coach.observe(s,res,context)
      if(event&&event!=='review')scene=focus
      if(scope.signal&&scope.signal!=='fresh')change=''
      else if(event==='equipment')change=delta
      else if(event&&event!=='review')change=''
      if(!canAuto()||reconfigured||next.skip){
        clearQueue()
        return
      }
      if(!event)return
      clearQueue()
      const view=describe(focus)
      if(!view.ready||view.answer||view.pending)return
      queued={focus,key:view.key}
      timer=setTimeout(flush,delay)
    }
    return {update,describe,preview,send,cancel,reset,recentOffer:()=>context.recent,used:coach.used,busy:()=>!!active,
      activeFocus:()=>active?.focus,clearQueue}
  }
  root.HexAnalysis=Object.freeze({create})
})(globalThis)
