'use strict'
// 生成逐英雄核查索引。来源覆盖与追踪能力分开，不从“有数据”推断已通过测试。
const {compile}=require('./build-catalog.cjs')
const B=require('../app/build-match.js')
function coverage(pack,pilots){
  const first=[...new Set(pilots.builds.map(r=>r.heroId))]
  const ids=first.concat(pack.base.heroes.map(h=>h.id).filter(id=>!first.includes(id)).sort((a,b)=>a-b))
  const lines=['# 逐英雄核查索引','',
    '客户端 '+pack.patch+'，游戏 '+pack.gamePatch+'，流派库 '+pack.version+'。下列批次按首 12 位和其余英雄编号排列。模型测试结果另见[验收矩阵](TEST_MATRIX.md)。',
    '“基础”列只计有机制依据、无刚需卡并匹配本版国服三件套样本的路线。其余流派按证据逐条标明。所有计数均为资料核对，不能推断实际对局效果。','',
    '来源索引见[首批](data-research/D1-PILOTS.md)、[第 1 组](research-amber.md)、[第 2 组](research-jade.md)和[第 3 组](research-azure.md)。后续增量见[核收记录](REVISIONS.md)，运行情况见[逐条验证](ROSTER_VERIFICATION.md)。',
    '','| 批次 | 英雄 | 基础 | 逐条 ID 与证据 | 追踪 |','| --- | --- | ---: | --- | --- |']
  for(const [i,id] of ids.entries()){
    const rows=pack.builds.filter(r=>r.heroId===id)
    const basic=rows.filter(r=>!B.groupsOf(r).length&&r.sample&&['theory','verified'].includes(r.status)).length
    const calc=[...new Set(rows.filter(r=>!['review','invalid'].includes(r.status)).flatMap(r=>r.calculators.map(c=>globalThis.HexCalculations.registry[c.kind])))]
    const batch=i<12?12:i<50?50:i<100?100:ids.length
    const names=rows.map(r=>r.id+' '+r.name+'（'+B.labels[r.status]+'）').join('、')
    lines.push('| '+batch+' | '+id+' '+pack.base.heroes.find(h=>h.id===id).name+' | '+basic+' | '+names+' | '+['清单',...calc].join('、')+' |')
  }
  return lines.join('\n')+'\n'
}
if(require.main===module)process.stdout.write(coverage(compile(),compile({pilot:true})))
module.exports={coverage}
