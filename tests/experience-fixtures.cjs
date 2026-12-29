'use strict'
// 隔离样例只装入主控首批原始行。真实查表、对局、预选和评分均复用应用模块。
const fs=require('node:fs'),path=require('node:path')
for(const name of ['data','engine','session','insights','card-tips','build-calculations','build-match','build-runtime'])
  require('../app/'+name+'.js')
const legacy=require('../app/paths.js')
const D=globalThis.HEX_DATA,M=globalThis.Match
const base=require('../data/mechanics.json')
const {legacyId}=require('../app/build-schema.js')
const version=require('../data/build-version.json')
const builds=fs.readFileSync(path.join(__dirname,'../data/builds/pilots.jsonl'),'utf8').trim().split('\n')
  .map(line=>{
    const r=JSON.parse(line),heroId=M.getHero(r.hero).id
    const id='h'+heroId+'-'+r.id
    return {aliases:[],status:'theory',...r,heroId,patch:version.patch,id,legacyId:legacyId(heroId,id)}
  })
const runtime=HexBuildRuntime.create(legacy,{...version,base,builds})
const paths=globalThis.HexPaths=runtime.paths
const draft=require('../app/draft.js'),hud=require('../app/hud.js')
const experience=require('../app/experience-paths.js')
const frame=(name,items=[],time=100,isDead=false)=>({mode:'KIWI',time,isDead,blue:[{name,items,itemIds:[]}],red:[]})
function play(id,props={}){
  const flow=builds.find(r=>r.id===id)
  if(!flow)throw Error('样例中缺少 '+id)
  const hero=flow.hero
  const s=M.live(frame(hero,props.items),M.blank())
  runtime.pin(s)
  const choice={hero,pathId:flow.legacyId||flow.id,name:flow.name,round:9,edition:paths.edition}
  const plan=draft.handoff(D,choice,s,{state:'playing',round:9})
  if(plan.pathId!==choice.pathId||!plan.edition)throw Error('预选未交接 '+JSON.stringify(plan))
  return Object.assign(s,{pathId:plan.pathId,pathEdition:plan.edition},props)
}
const view=s=>paths.evaluate(D,s)
const row=s=>view(s).active
function ashe(hasteE=0,hasteR=0){
  const s=play('h22-ashe',{picked:['大法师'],items:['残疫']})
  s.buildInputs={'h22-ashe':{check0:true,check1:true,rankE:4,rankR:3,hasteE,hasteR}}
  return s
}
function offers(count){
  const names=count===3?['巨像的勇气','装甲冲击','吞噬灵魂']:['装甲冲击','灵魂虹吸','吞噬灵魂','回归基本功']
  const s=play('h412-thresh',{candidates:names}),result=Engine.analyze(D,s)
  return {s,result,names,data:hud.build(s,result,view(s),{names})}
}
module.exports={experience,D,M,draft,paths,legacy,hud,runtime,frame,play,view,row,ashe,offers,builds}
