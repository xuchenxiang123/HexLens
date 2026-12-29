# 单独启动 PowerShell。替换嵌入代码的窗口和左键接口，模拟复采期间的状态变化，不读取真实输入。
$ErrorActionPreference='Stop'
$source = [IO.File]::ReadAllText((Join-Path (Split-Path -Parent $PSScriptRoot) 'app/watch.ps1'))
$tree = [System.Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$null)
$code = $tree.Find({param($node) $node -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $node.Value.Contains('public sealed class LensProbe')}, $true).Value
$mock = @'
    public volatile bool toggle = true, down, pointerOwned = true;
    public int count, mouseX = -640, mouseY = 360;
    public void Setup() { game=new IntPtr(1); owner=127; X = -1280; Y = 0; W=1280; H=720; Left=60; BandWidth=1160; }
    public string sampleJson;
    public void Before() {sampleJson=press; beforeCapture=press!=null;}
    public void Arm() { armUntil=Now+1450; }
    IntPtr GetForegroundWindow() { return new IntPtr(toggle?1:0); }
    public int notification = 5, queryResult;
    int SHQueryUserNotificationState(out int state) { state=notification;return queryResult; }
    uint GetWindowThreadProcessId(IntPtr h, out uint pid) { pid = owner;return 1; }
    static bool GetClientRect(IntPtr h, out Rect r) { r=new Rect{right=1280,bottom=720}; return true; }
    static bool ClientToScreen(IntPtr h,ref Point p) { p.x = -1280; p.y = 0;return true; }
    IntPtr SetThreadDpiAwarenessContext(IntPtr h) { return h; }
    IntPtr WindowFromPoint(Point p) { return new IntPtr(pointerOwned?1:0); }
    bool GetCursorPos(out Point p) { p=new Point{x=mouseX,y=mouseY};return true; }
    Thread reader;
    short GetAsyncKeyState(int key) {
        if(key!=1) throw new Exception();
        reader=Thread.CurrentThread;
        Interlocked.Increment(ref count);
        return (short)(down?-32768:0);
    }
    // 只替换输入流，使用实际的 StartPipe、ReadPipe 和 Sample 线程。
    sealed class Commands : IDisposable {
        readonly AutoResetEvent ready = new AutoResetEvent(false);
        string line;
        public void Send(string value) { line=value; ready.Set(); }
        public string ReadLine() { ready.WaitOne(); return line; }
        public void Dispose() { ready.Dispose(); }
    }
    readonly Commands commands = new Commands();
    public void Permit() {
        commands.Send("{\"arm\":true}");
        if (!SpinWait.SpinUntil(()=>{lock(inputGate) return Armed && sawUp;}, 1500))
            throw new Exception("sampling thread did not observe release");
    }
    public bool BusyPress() {
        // 主线程不调用 Pulse。按下后最多等 75ms，恢复主循环前已松开。
        down=true;
        try { return SpinWait.SpinUntil(()=>press!=null,75); }
        finally { down=false; }
    }
    public void EndSampling() {
        commands.Send(null);
        if (!SpinWait.SpinUntil(()=>Stopping,1500)) throw new Exception("pipe not stopped");
        if (reader==null || reader==Thread.CurrentThread || !reader.Join(1500))
            throw new Exception("sampler not stopped");
    }
'@
$code=$code.Substring(0,$code.IndexOf('[DllImport('))+$mock+$code.Substring($code.IndexOf('[DllImport("user32.dll")] static extern IntPtr GetDC'))
$code=$code.Replace('new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false))','commands')
if ($code -match 'OpenStandardInput|extern .*GetAsyncKeyState|extern .*GetCursorPos') { throw 'missing input mock' }
Add-Type -TypeDefinition $code
function Assert-ClickMessage([string]$json) {
    # Windows PowerShell 5.1 和 PowerShell 7 对连续右大括号的格式化行为不同。
    # 要求末尾的坐标也能被 JSON 正常解析，不能仅核对 SentPress。
    $click=$json | ConvertFrom-Json
    if ($click.type -ne 'click' -or $click.x -is [string] -or $click.y -is [string] -or
            $click.x -ne 0.5 -or $click.y -ne 0.5) { throw 'invalid click message' }
}
$p=[LensProbe]::new()
$p.Setup()
foreach ($state in @(1,2,3,4,5,6,7)) {
    $p.notification=$state
    if ($p.Exclusive() -ne ($state -eq 3) -or !$p.SignalKnown) { throw "fullscreen state: $state" }
}
$p.notification=3
$p.queryResult=-1
if ($p.Exclusive()) { throw 'failed shell query treated as fullscreen' }
if ($p.SignalKnown) { throw 'failed shell query reported as known' }
$p.Panel = 'open'
$p.Changes = [int[]]@()
$p.Send('{"type":"frame"}')
$null=$p.Pulse()
if($p.count -ne 0) { throw 'poll without arm' }
$p.Arm()
$p.mouseY=719
$null=$p.Pulse()
if($p.count -ne 0) { throw 'poll in wrong area' }
$p.mouseY=360
$p.pointerOwned=$false
$null=$p.Pulse()
if($p.count -ne 0) { throw 'poll outside game' }
$p.pointerOwned=$true
$p.down=$true
$null=$p.Pulse()
if($p.FollowClick) { throw 'drag' }
$p.down=$false
$null=$p.Pulse()
$p.down=$true
$null=$p.Pulse()
if ($p.FollowClick) { throw 'premature click' }
$p.Before(); $p.CheckPanel()
if (-not $p.SentPress) { throw 'missing click' }
Assert-ClickMessage $p.sampleJson
if(-not $p.FollowClick -or $p.Armed -or $p.count -ne 3) { throw 'click and disarm' }
$p.Arm()
$p.toggle=$false
$null=$p.Pulse()
if($p.Armed -or $p.count -ne 3 -or $p.FollowClick) { throw 'focus' }
'OK'

