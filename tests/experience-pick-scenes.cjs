'use strict'
// electron tests/experience-pick-scenes.cjs <独立输出目录>
// 真实的选人视图与求值器，宿主授权和客户端切换以合成输入替代。完整入口另由 build-automatic-smoke 覆盖。
const assert=require('node:assert/strict')
const fs=require('node:fs')
const open=require('./experience-browser.cjs')
function mount(){
  const $=id=>document.getElementById(id),q=sel=>document.querySelector(sel)
  const all=(sel,el=document)=>Array.from(el.querySelectorAll(sel))
  const eq=(ok,why)=>{
    if(ok)return
    window.pickIssue=innerWidth+'×'+innerHeight+'@'+devicePixelRatio+' '+why
    throw Error(window.pickIssue)
  }
  $('dialog').close()
  // 原主窗实例保留隐藏的旧节点。测试实例在相同位置接管等尺寸的新节点，避免重复响应宽窗事件。
  const panel=$('draft').cloneNode(false)
  $('draft').replaceWith(panel)
  const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const icon=()=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3 21 12 12 21 3 12Z"/></svg>'
  const rate=x=>Number.isFinite(x)?x.toFixed(1)+'%':'—'
  const btn=(a,body,cls='',v='',title='')=>'<button data-a="'+a+'" data-v="'+esc(v)+'" class="'+cls+'" title="'+
    esc(title)+'" aria-label="'+esc(title)+'">'+body+'</button>'
  const bands={all:'全体',low:'娱乐',mid:'中分',high:'前 5%'}
  const forbidden=()=>{throw Error('意外调用设备、弹窗或手动开局')}
  eq(!window.lens,'离屏环境必须不含预载')
  window.lens={draft:forbidden}
  let full=true,read=true,client={state:'off'},saved=null,round=0
  const actions=[]
  const ui=HexDraftUI.create({$,btn,esc,rate,icon,bands,notify:forbidden,manual:forbidden,request:forbidden,
    fail:forbidden,connect:()=>actions.push('source'),choice:()=>saved,plan:v=>{saved=v},
    follow:()=>client,reading:()=>read,journey:()=>full})
  function change(next){
    const previous=client
    client=next
    if(!HexDraft.belongs(saved,next))saved=null
    if(!ui.visible())ui.open('all',true)
    else ui.clientChanged(previous)
  }
  function enter(hero,newRound=true){
    if(newRound)round++
    change({state:'select',round,hero})
  }
  function mode(on,reading){full=on;read=reading;ui.refresh()}
  panel.addEventListener('click',e=>{
    e.stopPropagation()
    const b=e.target.closest('button')
    if(!b)return
    const {a,v}=b.dataset
    actions.push([a,v].filter(Boolean).join('/'))
    if(a==='draftUnfollow'){mode(false,false);change({state:'off'});return}
    ui.action(a,v)
  })
  const find=(a,v)=>all('[data-a="'+a+'"]',panel).find(b=>v===undefined||b.dataset.v===v)
  const button=id=>find('draftChoose',id)
  const rect=el=>el.getBoundingClientRect()
  function visible(el){
    const b=rect(el),list=$('draftList'),p=rect(list)
    return b.width>0&&b.height>0&&b.top>=p.top-0.5&&b.bottom<=p.bottom+0.5
  }
  function reachable(b){
    if(!b)return false
    const r=rect(b)
    return r.width>0&&r.height>=24&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===b
  }
  function click(b){
    if(!reachable(b))b.scrollIntoView({block:'nearest'})
    eq(reachable(b),'按钮无法直接点击 '+b.dataset.a+'/'+b.dataset.v)
    b.click()
  }
  function valid(name){
    eq(panel.classList.contains('xpPick')&&q('.pkHero h2')?.textContent===name,name+' 本人英雄')
    eq(q('#draftSignal[role=status] .pkAnnounce')?.textContent==='当前英雄 · '+name,name+' 读屏未跟随')
    eq(reachable(find('draftUnfollow'))&&reachable(find('draftList'))&&reachable(find('draftConnect')),name+' 停止、查询或来源')
    eq($('draftPlan').innerText.includes('26.24 常规海斗'),name+' 版本范围')
    eq(!q('#draft input:not(#draftQuery),#draft img,#draft script,#draft [onclick],#draft [onerror],#draft form,#draft a'),name+' 新增动作或注入')
    const list=$('draftList')
    for(const el of [panel,list,$('draftSignal'),$('draftPlan'),...all('.pkHero,.pkPath,.pkHead,.pkNeeds,.pkTerm,.pkProof,.pkHow,.pkLegacy,.planned',panel)]){
      if(el.clientWidth&&el.scrollWidth>el.clientWidth+1)eq(false,name+' 横向溢出 '+(el.id||el.className))
    }
    for(const cell of all('.pkPath',panel)){
      const b=rect(cell.querySelector('button')),title=rect(cell.querySelector('.pkHead')),text=rect(cell.querySelector('.pkNeeds'))
      eq(b.left>=title.right-1&&b.bottom<=text.top+1,name+' 选用键遮字')
      eq(parseFloat(getComputedStyle(cell.querySelector('.pkTerm')).fontSize)>=12,name+' 字号过小')
    }
  }
  const pack=HEX_LIBRARY
  function personal(count){
    const rows=[]
    for(let i=0;i<count;i++){
      const name=i===0?'个人辅助路线甲乙丙丁戊己庚辛壬癸一二三四五六七八九十备选':i===1?'W'.repeat(28):'个人改选 '+i
      const raw={name,hero:'艾希',core:['大法师'],anyOf:[['终极刷新','装甲冲击']],
        gear:['残疫','帝国指令'],gearChoices:[{item:'残疫',any:['破败王者之刃']}],
        summary:'测试个人选择',risk:'有条件才采用'}
      rows.push(HexBuildSchema.personal(raw,pack,{id:'u-pick-'+i,patch:pack.patch,revision:2}).row)
    }
    HexBuilds.use(pack,rows)
  }
  const rows=()=>all('.pkPath',panel)
  function sweep(){
    const results=[]
    const board=HexDraft.standings(HEX_DATA,'all')
    const before=actions.length
    for(const {name} of pack.base.heroes){
      enter(name)
      valid(name)
      const view=HexDraft.paths(HEX_DATA,name),current=view.rows.filter(r=>r.flow),old=view.rows.filter(r=>!r.flow)
      const stat=board.rows.find(r=>r.hero.name===name)
      const hero=q('.pkHero').innerText
      eq(hero.includes(rate(stat.rate))&&hero.includes(stat.rank?'#'+stat.rank:'—')&&hero.includes('历史胜率'),name+' 统计')
      eq(!saved&&!q('.draftPath.picked')&&!q('.pkLegacy[open]')&&!$('draftList').scrollTop,name+' 残留')
      const ids=all('.draftPath button',panel).map(b=>b.dataset.v)
      eq(JSON.stringify(ids)===JSON.stringify(view.rows.map(r=>r.id)),name+' 行顺序或标识')
      eq(rows().length===current.length&&all('.pkLegacy .draftPath').length===old.length,name+' 分组')
      const screen={hero:name,full:[],scroll:[],legacy:old.length,oldEntry:!!old.length&&visible(q('.pkLegacy>summary'))}
      for(const [i,cell] of rows().entries()){
        const r=current[i],b=cell.querySelector('button'),text=cell.querySelector('.pkNeeds').innerText
        eq(cell.querySelector('b').textContent===r.name&&cell.querySelector('.pkProof').innerText,name+' 名称与依据')
        for(const c of r.checks){
          const area=c.kind==='check'?cell.textContent:text
          eq(area.includes(c.name),name+' 条件 '+c.name)
        }
        eq(!text.includes('核心任选')&&!text.includes('已购'),name+' 旧版语义')
        if(visible(cell)){
          eq(reachable(b),name+' 可见但选不到 '+r.id)
          screen.full.push(r.id)
        }else screen.scroll.push(r.id)
      }
      results.push(screen)
    }
    eq(actions.length===before,'单纯切换英雄产生额外助手动作')
    return results
  }
  function choose(){
    const results=[]
    for(const {name} of pack.base.heroes){
      enter(name)
      const view=HexDraft.paths(HEX_DATA,name)
      for(const r of view.rows.filter(r=>r.flow)){
        const prior=actions.length
        click(button(r.id))
        eq(actions.length===prior+1&&actions.at(-1)==='draftChoose/'+r.id,name+' 选择次数')
        eq(saved?.hero===name&&saved.pathId===r.id&&saved.uid===r.uid&&saved.round===round&&
          saved.revision===r.revision&&saved.version===view.version&&saved.edition===HexPaths.edition,name+' 选错行')
        eq(q('.draftPath.picked button')===button(r.id)&&document.activeElement===button(r.id)&&
          reachable(button(r.id))&&reachable(find('draftClear')),name+' 已选、焦点或撤销入口')
        const state={...Match.blank(),hero:name,source:'本机对局',mode:'KIWI'}
        const carry=HexDraft.handoff(HEX_DATA,saved,state,{state:'playing',round})
        eq(carry.pathId===r.id&&carry.edition===HexPaths.edition,name+' 交接错位')
        const full=rows().filter(visible)
        results.push({hero:name,selected:r.id,all:rows().length,full:full.length,
          scrollTop:$('draftList').scrollTop,selectedFull:visible(q('.pkPath.picked'))})
      }
    }
    return results
  }
  window.pickTest={ui,enter,change,mode,find,button,click,valid,visible,reachable,personal,rows,sweep,choose,
    actions,eq,selected:()=>saved,follow:()=>client}
}

