'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {simulate,miss}=require('../app/build-probability.js')
const {cards,shows}=require('../data/mechanics.json')
const pool=['a','b','c','d','e','f','g','h'].map((name,i)=>({name,rarity:i<5?'silver':'gold',rate:1}))
const run=(groups,rounds=[{rarity:'silver'}],args={})=>simulate({cards:pool,groups,rounds,shows,...args})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' != '+b)
test('单目标与替代组等权抽样，零张、必出、重复和非法边界',()=>{
  near(run([['b']]).complete,.6)
  near(run([['a','b']]).any,.9)
  near(run([['a','g']],[{rarity:'gold'}]).any,1)
  near(run([['a']],[{rarity:'silver',refresh:1}]).any,.8)
  near(run([['a']],undefined,{exclude:['d','e']}).any,1)
  assert.equal(miss(0,0,0),1)
  assert.throws(()=>run([['a'],['a']]),/重复/)
  assert.throws(()=>run([['z']]),/目标/)
  assert.throws(()=>run([['a']],[{rarity:'silver',refresh:3}]),/可用池/)
  assert.throws(()=>run([['a']],[{rarity:'silver',refresh:-1}]),/刷新/)
})
test('同轮只能拿一项，两轮按优先组穷举交叉验证',()=>{
  const groups=[['a','b'],['c']]
  assert.equal(run(groups).complete,0)
  const result=run(groups,[{rarity:'silver'},{rarity:'silver'}])
  const subsets=[]
  for(let i=0;i<32;i++)if(i.toString(2).replace(/0/g,'').length===3)subsets.push(i)
  let hits=0
  for(const a of subsets)for(const b of subsets){
    const first=a&3?1:a&4?2:0
    if((first===1&&(b&4))||(first===2&&(b&3)))hits++
  }
  near(result.complete,hits/100)
  near(result.any,1)
  near(run([['a'],['f']],[{rarity:'silver'},{rarity:'gold'}]).complete,.6)
})
test('演出不从列数猜测，额外轮次须声明，命令行只升一张',()=>{
  near(run([['b']],undefined,{show:'maestro'}).any,.8)
  near(run([['f']],[{rarity:'silver',refresh:1,upgrade:true}],{show:'command-line'}).any,1/3)
  assert.throws(()=>run([['f']],[{rarity:'silver',upgrade:true}],{show:'command-line'}))
  assert.throws(()=>run([['a']],undefined,{show:'wrong'}))
  const five=Array(5).fill({rarity:'silver'})
  for(const show of ['superfans','kda']){
    assert.throws(()=>run([['a']],five,{show}))
    near(run([['a']],five,{show,extra:true}).any,1-.4**5)
  }
})
test('真实目录只读取名称和品质，额外统计不会作为权重',()=>{
  const first=cards.find(c=>c.rarity==='gold')
  const run=cards=>simulate({cards,groups:[[first.name]],rounds:[{rarity:'gold'}]})
  const result=run(cards)
  near(result.complete,3/result.sizes.gold)
  assert.deepEqual(result,run(cards.map(c=>({...c,wins:9999999,rate:.99,held:800,games:10}))))
})
test('本排、首排未中后的刷新与后续轮次分开。已见不等于持有',()=>{
  const groups=[['b']],rounds=[{rarity:'silver',refresh:1}]
  const before=run(groups,rounds)
  near(before.first.row,3/5);near(before.first.afterMiss,1/2);near(before.complete,4/5)
  const seen=['a','c','d']
  const after=run(groups,rounds,{seen})
  near(after.complete,1/2)
  near(run(groups,[...rounds,{rarity:'silver'}],{seen}).complete,1-.5*.4)
  assert.equal(run([['a','b','c']]).first.afterMiss,null)
  assert.throws(()=>run(groups,rounds,{seen:['b','a','c']}),/已看到/)
  assert.throws(()=>run(groups,rounds,{seen:['a','f','c']}),/同品质/)
  assert.throws(()=>run(groups,rounds,{seen:['a','a','c']}),/不重复/)
  near(run([['g']],[{rarity:'silver',refresh:1,upgrade:true}],{show:'command-line',seen}).first.afterMiss,1/3)
})
test('持有完成一组后只考察剩余组，已集齐也校验所有轮次，排除目标不能虚报',()=>{
  const v=run([['a','b'],['c']],undefined,{owned:['b']})
  near(v.complete,.75);near(v.any,.75);near(v.perGroup[0],1);near(v.first.targets,1)
  const done=run([['a','b']],undefined,{owned:['b']})
  near(done.complete,1);near(done.any,0)
  near(run([['a']],undefined,{exclude:['a']}).complete,0)
  assert.throws(()=>run([['a']],[{rarity:'silver'},{rarity:'silver',refresh:2}],{owned:['a']}),/可用池/)
  assert.throws(()=>run([['a']],undefined,{owned:['c'],exclude:['c']}),/重复/)
})
test('一格刷新和整排重抽独立，整排不足不假设补回',()=>{
  const rounds=[{rarity:'silver',refresh:1}]
  const first=run([['a']],rounds).first
  near(first.single,.5);near(first.afterMiss,.5)
  assert.equal(first.fullRow,null)
  assert.throws(()=>run([['a']],[{rarity:'silver',redraw:1}]),/可用池/)
  const cards=pool.map(c=>({...c,rarity:'silver'}))
  const all=run([['a']],[{rarity:'silver',redraw:1}],{cards})
  near(all.first.row,3/8);near(all.first.single,1/5);near(all.first.fullRow,3/5);near(all.complete,6/8)
  near(run([['a']],[{rarity:'silver',redraw:1}],{cards,seen:['b','c','d']}).complete,3/5)
  assert.throws(()=>run([['a']],[{rarity:'silver',redraw:1.5}]),/整排/)
})

