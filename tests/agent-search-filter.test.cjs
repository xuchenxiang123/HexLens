'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const B=require('../app/build-match.js'),schema=require('../app/build-schema.js')
const library=require('../app/agent-library.js'),catalog=require('../app/experience-catalog.js')
const {filter}=require('../app/agent-search.js')

// 冻结测试副本，既能发现写回，又不改变加载器或其他用例拿到的原包。
function freeze(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))freeze(child)
    Object.freeze(value)
  }
  return value
}
const pack=freeze(structuredClone(require('../app/build-data.js'))),rows=pack.builds
const row=id=>rows.find(r=>r.id===id),ids=rs=>rs.map(r=>r.id)
const search=(text,source=rows)=>ids(filter(pack,source,text))
const home=row('h22-ashe'),volley=row('h22-volley'),onhit=row('h22-onhit')
function personal(fields){
  return freeze(schema.personal({hero:'艾希',name:'箭雨与回声',...fields},pack,
    {id:'u-search',patch:pack.patch}).row)
}

test('英雄、玩法、强化与装备在同一行求交，兼容大小写、全角和中英文分隔符',()=>{
  for(const text of ['艾希 居家办公','寒冰 大法师 残疫','Ashe 大法师',' 残疫，ＡｓＨｅ　大法师 ',
    'hanbing,大法师、残疫','寒冰射手  大法师消耗','２２,居家,公理圆弧','艾希 大法师 艾希']){
    assert.deepEqual(search(text),[home.id],text)
  }
  for(const text of ['寒冰 大法师 双刀流','艾希 大法师 视界专注','寒冰 烬','Ashe 大法师 未知玩法']){
    assert.deepEqual(search(text),[],text)
  }
  assert.deepEqual(search('寒冰 残疫'),[volley.id,home.id])
  const positive=rows.map(r=>({...r,conflicts:[]}))
  for(const text of ['居家办公','居家','大法','循环往复','视界专注','The Fast','平 A 提莫','交替攒 S 转大']){
    assert.deepEqual(search(text),ids(B.query(positive,{text})),text)
  }
  assert.ok(row('h13-basic').conflicts.includes('终极循环往复'))
  assert.ok(!search('循环往复').includes('h13-basic'))
})

test('不扩大主控筛选，不改变顺序、引用或重复次数，不从包中补回结果',()=>{
  const source=Object.freeze([onhit,home,volley,home])
  for(const text of ['',undefined,'　 '])assert.equal(filter(pack,source,text),source)
  const hits=filter(pack,source,'寒冰 残疫')
  assert.equal(hits.length,3)
  assert.equal(hits[0],home)
  assert.equal(hits[1],volley)
  assert.equal(hits[2],home)
  const stars=B.query(source,{tag:'我的收藏',favorites:[volley.id]})
  assert.deepEqual(search('Ashe 大法师',stars),[])
  assert.deepEqual(search('艾希',stars),[volley.id])
  const byTag=B.query(source,{tag:'英雄特色'}).filter(r=>r.status==='community')
  assert.deepEqual(search('艾希',byTag),[home.id,home.id])
  assert.deepEqual(search('寒冰',[]),[])
})

test('歧义在完整英雄词表上判断，单英雄结果集也不猜简称，精确名优先',()=>{
  const jax=rows.filter(r=>r.hero==='贾克斯')
  assert.ok(jax.length)
  assert.deepEqual(search('JＫＳ',jax),[])
  assert.deepEqual(search('贾克斯 jks'),[])
  assert.deepEqual(search('武器',jax),ids(jax))
  const alias=personal({aliases:['jks','武器大师','寒冰箭']})
  assert.deepEqual(search('jks',[alias]),[])
  assert.deepEqual(search('武器大师',[alias]),[])
  assert.deepEqual(search('寒冰箭',[alias]),[alias.id])
  assert.deepEqual(search('Teemo 平 A 提莫'),['h17-marksmage'])
  assert.deepEqual(search('A 平 A 提莫'),[])
  assert.deepEqual(search('交替攒 S 转大 S'),[])
})

test('带空格和标点的完整名称优先，不把散落在两个字段的词拼成一张卡',()=>{
  const phrase='鼓声暴起 低音轰鸣'
  const split=personal({name:'鼓声暴起',aliases:['低音轰鸣','回声']})
  assert.deepEqual(search(phrase,[split]),[])
  assert.deepEqual(search('艾希 '+phrase,[split]),[])
  assert.deepEqual(search('低音轰鸣回声',[split]),[])
  for(const text of [phrase,'纯粹主义者 - 术师']){
    const positive=rows.filter(r=>B.allCards({...B.effective(r),conflicts:[]}).includes(text))
    assert.ok(positive.length)
    assert.deepEqual(search(text),ids(positive))
    assert.ok(search(positive[0].hero+' '+text).includes(positive[0].id))
  }
  assert.deepEqual(search('艾希 纯粹主义者 - 术师'),[])
  assert.deepEqual(search('寒冰 回归基本功'),[])
  assert.deepEqual(search('回归基本功'),ids(rows.filter(r=>B.allCards({...B.effective(r),conflicts:[]}).includes('回归基本功'))))
})