foreach ($scenario in @('closed','unknown','changed','shift','expired','latePress','lostFocus','closedExpired')) {
    $p = [LensProbe]::new()
    $p.Setup()
    $p.Panel='open'
    $p.Changes=[int[]]@()
    $p.Send('{"type":"frame"}')
    $p.Arm()
    $null=$p.Pulse()
    $p.down=$true
    $null=$p.Pulse()
    if ($scenario -ne 'latePress') { $p.Before() }
    switch($scenario) {
        'closed' { $p.Panel='closed' }
        'latePress' { $p.Panel='closed' }
        'lostFocus' { $p.Panel='closed'; $p.toggle=$false }
        'closedExpired' { $p.Panel='closed'; [Threading.Thread]::Sleep(165) }
        'unknown' { $p.Panel='unknown' }
        'changed' { $p.Changes=[int[]]@(1) }
        'shift' { $p.Shift=$true }
        'expired' { [Threading.Thread]::Sleep(165) }
    }
    $p.CheckPanel()
    $accepted=$scenario -eq 'closed'
    if ($p.SentPress -ne $accepted -or $p.Armed -or $p.FollowClick -ne $accepted) { throw "click condition: $scenario" }
}
'fast close accepted, ambiguous and stale clicks cancelled'

foreach ($scenario in @('shortPress','lostFocus','stopWhileArmed')) {
    $p=[LensProbe]::new()
    $p.Setup()
    $p.Panel='open'
    $p.Changes=[int[]]@()
    $p.Send('{"type":"frame"}')
    $p.StartPipe()
    try {
        [Threading.Thread]::Sleep(35)
        if ($p.count) { throw 'background poll before authorization' }
        $p.Permit()
        if ($scenario -ne 'stopWhileArmed') {
            if (-not $p.BusyPress()) { throw "missed short press during OCR: $scenario" }
            if ($p.down -or $p.SentPress -or $p.FollowClick) { throw 'press sent before recapture' }
            if ($scenario -eq 'lostFocus') {
                $p.toggle=$false
                if ($p.Pulse()) { throw 'focus loss ignored' }
                $p.toggle=$true
            }
            $p.Before()
            $p.Panel='closed'
            $p.CheckPanel()
            $accepted=$scenario -eq 'shortPress'
            if ($p.SentPress -ne $accepted -or $p.FollowClick -ne $accepted -or $p.Armed) {
                throw "unexpected async result: $scenario"
            }
            if ($accepted) { Assert-ClickMessage $p.sampleJson }
        }
    } finally { $p.EndSampling() }
    $afterStop=$p.count
    $p.down=$true
    [Threading.Thread]::Sleep(35)
    if ($p.Pulse() -or $p.count -ne $afterStop) { throw "input after stop: $scenario" }
}
'background sampler: short press retained during OCR, focus loss cancels, stop ends polling'

# 桌面版使用系统 Windows PowerShell。即使测试由 pwsh 发起，也核对旧版 .NET 输出的真实报文。
if ($PSVersionTable.PSEdition -eq 'Core' -and $IsWindows) {
    $windowsShell=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $simulate=@'
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition ([Console]::In.ReadToEnd())
$probe=[LensProbe]::new()
$probe.Setup()
$probe.Panel='open'
$probe.Changes=[int[]]@()
$probe.Send('{}')
$probe.Arm()
$null=$probe.Pulse()
$probe.down=$true
$null=$probe.Pulse()
$probe.Before()
$probe.CheckPanel()
'@
    $messages=@($code | & $windowsShell -NoLogo -NoProfile -NonInteractive -Command $simulate)
    if ($LASTEXITCODE -ne 0 -or $messages.Count -ne 2) { throw 'Windows PowerShell click simulation failed' }
    Assert-ClickMessage $messages[1]
    'Windows PowerShell: valid numeric click message'
}
