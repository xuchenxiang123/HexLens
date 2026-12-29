# 离线组件自检。每个脚本使用自己的 PowerShell 进程，只使用程序内置的合成图和模拟输入。
# 不调用 LiveDxgi，不调用游戏或窗口采集，不采集系统快捷键。执行策略由系统决定。
param([string]$ReportDirectory=[IO.Path]::GetTempPath())
$ErrorActionPreference='Stop'
$win=$env:OS -eq 'Windows_NT'
$exe=if ($win) { Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe' } else { Join-Path $PSHOME 'pwsh' }
$prefix=if ($win) { '-NoLogo -NoProfile -NonInteractive -STA -File ' } else { '-NoLogo -NoProfile -NonInteractive -File ' }
$appDir=Join-Path (Split-Path -Parent $PSScriptRoot) 'app'
$version=([IO.File]::ReadAllText((Join-Path $appDir 'package.json')) | ConvertFrom-Json).version
if ($version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(?:-(?:rc|dev)\.[0-9]+)?$') { throw 'Invalid local version' }

function Test-LensComponent([string]$name) {
    $result=[ordered]@{component=$name; status='failed'; cause=''; ms=0}
    $path=Join-Path $PSScriptRoot ($name+'-check.ps1')
    if (!(Test-Path -LiteralPath $path -PathType Leaf) -or $path.Contains('"')) { $result.cause='file'; return $result }
    if (!$win -and $name -in 'dxgi','native-draw','draft-ocr') {
        $result.status='unavailable'; $result.cause='windows-required'
        return $result
    }
    $time=[Diagnostics.Stopwatch]::StartNew()
    $test=[Diagnostics.Process]::new()
    try {
        $test.StartInfo.FileName=$exe
        $test.StartInfo.Arguments=$prefix+'"'+$path+'"'
        $test.StartInfo.UseShellExecute=$false
        $test.StartInfo.CreateNoWindow=$true
        $test.StartInfo.RedirectStandardOutput=$true
        $test.StartInfo.RedirectStandardError=$true
        if (!$test.Start()) { throw 'start' }
        # 并发排空两条管道。报告只记固定错误类别，不记录用户目录、控制台原文和本机标识。
        $log=$test.StandardOutput.ReadToEndAsync()
        $err=$test.StandardError.ReadToEndAsync()
        if (!$test.WaitForExit(60000)) {
            $test.Kill()
            if (!$test.WaitForExit(5000)) { $result.cause='stop' } else { $result.cause='timeout' }
        } else {
            $output=$log.GetAwaiter().GetResult()
            $failure=$err.GetAwaiter().GetResult()
            if ($test.ExitCode -eq 0 -and !$failure.Trim() -and $output.Trim()) { $result.status='passed' }
            elseif ($failure -match 'PSSecurityException|UnauthorizedAccess') { $result.cause='policy' }
            elseif ($failure -match 'language') { $result.cause='language' }
            elseif ($failure -match 'mismatch') { $result.cause='mismatch' }
            elseif ($failure -match 'Add-Type|CS[0-9]{4}') { $result.cause='compile' }
            elseif (!$output.Trim() -and !$failure.Trim()) { $result.cause='no-result' }
            else { $result.cause='component' }
        }
    } catch {
        $result.cause='runner'
    } finally {
        $test.Dispose()
        $result.ms=$time.ElapsedMilliseconds
    }
    return $result
}

$checks=@(foreach ($name in 'watch','press','board','dxgi','native-draw','draft-ocr','watch-opening') {
    $check=Test-LensComponent $name
    Write-Host ("{0,-14} {1,-13} {2}" -f $name,$check.status,$check.cause)
    $check
})
$code=if (@($checks | Where-Object { $_.status -eq 'failed' }).Count) { 1 }
    elseif ($checks.Count -ne 7 -or @($checks | Where-Object { $_.status -ne 'passed' }).Count) { 2 } else { 0 }
$report=[ordered]@{scope='synthetic-offline'; version=$version; windows=$win; code=$code
    checks=$checks; realClient=$null; gameVisible=$null; realFullscreen=$null}
$dir=[IO.Directory]::CreateDirectory($ReportDirectory)
$file=Join-Path $dir.FullName ('HexLens-check-'+[guid]::NewGuid().ToString('N')+'.json')
$stream=[IO.File]::Open($file,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
try {
    $bytes=[Text.Encoding]::UTF8.GetBytes(($report | ConvertTo-Json -Depth 4))
    $stream.Write($bytes,0,$bytes.Length)
} finally { $stream.Dispose() }
Write-Host 'Synthetic checks only. Game presentation still needs human verification.'
Write-Host ('Report: '+$file)
exit $code
