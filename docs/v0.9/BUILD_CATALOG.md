# 流派维护格式

源文件为 `data/builds/*.jsonl`，一行一个 JSON 对象。使用随包中文全名编写，构建时核对编号和英雄归属。每条路线独立编写说明、成型和退路；避免把相同路线按标签拆分。

| 键 | 含义 |
| --- | --- |
| hero / id / name | 英雄名、英雄内稳定英文短名、玩法名。发行 ID 加英雄编号前缀 |
| aliases / tags | 玩家别称、分类标签数组 |
| summary / mechanism | 简介、技能与机制依据 |
| core / alt / side / conflicts | 必需强化、可替代单一核心的强化、增益、冲突。无强制卡时 core 为空；多核心均需确认 |
| gear / swap / order | 成型必需装备、可选备件、独立记录的出装次序。备件默认仅建议 |
| skill / slots / need | 加点或技能使用、关键技能字母数组、需要手动核实的条件数组 |
| play / risk / pivot | 操作、失败原因、转型 |
| sources / status | 专项来源与证据等级，另关联公共基线与原始统计 |
| calculators / conditions | 可选的白名单计算和结构化条件 |
## 交付格式与维护

- `anyOf` 是附加的数组组，每组至少两张可替换的强化。每组都要命中。gearChoices 的一项形如 `{"item":"凛冬之临","any":["狂徒铠甲"]}`，仅为结构示例。swap 不自动成为硬性替代。
- `calculators` 为 kind、可选 slot 和 goal。mutual 仅用于大法师，continuous 仅用于地形，maxTime 需要正数 seconds。conditions 是 key、label、op、target 及可选 max 和 integer，op 可选 atLeast 与 atMost。目标计算、面板差额和证据等级见[计算说明](MECHANICS.md)。
- 初版四个 JSONL 是研究输入，`data/build-supplements.json` 为逐 ID 的额外验证项。根据 [D1 逐项审阅](data-research/D1-TAGS.json) 的 SHA-256 仅在对应原始行一致时降级热度标签。新增热度主张需要独立证据和 popularityReviewed 核对日期。出装样本与玩法强度分开。
- 构建器按英雄名核实名单，生成 h 加英雄数字编号、连字符和短名，自动加入最近核对日、适用补丁、来源、置信、样本、历史、依赖和修订号。只对原英雄映射旧 ID。未有实测时最近实测补丁为 null。内部评分数据不随流派改动。
- 每次修改更新 `data/build-version.json` 中的 version 与 updated。行的 checked、sources[].checked 与 history 同步实记，追加 {version,date,note}，禁止改写旧历史。机制有变更时更新 baseVersion 并先跑差异。失效保留原 ID，标注 invalid 或 review。复核后记录变化再启用。新增公式须先注册与补测试，普通条目可仅换本地包。
- 个人行只使用可编辑字段。个人 ID、修订号和状态由本机重建，导入不能继承官方证据。缺来源提示核实，补丁冲突留在草稿。单份个人 JSON 不超过 256 KiB。

## 常用命令

在项目根目录执行。以下输出须指向新文件，防止覆盖已有工作。使用随库基础快照不需要网络或额外依赖。

```sh
node tools/build-catalog.cjs --pilot
node tools/build-catalog.cjs
node tools/data-audit-coverage.cjs --json
node tools/build-catalog.cjs --output /tmp/HexLens-2026122901.hxb
node tools/build-catalog.cjs --validate /tmp/HexLens-2026122901.hxb
node tools/build-catalog.cjs --compare /tmp/HexLens-2026122901.hxb
node tools/build-catalog.cjs --browser /tmp/build-data.js
node tools/build-catalog.cjs --check /tmp/build-data.js
node --test tests/build-*.test.cjs
```

更版后用 `--upgrade 旧包路径` 检查是否具备记录和兼容条件。按需手动运行 `python3 tools/collect-build-base.py 快照目录` 拉取配置中给定版本的公开资料，再运行 `node tools/build-base.cjs 快照目录 新文件.json` 比对旧基线，核实才更新机制文件。数据包不包含脚本。浏览器版脚本由维护者在程序构建时生成，不能通过流派导入接口加载。
