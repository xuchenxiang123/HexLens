# 0.8 迭代记录

## 2026-12-29 · M1 · D01–D03

基线 `777c536`，远端 main。工作区干净，从该提交创建本地 `feat/v0.8-experience`。0.7 的窗口覆盖与通知信号被合并，原生确认未关联画面，窗口重建只按 PID 和几何判断。现在先报窗口，再逐项报告采集、认卡、评级、提交和回读。换模式、换屏和渲染进程退出会清理或重建，超时回退，保留最近候选与本机 Game Assist 备选。详见 [全屏结论](FULLSCREEN.md)。

文件涉及 app 下的 watch.ps1、watcher.cjs、assistant.cjs、native.cs/cjs、overlay-preload.cjs、ui.js 和 style.css，以及 tests 内的管道、桌面、全屏、编译和 DPI 验证。按 [测试矩阵](TEST_MATRIX.md) 执行，Node 252 → 258 全过，桌面联调通过，基线 HUD 24 图。Game Assist 基线在 Retina 把物理像素当作 DIP，增加视口与物理分辨率双重断言后通过。watch、press、board 通过，原生相关四组 C# 5 编译通过。DXGI、Forms 的两项 Windows 脚本在本机基线即缺少组件。真实独占可见性、Game Bar、Windows 焦点、OCR 和混合 DPI 未验。下一步同景对比提示布局。

## 2026-12-29 · M2 · V01–V02

基线 `ab37629`（M1 提交），视觉原始对照 `777c536`。旧提示以识别区顶部为边界，压住样本卡框。选用 B 方案，更新 app/overlay.html、overlay.js、native.cs、assistant.cjs、game-assist.html、style.css，调整 tests 下独立回读、原生绘图、HUD 和小组件联调。详见 [三案实测](DESIGN_SYSTEM.md)。场景覆盖 4.54% → 4.11%，进入卡框高度区间的像素 7110 → 0。

按测试矩阵执行 Node 258 项与 C# 编译。原 HUD 测试把所有位于左侧的徽章判为重叠，改为双向几何相交并另验左侧留白、品质标记和卡框界限。24 张 Electron 预览和 5 档 Game Assist 通过。原生渲染及人眼阅读时间待测。下一步保留授权、精简启动和局内操作。

## 2026-12-29 · M3a · I01

基线 `983d289`（M2 提交）。此前发现图标变化后仍要等 OCR 结束才撤下旧评级。app/watch.ps1 现在先报变化列，watcher.cjs 与 tracking.js 立即撤回相关结论及点击许可，assistant.cjs 与 ui.js 通过牌面序号隔离迟到评分。保留稳定列和原先的独立两帧要求，遮挡不触发补记。未修改评分规则。

新增 tests/tracking-v3.test.cjs 和 watcher.test.cjs 案例。运行 `node --test` 261 项全过，`pwsh -NoProfile -File tests/<名称>-check.ps1` 的 watch、press、board 通过，`electron tests/desktop-smoke.cjs` 通过。真实 Windows OCR 与玩家可见延迟待测。下一步优化启动、快捷键和局内显示偏好。

## 2026-12-29 · M3b · I02–I03

基线 `07f3347`（M3a 提交）。首次连接仍需明确开启，396 × 480 小窗从长文末尾滚动改为首屏审阅与选择。仅在本次读取期间经用户按键暂停后给出单击恢复。原有手动局覆盖提醒、自动 AI 授权、版本确认及独立 Game Assist 链接保留。新增临时收起与改键，在主进程先试注册，通过后原子替换独立设置文件，失败保留原设置。涉及 app 下 controls.cjs、main.cjs、preload.cjs、assistant.cjs、ui.js、style.css 和 tools/pack.py。

`node --test` 267 项通过，含 controls、game-assist-ipc、diagnostics、watcher。用隔离资料目录执行 `electron tests/desktop-smoke.cjs` 通过，检查最小窗截图、重复按键、恢复与停止。快捷键、对局、OCR 和网络均模拟。真实 Windows 全局键占用可能在保存后变化，临时隐藏不停止读取和已授权分析。下一步做本机预览与位置、缩放校准。