function changes(){
  const T=pickTest,{eq,click,enter,find,button,selected,follow,ui}=T
  const q=s=>document.querySelector(s)
  const first=()=>q('.pkPath summary')
  const chosen=()=>q('.draftPath.picked button')?.dataset.v
  const back=()=>q('#draftSignal [data-a=draftHero]')
  const selectedId=()=>selected()?.pathId
  T.personal(0)
  T.mode(true,true)
  enter('锤石')
  const start=T.actions.length
  click(button('thresh'))
  click(button('h412-lantern'))
  eq(selectedId()==='h412-lantern'&&chosen()===selectedId(),'改选锤石灯笼')
  eq(T.actions.slice(start).join(',')==='draftChoose/thresh,draftChoose/h412-lantern','只允许两次选用')
  const state={...Match.blank(),hero:'锤石',mode:'KIWI',source:'本机对局'}
  const carry=HexDraft.handoff(HEX_DATA,selected(),state,{state:'playing',round:follow().round})
  eq(carry.pathId===selectedId()&&carry.edition===HexPaths.edition,'进局交接丢失')
  const at=document.activeElement
  enter('锤石',false)
  eq(document.activeElement===at&&at===button('h412-lantern'),'相同客户端状态丢焦点')
  ui.refresh()
  eq(document.activeElement===button('h412-lantern'),'刷新丢焦点')
  click(button('h412-lantern'))
  eq(!chosen()&&!selected(),'再次点已选应取消')
  click(button('thresh'))
  enter('艾希',false)
  eq(!selected()&&!chosen()&&!q('#draftPlan .planned'),'换英雄串选')
  eq(!document.activeElement.closest('.draftPath'),'换英雄后回车可能误选')
  click(button('ashe'))
  eq(selectedId()==='ashe'&&selected().uid==='h22-ashe','兼容入口与 UID 混淆')
  first().click()
  eq(q('.pkPath details').open,'展开失败')
  enter('艾希')
  eq(!selected()&&!chosen()&&!q('#draftList details[open]'),'同英雄重排残留')
  click(button('ashe'))
  enter('',false)
  eq(!q('.xpPick,.draftSummary')&&!selected()&&T.reachable(find('draftFallback')),'失去英雄仍展示旧判断')
  enter('艾希',false)
  eq(!chosen()&&!selected(),'恢复英雄擅自沿用')
  click(find('draftList'))
  eq(!q('.xpPick')&&document.activeElement===q('#draftQuery')&&back(),'查询与返回')
  click(find('draftBand','high'))
  click(find('draftPin','锤石'))
  click(find('draftHero','锤石'))
  eq(!q('.xpPick')&&q('.draftSummary h2').textContent==='锤石'&&back(),'手查其他英雄被当作本人')
  click(back())
  T.valid('艾希')
  eq(q('.pkHero').textContent.includes('前 5%'),'切分段未保留')
  const legacy=q('.pkLegacy')
  eq(!legacy.open&&legacy.querySelector('summary').innerText.includes('旧版参考'),'旧版未分组')
  legacy.querySelector('summary').click()
  const old=q('.pkLegacy .draftPath button').dataset.v
  q('.pkLegacy .draftPath summary').click()
  eq(q('.pkLegacy .draftPath').innerText.includes('核心任选'),'旧版误用硬性条件')
  click(button(old))
  eq(chosen()===old&&!selected().uid&&selected().edition===HexPaths.edition,'旧版预选错误')
  eq(q('.pkLegacy').open&&q('.pkLegacy .draftPath details').open,'选用后展开状态丢失')
  eq(HexDraft.handoff(HEX_DATA,selected(),{...state,hero:'艾希'},{state:'playing',round:follow().round}).pathId===old,'旧版无法交接')
  q('.pkLegacy').open=false
  click(q('#draftPlan .planned'))
  eq(q('.pkLegacy').open&&T.reachable(button(old)),'底部预选名找不到已选旧版路线')
  q('.pkLegacy').open=false
  click(find('draftClear'))
  eq(!selected()&&!chosen()&&document.activeElement===q('.pkLegacy>summary'),'旧版取消后焦点丢失')
  enter('艾希')
  click(button('ashe'))
  click(find('draftClear'))
  eq(!selected()&&!chosen()&&document.activeElement===button('ashe').parentElement.querySelector('summary'),'取消后回车可能再选')
  T.mode(false,true)
  eq(!q('.xpPick')&&q('.draftSummary h2').textContent==='艾希'&&button('ashe').innerText==='确认预选','仅跟随不应走全程')
  T.mode(true,false)
  eq(!q('.xpPick'),'读取授权未完成')
  T.mode(true,true)
  T.valid('艾希')
  click(find('draftConnect'))
  eq(T.actions.at(-1)==='source','来源入口')
  click(button('ashe'))
  click(find('draftUnfollow'))
  eq(!q('.xpPick,.draftSummary')&&!selected()&&T.reachable(find('draftRequest')),'停止后未回退')
  ui.action('draftHero','艾希')
  eq(!q('.xpPick')&&button('ashe').innerText==='预选','无授权手动模式')
  ui.close()
  T.mode(true,true)
  enter('艾希')
  eq(!chosen()&&!selected(),'同名新局串用')
  // 断开时不把尚未抬起的鼠标操作转给新英雄，非活动窗口的重绘也不找回焦点。
  const previous=button('ashe')
  previous.focus()
  Object.defineProperty(document,'hasFocus',{value:()=>false,configurable:true})
  try{ui.refresh()}finally{delete document.hasFocus}
  eq(!document.activeElement.matches('[data-a=draftChoose]'),'失焦被抢回')
  const pressed=button('ashe')
  pressed.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))
  enter('锤石',false)
  pressed.click()
  eq(!pressed.isConnected&&!selected()&&!chosen(),'旧按钮脱离后误选')
  const pack=HEX_LIBRARY
  HexBuilds.use({...pack,builds:pack.builds.filter(r=>r.hero!=='艾希')},[])
  enter('艾希')
  eq(!q('.pkPath')&&q('.pkRoutes .empty')&&q('.pkLegacy')&&!selected(),'无本版时不能把旧版当作本版')
  // 人工损坏的显示值只用于验证转义，不修改实际资料和持久化记录。
  const bad='<img src=x onerror=alert(1)>'
  const source=pack.builds.find(r=>r.id==='h22-ashe')
  HexBuilds.use(pack,[{...source,id:'u-risk',legacyId:'',status:'custom',name:bad,summary:bad,risk:bad}])
  enter('艾希')
  T.valid('艾希')
  eq(q('.pkPersonal b').textContent===bad&&!q('.pkPersonal img'),'名称不能解释成 HTML')
  T.personal(0)
  enter('艾希')
  return {flow:['draftChoose/thresh','draftChoose/h412-lantern'],carry:carry.pathId,old}
}

