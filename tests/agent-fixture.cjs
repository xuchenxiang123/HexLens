'use strict'
// 只组装本地试点行供测试，身份与版本由项目文件提供。正式入口由主控校验并锁版。
const fs=require('node:fs'),path=require('node:path')
for(const name of ['data','engine','session','paths','coach','build-calculations','build-match','build-runtime'])
  require('../app/'+name+'.js')
const base=require('../data/mechanics.json'),version=require('../data/build-version.json')
const pilots=fs.readFileSync(path.join(__dirname,'../data/builds/pilots.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s))
const builds=pilots.map(r=>{
  const heroId=base.heroes.find(h=>h.name===r.hero).id
  return {aliases:[],status:'theory',...r,heroId,patch:version.patch,id:'h'+heroId+'-'+r.id,
    ...(['ashe','thresh','barrel'].includes(r.id)?{legacyId:r.id}:{})}
})
const pack={...version,base,builds}
const runtime=HexBuildRuntime.create(HexPaths,pack)
const view=s=>runtime.paths.evaluate(HEX_DATA,s)
const ashe=()=>({...Match.blank(),hero:'艾希',pathId:'ashe'})
module.exports={pack,pilots,runtime,view,ashe}
