# 只验证离线报告的判断、隔离和写入。临时子脚本不执行采集或系统组件。
$ErrorActionPreference='Stop'
$win=$env:OS -eq 'Windows_NT'
$exe=if ($win) { Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe' } else { Join-Path $PSHOME 'pwsh' }
$base=Join-Path ([IO.Path]::GetTempPath()) ('HexLens report '+[guid]::NewGuid().ToString('N'))
$tests=Join-Path $base 'tests'
$app=Join-Path $base 'app'
$runner=Join-Path $tests 'windows-check.ps1'
$null=[IO.Directory]::CreateDirectory($tests)
$null=[IO.Directory]::CreateDirectory($app)
function Invoke-LensReport([int]$expected, [string]$name) {
    $dir=Join-Path $base $name
    $null=& $exe -NoLogo -NoProfile -NonInteractive -File $runner -ReportDirectory $dir
    if ($LASTEXITCODE -ne $expected) { throw "unexpected exit $LASTEXITCODE" }
    $files=@(Get-ChildItem -LiteralPath $dir -Filter '*.json')
    if ($files.Count -ne 1) { throw 'report missing' }
    $text=[IO.File]::ReadAllText($files[0].FullName)
    if ($text.Contains('private-fixture') -or $text.Contains($base)) { throw 'raw error escaped' }
    $report=$text | ConvertFrom-Json
    if ($report.code -ne $expected -or $report.checks.Count -ne 7 -or $report.version -ne $expectedVersion) { throw 'incorrect result' }
    foreach ($field in 'realClient','gameVisible','realFullscreen') {
        if (!$report.PSObject.Properties[$field] -or $null -ne $report.$field) { throw 'false real-world result' }
    }
    return $report
}
try {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'windows-check.ps1') -Destination $runner
    $package=Join-Path $app 'package.json'
    $expectedVersion='0.8.0-rc.1'
    [IO.File]::WriteAllText($package,'{"version":"0.8.0-rc.1"}')
    foreach ($component in 'watch','press','board','dxgi','native-draw','draft-ocr','watch-opening') {
        [IO.File]::WriteAllText((Join-Path $tests ($component+'-check.ps1')), "'OK: private-fixture'")
    }
    $ok=if($win){0}else{2}
    $result=Invoke-LensReport $ok 'normal'
    if ($result.checks[0].status -ne 'passed' -or (!$win -and $result.checks[5].status -ne 'unavailable')) { throw 'unexpected status' }
    foreach ($expectedVersion in '0.9.0-dev.2','0.9.0-dev.3','0.9.0-rc.1','0.9.0-rc.2','0.9.0-rc.3') {
        [IO.File]::WriteAllText($package,('{"version":"'+$expectedVersion+'"}'))
        $dev=Invoke-LensReport $ok ('development-'+$expectedVersion)
        if ($dev.checks[6].component -ne 'watch-opening' -or $dev.checks[6].status -ne 'passed') { throw 'missing opening checks' }
    }
    $expectedVersion='0.8.0-rc.1'
    [IO.File]::WriteAllText($package,'{"version":"0.8.0-rc.1"}')
    [IO.File]::WriteAllText((Join-Path $tests 'watch-check.ps1'), "throw 'private-fixture'")
    [IO.File]::WriteAllText((Join-Path $tests 'press-check.ps1'), '')
    [IO.File]::Delete((Join-Path $tests 'board-check.ps1'))
    $bad=Invoke-LensReport 1 'broken'
    if ($bad.checks[0].status -ne 'failed' -or $bad.checks[1].cause -ne 'no-result' -or $bad.checks[2].cause -ne 'file') { throw 'false success' }
    $prior=$ErrorActionPreference
    try {
        $ErrorActionPreference='Continue'
        $null=& $exe -NoLogo -NoProfile -NonInteractive -File $runner -ReportDirectory $package 2>&1
        if ($LASTEXITCODE -eq 0) { throw 'failed write returned success' }
    } finally { $ErrorActionPreference=$prior }
    if ([IO.File]::ReadAllText($package) -ne '{"version":"0.8.0-rc.1"}') { throw 'report overwrote file' }
    'PASS: offline report, missing file, empty output, redaction, failure, write collision'
} finally {
    [IO.Directory]::Delete($base,$true)
}
