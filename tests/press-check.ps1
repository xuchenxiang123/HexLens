# 单独启动 PowerShell。替换嵌入代码的窗口和左键接口，模拟复采期间的状态变化，不读取真实输入。
$ErrorActionPreference='Stop'
$source = [IO.File]::ReadAllText((Join-Path (Split-Path -Parent $PSScriptRoot) 'app/watch.ps1'))
$tree = [System.Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$null)
$code = $tree.Find({param($node) $node -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $node.Value.Contains('public sealed class LensProbe')}, $true).Value
$mock = @'
    public bool toggle = true, down, pointerOwned = true;
    public int count, mouseX = -640, mouseY = 360;
    public void Setup() { game=new IntPtr(1); owner=127; X = -1280; Y = 0; W=1280; H=720; Left=60; BandWidth=1160; }
    public void Before() {beforeCapture=press!=null;} public void Arm() { armUntil=Now+1450; }
    IntPtr GetForegroundWindow() { return new IntPtr(toggle?1:0); }
    uint GetWindowThreadProcessId(IntPtr h, out uint pid) { pid = owner;return 1; }
    static bool GetClientRect(IntPtr h, out Rect r) { r=new Rect{right=1280,bottom=720}; return true; }
    static bool ClientToScreen(IntPtr h,ref Point p) { p.x = -1280; p.y = 0;return true; }
    IntPtr SetThreadDpiAwarenessContext(IntPtr h) { return h; }
    IntPtr WindowFromPoint(Point p) { return new IntPtr(pointerOwned?1:0); }
    bool GetCursorPos(out Point p) { p=new Point{x=mouseX,y=mouseY};return true; }
    short GetAsyncKeyState(int key) { if(key!=1) throw new Exception();count++; return (short)(down?-32768:0); }
'@
$code=$code.Substring(0,$code.IndexOf('[DllImport('))+$mock+$code.Substring($code.IndexOf('[DllImport("user32.dll")] static extern IntPtr GetDC'))
Add-Type -TypeDefinition $code
$p=[LensProbe]::new()
$p.Setup()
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
if(-not $p.FollowClick -or $p.Armed -or $p.count -ne 3) { throw 'click and disarm' }
$p.Arm()
$p.toggle=$false
$null=$p.Pulse()
if($p.Armed -or $p.count -ne 3 -or $p.FollowClick) { throw 'focus' }
'OK'

foreach ($cancel in @('closed','unknown','changed','shift','expired')) {
    $p = [LensProbe]::new()
    $p.Setup()
    $p.Panel='open'
    $p.Changes=[int[]]@()
    $p.Send('{"type":"frame"}')
    $p.Arm()
    $null=$p.Pulse()
    $p.down=$true
    $null=$p.Pulse()
    $p.Before()
    switch($cancel) {
        'closed' { $p.Panel='closed' }
        'unknown' { $p.Panel='unknown' }
        'changed' { $p.Changes=[int[]]@(1) }
        'shift' { $p.Shift=$true }
        'expired' { [Threading.Thread]::Sleep(165) }
    }
    $p.CheckPanel()
    if ($p.SentPress -or $p.Armed -or $p.FollowClick) { throw "click condition: $cancel" }
}
'cancelled on closed, unknown, changed, shift, expiry'
