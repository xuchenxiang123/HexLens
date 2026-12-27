'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
require('../app/data.js')
const engine=require('../app/engine.js')
require('../app/session.js')
const {explain,cardGuide,tradeoff}=require('../app/insights.js')
const {Match,HEX_DATA}=globalThis
const analyze=s=>engine.analyze(HEX_DATA,s)
const view=(s,focus,context)=>explain(s,analyze(s),focus,context)

test('小样本保留本局加减分，说明全体回退和历史权重，不把胜率放进局内提示',()=>{
  const s={...Match.blank('high'),hero:'普朗克',items:['海妖杀手'],red:[{name:'亚索'},{name:'永恩'}]}
  const attack=engine.card(HEX_DATA,s,'灵巧')
  const a=cardGuide(attack,s)
  assert.deepEqual([attack.games,attack.baseScore,attack.score],[4,51.1,55.6])
  assert.match(a.why,/普攻.*\+4\.5分/)
  assert.match(a.sample,/全体.*4局.*降权/)
  assert.match(a.detail,/3,000.*1\.3%/)
  assert.match(tradeoff(attack,s),/海妖杀手.*灵巧.*持续普攻/)
  const glass=cardGuide(engine.card(HEX_DATA,s,'玻璃大炮'),s)
  assert.match(glass.why,/突进.*-6分/)
  assert.match(glass.sample,/^2局.*降权/)
  const titan=cardGuide(engine.card(HEX_DATA,s,'泰坦的坚决'),s)
  assert.match(titan.why,/降权后接近基准.*49\.6分/)
  for(const x of [a,glass,titan])assert.doesNotMatch(x.why+x.sample,/[%％]|NaN/)
})

test('小样本提醒严格按数据阈值标示，无数据与错版的原因分开',()=>{
  const testGuide=(s,name)=>cardGuide(engine.card(HEX_DATA,s,name),s)
  const below=testGuide({hero:'塔莉垭',band:'high'},'夺金')
  const at=testGuide({hero:'娜美',band:'low'},'物法皆修')
  assert.match(below.sample,/2999局.*降权/)
  assert.equal(at.sample,'3000局')
  const none=testGuide({hero:'普朗克',band:'all'},'喂呜喂呜')
  const mismatch=testGuide({hero:'普朗克',band:'all',cardPatch:'0.0'},'灵巧')
  assert.match(none.why,/稳定触发/)
  assert.match(none.detail,/缺少可比数据/)
  assert.match(none.sample,/无可比样本/)
  assert.match(mismatch.why,/不匹配/)
  for(const x of [none,mismatch]){
    assert.doesNotMatch(x.why+x.detail,/降权|0局|NaN|[+-]\d/)
  }
})

test('无样本可提示匹配的本局条件，但不打分，也不把旧版条件套在新卡上',()=>{
  const s={...Match.blank(),hero:'普朗克',red:[{name:'亚索'},{name:'永恩'}]}
  const name='防护面纱'
  const c=engine.card(HEX_DATA,s,name)
  assert.equal(c.score,null)
  const g=cardGuide(c,s)
  assert.match(g.why,/应对多人突进/)
  assert.match(g.sample,/无可比样本/)
  assert.doesNotMatch(g.why,/\d|分/)
  assert.equal(c.grade,null)
  assert.deepEqual(engine.cardContext(HEX_DATA,{...s,cardPatch:'0.0'},name),[])
  assert.deepEqual(engine.cardContext(HEX_DATA,{...s,unratedCards:[name]},name),[])
  assert.deepEqual(engine.cardContext(HEX_DATA,{...s,red:[]},name),[])
})

test('按卡位展示本轮分数，指出适配调整后的反超，阵容变化后撤回旧理由',()=>{
  const s=Match.demo()
  const result=analyze(s),before=structuredClone({s,result})
  const v=explain(s,result)
  assert.equal(v.focus,'cards')
  assert.equal(v.ready,true)
  assert.deepEqual(v.rows.map(r=>r.name),s.candidates)
  assert.match(v.title,/巨人杀手升到 A.*秘术冲拳仍排第一/)
  assert.match(v.summary,/50\.7.*56\.7.*超过了泰坦的坚决/)
  assert.match(v.details.join(''),/被前排挡住.*巨人杀手.*绕过前排/)
  assert.match(v.rows[2].detail,/B → A.*前排/)
  assert.equal(v.rows[2].highlight,true)
  assert.deepEqual({s,result},before)
  s.red[1]={name:'伊泽瑞尔'}
  const single=view(s)
  assert.doesNotMatch(single.summary,/超过|多前排/)
  assert.doesNotMatch(single.details.join(''),/被前排挡住/)
  assert.match(single.rows[2].value,/B.*50\.7/)
})

