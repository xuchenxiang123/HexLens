# A3 局外图鉴组合检索

图鉴在既有筛选之后、分页之前调用 `HexAgentSearch.filter(pack, rows, text)`。这一步只缩小候选范围。它不读取 `pack.builds`、用户历史或本局事实，不改变收藏、版本、证据等级、可选状态或排序，也不计算成型。

## 接线

浏览器先加载 `app/build-match.js`，再加载 `app/agent-search.js`。以下示例中，`source` 已按主控原逻辑处理本局适配、个人玩法和三件套样本，`direct` 保留原有标签或收藏筛选。旧入口整句匹配会提前清空组合结果，故这里只把关键词传给新接口一次。

```js
const scoped = B.query(source, { tag: direct, favorites })
  .filter(r => !evidence || r.status === evidence)
const list = root.HexAgentSearch.filter(pack(), scoped, text)
// 沿用原来的 total、offset、slice 和 HexExperienceCatalog.render
```

在仓库根目录使用 CommonJS 可独立复核。

```js
const pack = require('./app/build-data.js')
const search = require('./app/agent-search.js')
const hits = search.filter(pack, pack.builds, '寒冰 大法师 残疫')
console.log(hits.map(r => r.id)) // 2026122903 包中为 ['h22-ashe']
```

## 输入和结果

- `pack` 为主控已校验的当前图鉴包，仅用 `base.heroes`、`base.cards`、`base.items` 的名称词表。每次按传入的包和行处理，没有跨修订缓存。
- `rows` 为已筛选的库原始行数组，可同时含内置和已校验的个人行。输出保留输入顺序、重复次数与原对象引用。调用方排除的条目不会补回。若传入 `review` 或 `invalid` 行，它们仍保留原状态，由图鉴按原规则只读展示。非数组返回空数组。
- 省略 `text`、空串或合法纯空白原样返回输入数组。按现有搜索框限制，原文与归一化结果均最多 96 个 UTF-16 码元。非字符串、超长、控制字符、未配对代理项、零宽空格、双向嵌入或隔离控制符、BOM 及仅有分隔标点的输入返回空数组。允许个人别名中的组合表情连接符。
- 非空查询缺少英雄词表时返回空数组。缺少的行字段不补全，不以英雄编号反推行的 `hero`，也不读来源、正文、笔记、链接、样本、风险提示或冲突字段来填补条件。数据有效性仍由主控校验器负责。

## 命中规则

1. 采用 NFKC 和小写归一化，合并中英文空格、逗号及顿号。按词表优先识别完整多段名称，如“烈娜塔 · 戈拉斯克”“鼓声暴起 低音轰鸣”“没法力，没问题”和“海克斯镜片 C44”。单个词不会由两个字段的碎片拼成。
2. 先精确匹配英雄名、称号、英文或数字编号，再匹配全库唯一别名，包含词表已有的拼音和简称。重名简称不随预筛选范围缩小而消歧。完整玩法名里的单字母可按原位置匹配，例如“平 A 提莫”，额外的英雄词仍须满足。
3. 多词在同一行求交。组合中的完整强化或装备词须有实际正向引用。强化采用 `HexBuildMatch.effective` 和 `allCards`，仅传入核心、替代、任选、搭配及计算器声明，并明确排除冲突。装备采用 `allItems` 的必需、替换、备件与参考顺序。可选项命中只说明该行列有该选项，不能推断全部必需、实际持有或能同时满足。
4. 单个非英雄词沿用原有字段内子串检索。组合中的其他词也逐个在英雄名、玩法名、玩法别名或上述正向引用内查找。没有匹配的词使该行退出结果。没有自动纠错、外部检索或放宽到全库的回退。

## 本地回归

在仓库根目录运行 `node --test tests/agent-search-filter.test.cjs`。测试使用冻结的本机数据副本、校验器生成的临时个人行和无 DOM 的浏览器脚本模拟，不读写玩家资料。

| 查询或前置范围 | 2026122903 的预期 |
| --- | --- |
| 艾希 居家办公、寒冰 大法师 残疫、Ashe 大法师（三次分别输入） | 均只返回 h22-ashe |
| 寒冰 残疫 | 依次为 h22-volley、h22-ashe |
| 仅收藏 h22-volley 后搜 Ashe 大法师 | 空，已排除的行不会补回 |
| 寒冰 大法师 双刀流 | 空，不能跨两个玩法取证 |
| 只剩贾克斯时搜 jks | 空，完整词表中仍有重名 |
| 纯粹主义者 - 术师 | 只返回 3 条正向引用，排除 8 条仅冲突引用 |

[实际图鉴入口](../../app/build-library-ui.js)沿用该顺序处理筛选与分页。另可运行 [桌面联调](../../tests/build-ui-smoke.cjs) 和 [窗口尺寸测试](../../tests/experience-entry-scenes.cjs)，检查收藏、已锁定对局、个人副本和首条结果的三个操作按钮。[验收矩阵](TEST_MATRIX.md)单列模拟与实机范围。
