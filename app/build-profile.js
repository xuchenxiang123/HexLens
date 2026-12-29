'use strict'
// 私人流派、偏好、草稿和数据包相互独立。只有手工确认的完整预览才写入本机。
;((root)=>{
  const S=typeof module==='undefined'?root.HexBuildSchema:require('./build-schema.js')
  const name='lens.builds.v1',format='HexLens.Personal/1'
  const modes={minimal:'极简',smart:'智能',always:'常驻'}
  const stable=id=>typeof id==='string'&&/^(h[0-9]+|u)-[a-z0-9-]{1,60}$/.test(id)
  const size=s=>new TextEncoder().encode(s).byteLength
  const rawOf=row=>Object.fromEntries(S.fields.split(' ').filter(k=>k!=='id'&&row[k]!==undefined).map(k=>[k,row[k]]))
  const copy=x=>JSON.parse(JSON.stringify(x))
  function notes(value){
    if(!value)return null
    const plain=v=>typeof v==='string'&&v.length<=8192&&!/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)
    const source={}
    if(value.source){
      for(const k of ['kind','mode','title','author','date','checked','patch','url','note','claim','counter']){
        const v=value.source[k]
        if(v==null)continue
        if(!plain(v))throw Error('笔记含异常文本')
        if(k==='url')S.link(v)
        if(['date','checked'].includes(k)&&!S.day(v))throw Error('笔记日期无效')
        source[k]=v
      }
      for(const k of ['start','end']){
        const v=value.source[k]
        if(v==null)continue
        if(!Number.isFinite(v)||v<0)throw Error('时间点无效')
        source[k]=v
      }
      if(source.end!=null&&!(source.start<source.end))throw Error('起止时间不完整')
    }
    const out={source:{...source,verification:'unverified'}}
    for(const k of ['unknown','disputes']){
      const values=value[k]||[]
      if(!Array.isArray(values)||values.length>150||values.some(v=>!plain(v)))throw Error('旁注无效')
      out[k]=[...values]
    }
    return out
  }
  function decode(text){
    if(typeof text!=='string'||size(text)>S.personalBytes)throw Error('个人 JSON 限 256 KiB')
    let obj
    try{obj=JSON.parse(text)}catch{throw Error('个人流派 JSON 无法解析')}
    if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('请导入单条个人玩法')
    if(!obj.format)return {raw:obj,patch:obj.patch,notes:null}
    if(obj.format!==format||!obj.raw||obj.raw.hero===undefined)throw Error('不是可识别的个人流派格式')
    return {raw:obj.raw,patch:obj.patch,notes:notes(obj.notes)}
  }
  function create(storage,initial,{newId=()=> 'u-'+root.crypto.randomUUID()}={}){
    let pack=initial,data={rows:[],favorites:[],mode:'smart'},available=[],held=[],problem='',pending=null
    function refresh(current=pack){
      pack=current;available=[];held=[];pending=null
      for(const r of data.rows){
        try{
          const {row}=S.personal(r.raw,pack,r)
          available.push(row)
        }catch(e){held.push({id:r.id,reason:e.message})}
      }
    }
    try{
      const raw=storage.getItem(name)
      if(raw){
        const v=JSON.parse(raw)
        if(!v||!Array.isArray(v.rows)||v.rows.length>100||!Array.isArray(v.favorites)||!v.favorites.every(stable)||
          !Object.hasOwn(modes,v.mode)||new Set(v.rows.map(r=>r.id)).size!==v.rows.length||
          !v.rows.every(r=>stable(r.id)&&r.id.startsWith('u-')&&Number.isSafeInteger(r.revision)&&r.revision>0&&r.raw))
          throw Error('数据格式或编号异常')
        for(const r of v.rows)r.notes=notes(r.notes)
        data=v
      }
    }catch(e){problem='个人记录未能读取，已保留原文并暂停写入。'+e.message}
    refresh()
    function write(next){
      if(problem)throw Error(problem)
      try{storage.setItem(name,JSON.stringify(next))}
      catch{throw Error('本机空间或权限不足，原记录未改变。')}
      data=next
      refresh()
    }
    const state=()=>({available:[...available],held:[...held],favorites:[...data.favorites],mode:data.mode,problem})
    function star(id){
      if(!stable(id)||![...pack.builds,...available].some(r=>r.id===id)&&!data.favorites.includes(id))throw Error('该流派当前不可用')
      const favorites=new Set(data.favorites)
      if(favorites.has(id))favorites.delete(id)
      else favorites.add(id)
      write({...data,favorites:[...favorites]})
    }
    function display(mode){
      if(!Object.hasOwn(modes,mode))throw Error('显示模式无效')
      write({...data,mode})
    }
    function preview(raw,{id=newId(),edit=false,patch,notes:comment}={}){
      pending=null
      const before=data.rows.find(r=>r.id===id)
      if(edit!==!!before)throw Error('个人记录已变化，请重新打开编辑器')
      if(!edit&&data.rows.length>=100)throw Error('个人流派已达到 100 条上限')
      const revision=(before?.revision||0)+1
      const {row,warnings}=S.personal(raw,pack,{id,patch,revision})
      const entry={id,patch:pack.patch,raw:rawOf(row),revision,notes:notes(comment)}
      if(size(JSON.stringify(entry))>S.personalBytes)throw Error('个人流派过大')
      const shown={row,warnings,version:pack.version,notes:copy(entry.notes)}
      pending={shown,entry:copy(entry),proof:JSON.stringify(shown)}
      return shown
    }
    // 智能体草稿与手填输入在出现“确认另存”前经过相同的大小、版本、旁注和容量校验。
    function prepare(editor){
      const suggestion=editor.preview()
      const shown=preview(suggestion.row,{id:suggestion.row.id,patch:suggestion.row.patch,notes:suggestion.notes})
      return {suggestion,save:()=>{
        const accepted=editor.confirm(suggestion,{approved:true,pack})
        if(accepted.id!==shown.row.id||accepted.version!==shown.version)throw Error('草稿已变化，请重新预览')
        return confirm(shown)
      }}
    }
    function confirm(shown){
      const last=pending
      pending=null
      if(!last||last.shown!==shown||last.proof!==JSON.stringify(shown)||shown.version!==pack.version)
        throw Error('预览已变化，请重新核对')
      const entry=last.entry
      S.personal(entry.raw,pack,entry)
      write({...data,rows:[entry,...data.rows.filter(r=>r.id!==entry.id)]})
      return entry.id
    }
    function exportOne(id){
      const row=data.rows.find(r=>r.id===id)
      if(!row)throw Error('没有这条个人流派')
      const text=JSON.stringify({format,patch:row.patch,raw:row.raw,notes:row.notes},null,2)
      if(size(text)>S.personalBytes)return JSON.stringify({format,patch:row.patch,raw:row.raw,notes:row.notes})
      return text
    }
    return {state,star,display,refresh,preview,prepare,confirm,exportOne,record:id=>copy(data.rows.find(r=>r.id===id)||null),
      cancel:()=>{pending=null},newId}
  }
  const api=Object.freeze({create,rawOf,decode,modes})
  root.HexBuildProfile=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
