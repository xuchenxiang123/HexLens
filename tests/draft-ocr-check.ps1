# Windows PowerShell 5.1。离线合成中文名，只运行生产 OCR 和匹配器，不打开窗口、不采集屏幕。
param([string]$AppRoot=(Join-Path (Split-Path -Parent $PSScriptRoot) 'app'))
$ErrorActionPreference='Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Windows and Simplified Chinese OCR required' }
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$source=[IO.File]::ReadAllText((Join-Path $AppRoot 'draft-probe.cs'))
Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.dll','System.Drawing.dll','System.Windows.Forms.dll'
$errors=$tokens=$null
$code=[IO.File]::ReadAllText((Join-Path $AppRoot 'draft-watch.ps1'))
$ast=[System.Management.Automation.Language.Parser]::ParseInput($code,[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw ($errors -join [Environment]::NewLine) }
foreach ($name in 'Wait-DraftOperation','Initialize-DraftOcr','Read-DraftHero') {
    $func=$ast.Find({param($item) $item -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $item.Name -eq $name},$false)
    if (!$func) { throw "function not found: $name" }
    . ([ScriptBlock]::Create($func.Extent.Text))
}
Initialize-DraftOcr
$probe=[pscustomobject]@{}
$probe | Add-Member -MemberType ScriptMethod -Name State -Value { 'ready' }
$rules=[LensDraftRules]::new()
# 使用 Unicode 码位，Windows PowerShell 以非 UTF-8 代码页读取也能生成相同文本。
$hero=-join [char[]]@(0x4e9a,0x7d22)
$title=-join [char[]]@(0x75be,0x98ce,0x5251,0x8c6a)
$rules.Register(157,$hero,$title)
$font=[Drawing.Font]::new('Microsoft YaHei UI',42,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
try {
    foreach ($text in @($hero,$title,'')) {
        $image=[Drawing.Bitmap]::new(310,88,[Drawing.Imaging.PixelFormat]::Format32bppRgb)
        try {
            $g=[Drawing.Graphics]::FromImage($image)
            try {
                $g.Clear([Drawing.Color]::FromArgb(12,24,41))
                $g.DrawString($text,$font,[Drawing.Brushes]::Ivory,14,11)
            } finally { $g.Dispose() }
            $expected=if ($text) { 157 } else { 0 }
            $result=Read-DraftHero $image
            if ($result -ne $expected) { throw "synthetic name mismatch: expected $expected, got $result" }
        } finally { $image.Dispose() }
    }
} finally { $font.Dispose() }
'PASS: Windows OCR on two synthetic Chinese labels and one blank image'
