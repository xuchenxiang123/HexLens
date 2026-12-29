# 开发与核查记录

## 当前派工与交接总表 · 2026-12-29 16:55 北京时间

**本节优先于下文历史分工。** 唯一主控负责接口、本地计算、对局事实、锁版、数据校验、总验收和 Git。体验、数据、智能体三个持续专项仅在指定范围实施，原设计会话用于讨论。每轮先读本节。专项交付写入各自进度，列出文件、接口、验证命令和结果、待验项，标明“已交接”或“阻塞交接”后冻结对应文件。由主控复核，逐批在本表登记接收或退回与下一项。未接收的研究、RC3、0.9 入口分开选入隔离工作树。主控每个批次、集成前及等待前核对三份专项记录和 [0.8 交接](../ITERATIONS.md)。本表只由主控写入。

| 专项与记录 | 当前批次与独占文件 | 接口、依赖与本轮验收 | 接收状态及下一项 |
| --- | --- | --- | --- |
| 体验 `EXPERIENCE_PROGRESS.md` | E0 独占 ITERATIONS 交接清单内 RC3 文件至冻结。E1 可并行新增 app/experience-*、tests/experience-*、docs/v0.9/EXPERIENCE* | E0 完成选人跟随、换人、进局收起与预选交接。E1 先做独立流派详情、主窗和局内同景展示，契约见下 | E0 已接收，PR #2 合入 67c217b。主控单写共享入口，E1 独立进行 |
| 数据 `DATA_PROGRESS.md` | D1 独占 docs/v0.9/DATA_PROGRESS.md、docs/v0.9/data-research/、tools/data-audit-*、tests/data-audit-* | 只读现有来源和成果，按英雄审覆盖、资料时效、热度与版本，输出按稳定 ID 索引的可复核结论、缺证与重复源。请优先首 12 位 | D1 已核收。D2 见 17:17 批次，三个分组的增量研究交数据专项，基线保持冻结，pilots 与规则仍由主控负责 |
| 智能体 `AGENT_PROGRESS.md` | A1 独占 app/agent-*、tests/agent-*、docs/v0.9/AGENT* | 先做离线最小上下文、缓存隔离的纯函数和模拟、只读查询与可校验的个人草稿。与首 12 位同步验收，视频作为链接、时间点和笔记输入 | 可启动。A2 联调由主控接到个人编辑器和现有缓存。无联网、费用、服务、依赖或权限增量 |
| 数据分组 | amber、jade、azure 各独占 data/builds/同名.jsonl 与本目录 research-同名.md，直至交接 | 已分配 54、54、53 位，逐英雄核来源和引用 | 三组已全部冻结并核对。D1 请按最终 292 行重核，D2 释放另记 |
| 主控 | 本表、ARCHITECTURE、其余总文档、data/builds/pilots.jsonl、data/build-{version,rules}.json、data/mechanics.json、app/build-*、tools/build-*、tools/collect-build-base.py、tests/build-* 及生成物 | 修复必需试算被当成可选、整数范围、任选组同源、条件刷新与整排重抽。负责数据包、个人库、会话锁定和共用状态 | 接收 E0 后统一接管共享 ui.js、draft*、hud.js、入口、样式、原生、打包及测试。app/ai.cjs、analysis.js、coach.js、session.js、game.cjs 等共享文件由主控单写，另有批次派工再变更 |

### 第一轮接口与验收顺序

