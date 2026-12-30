# 仅在已授权的选人阶段复用前台窗口校验。只发物理客户区或离开信号，不框选、不读取画面。
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
[Threading.Thread]::CurrentThread.CurrentCulture=[Globalization.CultureInfo]::InvariantCulture
$source=[IO.File]::ReadAllText((Join-Path $env:HEXLENS_APP 'draft-probe.cs'))
Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.dll','System.Drawing.dll','System.Windows.Forms.dll'
$probe=[LensDraftProbe]::new()
$probe.Start()
$clock=[Diagnostics.Stopwatch]::StartNew()
while (-not $probe.Stopped) {
    if ($probe.Attach()) {
        $box=$probe.Bounds
        [Console]::WriteLine(('{0} {1} {2} {3} {4}' -f $clock.ElapsedMilliseconds,$box.X,$box.Y,$box.Width,$box.Height))
    } else {
        [Console]::WriteLine(('{0} -' -f $clock.ElapsedMilliseconds))
    }
    [Threading.Thread]::Sleep(160)
}