test('格雷福斯已选灵巧后，卡面、悬浮提示和本局解读点明双刀流的实际分差来源',()=>{
  const s={...Match.blank(),hero:'格雷福斯',picked:['弹球'],candidates:['双刀流','巨人杀手','泰坦的坚决']}
  const card=()=>engine.card(HEX_DATA,s,'双刀流')
  const before=card(),other=engine.card(HEX_DATA,s,'巨人杀手')
  assert.equal(cardGuide(before,s).rule,'')
  s.picked.push('灵巧')
  const after=card(),guide=cardGuide(after,s)
  assert.deepEqual([before.score,before.grade,after.score,after.grade],[41.3,'C',45.8,'B'])
  assert.equal(guide.rule,'配合已选「灵巧」')
  assert.equal(guide.why,'配合已选「灵巧」 · +4.5分')
  assert.deepEqual(cardGuide(engine.card(HEX_DATA,s,'巨人杀手'),s),cardGuide(other,{...s,picked:[]}))
  const live=view(s)
  assert.match(live.summary,/已选「灵巧」.*双刀流.*41\.3.*45\.8/)
  assert.match(live.rows[0].detail,/C → B.*已选「灵巧」/)
  assert.doesNotMatch(live.summary+live.rows[0].detail,/弹球/)
  const recent=Match.captureOffer(s,analyze(s))
  s.picked=['台风']
  s.candidates=[]
  const past=view(s,'cards',{recent})
  assert.match(past.rows[0].detail,/已有普攻组合/)
  assert.doesNotMatch(past.summary+past.rows[0].detail,/台风/)
})

test('内瑟斯的炼狱导管区分散件、已选与成装，完整搭配覆盖散件加分',()=>{
  const s={...Match.blank(),hero:'内瑟斯',items:['遗失的章节','鞋子','增幅典籍'],
    candidates:['炼狱导管','舞会女王','史上最大雪球']}
  const card=()=>engine.card(HEX_DATA,s,'炼狱导管')
  const partial=card()
  assert.deepEqual([partial.baseScore,partial.score],[47.9,49.4])
  assert.equal(cardGuide(partial,s).why,'已有技能急速散件 · +1.5分')
  assert.match(tradeoff(partial,s),/已购「遗失的章节」.*炼狱导管/)
  s.picked=['无限循环往复']
  const full=card()
  assert.equal(full.score,50.9)
  assert.equal(cardGuide(full,s).why,'配合已选「无限循环往复」 · +3分')
  const live=view(s)
  assert.match(live.summary,/已选「无限循环往复」.*炼狱导管.*47\.9.*50\.9/)
  assert.match(live.details[0],/已选「无限循环往复」.*遗失的章节.*单独加 1\.5 分.*共加 3 分.*不再叠加/)
  assert.doesNotMatch(live.details[0],/鞋子|增幅典籍|4\.5 分/)
  s.rounds=[{name:s.picked[0],inferred:true}]
  assert.match(tradeoff(card(),s),/无限循环往复.*推断.*遗失的章节/)
  s.items.push('黯炎火炬')
  assert.equal(card().score,full.score)
  assert.equal(cardGuide(card(),s).why,'已有技能急速 · +3分')
  assert.match(tradeoff(card(),s),/无限循环往复.*黯炎火炬.*只计一次/)
  assert.doesNotMatch(tradeoff(card(),s),/散件|遗失的章节/)
})

test('等额的施法路线使用不同规则名时，不能把已有分差归给新选的强化',()=>{
  const s={...Match.blank(),hero:'内瑟斯',items:['大天使之杖']}
  const card=()=>engine.card(HEX_DATA,s,'无限循环往复')
  const before=card()
  s.picked=['炼狱导管']
  const after=card()
  assert.notDeepEqual(after.reasons,before.reasons)
  assert.equal(after.score,before.score)
  assert.doesNotMatch(cardGuide(after,s).why,/配合已选/)
  assert.match(tradeoff(after,s),/炼狱导管.*大天使之杖.*只计一次/)
})