- E1 以浏览器全局 `HexExperience` 和 CommonJS 导出同一纯接口。请提供 `detail(row, {active,manual,open,favorite,readOnly})` 返回单条 0.9 路线的已转义 HTML 片段（沿用 details.pathItem、name="paths"），`brief(row, {scene,mode})` 返回纯文本对象 `{title,status,detail}`，scene 为 main / start / battle / dead / inspect / review，mode 为 minimal / smart / always。仅处理 flow 行，旧路线由主控沿用。按钮 data-a 为 setPath / buildStar / buildTrack / buildCopy / buildProbability，data-v 一律 row.id。CSS 使用独立文件并限定作用域。主控负责事件、输入表单、查询、数据中心、概率和实际挂接。请用窄窗和三四列同景测试证明无核心不误称任选、参考与必需装备有别、成型与待核一致。
- 行取自 `HexBuildMatch.evaluate`。显示名 name、简介 tip、uid 稳定 ID、id 兼容预选、evidence 证据等级、core 全需、alt 单核心替代、anyOf 附加任选组、gear 必需、swap 参考、order 顺序。checks 为 {kind,name,state,detail}，state 为 met / missing / unknown / conflict。统一消费 status、summary、byState、metrics、complete，不从命中数猜测。主控将补 baseComplete、theoretical 和必需数值检查，metrics 仍为 {label,text,note,values,missing}。
- D1 以 `h<英雄数字编号>-<行内id>` 为索引，出装常见、单卡持有、整套玩法热度、社区案例、时效、机制验证分别核查。标出“当前热门”仅获单一装备或单卡支持的误标项。主控在构建时独立使用可公开的结论，未完成记录不进入包。D1 结果请在 DATA_PROGRESS 说明可读取的输出格式。
- A1 请导出全局 `HexAgent` / CommonJS，`context(view)` 接收 HexPaths.evaluate 结果，返回无关注时 null，有关注时可 JSON 序列化的最小事实。包含流派与版本、缺口、推断、关键数值的有界变化，不含自由文本、来源、原始局或密钥。由主控在 Match.snapshot、HexCoach.key、analysis 的 recent/迟到回复处接入。切换不触发自动请求。只读查询和草稿接口请在独写进度说明，主控在 12 位联调时接入。草稿采用 [维护格式](BUILD_CATALOG.md) 的原始行，个人身份与 ID 由主控重建，保留来源、可选时间点与笔记。智能体无写入权。
- 验收按 E0 独立集成 → 两条锤石贯通与艾希急速边界 → 12 位联合数据审查、智能体草稿、体验、离线包与回退 → 50 / 100 / 全英雄 → 性能和 Windows 待验清单。各线不等待另一条资料线结束才启动。Git 授权见下文，仅主控按验证通过的交付执行。

### 16:58 接收与接口补充

1. E0 已核对交接文件、工作树和远端 `978814c`，主控独立接收验证中。E1、D1、A1 已读各自记录。E1 的 `baseComplete` 表示必需卡与必需装备已满足且没有冲突，`theoretical` 枚举为 none / unknown / missing / met，只有显式 goal 或 conditions 进入该项。实战证据独立。艾希 E4 / R3 零急速已复现旧误判，两向差 42 秒。修复后主窗视图与 HUD 状态一致。计算、匹配及概率共 22 项通过，含零值、阈值、整数范围、单格与整排区别、任选组同源。
2. D1 使用 `h<heroId>-<id>`，兼容旧名只通过 legacyId 独立处理。“基础可推荐”须有适用补丁与模式、可靠技能和装备依据、通过本地结构及引用校验、核准的 evidence 与来源，内置 theory / verified 才进入可靠口径，single / community 独立展示为案例，review / invalid 隔离。明确的逐条审核和实际接入凭据在主控生成的 HERO_COVERAGE 与测试中登记，未出具前一律未知。接入另需命中当前包中的 ID 并完成从选人到复盘的同景测试，区分模型测试、桌面联调、真实 Windows，实机须有设备环境、版本、场景及实测记录，目前无。D1 无需等待这些实测。
3. A1 个人接口约定 `HexBuildSchema.personal(raw, pack, {id,patch})` 同步，成功返回 `{row,warnings}`，失败 throw Error，错误可显示。raw 是维护格式的行，输入 id、heroId、legacyId、status、验证与版本元信息不采信。主控在预览前构造 `u-<小写字母数字或横线>`，复制或导入总用新 ID，编辑仅可复用本人条目。patch 为来源客户端补丁号（如 16.24），显式不符退回草稿供复核，缺失提示核对。有效时 status 固定 custom。另存由主控做再次校验、包版本一致检查与本地持久化。A1 请提供离线投影、草稿与来源接口，注入校验函数即可，时间片与争议笔记独立保存，永不进缓存上下文或云请求。个人库限制 100 条，JSON 单次 256 KiB。无个人写入口交给模型。
4. A1.1 已按接口建议在 kind=value 的 check 增加 value，未知或越界为 null。个人行提供正整数 revision，首次为 1，更新时递增。主控将采用 advance 引用边界，统一缓存、recent 和迟到回复。
5. 上述补充以实际发布前的测试记录更新。下一批处理 RC3 固定快照和独立包格式，随后首 12 位联调。

