# 资料依据

核对日 2026-12-29（北京时间）。国服 [26.21](https://lol.qq.com/gicp/news/410/37099805.html) 开启巨星之路，[26.24](https://lol.qq.com/gicp/news/410/37104441.html) 12 月 10 日上线。[Riot 26.24](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/) 标为 2026 年最后一个版本。只纳入常规海克斯大乱斗，不混入经典、巅峰、极地和竞技场。客户端编号见 [版本表](https://ddragon.leagueoflegends.com/api/versions.json)。

- [AramHex 清单](https://raw.githubusercontent.com/czgreat/aramhex-data/main/latest.json) 核对 seq 29、16.24、normal、样本及截止时间，与随包一致。[固定版本与分母](https://github.com/czgreat/aramhex-data/blob/data-v29/DATA-SOURCES-16.24.md) 和 [署名、改编、非商业要求](../../NOTICE-data.md) 适用于由这些统计派生的内容。三件套按英雄、顺序、分段展示，不能与单卡结算持有记录合成组合胜率、抽取率或因果提升。
- [英雄](https://ddragon.leagueoflegends.com/cdn/16.24.1/data/zh_CN/championFull.json)、[装备](https://ddragon.leagueoflegends.com/cdn/16.24.1/data/zh_CN/item.json) 为基础资料，模式特例和实战面板优先。[CommunityDragon 客户端强化目录](https://raw.communitydragon.org/16.24/plugins/rcp-be-lol-game-data/global/zh_cn/v1/cherry-augments.json) 跨模式，须对照常规编号、名称、品质。
- 按本补丁、7/30/90 天、经典顺序查找。核实原帖，按原作者与原视频去重，转载不另计。只有资料线索时保留疑点。区分热门、机制、实战表现，播放量不能作为强度或可行性的证明。每个条目保留链接、核对时间和适用边界，未知发布日期留空。

## 按资料版本复核

在仓库根目录运行。默认只读，使用已登记的资料增量、随包统计与逐行引用，无网络请求。

```sh
node tools/build-audit.cjs
node tools/build-audit.cjs --at 2026122905 --as-of 2026-12-29 --json
node tools/data-audit-coverage.cjs
```

前两条输出 `scope=compiled`，重放指定版本并计算完整包 SHA-256。默认核对日为该版资料更新日。要检查以后的资料时效，给出有效且不早于该版本的 `--as-of` 日期。核对日不改变包摘要。带 `--json` 时，`heroes` 按英雄编号、`routes` 按稳定 ID 索引。行内引用序号从 1 开始，`sameOriginAs` 指向本行去重后的首个序号。跨行总计按链接和规范化来源分别列出。

第三条保留[原稿审计](data-research/D1-AUDIT.md)，输出 `scope=drafts`。它读四组原稿和原始标签。即使配置版本已经升级，原稿的版本与条数也不冒充新库。不同作者引用同一视频、同一作者反复发帖等情况仍需逐项查原文。

| 编译包 | 可选 / 全部 | 引用 | 规范化来源 | 有对应三件套样本 |
| --- | --- | --- | --- | --- |
| 2026122901 | 290 / 292 | 585 | 491 | 240 |
| 2026122902 | 299 / 301 | 663 | 539 | 244 |
| 2026122903 | 304 / 306 | 752 | 608 | 244 |
| 2026122904 | 357 / 359 | 962 | 681 | 244 |
| 2026122905 | 358 / 360 | 972 | 689 | 244 |

以 2026-12-29 为核对日，2026122905 的 972 处引用有 692 个不同链接。时间窗按自然日互斥计数。原文未给出发布日期时记未知，绝不以核对日、版本日期或其他引用补齐。

| 域名分组 | 0–6 天 | 7–29 天 | 30–89 天 | 90 天及更早 | 未知 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 国服与 Riot 官网 | 0 | 42 | 26 | 33 | 4 |
| 其他站点 | 2 | 13 | 9 | 22 | 821 |

有 90 条玩法只在上述官网引用中有明确日期，43 条至少有一条其他站点的明确日期，227 条没有明确日期。按英雄合并后分别为 64、41、68 位。[本轮核读](PILOT_SOURCES.md)给出试点原始证据及凯南装备条件。来源的发布日期不能证明玩法首发时间。官网域名仅指 lol.qq.com 与 leagueoflegends.com，其他站点也可能提供静态资料。按发布时间查找线索时仍需核实作者、模式和后续改动。

## 三项独立复核

- [钢血物转法与花晓雷铠](data-research/D4-01.md)继续隔离。持有、购买和实际触发分开核查。
- [巴德 W](data-research/D4-02.md)有 8 秒的改动依据，另一字段为 10 秒。未核实实际取值前不启用回层计算。
- [联合样本](data-research/D4-03.md)仅覆盖命运之武器与首件传说装备。按对应条件核对后没有可直接证明现有整套玩法热度的记录。102 条有核心组的玩法都能为每组找到至少一项单卡持有数。单卡和三件套样本不可相乘，也不能替代同一局里的共同出现、返还成功率或实际战力。