function custom(count){
  const T=pickTest,{click,button,eq}=T
  T.personal(count)
  T.enter('艾希')
  T.valid('艾希')
  const q=s=>document.querySelector(s)
  const id='u-pick-'+(count-1)
  const full=T.rows().filter(T.visible).length
  const initial=T.visible(button(id).closest('.pkPath'))
  if(count===1&&T.rows().length<=4)eq(initial&&full===T.rows().length,'长名个人行应能和三条内置玩法直接比较')
  eq(q('.pkTitle b').innerText==='个人 · '+count&&q('.pkPersonal .pkProof').innerText==='个人流派','个人路线未区分')
  eq(q('.pkPersonal .pkNeeds').innerText.includes('（残疫 或 破败王者之刃）、帝国指令'),'可替装备不清楚')
  const from=T.actions.length
  click(button(id))
  T.valid('艾希')
  const row=q('.pkPath.picked')
  eq(T.selected().revision===2&&T.selected().uid===id&&T.actions.length===from+1,'个人选用标识或次数')
  eq(row.querySelector('b').textContent===T.selected().name&&q('#draftPlan .planned').innerText.includes(T.selected().name),'个人长名不全')
  eq(T.visible(row)&&T.reachable(button(id))&&T.reachable(T.find('draftClear')),'个人选中行或按钮被遮挡')
  const result={count,initial,full,all:T.rows().length,selectedFull:T.visible(row)}
  click(button('ashe'))
  eq(T.selected().pathId==='ashe'&&T.reachable(button('ashe')),'改回本版')
  click(T.find('draftClear'))
  T.personal(0)
  return result
}

