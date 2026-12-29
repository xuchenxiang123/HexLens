'use strict'
// 读取预先下载的固定版本快照，不从“最新”地址隐式换版。只取结构化事实与差异指纹。
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
require('../app/data.js')
require('../app/card-tips.js')
const legacy=require('../app/paths.js'),shows=require('../app/shows.js')
const catalog=require('../mcp/catalog.json')
const config=require('../data/build-version.json')
const {overrides,charges,upgrades,parameters,balance}=require('../data/build-rules.json')
const D=globalThis.HEX_DATA
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex')
const round=n=>Number(n.toFixed(5))
const unique=a=>[...new Set(a)]
const requireThat=(v,msg)=>{if(!v)throw Error(msg)}
function collect(dir){
  const read=file=>JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'))
  const champs=read('championFull.json'),items=read('item.json'),augments=read('cherry-augments.json')
  const strings=read('game_zh_cn_data_menu_en_us_lol.stringtable.json').entries
  const {patch,lexicon}=config
  // 同一个字段在客户端不同记录中大小写不一致。只认常规 Kiwi，不混入 ARAM、竞技场和经典版。
  const mode=record=>record?.Kiwi||record?.KIWI||record?.kiwi
  const modeData=m=>Object.fromEntries((mode(m?.DataValuesModeOverride)?.SpellDataValues||[])
    .map(x=>[x.name,x.values.map(round)]))
  const profile=m=>m&&[m.DataValues,m.mSpellCalculations,m.mAmmoRechargeTime,m.mMaxAmmo,m.mEffectAmount,
    modeData(m),mode(m['{f9c2333e}']),mode(m['{b08bc498}']),mode(m['{66185ec4}'])]
  requireThat(D.version===patch&&D.seq===lexicon&&catalog.version===patch&&catalog.seq===lexicon,'本地统计或编号表与配置不一致')
  requireThat(champs.version===config.baseVersion.split('-')[0]&&items.version===champs.version,'英雄、装备和基础版本不一致')
  const byId=new Map(Object.values(champs.data).map(c=>[+c.key,c]))
  requireThat(byId.size===D.champions.length,'英雄表有增删，请重新核对研究范围')
  const heroes=D.champions.map(h=>{
    const c=byId.get(h.id),key=c.id.toLowerCase()
    requireThat(/^[a-z0-9]+$/.test(key)&&c.spells.length===4,'无效英雄 '+h.name)
    const file='game_data_characters_'+key+'_'+key+'.bin.json'
    const raw=Object.values(read(file))
    const related=raw.filter(t=>t?.mSpell&&!c.spells.some(s=>s.id===t.mScriptName))
    const spells={P:{name:c.passive.name,fingerprint:hash([c.passive.description,related.map(t=>[t.mScriptName,profile(t.mSpell)])])}}
    // 二段技能和被动常用单独脚本。跟踪从属脚本，下次改版即使基础面板相同也会触发复核。
    const aux=related.filter(t=>Object.keys(modeData(t.mSpell)).length)
    if(aux.length)spells.P.modeValues=Object.fromEntries(aux.map(t=>[t.mScriptName,modeData(t.mSpell)]))
    for(const [i,s] of c.spells.entries()){
      const bin=raw.find(t=>t?.mScriptName===s.id)?.mSpell
      requireThat(bin&&s.maxrank===s.cooldown.length,'未匹配技能 '+s.id)
      const levels=values=>values.slice(1,s.maxrank+1).map(round)
      // 部分角色保留了旧 cooldownTime。以现版 Cooldown.values 与 Data Dragon 等级表比对。
      if(bin.Cooldown?.values)requireThat(levels(bin.Cooldown.values).every((v,i)=>v===round(s.cooldown[i])),'冷却差异 '+s.id)
      const skill={name:s.name,ranks:s.maxrank,cooldown:s.cooldown.map(round),
        fingerprint:hash([s.description,s.tooltip,profile(bin)]),...overrides[s.id]}
      const override=mode(bin['{f9c2333e}'])
      if(override)skill.modeCooldown=levels(override.value)
      if(Object.keys(modeData(bin)).length)skill.modeValues={[s.id]:modeData(bin)}
      if(s.id==='SorakaW')requireThat(modeData(bin).PercentHealthCost[1]===parameters.soraka.cost,'星之灌注模式耗血变化')
      if(s.id==='SonaW'){
        const d=spells.P.modeValues.SonaPassive
        requireThat(d.AccelerandoCap[1]===parameters.accelerando.cap&&d.AccelerandoUltCDR[1]===parameters.accelerando.refund,'渐入佳音模式参数变化')
      }
      if(charges.includes(s.id)){
        skill.capacity=levels(bin.mMaxAmmo);skill.recharge=levels(bin.mAmmoRechargeTime)
        requireThat(skill.capacity.every(v=>Number.isInteger(v)&&v>0)&&skill.recharge.every(v=>v>0),'无效充能 '+h.name+s.id)
      }
      spells['QWER'[i]]=skill
    }
    return {id:h.id,name:h.name,title:h.title,en:h.en,aliases:unique(h.keywords.split(',').filter(Boolean)),spells,
      url:'https://raw.communitydragon.org/'+patch+'/game/data/characters/'+key+'/'+key+'.bin.json'}
  })
  const cards=Object.entries(catalog.augments).map(([k,name])=>{
    const id=+k,rarity=D.rarities[name],cue=legacy.cues[name]||HexCardTips[name]
    const entry=augments.find(a=>a.id===id&&a.nameTRA===name)
    requireThat(entry?.rarity?.slice(1).toLowerCase()===rarity&&cue,'强化不匹配 '+name)
    const key=entry.augmentNameId.toLowerCase()
    const texts=['kiwi','cherry'].flatMap(m=>['description','tooltip','cd_description'].map(t=>strings[m+'_augment_'+key+'_'+t]))
    return {id,name,rarity,cue,fingerprint:hash([entry.augmentNameId,texts,cue])}
  })
  const plain=t=>t.replace(/<[^>]*>/g,'').trim()
  const equipment=Object.entries(catalog.items).map(([k,name])=>{
    const raw=items.data[k]
    requireThat(raw?.name===name,'装备编号不匹配 '+name)
    const stats=(raw.description.match(/<stats>(.*?)<\/stats>/is)?.[1]||'').split(/<br\s*\/?>/i).map(plain).filter(Boolean)
    const passives=unique(Array.from(raw.description.matchAll(/<(passive|active)>(.*?)<\/\1>/gi),m=>plain(m[2])).filter(Boolean))
    return {id:+k,name,stats,passives,fingerprint:hash([raw.stats,raw.description,raw.gold.total])}
  })
  return {heroes,cards,items:equipment,shows:shows.list(patch),parameters,upgrades,balance}
}
if(require.main===module){
  const [, ,dir,out]=process.argv
  if(!dir||!out)throw Error('用法 node tools/build-base.cjs 快照目录 输出.json')
  const base=collect(dir)
  fs.writeFileSync(out,JSON.stringify(base,null,2)+'\n',{flag:'wx'})
  console.log('英雄',base.heroes.length,'强化',base.cards.length,'装备编号',base.items.length,'演出',base.shows.length)
}
module.exports={collect}
