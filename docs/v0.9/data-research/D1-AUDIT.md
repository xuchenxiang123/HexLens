# 26.24 常规玩法的证据与标签审计

本表只对增量应用前的原稿负责。命令输出中的 `scope=drafts` 表示原稿，`version` 为对应的基础版本，`catalogVersion` 为当前配置。查看实际纳入各版 `.hxb` 的条目和来源，请用[编译包审计](../DATA_SOURCES.md#按资料版本复核)。

交接采用 2026-12-29 17:04:13 北京时间的四份冻结输入。早期的 113 人 182 条、16:57 的 173 人 284 条均不用于验收。仅统计国服端游巨星之路常规，客户端 16.24。对照[国服公告](https://lol.qq.com/gicp/news/410/37104441.html)本地副本、[Riot 26.24](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/)、[AramHex 发布清单](https://raw.githubusercontent.com/czgreat/aramhex-data/main/latest.json)及[固定版口径](https://github.com/czgreat/aramhex-data/blob/data-v29/DATA-SOURCES-16.24.md)。由 czgreat / AramHex 发布的 data-v29 以 [CC BY-NC 4.0](../../../NOTICE-data.md) 非商业许可使用，本文按英雄和路线筛选、关联并复核样本。有效局 64,451,257，统计截止 12 月 23 日 11 时，不能覆盖截止后的新讨论。

## 交接结论

[逐条标签建议](D1-TAGS.json)中列出所有 59 条带相关标签或热度描述的稿件。建议先去掉 52 个“当前热门”标记，保留各自的出装样本、单卡持有、社区案例等具体事实。3 个“近期新玩法”分别改述为 2 条近期单例与 1 项本版机制变更。另 4 条只有单卡热度文案，未贴热门标签，保留限定范围。未见“稳定上分”。这里的改述仅用作说明，无新增标签、排序、评分或验证状态。其余 233 条也没有能推断完整玩法流行度的数据。

| 输入与 SHA-256 前 12 位 | 英雄 | 草稿 | 无刚需卡 | 三件套可对照 | theory | 热门标签 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [pilots](../../../data/builds/pilots.jsonl) ee5f4c5d6bf6 | 12 | 30 | 13 | 25 | 24 | 6 |
| [amber](../../../data/builds/amber.jsonl) a784b58777e5 | 54 | 88 | 62 | 74 | 71 | 30 |
| [jade](../../../data/builds/jade.jsonl) 799d27ce4233 | 54 | 90 | 67 | 77 | 80 | 8 |
| [azure](../../../data/builds/azure.jsonl) 6b3ae7b828e9 | 53 | 84 | 67 | 64 | 63 | 8 |
| 合计 | 173 | 292 | 209 | 240 | 238 | 52 |

- 173 位各有至少 1 条无指定卡、理论成立且命中三件套的研究稿。173 人均已核对统计来源。292 条有附加出处，逐条来源核准、实际接入、Windows 实测各为 292 条未知。238 条理论稿的基础可推荐性尚待主控，27 条 community、25 条 single、2 条 review 共 54 条明确不进基础推荐。每位英雄至少有一条准入待核，按英雄统计 173 位未知。脚本测试不作实测。
- 239 条按顺序匹配，h234-possession 仅按无序组合，另 52 条为参考。匹配中 230 条来自上游估分前 5%，10 条为全体。各条目可能复用同一装备序列，禁止求和当作独立对局。单件持有还排除了特定强化和短局，单卡只看全体结算，三者不能合成联合占比、胜率、抽取权重或强度。
- amber 的 30 个热门理由逐项复算，28 个前 5% 和 2 个全体的样本数、顺序及分段均匹配。均只支持出装样本。另 22 个热门标记逐条见 JSON，含单件、单卡、外站和社区讨论。[首 12 位](D1-PILOTS.md)另列每条成型依据、实际待测条件和退路。
- 持有量低于 3,000 或缺失的卡只出现在冲突项。h38-rift-mana、h38-dual-tear 的回归基本功各引用同一笔 995 人次。h13-basic 的终极刷新缺记录、终极循环往复仅 1 人次。h23-hydra-quest 的终极九头蛇无该英雄普通成装持有数，不能用零填充任务奖励。装备 3599 与 3600 同名，本批无歧义引用。

## 时间、重复出处和反例

共 585 个专题引用，按同帖、同视频和去除跟踪参数后的页面标识归并为 491 个，53 个标识被多次引用。归并只是查重线索，不能声称有 491 个独立作者。38 次国服 26.24 公告为同一来源。[锤石与卡牌同帖](https://bbs.hupu.com/644852866.html)、[赛娜、巴德与烈娜塔共用的蝴蝶讨论](https://www.reddit.com/r/arammayhem/comments/1ycg2of/enchanting_butterflies_tech/)分别被 2、3 条路线共用。同一页的跟帖、攻略同步、搬运和二次引用均不增加独立验证次数。

按核对日向前含当天的日历窗口，0 至 6 天为 0 次，7 至 29 天 44 次，30 至 89 天 3 次，更早 14 次，日期缺失 524 次。238 条草稿的所有引用均无绝对日期。下列相对时间只记录本轮页面呈现，绝对日期和区服未证时保留未知。对外站攻略只复核所列关键点，未逐页回读全部链接。

| ID | 原始出处与核实范围 | 证据限制 |
| --- | --- | --- |
| h30-crown-requiem | [The_red_griff 原帖](https://www.reddit.com/r/ARAM/comments/1ys1ry0/neat_combo_on_karthus_with_heavy_is_the_crown/)显示约 6 天前，标题列王冠、物转法和尤里卡 | 回帖争议涉及残疫、黯炎与治疗护盾抵消，不能推断装备固定、收益或新发明 |
| h107-boom | [Accomplished_Ice_109 原帖](https://www.reddit.com/r/ARAM/comments/1yu6xot/crazy_carry_synergy_on_rengar/)显示约 3 天前，另有升级无尽、射程和额外暴击 | 联动贡献未隔离，暂作单例，未证临时攻速换算 |
| h166-onhit-swing | [本版公告](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/)明确 E 的特效伤害调整及 R 新增特效 | 只支持技能改动。既有特效出装、首次出现、国服共现分开 |
| h72-impale、h96-barrage | [斯卡纳](https://lazyelo.com/aram-mayhem/builds/skarner)与[克格莫](https://lazyelo.com/aram-mayhem/builds/kog-maw)同版外站确有相应顺序 | 国服只有对应单件靠前，无上游同序三件套，不能套用站外口径 |
| h126-encore | [杰斯转换争议](https://www.reddit.com/r/ARAM/comments/1ys3gn5/one_hit_wonder_vs_purist_caster/)中玩家对先后顺序及炮 W 是否计入意见不一 | 26.24 槽位急速变更不能证明术师和临时攻速叠算 |
| h145-kaisa | [原帖](https://www.reddit.com/r/arammayhem/comments/1ysyozd/i_finally_got_a_kaisa_god_combo_and_i_hate_to_say/)注明通过套装获得虚幻武器 | 不作为常规候选、自然抽取或单次 W 多次引爆依据 |
| h154-circle | [25.23 修复记录](https://www.leagueoflegends.com/en-us/news/game-updates/patch-25-23-notes/)排除了分裂时用死亡之环造成伤害的旧现象 | 只讨论正常捡块治疗。历史异常不列为当前机制 |
| h85-medic、h8-steel-ap | [凯南旧例](https://www.reddit.com/r/ARAM/comments/1qrrsda)与[吸血鬼旧例](https://arammayhem.com/zh-cn/combo/vladimir-adapt-969/)保留待核 | 前者花晓单件仅 140 人次，后者跨装备转化次序不明，维持 review |

## 离线复查

从 HexLens 根目录运行，默认不联网、不写文件。第一条命令只比随包输入，第二条额外使用已有的本地公开原表副本。

```sh
node tools/data-audit-coverage.cjs
node tools/data-audit-coverage.cjs --refs ../work/v09/refs --as-of 2026-12-29 --json
node --test tests/data-audit-coverage.test.cjs
```

- `--root` 可换为同结构快照目录。取样前后核对文件列表和字节，发生变化报错。输出的 `sha256` 可比较批次。原表目录只需 latest.json、core_builds.json 和 hero_augments.json，核对补丁、模式、序号、有效局、日期、长度及 SHA-256，再对照 173 位的三件套、全体单卡和低样本标志。分段沿用随包统计，未额外核验 meta.json。单件持有取自随包表。
- `--json` 返回 `heroes[英雄编号]`、`routes[稳定ID]`、`repeatedOrigins` 及摘要。每行包含文件、行号、源行 SHA-256、分段、次序、单卡和单件记录、各来源序号与日期桶。日期默认用版本清单的 updated。来源内容和原始链接按文件、行与序号回读。`statsCompared` 仅表示已与固定统计原表对照，`sourceApproved` 留给主控核准。未取得的事实为 null。英雄聚合按任一行已证、否则有未知则未知、其余全否的顺序处理。
- `D1-TAGS.json` 中按 `rows[稳定ID]` 取建议，核对 mode、patch、seq、digest，后者对原始行去换行符后按 UTF-8 计算 SHA-256。变更后应复查原意见。`remove` 仅建议去掉缺证的标签，空数组表示只复核描述。`scope` 和 `note` 给出边界，不作为新枚举。`trio` 为已匹配的三件套分段与人次，null 表示未匹配。此文件不自动进入内置库。
