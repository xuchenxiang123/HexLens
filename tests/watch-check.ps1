# 仅验证脚本、内存指纹、模拟的 OCR 行与屏幕坐标。不读取屏幕、不调用用户输入 API。
$ErrorActionPreference = 'Stop'
$file = Join-Path (Split-Path -Parent $PSScriptRoot) 'app/watch.ps1'
$source = [IO.File]::ReadAllText($file).Replace("`r`n","`n") -replace '(?m)^ +',''
$errors = $null
$tree = [System.Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$errors)
if ($errors) { throw $errors[0].Message }
if (($source.Length + [regex]::Matches($source,'"').Count) -gt 22000) { throw 'command length' }

$code = $tree.Find({param($node) $node -is [System.Management.Automation.Language.StringConstantExpressionAst] -and
    $node.Value.Contains('public sealed class LensProbe')}, $true).Value
Add-Type -TypeDefinition $code
$reader = [LensProbe]::new()
if ($reader.Armed -or $reader.FollowClick) { throw 'armed at startup' }
$w = 288
$h = 68
$buf = [Runtime.InteropServices.Marshal]::AllocHGlobal($w*$h*4)
try {
    $pixels = [int[]]::new($w*$h)
    [Runtime.InteropServices.Marshal]::Copy($pixels, 0, $buf, $pixels.Length)
    if (-not $reader.Changed($buf, $w*4, $w, $h)) { throw 'missing initial image' }
    if (-not $reader.LowContrast) { throw 'black frame accepted' }
    $reader.CommitFingerprint()
    if ($reader.Changed($buf, $w*4, $w, $h)) { throw 'identical' }
    for ($i=0; $i -lt $pixels.Length; $i++) { $pixels[$i] = 0xeeeeee }
    [Runtime.InteropServices.Marshal]::Copy($pixels, 0, $buf, $pixels.Length)
    if (-not $reader.Changed($buf, $w*4, $w, $h)) { throw 'change undetected' }
    if (-not $reader.LowContrast) { throw 'solid light frame accepted' }
    if (-not $reader.Changed($buf, $w*4, $w, $h)) { throw 'committed before OCR' }
    $reader.CommitFingerprint()
    if ($reader.Changed($buf, $w*4, $w, $h)) { throw 'changed after commit' }

    for ($i=0; $i -lt $pixels.Length; $i++) { $pixels[$i] = 0x123456 }
    [Runtime.InteropServices.Marshal]::Copy($pixels, 0, $buf, $pixels.Length)
    $null = $reader.Changed($buf, $w*4, $w, $h)
    if (-not $reader.LowContrast) { throw 'solid color frame accepted' }
    $pixels[$w+1] = 0xffffff
    [Runtime.InteropServices.Marshal]::Copy($pixels, 0, $buf, $pixels.Length)
    $null = $reader.Changed($buf, $w*4, $w, $h)
    if (-not $reader.LowContrast) { throw 'single bright pixel counted as content' }
    for ($i=0; $i -lt $pixels.Length; $i++) {
        if (($i % $w) -lt 144) { $pixels[$i] = 0xeeeeee }
    }
    [Runtime.InteropServices.Marshal]::Copy($pixels, 0, $buf, $pixels.Length)
    $null = $reader.Changed($buf, $w*4, $w, $h)
    if ($reader.LowContrast) { throw 'normal contrast rejected' }
} finally {
    [Runtime.InteropServices.Marshal]::FreeHGlobal($buf)
}

$merge = $tree.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
    $n.Name -eq 'Convert-LensLines'}, $true)
. ([scriptblock]::Create($merge.Extent.Text))
function New-MockWord([double]$x, [string]$s) {
    @{ Text=$s; BoundingRect=@{X=$x;Y=80.0;Width=30.0;Height=20.0} }
}
$layout = @{Left=200; Top=300; ScaleX=1.5; ScaleY=1.5; W=2000; H=1000}
foreach ($n in @(3,4)) {
    $words = @(
        New-MockWord 100 '小'
        New-MockWord 132 '蜜蜂'
        New-MockWord 400 '钢化你心'
        New-MockWord 620 '巨人杀手'
        if ($n -eq 4) { New-MockWord 880 '风语者的祝福' }
        New-MockWord 1150 'private#9876'
    )
    $lines = @(Convert-LensLines @(@{Words=$words}) $layout)
    if ($lines.Count -ne $n -or $lines[0].text -ne '小蜜蜂' -or $lines[2].text -ne '巨人杀手') {
        throw 'unexpected columns'
    }
    $box = $lines[0]
    if ($box.x -ne 0.175 -or $box.y -ne 0.42 -or $box.w -ne 0.0465 -or $box.h -ne 0.03) {
        throw 'relative coordinates'
    }
}
if (@(Convert-LensLines @() $layout).Count -ne 0) { throw 'empty output' }
'OK: script, command length, C# compilation, fingerprints, black/color/noisy/normal images, 3/4 card lines and geometry.'

