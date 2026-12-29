'use strict'
// 纯事件模型，同时供 Windows 读取器、合成演练及测试使用。绝不把 OCR 原文放进复盘。
;((root)=>{
const fold=x=>typeof x==='string'?x.normalize('NFKC').toLowerCase().replace(/\s+/gu,''):''
const norm=x=>fold(x).replace(/[^\p{L}\p{N}]/gu,'')
const names=slots=>slots.map(s=>s.name)
const eq=(a,b)=>a&&b&&a.length===b.length&&a.every((c,i)=>c.name===b[i].name&&Math.abs(c.x-b[i].x)<.025&&Math.abs(c.y-b[i].y)<.04)
const rectOk=r=>r&&[r.x,r.y,r.w,r.h].every(n=>Number.isInteger(n)&&Math.abs(n)<65536)&&r.w>=640&&r.h>=360&&r.w<=12000&&r.h<=5000
const keyFor=r=>[r.x,r.y,r.w,r.h].join(',')
function dictionary(labels){
  const map=new Map()
  // 保留旧版 layout 的简化键，另建精确索引。不能把带感叹号的独立卡片归入同一个名称。
  map.exact=new Set()
  map.folded=new Map()
  const insert=(index,key,name)=>{
    if(key)index.set(key,index.has(key)&&index.get(key)!==name?null:name)
  }
  function add(text,name){
    insert(map.folded,fold(text),name)
    insert(map,norm(text),name)
  }
  for(const name of labels){
    if(typeof name!=='string'||!fold(name))continue
    map.exact.add(name)
    add(name,name)
  }
  // 旧截图只允许映射到本次词表中的有效名称，历史名称不能独立进入推荐。
  if(map.exact.has('海牛阿福的勇士'))add('任务：海牛阿福的勇士','海牛阿福的勇士')
  return map
}
function resolve(map,text){
  if(typeof text!=='string'||!text||text.length>180)return null
  if(map.exact?.has(text))return text
  const key=fold(text)
  if(map.folded?.has(key))return map.folded.get(key)
  const simple=key.replace(/[^\p{L}\p{N}]/gu,'')
  // 即使新词表只留下其中一张，也不能把另一张历史卡名简化后映射到幸存卡。
  if(simple==='罪恶快感')return null
  return map.get(simple)??null
}
// 只接纳同一水平带、中心对称且近似等距的完整三/四列。不能用列序号填充缺失项。
function layout(lines,map,rect,previous){
  const hits=[]
  let occupied=false
  if(!Array.isArray(lines)||lines.length>128)return {invalid:true}
  for(const l of lines){
    if(!l||![l.x,l.y,l.w,l.h].every(Number.isFinite)||typeof l.text!=='string'||l.text.length>180)continue
    const x=l.x+l.w/2, y=l.y+l.h/2
    if(l.w<=0||l.w>.35||l.h<.008||l.h>.092||x<.03||x>.97||y<.245||y>.67)continue
    const key=norm(l.text)
    // 保持旧无面板协议对同键不同原名的保守判定，同时校验换版后已失效的卡名。
    const name=map.get(key)&&resolve(map,l.text)
    if(!name){
      // 字典未命中也可能是换卡动画或错字。原卡位仍有文字就不能当作面板消失。
      // 只核对标题中心，避开战斗伤害跳字和其他位置的界面文字。
      if(previous?.some(c=>Math.abs(x-c.x)<.035&&Math.abs(y-c.y)<.032)&&/\p{L}/u.test(l.text))occupied=true
      continue
    }
    hits.push({name,x,y})
  }
  const groups=[]
  for(const h of hits){
    const row=hits.filter(c=>Math.abs(c.y-h.y)<.032).sort((a,b)=>a.x-b.x)
    const n=row.length
    if((n!==3&&n!==4)||new Set(names(row)).size!==n)continue
    const span=row[n-1].x-row[0].x
    const step=span/(n-1)
    if(Math.abs((row[0].x+row[n-1].x)/2-.5)>.034||step*rect.w/rect.h<.16||step*rect.w/rect.h>.54)continue
    if(row.some((c,i)=>Math.abs(c.x-(row[0].x+i*step))>.15*step))continue
    if(!groups.some(g=>eq(g,row)))groups.push(row)
  }
  return {row:groups.length===1?groups[0]:null,partial:occupied||hits.length>0}
}

// 已见过的旧版标题可能沿用其他卡的图标。只在本局词表未命中时调用，允许以后同名回归。
const retired=new Set(['砍伤','无休回复','接二连三','虚空裂隙','裁决使'])
function excludedTitle(text){
  if(/碎片$/u.test(norm(text)))return 'shard'
  return retired.has(fold(text))?'retired':null
}
// 视觉检测提供独立的卡位坐标。不能按识别出的标题数量重新分列，否则缺字会把四选一挤成三选一。
function fuse(map,name,icon,match){
  const hit=match&&icon?match(icon):null
  if(!hit||!hit.strong)return name?{name,via:'text'}:null
  if(name)return hit.names.includes(name)?{name,via:'both'}:null
  if(hit.names.length!==1||!map.exact.has(hit.names[0]))return null
  return {name:hit.names[0],via:'icon'}
}
function panelRow({rect,lines,columns:n,centers,changed=[],icons},map,match){
  if((n!==3&&n!==4)||!Array.isArray(centers)||centers.length!==n||
    !Array.isArray(changed)||changed.length>n||changed.some(i=>!Number.isInteger(i)||i<0||i>=n)||
    !Array.isArray(lines)||lines.length>128)return null
  if(centers.some(x=>!Number.isFinite(x)||x<.03||x>.97))return null
  const pitch=(centers[n-1]-centers[0])/(n-1)
  if(centers.some((x,i)=>Math.abs(x-centers[0]-i*pitch)>.15*pitch)||
    Math.abs((centers[0]+centers[n-1])/2-.5)>.034||pitch*rect.w/rect.h<.16||pitch*rect.w/rect.h>.54)return null
  const hits=centers.map(()=>[])
  const shards=new Set(),blocked=new Set()
  const usable=match&&Array.isArray(icons)&&icons.length===n
  for(const line of lines){
    if(!line||![line.x,line.y,line.w,line.h].every(Number.isFinite)||typeof line.text!=='string')return null
    const x=line.x+line.w/2,y=line.y+line.h/2
    if(line.w<=0||line.w>pitch*1.08||line.h<.008||line.h>.092||y<.325||y>.5)continue
    const index=centers.findIndex(cx=>Math.abs(cx-x)<Math.min(.044,pitch*.22))
    if(index<0)continue
    const name=resolve(map,line.text)
    if(name)hits[index].push({name,y})
    else {
      const excluded=excludedTitle(line.text)
      if(excluded==='shard')shards.add(index)
      else if(excluded)blocked.add(index)
    }
  }
  // 属性碎片也使用三列卡框。两列独立出现该后缀时撤销提示和点击，即使另一列误中词库。
  if(shards.size>=2)return null
  // 同列多标题、同名多列均只丢弃有歧义的槽位。说明文字即使误中词典也不能跨行补牌。
  const unique=hits.map(list=>list.length===1?list[0]:null)
  const ys=unique.filter(Boolean).map(s=>s.y).sort((a,b)=>a-b)
  const y=ys.length?ys[Math.floor(ys.length/2)]:.41
  const aligned=unique.map(s=>s&&Math.abs(s.y-y)<.032&&
    unique.filter(c=>c?.name===s.name).length===1?s:null)
  // 不用图标补齐有矛盾的文字。同图或强证据冲突时保留空位，不能跨列挪动。
  const slots=centers.map((x,i)=>{
    const text=aligned[i]
    const slot={x,y:text?.y??y,name:text?.name||''}
    if(!usable)return slot
    if(shards.has(i)||blocked.has(i)||(hits[i].length&&!text))return {...slot,name:''}
    const result=fuse(map,slot.name,icons[i],match)
    return result?{...slot,...result}:{...slot,name:''}
  })
  return slots.map(s=>s.name&&slots.some(c=>c!==s&&s.name===c.name)?{x:s.x,y:s.y,name:''}:s)
}

// 读取器通常每 185ms 采样，稳定时最多约 810ms 才重新 OCR。缓存心跳不能刷新点击时效。
const freshMs=900,releaseMs=320,closeDelayMs=650,closedSpanMs=750
class Tracker{
  constructor(labels,match=null){
    this.match=match
    this.map=dictionary(labels)
    this.reset()
  }
  reset(){
    this.box='';this.seq=-1;this.lastAt=0;this.visual=false
    this.discard()
  }
  discard(){
    this.visible=null;this.pending=null;this.streak=0
    this.current=null;this.tap=null;this.blanks=0;this.lastTrusted=0;this.blankAt=0
  }
  get armed(){return !!this.current && this.streak>=2 && !this.tap && eq(this.current,this.pending)}
  click(point,ms){
    if(!this.armed||!Number.isFinite(ms)||ms-this.lastTrusted>(this.visual?freshMs:1150)||ms<this.lastTrusted)return
    if(!Number.isFinite(point?.x)||!Number.isFinite(point?.y))return
    const pitch=(this.current.at(-1).x-this.current[0].x)/(this.current.length-1)
    // 只在卡面中央取证。排除列间空隙、重投按钮、面板收起按钮及上下操作栏。
    const slot=this.current.find(c=>Math.abs(point.x-c.x)<pitch*.385&&
      point.y>=Math.max(.305,c.y-.125)&&point.y<=Math.min(.685,c.y+.215))
    if(slot)this.tap={name:slot.name,at:ms}
  }
  // 只撤销证据，不推进序号和确认次数。待识别列的旧名称即使相同也必须重新确认。
  refresh(changed,all){
    if(!this.visual||!this.pending)return null
    const n=this.pending.length
    if(!all&&(!Array.isArray(changed)||!changed.length||changed.length>n||
       changed.some(i=>!Number.isInteger(i)||i<0||i>=n))){
      this.discard()
      return {kind:'clear',obscured:true}
    }
    const remove=(s,i)=>all||changed.includes(i)?{x:s.x,y:s.y,name:''}:s
    this.current=this.tap=null;this.streak=this.blanks=0
    this.pending=this.pending.map(remove)
    if(!this.visible)return null
    this.visible=this.visible.map(remove)
    return {kind:'partial',slots:this.visible}
  }
  panelFrame(msg,ms,reset){
    const hide=()=>{
      const active=reset||this.visible||this.current
      this.discard()
      return active?{kind:'clear'}:null
    }
    if(msg.panel==='closed'){
      // 仅由独立的视觉关闭证据触发。非空 OCR、变化列或状态缺失与关闭矛盾，直接撤回点击。
      if(!Array.isArray(msg.lines)||msg.lines.length||
        (msg.changed!==undefined&&(!Array.isArray(msg.changed)||msg.changed.length))||
        !this.current||!this.tap||ms<this.tap.at||ms-this.tap.at>2550)return hide()
      if(!this.blanks){
        if(ms-this.tap.at>closeDelayMs)return hide()
        this.blankAt=ms
        this.pending=null;this.visible=null;this.streak=0
      }
      this.blanks++
      if(this.blanks<3||ms-this.blankAt<closedSpanMs)return this.blanks===1?{kind:'uncertain'}:null
      const event={kind:'guess',name:this.tap.name,slots:this.current}
      this.discard()
      return event
    }
    // 未知或遮挡立即撤销。松手前短暂保留的同一排不算重开，也不延长关闭期限。
    if(msg.panel!=='open')return hide()
    const row=panelRow(msg,this.map,this.match)
    if(!row)return hide()
    if(this.tap&&!this.blanks&&ms>=this.tap.at&&ms-this.tap.at<=releaseMs&&
       !msg.changed?.length&&eq(this.current,row))return null
    this.tap=null;this.blanks=0
    const before=this.pending
    const sameGrid=before&&before.length===row.length&&row.every((s,i)=>Math.abs(s.x-before[i].x)<.025)
    const slots=row.map((s,i)=>{
      const confirmed=sameGrid&&!msg.changed?.includes(i)&&s.name&&
        before[i].name===s.name&&Math.abs(before[i].y-s.y)<.032
      return confirmed?s:{...s,name:''}
    })
    this.pending=row
    this.current=slots.every(s=>s.name)?slots:null
    this.streak=this.current?2:1
    if(this.current)this.lastTrusted=ms
    if(eq(this.visible,slots)&&slots.every((s,i)=>s.via===this.visible[i].via))return null
    // 只有卡框没有可读标题时，也可在连续两帧稳定后提示“识别中”。不授权点击，不填充候选。
    const emptyPanel=sameGrid&&!row.some(s=>s.name)&&!before.some(s=>s.name)
    if(!this.visible&&!slots.some(s=>s.name)&&!emptyPanel)return reset?{kind:'clear'}:null
    this.visible=slots
    return {kind:this.current?'offer':'partial',slots}
  }
  frame(msg,ms){
    const {rect,lines,seq}=msg??{}
    if(!rectOk(rect)||!Number.isSafeInteger(seq)||seq<0||!Number.isFinite(ms)){
      this.reset();return {kind:'clear'}
    }
    const k=keyFor(rect)
    const visual=msg.panel!==undefined
    const reset=this.box&&(this.box!==k||this.visual!==visual||ms-this.lastAt>2100||ms<this.lastAt||seq<this.seq)
    if(reset)this.reset()
    this.box=k;this.visual=visual
    // 图像指纹缓存心跳只维持进程存活，不能成为第二次独立证据。
    if(this.seq===seq){
      if(ms-this.lastAt>1700){this.reset();return {kind:'clear'}}
      if(visual&&this.pending&&!this.tap&&ms-this.lastAt>freshMs){
        this.discard()
        return {kind:'clear'}
      }
      return null
    }
    this.lastAt=ms;this.seq=seq
    if(visual)return this.panelFrame(msg,ms,reset)
    const {row,partial,invalid}=layout(lines,this.map,rect,this.current)
    if(invalid){this.reset();return {kind:'clear'}}
    if(this.tap&&ms-this.tap.at>2550)this.tap=null
    if(row){
      this.blanks=0
      const changed=this.current&&!eq(this.current,row)
      if(changed || (this.tap&&(!this.pending||ms-this.tap.at>650)))this.tap=null
      this.streak=eq(this.pending,row)?this.streak+1:1
      this.pending=row
      if(this.streak<2) {
        if(changed){this.current=null;return {kind:'clear'}}
        return reset?{kind:'clear'}:null
      }
      this.lastTrusted=ms
      // uncertain 会清空提示层但保留 current 以核对选卡。断帧后重获两帧时必须重新公布。
      if(this.streak>2&&eq(this.current,row))return null
      this.current=row
      return {kind:'offer',slots:row}
    }
    this.streak=0;this.pending=null
    if(!this.current)return reset?{kind:'clear'}:null
    if(partial){
      // 缺失一列也可能是单卡刷新或遮挡，立即撤销点击证据，不能拿旧卡补位。
      this.tap=null;this.blanks=0
      if(ms-this.lastTrusted>=950){this.current=null;return {kind:'clear'}}
      return {kind:'uncertain'}
    }
    if(!this.blanks)this.blankAt=ms
    this.blanks++
    if(this.blanks<2||ms-this.blankAt<260)return {kind:'uncertain'}
    const event=this.tap&&this.blankAt-this.tap.at>=0&&this.blankAt-this.tap.at<=1050?
      {kind:'guess',name:this.tap.name,slots:this.current}:{kind:'clear'}
    this.current=null;this.tap=null
    return event
  }
}
const api={Tracker,layout,dictionary,resolve,rectOk,panelRow,fuse,excludedTitle}
if(typeof module!=='undefined')module.exports=api
else root.HexTrack=api
})(globalThis)