## 2026-12-29 · M3c · I04

基线 `e4ed100`（M3b 提交）。原来局内比例和位置固定，出装文本也可能在阵亡后选卡时留在消息里。新增当前屏 5 秒虚拟样本校准、上移和缩放、左右侧、待机隐藏。出装与选卡互斥，待核对信息优先。原生绘图、穿透检测和独立标记采样跟随设置，Game Assist 仍由玩家通过游戏栏摆放。详见 [操作清单](PLAYER_FLOW.md)。涉及 app 的 controls、assistant、main、preload、hud、overlay、native.cs、ui 与 style，tests 下 desktop-smoke、hud-preview、controls、watcher、native-draw-check 和 fullscreen-readback。

按 [测试矩阵](TEST_MATRIX.md) 执行 `node --test` 270 项全过，watch、press、board、四组 C# 编译、33 张 HUD、Game Assist 与桌面联调通过。新增用例首次发现阵亡时选卡仍携带装备文案，修正生成层后通过。原生像素、真实快捷键和游戏焦点仍需 Windows。下一步同条件测量识别、同步和渲染开销，扩展分辨率及缩放矩阵。

## 2026-12-29 · M4a · P01

基线 `4f0229b`（M3c 提交）。app/icons.cjs 原来重复计算相同四列，现仅缓存最近一排比对摘要与结果，三份模板共用采样读取。app/watcher.cjs 和 game.cjs 在会话结束时释放。新增 tests/bench-vision.cjs，扩展 icons 和 watcher 测试。运行 `node --test` 273 项通过，1800 组差分逐字段一致。四列全变 P50 1.154 → 0.722 ms，稳定 1.147 → 0.021 ms，详见 [性能实测](PERFORMANCE.md)。真实帧噪声、采集和 OCR 未验。下一步测桌面同步、绘制和长期资源。

## 2026-12-29 · M4b · P02

基线 `d2524bd`（M4a 提交）。app/assistant.cjs 按画面编号分离内容、位置和置顶恢复，保留原生与固定面板续期。app/ui.js 复用同一次分析，优先把评分发往局内。tests/watcher.test.cjs 验证同分、换分、位置漂移、异常隐藏、原生回退，新增 tests/bench-desktop.cjs。按 [实测记录](PERFORMANCE.md) 对照五轮，200 次相同更新从 200 次重绘到 0 次，布局中位时间 1.555 → 0.995 ms。

`node --test` 通过（含下一轮矩阵 276 项），桌面、HUD 与固定面板联调通过。新矩阵尝试在普通隐藏窗口连续截图后等待动画帧，60 秒超时。改用 Chromium 离屏绘制后 200 项通过，将在下一轮独立提交。Windows GPU、OCR 与显示器实测待验。下一步交叉验证原生几何及长时间资源。

## 2026-12-29 · M4c · P03

