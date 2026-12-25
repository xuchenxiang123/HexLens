$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$stage = 'system'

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
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class LensWindow {
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int x, y, right, bottom; }
    [StructLayout(LayoutKind.Sequential)]
    public struct Point { public int x, y; }
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint id);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr mode);
}
'@
    $null = [LensWindow]::SetThreadDpiAwarenessContext([IntPtr](-4))
    $stage = 'game'
    $window = [LensWindow]::GetForegroundWindow()
    [uint32]$owner = 0
    $null = [LensWindow]::GetWindowThreadProcessId($window, [ref]$owner)
    if ($owner -eq 0) { throw 'window' }
    $process = [Diagnostics.Process]::GetProcessById($owner)
    if ($process.ProcessName -ne 'League of Legends') { throw 'game' }
    $rect = [LensWindow+Rect]::new()
    $point = [LensWindow+Point]::new()
    if (-not [LensWindow]::GetClientRect($window, [ref]$rect)) { throw 'rect' }
    if (-not [LensWindow]::ClientToScreen($window, [ref]$point)) { throw 'origin' }
    if ($rect.right -lt 640 -or $rect.bottom -lt 360 -or $rect.bottom -gt 5000) { throw 'size' }

    # 只截一次客户区中央的标题带，前后台切换时丢弃。超宽屏按高度限制宽度。
    $w = [int][Math]::Min(($rect.right * 0.89), ($rect.bottom * 1.40))
    $h = [int]($rect.bottom * 0.36)
    $x = [int]($point.x + ($rect.right - $w) * 0.5)
    $y = [int]($point.y + $rect.bottom * 0.29)
    $source = [Drawing.Bitmap]::new($w, $h)
    $canvas = [Drawing.Graphics]::FromImage($source)
    if ([LensWindow]::GetForegroundWindow() -ne $window -or $process.HasExited) { throw 'focus' }
    $stage = 'capture'
    $canvas.CopyFromScreen($x, $y, 0, 0, $source.Size)
    $stage = 'game'
    if ([LensWindow]::GetForegroundWindow() -ne $window -or $process.HasExited) { throw 'focus' }
    $canvas.Dispose()
    $canvas = $null

    $stage = 'failed'
    $width = [Math]::Min(2340, [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension)
    $height = [int]($h * $width / $w)
    $scaled = [Drawing.Bitmap]::new($width, $height)
    $gfx = [Drawing.Graphics]::FromImage($scaled)
    $gfx.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $gfx.DrawImage($source, 0, 0, $width, $height)
    $gfx.Dispose()
    $gfx = $null
    $memory = [IO.MemoryStream]::new()
    $scaled.Save($memory, [Drawing.Imaging.ImageFormat]::Bmp)
    $memory.Position = 0
    $inputStream = [IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($memory)
    $decoder = Wait-WinRtResult ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($inputStream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Wait-WinRtResult ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Wait-WinRtResult ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

    # 系统可能把三张卡并成同一行，按单词中心横坐标重新分列。
    $lines = @(
        foreach ($line in $result.Lines) {
            $columns = @('', '', '')
            foreach ($word in $line.Words) {
                $box = $word.BoundingRect
                $center = ($box.X + $box.Width * 0.5) / $width
                $slot = if ($center -lt 0.36) { 0 } elseif ($center -gt 0.64) { 2 } else { 1 }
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
} catch {
    $reply = @{error = $stage}
} finally {
    foreach ($object in @($bitmap, $inputStream, $memory, $gfx, $scaled, $canvas, $source, $process)) {
        if ($null -ne $object) { $object.Dispose() }
    }
}
[Console]::Write(($reply | ConvertTo-Json -Compress -Depth 4))