test('英雄定位与装备协同同时命中时保留两条依据，强化与同路装备只算一次',()=>{
  const s={...Match.blank(),hero:'索拉卡',picked:['天音爆'],items:['月石再生器']}
  const c=engine.card(HEX_DATA,s,'急救用具')
  assert.equal(cardGuide(c,s).why,'已有治疗护盾路线、适合保护队友 · +6分')
  assert.match(tradeoff(c,s),/天音爆.*月石再生器.*只计一次.*保护队友/)
})

test('推断的强化注明待核对，装备已触发的同一项加分不重复归给强化',()=>{
  const s={...Match.blank('high'),hero:'普朗克',picked:['双刀流'],rounds:[{name:'双刀流',inferred:true}]}
  const card=()=>engine.card(HEX_DATA,s,'灵巧')
  const inferred=cardGuide(card(),s)
  assert.match(inferred.why,/双刀流.*推断.*\+4\.5分/)
  assert.doesNotMatch(inferred.why,/已选|[%％]/)
  assert.match(inferred.sample,/全体.*4局.*降权/)
  assert.match(inferred.detail,/3,000.*1\.3%/)
  s.rounds[0].inferred=false
  assert.match(cardGuide(card(),s).why,/已选「双刀流」/)
  s.items=['海妖杀手']
  const both=card()
  assert.equal(both.score,engine.card(HEX_DATA,{...s,picked:[]},'灵巧').score)
  assert.equal(cardGuide(both,s).why,'已有普攻组合 · +4.5分')
  assert.match(tradeoff(both,s),/双刀流.*海妖杀手.*只计一次/)
})

test('只点名能独立触发协同的条件，历史候选不套用后来新增的装备',()=>{
  const s=Match.demo()
  s.candidates[2]='台风'
  s.items.unshift('水银之靴')
  s.picked.unshift('巨人杀手')
  const v=view(s)
  assert.match(v.details.join(''),/灵巧.*破败王者之刃.*台风.*普攻/)
  assert.doesNotMatch(v.details.join(''),/水银之靴|巨人杀手/)
  const recent=Match.captureOffer(s,analyze(s))
  s.rounds.push({name:'灵巧',inferred:true,options:[]})
  assert.doesNotMatch(view(s).details[0],/已选「灵巧」/)
  assert.match(view(s).details[0],/破败王者之刃/)
  s.candidates=[]
  s.items=['海妖杀手']
  assert.doesNotMatch(view(s,'cards',{recent}).details.join(''),/海妖杀手/)
})

test('无候选、识别残缺及手动未填完整时不把统计榜当成牌面',()=>{
  const s=Match.demo(),recent=Match.captureOffer(s,analyze(s))
  assert.equal(view(s,'cards',{partial:true,recent}).ready,false)
  s.candidates.pop()
  assert.equal(view(s,'cards',{recent}).ready,false)
  s.candidates=[]
  assert.ok(analyze(s).cards.length)
  assert.deepEqual(view(s,'cards').rows,[])
  assert.equal(view(s).focus,'gear')
  s.picked=[];s.items=[]
  assert.equal(view(s).focus,'team')
  s.red[1]={name:'伊泽瑞尔'}
  const previous=view(s,'auto',{recent})
  assert.equal(previous.focus,'cards')
  assert.match(previous.title,/上次完整候选 11:34/)
  assert.match(previous.details.join(''),/过期/)
  assert.match(previous.question,/上次.*过期/)
  assert.match(previous.rows[2].value,/56\.7/)
  assert.equal(view(s,'auto',{recent,review:true}).focus,'review')
})

test('四张牌、缺少同版评分、低样本和并列均明确显示',()=>{
  const s=Match.demo()
  s.candidates.push('玻璃大炮')
  s.cardPatch='0.0'
  const offline=view(s)
  assert.equal(offline.ready,false)
  assert.equal(offline.rows.length,4)
  assert.ok(offline.rows.every(r=>r.value==='—'&&!r.highlight))
  delete s.cardPatch
  const result=analyze(s)
  const [a,b,c,d]=result.cards
  for(const item of [a,b,c])Object.assign(item,{score:55,baseScore:55,grade:'A',baseGrade:'A'})
  a.games=1
  d.score=null
  const some=explain(s,result)
  assert.match(some.title,/3 张候选有可用评分/)
  assert.ok(some.rows.some(r=>r.detail.includes('样本少')))
  assert.ok(some.rows.every(r=>!r.highlight))
  assert.match(some.details.join(''),/未评级/)
  d.score=d.baseScore=40
  assert.match(explain(s,result).title,/并列/)
})

