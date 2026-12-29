'use strict'
// 局外能力模拟。只处理显式传入的数据，不调用模型、不获取媒体，也不从链接加载内容。
;((root)=>{
  const node=typeof module!=='undefined'
  const library=node?require('./agent-library.js'):root.HexAgentLibrary
  const intent=node?require('./agent-intent.js'):root.HexAgentIntent
  const draft=node?require('./agent-draft.js'):root.HexAgentDraft
  function fields(obj,allowed){
    if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(k=>!allowed.includes(k)))
      throw Error('仅接受约定的局外模拟字段。')
  }
  function simulate(pack,query,cap={}){
    const local=library.find(pack,query)
    fields(cap,['requested','approved','ready','online','search','remaining','outcome'])
    const fallback=reason=>({mode:'local',reason,local,requests:0})
    if(cap.requested!==true)return fallback('仅查询本地库')
    if(cap.approved!==true)return fallback('未获外部研究授权')
    if(cap.ready!==true)return fallback('服务未就绪或无可用密钥')
    if(cap.online!==true)return fallback('当前离线')
    if(cap.search!==true)return fallback('当前服务与模型组合没有搜索能力')
    if(!Number.isSafeInteger(cap.remaining)||cap.remaining<1)return fallback('预算未知或已耗尽')
    if(cap.outcome==='timeout')return fallback('模拟超时，未自动重试')
    if(cap.outcome==='quota')return fallback('模拟服务额度不足')
    if(cap.outcome!=='ok')return fallback('未获得可核对的模拟结果')
    return {mode:'simulation',reason:'仅模拟能力检查，未联网检索',local,requests:0}
  }

  const time=(n,duration)=>Number.isFinite(n)&&n>=0&&n<=duration
  function timeline(input){
    fields(input,['duration','coverage','entries'])
    const {duration,coverage,entries}=input
    if(!Number.isFinite(duration)||duration<=0||!Array.isArray(coverage)||coverage.length>512||
      !Array.isArray(entries)||entries.length>512)throw Error('请核对时长与片段数量，每批至多 512 段。')
    const ranges=coverage.map(pair=>{
      if(!Array.isArray(pair)||pair.length!==2||!pair.every(n=>time(n,duration))||pair[0]>=pair[1])
        throw Error('覆盖区间须提供有效的起止秒数。')
      return [...pair]
    }).sort(([a],[b])=>a-b)
    const covered=[],gaps=[]
    // 跳转前后绝不补齐空档。重播与相邻片段取并集，时间均为素材秒数，倍速不改变时间轴。
    for(const [start,end] of ranges){
      const last=covered.at(-1)
      if(last&&last[1]>=start)last[1]=Math.max(last[1],end)
      else covered.push([start,end])
    }
    let cursor=0
    for(const [a,b] of covered){
      if(a>cursor)gaps.push([cursor,a])
      cursor=b
    }
    if(cursor<duration)gaps.push([cursor,duration])
    const clips=entries.map(entry=>{
      fields(entry,['kind','start','end','text'])
      const {kind,start,end=null}=entry
      if(!['subtitle','frame','note'].includes(kind)||!time(start,duration)||kind==='subtitle'&&end===null||
        end!==null&&(!time(end,duration)||end<=start))throw Error('请核对证据类型与时间点。')
      const text=intent.plain(entry.text)
      if(text.length>512)throw Error('请把长字幕分成每条 512 字以内的片段。')
      // 区间采用左闭右开。手工笔记不证明已经观看，也无需补造一段观看时长。
      const seen=covered.some(([a,b])=>a<=start&&(end===null?start<b:end<=b))
      return {kind,start,end,text,coverage:kind==='note'?'manual':seen?'covered':'gap'}
    })
    return {duration,covered,gaps,clips,coveredSeconds:covered.reduce((n,[a,b])=>n+b-a,0)}
  }
  function fromClip(input,index,pack,options){
    const {clips}=timeline(input)
    const clip=Number.isSafeInteger(index)&&clips[index]
    if(!clip||clip.coverage==='gap')throw Error('请选择已覆盖的完整片段或手动时间点。')
    const source=options.source||{}
    fields(source,['title','url','author','date','checked','patch','mode','note','counter'])
    const label={subtitle:'字幕',frame:'人工画面标注',note:'手动笔记'}[clip.kind]
    // 只送玩家选中这一条给草稿。时间和原始主张来自对应片段，不能由旁注覆盖。
    return draft.create(clip.text,pack,{...options,source:{...source,kind:'video',start:clip.start,
      end:clip.end,claim:clip.text,note:label+(source.note?' · '+source.note:'')}})
  }
  const api=Object.freeze({simulate,timeline,fromClip})
  root.HexAgentResearch=api
  if(node)module.exports=api
})(globalThis)
