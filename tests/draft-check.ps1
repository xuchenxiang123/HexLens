# 在没有桌面的环境中也能执行生产匹配器和矩形约束。此测试不会初始化 Win32 窗口。
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$src=[IO.File]::ReadAllText((Join-Path $root 'app/draft-probe.cs'))
$src=$src.Substring(0,$src.IndexOf('internal sealed class LensDraftSelect'))
$src=$src.Replace('using System.Drawing.Drawing2D;','').Replace('using System.Drawing.Imaging;','')
if ($PSVersionTable.PSEdition -eq 'Core') {
    Add-Type -TypeDefinition $src -ReferencedAssemblies 'System.Drawing.Primitives','System.Collections'
} else {
    Add-Type -TypeDefinition $src -ReferencedAssemblies 'System.dll','System.Drawing.dll'
}
$errors=$tokens=$null
foreach ($file in 'app/draft-watch.ps1','app/draft-anchor.ps1','tests/draft-ocr-check.ps1') {
    $null=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $root $file),[ref]$tokens,[ref]$errors)
    if ($errors.Count) { throw ($errors -join [Environment]::NewLine) }
}
# 跨 Windows PowerShell 控制台使用纯 ASCII，避免中文取决于系统代码页。
$base64=& node -e 'require(process.argv[1]);process.stdout.write(Buffer.from(JSON.stringify(HEX_DATA.champions.map(({id,name,title})=>({id,name,title})))).toString(process.argv[2]))' (Join-Path $root 'app/data.js') base64
if ($LASTEXITCODE -ne 0) { throw 'data' }
$heroes=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($base64)) | ConvertFrom-Json
$rules=[LensDraftRules]::new()
foreach ($h in $heroes) { $rules.Register($h.id,$h.name,$h.title) }
$single=0
foreach ($h in $heroes) {
    if ($h.name.Length -lt 2) {
        $single++
        if ($rules.Identify($h.name)) { throw 'fragment' }
    } elseif ($rules.Identify($h.name) -ne $h.id) { throw "name $($h.name)" }
    if ($rules.Identify($h.title) -ne $h.id) { throw "title $($h.title)" }
    if ($rules.Identify($h.title+"`r`n"+$h.name) -ne $h.id) { throw 'pair' }
    if ($rules.Identify(($h.name.ToCharArray() -join ' ')+$h.title) -ne $h.id) { throw 'spaces' }
    if ($rules.Identify($h.title+'#123')) { throw 'tag' }
}
$rules.Register(9999,$heroes[0].name,$heroes[1].title)
if ($rules.Identify($heroes[0].name) -or $rules.Identify($heroes[1].title)) { throw 'ambiguous' }
foreach ($text in @('', 'Yasuo','???', ($heroes[0].name+' '+$heroes[1].name), ('a'*49))) {
    if ($rules.Identify($text) -ne 0) { throw 'unknown' }
}
foreach ($size in @([Drawing.Size]::new(1280,720),[Drawing.Size]::new(1600,900),[Drawing.Size]::new(3840,2160))) {
    $area=[LensDraftRules]::Drag($size,[Drawing.Point]::new(150,48),[Drawing.Point]::new(-30,15))
    if ($area.Location.X -ne 0 -or $area.Width -ne 150 -or $area.Height -ne 33 -or ![LensDraftRules]::Allowed($size,$area)) { throw 'roi' }
    foreach ($invalid in @([Drawing.Rectangle]::new(-1,0,65,22),[Drawing.Rectangle]::new(4,5,12,10),
        [Drawing.Rectangle]::new(2,0,180,5),[Drawing.Rectangle]::new(8,0,961,30),[Drawing.Rectangle]::new(1,1,390,230),
        [Drawing.Rectangle]::new(0,0,$size.Width,$size.Height))) {
        if ([LensDraftRules]::Allowed($size,$invalid)) { throw 'outside' }
    }
}
"PASS: $($heroes.Count) heroes, $single one-character names withheld, ambiguous titles, bounds, script syntax"