test('出装对比遵守偏好，区分队友持有重伤成装与实际覆盖能力',()=>{
  const s=Match.demo()
  Match.pick(s,'巨人杀手',analyze(s))
  const v=view(s)
  assert.equal(v.focus,'gear')
  assert.match(v.question,/装备变动.*风险.*调整路线/)
  assert.deepEqual(v.rows.map(r=>r.name),['育恩塔尔荒野箭','凡性的提醒'])
  assert.match(v.rows[0].detail,/灵巧/)
  assert.match(v.summary,/蒙多医生.*索拉卡.*不足以确认/)
  s.blue[2].items=['莫雷洛秘典']
  assert.match(view(s).summary,/阿狸已有重伤装备.*能否覆盖/)
  s.preferences={counters:false}
  assert.match(view(s).summary,/已关闭对策装备/)
  assert.equal(view(s).rows.length,1)
  s.preferences={priority:['凡性的提醒']}
  assert.equal(view(s).rows.filter(r=>r.name==='凡性的提醒').length,1)
})

test('单人对局自动展示常规路线，等敌方出现后再解读阵容',()=>{
  const s=Match.blank()
  s.source='本机对局'
  Match.choose(s,'blue',0,'塞拉斯')
  const solo=view(s)
  assert.equal(solo.focus,'gear')
  assert.equal(solo.ready,true)
  assert.equal(solo.rows[0].name,analyze(s).gear[0].name)
  assert.match(solo.summary,/暂无敌方.*塞拉斯.*常规路线/)
  assert.equal(view(s,'team').ready,false)
  Match.choose(s,'red',0,'蕾欧娜')
  assert.equal(view(s).focus,'team')
})

test('阵容解读使用实际英雄定位，空位与未知敌人不参与推测',()=>{
  const s=Match.blank()
  assert.equal(view(s).ready,false)
  Match.choose(s,'blue',0,'亚索')
  assert.equal(view(s,'team').ready,false)
  Match.choose(s,'red',0,'蕾欧娜')
  const few=view(s,'team')
  assert.match(few.title,/蕾欧娜/)
  assert.match(few.details.join(''),/我方 1 人，敌方 1 人/)
  const full=view(Match.demo(),'team')
  assert.match(full.title,/前排.*回复/)
  assert.deepEqual(full.rows.map(r=>r.detail),['墨菲特','璐璐','蒙多医生、蕾欧娜','蒙多医生、索拉卡'])
})

test('复盘保留当时的理由、分差和名次，不按后来局面重算',()=>{
  const s=Match.demo()
  Match.pick(s,'巨人杀手',analyze(s))
  const before=view(s,'review')
  s.red[1]={name:'伊泽瑞尔'}
  s.band='high'
  s.candidates=['秘术冲拳','泰坦的坚决','玻璃大炮']
  assert.deepEqual(view(s,'auto',{review:true}),before)
  assert.equal(view(s).focus,'cards')
  assert.match(before.summary,/秘术冲拳.*巨人杀手.*15\.3.*多前排/)
  assert.match(before.details.join(''),/第 3.*第 2/)
  s.rounds[0].inferred=true
  assert.match(view(s,'review').title,/推断待核对/)
  assert.match(view(s).details.join(''),/推断待核对.*巨人杀手/)
})

test('复盘优先已确认且分差最大的一次，旧记录不补分或假定缺失的选择',()=>{
  const s=Match.demo()
  const round=(name,score)=>({name,options:[{name,score},{name:'秘术冲拳',score:72}]})
  s.rounds=[round('巨人杀手',56.7),round('泰坦的坚决',51.1),{...round('玻璃大炮',20),inferred:true}]
  const v=view(s,'review')
  assert.match(v.title,/第 2 次记录.*泰坦的坚决/)
  assert.match(v.question,/第 2 次记录/)
  assert.match(v.details.join(''),/推断待核对.*玻璃大炮/)
  assert.equal(v.rows[0].value,'51.1')
  assert.doesNotMatch(v.summary,/百分点|多前排/)
  s.rounds=[{name:'灵巧',options:[]},round('巨人杀手',null)]
  assert.equal(view(s,'review').ready,false)
  assert.deepEqual(view(s,'review').rows,[])
})

test('四种分析主题有独立的内置问题，沿用现有长度上限',()=>{
  const s=Match.demo()
  const prompts=['cards','gear','team','review'].map(focus=>{
    const v=view(s,focus)
    assert.equal(v.focus,focus)
    assert.ok(v.action&&v.question&&v.question.length<=360)
    return v.question
  })
  assert.equal(new Set(prompts).size,4)
})