test('个人玩法按有效必需、任选、搭配、参考顺序和替换装备检索，不沿用上一修订',()=>{
  const declared={aliases:['回声计划','冰箭🏹👩‍💻'],core:['大法师'],alt:['灵巧'],anyOf:[['双刀流','火上浇油']],
    side:['没法力，没问题'],conflicts:['回归基本功'],gear:['残疫'],gearChoices:[{item:'残疫',any:['海克斯镜片 C44']}],
    swap:['公理圆弧'],order:['帝国指令'],slots:['E','R']}
  const required=personal({...declared,calculators:[{kind:'archmage',goal:'mutual'}]})
  const optional=personal({...declared,calculators:[{kind:'archmage'}]})
  for(const text of ['冰箭🏹👩‍💻','寒冰 回声计划 大法师 残疫','艾希 双刀流 公理圆弧','艾希 火上浇油 帝国指令',
    'Ashe 没法力,没问题 海克斯镜片 ｃ４４']){
    assert.equal(filter(pack,[required],text)[0],required,text)
  }
  assert.equal(filter(pack,[optional],'艾希 灵巧')[0],optional)
  assert.deepEqual(search('艾希 灵巧',[required]),[])
  assert.deepEqual(search('灵巧',[required]),[])
  assert.deepEqual(search('回归基本功',[required]),[])
  assert.equal(catalog.model({rows:[required]}).rows[0].sample.title,'个人记录')
})

test('只读调用方传入的待核记录，移除后不会回补或解除隔离',()=>{
  const pending=rows.filter(r=>r.status==='review')
  assert.ok(pending.length)
  const active=rows.filter(r=>!['review','invalid'].includes(r.status))
  for(const candidate of [...pending,{...pending[0],status:'invalid'}]){
    const q=candidate.hero+' '+candidate.name
    assert.ok(!search(q,active).includes(candidate.id))
    const matches=filter(pack,[candidate],q)
    assert.equal(matches[0],candidate)
    const view=catalog.model({rows:matches,activeId:candidate.id}).rows[0]
    assert.equal(view.readOnly,true)
    assert.equal(view.current,false)
  }
})

test('不读取资料、笔记、冲突、路径状态或未提供的字段，不用 ID 或标题补全条件',()=>{
  const forbidden=()=>assert.fail('越过局外查询字段')
  const source={base:pack.base,get builds(){return forbidden()},get sources(){return forbidden()}}
  const narrow={hero:'艾希',name:'残疫和大法师',side:['循环往复']}
  for(const key of ['summary','mechanism','skill','play','need','risk','note','sources','url','conflicts','sample','history','fit']){
    Object.defineProperty(narrow,key,{enumerable:true,get:forbidden})
  }
  Object.freeze(narrow)
  assert.equal(filter(source,[narrow],'Ashe 循环往复')[0],narrow)
  for(const q of ['艾希 大法师','艾希 残疫','艾希 未知词'])assert.deepEqual(filter(source,[narrow],q),[])
  assert.deepEqual(search('寒冰 大法师',[{heroId:22,core:['大法师']}]),[])
  assert.deepEqual(search('艾希 大法师',[null,{hero:'艾希',anyOf:[null],calculators:[null],gearChoices:[null]}]),[])
})

test('无效输入不执行、不回退全库，不截断后误命中',()=>{
  for(const text of [null,[],22,{},'，、,','\u0000','艾希\n','艾希\u200b','艾希\u202e','\ufeff','\ud800','.*','__proto__',
    '艾希'+' '.repeat(95),'ﷺ'.repeat(10)])assert.deepEqual(search(text),[])
  assert.deepEqual(filter(pack,null,'艾希'),[])
  assert.deepEqual(filter(null,rows,'艾希'),[])
  assert.deepEqual(search('艾希'+' '.repeat(94)),search('艾希'))
})

test('浏览器脚本与 CommonJS 共用接口，离线无 DOM、存储或请求能力也能运行',()=>{
  const context=vm.createContext({})
  for(const name of ['build-match','agent-search']){
    vm.runInContext(fs.readFileSync(require.resolve('../app/'+name+'.js'),'utf8'),context)
  }
  for(const text of ['','Ashe 大法师','寒冰、大法师、残疫','jks','纯粹主义者 - 术师']){
    const hits=context.HexAgentSearch.filter(pack,rows,text)
    assert.deepEqual(Array.from(hits,r=>r.id),search(text))
    assert.ok(hits.every(r=>rows.includes(r)))
  }
})

test('全部 173 位英雄的名称、称号、英文、编号和别名沿用本地词表，歧义不命中',()=>{
  assert.equal(pack.base.heroes.length,173)
  const words=new Set(pack.base.heroes.flatMap(h=>[h.name,h.title,h.en,String(h.id),...h.aliases])
    .map(t=>t.trim().normalize('NFKC').toLowerCase()))
  for(const text of words){
    const hero=library.hero(pack,text)
    assert.deepEqual(search(text),hero?ids(rows.filter(r=>r.hero===hero)):[],text)
  }
})

test('每个玩法名及别名均可随英雄检索，同一行全部正向引用可查，冲突不命中',()=>{
  for(const h of pack.base.heroes){
    const mine=rows.filter(r=>r.hero===h.name)
    assert.ok(mine.length,h.name)
    for(const r of mine){
      for(const name of [r.name,...r.aliases]){
        assert.ok(search(name,mine).includes(r.id),r.id+' '+name)
        assert.ok(search(h.name+' '+name,mine).includes(r.id),r.id+' '+h.name+' '+name)
      }
      const available=new Set([...B.allCards({...B.effective(r),conflicts:[]}),...B.allItems(r)])
      const text=[r.hero,...available].join(' ')
      assert.ok(search(text,mine).includes(r.id),r.id+' '+text)
      for(const conflict of r.conflicts)if(!available.has(conflict)){
        assert.deepEqual(search(r.hero+' '+conflict,[r]),[],r.id+' '+conflict)
      }
    }
  }
})

test('全词表的强化和装备单词保留原来字段内的子串匹配，排除冲突',()=>{
  const positive=rows.map(r=>({...r,conflicts:[]}))
  for(const text of new Set([...pack.base.cards,...pack.base.items].map(entry=>entry.name))){
    assert.deepEqual(search(text),ids(B.query(positive,{text})),text)
  }
})
