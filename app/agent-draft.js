'use strict'
// 一个局外编辑器持有一个草稿。只把通过预览且玩家明确确认的原始行交还宿主，不接收保存回调。
;((root)=>{
  const intent=typeof module==='undefined'?root.HexAgentIntent:require('./agent-intent.js')
  const schema=typeof module==='undefined'?root.HexBuildSchema:require('./build-schema.js')
  const editable=schema.fields.split(' ').filter(k=>k!=='id'&&k!=='sources')
  const metadata='kind title url author date checked patch mode start end note claim counter'.split(' ')
  const object=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype
  function expect(ok,message){if(!ok)throw Error(message)}
  function only(value,keys){
    expect(object(value)&&Object.keys(value).every(k=>keys.includes(k)),'请只填写可编辑字段，身份、验证标记和来源不可从草稿导入。')
    expect(Object.values(Object.getOwnPropertyDescriptors(value)).every(d=>'value' in d),'不得包含可执行属性。')
  }
  const clone=value=>JSON.parse(JSON.stringify(value))
  function freeze(value){
    if(value&&typeof value==='object'){
      for(const v of Object.values(value))freeze(v)
      Object.freeze(value)
    }
    return value
  }
  function day(value){
    if(value==null)return null
    expect(schema.day(value),'请核对日期。')
    return value
  }
  function sourceRecord(source,patch){
    only(source,metadata)
    const {kind='idea',mode='normal',start=null,end=null}=source
    expect(['idea','guide','video'].includes(kind)&&mode==='normal','请核对输入类型和常规模式。')
    expect((start===null||Number.isFinite(start)&&start>=0)&&(end===null||Number.isFinite(end)&&start!==null&&end>start),
      '请核对起止秒数。')
    const record={kind,mode,start,end,date:day(source.date),checked:day(source.checked),verification:'unverified'}
    expect(!record.date||!record.checked||record.date<=record.checked,'发布日期晚于核对日期。')
    for(const k of ['title','author','note','claim','counter'])record[k]=source[k]==null?null:intent.plain(source[k])
    record.patch=source.patch??patch??null
    expect(record.patch===null||typeof record.patch==='string'&&/^\d{1,3}\.\d{1,3}$/.test(record.patch),'请填写客户端补丁号。')
    expect(!patch||patch===record.patch,'文本补丁与来源补丁不一致，请核对。')
    // 链接最终交给 personal 的共用来源校验。没有链接的玩家笔记无需伪造出处。
    record.url=source.url??null
    expect(record.url===null||typeof record.url==='string'&&!!record.title,'公开链接需配来源标题。')
    if(record.url!==null)schema.link(record.url)
    return record
  }
  function citation(s){
    if(s.url===null)return []
    const link={title:s.title,url:s.url}
    for(const key of ['date','checked','note'])if(s[key]!==null)link[key]=s[key]
    return [link]
  }
  function inspect(value,depth=0,budget={left:schema.personalBytes}){
    expect(depth<=6,'草稿结构过深。')
    budget.left-=typeof value==='string'?value.length:1
    expect(budget.left>=0,'单次个人草稿超出 256 KiB。')
    if(typeof value==='string'){intent.plain(value);return}
    if(Number.isFinite(value)||typeof value==='boolean'||value===null)return
    expect(object(value)||Array.isArray(value),'仅支持 JSON 数据。')
    // 稀疏数组序列化时会展开空位，必须在复制前检查长度。
    if(Array.isArray(value))expect(value.length<=budget.left,'单次个人草稿超出 256 KiB。')
    for(const [key,descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))){
      expect(!['__proto__','constructor','prototype','toJSON'].includes(key)&&'value' in descriptor,'不得包含可执行属性。')
      inspect(descriptor.value,depth+1,budget)
    }
  }
  function changes(before,after){
    return [...editable,'sources'].flatMap(field=>{
      const was=before?.[field]??(Array.isArray(after[field])?[]:null)
      const now=after[field]??null
      return JSON.stringify(was)===JSON.stringify(now)?[]:[{field,before:clone(was),after:clone(now)}]
    })
  }
  function create(text,pack,{id,personal,source={},compareUid}={}){
    expect(typeof personal==='function','需要主控的个人流派校验接口。')
    const {raw,unknown,disputes,patch}=intent.parse(text,pack)
    const record=sourceRecord(source,patch)
    const notes=freeze({source:record,unknown,disputes})
    const compare=compareUid===undefined?null:pack.builds.find(row=>row.id===compareUid)
    expect(compareUid===undefined||compare,'未找到要比较的原始流派。')
    const {version}=pack
    let pending=null
    function cancel(){pending=null}
    function preview(){
      cancel()
      only(raw,editable)
      inspect(raw)
      const input={...clone(raw),sources:citation(record)}
      expect(new TextEncoder().encode(JSON.stringify({input,notes})).length<=schema.personalBytes,'单次个人草稿超出 256 KiB。')
      const options={id,patch:record.patch??undefined}
      // 与实际另存使用同一个同步校验器。校验异常原样交给编辑器，不吞错或退回内置记录。
      const {row,warnings}=personal(clone(input),pack,options)
      expect(row?.id===id&&row.status==='custom'&&row.patch===pack.patch&&Array.isArray(warnings),'个人校验结果与当前包或身份不符。')
      expect(!compare||compare.hero===row.hero,'请选择同一英雄的流派比较。')
      const alerts=[...warnings]
      if(unknown.length)alerts.push('有未识别片段，仅保留为待核笔记。')
      if(disputes.length||record.counter)alerts.push('有争议或反例，不作为已验证机制。')
      const result=freeze({row:clone(row),version,compareUid:compare?.id??null,changes:changes(compare,row),warnings:alerts,notes})
      pending={result,input,signature:JSON.stringify(raw)}
      return result
    }
    function confirm(result,{approved,pack:current}={}){
      const saved=pending
      cancel()
      expect(approved===true,'需要玩家明确确认。')
      expect(saved&&result===saved.result,'请重新预览当前草稿。')
      expect(current===pack&&current.version===version&&current.patch===result.row.patch,'数据包已变化，请重新预览。')
      inspect(raw)
      expect(saved.signature===JSON.stringify(raw),'草稿已编辑，请重新预览。')
      return {raw:clone(saved.input),id,patch:record.patch??undefined,version,notes:clone(notes)}
    }
    return Object.freeze({raw,notes,preview,confirm,cancel})
  }
  const api=Object.freeze({create})
  root.HexAgentDraft=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
