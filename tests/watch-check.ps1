# 仅验证脚本、内存指纹、模拟的 OCR 行与屏幕坐标。不读取屏幕、不调用用户输入 API。
$ErrorActionPreference = 'Stop'
$file = Join-Path (Split-Path -Parent $PSScriptRoot) 'app/watch.ps1'
$source = [IO.File]::ReadAllText($file)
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
