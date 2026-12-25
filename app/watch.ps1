# 由桌面主进程作为固定 -Command 参数启动。标准输入只接收开关信号，不能执行命令。
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$stage = 'system'
$windowCode = @'
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public sealed class LensProbe {
    [StructLayout(LayoutKind.Sequential)]
    struct Point { public int x, y; }
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int left, top, right, bottom; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out Rect r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref Point p);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr mode);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc, int mode);
    [DllImport("gdi32.dll")] static extern bool SetBrushOrgEx(IntPtr dc, int x, int y, IntPtr old);
    [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr dest, int dx, int dy, int dw, int dh,
        IntPtr src, int sx, int sy, int sw, int sh, uint rasterOp);

    readonly Stopwatch clock = Stopwatch.StartNew();
    volatile bool stopping;
    long armUntil, followUntil;
    bool sawUp;
    IntPtr game;
    uint owner;
    string cache;
    long lastFrameTime, lastReadTime;
    public bool Stopping { get { return stopping; } }
    public long Now { get { return clock.ElapsedMilliseconds; } }
    public bool Armed { get { return Now < Interlocked.Read(ref armUntil); } }
    public bool FollowClick { get { return Now < followUntil; } }
    public int X, Y, W, H, Left, Top, BandWidth, BandHeight;

    // 仅此线程阻塞等待 stdin。父进程关闭管道后，前台循环会停止。
    public void StartPipe() {
        Thread pipe = new Thread(ReadPipe);
        pipe.IsBackground = true;
        pipe.Start();
    }
    void ReadPipe() {
        try {
            using (var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false))) {
                string line;
                while (!stopping && (line = input.ReadLine()) != null) {
                    if (line.Length > 80) break;
                    string command = line.Replace(" ", "").Replace("\t", "");
                    if (command == "{\"arm\":true}") Interlocked.Exchange(ref armUntil, Now + 1450);
                    else if (command == "{\"arm\":false}") Interlocked.Exchange(ref armUntil, 0);
                    else break;
                }
            }
        } catch (IOException) { }
        finally { stopping = true; }
    }
    public void EnableDpi() {
        if (SetThreadDpiAwarenessContext(new IntPtr(-4)) == IntPtr.Zero &&
            SetThreadDpiAwarenessContext(new IntPtr(-3)) == IntPtr.Zero)
            throw new InvalidOperationException("DPI");
    }
    public void Blur() {
        game = IntPtr.Zero;
        cache = null;
        followUntil = 0;
        Interlocked.Exchange(ref armUntil, 0);
        sawUp = false;
        if (!stopping) Console.WriteLine("{\"type\":\"blur\"}");
    }
    static bool Client(IntPtr h, out Point p, out Rect r) {
        p = new Point();
        return GetClientRect(h, out r) && ClientToScreen(h, ref p) &&
            r.right >= 640 && r.bottom >= 360 && r.right <= 12000 && r.bottom <= 5000;
    }
    public bool Attach() {
        uint pid;
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero || GetWindowThreadProcessId(h, out pid) == 0 || pid == 0) return false;
        try {
            using (var proc = Process.GetProcessById((int)pid)) {
                if (!String.Equals(proc.ProcessName, "League of Legends", StringComparison.OrdinalIgnoreCase)) return false;
            }
        } catch (ArgumentException) { return false; }
          catch (InvalidOperationException) { return false; }
          catch (System.ComponentModel.Win32Exception) { return false; }
        Rect r; Point p;
        if (!Client(h, out p, out r) || GetForegroundWindow() != h) return false;
        X = p.x; Y = p.y; W = r.right; H = r.bottom; owner = pid; game = h;
        BandWidth = Math.Min((int)(W * .945), (int)(H * 1.61));
        BandHeight = (int)(H * .365);
        Left = (W - BandWidth) / 2;
        Top = (int)(H * .265);
        fingerprint = null;
        sawUp = false;
        Interlocked.Exchange(ref armUntil, 0);
        return true;
    }
    bool SameWindow() {
        Point p; Rect r; uint pid;
        return game != IntPtr.Zero && GetForegroundWindow() == game &&
            GetWindowThreadProcessId(game, out pid) != 0 && pid == owner &&
            Client(game, out p, out r) && X == p.x && Y == p.y && W == r.right && H == r.bottom;
    }
    // 锁定应用内的候选区域。只检查实体左键当前状态的高位，必须先观察到松开。
    void CheckPress() {
        Point p;
        if (cache == null || !Armed || !GetCursorPos(out p) || p.x < X + Left || p.x >= X + Left + BandWidth ||
            p.y < Y + H * .305 || p.y > Y + H * .685 || WindowFromPoint(p) != game || GetForegroundWindow() != game) {
            sawUp = false;
            return;
        }
        if (GetAsyncKeyState(1) >= 0) { sawUp = true; return; }
        if (!sawUp || !Armed || !SameWindow() || stopping) return;
        sawUp = false;
        Interlocked.Exchange(ref armUntil, 0);
        followUntil = Now + 1700;
        Console.WriteLine(String.Format(CultureInfo.InvariantCulture,
            "{{\"type\":\"click\",\"x\":{0:F6},\"y\":{1:F6}}}", (p.x-X)/(double)W, (p.y-Y)/(double)H));
    }
    public bool Pulse() {
        if (stopping || game == IntPtr.Zero) return false;
        if (!SameWindow()) { Blur(); return false; }
        if (cache != null && Now - lastReadTime > 1550) { Blur(); return false; }
        CheckPress();
        if (cache != null && Now - lastFrameTime >= 630) {
            lastFrameTime = Now;
            Console.WriteLine(cache);
        }
        return true;
    }
    public void Send(string json) {
        if (stopping || game == IntPtr.Zero) return;
        cache = json;
        lastReadTime = lastFrameTime = Now;
        Console.WriteLine(json);
    }
    public void Pause(int ms) {
        long end = Now + ms;
        while (Pulse()) {
            int delay = (int)Math.Min(Armed ? 12L : 42L, end - Now);
            if (delay <= 0) return;
            Thread.Sleep(delay);
        }
    }
    // 标题带直接缩放到固定大小的内存位图，不创建完整屏幕或整局截图。
    public bool Capture(IntPtr target, int width, int height) {
        if (!Pulse()) return false;
        IntPtr source = GetDC(IntPtr.Zero);
        if (source == IntPtr.Zero) throw new InvalidOperationException("DC");
        try {
            SetStretchBltMode(target, 4);
            SetBrushOrgEx(target, 0, 0, IntPtr.Zero);
            if (!SameWindow()) { Blur(); return false; }
            if (!StretchBlt(target, 0, 0, width, height, source, X + Left, Y + Top, BandWidth, BandHeight, 0x00CC0020))
                throw new InvalidOperationException("capture");
        } finally { ReleaseDC(IntPtr.Zero, source); }
        return Pulse();
    }
    // 小块取样后与上次实际识别时的画面比较，不能只比较相邻帧，否则渐变会漏检。
    int[] fingerprint, sampled;
    public bool LowContrast { get; private set; }
    public bool Changed(IntPtr origin, int stride, int width, int height) {
        const int nx = 144, ny = 34;
        int[] next = new int[nx * ny];
        int diff = 0, total = 0;
        for (int j = 0; j < ny; j++) {
            int offset = (2*j+1) * height / (ny*2) * stride;
            for (int i = 0; i < nx; i++) {
                int k = j * nx + i;
                int rgb = Marshal.ReadInt32(origin, offset + ((2*i+1)*width/(nx*2))*4);
                int light = ((rgb & 255) + 2*((rgb >> 8)&255) + ((rgb >> 16)&255)) >> 2;
                next[k] = light;
                total += light;
                if (fingerprint != null && Math.Abs(light - fingerprint[k]) >= 35) diff++;
            }
        }
        // 黑屏或近似纯色时，少量光标或压缩噪点不能用来证明卡片已消失。
        int mean = total / next.Length, contrasting = 0;
        foreach (int light in next) if (Math.Abs(light - mean) >= 12) contrasting++;
        LowContrast = contrasting * 100 < next.Length;
        bool changed = fingerprint == null || diff >= (Armed ? 48 : 185);
        sampled = next;
        return changed;
    }
    public void CommitFingerprint() { fingerprint = sampled; }
}
'@

