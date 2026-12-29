# 固定 -Command。stdin 只接收开关信号。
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
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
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

    [StructLayout(LayoutKind.Sequential)]
    struct MonitorInfo { public int size; public Rect screen,work; public uint flags; }
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd,uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfoW(IntPtr h,ref MonitorInfo info);
    public volatile bool IntroDone;
    public int Session { get; private set; }
    public bool SignalKnown { get; private set; }
    public uint Owner { get { return owner; } }
    public bool CoversDisplay() {
        MonitorInfo i = new MonitorInfo();
        i.size = Marshal.SizeOf(i);
        if (!GetMonitorInfoW(MonitorFromWindow(game,0),ref i))return false;
        return X==i.screen.left && Y==i.screen.top && X+W==i.screen.right && Y+H==i.screen.bottom;
    }

    readonly Stopwatch clock = Stopwatch.StartNew();
    volatile bool stopping;
    long armUntil, followUntil;
    bool sawUp, beforeCapture;
    public bool SentPress, Shift;
    volatile string press;
    readonly object inputGate = new object();
    readonly AutoResetEvent check = new AutoResetEvent(false);
    long at;
    IntPtr game;
    uint owner;
    string cache;
    long lastFrameTime, lastReadTime;
    public bool Stopping { get { return stopping; } }
    public long Now { get { return clock.ElapsedMilliseconds; } }
    public bool Armed { get { return Now < Interlocked.Read(ref armUntil); } }
    public bool FollowClick { get { return Now < followUntil; } }
    public int X, Y, W, H, Left, Top, BandWidth, BandHeight;
    // QUNS_RUNNING_D3D_FULL_SCREEN。仅在游戏前台检查，独占全屏可能遮住桌面提示。
    public bool Exclusive() {
        int state;
        SignalKnown = SHQueryUserNotificationState(out state) == 0;
        return SignalKnown && state == 3;
    }

    // 管道关闭时停止前台循环。
    public void StartPipe() {
        Thread sample = new Thread(Sample);
        sample.IsBackground = true;
        sample.Start();
        Thread pipe = new Thread(ReadPipe);
        pipe.IsBackground = true;
        pipe.Start();
    }
    // 大分辨率抓帧、识别与序列化期间主循环可能停顿。仅在完整牌面授权期间采样。
    void Sample() {
        try { EnableDpi(); } catch { return; }
        while(!stopping) {
            if(!Armed || press!=null) { check.WaitOne(350); continue; }
            lock(inputGate) { if(!stopping && Armed) CheckPress(); }
            Thread.Sleep(6);
        }
    }
    void ReadPipe() {
        try {
            using (var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false))) {
                string line;
                while (!stopping && (line = input.ReadLine()) != null) {
                    if (line.Length > 80) break;
                    string command = line.Replace(" ", "").Replace("\t", "");
                    if (command == "{\"arm\":true}") {
                        Interlocked.Exchange(ref armUntil, Now + 1450);
                        check.Set();
                    } else if (command == "{\"arm\":false}") {
                        lock(inputGate) { Interlocked.Exchange(ref armUntil, 0); sawUp=false; press=null; }
                    }
                    else if (command=="{\"intro\":false}") IntroDone=true;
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
        lock(inputGate) {
        game = IntPtr.Zero;
        cache = press = null;
        Tiles=null;
        icons = null;
        followUntil = 0;
        Interlocked.Exchange(ref armUntil, 0);
        sawUp = false;
        }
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
        Session++;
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
    public bool SameWindow() {
        Point p; Rect r; uint pid;
        return game != IntPtr.Zero && GetForegroundWindow() == game &&
            GetWindowThreadProcessId(game, out pid) != 0 && pid == owner &&
            Client(game, out p, out r) && X == p.x && Y == p.y && W == r.right && H == r.bottom;
    }
    // 锁定应用内的候选区域。只检查实体左键当前状态的高位，必须先观察到松开。
    void CheckPress() {
        Point p;
        if (press != null || Panel!="open" || cache == null || !Armed || !GetCursorPos(out p) || p.x < X + Left || p.x >= X + Left + BandWidth ||
            p.y < Y + H * .305 || p.y > Y + H * .685 || WindowFromPoint(p) != game || GetForegroundWindow() != game) {
            sawUp = false;
            return;
        }
        if (GetAsyncKeyState(1) >= 0) { sawUp = true; return; }
        if (!sawUp || !Armed || !SameWindow() || stopping) return;
        sawUp = false;
        at = Now;
        // .NET Framework 要把最后的数字占位符与 JSON 右括号隔开。
        press = String.Format(CultureInfo.InvariantCulture,
            "{{\"type\":\"click\",\"x\":{0:F6},\"y\":{1:F6} }}", (p.x-X)/(double)W, (p.y-Y)/(double)H);
    }
    // 按下后复采原牌面或明确关闭。后者仍要交给跟踪器验证连续关闭。
    public void CheckPanel() {
        lock(inputGate) {
        SentPress=false;
        bool valid=!Shift && Changes.Length==0;
        if(beforeCapture && press!=null) {
            if(valid && (Panel=="open" || Panel=="closed") && Armed && !stopping && Now-at<120 && SameWindow()) {
                Console.WriteLine(press);
                SentPress=true;
                followUntil=Now+1700;
            }
            press=null;
            Interlocked.Exchange(ref armUntil,0);
        }
        if(Panel!="open" || !valid) {
            cache=press=null;
            sawUp=false;
            Interlocked.Exchange(ref armUntil,0);
        }
        }
    }
    public bool Pulse() {
        if (stopping || game == IntPtr.Zero) return false;
        if (!SameWindow()) { Blur(); return false; }
        if (cache != null && Now - lastReadTime > 1550) { Blur(); return false; }
        lock(inputGate) { CheckPress(); }
        if (cache != null && Now - lastFrameTime >= 630) {
            lastFrameTime = Now;
            Console.WriteLine(cache);
        }
        return true;
    }
    public void Send(string json) {
        if (stopping || game == IntPtr.Zero) return;
        cache = Changes != null && Changes.Length>0
            ? System.Text.RegularExpressions.Regex.Replace(json, @"""changed"":\[[0-9,]+\]", @"""changed"":[]") : json;
        lastReadTime = lastFrameTime = Now;
        Console.WriteLine(json);
    }
    public void Pause(int ms) {
        long end = Now + ms;
        while (Pulse()) {
            if(press!=null && ms>20)return;
            int delay = (int)Math.Min(Armed ? 12L : 42L, end - Now);
            if (delay <= 0) return;
            Thread.Sleep(delay);
        }
    }
    // 同帧向上扩到图标顶端。轮廓检测和 OCR 保留原来的标题带。
    public int Pad { get { return Top-(int)(H*.21); } }
    public bool BeginCapture() {
        if (!Pulse()) return false;
        beforeCapture=press!=null;
        return SameWindow();
    }
    public bool Capture(IntPtr target, int width, int height) {
        if (!BeginCapture()) return false;
        IntPtr source = GetDC(IntPtr.Zero);
        if (source == IntPtr.Zero) throw new InvalidOperationException("DC");
        try {
            SetStretchBltMode(target, 4);
            SetBrushOrgEx(target, 0, 0, IntPtr.Zero);
            if (!SameWindow()) { Blur(); return false; }
            if (!StretchBlt(target, 0, 0, width, height, source, X + Left, Y+Top-Pad, BandWidth, BandHeight+Pad, 0x00CC0020))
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
            int y = (2*j+1) * height / (ny*2);
            for (int i = 0; i < nx; i++) {
                int k = j * nx + i;
                int light = Light(origin,stride,(2*i+1)*width/(nx*2),y);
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
    // 标题带横向采样。每一列取较暗一侧的分位亮度，让零散的文字和粒子难以伪装成连续竖框。
    public string Panel;
    public double[] Centers;
    public int[] Changes;
    int[] icons;
    double pitch;
    static int Light(IntPtr scan, int stride, int x, int y) {
        int v=Marshal.ReadInt32(scan,stride*y+4*x);
        return ((v&255) + 2*((v>>8)&255) + ((v>>16)&255))>>2;
    }
    public void Inspect(IntPtr scan, int stride, int w, int h) {
        const int n=432;
        int[] edge=new int[n], mid=new int[n], line=new int[24];
        int night=0,ridges=0;
        for(int x=0;x<n;x++) {
            for(int y=0;y<24;y++) {
                int g=Light(scan,stride,(2*x+1)*w/(2*n),(2*y+1)*h/72);
                line[y]=g;
                if(g<40)night++;
            }
            Array.Sort(line);
            edge[x]=line[4]; mid[x]=line[13];
        }
        for(int x=9;x<n-9;x++)
            if(edge[x]>70 && edge[x]>edge[x-9]+40 && edge[x]>edge[x+9]+40) { ridges++; x+=7; }
        double scale=(double)H*n/BandWidth,step=0,best=-999;
        int count=0,maxDark=0;
        // 按客户区高度搜索等距三列、四列。弱边或深色遮挡只能标为未知。
        for(int c=3;c<=4;c++) for(int p=17;p<=48;p++) {
            double d=scale*p/100;
            if(d*c>n*1.02)break;
            int min=999,second=999,worst=0;
            for(int i=0;i<c;i++) {
                double cx=n*.5+(i-(c-1)*.5)*d;
                for(int j=0;j<24;j++)line[j]=mid[(int)(cx+(j-11.5)*d*.025)];
                Array.Sort(line);
                int bg=line[12];
                worst=Math.Max(worst,bg);
                for(int side=-1;side<=1;side+=2) {
                    int v=-999;
                    double expected=cx+side*d*.422;
                    for(int k=(int)(expected-d*.055);k<=expected+d*.055;k++)
                        if(k>=0 && k<n)v=Math.Max(v,edge[k]-bg-(int)(5*Math.Abs(k+.5-expected)));
                    if(v<min){second=min;min=v;}
                    else if(v<second)second=v;
                }
            }
            double score=.55*min+.45*second;
            if(score>best){best=score;count=c;step=d;maxDark=worst;}
        }
        // 阈值基于抽样亮度（0 至 255）。暗场占比过高时可能打开了记分板，不能作为关闭证据。
        bool visible = !LowContrast && best>=47 && maxDark<=65;
        bool uncertain = LowContrast || count==0 || best>=15 || ridges>=2 || night>n*24*.80;
        Panel = visible ? "open" : (uncertain ? "unknown" : "closed");
        Changes=new int[0]; Centers=new double[0];
        if(!visible){icons=null;return;}
        Shift=icons==null || icons.Length!=count*216 || Math.Abs(step-pitch)>=scale*.016;
        if(!Shift)step=pitch;
        pitch=step;
        Centers=new double[count];
        // 每列取 18×12 图标亮度。只在同一布局内比对，单帧明显改变才通知上层重新核对该列。
        int[] sample=new int[count*216],changes=new int[count];
        int nc=0;
        for(int i=0;i<count;i++) {
            double cx=.5+(i-(count-1)*.5)*step/n;
            Centers[i]=(Left+cx*BandWidth)/W;
            int delta=0;
            for(int y=0;y<12;y++)for(int x=0;x<18;x++) {
                int k=i*216+y*18+x;
                int xx=(int)(w*(cx+(x-8.5)*step/n/58));
                sample[k]=Light(scan,stride,xx,(y+1)*h/66);
                if(!Shift && Math.Abs(icons[k]-sample[k])>25)delta++;
            }
            if(delta>=62)changes[nc++]=i;
        }
        icons=sample;
        Array.Resize(ref changes,nc);
        Changes=changes;
    }
    public string[] Tiles;
    public bool Review(IntPtr p,int s,int w,int h) {
      int rows=(int)Math.Round((double)BandHeight*w/BandWidth);
      if(rows<1 || h<rows)throw new ArgumentException();
      IntPtr band=IntPtr.Add(p,(h-rows)*s);
      bool changed=Changed(band,s,w,rows);
      Inspect(band,s,w,rows);
      Tiles=new string[Centers.Length];
      // 中心高度 29%，边长 14.4% 窗高。每像素均匀取 4×4 点，按行输出 RGB。
      for(int i=0;i<Tiles.Length;i++) {
        byte[] rgb=new byte[3072];
        double cx=Centers[i]*W-Left,dy=.29*H-Top+Pad,d=.144*H/128;
        for(int j=0;j<1024;j++) {
          int r=8,g=8,b=8;
          for(int k=0;k<16;k++) {
            int x=(int)((cx+(j%32*4+k%4-63.5)*d)*w/BandWidth);
            int y=(int)((dy+(j/32*4+k/4-63.5)*d)*h/(BandHeight+Pad));
            if((uint)x>=w || (uint)y>=h)continue;
            int v=Marshal.ReadInt32(p,s*y+4*x);
            r+=(v>>16)&255; g+=(v>>8)&255; b+=v&255;
          }
          rgb[3*j]=(byte)(r>>4);
          rgb[3*j+1]=(byte)(g>>4);
          rgb[3*j+2]=(byte)(b>>4);
        }
        Tiles[i]=Convert.ToBase64String(rgb);
      }
      return changed;
    }
    public void CommitFingerprint() { fingerprint = sampled; }
}
'@

function Wait-LensOcr([object]$operation, [type]$resultType) {
  $generic=$asTask.MakeGenericMethod($resultType)
  $task=$generic.Invoke($null, @($operation))
  $started=$probe.Now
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
    $text=''
    foreach ($word in (@($row.Words) + @($null))) {
      $box=$word.BoundingRect
      if ($text -and ($null -eq $word -or ($box.X - $right) -gt [Math]::Max(12.0, ($bottom - $top) * 1.12))) {
        if ($text.Length -le 36 -and $text -match '[\p{L}\p{N}]' -and $text -notmatch '[#\p{Cc}]') {
          $x=($layout.Left + $left * $layout.ScaleX) / $layout.W
          $y=($layout.Top + $top * $layout.ScaleY) / $layout.H
          @{
            text=$text
            x=[Math]::Round($x, 6)
            y=[Math]::Round($y, 6)
            w=[Math]::Round(($right - $left) * $layout.ScaleX / $layout.W, 6)
            h=[Math]::Round(($bottom - $top) * $layout.ScaleY / $layout.H, 6)
          }
        }
        $text=''
      }
      if ($null -eq $word) { break }
      if (-not $text) {
        $left=[double]$box.X
        $top=[double]$box.Y
        $bottom=$top + $box.Height
      }
      $right=$box.X + $box.Width
      $top=[Math]::Min($top, [double]$box.Y)
      $bottom=[Math]::Max($bottom, [double]($box.Y + $box.Height))
      $text += $word.Text
    }
  }
}

function Read-LensBand($image, $layout) {
  $stream=$random=$bitmap=$null
  try {
    $stream=[IO.MemoryStream]::new($image.Width * $image.Height * 4 + 1024)
    $image.Save($stream, [Drawing.Imaging.ImageFormat]::Bmp)
    $stream.Position=0
    $random=[IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($stream)
    $decoder=Wait-LensOcr ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($random)) ([Windows.Graphics.Imaging.BitmapDecoder])
    if (-not $probe.Pulse()) { return }
    $bitmap=Wait-LensOcr ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    if (-not $probe.Pulse()) { return }
    $recognized=Wait-LensOcr ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    if ($probe.Pulse()) { Convert-LensLines $recognized.Lines $layout | Select-Object -First 48 }
  } finally {
    if ($bitmap) { $bitmap.Dispose() }
    if ($random) { $random.Dispose() }
    if ($stream) { $stream.Dispose() }
  }
}

function Read-LensWindow {
  $w=[Math]::Min(1880,[int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension)
  $band=[int]($probe.BandHeight*$w/$probe.BandWidth)
  $h=[int](($probe.BandHeight+$probe.Pad)*$w/$probe.BandWidth)
  $crop=[Drawing.Rectangle]::new(0,$h-$band,$w,$band)
  $layout=@{W=$probe.W; H=$probe.H; Left=$probe.Left; Top=$probe.Top;
    ScaleX=$probe.BandWidth/$w; ScaleY=$probe.BandHeight/$band}
  $rect=@{x=$probe.X; y=$probe.Y; w=$probe.W; h=$probe.H}
  [Console]::WriteLine((@{type='attached';rect=$rect} | ConvertTo-Json -Compress))
  $area=[Drawing.Rectangle]::new(0,0,$w,$h)
  $fmt=[Drawing.Imaging.PixelFormat]::Format32bppRgb
  $image=[Drawing.Bitmap]::new($w,$h,$fmt)
  $last=-5000
  $captured=-5000
  $checked=-1000
  $confirm=$false
  $dx=$null
  $flat=0
  $full=$false
  try {
    while ($probe.Pulse()) {
      $start=$probe.Now
      $script:stage='capture'
      if ($start-$checked -ge 1000) {
        $flag=$probe.Exclusive()
        $covers=$probe.CoversDisplay()
        if ($checked -ge 0 -and ($full -ne $covers -or $exclusive -ne $flag)) {
          # 同分辨率换模式也清空旧点击、指纹和 DXGI 对象。
          $probe.Blur()
          return
        }
        $exclusive=$flag
        $full=$covers
        $checked=$start
      }
      $skip=$false
      $gpu=$false
      if (($full -or $exclusive) -and $canDup -and !$dx) { $dx=[LensDxgi]::new() }
      if (!$full -and !$exclusive -and $dx) { $dx.Dispose(); $dx=$null }
      $gfx=[Drawing.Graphics]::FromImage($image)
      try {
        $hdc=$gfx.GetHdc()
        try {
          if ($dx) {
            if (!$probe.BeginCapture()) { return }
            $gpu=$dx.Capture($hdc,($probe.X+$probe.Left),($probe.Y+$probe.Top-$probe.Pad),$probe.BandWidth,($probe.BandHeight+$probe.Pad),$w,$h)
            if (!$probe.Pulse()) { return }
            # 静止画面无新帧时短暂等待。候选、点击及计分板仍须逐次实采。
            $skip=!$gpu -and $dx.LastError -eq [int]0x887A0027 -and $probe.Panel -eq 'closed' -and !$probe.Armed -and !$probe.FollowClick -and $start-$captured -lt 400
          }
          if (!$skip -and !$gpu -and !$probe.Capture($hdc,$w,$h)) { return }
        } finally { $gfx.ReleaseHdc($hdc) }
      } finally { $gfx.Dispose() }
      if ($skip) { $probe.Pause(165); continue }
      $captured=$probe.Now
      $bits=$image.LockBits($area,[Drawing.Imaging.ImageLockMode]::ReadOnly,$fmt)
      try {
        $changed=$probe.Review($bits.Scan0,$bits.Stride,$w,$h)
        $seen=$board.Read($bits.Scan0,$bits.Stride,$w,$h,$probe.H,$probe.BandWidth,($probe.Top-$probe.Pad))
        if ($seen) { $probe.Panel='unknown' }
      }
      finally { $image.UnlockBits($bits) }
      $probe.CheckPanel()
      $script:stage='failed'
      $age=$start-$last
      $open=$probe.Panel -eq 'open'
      $lines=@()
      $report=$true
      if ($probe.SentPress -and $open) {
        # 复采只验证点击，不作点击后面板仍在的证据。
        $report=$false
      } elseif (-not $open) {
        # 新序号区分实测和缓存的关闭帧。
        $last=-5000
        $confirm=$false
      } elseif ($probe.Shift -or $confirm -or $probe.Changes.Length -or $age -ge 540 -or
          ($changed -and ($probe.Armed -or $age -ge 440)) -or
          ($probe.FollowClick -and $age -ge 305)) {
        # 耗时 OCR 前先撤下变化列，不能用这条消息确认新卡。
        if ($last -ge 0 -and ($probe.Shift -or $probe.Changes.Length) -and $probe.Pulse()) {
          [Console]::WriteLine((@{type='refresh';all=$probe.Shift;changed=$probe.Changes} | ConvertTo-Json -Compress))
        }
        $ocr=$image.Clone($crop,$fmt)
        $readAt=$probe.Now
        try { $lines=@(Read-LensBand $ocr $layout) } finally { $ocr.Dispose() }
        $ocrMs=$probe.Now-$readAt
        $probe.CommitFingerprint()
        $confirm=($probe.Shift -or $probe.Changes.Length -gt 0)
        $last=$start
      } else { $report=$false }
      if ($report -and $probe.Pulse()) {
        $script:seq++
        $flat=if ($probe.LowContrast) { $flat+1 } else { 0 }
        $msg=@{type='frame'; rect=$rect; lines=$lines; seq=$script:seq; panel=$probe.Panel; exclusive=$exclusive;
          full=$full; pid=$probe.Owner; gpu=$gpu; blank=($flat -ge 4)
          session=$probe.Session; known=$probe.SignalKnown}
        if (!$gpu -and ($full -or $exclusive)) {
          $msg.dxError=if ($dx) { '0x{0:X8}' -f $dx.LastError } else { 'unavailable' }
        }
        if ($seen) { $msg.board=@{row=$board.Row; icons=$board.Icons} }
        if ($open) {
          $msg.ocrMs=$ocrMs
          $msg.sampleMs=$probe.Now-$start
          $msg.columns=$probe.Centers.Length
          $msg.centers=$probe.Centers
          $msg.changed=$probe.Changes
          $msg.icons=$probe.Tiles
        }
        if($intro -and !$seen -and !$open){Add-LensOpening $msg $image}
        $probe.Send(($msg | ConvertTo-Json -Compress -Depth 5))
      }
      $delay=if ($seen) { 90 } elseif ($probe.LowContrast) { 380 } elseif ($probe.FollowClick) { 155 } else { 185 }
      $probe.Pause([int][Math]::Max(12L,$delay-($probe.Now-$start)))
    }
  } finally { if ($dx) { $dx.Dispose() }; $image.Dispose() }
}

$probe = $null
$seq = 0
try {
    Add-Type -TypeDefinition $windowCode
    Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $env:HEXLENS_APP 'board.cs')))
    $board=[LensBoard]::new()
    $canDup=$false
    try {
      Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $env:HEXLENS_APP 'dxgi.cs')))
      $canDup=$true
    } catch { $canDup=$false }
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

    if($env:HEXLENS_OPENING_MS){
      try{. (Join-Path $env:HEXLENS_APP 'watch-opening.ps1');$intro=$true}
      catch{[Console]::WriteLine('{"type":"openingIssue"}')}
    }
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