async function keyboard(run,key){
  await run(()=>{
    const T=pickTest
    T.personal(0)
    T.enter('艾希')
    T.find('draftUnfollow').focus()
  })
  const current=()=>run(()=>{
    const target=document.activeElement
    return {tag:target.localName,open:!!document.querySelector('.pkPath details[open]'),
      id:target.dataset.v||'',choice:pickTest.selected()?.pathId||'',key:target.dataset.a||''}
  })
  await key('Tab')
  assert.equal((await current()).tag,'summary')
  await key('Enter')
  assert.equal((await current()).open,true)
  await key('Space')
  assert.equal((await current()).open,false)
  await key('Tab')
  const target=await current()
  assert.equal(target.key,'draftChoose')
  assert.equal(target.choice,'')
  await key('Enter')
  const selected=await current()
  assert.equal(selected.choice,target.id)
  assert.equal(selected.id,target.id)
  await key('Tab',true)
  assert.equal((await current()).tag,'summary')
  await key('Tab')
  await key('Space')
  assert.equal((await current()).choice,'')
  const change=await run(()=>{
    const T=pickTest
    const active=document.activeElement
    T.enter('锤石',false)
    return !active.isConnected&&!document.activeElement.matches('[data-a=draftChoose]')&&!T.selected()
  })
  assert.ok(change)
  await key('Enter')
  assert.ok(!(await current()).choice)
  return {enter:target.id,cancel:true,change}
}

