# 全屏显示与诊断

## 已知结果

0.7 的 `777c536` 记录了一台 Windows 11、3840 × 2160 单人自定义局的观察。无边框能看到三张评级，切到独占全屏后仍有卡名和评分，但玩家看不到提示。仓库没有那次实验的逐帧记录、驱动型号、交换链状态或各后端独立实测结果，无法把失败精确归到某个 API。0.8 仍将独占下的最终可见性列为待验。

桌面窗口的置顶次序、桌面合成结果和实际扫描到显示器的游戏画面可能不同。若游戏画面没有合成这些桌面窗口，提高 Z 序不能保证提示出现。代码也不能从前台 PID 或通知状态读出游戏每帧使用的呈现路径。这里没有注入、游戏内存访问、输入模拟、修改游戏设置或反作弊规避。

## 七项证据

在「选卡 → 自动识别」切回查看「最近一次前台显示」。收牌后，「上次选卡」单独保留最近一排提示的时间和技术状态，方便与新窗口或待机状态对照。它也可能是换牌时的残缺一排。与最新前台记录相同时只显示一份。诊断只在当前观察的内存中保留，暂停观察、停用或换局后清空。收牌后的空闲提示不代表上一轮整排已显示。

| 观测 | 如何判定 | 不足时查什么 |
| --- | --- | --- |
| 1 窗口 | LensProbe 验证前台进程、HWND、PID 和物理客户区。attached 先于首帧 | 大厅、最小化、焦点和分辨率 |
| 2 采集 | frame 实测来源为 GDI 或 DXGI，连续 4 次低对比度单列告警 | 前台、遮挡、DXGI 错误码和 GDI 回退 |
| 3 认卡 | 同一窗口两次独立证据，按卡位确认。缓存心跳不计 | 刷新中的列、同图、词库版本、OCR 组件 |
| 4 评级 | 只数同列同名的 S/A/B/C/D。「—」不计 | 无样本、版本不匹配、尚未评分 |
| 5 绘制 | 原生返回当前编号的 dcomp 或 layered 说明提交成功。Electron 布局后跨帧确认，未测到合成完成 | 启动中、进程退出、超时、恢复 |
| 6 回读 | 原生对比自己绘制的青色标记，最多 85 × 68，至少 6 个样点，匹配率 60% 以上计一次，累计两次命中 | 3 次明确未中才切后端，最多 7 次无充分证据记未知。标记不能证明文字完整 |
| 7 人眼 | 玩家在目标显示器上确认本轮每个卡位的名字、评级和时机 | 只允许人工记录「看见 / 未看见 / 未核实」。自动报告固定为 null |

「确认帧」和「认卡后」是两段独立计时。[计时口径](PERFORMANCE.md#实机分段计时) 说明哪些采样被排除。计时和像素匹配都不能替代显示器上的观察。

## 路径与恢复

- `main.cjs → assistant.cjs → watcher.cjs → watch.ps1` 受本次显式许可、有效模式、前台和租约约束。单次识别另走 `game.cjs → ocr.ps1`，仅 GDI 三列，不启动持续观察。识别经 `tracking.js` 到主窗 `ui.js / engine.js / hud.js`，再按卡位发回提示窗。
- 客户区与显示器矩形相等只算铺满。另看 [Windows 通知枚举](https://learn.microsoft.com/en-us/windows/win32/api/shellapi/ne-shellapi-query_user_notification_state) 的 D3D 信号。查询失败保留未知。任一肯定时尝试 DXGI，支持单个未旋转输出内的局部 BGRA 读回。超时不重用旧图，静止关闭面板时允许短等，其余失败转 GDI。[AcquireNextFrame](https://learn.microsoft.com/en-us/windows/win32/api/dxgi1_2/nf-dxgi1_2-idxgioutputduplication-acquirenextframe) 返回访问丢失等错误时释放复制对象并退避重连。
- 普通窗口先走 Electron 透明无焦点穿透窗，按 [screenToDipRect](https://www.electronjs.org/docs/latest/api/screen#screenscreentodiprectwindow-rect-windows) 转换。铺满或有全屏信号时并行启动 `native.cjs → native.cs`。成功提交后才交接。[DirectComposition](https://learn.microsoft.com/en-us/windows/win32/api/dcomp/nf-dcomp-idcompositiondevice-createtargetforhwnd) 仅绑定自己的 HWND。创建失败或明确未检出后换 Win32 分层窗口，再失败用 Electron。回读不足不等于未检出。
- 同分辨率换模式也撤销点击和缓存，重建 DXGI 与提示层。同 PID 原位重建按新会话处理。屏幕拓扑或 DPI 改变时重新计算位置。失焦、移动和超时释放快捷键、清空面板，迟到的旧子进程消息和旧画面编号无效。原生启动 6.5 秒或已有后端接到新画面后 3.5 秒无提交回退。静态画面回读成功约 4.2 秒后会重新提交复核，若连续 9 秒没有当前编号的绘制回执则回退。写入续期数据不能替代回执。Electron 首次加载超过 6.5 秒、[窗口无响应](https://www.electronjs.org/docs/latest/api/browser-window#event-unresponsive)或渲染进程退出，每次观察最多重建一次。再次失败停止观察。主识别进程异常仍须用户重新开启。
- 有 [Edge Game Assist](https://support.microsoft.com/en-us/edge/microsoft-edge-game-assist-faq) 的 Windows 11 可在开启自动识别后点「复制全屏链接」。Win + G 打开小组件，粘贴后检查「已连接」，固定并开启穿透。回到游戏查看三或四张评级。服务仅监听随机本机端口，用一次会话的链接授权，仅返回局内卡片和简评，含已获准展示的 AI 首句。失焦或收牌清空，失去续期 4 秒后返回空牌。链接可能进入剪贴板历史，勿分享，关闭链接或停止自动识别即失效。普通浏览器打开不能验证游戏栏固定效果。可手动改无边框或切出看最近完整候选，均不代表独占修复。

## 重复实验

先执行 [测试矩阵](TEST_MATRIX.md) 的跨平台与 Windows 检查。在单独的 Windows 交互会话退出游戏和其他置顶应用。需要中文 OCR、D3D11、Windows PowerShell 5.1、.NET Framework 和已解压的官方 Electron 45.8.2 x64。源码根目录执行下列 PowerShell，输出目录每次新建。会短暂切换测试窗口显示模式，Esc 结束，勿强杀。

```powershell
$electron = (Resolve-Path .\electron\electron.exe).Path
$out = Join-Path $env:TEMP ("HexLens-" + [guid]::NewGuid())
New-Item -Type Directory -Path $out | Out-Null
$fixture = Join-Path $out 'LensFullscreen.exe'
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 /target:exe /r:System.Drawing.dll /r:System.Windows.Forms.dll "/out:$fixture" .\tests\fullscreen-fixture.cs
if ($LASTEXITCODE) { throw 'fixture compile failed' }
foreach ($mode in 'zorder','blt','flip') {
    & $electron .\tests\fullscreen-e2e.cjs .\app $fixture $out $mode
    if ($LASTEXITCODE) { throw "inspect $mode in $out" }
}
```

只允许对脚本启动的测试 PID 与 HWND 采集，点击授权被禁用。zorder 验证无边框被遮挡及夺回，blt 和 flip 分别请求两类全屏交换链。查 JSON 中的请求结果、采集来源、OCR、评级、原生提交、穿透、像素命中与恢复退出。仅测试图案通过身份、背景和遮挡检查时可保存局部 PNG。退出码 2 表示游戏运行中未测，1 表示不完整或失败，0 仍需人眼复核。不要上传截图、日志、设备路径或临时链接。
