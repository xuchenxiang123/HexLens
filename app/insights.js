'use strict'
// 本地解读只解释已经算出的结果。切换主题不改变局面，也不触发模型请求。
;((root)=>{
  const actions={cards:'AI 对比候选',gear:'AI 分析出装取舍',team:'AI 解读阵容',review:'AI 复盘选卡'}
  const questions={
    cards:'只比较这组候选，结合已选强化、已有成装和双方阵容解释两种取舍，指出什么情况下顺序会变化。缺样本时不要补分或虚构效果。',
    gear:'根据已购装备、已选强化和敌方英雄及成装，比较常规路线与针对出装。若有装备变动，先说明谁的哪件装备改变了什么风险，是否需要调整路线及原因。没有敌方信息时只谈常规路线，不要假设购买力或队友能持续覆盖重伤。',
    team:'根据已知双方英雄，指出我方开团和保护的关键角色、主要威胁，以及两种打法各自的风险。缺位不猜人，不推断站位、技能冷却或实际团战经过。',
    review:'只使用对应选卡记录中当时的候选、分数和理由，比较当时选择与备选，指出下次可留意的条件。推断选择需注明待核对，不用当前阵容或装备补算，不从分差倒推输赢。'
  }
  const list=x=>Array.isArray(x)?x:[]
  const row=(name,detail,value,highlight=false)=>({name,detail,value,highlight})
  const empty=(title,summary)=>({title,summary,rows:[],details:[],ready:false})
  const scored=c=>Number.isFinite(c?.score)
  const rank=cards=>cards.filter(scored).sort((a,b)=>b.score-a.score)
  const low=c=>c.games>0&&c.games<(root.HEX_DATA?.lowSample??300)
  const changed=c=>Number.isFinite(c.baseScore)&&scored(c)&&c.baseScore!==c.score
  const tags=(side,tag)=>list(side).filter(p=>p.name&&root.Engine.profile(root.Match.getHero(p.name)).includes(tag)).map(p=>p.name)

  // 评分数组按分数排列，展示时恢复卡位。没有候选时，不能把参考榜当作本轮选项。
  function offer(s,res,context){
    if(context.partial)return null
    if(s.candidates.length)return root.Match.captureOffer(s,res)
    const previous=context.recent
    if(previous&&[3,4].includes(previous.candidates?.length)&&previous.candidates.every(n=>!s.picked.includes(n)))
      return {...previous,previous:true}
    return null
  }
  const modifiers=c=>list(c.reasons).filter(r=>typeof r==='string'&&/ [+-][\d.]+$/.test(r))
  const labelOf=r=>r.replace(/ [+-][\d.]+$/,'')
  // 每次只保留一个条件，由引擎核对它能否独立触发原规则。历史候选不传入当前局面。
  function basis(c,s,rule){
    if(!s||!/^(已有|配合已选)/.test(rule))return {}
    const inferred=n=>list(s.rounds).some(r=>r.inferred&&r.name===n)
    const picks=list(s.picked).filter(n=>root.Engine.cardContext(root.HEX_DATA,{...s,items:[],picked:[n]},c.name).includes(rule))
    const pick=picks.find(n=>!inferred(n))||picks[0]
    // 完整配合会替代散件加分。本轮只有一条调整时，才能用分差解释散件被替代的数额。
    const single=pick&&modifiers(c).length===1
    let part
    const item=list(s.items??s.blue?.[0]?.items).find(n=>{
      const alone=root.Engine.card(root.HEX_DATA,{...s,items:[n],picked:[]},c.name)
      const labels=modifiers(alone).map(labelOf)
      if(labels.includes(rule))return true
      if(!single||labels.length!==1||!labels[0].startsWith('已有'))return false
      if(alone.adjustment===c.adjustment)return true
      if(!part&&labels[0].endsWith('散件')&&alone.score>c.baseScore&&alone.score<c.score)
        part={name:n,points:Number((alone.score-c.baseScore).toFixed(1))}
      return false
    })
    return {item,part,pick:pick&&(inferred(pick)?'「'+pick+'」（推断）':'已选「'+pick+'」')}
  }
  const fit=(c,s)=>modifiers(c)
    .map(r=>{
      const rule=labelOf(r)
      if(!s?.picked?.length)return rule
      const {pick,item}=basis(c,s,rule)
      // 装备已覆盖同一加分时，不能把分差归因于新增的强化。
      return pick&&!item?'配合'+pick:rule
    }).join('、')
  function reason(c,s){
    const reasons=list(c.reasons).filter(r=>typeof r==='string')
    if(!scored(c))return reasons[0]||'未记录评分'
    return fit(c,s)||reasons.find(r=>r.startsWith('较英雄基准'))||'当时未记录依据'
  }
  function cardRow(c,highlight,label='',s){
    const shift=c.baseGrade&&c.grade&&c.baseGrade!==c.grade?c.baseGrade+' → '+c.grade:''
    const detail=[label,shift,reason(c,s),low(c)?c.games+' 局，样本少，历史差值已降权':''].filter(Boolean).join(' · ')
    return row(c.name,detail,scored(c)?[c.grade,c.score.toFixed(1)].filter(Boolean).join('  '):'—',highlight)
  }
  function matchupTip(why,name){
    if(why.includes('敌方多前排'))return '若你常被前排挡住，'+name+'更有价值。能绕过前排时，这项加分就没那么重要。'
    if(why.includes('多人突进威胁生存'))return '若经常被突进英雄盯上，'+name+'的生存风险更突出。队友能稳定保护你时，这项扣分的影响会小一些。'
    if(why.includes('应对多人突进'))return '若对方经常突进到你身边，'+name+'的防守价值更高。若突进目标主要是队友，这项加分的参考价值就低一些。'
    if(why.includes('敌方控制多'))return '若关键控制常打断你的输出，'+name+'更值得考虑。若你能等对方交完控制再进场，这项加分就没那么重要。'
    if(why.includes('适合保护队友'))return '若团战中你主要负责保护队友，'+name+'更契合你的分工。'
    return ''
  }
  function tradeoff(c,s){
    const why=fit(c),name='「'+c.name+'」'
    const tip=matchupTip(why,name)
    const rule=why.split('、').find(label=>/^(已有|配合已选)/.test(label))
    if(!s||!rule)return tip
    const {pick,item,part}=basis(c,s,rule)
    if(pick&&part&&!item){
      const total=Number((c.score-c.baseScore).toFixed(1))
      return pick+'与'+name+'有协同。已购「'+part.name+'」单独加 '+part.points+' 分，完整搭配共加 '+total+' 分，散件不再叠加。'
    }
    const sources=[pick,item&&'已购「'+item+'」'].filter(Boolean)
    if(!sources.length)return tip
    return sources.join('和')+'与'+name+'有协同。'+(pick&&item?'同一项加分只计一次。':'')+
      (tip||(rule==='已有普攻组合'?'若难以持续普攻，这项加分的参考价值会降低。':'若准备换路线，这项加分就没那么重要。'))
  }
  // 局内提示只解释本轮评分。识别依据、历史样本和本局适配分开显示。
  function cardGuide(c,s){
    if(c?.versionMismatch)return {why:'词库与统计不匹配',sample:'暂不评级',detail:'卡名已识别，但版本或符文编号无法与统计包对应。请在局外核对词库和统计包。'}
    if(!scored(c)){
      const cues=c?root.Engine.cardContext(root.HEX_DATA,s,c.name):[]
      const why=cues.join('、')||'先看能否稳定触发'
      const tip=cues.length?'本局可留意「'+why+'」这个搭配条件。':'请结合卡面要求，核对你的技能和已有装备能否稳定触发效果。'
      return {why,sample:'本英雄无可比样本',detail:'该英雄缺少可比数据，暂不评级，也不参与排序。'+tip}
    }
    const small=low(c),fallback=c.band!==(s.band||'all')
    const n=c.games>=10000?(c.games/10000).toFixed(1)+'万':String(c.games)
    const sample=(fallback?'全体 ':'')+n+'局'+(small?' · 已降权':'')
    const rule=fit(c,s)
    const diff=Number((c.score-c.baseScore).toFixed(1))
    const relative=Math.abs(c.delta)<1?'接近':c.delta>0?'高于':'低于'
    const history=small&&Math.abs(c.baseScore-50)<3?'降权后接近基准':'历史'+relative+'英雄基准'
    const why=rule?rule+(diff?' · '+(diff>0?'+':'')+diff+'分':''):history+' · '+c.score.toFixed(1)+'分'
    const detail=small?'低于 '+root.HEX_DATA.lowSample.toLocaleString('zh-CN')+' 局，历史胜率差按 '+(root.Engine.sampleWeight(c.games)*100).toFixed(1)+'% 计入基础分。本局搭配单独计算。':''
    return {why,sample,detail,history,rule}
  }
  function cardView(group,s){
    if(!group)return empty('等待完整候选','识别或填入三张、四张强化后再比较。参考榜不会当成本轮候选。')
    const cards=group.candidates.map(name=>list(group.cards).find(c=>c.name===name)||{name})
    const ranked=rank(cards),[first,second]=ranked
    const details=[],current=group.previous?null:s
    let title='这组候选暂时无法评级',summary='没有可用的同版样本，仅展示卡名。',highlight
    if(first){
      const tied=first.score===second?.score
      const lead=tied?'多张候选并列最高':first.name+'评分最高'
      const shift=ranked.filter(changed)
      // 前后必须有严格的名次交换才算反超，不能靠样本量打破同分。
      const crossed=c=>ranked.find(o=>Number.isFinite(o.baseScore)&&(o.baseScore-c.baseScore)*(o.score-c.score)<0)
      const mover=shift.find(crossed)||shift.find(c=>c.grade!==c.baseGrade)||shift[0]
      highlight=mover||(tied?null:first)
      title=lead
      summary=second?(tied?'同分时，可比较各张牌与已有强化、装备的配合。':
        '「'+first.name+'」比「'+second.name+'」高 '+(first.score-second.score).toFixed(1)+' 分，分差来自历史样本。'):'仅有一张候选具备评分，无法比较强弱。'
      if(mover){
        const other=crossed(mover),up=mover.score>mover.baseScore
        const verb=up?'升到':'降到'
        const movement=mover.baseGrade&&mover.grade&&mover.baseGrade!==mover.grade?
          mover.name+verb+' '+mover.grade:mover.name+'评分'+(up?'上升':'下降')
        const stillLeads=!tied&&ranked.slice(1).every(c=>c.baseScore<first.baseScore)
        title=movement+'，'+(first===mover&&!tied?'排在首位':stillLeads?first.name+'仍排第一':lead)
        const cause=reason(mover,current)
        const fronts=current&&cause==='敌方多前排'?tags(s.red,'前排'):[]
        const why=fronts.length>=2?fronts.join('、')+'都是前排':cause
        summary=why+'，'+mover.name+'从 '+mover.baseScore.toFixed(1)+' '+verb+' '+mover.score.toFixed(1)+' 分'+
          (other?(up?'，超过了':'，落后于')+other.name:'')+'。'
        const tip=tradeoff(mover,current)
        if(tip)details.push(tip)
      }
      if(ranked.length<cards.length){
        title='仅 '+ranked.length+' 张候选有可用评分'
        details.push('未评级的强化不参与排序，缺少样本不能说明它更弱。')
      }
      if(ranked.some(c=>list(c.reasons).some(r=>r.includes('使用全体'))))details.push('部分候选缺少本段数据，已使用全体样本。')
      if(ranked.some(low))details.push('小样本的历史差值已降低权重。分数相近时，优先看哪张更配合已有装备和已选强化。')
    }
    if(group.previous){
      const t=Math.floor(group.time)
      const time=Number.isFinite(t)&&t>=0?' '+Math.floor(t/60)+':'+String(t%60).padStart(2,'0'):''
      title='上次完整候选'+time+' · '+title
      details.unshift('上次识别结果可能已过期，不能确认这些牌仍可选。')
    }
    return {title,summary,details,rows:cards.map(c=>cardRow(c,c===highlight,'',current)),ready:!!first,
      question:(group.previous?'仅回看上次完整候选，明确可能已过期。':'')+questions.cards}
  }

  function grievousAllies(s){
    return s.blue.slice(1).filter(p=>p.name&&list(p.items).some(i=>/^(凡性的提醒|莫雷洛秘典|荆棘之甲|炼金朋克链锯剑)$/.test(i)))
  }
  function gearView(s,res){
    const normal=res.gear[0],counter=res.counters[0]
    if(!normal&&!counter)return empty('暂时没有合适的备选装备','检查已购装备、排除名单和敌方阵容。')
    const rows=[],details=[]
    const same=normal&&normal.name===counter?.name
    if(normal)rows.push(row(normal.name,normal.reason,same?'常规兼对策':'常规'))
    if(counter&&!same)rows.push(row(counter.name,counter.reason,'对策',true))
    let title,summary
    if(!counter){
      title='下一件可考虑'+normal.name
      summary=!s.red.some(p=>p.name)?'暂无敌方英雄信息，先看'+s.hero+'的常规路线，无法判断针对出装。':
        s.preferences?.counters===false?'已关闭对策装备。':'当前没有额外的对策装备建议。'
    }else if(/重伤/.test(counter.reason)){
      const heals=tags(s.red,'回复')
      const allies=grievousAllies(s)
      title='下一件的取舍，取决于谁能持续挂重伤'
      summary=(heals.length>=2?heals.join('、')+'都有回复。':'敌方装备提供了多处回复。')+
        (allies.length?allies.map(p=>p.name).join('、')+'已有重伤装备，还要看能否覆盖同一目标。':'当前装备记录不足以确认队友能否持续挂重伤。')
      details.push('若关键目标缺少重伤覆盖，可考虑'+counter.name+'。'+(normal&&!same?'若队友能稳定覆盖，可延续'+normal.name+'路线。':''))
    }else{
      title=same?normal.name+'也符合本局对策':normal?'下一件看「'+normal.name+'」或「'+counter.name+'」':'对策备选 · '+counter.name
      summary=counter.reason+'。'+(normal&&!same?'若这类威胁不突出，可先延续常规路线。':'')
    }
    if(normal&&low(normal))details.push(normal.name+'的持有样本较少，出装顺序仅供参考。')
    return {title,summary,rows,details}
  }

  function teamView(s){
    const ours=s.blue.filter(p=>p.name).length,theirs=s.red.filter(p=>p.name).length
    const engage=tags(s.blue,'先手'),protect=tags(s.blue,'保护')
    const front=tags(s.red,'前排'),heal=tags(s.red,'回复'),dive=tags(s.red,'突进'),cc=tags(s.red,'控制')
    const rows=[],details=[]
    function roles(label,names){
      if(names.length)rows.push(row(label,names.join('、'),names.length+' 人'))
    }
    roles('我方先手',engage)
    roles('我方保护',protect)
    if(!theirs){
      const view=empty('还没有敌方阵容','记录敌方英雄后，可比较开团、保护和主要威胁。')
      return {...view,rows}
    }
    let title,summary
    if(front.length>=2&&heal.length>=2){
      title='敌方前排多、回复强，拉长团战可能吃亏'
      summary='如果伤害都被前排吸收，后续回复可能抵消消耗。留意能否限制对方回复。'
      roles('敌方前排',front)
      roles('敌方回复',heal)
    }else if(dive.length>=2){
      title='敌方有多名突进英雄，留意后排保护'
      summary=protect.length?'若先手和保护同时交出技能，第二波突进可能威胁后排。':'突进可能绕过前排，留意后排和队友的距离。'
      roles('敌方突进',dive)
    }else if(cc.length>=3){
      title='敌方控制较多，先手后可能难以跟进'
      summary='连续受控会压缩输出时间。能否等关键控制交过再进场，是这组阵容的取舍。'
      roles('敌方控制',cc)
    }else{
      const theirEngage=tags(s.red,'先手')
      title=theirEngage.length?'留意'+theirEngage[0]+'的先手威胁':'先看双方的开团条件'
      summary=engage.length?'我方有'+engage.join('、')+'可发起团战，关键是队友能否及时跟进。':
        ours===5?'我方缺少典型先手，强行开团可能让队伍脱节。':'现有信息不足以判断我方先手能力。'
      roles('敌方先手',theirEngage)
      roles('敌方前排',front)
    }
    if(ours<5||theirs<5)details.push('仅分析已记录的英雄，我方 '+ours+' 人，敌方 '+theirs+' 人。')
    details.push('按常见英雄定位判断，快照不包含实时站位和技能冷却。')
    return {title,summary,rows,details}
  }

  // 只看当时保存的候选。优先回看已确认、与最高分差距最大的一轮。
  function reviewView(s){
    const records=[]
    s.rounds.forEach((r,i)=>{
      const cards=r.candidates?r.candidates.map(name=>r.options.find(o=>o.name===name)||{name}):r.options
      const rated=rank(cards),chosen=rated.find(c=>c.name===r.name)
      if(chosen&&rated.length>1)records.push({r,i,cards,chosen,best:rated[0],gap:rated[0].score-chosen.score})
    })
    records.sort((a,b)=>Number(!!a.r.inferred)-Number(!!b.r.inferred)||b.gap-a.gap||b.i-a.i)
    if(!records.length)return empty('暂时没有可对比的选卡记录',s.rounds.length?
      '缺少当轮候选或评分，不能用现在的局面补算。':'录入候选并记为已选后，就能回看当时的取舍。')
    const {r,i,cards,chosen,best,gap}=records[0]
    const prefix='第 '+(i+1)+' 次记录'
    const title=prefix+' · '+(r.inferred?'推断待核对 · ':'已选')+r.name
    const tied=cards.some(c=>c!==chosen&&c.score===chosen.score)
    const summary=(gap?'「'+best.name+'」当时比「'+r.name+'」高 '+gap.toFixed(1)+' 分。':
      r.name+'在有评分的候选中'+(tied?'并列':'')+'最高。')+
      (changed(chosen)&&fit(chosen)?fit(chosen)+'让'+chosen.name+(chosen.score>chosen.baseScore?'获得加分。':'被扣分。'):'')
    const rows=cards.map(c=>cardRow(c,c===chosen,c===chosen?(r.inferred?'推断':'已选'):''))
    const details=[]
    if(cards.every(c=>scored(c)&&Number.isFinite(c.baseScore))){
      const position=key=>1+cards.filter(c=>c[key]>chosen[key]).length
      const before=position('baseScore'),after=position('score')
      if(before!==after)details.push(r.name+'的基础分排第 '+before+'，算上当时的适配调整后排第 '+after+'。')
    }
    if(records.length>1)details.push('多轮中优先回看已确认、分差最大的一次。')
    details.push('仅比较当时记录的价值分，分差无法说明这次选择是否导致输赢。')
    return {title,summary,rows,details,question:'重点回看'+prefix+'。'+questions.review}
  }

  function explain(s,res,focus='auto',context={}){
    if(!Object.hasOwn(actions,focus))focus=context.review?'review':'auto'
    const group=focus==='auto'||focus==='cards'?offer(s,res,context):null
    if(focus==='auto')focus=group?'cards':s.picked.length||s.items.length||s.hero&&!s.red.some(p=>p.name)?'gear':'team'
    const signal=root.Match.reading(s)
    const view=!s.hero?empty('先选择这局的英雄','选择英雄或读取对局，查看本局解读。'):
      signal==='stale'&&focus!=='review'?empty('本机读取中断','当前装备与局面暂时无法核对，保留上次记录供复盘。'):
      focus==='cards'?cardView(group,s):focus==='gear'?gearView(s,res):focus==='review'?reviewView(s):teamView(s)
    if((signal==='ended'||signal==='interrupted')&&focus!=='review')
      view.details.unshift(signal==='ended'?'根据已结束的对局快照回看。':'结束前读取中断，仅按最后一次可靠快照回看。')
    if(s.observation?.fresh&&!s.observation.itemsKnown&&focus!=='review')view.details.unshift('本人装备栏缺读，未列出的物品暂时无法核实。')
    const guesses=s.rounds.filter(r=>r.inferred).map(r=>r.name)
    if(guesses.length)view.details.push('点击推断待核对 · '+guesses.join('、'))
    return {focus,action:actions[focus],question:questions[focus],ready:true,...view}
  }
  root.HexInsights=Object.freeze({explain,cardGuide,tradeoff,grievousAllies})
  if(typeof module!=='undefined')module.exports=root.HexInsights
})(globalThis)
