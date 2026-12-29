'use strict'
// 维护工具、个人编辑器与本机导入共用。数据只允许描述已注册的条件、参数和引用。
;((root)=>{
  const node=typeof module!=='undefined'
  const B=node?require('./build-match.js'):root.HexBuildMatch
  const C=node?require('./build-calculations.js'):root.HexCalculations
  const own=Object.hasOwn
  const maxBytes=8*1024*1024,personalBytes=256*1024
  const fields='hero id name tags aliases summary mechanism core alt anyOf side conflicts gear gearChoices swap order skill slots need play risk pivot sources calculators conditions'
  const derived='heroId legacyId status icon patch checked verifiedPatch popularity history revision confidence dependencies sample showRefs'
  const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype
  const unique=arr=>new Set(arr).size===arr.length
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  const insist=(v,what)=>{if(!v)throw Error(what)}
  const defined=(obj,k)=>own(obj,k)&&obj[k]!==undefined
  const int=(v,min=0,max=1000000000)=>Number.isSafeInteger(v)&&v>=min&&v<=max
  const number=(v,min=0,max=1000000)=>Number.isFinite(v)&&v>=min&&v<=max
  const unsafe=k=>['__proto__','prototype','constructor'].includes(k)
  function keys(r,allowed,what='条目'){
    insist(record(r),what+'须为对象')
    const permit=allowed.split(' ')
    for(const k of Object.keys(r))insist(!unsafe(k)&&permit.includes(k),what+'含未知字段 '+k.slice(0,48))
  }
  function text(s,max,what){
    insist(typeof s==='string'&&s.trim()&&s.length<=max&&!/[\u0000-\u001f\u007f<>\u200b\u202a-\u202e\u2066-\u2069]/u.test(s),what+'为空、过长或含不可用字符')
  }
  function list(a,max,what,min=0){
    insist(Array.isArray(a)&&a.length>=min&&a.length<=max,what+'项数应为 '+min+' 至 '+max)
  }
  function strings(a,max,len,what,min=0){
    list(a,max,what,min)
    for(const s of a)text(s,len,what)
    insist(unique(a),what+'有重复项')
  }
  function day(d){
    return typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
  }
  function link(url){
    text(url,1024,'来源链接')
    let u
    try{u=new URL(url)}catch{throw Error('无效来源链接')}
    insist(url.startsWith('https://')&&!u.username&&!u.password&&!u.port&&u.hostname.includes('.')&&
      !/(\.local|\.localhost|\.\d+)$/.test(u.hostname)&&!/[\\\s]/.test(url)&&
      ![...u.searchParams.keys()].some(k=>/^(access_token|api[-_]?key|token|secret|auth|password|cookie)$/i.test(k)),
      '来源只允许无凭据的公开 HTTPS 链接')
    return u.href
  }
  function sources(array,max,personal=false){
    list(array,max,'来源',personal?0:1)
    const links=array.map(s=>{
      keys(s,'title url checked date note','来源')
      text(s.title,100,'来源标题')
      if(!personal||s.note!==undefined)text(s.note,300,'来源说明')
      if(!personal||s.checked!==undefined)insist(day(s.checked),'来源缺少有效核对日期')
      if(defined(s,'date'))insist(day(s.date)&&(!s.checked||s.date<=s.checked),'来源发布日期无效或晚于核对日期')
      return link(s.url)
    })
    insist(unique(links),'来源链接重复')
  }
  function mapping(pack){
    const heroes=new Map(),cards=new Map(),items=new Map()
    for(const h of pack.base.heroes)heroes.set(h.name,h)
    for(const c of pack.base.cards)cards.set(c.name,c)
    for(const i of pack.base.items)items.set(i.name,items.has(i.name)?null:i)
    return {heroes,cards,items,shows:new Set((pack.base.shows||[]).map(s=>s.id))}
  }
  function references(r,m){
    const deps=new Set(['hero:'+r.heroId+':P'])
    for(const slot of r.slots)deps.add('hero:'+r.heroId+':'+slot)
    for(const name of B.allCards(r)){
      const c=m.cards.get(name)
      insist(c,'未识别的常规强化 '+name)
      deps.add('card:'+c.id)
    }
    for(const name of B.allItems(r)){
      const item=m.items.get(name)
      insist(item,'装备缺失或同名编号不唯一 '+name)
      deps.add('item:'+item.id)
    }
    if(own(r,'showRefs')){
      strings(r.showRefs,16,40,'演出依赖')
      for(const id of r.showRefs){
        insist(m.shows.has(id),'未收录的演出')
        deps.add('show:'+id)
      }
    }
    for(const c of r.calculators||[])deps.add('calc:'+c.kind)
    return [...deps].sort()
  }
  function validateRules(r,pack,m,derive=false){
    const h=m.heroes.get(r.hero)
    insist(h&&h.id===r.heroId,'英雄名和编号不符')
    insist(r.patch===pack.patch,'条目适用补丁不同')
    for(const k of ['summary','mechanism','skill','play','pivot','risk'])text(r[k],k==='summary'?100:240,k)
    text(r.name,28,'流派名称')
    strings(r.tags,8,24,'标签')
    insist(r.tags.every(n=>B.tags.includes(n)),'未识别的标签')
    strings(r.aliases,12,40,'别称')
    strings(r.slots,5,1,'技能')
    insist(r.slots.every(k=>'PQWER'.includes(k)),'技能槽无效')
    for(const k of ['core','alt','side','conflicts','gear','order','swap'])strings(r[k],k==='gear'?6:16,64,k)
    strings(r.need,10,96,'操作条件')
    insist(!r.alt.length||r.core.length===1,'替代仅对应单个必需强化，多组请用任选组')
    list(r.anyOf,5,'任选组')
    for(const group of r.anyOf)strings(group,16,64,'组内强化',2)
    insist(B.groupsOf(r).length<=5,'必需强化组超过五轮')
    insist(unique(B.allCards(r)),'核心、替代、任选、搭配和冲突不能重复引用同一强化')
    insist(unique([...r.order,...r.swap]),'替换装备与顺序重复')
    list(r.gearChoices,6,'替换装备')
    const choices=[...r.gear]
    for(const g of r.gearChoices){
      keys(g,'item any','替换装备')
      insist(r.gear.includes(g.item),'替换应指向必需装备')
      strings(g.any,6,60,'替换候选',1)
      choices.push(...g.any)
    }
    insist(unique(choices)&&unique(r.gearChoices.map(g=>g.item)),'装备条件重复')
    const book={heroId:h.id,spells:h.spells,parameters:pack.base.parameters}
    list(r.calculators,10,'计算器')
    for(const c of r.calculators){
      keys(c,'kind slot goal seconds','计算器')
      insist(C.allowed(c,r,book),'计算器与当前英雄、技能、强化或装备不匹配')
      const slot=['cooldown','charge','terrain'].includes(c.kind)
      insist(defined(c,'slot')===slot&&defined(c,'seconds')===(c.goal==='maxTime')&&
        (!defined(c,'goal')||['maxTime','continuous','mutual'].includes(c.goal)),'计算器参数不完整')
    }
    insist(unique(r.calculators.map(c=>c.kind+(c.slot||''))),'重复计算器')
    list(r.conditions,8,'数值条件')
    const taken=C.inputs({...r,conditions:[]},book).map(f=>f.key)
    for(const c of r.conditions){
      keys(c,'key label op target integer max','数值条件')
      text(c.label,36,'指标名')
      insist(typeof c.key==='string'&&/^[a-z][a-zA-Z0-9]{0,28}$/.test(c.key)&&!unsafe(c.key)&&
        !Object.hasOwn(Object.prototype,c.key)&&!/^check\d+$/.test(c.key),'数值键无效')
      insist(['atLeast','atMost'].includes(c.op)&&(!defined(c,'integer')||typeof c.integer==='boolean')&&
        (!defined(c,'max')||number(c.max,0,10000000))&&number(c.target,0,c.max)&&(!c.integer||Number.isInteger(c.target)),'数值范围无效')
      taken.push(c.key)
    }
    insist(unique(taken),'数值键与其他输入冲突')
    const deps=references(r,m)
    if(derive)r.dependencies=deps
    else insist(equal(r.dependencies,deps),'机制依赖和实际引用不符')
    return deps
  }

  function personal(raw,pack,{id,patch,revision=1}={}){
    keys(raw,fields+' '+derived,'个人流派')
    insist(typeof id==='string'&&/^u-[a-z0-9-]{1,60}$/.test(id)&&int(revision,1),'个人 ID 或修订号无效')
    const m=mapping(pack),h=m.heroes.get(raw.hero)
    insist(h,'请选择有效英雄')
    insist([patch,raw.patch].every(p=>p===undefined||p===pack.patch),'来源版本不同，请保留草稿并重新核对补丁')
    // 不继承内置 ID、历史、置信标签或样本。按正常输入的白名单重建一份不共享引用的记录。
    const r={hero:raw.hero,id,heroId:h.id,patch:pack.patch,status:'custom',revision}
    for(const k of ['name','summary','mechanism','skill','play','risk','pivot']){
      r[k]=raw[k]??(k==='name'?'':k==='summary'?'个人玩法记录':'暂未补充')
    }
    for(const k of ['aliases','tags','slots','core','alt','anyOf','side','conflicts','gear','gearChoices','swap','order','need','conditions','calculators','sources']){
      r[k]=defined(raw,k)?raw[k]:[]
      list(r[k],24,k)
    }
    keys(r,fields+' '+derived)
    sources(r.sources,5,true)
    // 先校验数组形状，再解析依赖，避免在错误的输入上执行数组访问。
    validateRules(r,pack,m,true)
    const warnings=[]
    if(r.calculators.some(c=>c.goal==='mutual')&&(!r.core.includes('大法师')||r.alt.length))warnings.push('双向返还目标必须实际持有大法师，其他替代卡不能满足此项')
    if(!patch&&!raw.patch)warnings.push('原始资料未注明补丁，请对照当前版本')
    if(!r.sources.length)warnings.push('尚未标明资料来源')
    if(!B.groupsOf(r).length&&!r.gear.length&&!r.need.length&&!r.conditions.length&&!r.calculators.some(c=>c.goal))warnings.push('仅作参考，没有硬性成型条件')
    const current=root.HEX_DATA?.champions.find(hero=>hero.id===h.id)
    if(current){
      const few=[...B.groupsOf(r).flat(),...r.side].filter(n=>!(current.augments[n]?.all?.[1]>=root.HEX_DATA.lowSample))
      if(few.length)warnings.push('本英雄缺少足量单卡样本，请自行核实适配性 · '+few.join('、'))
    }
    return {row:JSON.parse(JSON.stringify(r)),warnings}
  }
  const legacy={41:'barrel',4:'twisted',412:'thresh',145:'kaisa',223:'tahm',24:'jax',236:'lucian',63:'brand',22:'ashe'}
  const legacyId=(heroId,id)=>legacy[heroId]&&id==='h'+heroId+'-'+legacy[heroId]?legacy[heroId]:undefined
  function sample(hero,order){
    const orderKey=names=>names.join('|')
    const parts=order.slice(0,3)
    const hit=hero.builds.find(x=>x.ordered?orderKey(x.items)===orderKey(parts):
      orderKey([...x.items].sort())===orderKey([...parts].sort()))
    return hit?{band:hit.band,games:hit.games,ordered:hit.ordered}:null
  }
  function validateRow(r,pack,m,D){
    keys(r,fields+' '+derived,'内置流派')
    insist(typeof r.id==='string'&&new RegExp('^h'+Number(r.heroId)+'-[a-z][a-z0-9-]{0,35}$').test(r.id),'流派 ID 不规范')
    insist(r.legacyId===legacyId(r.heroId,r.id),'旧版 ID 与英雄不匹配')
    if(defined(r,'icon'))insist(['bolt','heart','spark','aim','prism','shield','fist','cards'].includes(r.icon),'未识别的图标')
    validateRules(r,pack,m)
    sources(r.sources,8)
    insist(day(r.checked)&&r.checked<=pack.updated&&r.sources.every(s=>s.checked<=r.checked),'条目核对日期与包时间不符')
    insist(typeof r.status==='string'&&own(B.labels,r.status)&&r.status!=='custom','内置有效性无效')
    insist(r.confidence===B.labels[r.status],'证据等级不一致')
    insist(!r.verifiedPatch||/^\d{2}\.\d{1,2}$/.test(r.verifiedPatch),'最近验证补丁格式错误')
    if(r.status==='verified')insist(r.verifiedPatch===pack.gamePatch&&r.sources.some(s=>s.date),'缺少本版验证记录')
    text(r.popularity,220,'热度依据')
    list(r.history,48,'变更记录',1)
    let prev=0
    for(const e of r.history){
      keys(e,'version date note','变更')
      insist(int(e.version,prev+1,pack.version)&&day(e.date)&&e.date<=pack.updated,'变更版本或日期无效')
      prev=e.version;text(e.note,200,'记录说明')
    }
    insist(int(r.revision,1,999999999999)&&r.revision===prev,'修订号与记录不符')
    const hero=D.champions.find(h=>h.id===r.heroId)
    insist(hero?.name===r.hero,'与随包英雄表不符')
    const active=!['review','invalid'].includes(r.status)
    if(active){
      for(const name of [...B.groupsOf(r).flat(),...r.side]){
        insist(hero.augments[name]?.all?.[1]>=(D.lowSample||3000),'该英雄单卡样本不足，需单列复核 '+name)
      }
      insist(B.groupsOf(r).length||r.gear.length||r.need.length||r.conditions.length||r.calculators.some(c=>c.goal),'内置路线缺少可追踪条件')
    }
    insist(r.gear.every(n=>r.order.includes(n)),'必需装备应出现在顺序内')
    insist(equal(r.sample,sample(hero,r.order)),'三件套样本与实际统计不一致')
  }

  function vector(a,n,min=0,max=100000){
    insist(Array.isArray(a)&&a.length===n&&a.every(v=>number(v,min,max)),'技能或参数数组无效')
  }
  function signature(v){insist(typeof v==='string'&&/^[0-9a-f]{64}$/.test(v),'差异指纹无效')}
  function checkSpell(s,slot){
    keys(s,'name fingerprint ranks cooldown duration durationLabel note modeValues modeCooldown capacity recharge unresolved','技能')
    text(s.name,100,'技能名');signature(s.fingerprint)
    if(slot==='P')insist(!own(s,'ranks')&&!own(s,'cooldown')&&!own(s,'recharge'),'被动不能充当主动槽')
    else{
      insist(int(s.ranks,1,10),'技能等级异常')
      vector(s.cooldown,s.ranks)
      if(own(s,'modeCooldown'))vector(s.modeCooldown,s.ranks)
      if(own(s,'recharge')||own(s,'capacity')){
        vector(s.recharge,s.ranks,.001)
        vector(s.capacity,s.ranks,1,1000)
        insist(s.capacity.every(Number.isInteger),'充能容量异常')
      }
    }
    if(own(s,'duration')||own(s,'durationLabel')){
      insist(number(s.duration,.001,7200),'技能时长无效')
      text(s.durationLabel,40,'持续时间说明')
    }
    if(own(s,'note'))text(s.note,200,'技能说明')
    if(own(s,'unresolved'))insist(typeof s.unresolved==='boolean','待核标记无效')
    if(own(s,'modeValues')){
      const named=o=>record(o)&&Object.keys(o).length<=128&&Object.keys(o).every(k=>/^[a-z0-9_]{1,90}$/i.test(k)&&!unsafe(k))
      insist(named(s.modeValues),'模式技能名异常')
      for(const m of Object.values(s.modeValues)){
        insist(named(m),'模式数值键异常')
        for(const a of Object.values(m))vector(a,7,-1e6,1e6)
      }
    }
  }
  function parameters(p,ref){
    keys(p,Object.keys(ref).join(' '),'计算参数')
    for(const [group,fields] of Object.entries(ref)){
      keys(p[group],Object.keys(fields).join(' '),'计算参数 '+group)
      for(const [key,source] of Object.entries(fields)){
        const value=p[group][key]
        if(key==='pairs')insist(equal(value,source),'互刷组合需要程序支持')
        else if(Array.isArray(source))vector(value,source.length,0,key==='rejuvenation'||key==='ratio'?1:100000)
        else insist(number(value,.000001,['ratio','fraction','cost','shieldRatio'].includes(key)?1:100000),'无效计算参数 '+group+' '+key)
      }
    }
    insist(p.crown.maxSlow<=100&&p.crown.slow<=p.crown.maxSlow,'王冠减速参数异常')
  }
  function validateBase(b,ref,D){
    keys(b,'heroes cards items shows parameters upgrades balance','基础数据')
    for(const group of ['heroes','cards','items','shows']){
      const expected=new Map(ref[group].map(x=>[x.id,x.name]))
      list(b[group],expected.size,group,expected.size)
      for(const x of b[group]){
        insist(record(x)&&expected.has(x.id)&&expected.get(x.id)===x.name,'编号、名称或数量变化，须先同步应用词库 '+group)
        expected.delete(x.id)
      }
    }
    insist(b.heroes.length===D.champions.length&&b.cards.length===Object.keys(D.rarities).length,'基础目录与随包版本不符')
    for(const h of b.heroes){
      keys(h,'id name title en aliases spells url','英雄')
      text(h.title,60,'称号');text(h.en,60,'代号')
      strings(h.aliases,60,60,'英雄别名')
      link(h.url)
      keys(h.spells,'P Q W E R','技能组')
      for(const slot of 'PQWER')checkSpell(h.spells[slot],slot)
    }
    for(const c of b.cards){
      keys(c,'id name rarity cue fingerprint','强化')
      insist(c.rarity===D.rarities[c.name]&&['silver','gold','prismatic'].includes(c.rarity),'强化品质与应用数据不符')
      text(c.cue,160,'触发条件');signature(c.fingerprint)
    }
    for(const i of b.items){
      keys(i,'id name stats passives fingerprint','装备')
      strings(i.stats,30,100,'装备属性');strings(i.passives,30,100,'主动或被动名称')
      signature(i.fingerprint)
    }
    for(const s of b.shows){
      keys(s,'name id tip columns limit','演出')
      text(s.tip,200,'演出条件')
      const existing=ref.shows.find(v=>v.id===s.id)
      insist(existing.limit===s.limit&&existing.columns===s.columns,'演出列数、轮数应先与客户端同步')
    }
    const itemNames=new Set(b.items.map(i=>i.name))
    insist(record(b.upgrades),'升级形态无效')
    for(const [before,after] of Object.entries(b.upgrades))insist(itemNames.has(before)&&itemNames.has(after)&&
      !own(b.upgrades,after)&&!unsafe(before),'升级形态指向错误')
    parameters(b.parameters,ref.parameters)
    list(b.balance,500,'平衡改动')
    for(const change of b.balance){
      keys(change,'key note','平衡改动')
      text(change.key,80,'改动对象');text(change.note,240,'改动说明')
    }
  }
  function validate(pack,reference,D=root.HEX_DATA){
    keys(pack,'schema mode season patch gamePatch version updated baseVersion rulesVersion lexicon license sources base builds','数据包')
    insist(pack.schema===1&&pack.mode==='normal'&&pack.patch===D.version&&pack.lexicon===D.seq&&
      ['patch','gamePatch','season','schema','mode','lexicon','rulesVersion'].every(k=>pack[k]===reference[k]),'数据格式、版本、赛季、规则或模式不兼容')
    insist(int(pack.version,1,999999999999)&&day(pack.updated)&&typeof pack.baseVersion==='string'&&
      /^\d{1,3}\.\d{1,3}\.\d{1,3}-\d{1,6}$/.test(pack.baseVersion)&&pack.baseVersion.startsWith(pack.patch+'.'),'基础版本、流派版本或日期无效')
    insist(pack.license===reference.license,'须保留来源署名与使用约束')
    sources(pack.sources,32)
    insist(pack.sources.every(s=>s.checked<=pack.updated),'包时间早于资料核对时间')
    validateBase(pack.base,reference.base,D)
    list(pack.builds,3000,'流派条目',1)
    const m=mapping(pack),ids=new Set(),names=new Set()
    for(const r of pack.builds){
      try{
        validateRow(r,pack,m,D)
        insist(!ids.has(r.id)&&!names.has(r.heroId+'-'+r.name),'同英雄重复名称或 ID')
        ids.add(r.id);names.add(r.heroId+'-'+r.name)
      }catch(e){throw Error((typeof r?.id==='string'?r.id.slice(0,66):'流派')+' · '+e.message)}
    }
    return pack
  }
  const api=Object.freeze({validate,personal,validateBase,validateRow,legacyId,references,mapping,sample,link,day,fields,maxBytes,personalBytes})
  root.HexBuildSchema=api
  if(node)module.exports=api
})(globalThis)
