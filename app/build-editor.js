'use strict'
// 个人玩法的原稿始终保留在编辑器中。输入变化立即撤下可确认预览，确认后才调用唯一的个人库写入口。
;((root)=>{
  const P=root.HexBuildProfile,S=root.HexBuildSchema
  const lists={core:'必需强化',alt:'单核心替代',side:'可选搭配',conflicts:'冲突强化',gear:'必需装备',
    order:'参考顺序',swap:'参考备选',slots:'技能槽',aliases:'玩家别名',tags:'分类'}
  const prose={mechanism:'玩法原理',skill:'加点',play:'操作',risk:'风险',pivot:'转型建议'}
  const lines=text=>text.split(/\r?\n/).map(v=>v.trim()).filter(Boolean)
  const changes=(r,base)=>S.fields.split(' ').filter(k=>k!=='id'&&JSON.stringify(r[k])!==JSON.stringify(base?.[k]))
    .map(field=>({field,before:base?.[field]??null,after:r[field]}))
  function create(ui){
    const {$,esc,btn,note,block,get,paint,notify,fail,builds,profile,pack,B,C,X,D,raw,pinned,row,wrap,alert,
      join,split,tools,small,field,select,input,area,check}=ui
    let form,save
    function clear(){
      profile.cancel()
      save=null
      if($('blPreview'))$('blPreview').replaceChildren()
      if($('blConfirm'))$('blConfirm').hidden=true
      if($('err'))$('err').textContent=''
    }
    function close(){profile.cancel();form=save=null}
    function list(message=''){
      close()
      const {available,held,problem}=profile.state()
      const record=(id,title,reason='')=>'<div class="blGroup"><b>'+esc(title)+'</b>'+
        (reason?alert(reason):'')+tools((!reason?small('buildSee','详情',id)+small('buildEdit','编辑',id)+small('buildCloneRaw','复制',id):'')+
        small('buildExport','导出 JSON',id))+'</div>'
      wrap('个人玩法',(message?'<p class="mint">'+esc(message)+'</p>':'')+
        (problem?alert(problem):'')+tools(small('buildNew','新建玩法','',true)+small('buildIdea','从笔记整理')+
        small('buildImport','导入 JSON')+small('buildBrowse','流派图鉴'))+
        note('仅在本机保存。新建和修改从下一局生效，已有对局保留原记录。可从图鉴复制一条玩法再调整。')+
        block('我的记录 · '+available.length)+(available.map(r=>record(r.id,join(r.hero,r.name,'修订 '+r.revision))).join('')||
        note('还没有个人玩法。试着记录一个必需强化，或只记装备条件。'))+
        (held.length?block('暂时隔离 · '+held.length)+held.map(r=>record(r.id,r.id,r.reason)).join(''):''))
    }
    function exportOne(id){
      const text=profile.exportOne(id)
      wrap('导出个人玩法',note('包含个人玩法、出处、时间点与旁注。分享前请检查私人信息。')+
        field('单条 JSON',area('blExport',text,'','readonly rows="9"'))+
        tools(small('buildDownload','保存 JSON',id,true)+small('buildSelectJSON','选中全文')+small('buildPersonal','返回')))
    }
    function download(id){
      const url=URL.createObjectURL(new Blob([profile.exportOne(id)],{type:'application/json'}))
      const a=document.createElement('a')
      a.href=url;a.download='HexLens-'+id+'.json'
      try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),30000)}
    }
    function importOne(){
      close()
      wrap('导入个人玩法',note('单条上限 256 KiB。每次导入分配新编号，预览后另存。')+
        field('选择本机 JSON','<input type="file" accept=".json,application/json" id="blFile">')+
        field('或粘贴 JSON',area('blImport','','一条个人记录','rows="7"'))+
        btn('buildRead','检查并继续编辑','primary wide')+btn('buildPersonal','返回','minor wide'))
      $('blFile').onchange=async e=>{
        const el=e.target,file=el.files[0]
        if(!file)return
        try{
          if(file.size>S.personalBytes)throw Error('个人 JSON 限 256 KiB')
          const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
          if(el.isConnected&&el.files[0]===file){$('blImport').value=text;$('err').textContent=''}
        }catch(e){if(el.isConnected){$('blImport').value='';fail(e)}}
      }
    }
    function read(){
      const {raw,patch,notes}=P.decode($('blImport').value)
      const id=profile.newId()
      const shown=profile.preview(raw,{id,patch,notes})
      edit(P.rawOf(shown.row),{id,patch:patch||raw.patch,notes})
    }
    function idea(){
      close()
      wrap('从笔记整理玩法',note('离线提取明确条件。无法识别的片段和有争议的说法保留为旁注。链接只作出处，不打开或上传。')+
        '<div id="blIdeaForm">'+field('玩法笔记',area('blIdea','','例如 艾希，名称：冰箭手记，核心大法师，必出残疫，技能槽 E、R','maxlength="8192"'))+
        '<details class="blFold"><summary>攻略或视频出处</summary>'+
        field('类型',select('blKind',[['idea','个人想法'],['guide','攻略'],['video','视频笔记']],'idea'))+
        field('标题',input('blTitle','','贴链接时请填写'))+field('公开链接',input('blURL','','https://…'))+
        '<div class="blGrid">'+field('作者',input('blAuthor'))+field('发布日期',input('blDate','','','type="date"'))+
        field('核对日期',input('blChecked','','','type="date"'))+field('客户端补丁',input('blPatch','',pack().patch))+
        field('开始秒数',input('blFrom','','','type="number" min="0" step="any"'))+
        field('结束秒数',input('blTo','','','type="number" min="0" step="any"'))+'</div>'+
        field('原主张',input('blClaim'))+field('反例',input('blCounter'))+field('附注',area('blMemo'))+'</details></div>'+
        tools(small('buildParse','整理并预览','',true)+small('buildPersonal','返回'))+
        '<div id="blPreview"></div><div id="blConfirm" hidden>'+tools(small('buildRefine','继续编辑')+
        small('buildCommit','确认另存','',true))+'</div>')
      $('blIdeaForm').oninput=clear
    }
    function parse(){
      clear()
      const id=profile.newId(),source={kind:$('blKind').value}
      for(const [key,name] of Object.entries({title:'Title',url:'URL',author:'Author',date:'Date',checked:'Checked',
        patch:'Patch',claim:'Claim',counter:'Counter',note:'Memo',start:'From',end:'To'})){
        const el=$('bl'+name)
        if(!el.validity.valid)throw Error('请核对时间和日期')
        if(el.value.trim())source[key]=el.type==='number'?el.valueAsNumber:el.value.trim()
      }
      const agent=root.HexAgentDraft.create($('blIdea').value,pack(),{id,personal:S.personal,source})
      const draft=profile.prepare(agent)
      form={id,original:P.rawOf(draft.suggestion.row),notes:draft.suggestion.notes,patch:source.patch||draft.suggestion.notes.source.patch||undefined}
      show(draft.suggestion,draft.save)
    }
    function clone(r){
      if(!r)throw Error('未找到原记录')
      const data=P.rawOf(r)
      data.name=r.name.slice(0,23)+' · 副本'
      edit(data,{base:r,patch:r.patch,notes:profile.record(r.id)?.notes})
    }
    function saved(id){
      const record=profile.record(id)
      if(!record)throw Error('找不到要编辑的个人玩法')
      edit(record.raw,{...record,edit:true,base:raw(id)})
    }
    function edit(r,options={}){
      clear()
      form={id:options.id||profile.newId(),edit:!!options.edit,base:options.base,notes:options.notes,
        patch:options.patch,original:r,version:pack().version,serial:0}
      const line=(key,example='')=>field(lists[key],input('bl-'+key,(r[key]||[]).join('、'),example))
      const heroes=pack().base.heroes.map(h=>h.name).sort((a,b)=>a.localeCompare(b,'zh-CN'))
      const group=(name,content)=>'<details class="blFold"><summary>'+esc(name)+'</summary>'+content+'</details>'
      wrap(form.edit?'编辑个人玩法':form.base?'复制为个人玩法':'新建个人玩法','<div id="blEdit">'+
        '<div class="blGrid">'+field('英雄',select('bl-hero',[['','请选择'],...heroes],r.hero||get().s.hero))+
        field('名称',input('bl-name',r.name,'给玩法起个名字','maxlength="28"'))+'</div>'+
        field('简介',input('bl-summary',r.summary,'可以稍后补充','maxlength="100"'))+
        block('本局条件')+note('使用完整名称，多项用顿号分隔。必需项逐一核对，留空即不要求。')+
        line('core','例如 大法师')+line('gear','例如 残疫')+
        field('手动核对 · 每行一项',area('bl-need',(r.need||[]).join('\n'),'例如 确认该强化作用于 R'))+
        group('替代、搭配与冲突',line('alt')+field('附加任选组 · 每行一组',area('bl-anyOf',(r.anyOf||[]).map(g=>g.join('、')).join('\n'),'灵巧、双刀流'))+
          line('side')+line('conflicts')+line('order')+line('swap')+
          field('装备替代 · 每行写必需装备及其替代',area('bl-choices',(r.gearChoices||[]).map(g=>[g.item,...g.any].join('、')).join('\n'),'心之钢、狂徒铠甲'))) +
        group('试算与数值门槛',line('slots','例如 E、R')+note('试算只适用于对应的英雄、技能和装备。互刷目标会要求确认大法师。')+
          '<div id="blCalculators"></div>'+small('buildCalculator','＋ 加试算')+
          '<div id="blConditions"></div>'+small('buildCondition','＋ 加数值门槛'))+
        group('别名、分类与操作',line('aliases')+line('tags')+note('可选分类　'+esc(B.tags.join('、')))+
          Object.entries(prose).map(([key,name])=>field(name,input('bl-'+key,r[key],'可选','maxlength="240"'))).join(''))+
        group('资料与时间点',note('可填来源标题与链接，或从笔记整理并保留更多信息。')+
          field('来源标题',input('bl-sourceTitle',r.sources?.[0]?.title))+field('来源链接',input('bl-sourceURL',r.sources?.[0]?.url))+
          (r.sources?.length>1?ui.sourceList(r.sources.slice(1),'沿用的其他来源'):'')+
          field('私人笔记',area('bl-personalNote',form.notes?.source?.note,'仅保存在个人库','maxlength="8192"')))+'</div>'+
        tools(small('buildPreview','预览追踪','',true)+small('buildPersonal','返回个人库'))+
        '<div id="blPreview"></div><div id="blConfirm" hidden>'+btn('buildCommit',form.edit?'确认保存修改':'确认另存','primary wide')+'</div>')
      for(const c of r.calculators||[])addCalc(c)
      for(const c of r.conditions||[])addCondition(c)
      $('blEdit').oninput=clear
    }

    function rule(parent,max,kind,render){
      if($(parent).children.length>=max)throw Error('最多可配置 '+max+' 项')
      clear()
      const token='blRule'+(++form.serial),el=document.createElement('div')
      el.dataset.token=token;el.id=token;el.className='blRule'
      el.innerHTML=block(kind,small('buildDropRule','移除',token))+render(token)
      $(parent).append(el)
      return token
    }
    function addCalc(c={}){
      const id=rule('blCalculators',10,'试算',key=>field('计算器',select(key+'type',Object.entries(C.registry),c.kind||'cooldown'))+
        '<div class="blGrid">'+field('技能',select(key+'slot',['Q','W','E','R'],c.slot||'Q'))+
        field('成型要求',select(key+'goal',[['','仅供参考'],['maxTime','不高于指定秒数'],['mutual','双向返还'],['continuous','连续地形']],c.goal||''))+'</div>'+
        field('最长秒数',input(key+'seconds',c.seconds??'','','type="number" step="any" min="0" max="3600"')))
      const refresh=()=>{
        const type=$(id+'type').value,slot=['cooldown','charge','terrain'].includes(type)
        $(id+'slot').closest('label').hidden=!slot
        const goal=$(id+'goal')
        for(const node of goal.options){
          node.disabled=!!node.value&&!(node.value==='maxTime'&&slot||node.value==='mutual'&&type==='archmage'||
            node.value==='continuous'&&type==='terrain')
        }
        if(goal.selectedOptions[0]?.disabled)goal.value=''
        $(id+'seconds').closest('label').hidden=goal.value!=='maxTime'
      }
      $(id+'type').onchange=refresh;$(id+'goal').onchange=refresh;refresh()
    }
    function addCondition(c={}){
      const id=rule('blConditions',8,'数值门槛',key=>field('指标名称',input(key+'label',c.label,'例如 已收集层数'))+
        '<div class="blGrid">'+field('条件',select(key+'op',[['atLeast','至少'],['atMost','至多']],c.op))+
        field('目标',input(key+'target',c.target??'','','type="number" min="0" step="any"'))+'</div>'+
        field('可填上限',input(key+'max',c.max??'','默认 1000000','type="number" min="0" step="any"'))+
        check(key+'integer','仅限整数',!!c.integer))
      if(c.key)$(id).dataset.key=c.key
    }
    function preview(){
      clear()
      if(form.version!==pack().version)throw Error('编辑时流派库发生变化，请重新核对')
      const value=key=>$('bl-'+key).value.trim()
      const r={hero:value('hero'),name:value('name')}
      for(const k of ['summary',...Object.keys(prose)])if(value(k))r[k]=value(k)
      for(const k of Object.keys(lists))r[k]=split(value(k))
      r.need=lines(value('need'))
      r.anyOf=lines(value('anyOf')).map(split)
      r.gearChoices=lines(value('choices')).map(line=>{const [item,...any]=split(line);return {item,any}})
      r.calculators=Array.from($('blCalculators').children,({id})=>{
        const kind=$(id+'type').value,goal=$(id+'goal').value
        const c={kind}
        if(['cooldown','charge','terrain'].includes(kind))c.slot=$(id+'slot').value
        if(goal)c.goal=goal
        if(goal==='maxTime')c.seconds=$(id+'seconds').valueAsNumber
        return c
      })
      const keys=new Set(Array.from($('blConditions').children,el=>el.dataset.key))
      r.conditions=Array.from($('blConditions').children,({id,dataset},i)=>{
        let key=dataset.key
        if(!key){let n=i+1;while(keys.has('target'+n))n++;key='target'+n;keys.add(key)}
        const c={key,label:$(id+'label').value.trim(),op:$(id+'op').value,target:$(id+'target').valueAsNumber,
          integer:$(id+'integer').checked}
        if($(id+'max').value||$(id+'max').validity.badInput)c.max=$(id+'max').valueAsNumber
        return c
      })
      const original=form.original.sources||[]
      const title=value('sourceTitle'),url=value('sourceURL')
      r.sources=original.slice(1)
      if(title||url)r.sources.unshift(original[0]?.url===url?{...original[0],title}:{title,url})
      const notes=structuredClone(form.notes||{source:{kind:'idea'},unknown:[],disputes:[]})
      notes.source.note=value('personalNote')||undefined
      const draft=profile.preview(r,{id:form.id,edit:form.edit,patch:form.patch,notes})
      const visible={...draft,changes:changes(draft.row,form.base),compareUid:form.base?.id}
      show(visible,()=>profile.confirm(draft))
    }
    function show(visible,commit){
      const el=$('blPreview')
      root.HexExperienceDraft.render(el,visible)
      const r=visible.row,book=builds.current(r.hero)
      const v=B.evaluate(r,{},B.evidence(D,{}),book)
      const piece=document.createElement('section')
      piece.innerHTML=block('按空白对局预览')+X.detail(v,{readOnly:true,open:true})
      el.append(piece)
      $('blConfirm').hidden=false
      save=commit
      const title=el.querySelector('h3')
      if(title){title.tabIndex=-1;title.focus({preventScroll:true})}
      el.scrollIntoView({block:'start'})
    }
    function commit(){
      if(!save)throw Error('请先核对完整预览')
      const act=save
      save=null;$('blConfirm').hidden=true
      const id=act()
      builds.preferences();paint()
      const r=raw(id)
      list('已保存 '+r.name+'，可从图鉴开始手动局或在下次选人时预选。')
    }
    const actions={
      buildPersonal:()=>list(),buildExport:exportOne,buildDownload:download,
      buildSelectJSON:()=>{$('blExport').focus();$('blExport').select()},
      buildImport:importOne,buildRead:read,buildIdea:idea,buildParse:parse,
      buildNew:()=>edit({},{patch:pack().patch}),buildEdit:saved,buildCopy:id=>clone(pinned(row(id).uid)),
      buildCloneRaw:id=>clone(raw(id)),buildRefine:()=>edit(form.original,form),
      buildCalculator:()=>addCalc(),buildCondition:()=>addCondition(),
      buildDropRule:id=>{if($(id)?.classList.contains('blRule')){$(id).remove();clear()}},
      buildPreview:preview,buildCommit:commit
    }
    return {actions,close}
  }
  root.HexBuildEditor=Object.freeze({create})
})(globalThis)
