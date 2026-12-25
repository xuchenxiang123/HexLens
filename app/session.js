'use strict'
;(() => {
  const db=globalThis.HEX_DATA
  const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const lookup=new Map()
  for(const c of db.champions)for(const k of [c.name,c.title,c.en,c.id]) lookup.set(norm(k),c)
  const getHero=n=>lookup.get(norm(n))
  const itemMap=new Map(db.champions.flatMap(h=>h.items.map(item=>[item.id,item.name])))
  for(const [id,n] of [[3040,'炽天使之拥'],[3042,'魔切'],[3121,'末日寒冬'],[3047,'铁板靴'],[3111,'水银之靴'],[3006,'狂战士胫甲'],[3009,'轻灵之靴'],[3020,'法师之靴'],[3158,'明朗之靴']]) itemMap.set(id,n)
  const items=[...new Set([...itemMap.values(),...Object.keys(db.itemTypes)])], cards=Object.keys(db.rarities)
  const empty=()=>Array.from({length:5},()=>({name:''}))
  function blank(band='all'){
    return {hero:'',blue:empty(),red:empty(),items:[],picked:[],candidates:[],band,bench:[],rounds:[],source:'手动局'}
  }
  function demo(){
    const line=(name,k,d,a,cs)=>({name,k,d,a,cs})
    return {...blank(),hero:'亚索',source:'示例局',time:694,
      blue:[line('亚索',8,4,10,54),line('墨菲特',4,6,16,30),line('阿狸',6,5,12,42),line('金克丝',7,4,8,65),line('璐璐',1,4,20,8)],
      red:[line('蒙多医生',4,5,10,32),line('蕾欧娜',2,7,16,18),line('索拉卡',1,5,17,9),line('烬',9,4,7,51),line('布兰德',7,5,10,48)],
      candidates:['泰坦的坚决','秘术冲拳','巨人杀手'],picked:['灵巧'],items:['破败王者之刃'],bench:['奥恩','凯尔']}
  }
  // 只接受库内的英雄和装备名。玩家账号和本机原始响应不进入状态、历史及模型请求。
  function live(frame,old) {
    const convert=p=>{
      const h=getHero(p.en)||getHero(p.name)
      if(!h)throw new Error('当前数据包未识别全部英雄，请更新数据或手动录入。')
      return {name:h.name,k:p.k,d:p.d,a:p.a,cs:p.cs,
        items:[...new Set(p.items.map((n,i)=>itemMap.get(p.itemIds[i]) || (items.includes(n)?n:null)).filter(Boolean))]}
    }
    const blue=frame.blue.map(convert),red=frame.red.map(convert)
    const signature=rows=>rows.map(p=>p.name).sort().join('|')
    const same=old.source==='本机对局' && frame.mode===old.mode && old.hero===blue[0].name && frame.time>=old.time &&
      signature(blue)===signature(old.blue) && signature(red)===signature(old.red)
    if(same){
      // 同一局中行号可能变化，按阵营和英雄保留用户主动录入的战绩，切局不继承。
      for(const [before,after] of [[old.blue,blue],[old.red,red]])for(const row of after){
        const entry=before.find(p=>p.name===row.name)
        if(entry?.recent)row.recent=entry.recent
      }
    }
    return {...(same?old:blank(old.band)),blue,red,hero:blue[0].name,items:[...blue[0].items],
      time:frame.time,source:'本机对局',mode:frame.mode}
  }
  function choose(state,side,index,name) {
    if(name && !getHero(name))throw new Error('未识别英雄名。')
    if(name)name=getHero(name).name
    if(state[side][index].name===name)return
    if(name && [...state.blue,...state.red].some(p=>p.name===name))throw new Error('该英雄已在场上。')
    state[side][index]={name}
    state.bench=state.bench.filter(n=>n!==name)
    if(side==='blue'&&index===0){
      state.hero=name
      for(const k of ['candidates','picked','items','rounds'])state[k]=[]
    }
  }
  // 只保存验证过的卡名，不复制下载响应。历史对局沿用当时的卡池，避免因换版改变复盘。
  function bindPool(state,lexicon){
    if(state.cardPool||!lexicon)return
    state.cardPool=[...lexicon.names]
    state.cardPatch=lexicon.patch
    state.cardRelease=lexicon.release
    state.unratedCards=[...lexicon.unrated]
  }
  function pick(state,name,result) {
    if(!(state.cardPool||cards).includes(name)||state.picked.includes(name))throw new Error('已选或无效的符文。')
    if(state.picked.length>=5)throw new Error('已记录五个强化，可先移除一个。')
    // 排名与实际卡位可能不同。保留原始候选以便撤销，复盘只使用当时的判断，不拿当前阵容重算。
    const candidates=[...state.candidates]
    const options=candidates.length?result.cards.map(r=>({
      name:r.name,score:r.score,rate:r.rate,baseScore:r.baseScore,baseGrade:r.baseGrade,grade:r.grade,
      games:r.games,band:r.band,reasons:[...r.reasons]
    })):[]
    state.rounds.push({name,band:state.band,version:db.version,candidates,options})
    state.picked.push(name)
    state.candidates=[]
  }
  function canUndoPick(state) {
    const round=state.rounds.at(-1)
    // 推断记录（确认后 inferred 为 false）由核对流程管理，旧快照没有卡位，不能用评分顺序还原。
    return !!round && !Object.hasOwn(round,'inferred') && Array.isArray(round.candidates) &&
      !state.candidates.length && state.picked.at(-1)===round.name &&
      round.candidates.every(n=>n===round.name||!state.picked.includes(n))
  }
  function undoPick(state) {
    if(!canUndoPick(state))return false
    state.candidates=state.rounds.pop().candidates
    state.picked.pop()
    return true
  }
  function recentData(text) {
    if(!text.trim())return []
    const lines=text.trim().split(/\r?\n/).filter(row=>row.trim())
    if(lines.length>50)throw new Error('每位玩家最多计入最近 50 局。')
    return lines.map((row,index)=>{
      const parts=row.trim().split(/[\s/，,]+/)
      if(parts.length!==3||!parts.every(n=>/^\d{1,3}$/.test(n)))
        throw new Error('请核对第 '+(index+1)+' 行，仅填三项整数，例 8/4/12。')
      return parts.map(Number)
    })
  }
  function recentScore(player) {
    const rows=player?.recent
    if(!rows?.length)return {score:null,reason:'点击补录近期 KDA'}
    // 以 5 局中性表现平滑小样本，不把同名英雄的旧对局当成同一位玩家。
    const sum=rows.reduce((total,[k,d,a])=>{
      const c=k+0.5*a
      return total+28*(c-d)/(c+d+4)
    },0)
    const avg=[0,1,2].map(i=>(rows.reduce((v,r)=>v+r[i],0)/rows.length).toFixed(1))
    return {score:50+sum/(rows.length+5),reason:rows.length+' 局 · '+avg.join('/')}
  }
  function snapshot(s,res){
    const team=rows=>rows.map(p=>({英雄:p.name||null,击杀:p.k,死亡:p.d,助攻:p.a,装备:p.items,伤害:p.damage,承伤:p.taken,金币:p.gold}))
    return JSON.stringify({数据版本:db.version,识别词库:s.cardPatch||db.version,
      本局演出:globalThis.HexShows?.get(s.cardPatch||db.version,s.showId)?.name,来源:s.source,分段:({all:'全体',mid:'中分',low:'娱乐',high:'前5%'})[s.band],
      当前英雄:s.hero,我的装备:s.items,已选强化:s.picked,其中仅根据点击推断待核对:s.rounds.filter(r=>r.inferred).map(r=>r.name),我方:team(s.blue),对手:team(s.red),
      [s.candidates.length?'自选候选卡':'统计推荐示例，不代表已出现']:res.cards.map(c=>({名称:c.name,胜率百分数:c.rate,场次:c.games,参考分:c.score,依据:c.reasons})),
      备选装备:res.gear.slice(0,5).map(g=>[g.name,g.reason]),对策:res.counters,阵容规则估计:res.team,
      本局表现参考:res.players.map(p=>[p.name,p.score])},null,1)
  }
  globalThis.Match={bindPool,getHero,items,cards,blank,demo,live,choose,pick,canUndoPick,undoPick,snapshot,norm,recentData,recentScore}
})()

