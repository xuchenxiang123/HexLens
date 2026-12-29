'use strict'
// 赛季之星（玩家俗称“城邦”）可由开场证据或玩家指定，不能由列数、地图或卡框颜色反推。
;((root) => {
  // 国服 26.21、26.23 公告与对应客户端文本。未知版本不自动继承旧规则。
  // https://lol.qq.com/gicp/news/410/37099805.html
  // https://lol.qq.com/gicp/news/410/37102797.html
  // https://lol-lore.netlify.app/articles/mayhem-lines/
  const verified = new Set(['16.21', '16.22', '16.23', '16.24'])

  function list(patch) {
    if (!verified.has(patch)) return []
    const expanded = patch === '16.23' || patch === '16.24'
    // columns 表示每轮可见候选数。limit 是满足额外奖励条件后的常规四次加一次，
    // 不表示已得到奖励，也不能据此填入选卡记录。限时活动和个人解锁进度不在这里推断。
    const shows = [
      { id: 'command-line', name: '命令行', tip: '每轮首次刷新可将该张升阶，先看哪张最想换掉。' },
      { id: 'kda', name: 'K/DA', tip: '集齐 4 张明星卡可额外获得 1 个强化符文。', limit: 5 },
      { id: 'heartsteel', name: '心之钢', tip: '选中带贴纸的强化符文可获得对应成员的额外加成。' },
      { id: 'true-damage', name: '真实伤害', tip: expanded
        ? '多杀、终结连杀或推塔可获得团队锻造器，棱彩阶每队每局限 1 次。'
        : '多杀、终结连杀或推塔可为队伍带来锻造器。' },
      { id: 'pentakill', name: '五杀乐队', tip: '开局强化一个基础技能，18 级再强化一个技能，选卡时可留意技能联动。' },
      { id: 'space-groove', name: '太空律动', tip: '在迪斯科灯球下跳舞可为所有人赚取金币。' },
      { id: 'cafe-cuties', name: '咖啡甜心', tip: '治疗圣物可额外回血并提供短暂移速加成。' },
      { id: 'bees', name: '小蜜蜂', tip: patch === '16.21'
        ? '拾取蜂蜜可回血，注意躲避飞过的蜜蜂。'
        : '大小蜂蜜都能回血并为队伍赚取金币，注意躲避飞过的蜜蜂。' }
    ]
    // 16.21 已有超级粉丝台词，直到 16.22 才加入演出名单。
    if (patch !== '16.21') {
      shows.push({ id: 'superfans', name: '超级粉丝', limit: 5,
        tip: '额外经验为 ' + (expanded ? '60%' : '30%') + '，达到 21 级可额外获得 1 个强化符文。' })
    }
    if (expanded) {
      shows.push(
        { id: 'maestro', name: '音乐大师', tip: '每轮从 4 张候选中选 1 张，可比较第 4 列后再决定。', columns: 4 },
        { id: 'debonair', name: '执事乐队', tip: '选择强化符文时还能获得额外金币。' },
        { id: 'arcade', name: '比特狂飙', tip: '参与击杀能收集代币，阵亡时可消耗 4 枚代币复活。' },
        { id: 'la-ilusion', name: '彼岸灵花', tip: '拾取阵亡友军掉落的蜡烛可为自己和附近队友提供护盾。' }
      )
    }
    return shows
  }

  function get(patch, id) {
    return list(patch).find(show => show.id === id) ?? null
  }

  const api = { list, get }
  if (typeof module !== 'undefined') module.exports = api
  else root.HexShows = api
})(globalThis)
