'use strict'
// 局内信息只做摘要。用识别到的原始卡位取数，不改变评分、卡序或玩家的选择。
;((root)=>{
  const {HexPaths,HexInsights,Engine,HEX_DATA:D}=root
  const join=(...parts)=>parts.filter(Boolean).join(' · ')
  // 原生提示、三四列悬浮和窄游戏栏共用。给“核心”“搭配”等关系留足宽度，主窗保留全称。
  const compactName=row=>row?.shortName||row?.name
  function nameBudget(name,limit){
    let prefix='',units=0
    for(const ch of name){
      units+=/[a-z0-9 .-]/.test(ch) ? .6 : 1
      if(units>limit)return prefix+'…'
      prefix+=ch
    }
    return name
  }
  function cue(paths,name){
    if(paths.reason||D.version!==HexPaths.patch)return ''
    return HexPaths.cues[name]||root.HexCardTips?.[name]||''
  }
  function card(s,paths,row){
    if(!row)return {name:'',value:'',note:''}
    const {name,grade}=row
    const low=row.games>0&&row.games<D.lowSample
    const guide=HexInsights.cardGuide(row,s)
    // 外框只表达已确认的本版品质，与英雄样本量、本局评分和流派匹配无关。
    const rarity=!paths.reason&&!row.versionMismatch&&D.version===HexPaths.patch?D.rarities[name]||'':''
    const result={name,value:grade||'—',why:guide.why,note:guide.sample,low,rarity}
    if(row.versionMismatch||paths.reason)return result
    const info=HexPaths.card(paths,name)
    if(!grade||low){
      // 低样本和缺评级仍有卡位事实。保留历史样本说明，不凭“核心”补评分。
      if(!s.observation||!paths.manual||!info?.focus||!info.row.flow)return result
      return {...result,focus:!info.conflict,caution:!!info.conflict,
        why:info.conflict||join(nameBudget(compactName(info.row),5),info.role)}
    }
    const mechanism=info?.cue||cue(paths,name)
    const fit=guide.rule?.split('、')[0]
    // 局面中的明确冲突优先，不能把命中流派的颜色画成正向信号。
    if(info?.conflict)return {...result,why:mechanism,note:info.conflict,caution:true}
    if(info){
      let why=mechanism
      if(s.hero==='普朗克'&&name==='回归基本功')why='强化小技能，失去大招炮幕'
      if(s.hero==='普朗克'&&name==='你摸不到')why='开大自身免伤，远程支援难用上'
      if(name==='双发快射')why='暴击多触发一次攻击特效'
      if(name==='珠光手镯'&&info.row.id==='lucian')why='需核对指定技能是否为大招'
      const link=fit?.startsWith('配合已选「')?fit.slice(5,-1):''
      const badge=join(info.row.flow?nameBudget(compactName(info.row),5):info.row.name,info.role)
      const note=!info.row.flow&&link&&badge.length+link.length<=14?join(badge,link):badge
      return {...result,why:why||fit||guide.why,note,focus:info.focus,
        caution:info.row.id==='lucian'&&name==='珠光手镯'}
    }
    if(mechanism)return {...result,why:mechanism,note:fit||guide.history}
    return result
  }
  function receipt(s,paths,notice){
    const name=notice.split(' · ')[1]
    if(!name||!s.picked.includes(name)||s.unratedCards?.includes(name))return {}
    const pending=s.rounds.some(r=>r.name===name&&r.inferred)
    const info=HexPaths.card(paths,name)
    const active=paths.active
    const effect=cue(paths,name)
    if(pending)return {
      detail:join(compactName(info?.row),info?info.role+'待核对':effect),
      tip:s.observation?'等待本人已选记录':'按住 Tab 核对本人已选强化'
    }
    if(info?.conflict)return {detail:info.conflict,tip:effect}
    if(!info)return {detail:effect,tip:active?join(compactName(active),active.status):''}
    const {row}=info
    // 接到新核心时说明打法或代价。只命中搭配时不声称路线已成立。
    const condition=row.status==='已有核心'?row.tip.split('。')[0]:effect
    return {detail:join(compactName(row),row.status),tip:row.conflict||condition}
  }
  function equipment(s,res,paths){
    if(paths.reason&&!paths.confirm)return {}
    const main=res.gear[0],other=res.counters[0]
    if(!main&&!other)return {}
    const path=paths.active
    const route=path&&!path.conflict?compactName(path):''
    const first=main&&main.name!==other?.name?main:null
    // 装备只证明队友有挂重伤的手段，不能证明已经覆盖关键目标。
    if(/重伤/.test(other?.reason)){
      const allies=HexInsights.grievousAllies(s)
      const heals=s.red.filter(p=>p.name&&Engine.profile(root.Match.getHero(p.name)).includes('回复'))
      const target=heals[0]?.name||'关键目标'
      const title=allies.length?allies[0].name+'已有重伤装，能否覆盖'+target+'？':
        heals.length>=2?heals.slice(0,2).map(p=>p.name).join('、')+'都有回复':'敌方回复多，留意重伤覆盖'
      return {title,gear:join('覆盖不足',other.name,other.reason.split('，').at(-1)),
        counter:first?join('覆盖稳定',first.name,'常规路线'):''}
    }
    const reason=first?.reason?.split(' · ').filter(n=>!/[％%]/.test(n)).at(-1)
    return {title:join(route||s.hero,other?'出装取舍':'出装参考'),
      gear:first?join('常规',first.name,reason||'本英雄常用'):join('对策',other.name),
      counter:first&&other?join('对策',other.name,other.reason):other?.reason||''}
  }
  // 固定按卡位遍历。关注后某张牌可能显示另一流派的搭配关系，不能因此改变切换顺序。
  function choices(paths,cards,journey=false){
    if(journey&&!paths.reason){
      // 全程跟局时 F 是主动改选入口。按本局库顺序轮换，装备和候选变化不重排。
      return root.HexBuildMatch.selectable(paths).map(r=>r.id)
    }
    if(paths.reason||![3,4].includes(cards.length)||cards.some(c=>!c.name))return []
    const options=new Set()
    const neutral={...paths,active:undefined}
    for(const c of cards){
      if(!c.value||c.value==='—'||c.low)continue
      const info=HexPaths.card(neutral,c.name)
      if(info&&!info.conflict&&!info.row.conflict)options.add(info.row.id)
    }
    return [...options]
  }
  function tracking(row,mode,s){
    const scene=s.isDead===true&&mode!=='minimal'?'dead':'inspect'
    const observation=s.observation
    if(observation){
      const live=root.HexExperienceLive?.detail(row,{scene,mode,items:s.items,showGear:true,
        itemsKnown:observation.itemsKnown,change:observation.change})
      if(live)return {...live,tracking:true,minimal:mode==='minimal'}
      if(root.HexExperienceLive)return {}
    }
    // 手动局和只加载旧模块的离线入口保留原有摘要，不推断装备变化。
    const view=root.HexExperience.brief(row,{scene,mode})
    const item=row.checks.find(c=>c.kind==='item'&&c.state!=='met')
    const gear=item?(item.state==='unknown'?'装备待核 · ':'缺 ')+item.name:row.gear.length?'必需装备已齐':row.order.length?'参考 '+row.order.slice(0,2).join('、'):''
    return {title:join(view.title,view.status),gear:gear||view.detail||row.summary,
      counter:gear&&view.detail!==gear?view.detail:'',tracking:true,minimal:mode==='minimal'}
  }
  function feedback(s,paths,{show,showGear,buildMode}){
    const output=root.HexExperienceSignal
    const obs=s.observation
    if(!output||!obs?.fresh||obs.ended||obs.at!==s.time||!Number.isSafeInteger(s.time)||s.time<0)return
    const change=obs.change
    const at=Number.isSafeInteger(change?.at)&&change.at>=0&&change.at<=s.time&&s.time-change.at<=15?change.at:null
    // 不相关、未指定或关闭出装时也传递观察时间，防止改选后把十几秒前的物品当作刚买入。
    const signal={frame:s.time,at}
    const row=paths.active
    if(!paths.manual||paths.reason||paths.confirm||!row?.flow||buildMode==='minimal'||s.isDead)return signal
    const facts={hero:s.hero,row:{...row,upgrades:paths.book?.upgrades},mode:buildMode}
    signal.owner=row.uid||row.id
    if(s.time<120&&(!s.showId||show?.id===s.showId))signal.opening=output.brief({...facts,kind:'opening',
      showName:s.showId?show.name:'',showManual:s.showManual})
    if(at!==null&&showGear)signal.gear=output.brief({...facts,kind:'gear',
      items:s.items,itemsKnown:obs.itemsKnown,change,showGear})
    return signal
  }
  // 不完整或与上一轮记录重名时仅做逐列预览。空位与重名均不参与评分或选择。
  function previewSlots(s,names){
    return names.map(name=>{
      if(!name)return {name:'',note:'等待卡面稳定'}
      if(s.observation&&s.picked.includes(name)){
        const pending=s.rounds.some(r=>r.name===name&&r.inferred)
        return {name,note:pending?'此前推断待核对':'与已选重复，待核对'}
      }
      return {name,row:Engine.card(D,s,name)}
    })
  }
  function build(s,res,paths,{names=[],partial=false,showGear=true,show,recent,unresolved=0,buildMode='smart'}={}){
    // 断线和结束时的存档只供复盘，不把上一次的候选、已购或改选动作再交给实时通道。
    if(s.observation&&(!s.observation.fresh||s.observation.ended))return {
      cards:[],status:'',attention:false,show:'',showGear:false,options:[],confirm:false,dead:false}
    const cards=partial?previewSlots(s,names).map(({name,row,note})=>row?card(s,paths,row):{name,value:'',note}):
      names.map(name=>card(s,paths,name&&res.cards.find(r=>r.name===name)))
    const last=s.picked.at(-1)
    const guesses=s.picked.filter(n=>s.rounds.some(r=>r.name===n&&r.inferred))
    const inferred=guesses.includes(last)
    const held=s.picked.filter(n=>!guesses.includes(n))
    const selected=s.observation?[
      held.length?'已选 '+held.length+' · '+held.at(-1):'',
      guesses.length?'推断待核'+(guesses.length>1?' '+guesses.length:'')+' · '+guesses.at(-1):''
    ].filter(Boolean).join('　'):last?'已选 '+s.picked.length+' · '+last+(inferred?'（推断）':''):''
    const equipped=showGear&&s.items.length?'已购 '+s.items.length+' · '+s.items.slice(-3).join('、'):''
    const active=paths.active
    const flow=!!(active?.flow&&paths.manual&&root.HexExperience)
    const short=flow&&root.HexExperience.brief(active,{scene:'battle',mode:buildMode})
    const path=flow?(short.title?join('关注',nameBudget(active.shortName||short.title,7),short.status):''):
      active?join(paths.manual?'关注':'匹配',compactName(active),active.status):''
    const rule=show?.columns&&cards.length&&cards.length!==show.columns?'本轮应有四列，留意被遮挡的候选。':show?.tip
    const blocked=paths.reason&&!paths.confirm?'常规 26.24 不适用':''
    const journey=!!s.observation&&!s.observation.ended
    const pending=journey?(unresolved?'共用图标待核对':inferred?last+' · 待核对':''):
      unresolved?'共用图标待确认':recent?'漏记可按住 Tab 核对':inferred?last+'待核对 · 按住 Tab':''
    const status=journey&&paths.confirm?'版本未确定 · 仅记录本局':journey&&path?path:pending||path||blocked||selected||s.hero
    // 未读到补丁时，F 和主窗共用带适用范围的选择。按键前不写入版本，不给牌面套用流派。
    const preview=journey&&s.observation.fresh&&paths.confirm?
      HexPaths.evaluate(D,{...s,pathEdition:HexPaths.edition}):paths
    const options=partial?[]:choices(preview,cards,journey&&s.observation.fresh)
    const nextId=options[options.indexOf(s.pathId)+1]||''
    const next=journey&&options.length?(compactName(preview.rows.find(r=>r.id===nextId))||'取消关注'):''
    const header=flow&&short.title?join('关注',nameBudget(active.shortName||short.title,4),short.status):path
    // 达成后智能模式会收起战斗摘要。选卡脚注仍指向玩家本人的选择，极简模式不补常驻文案。
    const label=flow&&journey&&cards.length&&buildMode!=='minimal'?join('关注',nameBudget(compactName(active),7)):''
    const footer=[blocked||header||label||(options.length&&!paths.manual?'自动匹配':''),show&&join(show.name,rule),selected,equipped].filter(Boolean).join('　')
    return {cards,status,attention:!!pending,show:footer,showGear,recent,options,confirm:!!paths.confirm&&!journey,dead:s.isDead===true,
      ...(journey?{journey:true,signal:feedback(s,paths,{show,showGear,buildMode}),nextId,next:next?(paths.confirm?'26.24 常规 · ':'')+nameBudget(next,7):'',
        chooseEdition:!!(paths.confirm&&next)}:{}),
      ...(showGear?(flow?tracking(active,buildMode,s):equipment(s,res,paths)):{})}
  }
  const api=Object.freeze({card,receipt,equipment,previewSlots,build})
  root.HexHUD=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
