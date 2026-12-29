'use strict'
// 主窗入口共享同一份已求值对局。局外图鉴、更新和草稿只通过明确的用户操作影响后续对局。
;((root)=>{
  const B=root.HexBuildMatch,C=root.HexCalculations,X=root.HexExperience,D=root.HEX_DATA
  const join=(...parts)=>parts.filter(Boolean).join(' · ')
  const split=value=>value.split(/[\n、]+/).map(s=>s.trim()).filter(Boolean)
  function create(context){
    const {$,esc,btn,note,block,openDialog,dismiss,notify,get,paint,save,openPaths,start,fail}=context
    const builds=root.HexBuilds,profile=builds.profile,pack=builds.pack
    const tools=content=>'<div class="blTools">'+content+'</div>'
    const small=(a,label,v='',accent=false,disabled=false)=>btn(a,esc(label),'smallBtn'+(accent?' accent':''),v,'',disabled)
    const field=(label,control)=>'<label class="blField"><span>'+esc(label)+'</span>'+control+'</label>'
    const option=(id,name,value)=>'<option value="'+esc(id)+'"'+(String(id)===String(value)?' selected':'')+'>'+esc(name)+'</option>'
    const select=(id,choices,value)=>'<select id="'+id+'">'+choices.map(v=>Array.isArray(v)?option(v[0],v[1],value):option(v,v,value)).join('')+'</select>'
    const input=(id,val='',placeholder='',more='')=>'<input id="'+id+'" autocomplete="off" value="'+esc(val)+'" placeholder="'+esc(placeholder)+'" '+more+'>'
    const area=(id,val='',placeholder='',more='')=>'<textarea id="'+id+'" placeholder="'+esc(placeholder)+'" '+more+'>'+esc(val)+'</textarea>'
    const check=(id,label,on=false)=>'<label class="check blCheck"><input type="checkbox" id="'+id+'"'+(on?' checked':'')+'>'+esc(label)+'</label>'
    const wrap=(title,html)=>openDialog(esc(title),'<section class="blPage">'+html+'</section>')
    const alert=content=>'<div class="blAlert">'+esc(content)+'</div>'
    const sourceList=(sources,label='出处与核对日期')=>sources?.length?'<details class="blSources"><summary>'+esc(label)+' · '+sources.length+'</summary>'+
      sources.map(s=>'<article><strong>'+esc(s.title)+'</strong><small>'+esc(join(s.date?'发布 '+s.date:'发布日期未知',s.checked&&'核对 '+s.checked))+
        '</small><p>'+esc(s.note||'')+'</p><code>'+esc(s.url)+'</code></article>').join('')+'</details>':''
    const raw=id=>[...pack().builds,...builds.custom()].find(r=>r.id===id)
    const pinned=id=>get().paths?.book?.builds.find(r=>r.id===id)
    const row=id=>{
      const r=get().paths?.rows.find(r=>r.flow&&r.id===id)
      if(!r)throw Error('本局条件已变化，请重新查看流派')
      return r
    }
    const toolbar=()=>tools(small('buildBrowse','流派图鉴','',true)+small('buildPersonal','个人玩法')+
      small('buildOdds','抽卡试算')+small('buildCenter','数据中心'))
    function review(){
      const {s,paths,entries}=get(),r=paths.active
      let content=s.buildWarning?alert(s.buildWarning):''
      if(r?.flow){
        const summary=X.brief(r,{scene:'review'})
        content+=block('流派复盘',small('paths','本局条件',r.id))+
          note(esc(join(paths.manual?'本局关注':'自动匹配',summary.detail,'库 '+paths.version,'规则 '+paths.book.rulesVersion)))+
          root.HexBuildOddsUI.review(ui)+X.detail(r,{readOnly:true,open:true})+sourceList(r.sources)
      }else if(s.legacyBuilds)content+=note('本条沿用旧流派规则，不按新版重新判定。')
      if(entries.length)content+=btn('buildHistory','选择快照对比条件','minor wide')
      return content
    }
    let selection
    function history(){
      selection=[...get().entries].slice(0,12)
      wrap('对比流派快照',note('只在本机读取你勾选的记录，每条按保存时的版本核对。')+
        selection.map(({state,date},i)=>check('blHist'+i,join(state.hero,date,state.buildBook?'库 '+state.buildBook.version:'旧档'))).join('')+
        btn('buildCompare','同意并对比所选记录','primary wide')+'<div id="blHistory" aria-live="polite"></div>')
    }
    function compare(){
      const rows=[],names=new Map()
      selection.forEach(({state},index)=>{
        if(!$('blHist'+index).checked)return
        const s=root.HexBuildClient.restore(state)
        const view=builds.paths.evaluate(D,s)
        rows.push({index,view})
        if(view.active?.flow)names.set(view.active.uid+'-'+view.version+'-'+view.active.revision,s.hero+' · '+(view.active.displayName||view.active.name))
      })
      if(!rows.length)throw Error('请选择至少一条记录')
      const out=root.HexAgentReview.summarize(rows,{approved:true})
      $('err').textContent=''
      $('blHistory').innerHTML=block('共 '+out.unique+' 条快照')+out.groups.map(g=>
        '<article class="blGroup"><b>'+esc(names.get(g.uid+'-'+g.version+'-'+g.revision))+'</b><small>'+esc(join('库 '+g.version,'修订 '+g.revision,'规则 '+g.rulesVersion))+
        '</small><p>'+esc(join(g.snapshots+' 条','基础满足 '+g.baseComplete,'全部条件满足 '+g.complete,'理论达标 '+g.theoretical.met))+
        '</p><p>'+esc(join('缺失 '+g.missing,'待核 '+g.unknown,'冲突 '+g.conflict,'推断 '+g.pending,'仅参考 '+g.noChecks))+'</p></article>').join('')+
        note('旧档或没有可用关注的快照 '+out.unavailable+' 条。'+esc(out.explanation))
    }
    let tracking=null
    function track(id){
      const {s,paths}=get(),r=row(id)
      const fields=C.inputs(r,paths.book),inputs=r.expired?{}:s.buildInputs?.[r.uid]||{}
      const panel=s.observation?r.read||{}:s.panel||{},canFill=!s.observation&&fields.some(f=>C.valid(panel[f.key],f))
      tracking={s,r,fields,book:paths.book}
      const numbers=fields.map(f=>field(f.label,input('blNum-'+f.key,inputs[f.key]??'',
        s.observation&&C.valid(panel[f.key],f)?'自动 · '+panel[f.key]:f.integer?'整数':'留空待核',
        'type="number" step="'+(f.integer?1:'any')+'" min="'+f.min+'" max="'+f.max+'"'))).join('')
      const operations=r.need.map((name,i)=>field(name,select('blNeed'+i,[['','待核对'],['true','已满足'],['false','未满足']],inputs['check'+i]??''))).join('')
      const editable=fields.length||r.need.length
      wrap('核对条件 · '+(r.displayName||r.name),
        '<div class="blLine">'+esc(join(r.hero,'库 '+paths.version,'仅影响本局'))+'</div>'+
        (r.expired?'<details class="blFold"><summary>查看已停用的修正</summary>'+
          fields.concat(r.need.map((label,i)=>({label,key:'check'+i}))).map(f=>{
            const v=s.buildInputs?.[r.uid]?.[f.key]
            return v===undefined?'':note(esc(f.label+' · '+(v===true?'已满足':v===false?'未满足':v)))
          }).join('')+small('buildRestoreDraft','带回草稿，再核对')+'</details>':'')+
        (editable?'<div id="blInputs">'+(numbers?block('面板与技能',canFill?small('buildPanel','引用面板'):'')+
        (s.observation?note((r.expired?'面板已变化，旧修正已停用。':'')+'自动值随本局更新。需要纠错时才填，清空修正恢复自动。'):
        Number.isFinite(panel.haste)?note('上次读取的通用急速 '+esc(panel.haste)+'，请按技能另填总有效急速。'):'')+
        '<div class="blGrid">'+numbers+'</div>':'')+(operations?block('手动核对')+operations:'')+'</div>'+
        tools(small('buildTrackSave','保存本局条件','',true)+small('buildTrackReset','清空输入')+small('paths','返回流派',r.id))+
        note('留空表示未知，零会参与计算。试算时不改变已选卡或已购装备。'):tools(small('paths','返回流派',r.id)))+
        '<div id="blTrackView" aria-live="polite"></div>'+sourceList(r.sources))
      if($('blInputs'))$('blInputs').oninput=()=>trackPreview(false)
      trackPreview(false)
    }
    function trackPreview(submit){
      const {s,r,fields,book}=tracking
      if(get().s!==s||get().paths.book!==book)throw Error('对局已变化，请重新核对条件')
      const next={},errors=[]
      for(const f of fields){
        const el=$('blNum-'+f.key)
        const valid=!el.validity.badInput&&(el.value===''||C.valid(el.valueAsNumber,f))
        el.setAttribute('aria-invalid',String(!valid))
        if(!valid)errors.push(f.label+' 需为 '+f.min+' 到 '+f.max+(f.integer?' 的整数':' 之间的数值'))
        else if(el.value!=='')next[f.key]=el.valueAsNumber
      }
      r.need.forEach((_,i)=>{
        const v=$('blNeed'+i).value
        if(v)next['check'+i]=v==='true'
      })
      const values={...s.buildInputs,[r.uid]:next}
      const inputBasis={...s.inputBasis}
      if(s.observation)inputBasis[r.uid]=root.HexObservation.basis(s)
      const expiredInputs={...s.expiredInputs}
      delete expiredInputs[r.uid]
      const view=B.evaluate(pinned(r.uid),{...s,buildInputs:values,inputBasis,expiredInputs},B.evidence(D,s),book)
      $('blTrackView').innerHTML=(errors.length?alert(errors.join('。')):'')+X.detail(view,{open:true,readOnly:true})
      for(const d of $('blTrackView').querySelectorAll('.xpMore'))if(d.querySelector('.xpMetric'))d.open=true
      $('err').textContent=''
      if(!submit)return
      if(errors.length){
        $('blInputs').querySelector('[aria-invalid=true]')?.focus()
        return
      }
      if(!Object.keys(next).length){delete values[r.uid];delete inputBasis[r.uid]}
      if(Object.keys(expiredInputs).length)s.expiredInputs=expiredInputs
      else delete s.expiredInputs
      if(Object.keys(inputBasis).length)s.inputBasis=inputBasis
      else delete s.inputBasis
      if(Object.keys(values).length)s.buildInputs=values
      else delete s.buildInputs
      paint();save();openPaths(r.id)
    }
    function restoreDraft(){
      const {s,r,fields}=tracking
      if(!r.expired||get().s!==s)return
      const draft=s.buildInputs?.[r.uid]||{}
      for(const f of fields)$('blNum-'+f.key).value=draft[f.key]??''
      r.need.forEach((_,i)=>{$('blNeed'+i).value=draft['check'+i]??''})
      trackPreview(false)
    }
    function fill(reset){
      const {s,r,fields}=tracking
      for(const f of fields){
        const value=s.panel?.[f.key]
        if(reset||C.valid(value,f))$('blNum-'+f.key).value=reset?'':value
      }
      if(reset)r.need.forEach((_,i)=>{$('blNeed'+i).value=''})
      trackPreview(false)
    }
    const ui={...context,builds,profile,pack,B,C,X,D,raw,pinned,row,toolbar,wrap,alert,sourceList,
      join,split,tools,small,field,select,input,area,check}
    const library=root.HexBuildLibraryUI.create(ui),editor=root.HexBuildEditor.create(ui)
    const actions={
      buildHistory:history,buildCompare:compare,buildTrack:track,buildTrackSave:()=>trackPreview(true),
      buildPanel:()=>fill(false),buildRestoreDraft:restoreDraft,buildTrackReset:()=>fill(true),...library.actions,...editor.actions
    }
    function close(){
      tracking=selection=null
      editor.close()
      library.close()
    }
    return {toolbar,review,close,handles:key=>Object.hasOwn(actions,key),action:(key,value)=>actions[key](value)}
  }
  root.HexBuildUI=Object.freeze({create})
})(globalThis)
