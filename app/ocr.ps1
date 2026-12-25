$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$stage = 'system'

# LENS_PROBE

function Get-LensSlot([double]$center) {
    if ($center -lt 0.36) { 0 } elseif ($center -gt 0.64) { 2 } else { 1 }
}

function New-LensReply($rows, $width, $probe, $x, $w) {
    # 系统可能把三张卡并成同一行，按单词中心横坐标重新分列。
    $lines = @(
        foreach ($line in $rows) {
            $columns = @('', '', '')
            foreach ($word in $line.Words) {
                $box = $word.BoundingRect
                $center = ($box.X + $box.Width * 0.5) / $width
                $slot = Get-LensSlot $center
                $columns[$slot] += $word.Text
            }
            for ($i = 0; $i -lt 3; $i++) {
                if ($columns[$i] -and $columns[$i].Length -le 36) {
                    @{slot = $i; text = $columns[$i]}
                }
            }
        }
    )
    $reply = @{lines = $lines}
    # 只在三列卡框和原 OCR 分槽一一对应时补入图标。其他画面沿用纯文字的裁决。
    if ($probe.Panel -eq 'open' -and $probe.Centers.Length -eq 3) {
        $aligned = $true
        for ($i = 0; $i -lt 3; $i++) {
            $center = ($probe.Centers[$i] * $probe.W - $x) / $w
            if ((Get-LensSlot $center) -ne $i) { $aligned = $false }
        }
        if ($aligned) { $reply.icons = $probe.Tiles }
    }
    return $reply
}

function Wait-WinRtResult([object]$operation, [type]$resultType) {
    $generic = $asTask.MakeGenericMethod($resultType)
    $task = $generic.Invoke($null, @($operation))
    return $task.GetAwaiter().GetResult()
}

try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    Add-Type -AssemblyName System.Drawing
    $null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    $null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
    $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and
        $_.GetParameters().Length -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    if (-not $asTask) { throw 'WinRT' }

    $stage = 'language'
    $lang = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages |
        Where-Object { $_.LanguageTag -match '^zh-(CN|Hans|SG)(-|$)' } | Select-Object -First 1
    if (-not $lang) { throw 'OCR' }
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
    if (-not $engine) { throw 'OCR' }

    $stage = 'system'
    # 仅复用前台和画面识别，不启动持续观察、输入管道或点击检测。
    Add-Type -TypeDefinition $windowCode
    $probe = [LensProbe]::new()
    $probe.EnableDpi()
    $stage = 'game'
    if (-not $probe.Attach()) { throw 'window' }

    # 只截一次。原手动模式标题区域保持不变，同一帧上方和两侧补齐卡框检测范围。
    $w = [int][Math]::Min(($probe.W * 0.89), ($probe.H * 1.40))
    $h = [int]($probe.H * 0.36)
    $x = [int]($probe.X + ($probe.W - $w) * 0.5) - $probe.X
    $y = [int]($probe.Y + $probe.H * 0.29) - $probe.Y
    $top = $probe.Top - $probe.Pad
    $titles = [Drawing.Rectangle]::new($x - $probe.Left, $y - $top, $w, $h)
    $gate = [Drawing.Rectangle]::new(0, 0, $probe.BandWidth, $probe.BandHeight + $probe.Pad)
    $format = [Drawing.Imaging.PixelFormat]::Format32bppRgb
    $stage = 'capture'
    $source = [Drawing.Bitmap]::new($gate.Width, [Math]::Max($gate.Height, $titles.Bottom), $format)
    $canvas = [Drawing.Graphics]::FromImage($source)
    $stage = 'game'
    if (-not $probe.SameWindow()) { throw 'focus' }
    $stage = 'capture'
    $canvas.CopyFromScreen($probe.X + $probe.Left, $probe.Y + $top, 0, 0, $source.Size)
    $stage = 'game'
    if (-not $probe.SameWindow()) { throw 'focus' }
    $canvas.Dispose()
    $canvas = $null

    $stage = 'capture'
    $bits = $source.LockBits($gate, [Drawing.Imaging.ImageLockMode]::ReadOnly, $format)
    try { $null = $probe.Review($bits.Scan0, $bits.Stride, $gate.Width, $gate.Height) }
    finally { $source.UnlockBits($bits) }

    $stage = 'failed'
    $width = [Math]::Min(2340, [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension)
    $height = [int]($h * $width / $w)
    $scaled = [Drawing.Bitmap]::new($width, $height)
    $gfx = [Drawing.Graphics]::FromImage($scaled)
    $gfx.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $target = [Drawing.Rectangle]::new(0, 0, $width, $height)
    $gfx.DrawImage($source, $target, $titles, [Drawing.GraphicsUnit]::Pixel)
    $gfx.Dispose()
    $gfx = $null
    $memory = [IO.MemoryStream]::new()
    $scaled.Save($memory, [Drawing.Imaging.ImageFormat]::Bmp)
    $memory.Position = 0
    $inputStream = [IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($memory)
    $decoder = Wait-WinRtResult ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($inputStream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Wait-WinRtResult ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Wait-WinRtResult ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

    $stage = 'game'
    if (-not $probe.SameWindow()) { throw 'focus' }
    $stage = 'failed'
    $reply = New-LensReply $result.Lines $width $probe $x $w
} catch {
    $reply = @{error = $stage}
} finally {
    foreach ($object in @($bitmap, $inputStream, $memory, $gfx, $scaled, $canvas, $source)) {
        if ($null -ne $object) { $object.Dispose() }
    }
}
[Console]::Write(($reply | ConvertTo-Json -Compress -Depth 4))