function Wait-LensOcr([object]$operation, [type]$resultType) {
    $generic = $asTask.MakeGenericMethod($resultType)
    $task = $generic.Invoke($null, @($operation))
    $started = $probe.Now
    while (-not $task.IsCompleted) {
        if ($probe.Stopping -or $probe.Now - $started -gt 3500) { throw 'timeout' }
        # 失焦后让本次 WinRT 操作结束并释放图像，不向下一次前台会话传递结果。
        if ($probe.Pulse()) { $probe.Pause(14) } else { [Threading.Thread]::Sleep(18) }
    }
    return $task.GetAwaiter().GetResult()
}

function Convert-LensLines($rows, $layout) {
    # WinRT 可能把多个标题识别为同一行。按字间空白断开，保留实际位置，不预设卡片数。
    foreach ($row in $rows) {
        $text = ''
        foreach ($word in (@($row.Words) + @($null))) {
            $box = $word.BoundingRect
            if ($text -and ($null -eq $word -or ($box.X - $right) -gt [Math]::Max(12.0, ($bottom - $top) * 1.12))) {
                if ($text.Length -le 36 -and $text -match '[\p{L}\p{N}]' -and $text -notmatch '[#\p{Cc}]') {
                    $x = ($layout.Left + $left * $layout.ScaleX) / $layout.W
                    $y = ($layout.Top + $top * $layout.ScaleY) / $layout.H
                    @{
                        text = $text
                        x = [Math]::Round($x, 6)
                        y = [Math]::Round($y, 6)
                        w = [Math]::Round(($right - $left) * $layout.ScaleX / $layout.W, 6)
                        h = [Math]::Round(($bottom - $top) * $layout.ScaleY / $layout.H, 6)
                    }
                }
                $text = ''
            }
            if ($null -eq $word) { break }
            if (-not $text) {
                $left = [double]$box.X
                $top = [double]$box.Y
                $bottom = $top + $box.Height
            }
            $right = $box.X + $box.Width
            $top = [Math]::Min($top, [double]$box.Y)
            $bottom = [Math]::Max($bottom, [double]($box.Y + $box.Height))
            $text += $word.Text
        }
    }
}