# 只用人工构造的亮边、暗底和图标块，覆盖轮廓、遮挡和一次性列变化。
Add-Type -TypeDefinition @'
public static class GateFixture {
    public static int[] Band(int n, int changed, bool covered) {
        int[] pixels = new int[432*98];
        for (int x=0;x<432;x++)for (int y=0;y<98;y++) {
            int light=85+(x%41);
            for(int i=0;i<n;i++) {
                double d=System.Math.Abs(x-216-(i-(n-1)*.5)*91);
                if(d<41) light=d>=36?205:15;
                if(i==changed && d<17 && y>=1 && y<20) light=172;
            }
            if(covered && x>95 && x<337 && y>=21)light=20;
            pixels[y*432+x]=light*0x10101;
        }
        return pixels;
    }
}
'@
$probe = [LensProbe]::new()
$probe.W=960; $probe.H=540; $probe.Left=46; $probe.BandWidth=868
$memory = [Runtime.InteropServices.Marshal]::AllocHGlobal(432*98*4)
function Test-Band([int]$n, [int]$swap, [bool]$cover, [string]$status, [string]$delta) {
    $values=[GateFixture]::Band($n,$swap,$cover)
    [Runtime.InteropServices.Marshal]::Copy($values,0,$memory,$values.Length)
    $null=$probe.Changed($memory,432*4,432,98)
    $probe.Inspect($memory,432*4,432,98)
    if ($probe.Panel -ne $status) { throw "columns=$n expected $status observed $($probe.Panel)" }
    if (($probe.Changes -join ',') -ne $delta) { throw "change expected $delta" }
    if ($status -eq 'open') {
        if ($probe.Centers.Length -ne $n) { throw 'wrong column count' }
        for($i=0;$i -lt $n;$i++) {
            $expected=.5+($i-($n-1)*.5)*.34*540/960
            if([Math]::Abs($probe.Centers[$i]-$expected) -gt .012) { throw 'column drift' }
        }
    } elseif ($probe.Centers.Length) { throw 'stale centers' }
}
try {
    Test-Band 0 -1 $false 'closed' ''
    foreach ($count in @(3,4)) {
        Test-Band $count -1 $false 'open' ''
        Test-Band $count 1 $false 'open' '1'
        Test-Band $count 1 $false 'open' ''
        Test-Band $count 1 $true 'unknown' ''
        Test-Band $count -1 $false 'open' ''
        Test-Band 0 -1 $false 'closed' ''
    }
    Test-Band 3 -1 $false 'open' ''
    Test-Band 4 -1 $false 'open' ''
    if (-not $probe.Shift) { throw 'layout switch mistaken for stable cards' }
    $black=[int[]]::new(432*98)
    [Runtime.InteropServices.Marshal]::Copy($black,0,$memory,$black.Length)
    $null=$probe.Changed($memory,432*4,432,98)
    $probe.Inspect($memory,432*4,432,98)
    if ($probe.Panel -ne 'unknown') { throw 'blackout must not confirm selection' }
} finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($memory) }
'OK: synthetic 3/4-column panels, occlusion, changed icon, empty scene and blackout.'

