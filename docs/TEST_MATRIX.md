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