test('已持有的任意组严格等于一，跨品质与多轮叠加不产生越界概率',()=>{
  for(const rarity of ['prismatic','gold','silver']){
    for(let count=1;count<=5;count++){
      const groups=cards.slice(0,count).map(c=>[c.name])
      for(let i=0;i<count;i++){
        const result=simulate({cards,groups,owned:groups[i],rounds:Array.from({length:4},()=>({rarity,refresh:2}))})
        assert.equal(result.perGroup[i],1)
        for(const n of [...result.perGroup,...result.steps.flatMap(s=>[s.any,s.complete])])assert.ok(n>=0&&n<=1)
      }
    }
  }
})

test('命令行升阶单刷独立于原品质余池，原池耗尽时保留更高品质的条件概率',()=>{
  const cards=pool.map((c,i)=>({...c,rarity:i<3?'gold':'prismatic'}))
  const rounds=[{rarity:'gold',refresh:1,upgrade:true}]
  for(const seen of [[],['a','b','c']]){
    for(const extra of [{exclude:['g','h']},{owned:['g','h']},{}]){
      const args={cards,show:'command-line',seen,...extra}
      const v=run([['d','e']],rounds,args),target=extra.exclude||extra.owned?2/3:2/5
      assert.equal(v.first.remaining,0)
      assert.equal(v.first.row,0)
      assert.equal(v.first.fullRow,null)
      for(const x of [v.first.single,v.first.afterMiss,v.any,v.complete])near(x,target)
      const plain=run([['d','e']],[{rarity:'gold'}],args)
      assert.equal(plain.first.single,null)
      assert.equal(plain.first.afterMiss,0)
    }
  }
  const opts={cards,show:'command-line'}
  const impossible=run([['a'],['d']],rounds,opts)
  assert.equal(impossible.first.row,1)
  for(const x of ['single','fullRow','afterMiss'])assert.equal(impossible.first[x],null)
  assert.throws(()=>run([['d']],rounds,{...opts,exclude:['d','e','f','g','h']}),/可用池/)
  assert.throws(()=>run([['d']],[{...rounds[0],refresh:2}],opts),/可用池/)
})