# 同一块内存中，新增的图标上沿在原标题带前 15 行。色块区分列号、方向、RGB 顺序。
$probe=[LensProbe]::new()
$probe.W=960; $probe.H=540; $probe.Left=46; $probe.Top=143
$probe.BandWidth=868; $probe.BandHeight=197
if ($probe.Pad -ne 30) { throw 'icon capture offset' }
$memory=[Runtime.InteropServices.Marshal]::AllocHGlobal(432*113*4)
try {
    foreach ($count in @(3,4)) {
        # 四列在超宽窗口里复用同宽的居中截带。
        if ($count -eq 4) { $probe.W=1280; $probe.Left=206 }
        $view=[int[]]::new(432*113)
        for ($i=0;$i -lt $count;$i++) {
            $cx=[int](216+($i-($count-1)*.5)*91)
            for ($x=$cx-27;$x -lt $cx+27;$x++) {
                $color=0x2266aa+$i*0x10000
                if ($x -ge $cx) { $color+=0x11 }
                for ($y=0;$y -lt 15;$y++) { $view[432*$y+$x]=$color }
            }
        }
        foreach ($status in @('open','unknown','closed')) {
            $n=if ($status -eq 'closed') { 0 } else { $count }
            $band=[GateFixture]::Band($n,-1,($status -eq 'unknown'))
            $band.CopyTo($view,15*432)
            [Runtime.InteropServices.Marshal]::Copy($view,0,$memory,$view.Length)
            $null=$probe.Review($memory,432*4,432,113)
            if ($probe.Panel -ne $status) { throw "unexpected status after icon capture $status" }
            if ($status -ne 'open') {
                if ($probe.Tiles.Length) { throw 'stale icons on closed or uncertain panel' }
                continue
            }
            if ($probe.Tiles.Length -ne $count) { throw 'wrong icon count' }
            for ($i=0;$i -lt $count;$i++) {
                $rgb=[Convert]::FromBase64String($probe.Tiles[$i])
                if ($rgb.Length -ne 3072) { throw 'wrong RGB dimensions' }
                if ($rgb[0] -ne (34+$i) -or $rgb[1] -ne 102 -or $rgb[2] -ne 170 -or
                    $rgb[95] -ne 187 -or $rgb[3071] -ne 15) { throw "icon geometry or RGB order at $i" }
            }
        }
    }
    $black=[int[]]::new(432*113)
    [Runtime.InteropServices.Marshal]::Copy($black,0,$memory,$black.Length)
    $null=$probe.Review($memory,432*4,432,113)
    if ($probe.Panel -ne 'unknown' -or $probe.Tiles.Length) { throw 'blackout returned a tile' }
} finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($memory) }
'OK: 32x32 RGB samples in column order, extended band, occlusion, closed panel and blackout.'

# 单次模式只注入同一段 C#，不运行窗口或输入 API。
$manual=[IO.File]::ReadAllText((Join-Path (Split-Path -Parent $PSScriptRoot) 'app/ocr.ps1'))
$block=[regex]::Match($source,'(?m)^\$windowCode = @''\r?\n[\s\S]*?\r?\n''@')
if (-not $block.Success -or [regex]::Matches($manual,'# LENS_PROBE').Count -ne 1) { throw 'probe marker' }
$manual=$manual.Replace('# LENS_PROBE',$block.Value).Replace("`r`n","`n") -replace '(?m)^ +',''
if (($manual.Length+[regex]::Matches($manual,'"').Count) -gt 22000) { throw 'manual command length' }
$ast=[System.Management.Automation.Language.Parser]::ParseInput($manual,[ref]$null,[ref]$errors)
if ($errors) { throw $errors[0].Message }
foreach ($fn in @('Get-LensSlot','New-LensReply')) {
    $method=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $fn}, $true)
    . ([scriptblock]::Create($method.Extent.Text))
}
$words=@(
    New-MockWord 100 '小'
    New-MockWord 140 '蜜蜂'
    New-MockWord 500 '钢化你心'
    New-MockWord 850 '巨人杀手'
)
foreach ($scene in @('open','misaligned','four','closed','unknown')) {
    $panel=@{W=1280; Panel='open'; Centers=@(.31,.5,.69); Tiles=@('A','B','C')}
    switch ($scene) {
        'misaligned' { $panel.Centers=@(.42,.5,.58) }
        'four' { $panel.Centers=@(.25,.42,.58,.75); $panel.Tiles=@('A','B','C','D') }
        'closed' { $panel.Panel='closed' }
        'unknown' { $panel.Panel='unknown' }
    }
    $reply=New-LensReply @(@{Words=$words}) 1000 $panel 140 1000
    if (($reply.lines.text -join ',') -ne '小蜜蜂,钢化你心,巨人杀手' -or
        ($reply.lines.slot -join ',') -ne '0,1,2') { throw "manual OCR columns $scene" }
    if ($scene -eq 'open') {
        if (($reply.icons -join ',') -ne 'A,B,C') { throw 'missing manual icons' }
    } elseif ($reply.ContainsKey('icons')) { throw "manual icons on $scene" }
}
'OK: shared single-scan script, unchanged text slots and strict three-column icon gate.'
