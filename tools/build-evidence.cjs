'use strict'
// 将两个独立测试结果按稳定编号、行修订与包摘要对齐。资料标签、是否可预选和实机状态分别记录。
const fs=require('node:fs')
const C=require('./build-catalog.cjs'),P=require('../app/build-package.cjs'),B=require('../app/build-match.js')
const check=(v,msg)=>{if(!v)throw Error(msg)}
const cell=s=>String(s).replaceAll('|','\\|').replace(/[\r\n]/g,' ')
function report(pack,desktop,follow){
  const sum=P.digest(P.encode(pack))
  function indexed(proof,scope){
    check(proof?.version===pack.version&&proof.sha256===sum,scope+' 对应的数据包不同')
    check(Array.isArray(proof.rows)&&proof.rows.length===pack.builds.length,scope+' 条目数不符')
    const index=new Map(proof.rows.map(r=>[r.uid,r]))
    check(index.size===pack.builds.length,scope+' 有重复 ID')
    for(const b of pack.builds){
      const r=index.get(b.id)
      check(r&&r.hero===b.hero&&r.status===b.status&&r.revision===b.revision,scope+' 英雄、证据或版本不符 '+b.id)
    }
    return index
  }
  const ui=indexed(desktop,'主窗'),auto=indexed(follow,'跟局')
  const rows=[],heroes=new Set()
  let eligible=0
  for(const b of pack.builds){
    const d=ui.get(b.id),a=auto.get(b.id),id=b.id
    const blocked=['invalid','review'].includes(b.status)
    if(blocked){
      check(d.isolated===true&&a.isolated===true&&!d.reviewed&&!a.readback,id+' 不能预选')
    }else{
      const groups=B.groupsOf(b).length
      check(!d.isolated&&d.reviewed===true&&Number.isInteger(d.checks)&&d.checks>=0&&typeof d.complete==='boolean',id+' 主窗回读不完整')
      check((groups||b.side.length)?[3,4].includes(d.slots):d.slots===undefined,id+' 桌面卡位记录不符')
      check((d.gear??0)===b.gear.length,id+' 主窗必需装备数量不符')
      check(!a.isolated&&a.readback===true&&JSON.stringify(a.slots)==='[3,4]'&&a.groups===groups&&a.gear===b.gear.length,
        id+' 跟局卡位、条件或回读不完整')
      heroes.add(b.heroId);eligible++
    }
    const proof=blocked?['隔离','隔离','隔离']:['可选',d.slots?d.slots+' 列':'无关联卡',a.groups+' 组 / '+a.gear+' 件']
    const source=[b.hero+' · '+b.name,id,b.revision,B.labels[b.status]]
    rows.push('| '+[...source,...proof,'待验'].map(cell).join(' | ')+' |')
  }
  return ['# 逐流派接入与回读核对','',
    '国服常规 '+pack.gamePatch+'，流派库 '+pack.version+'，共 '+pack.builds.length+' 条。'+heroes.size+
    ' 位英雄有 '+eligible+' 条通过双路径回读，另 '+(pack.builds.length-eligible)+' 条两侧均隔离。','',
    '完整数据包 SHA-256 为 \u0060'+sum+'\u0060。两个结果逐项核对包摘要、英雄、稳定 ID、行修订和证据等级。','',
    '- 可选表示能在本版预选并跟踪。单例与社区案例仍按原证据展示。整体热度、强度和实战成型要另行举证。',
    '- 主窗为[真实界面离线演练](../../tests/build-roster-smoke.cjs)，列数来自实际候选回放。每条可选行均保存并重新打开复盘。',
    '- [自动跟局](../../tests/build-automatic-roster.test.cjs)使用合成的本人数据和卡面，逐条对照三列与四列。格内为必需强化组数和必需装备件数。零组允许无核心。已验证买入与移除、阵亡与复活、锁版和历史回读。',
    '- 两项测试都不证明游戏识别率或窗口可见性。Windows 一栏只保留待验，实机证据单独记录。复现步骤见[维护说明](BUILD_CATALOG.md)。','',
    '| 英雄与流派 | ID | 修订 | 资料结论 | 预选 | 主窗 | 自动跟局 | Windows |',
    '| --- | --- | ---: | --- | --- | --- | --- | --- |',...rows,''].join('\n')
}
function read(file){
  const st=fs.statSync(file)
  check(st.isFile()&&st.size>0&&st.size<=8*1024*1024,'验收文件大小或类型不符')
  return JSON.parse(fs.readFileSync(file,'utf8'))
}
if(require.main===module){
  try{
    const [desktop,follow,expected]=process.argv.slice(2)
    check(desktop&&follow&&process.argv.length<=5,'请传入桌面和跟局的两份 JSON，可选第三个参数为已生成的核对表')
    const result=report(C.compile(),read(desktop),read(follow))
    if(expected)check(fs.readFileSync(expected,'utf8').replace(/\r\n/g,'\n')===result,'现有核对表与本次验收不同')
    else process.stdout.write(result)
  }catch(e){console.error(e.message);process.exitCode=1}
}
module.exports={report}
