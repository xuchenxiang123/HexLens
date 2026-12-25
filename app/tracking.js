'use strict'
// 纯事件模型，同时供 Windows 读取器、合成演练及测试使用。绝不把 OCR 原文放进复盘。
;((root)=>{
const norm=x=>typeof x==='string'?x.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''):''
const names=slots=>slots.map(s=>s.name)
const eq=(a,b)=>a&&b&&a.length===b.length&&a.every((c,i)=>c.name===b[i].name&&Math.abs(c.x-b[i].x)<.025&&Math.abs(c.y-b[i].y)<.04)
const rectOk=r=>r&&[r.x,r.y,r.w,r.h].every(n=>Number.isInteger(n)&&Math.abs(n)<65536)&&r.w>=640&&r.h>=360&&r.w<=12000&&r.h<=5000
const keyFor=r=>[r.x,r.y,r.w,r.h].join(',')
function dictionary(labels){
  const map=new Map()
  for(const name of labels){
    const k=norm(name)
    if(k)map.set(k,map.has(k)?null:name)
  }
  return map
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
    const name=map.get(norm(l.text))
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
class Tracker{
  constructor(labels){
    this.map=dictionary(labels)
    this.reset()
  }
  reset(){
    this.box='';this.seq=-1;this.lastAt=0;this.pending=null;this.streak=0
    this.current=null;this.tap=null;this.blanks=0;this.lastTrusted=0;this.blankAt=0
  }
  get armed(){return !!this.current && this.streak>=2 && !this.tap && eq(this.current,this.pending)}
  click(point,ms){
    if(!this.armed||ms-this.lastTrusted>1150||ms<this.lastTrusted)return
    if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return
    const pitch=(this.current.at(-1).x-this.current[0].x)/(this.current.length-1)
    // 只在卡面中央取证。排除列间空隙、重投按钮、面板收起按钮及上下操作栏。
    const slot=this.current.find(c=>Math.abs(point.x-c.x)<pitch*.385&&
      point.y>=Math.max(.305,c.y-.125)&&point.y<=Math.min(.685,c.y+.215))
    if(slot)this.tap={name:slot.name,at:ms}
  }
  frame(msg,ms){
    const {rect,lines,seq}=msg
    if(!rectOk(rect)||!Number.isSafeInteger(seq)||seq<0){
      this.reset();return {kind:'clear'}
    }
    const k=keyFor(rect)
    const reset=this.box&&(this.box!==k||ms-this.lastAt>2100||ms<this.lastAt||seq<this.seq)
    if(reset)this.reset()
    this.box=k
    // 图像指纹缓存心跳只维持进程存活，不能成为第二次独立证据。
    if(this.seq===seq){
      if(ms-this.lastAt>1700){this.reset();return {kind:'clear'}}
      return null
    }
    this.lastAt=ms;this.seq=seq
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
const api={Tracker,layout,dictionary,rectOk}
if(typeof module!=='undefined')module.exports=api
else root.HexTrack=api
})(globalThis)

