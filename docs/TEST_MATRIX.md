# 0.8 测试与验收

所有命令从源码根目录运行。使用独立资料目录、模拟对局和模拟模型，不接触个人复盘。Windows 专项使用隔离桌面。

| 层次 | 命令与环境 | M1 结果 |
| --- | --- | --- |
| 逻辑 | Node 25.2.1，`node --test` | 基线 252 通过，M1 258 通过 |
| 采样模拟 | PowerShell 7.7.1，分别执行 `pwsh -NoProfile -File tests/watch-check.ps1`、`press-check.ps1`、`board-check.ps1` | macOS arm64 通过，模拟窗口、坐标、按键和像素 |
| 编译 | `pwsh -NoProfile -File tests/native-compile.ps1 <引用程序集目录>`，Microsoft.NETFramework.ReferenceAssemblies.net48 1.0.3 的 build/.NETFramework/v4.8 | Roslyn C# 5 四组通过，仅编译 |
| 桌面 | Electron 45.8.2，`electron tests/desktop-smoke.cjs`、`electron tests/hud-preview.cjs <输出目录>`、`electron tests/game-assist-smoke.cjs app <输出目录>` | macOS 隔离联调，未运行真实游戏栏 |
| Windows | `powershell.exe -NoProfile -File tests/native-draw-check.ps1`、`pwsh -NoProfile -File tests/dxgi-check.ps1`、`electron tests/windows-overlay.cjs` | macOS 无 Forms 和 GDI+，两脚本基线即不可运行。置顶和 WinRT 待 Windows |
| 呈现 | [独立测试窗口](FULLSCREEN.md#重复实验) 与真实自定义局分开 | 无 Windows 交互桌面，待验 |

## 实机记录模板

每项另起一行，区分测试窗口与真实游戏。记录系统构建、显卡驱动、主副屏、桌面与游戏分辨率、各屏缩放、游戏菜单模式、窗口覆盖、D3D 信号、采集及错误码、认出张数、有效评级、提交后端、回读、本人可见性、穿透、焦点、恢复和耗时。只用匿名数值，不记录角色账号或本机链接。

- Windows 10 / 11，单屏、双屏、混合缩放、主副屏互换、游戏和桌面分辨率不同。
- 1366 × 768、1920 × 1080、2560 × 1440、3440 × 1440、3840 × 2160。每档检查 100%、125%、150%、175%、200%，分别使用窗口、无边框、独占。系统不提供的档位注明不可用。
- 依次展开三张与四张，单刷、全刷、取消、重开、选中、按 Tab 核对、阵亡、复活，切出返回、移动、换模式、重连、停用。每步检查原卡位、无过期结果、无焦点抢占。退出后检查观察进程、端口和快捷键释放。

## M2 与 M3 增量

M2 的同景像素对比见 [设计规范](DESIGN_SYSTEM.md)。M3 的操作步骤见 [玩家流程](PLAYER_FLOW.md)。除基线外已加入按键交换、外部占用、写入失败、不保存授权、切出后的暂停与恢复、换牌时序、全刷、遮挡、手动出装、阵亡与复活、加载中切换预览及回收。桌面联调在 396 × 480 验证主按钮可见。HUD 预览每档从 8 张增至 11 张，加入 80%、125% 和左侧状态，三档共 33 张。独立原生位图检查新增校准、左侧标记和带缩放的评级采样，待 Windows。

## 0.8 坐标矩阵

- `node --test tests/diagnostics.test.cjs` 使用模拟前台、屏幕与后端。以上五个分辨率 × 五档 DPI × 两个屏幕原点（含负坐标和混合缩放）× 三种信号（窗口、铺满、铺满并有全屏信号）× 三或四列 × 四种校准值，共 1200 组。核对卡位、物理客户区、DIP、原生交接与 Electron 回退。全屏信号只是测试输入。
- `electron tests/hud-matrix.cjs <输出目录>` 使用实际预加载和透明页，五档尺寸、五档模拟 DPI、两种列数及四种校准值（80% 上移 4%、100%、125%、125% 上移 4%）。每组等对应 IPC 帧确认，校验完整卡名、文字溢出、卡片相交、徽章与脚注净空。200 组通过，中心最大偏差 0.549 物理像素以内，最小水平间隔 12.89 物理像素以上。抽样输出十张图。这里使用四个长标题和设定列距，未覆盖实机所有裁剪和字体。
- `pwsh -NoProfile -File tests/native-geometry-check.ps1 <输出目录>/matrix.json` 执行 native.cs 中的 Bottom 与 Scale，无需显示驱动。8 个尺寸 × 3 种状态 × 5 个位置 × 10 档大小共 1200 组通过。与上述 200 组文档布局比较，提示高度与下沿最大偏差各为 1.75 个物理像素。实际显示、文字抗锯齿和鼠标穿透不在此测试范围。

## 选人和交接

- `node --test tests/draft.test.cjs tests/draft-watch.test.cjs tests/game-assist-ipc.test.cjs` 核对分段、低样本、改选、声明版本、前台权限、释放、旧消息、重复、断流及空读。未运行游戏。
- `pwsh -NoProfile -File tests/draft-check.ps1` 运行真实 C# 匹配和框选约束。173 个称号、165 个多字名、8 个单字名拒绝、合并文本、歧义、越界与脚本语法通过。加上选人探针后共五组 .NET Framework 4.8 C# 5 编译通过。
- `electron tests/draft-smoke.cjs <输出目录> [app目录]` 主窗和真实预载使用临时资料目录。注入模拟进程和本机局面。检查主窗 454 × 756、760 × 756 和 396 × 480、三人比较、同英雄确认、取消、换英雄、安全停止和再次开局。首次小窗三人对比时首个流派按钮下缘被裁，收紧间距，加入主按钮和授权按钮完整可见断言后通过。
- `electron tests/draft-layout.cjs [app目录] [输出目录]` 在 396 × 480、454 × 756、730 × 480、760 × 756，逐一检查四个分段的 173 位英雄，合计 2768 个查阅与预选场景。按原始胜场和场次交叉相乘算名次，独立比对展示胜率及场次。固定最长三人，核对移除键、选中行、展开说明和首个流派的点击区域。测试使用本机 Electron 字体，未替代 Windows 字体和焦点检查。
- `electron tests/preview-smoke.cjs <单文件 HTML> <输出目录>` 关闭预载、拦截外部请求，在 1100、730 和 396 宽度检查对比、选中行露出、搜索不覆盖预选、手动开局及归档。网页没有自动识别入口。
- `powershell.exe -NoProfile -File tests/draft-ocr-check.ps1` 从生产脚本提取真实系统 OCR 函数，输入中文英雄名、称号和空白合成图。macOS 缺 Windows 运行环境，脚本前置条件失败，待 Windows。即使通过也需用客户端核实框选交互、真实字体、焦点、[窗口 DC 局部拷贝](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-bitblt)和 [OCR 语言支持](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine)。

## 便携包离线自检

在 Windows x64 解压目录运行 `powershell.exe -NoProfile -File .\resources\tests\windows-check.ps1`。使用源码时将路径换成 `.\tests\windows-check.ps1`。各子项使用独立进程，默认只测合成样本。输出位置默认为系统临时目录，可用 `-ReportDirectory` 指定。返回 0 代表六个离线项通过，1 代表失败，2 代表环境缺少项目。无论返回值如何，真实客户端、游戏画面可见性、独占全屏字段都为 null。

`pwsh -NoProfile -File tests/windows-report-check.ps1` 使用临时子脚本校验缺文件、空输出、抛错、路径冲突和脱敏。macOS 运行报告检查通过，真正的入口返回 2，watch、press、board 通过，dxgi、native-draw 和 draft-ocr 明确不可用。Windows 的六项真实运行仍待验。

## 候选归档

以干净的源码快照和官方 Electron 45.8.2 Windows x64 ZIP 为输入。先按 [开发与测试](../README.md#开发与测试) 运行 pack.py，再以相同的 --runtime 和 --output 运行 `python3 -B tests/package-check.py`。校验运行时摘要、清单、重名、PE 头、应用入口、版本和每个文件的原始字节，重新生成并核对单文件 HTML。检查仅在本地执行，不会下载或运行 Windows 程序。

解压后把 `resources/app` 传给 draft-smoke、draft-layout、hud-preview、hud-matrix、game-assist-smoke、bench-desktop，按脚本开头的顺序提供输出目录。另用同版便携包内的 windows-check.ps1 做隔离检查。实际 EXE 冷启动、脚本执行策略、焦点、输入、OCR、驱动和全屏呈现详见 [Windows 验收说明](WINDOWS_ACCEPTANCE.md)。
