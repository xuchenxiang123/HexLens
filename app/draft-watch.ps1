# 仅在主窗请求本次框选后启动。标准输出不含 OCR 原文、像素、坐标或进程信息。
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$stage = 'system'
$probe = $null

function Send-DraftStatus([string]$kind, [int]$id=0) {
    $script:seq++
    [Console]::WriteLine((@{kind=$kind; id=$id; seq=$script:seq; ms=$clock.ElapsedMilliseconds} | ConvertTo-Json -Compress))
}

function Wait-DraftOperation($operation, [type]$type) {
    $task=$asTask.MakeGenericMethod($type).Invoke($null,@($operation))
    return $task.GetAwaiter().GetResult()
}

function Initialize-DraftOcr {
    $null=[Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
    $null=[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    $null=[Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
    $script:asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Length -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    if (!$asTask) { throw 'WinRT' }
    $script:stage='language'
    $language=[Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages |
        Where-Object { $_.LanguageTag -match '^zh-(CN|Hans|SG)(-|$)' } | Select-Object -First 1
    if (!$language) { throw 'language' }
    $script:engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
    if (!$engine) { throw 'language' }
}

function Read-DraftHero($image) {
    $memory=$stream=$bitmap=$null
    try {
        $memory=[IO.MemoryStream]::new()
        $image.Save($memory,[Drawing.Imaging.ImageFormat]::Bmp)
        $memory.Position=0
        $stream=[IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($memory)
        $decoder=Wait-DraftOperation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bitmap=Wait-DraftOperation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        if ($probe.State() -ne 'ready') { return 0 }
        $result=Wait-DraftOperation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        return $rules.Identify($result.Text)
    } finally {
        if ($bitmap) { $bitmap.Dispose() }
        if ($stream) { $stream.Dispose() }
        if ($memory) { $memory.Dispose() }
    }
}

$clock=[Diagnostics.Stopwatch]::StartNew()
$seq=0
try {
    $line=[Console]::ReadLine()
    if (!$line -or $line.Length -gt 65536) { throw 'dictionary' }
    $heroes=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
    Add-Type -AssemblyName System.Drawing
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $source=[IO.File]::ReadAllText((Join-Path $env:HEXLENS_APP 'draft-probe.cs'))
    Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.dll','System.Drawing.dll','System.Windows.Forms.dll'
    $probe=[LensDraftProbe]::new()
    $probe.Start()
    $rules=[LensDraftRules]::new()
    foreach ($hero in $heroes) { $rules.Register($hero.id,$hero.name,$hero.title) }
    Initialize-DraftOcr

    $stage='client'
    Send-DraftStatus 'waiting'
    $deadline=$clock.ElapsedMilliseconds+30000
    while (!$probe.Stopped -and !$probe.Attach()) {
        if ($clock.ElapsedMilliseconds -gt $deadline) { throw 'timeout' }
        [Threading.Thread]::Sleep(180)
    }
    if ($probe.Stopped) { return }
    $stage='select'
    Send-DraftStatus 'selecting'
    if (!$probe.Select()) { Send-DraftStatus 'cancelled'; return }
    $deadline=$clock.ElapsedMilliseconds+600000
    $last=''; $lastSent=-1000; $next=0
    # 暂停时不截图。持续前台约每 450 ms 读一次，失焦检查独立于 OCR 节拍。
    while (!$probe.Stopped -and $clock.ElapsedMilliseconds -lt $deadline) {
        $stage='capture'
        $status=$probe.State()
        if ($status -eq 'changed') { Send-DraftStatus 'changed'; return }
        if ($status -ne 'ready') {
            if ($last -ne $status -or $clock.ElapsedMilliseconds-$lastSent -ge 1000) {
                Send-DraftStatus $status
                $lastSent=$clock.ElapsedMilliseconds
            }
            $last=$status
            $next=0
        } elseif ($clock.ElapsedMilliseconds -ge $next) {
            $next=$clock.ElapsedMilliseconds+450
            $image=$probe.Capture([int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension)
            $heroId=0
            if ($image) {
                $stage='ocr'
                try { $heroId=Read-DraftHero $image } finally { $image.Dispose() }
            }
            if ($probe.Stopped) { return }
            $last=$probe.State()
            if ($last -eq 'ready') {
                if ($clock.ElapsedMilliseconds -ge $next+750) { $heroId=0 }
                Send-DraftStatus 'frame' $heroId
            } else {
                Send-DraftStatus $last
                if ($last -eq 'changed') { return }
            }
            $lastSent=$clock.ElapsedMilliseconds
        }
        [Threading.Thread]::Sleep(90)
    }
    if (!$probe.Stopped) { Send-DraftStatus 'expired' }
} catch {
    if (!$probe -or !$probe.Stopped) { Send-DraftStatus $stage }
    exit 1
}
