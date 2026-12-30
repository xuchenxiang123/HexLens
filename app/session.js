'use strict'
;(() => {
  const db=globalThis.HEX_DATA
  const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const lookup=new Map()
  for(const c of db.champions)for(const k of [c.name,c.title,c.en,c.id]) lookup.set(norm(k),c)
  const getHero=n=>lookup.get(norm(n))
  const itemMap=new Map(db.champions.flatMap(h=>h.items.map(item=>[item.id,item.name])))
  // 实机接口有时仅返回英文或物品编号。限于本地数据包已知、已核对的常用散件。
  for(const [id,n] of [[3802,'遗失的章节'],[1052,'增幅典籍'],[1001,'鞋子'],[3145,'海克斯科技发电机']])
    if(Object.hasOwn(db.itemTypes,n))itemMap.set(id,n)
  for(const [id,n] of [[3040,'炽天使之拥'],[3042,'魔切'],[3121,'末日寒冬'],[3047,'铁板靴'],[3111,'水银之靴'],[3006,'狂战士胫甲'],[3009,'轻灵之靴'],[3020,'法师之靴'],[3158,'明朗之靴']]) itemMap.set(id,n)
  const items=[...new Set([...itemMap.values(),...Object.keys(db.itemTypes)])], cards=Object.keys(db.rarities)
  const list=v=>Array.isArray(v)?v:[]
  // 手动移除的选择在本局不再从计分板自动加回。只留在内存，不写入快照。
  const ignoredOwned=new WeakMap()
  const empty=(length=5)=>Array.from({length},()=>({name:''}))
  function blank(band='all'){
    return {hero:'',blue:empty(),red:empty(),items:[],picked:[],candidates:[],band,bench:[],rounds:[],source:'手动局'}
  }
  function demo(){
    const line=(name,k,d,a,cs)=>({name,k,d,a,cs})
    return {...blank(),hero:'亚索',source:'示例局',time:694,
      blue:[line('亚索',8,4,10,54),line('墨菲特',4,6,16,30),line('阿狸',6,5,12,42),line('金克丝',7,4,8,65),line('璐璐',1,4,20,8)],
      red:[line('蒙多医生',4,5,10,32),line('蕾欧娜',2,7,16,18),line('索拉卡',1,5,17,9),line('烬',9,4,7,51),line('布兰德',7,5,10,48)],
      candidates:['泰坦的坚决','秘术冲拳','巨人杀手'],picked:['灵巧'],items:['破败王者之刃'],bench:['奥恩','凯尔']}
  }
  // 只接受库内的英雄和装备名。玩家账号和本机原始响应不进入状态、历史及模型请求。
  function live(frame,old) {
    const convert=p=>{
      const h=getHero(p.en)||getHero(p.name)
      if(!h)throw new Error('当前数据包未识别全部英雄，请更新数据或手动录入。')
      return {name:h.name,k:p.k,d:p.d,a:p.a,cs:p.cs,
        items:[...new Set(p.items.map((n,i)=>itemMap.get(p.itemIds[i]) || (items.includes(n)?n:null)).filter(Boolean))]}
    }
    // 界面和复盘始终保留每方五格。空位只含空名称，不编造英雄、装备或战绩。
    const team=rows=>rows.map(convert).concat(empty(5-rows.length))
    const blue=team(frame.blue),red=team(frame.red)
    const signature=rows=>rows.map(p=>p.name).sort().join('|')
    const same=old.source==='本机对局' && frame.mode===old.mode && old.hero===blue[0].name && frame.time>=old.time &&
      signature(blue)===signature(old.blue) && signature(red)===signature(old.red)
    if(same){
      // 同一局中行号可能变化，按阵营和英雄保留用户主动录入的战绩，切局不继承。
      for(const [before,after] of [[old.blue,blue],[old.red,red]])for(const row of after){
        if(!row.name)continue
        const entry=before.find(p=>p.name===row.name)
        if(entry?.recent)row.recent=entry.recent
      }
    }
    const next={...(same?old:blank(old.band)),blue,red,hero:blue[0].name,items:[...blue[0].items],
      time:frame.time,source:'本机对局',mode:frame.mode}
    if(frame.panel)next.panel={...frame.panel}
    else delete next.panel
    if(typeof frame.isDead==='boolean')next.isDead=frame.isDead
    else delete next.isDead
    if(frame.gamePatch)next.gamePatch=frame.gamePatch
    if(frame.nonStandard)next.nonStandard=true
    if(same&&ignoredOwned.has(old))ignoredOwned.set(next,ignoredOwned.get(old))
    return next
  }
  function choose(state,side,index,name) {
    if(name && !getHero(name))throw new Error('未识别英雄名。')
    if(name)name=getHero(name).name
    if(state[side][index].name===name)return
    if(name && [...state.blue,...state.red].some(p=>p.name===name))throw new Error('该英雄已在场上。')
    state[side][index]={name}
    state.bench=state.bench.filter(n=>n!==name)
    if(side==='blue'&&index===0){
      state.hero=name
      delete state.pathId
      delete state.buildBook
      delete state.buildInputs
      delete state.legacyBuilds
      delete state.buildWarning
      delete state.panel
      delete state.inputBasis
      delete state.expiredInputs
      delete state.buildTrail
      delete state.reviewAdjusted
      if(state.observation){
        delete state.observation
        delete state.showId
        delete state.showSource
        delete state.showManual
      }
      ignoredOwned.delete(state)
      for(const k of ['candidates','picked','items','rounds'])state[k]=[]
    }
  }
  // 只保存验证过的卡名，不复制下载响应。历史对局沿用当时的卡池，避免因换版改变复盘。
  function bindPool(state,lexicon){
    if(state.cardPool||!lexicon)return
    state.cardPool=[...lexicon.names]
    state.cardPatch=lexicon.patch
    state.cardRelease=lexicon.release
    state.unratedCards=[...lexicon.unrated]
  }
  function copyOption(r){
    return {name:r.name,score:r.score,rate:r.rate,baseScore:r.baseScore,baseGrade:r.baseGrade,grade:r.grade,
      games:r.games,band:r.band,reasons:list(r.reasons).filter(v=>typeof v==='string')}
  }
  function pick(state,name,result) {
    if(!(state.cardPool||cards).includes(name)||state.picked.includes(name))throw new Error('已选或无效的符文。')
    if(state.picked.length>=5)throw new Error('已记录五个强化，可先移除一个。')
    // 排名与实际卡位可能不同。保留原始候选以便撤销，复盘只使用当时的判断，不拿当前阵容重算。
    const candidates=[...state.candidates]
    const options=candidates.length?result.cards.map(copyOption):[]
    state.rounds.push({name,band:state.band,version:db.version,candidates,options})
    state.picked.push(name)
    state.candidates=[]
  }
  function canUndoPick(state) {
    const round=state.rounds.at(-1)
    // 推断记录（确认后 inferred 为 false）由核对流程管理，旧快照没有卡位，不能用评分顺序还原。
    return !!round && !Object.hasOwn(round,'inferred') && Array.isArray(round.candidates) &&
      !state.candidates.length && state.picked.at(-1)===round.name &&
      round.candidates.every(n=>n===round.name||!state.picked.includes(n))
  }
  function undoPick(state) {
    if(!canUndoPick(state))return false
    const {name,candidates}=state.rounds.at(-1)
    removePick(state,name)
    state.candidates=candidates
    return true
  }
  function removePick(s,name){
    if(!s.picked.includes(name))return
    if(s.source==='本机对局'){
      if(!ignoredOwned.has(s))ignoredOwned.set(s,new Set())
      ignoredOwned.get(s).add(name)
    }
    s.picked=s.picked.filter(n=>n!==name)
    s.rounds=s.rounds.filter(r=>r.name!==name)
  }
  function recentData(text) {
    if(!text.trim())return []
    const lines=text.trim().split(/\r?\n/).filter(row=>row.trim())
    if(lines.length>50)throw new Error('每位玩家最多计入最近 50 局。')
    return lines.map((row,index)=>{
      const parts=row.trim().split(/[\s/，,]+/)
      if(parts.length!==3||!parts.every(n=>/^\d{1,3}$/.test(n)))
        throw new Error('请核对第 '+(index+1)+' 行，仅填三项整数，例 8/4/12。')
      return parts.map(Number)
    })
  }
  function recentScore(player) {
    const rows=player?.recent
    if(!rows?.length)return {score:null,reason:'点击补录近期 KDA'}
    // 以 5 局中性表现平滑小样本，不把同名英雄的旧对局当成同一位玩家。
    const sum=rows.reduce((total,[k,d,a])=>{
      const c=k+0.5*a
      return total+28*(c-d)/(c+d+4)
    },0)
    const avg=[0,1,2].map(i=>(rows.reduce((v,r)=>v+r[i],0)/rows.length).toFixed(1))
    return {score:50+sum/(rows.length+5),reason:rows.length+' 局 · '+avg.join('/')}
  }
  const knownCard=(s,n)=>typeof n==='string'&&n.length>0&&n.length<=80&&(Array.isArray(s.cardPool)?s.cardPool:cards).includes(n)
  // 候选一旦离开屏幕，冻结当时的分数与卡位。切勿把无候选时的统计榜或残缺识别存入缓存。
  function completeOffer(s,names,rows){
    if(!Array.isArray(names)||![3,4].includes(names.length)||new Set(names).size!==names.length||
       list(rows).length!==names.length||!names.every(n=>knownCard(s,n)))return null
    const order=names.map(n=>rows.find(r=>r?.name===n))
    return order.every(Boolean)?order:null
  }
  function captureOffer(s,res){
    const order=completeOffer(s,s.candidates,res.cards)
    if(!order||s.candidates.some(n=>s.picked.includes(n)))return null
    return {time:s.time,candidates:[...s.candidates],cards:order.map(r=>({
      ...copyOption(r),baseRate:r.baseRate,delta:r.delta,value:r.value,adjustment:r.adjustment,
      ...(r.versionMismatch?{versionMismatch:true}:{})
    }))}
  }
  // 共用图标不能靠装备猜。只有新出现的一格、前面各格均已对应、近期完整牌面
  // 恰好只有一个可能名字时才消歧。缺少任何条件时保留候选，供本人点选。
  function sharedChoices(s,slots,offer=null){
    return boardGroups(s,slots,offer,s.picked)
  }
  // 点击后 picked 已含推断。只在同一局最近一轮、前序均已核实且本人计分板唯一印证时
  // 升级原记录。整排及分数只读当时的冻结副本，按名称另猜一张会造成重复入账。
  function sharedGuess(s,slots,proof){
    const last=proof?.last
    if(!s.observation?.fresh||s.observation.ended||s.candidates.length||!last?.inferred||
       last!==s.rounds.at(-1)||s.picked.at(-1)!==last.name||s.rounds.some(r=>r!==last&&r.inferred))return null
    const before=s.picked.slice(0,-1)
    const offer={round:proof.round,time:proof.time,band:last.band,show:proof.show,candidates:last.candidates,cards:last.options}
    const hit=boardGroups(s,slots,offer,before).find(g=>g.slot===before.length)
    return hit?.match===last.name?last.name:null
  }
  function boardGroups(s,slots,offer,prior){
    if(s.source!=='本机对局'||!Array.isArray(slots)||slots.length>5||prior.length>=5)return []
    const safe=a=>Array.isArray(a)&&a.length<=16&&a.every(n=>knownCard(s,n))
    const valid=Array.from(slots,a=>safe(a)?[...new Set(a)]:[])
    const next=prior.length
    const current=offer&&Array.from(slots).every(safe)&&offer.round===prior.join('|')&&offer.band===s.band&&offer.show===s.showId&&
      Number.isFinite(offer.time)&&offer.time<=s.time&&s.time-offer.time<=25&&completeOffer(s,offer.candidates,offer.cards)&&
      !offer.candidates.some(n=>prior.includes(n))&&valid.slice(0,next).every((a,i)=>a.includes(prior[i]))&&
      valid.slice(next+1).every(a=>!a.length)
    return valid.flatMap((names,i)=>{
      if(names.length<2||names.some(n=>prior.includes(n)||ignoredOwned.get(s)?.has(n)))return []
      const possible=current&&i===next?names.filter(n=>offer.candidates.includes(n)):[]
      return [{slot:i,names,match:possible.length===1?possible[0]:null}]
    })
  }
  // 只合并本人计分板中已确认的图标。局部识别未读出的卡不能覆盖原有记录。
  function mergeOwned(s,names,offer=null,position=null){
    if(s.source!=='本机对局'||!Array.isArray(names)||!names.length||names.length>5)return []
    const valid=[...new Set(names)].filter(n=>knownCard(s,n)&&!ignoredOwned.get(s)?.has(n))
    const order=completeOffer(s,offer?.candidates,offer?.cards)
    // 只有一张未记录的卡与冻结候选吻合时才关联历史卡位。迟到的旧轮次不按现状补算。
    const matched=order&&!offer.candidates.some(n=>s.picked.includes(n))&&
      (offer.round===undefined||offer.round===s.picked.join('|'))&&
      (offer.band===undefined||offer.band===s.band)&&
      (offer.show===undefined||offer.show===s.showId)&&offer.time<=s.time?
      valid.filter(n=>offer.candidates.includes(n)):[]
    const changes=[]
    for(const name of valid){
      if(s.picked.includes(name)){
        const guess=s.rounds.find(r=>r.name===name&&r.inferred)
        if(!guess)continue
        guess.inferred=false
        guess.board=true
      }else{
        if(s.picked.length>=5)continue
        const frozen=matched.length===1&&matched[0]===name
        // 同图需要手动确认时，后面的唯一图标可能已经先入档。按本人计分板顺序插回。
        const index=valid.length===1&&Number.isInteger(position)&&position>=0?Math.min(position,s.picked.length):s.picked.length
        const anchor=s.rounds.findIndex(r=>r.name===s.picked[index])
        s.picked.splice(index,0,name)
        s.rounds.splice(anchor<0?s.rounds.length:anchor,0,{name,band:s.band,version:db.version,board:true,inferred:false,
          candidates:frozen?[...offer.candidates]:[],options:frozen?order.map(copyOption):[]})
      }
      changes.push(name)
    }
    if(changes.length)s.candidates=s.candidates.filter(n=>!s.picked.includes(n))
    return changes
  }

  // 模型侧只使用白名单字段。旧快照缺失的卡位、评分或依据保持未知，绝不按当前阵容补算。
  const number=v=>Number.isFinite(v)||v===null?v:undefined
  const brief=v=>typeof v==='string'?v.slice(0,64):undefined
  const notes=values=>list(values).slice(0,5).map(brief).filter(Boolean)
  const bandName=band=>({all:'全体',mid:'中分',low:'娱乐',high:'前5%'})[band]
  const grade=v=>['S','A','B','C','D'].includes(v)?v:undefined
  function cardInfo(c){
    return {名称:c.name,分段:bandName(c.band),胜率百分数:number(c.rate),场次:number(c.games),
      基础分:number(c.baseScore),基础评级:grade(c.baseGrade),参考分:number(c.score),评级:grade(c.grade),
      依据:Array.isArray(c.reasons)?notes(c.reasons):undefined}
  }
  function roundInfo(s,r,index){
    const options=list(r.options), hasSlots=Array.isArray(r.candidates)
    const names=hasSlots?r.candidates:options.map(c=>c.name)
    const rows=names.slice(0,4).filter(n=>knownCard(s,n)).map(name=>cardInfo(options.find(c=>c.name===name)||{name}))
    return {记录序号:index+1,选择:r.name,状态:r.board?'计分板识别':r.inferred?'点击推断待核对':r.inferred===false?'已核对':'手动记录',
      分段:bandName(r.band),数据版本:brief(r.version),当轮候选:rows,
      说明:!rows.length?'未记录候选，无法比较':!hasSlots?'旧记录，原卡位未知':undefined}
  }
  // 请求只携带有界投影。若摘要截断，本地仍需区分后续所有目标与试算，不能复用旧回复。
  // 失联、缺槽、结算分开。手动和旧存档没有观测字段，沿用原有语义。
  function reading(s){
    const o=s.observation
    if(!o)return ''
    if(!o.fresh)return 'stale'
    if(o.ended)return o.interrupted?'interrupted':'ended'
    return o.itemsKnown?'fresh':'partial'
  }
  const scopes=new WeakSet()
  function buildScope(s,view,previous){
    const agent=globalThis.HexAgent
    const current=s.pathId&&agent?(view||globalThis.HexPaths?.evaluate(db,s)):null
    const project=agent?.advance(previous?.project,current)
    const facts=project?.facts||null
    const r=current?.active
    const tail=facts?.limited?[r.checks.map(c=>[c.kind,c.state,c.value]),r.metrics.map(m=>[m.values,m.missing,m.goal?.state])]:null
    // 本机有效性与是否关注无关。仅在本机比较状态和已知物品，时间推进与背包重排不使答复过期。
    const signal=reading(s)
    const local=signal?[signal,s.observation.itemsKnown===true,s.showId||'',!!s.showManual,
      list(s.items).filter(n=>items.includes(n)).sort()]:null
    const key=facts||local?JSON.stringify([project?.key,tail,local]):''
    if(previous&&scopes.has(previous)&&key===previous.key)return previous
    const scope={project,facts,key,signal}
    scopes.add(scope)
    return scope
  }
  function projected(s,scope){
    return scopes.has(scope)?scope:buildScope(s)
  }
  function snapshot(s,res,context={}){
    const hero=n=>getHero(n)?.name||null
    const signal=reading(s),stale=signal==='stale'
    const gear=names=>stale?undefined:list(names).filter(n=>items.includes(n)).slice(0,24)
    const team=rows=>rows.slice(0,5).map(p=>({英雄:hero(p.name),击杀:number(p.k),死亡:number(p.d),
      助攻:number(p.a),补刀:number(p.cs),装备:Array.isArray(p.items)?gear(p.items):undefined,
      伤害:number(p.damage),承伤:number(p.taken),金币:number(p.gold)}))
    const records=s.rounds.slice(0,5)
    const rounds=records.flatMap((r,i)=>knownCard(s,r.name)?[roundInfo(s,r,i)]:[])
    const {rate,blue,red,reasons,band}=res.team
    const payload={数据版本:db.version,识别词库:brief(s.cardPatch)||db.version,
      本局演出:globalThis.HexShows?.get(s.cardPatch||db.version,s.showId)?.name,
      来源:['示例局','手动局','本机对局','本机快照','自动快照'].includes(s.source)?s.source:undefined,分段:bandName(s.band),
      分析主题:({cards:'选卡',gear:'出装',team:'阵容',review:'复盘'})[context.focus],对局秒数:number(s.time),
      读取范围:({stale:'本机读取中断，仅保留上次可核对的信息，当前装备未知',partial:'本人装备栏不完整，只列出已读到的物品',
        ended:'已结束的对局快照',interrupted:'结束前中断，仅保留最后一次可靠快照'})[signal],
      装备变动:(!signal||signal==='fresh')&&context.focus==='gear'&&typeof context.change==='string'?context.change.trim().slice(0,150)||undefined:undefined,
      当前英雄:hero(s.hero),我的装备:gear(s.items),已选强化:s.picked.filter(n=>knownCard(s,n)).slice(0,5),
      其中仅根据点击推断待核对:records.filter(r=>r.inferred&&knownCard(s,r.name)).map(r=>r.name),
      我方:team(s.blue),对手:team(s.red),选卡复盘:rounds,
      备选装备:res.gear.slice(0,5).filter(g=>items.includes(g.name)).map(g=>[g.name,brief(g.reason)]),
      对策:res.counters.slice(0,3).filter(g=>items.includes(g.name)).map(g=>({name:g.name,reason:brief(g.reason)})),
      阵容规则估计:{rate:number(rate),blue:notes(blue),red:notes(red),reasons:notes(reasons),band:brief(band)},
      本局表现参考:res.players.slice(0,10).map(p=>[hero(p.name),number(p.score)])}
    if(stale){delete payload.备选装备;delete payload.对策}
    if((signal==='ended'||signal==='interrupted')&&!s.observation.itemsKnown)
      payload.读取范围+='，本人装备栏不完整，只列出已读到的物品'
    const facts=projected(s,context.scope).facts
    if(facts)payload.关注流派=facts
    // 旧的无主题预览允许查看手工输入的单张卡；教练模式只比较完整的三张或四张。
    const partial=context.partial||!!(context.focus&&s.candidates.length&&!completeOffer(s,s.candidates,res.cards))
    if(!partial&&s.candidates.length){
      payload.自选候选卡=s.candidates.slice(0,4).filter(n=>knownCard(s,n))
        .map(name=>cardInfo(res.cards.find(c=>c.name===name)||{name}))
    }else{
      payload.当前候选状态=partial?'候选不完整，已忽略本轮残缺卡面':'没有当前候选'
      const recent=context.recent
      const order=completeOffer(s,recent?.candidates,recent?.cards)
      if(order)payload['最近完整候选（非当前）']={对局秒数:number(recent.time),候选:order.map(cardInfo)}
      else if(!partial&&!context.focus)
        payload['统计推荐示例，不代表已出现']=res.cards.slice(0,3).filter(c=>knownCard(s,c.name)).map(cardInfo)
    }
    // 与桌面请求的长度上限一致。先去掉缩进，极端长记录再精简，绝不切断 JSON。
    const pretty=JSON.stringify(payload,null,1)
    if(pretty.length<=16000)return pretty
    const compact=JSON.stringify(payload)
    if(compact.length<=16000)return compact
    for(const r of rounds)r.当轮候选=r.当轮候选.map(({名称,参考分,评级})=>({名称,参考分,评级}))
    payload.说明='快照过长，已省略历史候选的详细依据。'
    const reduced=JSON.stringify(payload)
    return reduced.length<=16000?reduced:JSON.stringify({当前英雄:payload.当前英雄,说明:'快照过长，暂无可用分析数据。'})
  }
  globalThis.Match={bindPool,getHero,items,cards,blank,demo,live,choose,pick,canUndoPick,undoPick,removePick,mergeOwned,sharedChoices,sharedGuess,captureOffer,snapshot,buildScope,projected,reading,norm,recentData,recentScore}
})()

