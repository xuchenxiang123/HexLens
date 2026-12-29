'use strict'
// 计算只使用公开基值和玩家填写的面板。结果表示输入对应的理论量，不驱动操作或历史评分。
;((root)=>{
  const registry=Object.freeze({
    cooldown:'技能冷却',charge:'技能充能',terrain:'地形间隔',archmage:'大法师互刷',
    crown:'王冠背负',pact:'血色契约',rift:'裂隙制造者',overlord:'霸王血铠',mundo:'大力行医',roar:'战争咆哮',
    soraka:'星之灌注',sona:'坚毅咏叹调',accelerando:'渐入佳音',boost:'治疗与护盾',
    ryze:'奥术专精',eureka:'尤里卡',caster:'术师转换'
  })
  // 特定公式不对别的英雄开放。补丁数据只提供参数，不能授权新公式或组合。
  const heroes={pact:8,mundo:36,roar:107,soraka:16,sona:37,accelerando:37,ryze:13}
  const needed={archmage:'大法师',crown:'王冠之重',eureka:'尤里卡',caster:'纯粹主义者 - 术师'}
  const pairs={22:['E','R'],107:['E','W']}
  const terrain={34:'W',48:'E',59:'R',83:'W',163:'R',516:'Q'}
  const abilityKinds=['cooldown','charge','terrain']
  const fmt=n=>Number(n.toFixed(3))
  const seconds=n=>n>0&&n<.001?'不足 0.001 秒':fmt(n)+' 秒'
  const field=(key,label,max=1000000,integer=false,min=0)=>({key,label,min,max,integer})
  const valid=(v,f)=>Number.isFinite(v)&&v>=f.min&&v<=f.max&&(!f.integer||Number.isInteger(v))
  const attribute=(key,label)=>field(key,label)
  const ap=field('ap','法术强度'),power=field('power','治疗和护盾强度 %',10000)
  const extraHP=field('bonusHP','额外生命值',10000000)
  const hp=field('health','最大生命值',10000000,false,1)
  const slotRank=(slot,b)=>field('rank'+slot,slot+' 等级',b.spells[slot].ranks,true,1)
  const haste=slot=>field('haste'+slot,slot+' 总有效急速',100000)
  const effective=(base,haste)=>base*100/(100+haste)
  const threshold=(base,limit)=>Math.max(0,Math.ceil(100*(base/limit-1)-1e-9))
  function allowed(c,r,b){
    if(!c||!Object.hasOwn(registry,c.kind)||r.heroId!==b.heroId)return false
    const {kind,slot}=c
    if(heroes[kind]&&heroes[kind]!==r.heroId)return false
    if(c.goal){
      if(c.goal==='mutual'){if(kind!=='archmage')return false}
      else if(c.goal==='continuous'){if(kind!=='terrain')return false}
      else if(c.goal==='maxTime'){
        if(!abilityKinds.includes(kind)||!Number.isFinite(c.seconds)||c.seconds<=0||c.seconds>3600)return false
      }else return false
    }
    if(needed[kind]&&![...r.core,...r.alt,...(r.anyOf||[]).flat(),...r.side].includes(needed[kind]))return false
    if(['rift','overlord'].includes(kind)&&![...r.gear,...r.order,...r.swap].includes(registry[kind]))return false
    if(kind==='archmage'){
      const pair=pairs[r.heroId],actual=b.parameters?.archmage?.pairs?.[r.heroId]
      return !!pair&&Array.isArray(actual)&&pair.join('')===actual.join('')&&pair.every(k=>r.slots.includes(k)&&b.spells[k])
    }
    if(abilityKinds.includes(kind)){
      if(!['Q','W','E','R'].includes(slot)||!r.slots.includes(slot))return false
      const s=b.spells[slot]
      if(!s||s.unresolved)return false
      if(kind==='charge')return !!s.recharge&&!!s.capacity
      if(kind==='terrain')return terrain[r.heroId]===slot&&s.duration>0
      return !s.recharge&&(s.modeCooldown||s.cooldown).every(n=>n>0)
    }
    return true
  }
  function fields(c,b){
    const {kind,slot}=c
    if(abilityKinds.includes(kind))return [slotRank(slot,b),haste(slot)]
    if(kind==='archmage')return pairs[b.heroId].flatMap(k=>[slotRank(k,b),haste(k)])
    switch(kind){
      case 'crown':return [field('burden','面板背负层数',10000,true)]
      case 'pact':return [field('seedHP','外部额外生命（不含被动）',1e7),field('seedAP','外部法强（不含被动）')]
      case 'rift':case 'overlord':return [extraHP]
      case 'mundo':return [slotRank('E',b),hp]
      case 'roar':return [attribute('damageTaken','窗口内可回复的受伤量')]
      case 'soraka':return [slotRank('W',b),ap,power,hp]
      case 'sona':return [slotRank('W',b),ap,power]
      case 'accelerando':return [field('accelerando','渐入佳音层数',10000,true)]
      case 'boost':return [field('baseEffect','增幅前治疗或护盾量'),power]
      case 'ryze':case 'eureka':return [ap]
      case 'caster':return [field('bonusAS','转换前额外攻速 %',10000)]
      default:throw Error('计算类型不支持')
    }
  }
  function inputs(r,b){
    const list=(r.calculators||[]).filter(c=>allowed(c,r,b)).flatMap(c=>fields(c,b))
    for(const c of r.conditions||[])list.push(field(c.key,c.label,c.max,c.integer))
    return [...new Map(list.map(f=>[f.key,f])).values()]
  }
  function skill(b,v,k){
    const s=b.spells[k],i=v['rank'+k]-1
    const base=(s.recharge||s.modeCooldown||s.cooldown)[i]
    return {s,i,base,time:effective(base,v['haste'+k])}
  }
  const healingNote='仅算基础与面板增幅。模式系数、重伤、溢出、连锁和目标修正另计。'
  function calculate(c,b,v){
    const {kind,slot}=c,p=b.parameters[kind]
    const label=registry[kind]+(slot?' · '+slot:'')
    const missing=fields(c,b).filter(f=>!valid(v[f.key],f)).map(f=>f.label)
    if(missing.length)return {label,missing,text:'待填 '+missing.join('、'),note:'',values:null}
    const result=(values,text,note='')=>({label,values,text,note,missing:[]})
    if(abilityKinds.includes(kind)){
      const {s,i,base,time}=skill(b,v,slot)
      const note=(s.modeCooldown?'已用海斗覆盖值。':'')+(s.note||'按该槽总有效急速计算，未计重置、固定缩减和临时修正。')
      const duration=s.duration?' · '+s.durationLabel+' '+seconds(s.duration):''
      if(kind==='charge'){
        const capacity=s.capacity[i]
        return result({time,capacity,base,interval:(s.modeCooldown||s.cooldown)[i]},'每层 '+seconds(time)+' · 上限 '+capacity+' 层'+duration,
          '每层基础 '+seconds(base)+'。'+note)
      }
      if(kind==='terrain'){
        const gap=Math.max(0,time-s.duration),minimum=threshold(base,s.duration)
        return result({time,gap,duration:s.duration,minimum},'冷却 '+seconds(time)+duration+' · 空档 '+seconds(gap),
          '静态无空档需总急速 ≥ '+minimum+'。不含拆除、落点和施放延迟。'+(s.note||''))
      }
      return result({time,base,duration:s.duration},'基础 '+seconds(base)+' → '+seconds(time)+duration,note)
    }
    if(kind==='archmage'){
      const data=pairs[b.heroId]
      const dirs=data.map((slot,i)=>{
        const to=data[1-i],from=skill(b,v,slot),target=skill(b,v,to)
        // 只计算“恰好返给对应技能”这一分支，充能型取每层原始时长。
        const refund=from.base*p.ratio
        const gap=Math.max(0,target.time-refund)
        return {slot,to,refund,gap,time:target.time,minimum:threshold(target.base,refund)}
      })
      return result({dirs},dirs.map(d=>d.slot+'→'+d.to+' 返 '+seconds(d.refund)+'，差 '+seconds(d.gap)+'，'+d.to+' 需 '+d.minimum+' 急速').join(' · '),
        '假设命中另一槽并按原始冷却或充能的 '+fmt(p.ratio*100)+'% 返还。随机目标、施放间隔、资源、残暴和重置均未计，差值为零也不保证循环。')
    }
    if(kind==='crown'){
      const gain=p.initial+p.perStack*v.burden,loss=Math.min(p.maxSlow,p.slow+p.slowPerStack*v.burden)
      return result({gain,loss},'额外攻击力、额外法强与总攻速 +'+fmt(gain)+'% · 战斗移速 −'+fmt(loss)+'%',
        '另有固定 '+p.flatAD+' 攻击力、'+p.flatAP+' 法强。参与击杀加层，阵亡损失一半，请重填面板层数。')
    }
    if(kind==='pact'){
      const ap=v.seedHP/p.hpForAP,hp=v.seedAP*p.hpPerAP
      return result({ap,hp},'被动提供 '+fmt(ap)+' 法强、'+fmt(hp)+' 生命','两条转换各算一次。不要用已计算被动的总属性回填。')
    }
    if(kind==='rift'){
      const ap=v.bonusHP*p.ratio
      return result({ap},'虚空灌注 +'+fmt(ap)+' 法强','仅计额外生命，未与其他转化递归叠加。')
    }
    if(kind==='overlord'){
      const ad=v.bonusHP*p.ratio
      return result({ad},'专横 +'+fmt(ad)+' 攻击力','仅计额外生命转攻，不含报复的已损生命增幅。')
    }
    if(kind==='mundo'){
      const ad=v.health*p.ratio[v.rankE-1]
      return result({ad},'E 被动 +'+fmt(ad)+' 攻击力','按最大生命计算，与 E 主动的额外生命加成分开。')
    }
    if(kind==='roar'){
      const heal=v.damageTaken*p.fraction
      return result({heal},'W 基础回复 '+fmt(heal),'只计前 '+p.seconds+' 秒可回复受伤量，未估连续施放、重伤或溢出。')
    }
    if(kind==='accelerando'){
      const haste=Math.min(v.accelerando*p.perStack,p.cap)
      const remaining=Math.max(0,Math.ceil((p.cap-haste)/p.perStack))
      return result({haste,remaining},'基础技能急速 +'+fmt(haste)+' · 还差 '+remaining+' 层封顶',
        '海斗上限 '+p.cap+' 急速。封顶后继续有效触发可缩短大招 '+p.refund+' 秒。面板若已计入，勿重复相加。')
    }
    if(kind==='soraka'||kind==='sona'){
      const i=v.rankW-1,heal=(p.heal[i]+p.ratio*v.ap)*(1+v.power/100)
      if(kind==='sona'){
        const shield=(p.shield[i]+p.shieldRatio*v.ap)*(1+v.power/100)
        return result({heal,shield},'W 单目标治疗 '+fmt(heal)+' · 光环护盾 '+fmt(shield),healingNote)
      }
      const cost=p.cost*v.health,reduced=cost*(1-p.rejuvenation[i])
      return result({heal,cost,reduced},'W 治疗 '+fmt(heal)+' · 耗血 '+fmt(cost)+'，活力焕发时 '+fmt(reduced),'海斗耗血按最大生命的 '+fmt(p.cost*100)+'%。'+healingNote)
    }
    if(kind==='boost'){
      const total=v.baseEffect*(1+v.power/100)
      return result({total},'增幅后 '+fmt(total),healingNote)
    }
    if(kind==='ryze'){
      const gain=v.ap*p.manaPercentPerAP
      return result({gain},'被动最大法力 +'+fmt(gain)+'%','只表示法强对最大法力的贡献，不推演法力回转法强的叠加次序。')
    }
    if(kind==='eureka'||kind==='caster'){
      const haste=(kind==='caster'?v.bonusAS:v.ap)*p.ratio
      return result({haste},'转换贡献 '+fmt(haste)+' 技能急速','仅计该项转换，面板已计入时勿重复相加。')
    }
    throw Error('未实现计算器')
  }
  // 仅显式声明的目标参与成型，按未取整的数值判定。状态与试算文案共用这一次计算。
  function goal(c,metric){
    const v=metric?.values
    const unknown={name:metric?.label||registry[c.kind],state:'unknown',detail:metric?.text||'当前版本无法计算'}
    if(!v)return unknown
    if(c.goal==='mutual'){
      const gaps=v.dirs.filter(d=>d.gap>1e-9)
      const detail=gaps.map(d=>d.to+' 差 '+seconds(d.gap)).join('、')
      return {name:'双向返还',state:gaps.length?'missing':'met',detail:detail||'两方向均达到理论门槛'}
    }
    if(c.goal==='continuous')return {name:c.slot+' 地形连续覆盖',state:v.gap<=1e-9?'met':'missing',detail:'空档 '+seconds(v.gap)}
    if(c.goal==='maxTime')return {name:c.slot+(c.kind==='charge'?' 每层':' 冷却')+' ≤ '+seconds(c.seconds),
      state:v.time<=c.seconds+1e-9?'met':'missing',detail:'当前 '+seconds(v.time)+(v.time>c.seconds?'，超出 '+seconds(v.time-c.seconds):'')}
    return unknown
  }
  function run(r,b,v){
    return (r.calculators||[]).flatMap(c=>{
      const metric=allowed(c,r,b)?calculate(c,b,v):null
      if(!metric&&!c.goal)return []
      const row=metric||{label:'待复核',values:null,missing:[],text:'当前版本无法计算',note:''}
      if(c.goal)row.goal=goal(c,metric)
      return [row]
    })
  }
  const api=Object.freeze({registry,inputs,allowed,run,effective,threshold,valid})
  if(typeof module!=='undefined')module.exports=api
  root.HexCalculations=api
})(globalThis)
