# 试点英雄补证、凯南的普攻选择与蛮王的装备窗口

2026-12-29 查阅，适用国服常规 26.24。变动见 [D7-01 原始增量](../../data/revisions/D7-01.json)。新增一条玩法，另有十条只改来源和复核记录。沿用原有机制、出装和证据分级。时间取自作品本身，回帖按具体回复的时间核对。短视频仅核对公开作品页描述和时间，未下载素材，未逐帧验证。

## 原始讨论和作品

| 玩法与依据 | 发布日期 | 处理 | 限制 |
| --- | --- | --- | --- |
| [弗拉基米尔 · 血池](https://www.reddit.com/r/arammayhem/comments/1xupo72/vlad_is_just_spamming_pool/) | 2026-11-12 | 补充引用 | 发帖主题是高频血池，回复也有败局。旧例未给可靠的技能槽急速、强化次序或连续规避时长。 |
| [瑞兹 · 蓝量转生命](https://www.reddit.com/r/arammayhem/comments/1ydlqtg/help_me_improve_this_broken_ryze_build/) | 2026-12-05 | 补充引用 | 回帖提到末日寒冬和由心及物。玩家设想的多次转换缺少逐帧证据，不能按循环叠加计算。 |
| [索拉卡 · 星落续航](https://www.reddit.com/r/ARAM/comments/1xq8i81/comment/19sa6zz56smow/) | 2026-11-07 | 补充引用 | 玩家指出 W 有冷却，实际治疗受所选强化影响。未说明月石配置或同版本数值，只作续航风险参考。 |
| [索拉卡 · 祈愿](https://www.reddit.com/r/arammayhem/comments/1yngf9f/comment/19ua8peamjj8j/) | 2026-12-18 | 补充引用 | 回帖提到祈愿配合终极刷新与重复施放。没有该局结算、时间轴和目标血量，不能证明稳定连放或全图治疗量。 |
| [蒙多 · 叠钢](https://www.douyin.com/video/7594787464015826186) | 2026-01-13 | 补充引用 | 原作品标题与标签同时提及蒙多、钢化你心和坦克引擎。仅核对可见标题与日期，未验证层数、伤害或整套出装。 |
| [娑娜 · 蝴蝶](https://www.reddit.com/r/arammayhem/comments/1yngf9f/comment/19uaa1bcl4u1x/) | 2026-12-18 | 补充引用 | 回帖描述用 W 积攒迷人蝴蝶再攻击。没有施法前的层数、队友覆盖和实际战斗记录，不能认定每次 W 都能叠满。 |
| [普朗克 · 火药桶](https://www.reddit.com/r/ARAM/comments/1rpmjzc/) | 2026-03-10 | 原引补日 | 发帖者在询问连桶是否异常，未确认加成规则。 |
| [特朗德尔 · 冰柱](https://dtodo.cn/zh-CN/blog/trundle-ap-terrain-expert-build) | 2026-06-15 | 原引补日 | 11 月 6 日校订到 26.22，样本仍是 26.21。 |
| [嘉文四世 · 围场](https://www.douyin.com/video/7649040876190043428) | 2026-06-09 | 补充引用 | 原作品标题点名皇子与地形专家，作为旧版思路。未核视频帧、墙体有效范围或每次触发伤害。 |
| [金克丝 · 远程火箭](https://www.douyin.com/video/7710718966099954963) | 2026-11-22 | 原引补日 | 旧版大招流的作品说明。伤害与冷却没有实测依据。 |

索拉卡和娑娜的两条 12 月 18 日回帖同属一次征集，分别支持不同玩法，不当作任一玩法的交叉证明。历史版本未列的交互不根据转述添加。

## 凯南 · 雷印连击

[ARAM Pick 26.24](https://arampick.com/en/champions/kennen/) 的普攻路线明确列出狂战士胫甲、纳什之牙和鬼索的狂暴之刃。按攻略描述，己方有前排、敌方难以一套击倒时，可以靠近队友持续普攻，把 E 留给走位。页面没有可直接核对的发布日期。附加来源仅能核技能和物品，因此整套记为**单一来源待验证**。

- [凯南 16.24.1](https://ddragon.leagueoflegends.com/cdn/16.24.1/data/zh_CN/champion/Kennen.json) 的 W 说明与提示、被动、E 分别支持强化普攻、主动加印、三印晕眩、退出雷铠获得攻速。
- [装备 16.24.1](https://ddragon.leagueoflegends.com/cdn/16.24.1/data/zh_CN/item.json) 的 3115、3124 支持普攻附伤和满层额外攻击特效。不能据此证明 W 多叠雷印，不显示额外印记、控制时长或每秒伤害的预测值。
- 跟局只把纳什之牙与鬼索的狂暴之刃作为必备件。鞋子是出装顺序建议。灵巧和万用瞄准镜可用于补攻速和攻击距离，不强制抽到。任务与待核的花晓雷铠独立，旧行继续隔离。

### 国服样本能说明什么

按 [AramHex data-v29](https://github.com/czgreat/aramhex-data/tree/data-v29/patches/16.24/normal) 的常规数据筛选英雄 85。原作者 czgreat，沿用 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)，此处摘取字段并与单独的玩法来源对照。

| 表 | 观察值 | 范围 |
| --- | --- | --- |
| [装备英雄样本](https://github.com/czgreat/aramhex-data/blob/data-v29/patches/16.24/normal/equipment_heroes.json) 与[物品持有](https://github.com/czgreat/aramhex-data/blob/data-v29/patches/16.24/normal/hero_item_holdings.json) | 凯南 1,720,178 人次。3006 为 14,124，3115 为 35,587，3124 为 17,776 | 分件持有，无法推回同一人同时拥有三件 |
| [强化持有](https://github.com/czgreat/aramhex-data/blob/data-v29/patches/16.24/normal/hero_augments.json) | 1022 灵巧 11,350 人次，1170 万用瞄准镜 6,778 人次 | 不能视作出现率或与装备相交的人数 |
| [已有出装次序](https://github.com/czgreat/aramhex-data/blob/data-v29/patches/16.24/normal/core_builds.json) | 三条分别为 4646、4645、3089 和 3118、4645、3089 及 4645、3089、3135 | 均未命中这条路线。没有记录不能推为零人使用 |

整套热度、对局胜率和雷印触发证据仍缺。下一步分别寻找同人同局出装与强化记录，以及可辨认印记与技能次序的实战材料。

## 凯南退出雷铠后的攻速

[第二次修订](../../data/revisions/D7-02.json)把[此前核对过的基础数值](data-research/D4-01.md)也补进雷印连击。重新核对[国服 26.24 公告](https://lol.qq.com/gicp/news/410/37104441.html)、[Riot 补丁说明](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/)与[16.24 技能参数](https://raw.communitydragon.org/16.24/game/data/characters/kennen/kennen.bin.json)。国服公告发表于 12 月 9 日，更新在 12 月 10 日。E 结束以后攻速基础持续 5 秒，五个等级的加成为 50%、65%、80%、95%、110%。面对强开仍应留 E 自保。没有用暴击字段预估覆盖时间，也没有把公告日期算给攻略。两个地区的同一份平衡调整只算一次机制依据。凯南的另外两条玩法和证据等级未改。

## 蛮王的大招窗口与三斧任务

[D6 第一组](data-research/D6-01.md)没有找到这两条完整出装的带日期实战。本次补查只解决其中部分问题。

- [弩箭推出时的机制](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/)发表于 2026-01-07（UTC）。[16.24.1 装备表](https://ddragon.leagueoflegends.com/cdn/16.24.1/data/zh_CN/item.json) 2512 仍给 30 终极技能急速。开大后 8 秒内，最多 3 次攻击得到强化。这个时间不能用来计算无尽怒火能保命多久，也不能保证玩家打完三次。
- [12 月 8 日的蛮王回帖](https://www.reddit.com/r/ARAM/comments/1yfu1ap/comment/19ttojf8a1pfk/)提到屹立不倒与另一张强化让蛮王更有机会在大招结束后脱身。[上层回复](https://www.reddit.com/r/ARAM/comments/1yfu1ap/comment/19tt835qqpmo1/)也喜欢这种打法。同一串只记一次，均未给出弩箭出装。[26.21 公告](https://lol.qq.com/gicp/news/410/37099805.html)与[16.24 国服文本](https://raw.communitydragon.org/16.24/game/zh_cn/data/menu/en_us/lol.stringtable.json)对屹立不倒的属性描述不同。按当期 tooltip 保留攻速与生命偷取，不叠加旧说明里的攻击力或法强。
- [国服 26.24 公告](https://lol.qq.com/gicp/news/410/37104441.html)和[Riot 同版说明](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/)都下调了终极九头蛇的伤害，并记录提亚马特移除问题的修复。强化 2141、成品 226668 和三件材料的角色不同。只有强化或只有材料时仍欠成品，完成后不重复加算材料。这两条路线都维持机制推演。