function Read-LensBand($image, $layout) {
    $stream = $random = $bitmap = $null
    try {
        $stream = [IO.MemoryStream]::new($image.Width * $image.Height * 4 + 1024)
        $image.Save($stream, [Drawing.Imaging.ImageFormat]::Bmp)
        $stream.Position = 0
        $random = [IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($stream)
        $decoder = Wait-LensOcr ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($random)) ([Windows.Graphics.Imaging.BitmapDecoder])
        if (-not $probe.Pulse()) { return }
        $bitmap = Wait-LensOcr ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        if (-not $probe.Pulse()) { return }
        $recognized = Wait-LensOcr ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        if ($probe.Pulse()) { Convert-LensLines $recognized.Lines $layout | Select-Object -First 48 }
    } finally {
        if ($bitmap) { $bitmap.Dispose() }
        if ($random) { $random.Dispose() }
        if ($stream) { $stream.Dispose() }
    }
}

function Read-LensWindow {
    $width = [Math]::Min(1880, [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension)
    $height = [int]($probe.BandHeight * $width / $probe.BandWidth)
    $layout = @{W=$probe.W; H=$probe.H; Left=$probe.Left; Top=$probe.Top;
        ScaleX=$probe.BandWidth/$width; ScaleY=$probe.BandHeight/$height}
    $rect = @{x=$probe.X; y=$probe.Y; w=$probe.W; h=$probe.H}
    $area = [Drawing.Rectangle]::new(0, 0, $width, $height)
    $format = [Drawing.Imaging.PixelFormat]::Format32bppRgb
    $image = [Drawing.Bitmap]::new($width, $height, $format)
    $lastRead = -5000
    $confirm = $false
    try {
        while ($probe.Pulse()) {
            $started = $probe.Now
            $script:stage = 'capture'
            $gfx = [Drawing.Graphics]::FromImage($image)
            try {
                $hdc = $gfx.GetHdc()
                try {
                    if (-not $probe.Capture($hdc, $width, $height)) { return }
                } finally { $gfx.ReleaseHdc($hdc) }
            } finally { $gfx.Dispose() }
            $locked = $image.LockBits($area, [Drawing.Imaging.ImageLockMode]::ReadOnly, $format)
            try { $changed = $probe.Changed($locked.Scan0, $locked.Stride, $width, $height) }
            finally { $image.UnlockBits($locked) }
            if ($probe.LowContrast) {
                # 清除缓存、点击和本轮候选。发失焦信号，绝不把不可读画面作为空白 OCR 帧传给推断器。
                $probe.Blur()
                [Threading.Thread]::Sleep(380)
                return
            }

            # 有卡时更快验证。不变化时复用上一个 seq 的心跳，不能当成两次独立识别。
            $script:stage = 'failed'
            $age = $started - $lastRead
            $active = $probe.Armed -or $probe.FollowClick
            if ($confirm -or ($changed -and ($active -or $age -ge 440)) -or
                    ($probe.FollowClick -and $age -ge 305) -or
                    ($probe.Armed -and $age -ge 540) -or $age -ge 710) {
                $lines = @(Read-LensBand $image $layout)
                if (-not $probe.Pulse()) { return }
                $probe.CommitFingerprint()
                $script:seq++
                $lastRead = $started
                $confirm = $lines.Count -ge 2 -and ($changed -or -not $active) -and -not $confirm
                $msg = @{type='frame'; rect=$rect; lines=$lines; seq=$script:seq}
                $json = $msg | ConvertTo-Json -Compress -Depth 5
                if (-not $probe.Pulse()) { return }
                $probe.Send($json)
            }
            $delay = if ($probe.FollowClick -or $probe.Armed -or $confirm) { 185 } else { 205 }
            $probe.Pause([int][Math]::Max(12L, $delay - ($probe.Now - $started)))
        }
    } finally { $image.Dispose() }
}

$probe = $null
$seq = 0
try {
    Add-Type -TypeDefinition $windowCode
    $probe = [LensProbe]::new()
    $probe.StartPipe()
    $probe.EnableDpi()
    Add-Type -AssemblyName System.Drawing
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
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
    $language = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages |
        Where-Object { $_.LanguageTag -match '^zh-(CN|Hans|SG)(-|$)' } | Select-Object -First 1
    if (-not $language) { throw 'language' }
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
    if (-not $engine) { throw 'language' }

    $lastBlur = -1000
    while (-not $probe.Stopping) {
        $stage = 'game'
        if ($probe.Attach()) {
            Read-LensWindow
            $lastBlur = $probe.Now
        } else {
            if ($probe.Now - $lastBlur -gt 500) { $probe.Blur(); $lastBlur = $probe.Now }
            [Threading.Thread]::Sleep(190)
        }
    }
} catch {
    if ($null -eq $probe -or -not $probe.Stopping) {
        [Console]::WriteLine((@{type='error'; code=$stage} | ConvertTo-Json -Compress))
    }
}
