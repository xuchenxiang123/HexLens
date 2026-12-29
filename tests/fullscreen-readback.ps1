# Only for tests/fullscreen-fixture.cs. No input, activation, or window changes.
param(
    [Parameter(Mandatory=$true,ParameterSetName='Window')][int]$TestPid,
    [Parameter(Mandatory=$true,ParameterSetName='Window')][long]$Hwnd,
    [Parameter(Mandatory=$true,ParameterSetName='Window')][int]$X,
    [Parameter(Mandatory=$true,ParameterSetName='Window')][int]$Y,
    [Parameter(Mandatory=$true,ParameterSetName='Window')][ValidateRange(640,12000)][int]$W,
    [Parameter(Mandatory=$true,ParameterSetName='Window')][ValidateRange(360,5000)][int]$H,
    [Parameter(Mandatory=$true,ParameterSetName='Bitmap')][switch]$LoadOnly,
    [ValidateRange(1,10)][int]$Seconds=5,
    [string]$Png=''
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$dir=if($env:HEXLENS_APP){$env:HEXLENS_APP}elseif($PSScriptRoot){Join-Path (Split-Path -Parent $PSScriptRoot) 'app'}else{Join-Path $PWD 'app'}
Add-Type -ReferencedAssemblies System.Drawing,System -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;

public sealed class LensReadback {
    [StructLayout(LayoutKind.Sequential)] struct Box { public int l,t,r,b; }
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Box rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd,ref Point point);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hwnd);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd,IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr dst,int x,int y,int w,int h,IntPtr src,int sx,int sy,uint op);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,int command);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Box rect);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd,StringBuilder text,int length);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,int field,out int value,int size);
    readonly IntPtr hwnd;
    readonly int pid,x,y,w,h,rows,top,band;
    readonly float scale;
    readonly int[] rgb;
    readonly Rectangle[] grade=new Rectangle[3],body=new Rectangle[3],allow=new Rectangle[3];
    readonly Rectangle footer;
    public readonly string[] Grades=new string[3];
    public readonly int[] Pixels=new int[3];
    public bool Background,Visible,Clean,Uncovered;
    public LensReadback(int id,long handle,int left,int up,int width,int height)
        :this(id,handle,left,up,width,height,100,0) {}
    public LensReadback(int id,long handle,int left,int up,int width,int height,int percent,int lift) {
        pid=id; hwnd=new IntPtr(handle); x=left; y=up; w=width; h=height;
        rows=(int)Math.Floor(h*.24);
        int edge=(int)Math.Floor(h*(.158-lift/100.0))-2;
        scale=Math.Min(2.5f,Math.Max(.72f,Math.Min(h/1000f,w/1330f)))*((percent==0?100:percent)/100f);
        scale=Math.Min(scale,edge/106f);
        band=Math.Min(edge,(int)Math.Ceiling(106*scale));
        top=edge-band;
        rgb=new int[w*rows];
        // Same logical coordinates as LensRibbon.Draw. Allow a small OCR centre shift.
        float widthDip=w/scale;
        float card=Math.Max(88,Math.Min(316,widthDip*.2f*.94f));
        float drift=widthDip*.012f;
        for(int i=0;i<3;i++) {
            float bx=(.3f+.2f*i)*widthDip-card/2;
            // Keep the sample on the letter, clear of the quality frame and gold bevel.
            bool small=card<202,medium=card<252;
            float cx=bx+(small?17:medium?22:28),cy=33;
            float dx=small?9:medium?12:15,dy=small?9:medium?12:15;
            grade[i]=Area(cx-dx-drift,cy-dy,2*(dx+drift),2*dy);
            body[i]=Area(bx+card*.2f,8,card*.60f,55);
            allow[i]=Area(bx-3-drift,-1,card+6+2*drift,80);
        }
        footer=Area(0,79,widthDip,27);
    }
    Rectangle Area(float left,float up,float width,float height) {
        Rectangle bounds=Rectangle.FromLTRB((int)Math.Floor(left*scale),top+(int)Math.Floor(up*scale),
            (int)Math.Ceiling((left+width)*scale),top+(int)Math.Ceiling((up+height)*scale));
        return Rectangle.Intersect(bounds,new Rectangle(0,0,w,rows));
    }
    static bool Identity(IntPtr target,int expected,string process,string caption) {
        uint id;
        if(GetWindowThreadProcessId(target,out id)==0 || id==0 || (expected!=0 && id!=expected))return false;
        try {
            using(var p=Process.GetProcessById((int)id))
                if(!String.Equals(p.ProcessName,process,StringComparison.OrdinalIgnoreCase))return false;
        } catch {return false;}
        var title=new StringBuilder(128);
        return GetWindowText(target,title,128)>0 && title.ToString()==caption;
    }
    public bool Foreground() {
        Point point=new Point(); Box b;
        return pid>0 && hwnd!=IntPtr.Zero && GetForegroundWindow()==hwnd &&
            Identity(hwnd,pid,"LensFullscreen","HexLens 0.9 DEV1 DXGI fullscreen test") &&
            GetClientRect(hwnd,out b) && b.l==0 && b.t==0 && b.r==w && b.b==h &&
            ClientToScreen(hwnd,ref point) && point.X==x && point.Y==y && GetForegroundWindow()==hwnd;
    }
    public bool Through() {
        for(int i=0;i<3;i++) {
            var r=body[i];
            if(WindowFromPoint(new Point(x+r.Left+r.Width/2,y+r.Top+r.Height/2))!=hwnd)return false;
            r=grade[i];
            if(WindowFromPoint(new Point(x+r.Left+r.Width/2,y+r.Top+r.Height/2))!=hwnd)return false;
        }
        return true;
    }
    public bool CaptureLayered(IntPtr dst) {
        if(!Foreground())return false;
        IntPtr src=GetDC(IntPtr.Zero);
        if(src==IntPtr.Zero)return false;
        // SRCCOPY | CAPTUREBLT includes the layered fallback on GDI readback.
        try { return BitBlt(dst,0,0,w,rows,src,x,y,0x40CC0020u); }
        finally { ReleaseDC(IntPtr.Zero,src); }
    }
    // Optional PNG needs one exact native test ribbon and no other intersecting window.
    // Use the same overlay handle before and after the read. Ambiguous visibility never saves.
    public IntPtr SoleRibbon() {
        IntPtr ribbon=IntPtr.Zero,at=hwnd;
        for(int n=0;n<256;n++) {
            at=GetWindow(at,3); // GW_HWNDPREV
            if(at==IntPtr.Zero)return ribbon;
            if(!IsWindowVisible(at) || IsIconic(at))continue;
            Box b;
            if(!GetWindowRect(at,out b))return IntPtr.Zero;
            if(b.r<=x || b.l>=x+w || b.b<=y || b.t>=y+rows || b.r<=b.l || b.b<=b.t)continue;
            int cloaked;
            if(DwmGetWindowAttribute(at,14,out cloaked,4)==0 && cloaked!=0)continue;
            if(ribbon!=IntPtr.Zero || b.l!=x || b.t!=y+top || b.r-b.l!=w || b.b-b.t!=band ||
               !Identity(at,0,"powershell","HexLens 0.9 DEV1"))return IntPtr.Zero;
            ribbon=at;
        }
        return IntPtr.Zero;
    }
    static bool Near(int v,int r,int g,int b,int tolerance) {
        return Math.Abs(((v>>16)&255)-r)<=tolerance && Math.Abs(((v>>8)&255)-g)<=tolerance &&
            Math.Abs((v&255)-b)<=tolerance;
    }
    public void Check(Bitmap image) {
        var bits=image.LockBits(new Rectangle(0,0,w,rows),ImageLockMode.ReadOnly,PixelFormat.Format32bppRgb);
        try {
            for(int j=0;j<rows;j++)Marshal.Copy(IntPtr.Add(bits.Scan0,j*bits.Stride),rgb,j*w,w);
        } finally {image.UnlockBits(bits);}
        int bad=0;
        for(int j=0;j<rows;j++)for(int k=0;k<w;k++) {
            if(Near(rgb[j*w+k],12,33,57,3))continue;
            if(!allow[0].Contains(k,j) && !allow[1].Contains(k,j) && !allow[2].Contains(k,j) && !footer.Contains(k,j))bad++;
        }
        Clean=bad==0;
        Background=bad<=w*rows/1000;
        Uncovered=Background;
        Visible=Background;
        for(int i=0;i<3;i++) {
            int[] sums=new int[5];
            Rectangle r=grade[i];
            for(int j=r.Top;j<r.Bottom;j++)for(int k=r.Left;k<r.Right;k++) {
                int v=rgb[j*w+k];
                if(Near(v,255,211,98,9))sums[0]++;
                else if(Near(v,204,170,255,9))sums[1]++;
                else if(Near(v,107,191,255,9))sums[2]++;
                else if(Near(v,181,198,220,9))sums[3]++;
                else if(Near(v,255,138,132,9))sums[4]++;
            }
            int best=0;
            for(int n=1;n<5;n++)if(sums[n]>sums[best])best=n;
            int dark=0,basePixels=0;
            r=body[i];
            for(int j=r.Top;j<r.Bottom;j++)for(int k=r.Left;k<r.Right;k++) {
                int v=rgb[j*w+k];
                if(((v>>16)&255)<25 && ((v>>8)&255)<44 && (v&255)<52)dark++;
                if(Near(v,12,33,57,3))basePixels++;
            }
            // Require the known fixture pixels in every column. A failed grab,
            // unrecognised badge or unrelated window cannot prove displacement.
            if(basePixels<r.Width*r.Height*.98)Uncovered=false;
            Pixels[i]=sums[best];
            Grades[i]=sums[best]>=Math.Max(5,10*scale*scale) && dark>r.Width*r.Height*.4 ?
                "SABCD".Substring(best,1):"";
            if(Grades[i]=="")Visible=false;
        }
    }
}
'@