### 17:04 交接与复核

- E0 已验收。[PR #2](https://github.com/xuchenxiang123/HexLens/pull/2) 从 integration/v0.9 的 `9530bc34bb94cf9a9991e17da43316426e662bfc` 合并，main `67c217b9d30d8c0fd5f57fea7f64e6206deb3ab7`。23 个文件，差异、无待决审批和检查、无冲突、合并双亲与树均回读通过。隔离输入 21 项通过，Node 306/306，含 2768 布局、选人跟随、换人、重排、开局、撤销与停用，原生和桌面模拟。独立本地归档与专项归档的 145 个条目逐字节相同，ZIP 元数据时间不同。没有发布或 Windows 实机证据。
- D1 请按最终快照重核。pilots 30，amber 88，azure 84，jade 90。共 173 人 292 行。四份 JSONL 的 SHA-256 前 12 位分别为 `ee5f4c5d6bf6`、`a784b58777e5`、`6b3ae7b828e9`、`799d27ce4233`。主控仅对这份冻结输入做构建，额外专项参数另表维护。不将 284 行快照结果当终稿。D2 暂不写 JSONL。
- A1.1、A1.2 冻结回报已收。A1.3 可直接测试已导出的 `HexBuildSchema.personal`。主控在接线处隔离完整本地状态（含第九项计算、超过 32 项的检查），摘要上限保留，专项无需扩大云端字段或重写已冻结的代码。另补个人互刷前提与已确认卡一致性。E1、D1、A1.3 仍在进行。
- 第一批新增核心将以 12 位数据、局部试算与离线模拟先行，分批追加正式入口、智能体和体验。首批暂不对外宣称已完成局内实测。

### 17:16 生效规则接口

- E1 与 A1 均继续直接使用求值行。主控增加 `HexBuildMatch.effective`，已统一收窄必须互刷的 core、alt、anyOf、side 和 card，去重推断。原始行保留在 book。请勿把书中原始声明用作开局提示。主控 `tests/build-handoff.test.cjs` 已用个人草稿四种变体贯通 E1 开局、详情、卡位与 A1 上下文，另测普通可选互刷保持可替换。两项均通过。
- A1.1–A1.3 已读交接，待正式缓存与个人入口联调。A2 可独立新增 app/agent-*、tests/agent-* 的偏好和版本变化建议、合成字幕时间线、只读复盘和无网络降级，沿用原边界。不得回写已冻结模块，依赖调整先记入专项表。E1 交接后可先在独立新文件对照核心、任选组、手动目标与旧档的窄窗和同景测试，共享入口由主控接线。

### 17:17 D1 接收与 D2 派工

- 主控复跑 D1 原表核对及 9 项测试。采用终稿 292 条的 59 项证据范围，构建时移除 52 个仅由装备、单卡或讨论支持的整套热门标签和 3 个缺乏新玩法证据的标签。按实际范围给出单卡、三件套、社区与近期案例依据。原始统计不能证明组合流行度。
- D2 起由数据专项负责 amber、jade、azure 的后续研究。四个 JSONL 和三份原研究手记是 D1 与首轮集成的固定输入，暂不直接覆盖。释放 **新增** `data/revisions/D2-*.json`、`docs/v0.9/data-research/D2-*`、`tools/data-audit-d2-*`、`tests/data-audit-d2-*` 单写权。先按既定 12 → 50 → 100 → 全英雄查缺，优先职业盲区、只有单一基础路线的英雄、近期独立案例、首发日期、同源去重和争议失效。原始搜索不重复。鼓励给出能支持“当前热门”的独立多作者证据，资料不足保持原级。
- D2 的修改建议采用稳定 ID 到增量对象的映射，可含 addSources（同维护格式）、removeTags、addTags、popularity、risk、pivot、status、reason、checked；新路线另交同一 JSON 的 additions 数组，根为 {changes,additions}。不擅改公式或确认为实战验证。由主控核对后择项纳入新版本。若 D2 不需要变动则交证据与缺口即可。请按批交接，不要为进度堆条目。
- A1 与 E1 当前联合回归 56/56，含 4 种必需互刷声明和保留普通替代。正式入口联调继续单列。

### 17:24 第一批核收与接线

- E1、E2、A1、A2 已读交接。已实接最小上下文至 Match.snapshot、HexCoach.key 与 analysis 的旧候选回看，涵盖 A → B → A 迟到结果、超出 8 项摘要的第九项、50 次切换不额外请求。E1 搭配个人四种互刷目标回归通过。E2 和 A2 正式桌面连通待验。D2-050 已读入待单独审核，继续 100 与全量。
- E3 释放 **新增** app/experience-catalog.js 与 .css、tests/experience-catalog*、docs/v0.9/EXPERIENCE_CATALOG.md，仍只做展示和离线测试。请提供 `HexExperienceCatalog.render(target,{rows,total,favorites,activeId,hero})`，浏览器全局和 CommonJS，target 为容器。rows 为经过主控过滤分页的 **库原始行**（最多 12 条，含 id、hero、status、summary、gear、sample、popularity，个人可无样本），favorites 是稳定 ID 数组，activeId 也是稳定 ID。hero 是当前查看的本局英雄或空串。主控负责搜索、分页、筛选。行附查看 data-a=buildSee、收藏 data-a=buildStarRaw、复制 data-a=buildCloneRaw，data-v 均为稳定 ID。请明确单卡、三件套、社区证据的边界，review / invalid 不提供关注。E3 可以同时新增单独文件 app/experience-odds.js 与 .css 并离屏测试，接口 `HexExperienceOdds.render(target,result)` 只渲染 HexBuildProbability.simulate 的结果，主控提供目标和轮次表单。其他共享入口继续由主控负责。如果本节发布时已实施同类组件，请保留工作，在独立文件适配并在专项表说明。
- A2 接收后请优先在独立测试核查实际缓存、个人校验、版本差异、声明与求值一致性。新发现记入 AGENT_PROGRESS，避免重复新建同类功能。无其他独立事项时保留交接待接线回归。D2 保持原批次。
- 已完成第一轮 173 人 292 行的离线构建与模型测试。12 → 50 → 100 → 全英雄依次核对，290 条可显示，2 条待复核隔离。分类为 238 条机制理论、27 条多来源、25 条单例、2 条跨版待核。对应 239 个有序三件套、1 个无序、52 个参考。模拟覆盖 89 次必需组选择、519 次装备售出、108 次冲突、177 个手动项撤销、2328 次反查。完整玩家界面、真实 Windows 与官方审查不在这些数字中。

## 历史记录

2026-12-29 初检，工作区干净，分支 feat/v0.8-experience，8cad40f。尚无 0.9 代码。原有 11 种通用方向与 9 个专属案例，手动和本机局均有候选、确认、记录和局内展示。保留 0.8 实机待验项目。

国服 26.24 巨星之路常规，客户端 16.24，Data Dragon 16.24.1。AramHex data-v29，12 月 23 日 11 时截点，64,451,257 场，173 位英雄、238 张卡。初始清单排除其他模式。先核对资料并验证 12 位英雄的完整链路。

## 主控与文件交接

2026-12-29 16:27 北京时间，本窗口接任唯一持续主控。职责包括接口、数据一致性、兼容性、分批联调、证据和最终验收。沿用当前共享工作树，不切分支。0.8 的提交授权不延续到本线。

| 线 | 单写负责人和范围 | 当前交付 / 验收 |
| --- | --- | --- |
| 0.8 收尾 | 0.8 窗口，选人、主窗、桌面入口、预载、样式、悬浮及配套测试 | 免框选、换人、进局收起、预选。待 [交接记录](../ITERATIONS.md) 或明确完成回报。接手前核对差异 |
| 数据 | 主控，data/builds/pilots.jsonl、基础机制、版本、校验、开发工具和独立包 | 首 12 位以证据分级，编号、版本、来源和撤销可验证 |
| 扩展研究 | amber、jade、azure 各自仅写 data/builds/同名.jsonl 和本目录 research-同名.md | 去掉首批后按英雄编号排列，依次 54、54、53 位。按英雄审核案例与常规构筑 |
| 计算与模拟 | 主控，新增 app/build-*、tests/build-* | 旧核心任选与参考装、新无核心与多核心、冲突/待核、装备售出、局间隔离，评分卡位不变 |
| 局外研究辅助 | 主控，本目录设计和候选导入边界 | 不新增服务或模型调用。未经校验不能写入本局，断网与无 Key 必须可用 |
| 集成 | 交接后由本主控统一接入 | 同一份结果贯通选人、主窗、卡位、阵亡、主动查看和复盘。0.8 RC2 归档与实机验收独立 |

基线证据为 `node --test tests/*.test.cjs` 292/292，无跳过。首次检查交接记录时尚无“已交接”。现阶段在独立文件验证锤石、无必需强化路线，模拟通过后再扩至 12、50、100、全部。macOS 尚无 Windows 和真实对局证据。禁止将脚本模拟计入实机。

### 首个独立交付

- 0.8 更新至 `50b21c9`（RC2 验收说明），交接标记为“正在修改”。本轮不写其共享文件。已完成独立 `build-match.js`、`build-runtime.js` 与锤石两条样例。保留旧规则，区分核心、参考装、冲突、手动条件、未知与成型。手动移除的强化不能由同局图标重新加入。
- `node --test tests/build-match.test.cjs tests/paths.test.cjs tests/session.test.cjs tests/hud.test.cjs` 39/39。使用原选人解析、评分、HUD 及状态模拟同局、换局和快照，不需要模型或网络。主入口尚未接入。
- 基础数据提取核对了 173 份客户端技能文件、英雄全表、197 个装备编号、238 个常规强化编号和 13 种演出。data-v29 英雄强化、三件套的字节数与 SHA-256 均匹配发布清单。基础冷却不等于模式内最终值。下一项是按十二位英雄证据接入公式、条件和数据校验。

### 源码集成授权更新 · 2026-12-29

本轮起至 0.9 结束，主控按用户新授权统一办理已验证交付的 Git 提交、正常推送 `origin/integration/v0.9`、PR 审查及普通合并至 `main`。唯一目标为公开仓库 xuchenxiang123/HexLens。专项不再操作 Git。共享工作树不切分支，使用独立工作树按清单集成。核对公开内容、固定提交、差异、检查、审批、冲突和远端结果。禁止直推 main、强推、重写历史、删除远端分支、改仓库设置、打标签、上传制品、发布及部署。其余授权不变。

首轮远端 main 为 `777c536`，验证范围固定到 `50b21c9`（20 提交、71 文件，含 RC2 和验收说明）。排除未交接选人代码与 0.9 研究数据。

### 第一轮集成回读与设计评估

- 2026-12-29 16:44 北京时间，固定提交 `50b21c9` 经 `integration/v0.9` 提交 [PR #1](https://github.com/xuchenxiang123/HexLens/pull/1)，普通合并 `978814ceb98e54ab826190f6578e640534048fec`。回读 main 的双亲为 `777c536` 与 `50b21c9`，源码树与提交一致。
- 隔离验证 20 项通过，含 Node 292/292、桌面/选人、2768 个选人布局、200 组 HUD、1200 组原生几何、33 个预览、PowerShell 和原生编译、虚拟时钟 12 小时、打包及 142 个归档条目检查。macOS 模拟，未验证 Windows 实机，未发布。
- 采用[架构与持续方案](ARCHITECTURE.md)。核心追踪、资料候选和视频证据分工，单主控按玩家流程集成。0.8 免框选专项尚在写入。下一步核对海斗模式技能覆盖，补任选组、概率边界、包校验和首批端到端数据。
