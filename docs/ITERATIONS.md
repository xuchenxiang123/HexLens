# 0.8 迭代记录

## 2026-12-29 · M1 · D01–D03

基线 `777c536`，远端 main。工作区干净，从该提交创建本地 `feat/v0.8-experience`。0.7 的窗口覆盖与通知信号被合并，原生确认未关联画面，窗口重建只按 PID 和几何判断。现在先报窗口，再逐项报告采集、认卡、评级、提交和回读。换模式、换屏和渲染进程退出会清理或重建，超时回退，保留最近候选与本机 Game Assist 备选。详见 [全屏结论](FULLSCREEN.md)。

文件涉及 app 下的 watch.ps1、watcher.cjs、assistant.cjs、native.cs/cjs、overlay-preload.cjs、ui.js 和 style.css，以及 tests 内的管道、桌面、全屏、编译和 DPI 验证。按 [测试矩阵](TEST_MATRIX.md) 执行，Node 252 → 258 全过，桌面联调通过，基线 HUD 24 图。Game Assist 基线在 Retina 把物理像素当作 DIP，增加视口与物理分辨率双重断言后通过。watch、press、board 通过，原生相关四组 C# 5 编译通过。DXGI、Forms 的两项 Windows 脚本在本机基线即缺少组件。真实独占可见性、Game Bar、Windows 焦点、OCR 和混合 DPI 未验。下一步同景对比提示布局。