if($PSCmdlet.ParameterSetName -eq 'Bitmap'){return}
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $dir 'dxgi.cs')))
$dpi=[LensReadback]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
if($dpi -eq [IntPtr]::Zero){throw 'DPI'}
$test=[LensReadback]::new($TestPid,$Hwnd,$X,$Y,$W,$H)
$rows=[int][Math]::Floor($H*.24)
$image=[Drawing.Bitmap]::new($W,$rows,[Drawing.Imaging.PixelFormat]::Format32bppRgb)
$reader=[LensDxgi]::new()
$clock=[Diagnostics.Stopwatch]::StartNew()
$reason='timeout'
$wantPng=$Png -and [IO.Path]::IsPathRooted($Png) -and [IO.Path]::GetExtension($Png) -eq '.png' -and !(Test-Path -LiteralPath $Png)
try {
    :sampling for($n=0;$n -lt 3*$Seconds;$n++) {
        foreach($api in 'dxgi','gdi') {
            if($clock.ElapsedMilliseconds -ge 1000*$Seconds){break sampling}
            if(!$test.Foreground()){$reason='focus';break sampling}
            $ribbon=if($wantPng){$test.SoleRibbon()}else{[IntPtr]::Zero}
            $ok=$false
            $hr=0
            $graphics=[Drawing.Graphics]::FromImage($image)
            try {
                $graphics.Clear([Drawing.Color]::Black)
                if(!$test.Foreground()){$reason='focus';break sampling}
                $dc=$graphics.GetHdc()
                try {
                    if($api -eq 'dxgi'){
                        $ok=$reader.Capture($dc,$X,$Y,$W,$rows,$W,$rows)
                        $hr=$reader.LastError
                    } else { $ok=$test.CaptureLayered($dc) }
                } finally { $graphics.ReleaseHdc($dc) }
            } catch { $hr=$_.Exception.HResult } finally { $graphics.Dispose() }
            if(!$test.Foreground()){$reason='focus';break sampling}
            $through=$test.Through()
            if($ok){$test.Check($image)}
            $visible=$ok -and $test.Visible
            $saved=$false
            if($wantPng -and $visible -and $through -and $test.Clean -and $ribbon -ne [IntPtr]::Zero -and
               $test.SoleRibbon() -eq $ribbon -and $test.Foreground()){
                $file=[IO.File]::Open($Png,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
                try { $image.Save($file,[Drawing.Imaging.ImageFormat]::Png) } finally { $file.Dispose() }
                $saved=$true
                $wantPng=$false
            }
            $grades=@('','','')
            $pixels=@(0,0,0)
            if($ok){$grades=$test.Grades;$pixels=$test.Pixels}
            [Console]::WriteLine((@{
                type='sample';api=$api;ms=$clock.ElapsedMilliseconds;ok=$ok;hr=('0x{0:X8}' -f $hr)
                background=($ok -and $test.Background);visible=$visible;through=$through
                uncovered=($ok -and $test.Uncovered)
                grades=$grades;pixels=$pixels;saved=$saved
            } | ConvertTo-Json -Compress))
        }
        $wait=[int](($n+1)*1000/3)-$clock.ElapsedMilliseconds
        if($wait -gt 0){[Threading.Thread]::Sleep([int]$wait)}
    }
} finally {
    $reader.Dispose()
    $image.Dispose()
    $null=[LensReadback]::SetThreadDpiAwarenessContext($dpi)
}
[Console]::WriteLine((@{type='stop';reason=$reason} | ConvertTo-Json -Compress))
