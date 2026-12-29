'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {experience:X,D,M,draft,legacy,hud,runtime,frame,play,view,row,ashe,offers,builds}=require('./experience-fixtures.cjs')
const brief=(s,scene='main',mode='smart')=>X.brief(row(s),{scene,mode})
const empty={title:'',status:'',detail:''}
const full=(s,options)=>X.detail(row(s),options)

test('首批选人沿用预选 ID，正文与按钮不混用收藏 UID，旧档返回原来的路径',()=>{
  const unique=new Set()
  for(const b of builds){
    if(['review','invalid'].includes(b.status)){
      assert.throws(()=>play(b.id),/预选未交接/)
      assert.ok(!draft.paths(D,b.hero).rows.some(r=>r.uid===b.id))
      const s={...M.blank(),hero:b.hero}
      const r=HexBuildMatch.evaluate(b,s,HexBuildMatch.evidence(D,s),runtime.current(b.hero))
      assert.equal(r.complete,false)
      assert.match(X.detail(r),/跨版本待复核|已确认失效/)
      assert.doesNotMatch(X.detail(r),/<button/)
      continue
    }
    const s=play(b.id),r=row(s),copy=structuredClone(r)
    assert.equal(r.uid,b.id)
    const choice=draft.paths(D,s.hero).rows.find(p=>p.id===r.id)
    assert.equal(choice.name,r.name)
    assert.ok(X.brief(choice,{scene:'start'}).status)
    const html=X.detail(r,{active:true,manual:true,favorite:true,open:true})
    assert.match(html,/^<details class="pathItem xpPath tracking" name="paths" open>/)
    const actions=Array.from(html.matchAll(/data-a="([^"]+)" data-v="([^"]+)"/g))
    assert.ok(actions.every(([,action,value])=>['setPath','buildStar','buildTrack','buildCopy','buildProbability'].includes(action)&&value===r.id))
    assert.ok(actions.some(m=>m[1]==='setPath'))
    assert.match(html,/aria-pressed="true"/)
    assert.match(html,/disabled>正在关注/)
    assert.doesNotMatch(html,/核心任选|undefined|\[object Object\]/)
    assert.deepEqual(r,copy)
    unique.add(b.hero)
  }
  assert.ok(unique.size>=12)
  const old={...play('h412-thresh'),picked:['装甲冲击'],legacyBuilds:true}
  assert.deepEqual(view(old),legacy.evaluate(D,old))
  assert.equal(row(old).status,'已有核心')
  assert.deepEqual(brief(old),empty)
  assert.equal(full(old),'')
})
test('灯笼无需核心，无空核心栏。装备买入、升级、售出均依本局清单，参考装不顶替',()=>{
  let s=play('h412-lantern')
  assert.deepEqual(brief(s,'start'),{title:'灯笼接应',status:'无需核心强化',detail:'必需装备 凛冬之临'})
  assert.match(full(s),/无需核心强化/)
  assert.match(full(s),/参考备选.*振奋盔甲/)
  assert.match(full(s),/参考出装.*心之钢/)
  assert.doesNotMatch(full(s),/必需强化|核心任选|buildProbability/)
  for(const [i,item] of ['振奋盔甲','凛冬之临','末日寒冬',''].entries()){
    s=M.live(frame(s.hero,item?[item]:[],101+i),s)
    const good=i===1||i===2
    assert.equal(row(s).complete,good)
    assert.equal(brief(s).status,good?'条件已满足':'缺 凛冬之临')
    if(i===2)assert.match(full(s),/凛冬之临<small>末日寒冬/)
  }
})
test('单核心可替与独立附加组分别展示，先拿两张任选仍缺王冠',()=>{
  const one=play('h16-wish',{picked:['终极循环往复']})
  assert.match(brief(one,'start').status,/终极刷新（可替为终极循环往复）/)
  assert.match(full(one),/核心可替.*终极刷新 或 终极循环往复/)
  const s=play('h16-crown-wish',{picked:['尤里卡','纯粹主义者 - 术师'],items:['月石再生器']})
  assert.match(brief(s,'start').status,/必需 王冠之重 ＋ 任选其一\n纯粹主义者 - 术师 或 尤里卡/)
  assert.match(brief(s).status,/缺 王冠之重/)
  assert.match(full(s),/必需强化.*王冠之重.*另选其一/)
  s.picked=['王冠之重']
  assert.match(brief(s).status,/缺 纯粹主义者 - 术师 或 尤里卡/)
  s.picked.push('尤里卡')
  assert.equal(row(s).complete,false)
  assert.match(brief(s).status,/基础已满足 · 待核/)
  s.buildInputs={'h16-crown-wish':{check0:true}}
  assert.equal(row(s).complete,true)
  s.picked.push('回归基本功')
  assert.match(brief(s,'battle').status,/冲突.*回归基本功/)
  assert.match(full(s),/data-state="conflict"/)
  assert.equal(row(s).complete,false)
})
test('三、四列候选不占进度，不移动评分。确认、撤销、推断、计分板核对共用一份状态',()=>{
  for(const count of [3,4]){
    const {s,names,result,data}=offers(count)
    assert.deepEqual(data.cards.map(c=>c.name),names)
    assert.deepEqual(data.cards.map(c=>c.value),names.map(name=>result.cards.find(c=>c.name===name)?.grade||'—'))
    assert.match(brief(s).detail,/本轮候选.*装甲冲击/)
    assert.match(brief(s).status,/缺 装甲冲击/)
    assert.match(full(s),/本轮候选/)
    assert.deepEqual(Engine.analyze(D,{...s,pathId:''}),result)
    M.pick(s,'装甲冲击',result)
    assert.match(brief(s).status,/基础已满足 · 待核/)
    assert.match(brief(s).detail,/待核对 · 「已确认/)
    assert.ok(M.undoPick(s))
    assert.deepEqual(s.candidates,names)
    assert.match(brief(s).status,/缺 装甲冲击/)
  }
  const {s,result}=offers(3)
  M.pick(s,'装甲冲击',result)
  s.rounds[0].inferred=true
  assert.match(brief(s).status,/核心待核对/)
  assert.match(brief(s).detail,/推断待确认/)
  assert.match(hud.receipt(s,view(s),'推断已选 · 装甲冲击').detail,/待核对/)
  M.mergeOwned(s,['装甲冲击'])
  s.buildInputs={'h412-thresh':{check0:false}}
  assert.match(brief(s).status,/未满足 · 「已确认/)
  s.buildInputs['h412-thresh'].check0=true
  assert.equal(brief(s).status,'条件已满足')
  M.removePick(s,'装甲冲击')
  assert.deepEqual(s.picked,[])
  assert.deepEqual(s.rounds,[])
  assert.match(brief(s).status,/缺 装甲冲击/)
})
test('艾希基础满足与双向各差 42 秒同时可读，未知、临界和理论达标相互独立',()=>{
  const s=ashe()
  for(const scene of ['main','battle','dead','inspect','review']){
    assert.match(brief(s,scene).status,/基础已满足 · R 差 42 秒、E 差 42 秒/)
  }
  assert.match(full(s),/必需试算.*双向返还.*差 42 秒/)
  assert.match(full(s),/每层 60 秒.*施放间隔/)
  assert.match(brief(s,'dead').detail,/分走返还/)
  const missing=ashe()
  delete missing.buildInputs['h22-ashe'].hasteR
  assert.match(brief(missing).status,/基础已满足 · 数值待核对/)
  assert.match(full(missing),/待填 R 总有效急速/)
  assert.doesNotMatch(brief(missing).status,/差 0|理论达标/)
  assert.match(brief(ashe(233,234)).status,/E 差/)
  const theoretical=ashe(234,234)
  assert.equal(brief(theoretical).status,'理论达标')
  assert.match(full(theoretical),/不保证循环/)
  assert.match(brief(theoretical).detail,/实战效果待核对/)
  // 展示层遵循传入结果，不读取底层数值补算。
  const r=row(s)
  assert.equal(X.brief({...r,status:'主控结论',metrics:[],hits:[]}).status,'基础已满足 · 主控结论')
})
test('战斗与阵亡按偏好分开，复活撤回详情，复盘不提供写按钮，新局不沿用',()=>{
  const s=ashe(),archive=JSON.parse(JSON.stringify(s))
  assert.deepEqual(brief(s,'battle','minimal'),empty)
  assert.deepEqual(brief(s,'dead','minimal'),empty)
  assert.deepEqual(brief(ashe(234,234),'battle'),empty)
  assert.equal(brief(ashe(234,234),'battle','always').status,'理论达标')
  assert.ok(brief(s,'inspect','minimal').detail)
  for(const [i,dead] of [true,false,undefined].entries()){
    const next=M.live({...frame(s.hero,s.items,101+i),isDead:dead},s)
    const ctx=hud.build(next,Engine.analyze(D,next),view(next))
    assert.equal(ctx.dead,dead===true)
    assert.equal(!!brief(next,ctx.dead?'dead':'battle').detail,dead===true)
  }
  const next=M.live(frame(s.hero,[],1),s)
  assert.ok(!next.pathId&&!next.buildInputs)
  assert.match(brief(archive,'review').status,/42 秒/)
  assert.doesNotMatch(full(archive,{readOnly:true}),/<button|data-a=/)
})
test('无数据和异常文本不能创建操作、远端资源或错误的达标信号',()=>{
  assert.equal(X.detail(null),'')
  assert.deepEqual(X.brief(undefined),empty)
  assert.deepEqual(X.brief({flow:true}),{title:'未命名流派',status:'条件待核对',detail:''})
  assert.doesNotMatch(X.detail({flow:true}),/无需核心|data-a=/)
  const bad='"><img src=x onerror="bad">&\''
  const v={...row(ashe()),name:bad,id:bad,hero:bad,risk:bad,sources:[{title:bad,url:'javascript:bad'}],
    offered:[bad],inferred:[bad],metrics:[{label:bad,text:bad,note:bad}],checks:[{kind:bad,name:bad,state:bad,detail:bad}]}
  const html=X.detail(v)
  assert.doesNotMatch(html,/<img|javascript:|data-state=""><|data-v=""></)
  assert.match(html,/&lt;img/)
  assert.match(html,/data-state="unknown"/)
  assert.equal(X.brief(v).title,bad)
  const long={...row(ashe()),name:'个人流派'.repeat(7),risk:'字'.repeat(120)}
  assert.match(X.brief(long,{scene:'battle'}).title,/…$/)
  assert.match(X.brief(long,{scene:'battle'}).status,/42 秒/)
  assert.equal(X.brief(long,{scene:'inspect'}).detail,'完整条件见主窗')
  assert.equal(X.brief(long).detail,long.risk)
  const group={...long,status:'缺 '+'必需卡名'.repeat(16)}
  assert.equal(X.brief(group,{scene:'battle'}).status,group.summary)
})
