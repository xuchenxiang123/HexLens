'use strict'
// 海斗「巨星之路」常规玩法。社区案例与单卡说明分开维护，来源见《流派资料》。
// 核心是这个玩法的不同入口，不是集齐清单。没有任何一项参与历史评分。
;((root)=>{
  const patch='16.24',edition='16.24-normal',title='巨星之路 · 国服 26.24 常规'
  const routes=[
    {id:'hit',name:'普攻特效',icon:'aim',core:['双刀流','台风','点亮他们！','火上浇油','灵巧','嗡嗡怪兽'],
      side:['踢踏舞','战争交响乐','秘术冲拳','双发快射','虚幻武器','注魔','缩小射线'],
      gear:['破败王者之刃','鬼索的狂暴之刃','纳什之牙'],tip:'攻速增加出手机会，攻击特效提供额外收益。',risk:'需要持续普攻，只有攻速时还缺特效来源。'},
    {id:'crit',name:'普攻暴击',icon:'gear',core:['暴击律动','双发快射','升级：无尽之刃','关键暴击','灵魂虹吸'],
      side:['灵巧','踢踏舞','双刀流','升级：收集者','会心防御','注魔'],
      gear:['无尽之刃','收集者','育恩塔尔荒野箭'],tip:'用普攻暴击换攻速、回复或额外特效。',risk:'双发快射的额外收益取决于身上的攻击特效。'},
    {id:'burn',name:'技能连发',icon:'bolt',core:['炼狱导管','无限循环往复','循环往复','大法师','纯粹主义者 - 术师'],
      side:['魔法飞弹','尤里卡','虚幻武器','秘术冲拳','面包和黄油','面包和果酱','面包和奶酪','易损'],
      gear:['黯炎火炬','兰德里的折磨','朔极之矛'],tip:'频繁施法，靠反复命中触发灼烧或飞弹。',risk:'技能急速不能代替命中率，还要留意蓝耗。'},
    {id:'spellcrit',name:'技能暴击',icon:'spark',core:['珠光护手','珠光手镯','易损'],
      side:['关键暴击','灵魂虹吸','狂热者','会心防御'],gear:['无尽之刃','收集者'],
      tip:'区分技能、指定技能和持续伤害的暴击条件。',risk:'易损针对装备效果和持续伤害，不能直接套到所有技能上。'},
    {id:'hp',name:'生命转伤',icon:'heart',core:['重量级打击手','高压锅','歌利亚巨人','坦克引擎','钢化你心'],
      side:['吞噬灵魂','由心及物','生机迸发','星界躯体','史莱姆时间'],gear:['心之钢','巨型九头蛇','霸王血铠','裂隙制造者'],
      tip:'积累生命值，再通过普攻或近身灼烧转为伤害。',risk:'钢化你心需要心之钢及任务层数，单有血量不代表有转伤效果。'},
    {id:'shield',name:'治疗护盾',icon:'shield',core:['天音爆','灵魄炸弹','急救用具','全心为你','风语者的祝福','会心治疗','信念者的强化'],
      side:['音之屏障','至高天诺言','喂呜喂呜','咏叹奏鸣','升级：花晓之剑','死亡之环'],
      gear:['月石再生器','海力亚的回响','炽热香炉','花晓之剑'],tip:'治疗或保护队友时获得额外增益。',risk:'仅能治疗自己时，未必能触发要求友军的效果。'},
    {id:'ult',name:'大招循环',icon:'prism',core:['终极刷新','终极循环往复','终极唤醒','你摸不到','终极不可阻挡','精怪魔法'],
      side:['最终形态','和我一起困在这里','奥术公理'],gear:['公理圆弧','残疫'],
      tip:'围绕大招冷却、施放或命中效果展开。',risk:'依赖大招可用。远程支援时，开大免伤可能用不上。',usesR:true},
    {id:'basic',name:'小技能专精',icon:'fist',core:['回归基本功'],
      side:['循环往复','无限循环往复','炼狱导管','面包和黄油','面包和果酱','面包和奶酪','秘术冲拳'],gear:[],
      tip:'以封锁大招为代价，强化基础技能。',risk:'依赖大招进场、支援或保命时，失去大招的代价更大。'},
    {id:'auto',name:'自动施放',icon:'spark',core:['火狐','回力OK镖','咏叹奏鸣','神圣干预','舞会女王'],
      side:[],gear:[],tip:'让周期效果补充伤害、保护或控制。',risk:'各效果有各自的范围和周期，不能保证同时触发。'},
    {id:'mana',name:'法力转化',icon:'shield',core:['蓝色屏障','由心及物','溢流'],
      side:['无限循环往复','循环往复'],gear:['时光之杖','大天使之杖','炽天使之拥','魔宗'],
      tip:'最大法力值和实际花费的法力值用途不同。',risk:'蓝色屏障看实际耗蓝，溢流会提高法力消耗。'},
    {id:'sniper',name:'远程狙击',icon:'aim',core:['老练狙神','狙神飞星'],
      side:['魔法飞弹','反冲','回响施放'],gear:['视界专注','卢登的回声'],
      tip:'用远距离技能命中争取返还冷却或推进任务。',risk:'老练狙神要求非终极技能达到狙击条件。'},
    // 以下路线只在对应英雄下展示。案例仅说明玩法思路，不推定触发次数或组合胜率。
    {id:'barrel',hero:'普朗克',name:'火药桶专精',icon:'prism',core:['回归基本功'],side:['关键暴击','无限循环往复','循环往复'],
      gear:['夺萃之镰','收集者','无尽之刃'],tip:'围绕 Q 和火药桶输出，放弃大招的远程支援。',risk:'无法用炮幕减速留人。多桶额外增伤的说法未经本版核实。'},
    {id:'twisted',hero:'崔斯特',name:'反冲飞牌',icon:'cards',core:['反冲'],side:['回响施放','老练狙神'],
      gear:['黯炎火炬','兰德里的折磨','卢登的回声'],tip:'用 Q 远程消耗，黄牌留作自保。',risk:'反冲会改变站位。回响施放是另一张强化，不能预设已经拿到。'},
    {id:'thresh',hero:'锤石',name:'叠甲重击',icon:'shield',core:['装甲冲击'],side:['巨像的勇气','吞噬灵魂'],
      gear:['兰顿之兆','荆棘之甲','千变者贾修'],tip:'叠额外护甲，施法后穿插普攻击出范围伤害。',risk:'只堆血量无法代替额外护甲，技能后还要能打出普攻。'},
    {id:'kaisa',hero:'卡莎',name:'技能挂特效',icon:'bolt',core:['虚幻武器'],side:['小蜜蜂！！！','火上浇油'],
      gear:['黄昏与黎明','纳什之牙'],tip:'通过技能命中施加攻击特效。',risk:'同一目标有触发间隔，不能按每段技能都触发计算。'},
    {id:'tahm',hero:'塔姆',name:'血量转法强',icon:'heart',core:['歌利亚巨人','坦克引擎','钢化你心'],
      side:['高压锅','由心及物'],gear:['裂隙制造者','心之钢','狂徒铠甲'],tip:'用生命成长配合裂隙制造者的法强转化。',risk:'有生命强化也需单独确认转化装备，近身时间决定收益。'},
    {id:'jax',hero:'贾克斯',name:'普攻刷技能',icon:'fist',core:['秘术冲拳'],side:['尤里卡','灵巧','双刀流'],
      gear:['三相之力','纳什之牙'],tip:'在技能间穿插普攻，利用攻击特效缩短冷却。',risk:'被拉开距离时难以持续触发。尤里卡还需要法强。'},
    {id:'lucian',hero:'卢锡安',name:'扫大流',icon:'aim',core:['珠光手镯','终极刷新','终极循环往复'],
      side:['珠光护手','易损','关键暴击'],gear:['公理圆弧','无尽之刃','多米尼克领主的致意'],usesR:true,
      tip:'围绕圣枪洗礼的释放频率和命中时间构筑。',risk:'手镯需核实是否指定大招，易损另有条件。前排挡枪时后排收益有限。'},
    {id:'brand',hero:'布兰德',name:'导管灼烧',icon:'bolt',core:['炼狱导管'],side:['尤里卡','循环往复','无限循环往复','易损'],
      gear:['兰德里的折磨','黯炎火炬'],tip:'技能命中叠加灼烧，利用导管缩短基础技能冷却。',risk:'需要反复命中，不能用技能急速代替导管的灼烧效果。'},
    {id:'ashe',hero:'艾希',name:'大法师消耗',icon:'bolt',core:['大法师'],side:['循环往复','无限循环往复','老练狙神'],
      gear:[],tip:'利用技能轮转争取更多远程消耗机会。',risk:'返还对象有随机性，不能把每次施法都当成刷新 W。'},
  ]
  const cues={
    '回归基本功':'强化小技能，封锁大招','你摸不到':'开大后短暂无伤','双发快射':'暴击额外触发攻击特效',
    '装甲冲击':'额外护甲加成，施法后普攻','双刀流':'追加削弱的攻击特效','虚幻武器':'技能附带特效，有触发间隔',
    '灵巧':'提升攻速','秘术冲拳':'攻击特效缩短冷却','暴击律动':'普攻暴击叠加攻速','台风':'额外目标也吃攻击特效',
    '反冲':'强化指定技能，施放时后退','回响施放':'复制体再次施放技能','炼狱导管':'灼烧缩短基础技能冷却',
    '珠光护手':'技能可暴击','珠光手镯':'指定技能可暴击','易损':'装备和持续伤害可暴击','钢化你心':'需要心之钢及任务层数',
    '由心及物':'法力值转生命值','火狐':'自动追击附近可见英雄','大法师':'随机返还其他技能冷却',
    '蓝色屏障':'按耗蓝量提供护盾','溢流':'强化技能，耗蓝增加','终极刷新':'开大后刷新，有冷却',
    '重量级打击手':'普攻附加最大生命值伤害','老练狙神':'非大招远程命中返还冷却',
    '点亮他们！':'每4次普攻发射4枚飞弹','火上浇油':'普攻叠加灼烧',
    '嗡嗡怪兽':'攻击力转攻速，普攻附加魔伤','踢踏舞':'普攻加移速，移速提高攻速',
    '战争交响乐':'获得致命节奏和征服者','注魔':'攻击特效附加可暴击的魔伤',
    '缩小射线':'普攻缩小目标并降低其伤害','升级：无尽之刃':'装备无尽后暴击伤害随机变化',
    '关键暴击':'提高暴击几率','灵魂虹吸':'暴击伤害为自己回血',
    '升级：收集者':'收集者处决后提高处决阈值','会心防御':'暴击几率带来减伤机会',
    '无限循环往复':'获得技能急速，参与击杀再叠加','循环往复':'提高技能急速',
    '纯粹主义者 - 术师':'全部攻速转为技能急速','魔法飞弹':'技能伤害触发飞弹，造成真伤',
    '尤里卡':'按法强获得技能急速','狂热者':'按法强获得暴击几率和攻速',
    '面包和黄油':'提高Q技能急速','面包和果酱':'提高W技能急速','面包和奶酪':'提高E技能急速',
    '高压锅':'最大生命值提高近身灼烧伤害','歌利亚巨人':'增大体型，提升血量和适应之力',
    '坦克引擎':'参与击杀叠血量，阵亡掉层','吞噬灵魂':'定身敌方英雄叠最大生命值',
    '生机迸发':'主动增加血量并击飞附近敌人','星界躯体':'增加血量，降低自身输出',
    '史莱姆时间':'黏液命中英雄后可捡液团回血','巨像的勇气':'定身或缚地敌方英雄后获得护盾',
    '天音爆':'增益友军，伤害并减速附近敌人','灵魄炸弹':'治疗护盾叠满后保护低血量友军',
    '急救用具':'提升治疗和护盾强度','全心为你':'对友军的治疗和护盾更强',
    '风语者的祝福':'治疗或护盾短暂提高目标双抗','会心治疗':'治疗和护盾可暴击',
    '信念者的强化':'受赐福友军造成伤害可积攒虔诚','音之屏障':'护盾使友军加速并获得幽灵状态',
    '至高天诺言':'传送到友军身边并提供护盾','喂呜喂呜':'目标血量越低，治疗和护盾越强',
    '咏叹奏鸣':'自动交替提供治疗护盾和加速','升级：花晓之剑':'普攻英雄时增强花晓之剑治疗',
    '死亡之环':'治疗或回血时伤害最近敌方英雄',
    '终极循环往复':'提高大招急速','终极唤醒':'开大刷新小技能并提高其急速',
    '终极不可阻挡':'开大后短暂免控','精怪魔法':'大招造成伤害时使敌人变形',
    '最终形态':'开大获得护盾、全能吸血和移速','和我一起困在这里':'开大嘲讽周围敌人并获得减伤',
    '奥术公理':'伤敌后3秒内对方阵亡，大招减冷却',
    '回力OK镖':'定期向附近敌人投掷回力镖','神圣干预':'星星落地时自己和附近友军免伤',
    '舞会女王':'宝冠落下后魅惑碰到的敌人','狙神飞星':'完成任务后狙击可召来流星',
    '小蜜蜂！！！':'技能命中英雄可放蜂，附攻击特效',
  }
  function blocked(data,s){
    if(s.mode&&!['KIWI','ARAM_MAYHEM'].includes(String(s.mode).toUpperCase()))
      return String(s.mode).toUpperCase()==='KIWI_JADE'?'经典模式版不套用常规流派':'仅支持海克斯大乱斗常规模式'
    if(s.nonStandard)return '该队列不套用常规流派'
    if(data.version!==patch||!root.Engine.compatiblePool(data,s)||
      s.rounds?.some(r=>r.version&&r.version!==patch)||s.pathEdition&&s.pathEdition!==edition)
      return '版本不匹配，流派库仅支持国服 26.24（数据 16.24）'
    return ''
  }
  function evaluate(data,s){
    const reason=blocked(data,s)
    if(reason)return {reason,rows:[]}
    if((s.mode||['本机对局','自动快照','本机快照'].includes(s.source))&&s.pathEdition!==edition)
      return {reason:'请确认本局为国服 26.24 常规海斗',rows:[],confirm:true}
    const hero=data.champions.find(h=>h.name===s.hero)
    const pool=new Set(s.cardPool||Object.keys(data.rarities))
    for(const name of s.unratedCards||[])pool.delete(name)
    const picked=new Set((s.picked||[]).filter(n=>pool.has(n)))
    const pending=new Set((s.rounds||[]).filter(r=>r.inferred).map(r=>r.name))
    const confirmed=[...picked].filter(n=>!pending.has(n))
    const items=new Set(s.items||[])
    const candidates=s.candidates||[]
    // 偶发单卡记录不足以证明路线可用，手动填入候选也不能绕过英雄和版本检查。
    const known=n=>pool.has(n)&&Object.hasOwn(data.rarities,n)&&
      hero?.augments[n]?.all?.[1]>=(data.lowSample||3000)
    const rows=[]
    for(const route of routes){
      if(route.hero&&route.hero!==s.hero)continue
      const core=route.core.filter(known),side=route.side.filter(known)
      if(!core.length)continue
      const all=[...core,...side]
      const held=confirmed.filter(n=>all.includes(n))
      const hits=held.filter(n=>core.includes(n))
      const gear=route.gear.filter(n=>Object.hasOwn(data.itemTypes,n)&&(items.has(n)||!s.preferences?.exclude?.includes(n)))
      const owned=gear.filter(n=>items.has(n))
      const offered=candidates.filter(n=>all.includes(n))
      const conflict=route.usesR&&confirmed.includes('回归基本功')?'大招已被回归基本功封锁':''
      const inferred=[...picked].filter(n=>pending.has(n)&&all.includes(n))
      const needsSlot=route.id==='lucian'&&hits.length===1&&hits[0]==='珠光手镯'
      let status=held.length?'仅有搭配':'未拿核心'
      if(inferred.some(n=>core.includes(n)))status='核心待核对'
      if(hits.length)status=route.id==='tahm'&&!owned.includes('裂隙制造者')?'待转化装备':'已有核心'
      if(needsSlot)status='需核对技能'
      if(conflict)status='条件冲突'
      rows.push({...route,core,side,gear,held,hits,owned,offered,conflict,status,needsSlot,inferred})
    }
    // 候选影响浏览顺序，不改变自动追踪；未核实的点击不能让流派自动成立。
    const rank=r=>r.hits.length*20+r.held.length*3+r.owned.length*2+Number(!!r.hero)*5
    const auto=rows.filter(r=>r.hits.length&&!r.conflict&&!r.needsSlot).sort((a,b)=>rank(b)-rank(a))[0]
    const selected=rows.find(r=>r.id===s.pathId)
    const active=selected||auto
    rows.sort((a,b)=>rank(b)+b.offered.length-rank(a)-a.offered.length)
    return {rows,active,auto,manual:!!selected,confirmed}
  }
  function card(view,name){
    if(view.reason)return null
    const matches=r=>r.core.includes(name)||r.side.includes(name)
    const row=view.active&&matches(view.active)?view.active:
      view.rows.find(r=>r.core.includes(name))||view.rows.find(matches)
    if(!row)return null
    const requiresR=n=>['终极刷新','终极循环往复','终极唤醒','你摸不到','终极不可阻挡','精怪魔法','最终形态','和我一起困在这里','奥术公理'].includes(n)
    const conflict=requiresR(name)&&view.confirmed.includes('回归基本功')?'大招已封锁':
      name==='回归基本功'&&view.confirmed.some(requiresR)?'与已选大招强化冲突':''
    return {row,role:row.core.includes(name)?'核心':'搭配',focus:view.active===row,conflict,cue:cues[name]||''}
  }
  const api=Object.freeze({patch,edition,title,evaluate,card,cues:Object.freeze(cues)})
  root.HexPaths=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
