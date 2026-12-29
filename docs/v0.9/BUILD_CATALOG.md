# 流派维护格式

初版 `data/builds/*.jsonl` 每行一个 JSON 对象，按随包中文全名核对编号和英雄归属。每条路线独立编写说明、成型和退路。首包已经冻结。后续研究增量列在 [核收清单](../../data/build-revisions.json)，维护者也可以直接用下文的本地方案从任意同版完整包继续构建。

| 键 | 含义 |
| --- | --- |
| hero / id / name | 英雄名、英雄内稳定英文短名、玩法名。发行 ID 加英雄编号前缀 |
| aliases / tags | 玩家别称、分类标签数组 |
| summary / mechanism | 简介、技能与机制依据 |
| core / alt / side / conflicts | 必需强化、可替代单一核心的强化、增益、冲突。无强制卡时 core 为空，多核心均需确认 |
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
- 核收进入内置库时更新 `data/build-version.json` 中的 version 与 updated。每批的来源、顺序和审阅边界见[核收记录](REVISIONS.md)。行的 checked、sources[].checked 与 history 同步实记，追加 {version,date,note}，禁止改写旧历史。机制有变更时更新 baseVersion 并先跑差异。失效保留原 ID，标注 invalid 或 review。复核后记录变化再启用。新增公式须先注册与补测试，普通条目可仅换本地包。
- 个人行只使用可编辑字段。个人 ID、修订号和状态由本机重建，导入不能继承官方证据。缺来源提示核实，补丁冲突留在草稿。单份个人 JSON 不超过 256 KiB。

## 常用命令

在项目根目录执行。以下输出须指向新文件，防止覆盖已有工作。使用随库基础快照不需要网络或额外依赖。

```sh
node tools/build-catalog.cjs --pilot
node tools/build-catalog.cjs
node tools/data-audit-coverage.cjs --json
node tools/build-catalog.cjs --at 2026122901 --output /tmp/HexLens-2026122901.hxb
node tools/build-catalog.cjs --at 2026122902 --upgrade /tmp/HexLens-2026122901.hxb --output /tmp/HexLens-2026122902.hxb
node tools/build-catalog.cjs --at 2026122903 --upgrade /tmp/HexLens-2026122902.hxb --output /tmp/HexLens-2026122903.hxb
node tools/build-catalog.cjs --at 2026122904 --upgrade /tmp/HexLens-2026122903.hxb --output /tmp/HexLens-2026122904.hxb
node tools/build-catalog.cjs --at 2026122905 --upgrade /tmp/HexLens-2026122904.hxb --output /tmp/HexLens-2026122905.hxb
node tools/build-catalog.cjs --at 2026122906 --upgrade /tmp/HexLens-2026122905.hxb --output /tmp/HexLens-2026122906.hxb
node tools/build-catalog.cjs --upgrade /tmp/HexLens-2026122901.hxb
node tools/build-catalog.cjs --validate /tmp/HexLens-2026122906.hxb
node tools/build-catalog.cjs --compare /tmp/HexLens-2026122901.hxb
node tools/build-catalog.cjs --browser /tmp/build-data.js
node tools/build-catalog.cjs --check /tmp/build-data.js
node --test tests/build-*.test.cjs
```

更版后用 `--upgrade 旧包路径` 检查是否具备记录和兼容条件。按需手动运行 `python3 tools/collect-build-base.py 快照目录` 拉取配置中给定版本的公开资料，再运行 `node tools/build-base.cjs 快照目录 新文件.json` 比对旧基线，核实才更新机制文件。数据包不包含脚本。浏览器版脚本由维护者在程序构建时生成，不能通过流派导入接口加载。

### 给随包研究增量补发文日

以 [D7-01](../../data/revisions/D7-01.json) 为例，`changes` 内按 ID 填核对日期和理由。新引用放在 `addSources`。原来已经收录、能查到确切发布日期的链接，用 `sourceDates` 数组给出原始 `url` 和 `date`。必须唯一匹配原行的无日期引用。不能覆盖已有日期，不能把发布时间放到原核对日之后，不能从本批新增引用反推旧资料。缺证保留未知。此字段只用于受控研究增量，不改变玩家导入包的格式。

## 本地维护方案

新建一个独立 JSON。下面只演示以 2026122903 为输入，临时隔离锤石的一条玩法。样例中的原因、版本和日期用于在临时目录验证，不能当成真实资料交付。

```json
{
  "from": 2026122903,
  "version": 2026122999,
  "updated": "2026-12-29",
  "changes": {
    "h412-lantern": {
      "revision": 2026122901,
      "checked": "2026-12-29",
      "reason": "隔离演练，验证该行不再进入预选。",
      "set": {"status": "review"}
    }
  }
}
```

将方案另存为本机临时目录内的 plan.json。先检查变更，再用全新的文件名写出独立包。可在本机反复调用，不用改程序或重新打 Windows 包。

```sh
node tools/build-catalog.cjs --at 2026122903 --plan /tmp/plan.json
node tools/build-catalog.cjs --from /tmp/HexLens-2026122903.hxb --plan /tmp/plan.json --output /tmp/trial.hxb
node tools/build-catalog.cjs --validate /tmp/trial.hxb
```

- `from` 是完整包版本，每条 `revision` 是该行上一次修改的版本。两者分别检查。上一步的完整包可以作为下一步的 `--from`。不指定输入包时使用内置资料。结果文件已存在会拒绝覆盖。
- `set` 可修改强化、替代组、技能槽、装备、顺序、条件、计算器、说明和有效性。需要新来源用 `addSources`。保留 ID，历史前缀由构建器维护。改构筑会重算依赖和样本，旧热度结论默认撤回。新增热度声明需单独审阅。证据不足设 `review`，已证实失效设 `invalid`。恢复时在下一版写入有效等级、依据和原因。
- `additions` 的每项含 `row`、`checked` 和 `reason`。row 使用本页首表的维护字段和英雄内短 ID，不能指定历史、派生样本或依赖。来源应能直接核读，不能用同一原帖的转载提高等级。新实测声明需要本版补丁和独立的带日期证据。自动校验不能代替人工阅读。
- 同模式兼容机制调整放入 `base` 并同步更新 `baseVersion`。parameters 只替换指定公式组，组内字段要完整。heroes、items、cards、shows、upgrades、balance 如需更换则整组提供，编号和已有程序支持范围须一致。首次试算列出受影响的 ID。逐条复核后给出核对日期和理由，可只复核或转为待核。未覆盖的 ID 会阻止生成文件。跨补丁、卡池和新公式由相应程序版本接手。

## 对照两个入口

使用项目已配的 Node 与 Electron，将输出放到一个新的临时目录。下例使用 POSIX shell。主窗脚本会检查实际按钮和离线存档，自动跟局测试使用合成的本人信号。两项都完成后才生成或核对[逐条结果](ROSTER_VERIFICATION.md)。

```sh
out=$(mktemp -d)
electron tests/build-roster-smoke.cjs "$out"
HEXLENS_AUTO_REPORT="$out/follow.json" node --test tests/build-automatic-roster.test.cjs
node tools/build-evidence.cjs "$out/flow-roster.json" "$out/follow.json" docs/v0.9/ROSTER_VERIFICATION.md
```

省略最后一个参数会把新表写到标准输出。应用已换包或本轮行修订发生变化时，应重新运行两个入口，不沿用上次核对表。