const linked=fs.readFileSync(require.resolve('../app/index.html'),'utf8').includes('experience-pick.css')
assert.ok(linked,'选人流派样式必须从正式页面加载')
open('选人流派',[],async({run:invoke,resize,key,capture,sizes,densities})=>{
  // Electron 跨进程抛错时可能只返回通用错误，附上离屏检查的断言和尺寸。
  async function run(fn,...args){
    try{return await invoke(fn,...args)}
    catch(error){
      const why=await invoke(()=>window.pickIssue)
      if(why)throw new Error(why,{cause:error})
      throw error
    }
  }
  await run(mount)
  const reports=[]
  async function exercise(width,height,dpr,edge){
    const name=width+'×'+height+'@'+dpr
    await resize(width,height,dpr)
    const log=(kind,result)=>reports.push({width,height,dpr,edge,kind,...result})
    await run(()=>pickTest.personal(0))
    const initial=await run(()=>pickTest.sweep())
    const selected=await run(()=>pickTest.choose())
    for(const row of initial){
      assert.ok(row.full.length||!row.scroll.length,name+' 首个玩法不可见 '+row.hero)
      if(row.scroll.length)assert.ok(row.full.length+row.scroll.length>3,name+' 三条内应首屏可比 '+row.hero)
      log('hero',row)
    }
    for(const row of selected){
      assert.ok(row.selectedFull,name+' 已选条件被遮挡 '+row.selected)
      if(row.all<=3)assert.equal(row.full,row.all,name+' 选后可改选 '+row.hero)
      log('selection',row)
    }
    if(edge)return
    log('changes',await run(changes))
    log('keyboard',await keyboard(run,key))
    for(const n of dpr===1?[1,2,100]:[1,2])log('personal',await run(custom,n))
    if(dpr===1){
      for(const [hero,label,id,count] of [
        ['艾希','ashe'],['艾希','preset','ashe'],['锤石','lantern','h412-lantern'],['索拉卡','group'],
        ['艾希','personal','u-pick-0',1],['艾希','legacy'],['艾希','details']
      ]){
        await run((hero,id,n,label)=>{
          const t=pickTest
          t.personal(n||0)
          t.enter(hero)
          if(id)t.click(t.button(id))
          if(label==='legacy'){
            const old=document.querySelector('.pkLegacy')
            old.open=true;old.scrollIntoView({block:'start'})
          }
          if(label==='details')t.button('ashe').parentElement.querySelector('summary').click()
          t.valid(hero)
        },hero,id||'',count||0,label)
        await capture(label+'-'+width)
      }
    }
    console.log('PASS',name,initial.length,'heroes',selected.length,'selections')
  }
  for(const [w,h] of sizes)for(const dpr of densities)await exercise(w,h,dpr,false)
  for(const [w,h] of [[396,571],[396,601],[396,701],[454,480],[729,480],[730,480],[760,480]])await exercise(w,h,1,true)
  return reports
})