基线 `29cdff4`（M4b 提交）。tests/diagnostics.test.cjs 扩展负原点与两种后端切换，tests/hud-matrix.cjs 用 Chromium 离屏执行真实透明页，tests/native-geometry-check.ps1 直接编译生产比例函数。按 [坐标矩阵](TEST_MATRIX.md#08-坐标矩阵) 执行，Node 276 项、4 组编译通过，1200 组信号模拟、1200 组原生计算和 200 组布局通过。Windows 系统和驱动仍待验。新增方向为客户端选人时的英雄统计、自动识别与流派准备，保留 M4 长时观察及候选打包。

## 2026-12-29 · S1 选人 · I05

基线 `a5bac40`（M4c 提交）。用户反馈选择和交换英雄时缺少对比，原选择器会直接修改当前阵容。新增 app/draft.js 与 draft-ui.js，用主窗独立视图查榜、同档对比、预选和手动演练。ui.js 沿用原有保存、模式和版本确认，接入首个本机对局后撤销不匹配预选。index.html、style.css 和 tools/pack.py 同步，未修改 engine.js 和原始统计。

`node --test` 280 项，`electron tests/desktop-smoke.cjs`、`electron tests/draft-smoke.cjs <输出目录>` 与离线预览打包通过。检查 454 × 756 和 396 × 480 两种实绘，模拟英雄变化、版本确认、再次开局、手动开局。未触发网络或系统快捷键。随包历史统计不能说明当前补丁或个人胜算，Win32 客户端与真实局间切换未验。下一步单独授权局部名称识别。

## 2026-12-29 · S2 选人 · I06

基线 `46be43e`（S1 提交）。用户选择自动识别。对局接口尚无响应时，在 app/draft-watch.cjs、draft-watch.ps1、draft-probe.cs 中实现前台手框名称和双帧确认。main、preload、ui、draft-ui 和 style 负责单次授权、结果与撤回，tools/pack.py 补齐文件。不保存截图或修改客户端。

按 [选人矩阵](TEST_MATRIX.md#选人和交接) 运行，Node 287 项、桌面及选人联调、173 人匹配规则与 5 组编译通过。macOS 的匹配测试初次缺 System.Collections 编译引用，补齐测试环境引用后通过。小窗按钮裁切已修正。真实 Windows OCR 自检在当前系统报缺运行环境，不能推定识别率。客户端同窗换页无法自动辨别，界面明确提示停止。下一步回到 M4 长期资源检查和候选构建。

## 2026-12-29 · M4d · P04

基线 `352c612`（S2 提交）。短测无法区分临时缓存和跨局残留。tests/soak.cjs 对照 d2524bd 与本轮基线，驱动 36 局虚拟时间，首次框架缺主窗状态回调，补上与生产一致的回调后两组通过。12 小时模拟中各局停用都清空临时资源。两组真实 30 分钟隐藏窗口观察也已结束，重复画面 361 → 0。原始测试口径、堆增量和限制见 [性能实测](PERFORMANCE.md)。Node 287 项通过。尚未测 Windows 进程、显存、游戏帧率及实际 OCR 延迟。下一步核对发布输入、完整回归并产生本地候选，不发布。

## 2026-12-29 · M1 复核 · D03

基线 `5af6e1d`（M4d 提交）。候选复核发现静态内容首次提交后原生管道仍能写入，即使停止返回绘制回执也没有超时。另有桌面首次加载未完成或无响应但未退出时无限等待的问题。新增两条原生管道和一条桌面用例，修改前均能复现。app/native.cjs 对已有画面增加 9 秒回执超时，复用既有定期提交，不额外启动采集。assistant.cjs 将首次加载超时和页面无响应交给已有单次重建流程。

运行 `node --test` 290 项、`node --expose-gc tests/soak.cjs`、桌面与选人联调通过。旧画面回执和相同写入均不能续期。实际驱动长时间阻塞与极慢机器的超时风险需 Windows 验证。下一步构建输入检查和回归。

## 2026-12-29 · M4e · P03、P04

基线 `37ce1f2`（全屏复核提交）。用户只有便携包时难以区分驱动、语言组件和程序问题。新增 tests/windows-check.ps1、windows-report-check.ps1 和 tools/pack.py 中的离线检查清单。一次运行六项合成检查，结果仅含分类、耗时与版本，现场可见性始终留空。按 [自检说明](TEST_MATRIX.md#便携包离线自检) 测试，报告路径碰撞与模拟失败通过，本机真实入口按预期返回不完整。下一步便携包字节验证和实机说明。

## 2026-12-29 · S3 选人 · I05

基线 `6d4613a`（M4e 提交）。宽窗查榜时英雄和胜率过远，想换人对比还需返回榜单。app/draft-ui.js、style.css 改为 730 以上左查右读，底部预选可跳回英雄，窄窗保留单栏。tests/draft-smoke.cjs 和新增 preview-smoke.cjs 验证三人比较、改变查阅英雄后预选不变、返回和窗口收缩。首轮截图中预选后选中行被裁切，新断言可复现，调整到页脚布局完成后再定位。

独立暂存快照执行 `node --test` 290 项，`python3 tools/pack.py --output <目录>` 与 Electron 的 desktop-smoke、draft-smoke、preview-smoke 通过。手动查看桌面和单文件预览实绘。系统 OCR 未参与本轮。下一步核验候选版本与便携包。

## 2026-12-29 · M1 复核 · D04

基线 `dae711f`（S3 提交）。选卡后收牌、切模式再切回主程序，最后一次空闲回读会覆盖真正关心的选卡记录。tests/desktop-smoke.cjs 用 GDI 三张评级转 DXGI 空闲，改前断言缺少历史诊断。app/ui.js 和 style.css 保留同一观察会话最近一次有卡位的技术状态，时间仅在展开来源时格式化，无卡名、截图或新持久化。最新记录仍是选卡时不重复显示。

独立暂存快照的 `node --test` 290 项和 `electron ./tests/desktop-smoke.cjs` 通过，检查 396 宽展开截图、待机与上一排分离，暂停恢复后两条记录清空。Windows 全屏真实回读和玩家可见性待验。下一步补充分段耗时，便于实机区分识别慢和提交慢。

## 2026-12-29 · M4f · P05

基线 `302280f`（D04 提交）。观察到提示晚时，原诊断不足以区分采样和提交。app/watch.ps1、watcher.cjs 只附带当前确认帧和文字读取用时。assistant.cjs、ui.js 单独关联当前排评分和首个带评级的布局或提交。tests/fullscreen-e2e.cjs 对齐排号，保留 timing，继续将玩家可见性留空。无新的采集、上传或落盘。

tests/watcher.test.cjs 先复现缺少计时。初测刷新样本使用不带视觉列的旧报文，无法触发刷新，改用生产视觉协议后原断言通过。独立快照运行 `node --test` 292 项、watch-check、五组 native-compile、12 小时虚拟 soak 和 desktop-smoke 通过。检查 396 宽桌面截图。测试中的 OCR 数字为注入值，真实 Windows 侧时延尚未测量。下一步核验 0.8.0-rc.1 本地构建。

## 2026-12-29 · M4g · P06

基线 `bc60446`（M4f 提交）。将 app/package.json、index.html、ui.js、style.css、native.cs 及全屏测试夹具、回读标题统一为 0.8 RC1。tools/pack.py 保留候选后缀，加入验收资料和第三方说明，tests/package-check.py 对照原始运行时和源码全量复核。更新 README、MCP 和识别说明、路线、矩阵和 CHANGELOG。正式版本的包名规则不变。

独立暂存快照按 [归档检查](TEST_MATRIX.md#候选归档) 打包，70 个项目文件与 72 个运行时文件一致。用临时样本验证运行时和预览变更、额外条目、大小写重名及版本不一致均被拒绝。Node 292 项、五组编译、预览和解压资源的选人、HUD、Game Assist 页面、bench-desktop 通过。macOS Chromium 偶发 task_policy_set 日志，未触发页面错误或失败。Windows 程序未实机运行。下一步从本次提交重新导出、构建和回归，再记录独立的候选摘要。

## 2026-12-29 · S4 选人 · I07

基线 `8c114bb`（M4g 提交，RC1）。从该提交独立构建两次，归档与单文件逐字节相同。源码 117 文件及便携包 142 个条目核对通过。跨平台回归通过，Windows 合成入口在 macOS 返回 2，原生绘制、DXGI、OCR、置顶和三种测试窗路径因平台未测。扩大全英雄验证后，发现最小窗口固定烈娜塔、努努和奥瑞利安索尔时，预选洛在全体、娱乐和中分的首个已选按钮被底栏遮住 11 像素。

app/draft-ui.js、style.css 把窄窗移除键移到名次同行，用间距分隔英雄特征。396 × 480 同景截图按钮下缘现留约 24 像素。新增 tests/draft-layout.cjs，按 [选人矩阵](TEST_MATRIX.md#选人和交接) 复核 2768 个场景及独立名次计算，全部通过。`node --test` 292 项、选人联调和单文件打包联调通过。Windows 字体与实机识别仍待验。保留 RC1，不覆盖同名包，下一轮准备 RC2。

## 2026-12-29 · M4h · I07、P06

基线 `6937e1d`（S4 提交）。RC1 已有独立摘要，修正小窗后另出 RC2。同步 package.json、桌面和原生标题、独立测试窗和回读身份、README、验收文档与变更记录。无评分、数据源、依赖或授权变更。

独立暂存快照打包并逐条核实 142 个便携文件。`node --test` 292 项、五组 C# 编译、单文件预览、解压资源的选人联调与 2768 个布局场景通过。下一步从本次提交导出并完整复测，保留 Windows 实机待验项。

## 2026-12-29 · M4 验收记录 · P06、I07

构建与回归基线 `8cad40f`（M4h 提交）。为避免用工作区试包代替实际候选，从该提交再次独立构建和检查。已对照 RC1 的同景小窗，核实 RC2 的长名与预选按钮。两次构建一致，便携包 142 项、源码 118 项核对通过。结果与摘要见 [RC2 本地结果](TEST_MATRIX.md#rc2-本地结果)。

运行 `node --test`、矩阵列出的 PowerShell 检查、五组编译、桌面和选人联调、预览、坐标矩阵及 [性能脚本](PERFORMANCE.md)。本地可执行项通过，便携自检在 macOS 退出 2，Windows 图形组件与中文 OCR 不可用。尚无实屏和真实游戏测量。修改仅涉及 docs 下的 ITERATIONS、TEST_MATRIX、ROADMAP、BACKLOG。下一步按 [Windows 验收说明](WINDOWS_ACCEPTANCE.md) 核对 OCR、驱动、真实可见性和焦点。

| 阶段 | 本地提交，按阶段内先后排列 |
| --- | --- |
| M1 显示证据、超时恢复与上次选卡 | `ab37629`、`37ce1f2`、`302280f` |
| M2 原创徽章与三端显示 | `983d289` |
| M3 刷新、授权、快捷键与校准 | `07f3347`、`e4ed100`、`4f0229b` |
| 选人查询与交接、单次自动识别、双栏和小窗 | `46be43e`、`352c612`、`dae711f`、`6937e1d` |
| M4 匹配、绘制、矩阵、切局、自检与耗时 | `d2524bd`、`29cdff4`、`a5bac40`、`5af6e1d`、`6d4613a`、`bc60446` |
| M4 历史 RC1 与本地 RC2 | `8c114bb`、`8cad40f` |

## 0.8 选人交接

**已交接** · 2026-12-29 08:56:26 UTC。0.8 选人专项 RC3 从此刻起停止写入下列 23 个文件，交由持续主控验收与整合。基线为 `50b21c9`，和 `978814c` 的树均为 `37b6ab3`。保留 RC2 `8cad40f` 及其独立验收结果，原 8 项摘要全部复核通过。RC3 尚无提交号，未暂存、提交、推送或发布。无 0.9 数据、计算或界面改动混入试包。

### 本轮解决与接口

旧框选依赖固定区域，无法判断离开选人或重排。现在玩家在前台选「选人 → 自动跟随」授权本次运行，跨局有效。主窗可「收起待命」，进入选人时尝试无焦点展开，按本人英雄切换历史强度、胜率、样本与流派。开局收起，主动最小化或隐藏不强制恢复。手动查阅保留，改用框选需另行授权。停止、退出或重载撤销授权。

- 沿用原预加载 `draft`，增加 `follow / unfollow / wait / fold`，仅推送 `draftFollow {state, hero, issue, round}`。默认关闭。临时口令只在主进程用于本机回环 HTTPS，仅读阶段和选人时自己的英雄，不写配置或日志，不进渲染器。依赖仍为 Electron 45.8.2、内置 Node 模块、已有 Riot CA 和 Windows PowerShell/CIM。未新增安装包或外部服务。
- 预选输入 `{hero, pathId, name, round?, edition?}`。跟随时附选人序号，当前英雄「确认预选」声明本局为国服 26.24 常规海斗（`16.24-normal`）。「仅跟随选人」不启动局内读取。选择「允许跟随并读取本机对局」或另行开启读取后，只有同轮切入 playing 的首个有效本机局才可自动接入。英雄相同，模式为 `KIWI` 或 `ARAM_MAYHEM`，版本、规则、卡池和核心均相符时，由 `HexDraft.handoff` 复用 `HexPaths.evaluate` 处理一次，只关注流派，评分及卡位不变。客户端两项查询无法断定版本，局内接口缺补丁时依本局显式声明，已知冲突拒绝。普通预选保留原确认。
- 换人、无有效英雄、取消、失联、重排、撤销或超时清理未交接预选。同英雄新局重新建局。轮询间的瞬时变化可能漏读。详见 [授权、接口及实机步骤](DRAFT_FOLLOW.md)。

### 文件及验证

已停止写入的 17 个未提交修改文件为 `CHANGELOG.md`、`README.md`、`app/draft-ui.js`、`app/draft.js`、`app/index.html`、`app/main.cjs`、`app/native.cs`、`app/package.json`、`app/style.css`、`app/ui.js`、`docs/ITERATIONS.md`、`docs/PLAYER_FLOW.md`、`tests/fullscreen-e2e.cjs`、`tests/fullscreen-fixture.cs`、`tests/fullscreen-readback.ps1`、`tests/game-assist-ipc.test.cjs`、`tools/pack.py`。原生及全屏夹具只同步候选标识。

已停止写入的 6 个未跟踪新文件为 `app/draft-client.cjs`、`app/draft-follow.cjs`、`docs/DRAFT_FOLLOW.md`、`tests/draft-client.test.cjs`、`tests/draft-follow.test.cjs`、`tests/draft-follow-smoke.cjs`。未改 `app/preload.cjs`、`app/game.cjs`、`app/paths.js`。

- 本地 `../work/v08/follow/candidate-rc3/` 含 Windows x64、离线预览、11 场景实绘、BUILD-INFO、TEST-RESULTS、INPUTS 与 SHA256SUMS。隔离输入为基线加上述未提交文件，交接文字随后补记且不入包。用 `tools/pack.py` 和 `tests/package-check.py` 指定同一 `--runtime` 与 `--output`，73 个项目和 72 个运行时条目通过逐字节检查。保留文件时间、权限和 `TZ=UTC` 后复构建一致。时区会影响 ZIP 时间戳。首包 SHA-256 为 `c35b980b1ba583050ba7c1bcf18c031c48ff711f54fdcc1bff7485097dc8a055`。
- macOS arm64 隔离输入执行 `node --test` 306/306 通过。运行 `electron tests/draft-follow-smoke.cjs <输出目录>`、`electron tests/draft-smoke.cjs <输出目录>`、`electron tests/draft-layout.cjs app <输出目录>`，真实 IPC 与主窗、模拟客户端和局内信号通过。4 尺寸 × 4 档 × 173 英雄共 2,768 组无布局问题。临时 HTTPS 验证证书拒绝、重定向、超时、取消与重连。单文件预览、Game Assist 页面、桌面、HUD、框选合成样本、5 组编译及虚拟时钟 12 小时局内回归通过。
- Windows 自检命令为 `powershell.exe -NoProfile -File .\resources\tests\windows-check.ps1`。在 macOS 用 pwsh 执行随包脚本返回 2，watch、press、board 通过，DXGI、原生绘制、中文 OCR 缺 Windows。真实 Windows EXE、国服客户端及 WeGame 路径、证书、选人时延与切换未验。请以收起待命 → 亚索换阿狸 → 取消重排 → 确认预选并开局 → 同英雄下一局 → 撤销及手动回退复测。
- 全屏沿用历史证据，0.7 在 Windows 11 3840 × 2160 自定义局无边框可见，独占有评分但玩家看不到。RC3 无实屏新证据。保持设备、分辨率、DPI、画质、卡列和助手设置相同，无边框 → 独占 → 无边框，分别记录采集、评级、提交、回读、人眼可见、焦点、穿透及切出恢复。Game Assist 固定面板另列。上述实机项均待验。

下一步由主控独立接收此批并办理 Git。体验专项另在 0.9 分工范围工作。
