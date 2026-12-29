// D3D11 hardware fixture, own HWND only. Run from a test controller with stdout redirected.
// csc.exe /nologo /platform:x64 /target:exe /r:System.Drawing.dll /r:System.Windows.Forms.dll /out:LensFullscreen.exe .\tests\fullscreen-fixture.cs
// LensFullscreen.exe [seconds=7] [blt|flip|zorder]. Exit on Esc, focus loss or timeout.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

sealed class LensFullscreen : Form {
    const int Bgra8=87, NotAvailable=unchecked((int)0x80004001);
    const string Caption="HexLens 0.9 DEV2 DXGI fullscreen test";
    [StructLayout(LayoutKind.Sequential)] struct SwapDesc {
        public uint Width,Height,RefreshN,RefreshD,Format,Scan,Scale,Samples,Quality,Usage,Count;
        public IntPtr Output;
        public uint Windowed,Effect,Flags;
    }
    [StructLayout(LayoutKind.Sequential)] struct TextureDesc {
        public uint Width,Height,Mips,Arrays,Format,Samples,Quality,Usage,Bind,Access,Flags;
    }
    [StructLayout(LayoutKind.Sequential)] struct InitData {
        public IntPtr Address;
        public uint Pitch,SlicePitch;
    }
    [StructLayout(LayoutKind.Sequential)] struct Statistics {
        public uint PresentCount,RefreshCount,SyncRefreshCount;
        public long SyncQPC,SyncGPU;
    }
    [StructLayout(LayoutKind.Sequential)] struct MediaStats {
        public Statistics Frame;
        public int Composition;
        public uint ApprovedDuration;
    }
    [DllImport("d3d11.dll")] static extern int D3D11CreateDeviceAndSwapChain(
        IntPtr adapter,int driver,IntPtr software,uint flags,IntPtr levels,uint count,uint sdk,
        ref SwapDesc desc,out IntPtr chain,out IntPtr device,out int level,out IntPtr context);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr mode);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int cmd);
    [DllImport("user32.dll",SetLastError=true)] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
    [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h,int index);
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);

    // DXGI and D3D11 COM methods from the Windows SDK. All objects are owned by this process.
    delegate int GetParentFn(IntPtr p,ref Guid iid,out IntPtr parent);
    delegate int AssociationFn(IntPtr p,IntPtr hwnd,uint flags);
    delegate int SetStateFn(IntPtr p,int enabled,IntPtr monitor);
    delegate int StateFn(IntPtr p,out int enabled,out IntPtr output);
    delegate int ResizeFn(IntPtr p,uint n,uint width,uint height,uint format,uint flags);
    delegate int BufferFn(IntPtr p,uint n,ref Guid iid,out IntPtr resource);
    delegate int TextureFn(IntPtr p,ref TextureDesc desc,ref InitData data,out IntPtr tex);
    delegate void CopyFn(IntPtr p,IntPtr dest,IntPtr src);
    delegate int PresentFn(IntPtr p,uint sync,uint flags);
    delegate int StatsFn(IntPtr p,out Statistics stats);
    delegate int MediaFn(IntPtr p,out MediaStats stats);
    delegate int CapsFn(IntPtr output,IntPtr caps);
    static T Method<T>(IntPtr obj,int index) where T:class {
        var ptr=Marshal.ReadIntPtr(Marshal.ReadIntPtr(obj),index*IntPtr.Size);
        return (T)(object)Marshal.GetDelegateForFunctionPointer(ptr,typeof(T));
    }
    static void Release(ref IntPtr p) {
        if(p==IntPtr.Zero)return;
        Marshal.Release(p);
        p=IntPtr.Zero;
    }
    static void Check(int hr) { if(hr<0)Marshal.ThrowExceptionForHR(hr); }
    static string Hex(int hr) { return "\"0x"+hr.ToString("X8")+"\""; }
    static string Bool(bool value) { return value?"true":"false"; }

    readonly Stopwatch clock=Stopwatch.StartNew();
    readonly int pid=Process.GetCurrentProcess().Id;
    readonly bool flip,zorder;
    volatile bool raiseRequested;
    bool raised;
    long raiseUntil;
    readonly int limit;
    IntPtr chain,device,ctx,buffer,cardTexture,media;
    int presents;
    bool stopping;
    string reason="timeout";

    LensFullscreen(int seconds,string mode) {
        limit=seconds*1000;
        zorder=mode=="zorder";
        flip=mode=="flip"||zorder;
        Text=Caption;
        AutoScaleMode=AutoScaleMode.None;
        FormBorderStyle=FormBorderStyle.None;
        StartPosition=FormStartPosition.Manual;
        Bounds=Screen.PrimaryScreen.Bounds;
        BackColor=Color.FromArgb(12,33,57);
        KeyPreview=true;
        KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape){reason="escape";stopping=true;}};
        FormClosing+=(s,e)=>{reason="close";stopping=true;e.Cancel=true;};
        Deactivate+=(s,e)=>{reason="blur";stopping=true;};
    }

    // The controller sends a single word only after reading all three grades.
    // Change the z-order of our own HWND only, never activate or target the overlay.
    void AwaitRaise() {
        try { raiseRequested=Console.ReadLine()=="raise"; }
        catch(System.IO.IOException) {}
    }
    void ReclaimTop() {
        if(!raiseRequested||GetForegroundWindow()!=Handle)return;
        if(!raised || clock.ElapsedMilliseconds<raiseUntil) {
            // SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE
            if(!SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x13))
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            if(!raised) {
                raised=true;
                raiseUntil=clock.ElapsedMilliseconds+1100;
                Log("raise",0);
            }
        } else if(raiseUntil>0) {
            // Stay WS_EX_TOPMOST. The ribbon must recover on its own.
            raiseUntil=0;
            Log("holdEnd",0);
        }
    }

    void Initialize() {
        var desc=new SwapDesc {
            Width=(uint)ClientSize.Width, Height=(uint)ClientSize.Height,
            Format=Bgra8, RefreshN=0, RefreshD=1, Samples=1, Usage=0x20, Count=2,
            Output=Handle, Windowed=1, Effect=flip?4u:0u,
            // Leave DXGI_SWAP_CHAIN_FLAG_ALLOW_MODE_SWITCH off. Never call ResizeTarget.
            Flags=0
        };
        int level;
        Check(D3D11CreateDeviceAndSwapChain(IntPtr.Zero,1,IntPtr.Zero,0x20,IntPtr.Zero,0,7,
            ref desc,out chain,out device,out level,out ctx));
        Guid factoryId=new Guid("7b7166ec-21c7-44ae-b21a-c9ae321ae369");
        IntPtr factory;
        Check(Method<GetParentFn>(chain,6)(chain,ref factoryId,out factory));
        try { Check(Method<AssociationFn>(factory,8)(factory,Handle,3)); }
        finally { Release(ref factory); }
        Guid mediaId=new Guid("dd95b90b-f05f-4f6a-bd65-25bfb264bd84");
        Marshal.QueryInterface(chain,ref mediaId,out media);
    }

    // Minimal, independently drawn diagnostic geometry for the existing three-column OCR ROI.
    // Top 24 percent of the client remains RGB(12,33,57), including the overlay test region.
    public static Bitmap Pattern(int w,int h,bool useFlip) {
        var bmp=new Bitmap(w,h,PixelFormat.Format32bppArgb);
        using(var g=Graphics.FromImage(bmp))
        using(var card=new SolidBrush(Color.FromArgb(9,22,34)))
        using(var border=new SolidBrush(Color.FromArgb(98,199,181)))
        using(var caption=new Font("Microsoft YaHei UI",h*.032f,FontStyle.Bold,GraphicsUnit.Pixel))
        using(var foot=new Font("Microsoft YaHei UI",h*.020f,FontStyle.Regular,GraphicsUnit.Pixel))
        using(var center=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center}) {
            g.Clear(Color.FromArgb(12,33,57));
            g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
            string[] titles={"\u65e0\u9650\u5faa\u73af\u5f80\u590d","\u70bc\u72f1\u5bfc\u7ba1","\u5de8\u4eba\u6740\u624b"};
            for(int i=0;i<3;i++) {
                float x=w*(.30f+.20f*i), pitch=w*.2f, edge=pitch*.030f;
                g.FillRectangle(border,x-pitch*.437f,h*.24f,pitch*.874f,h*.43f);
                g.FillRectangle(card,x-pitch*.437f+edge,h*.24f+edge,pitch*.874f-2*edge,h*.43f-2*edge);
                g.DrawString(titles[i],caption,Brushes.White,new PointF(x,h*.390f),center);
                g.DrawString("0"+(i+1),foot,border,new PointF(x,h*.537f),center);
            }
            g.DrawString("HexLens 0.9 DEV2    /    D3D11    /    "+(useFlip?"FLIP":"BLT"),caption,Brushes.White,new PointF(w*.5f,h*.728f),center);
            g.DrawString("\u5168\u5c4f\u6d4b\u8bd5    \u00b7    Esc \u9000\u51fa",foot,border,new PointF(w*.5f,h*.803f),center);
        }
        return bmp;
    }

    void PrepareFrame() {
        Check(Method<ResizeFn>(chain,13)(chain,0,0,0,0,0));
        Guid iid=new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
        Check(Method<BufferFn>(chain,9)(chain,0,ref iid,out buffer));
        int w=ClientSize.Width,h=ClientSize.Height;
        using(var image=Pattern(w,h,flip)) {
            var raw=image.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
            try {
                var desc=new TextureDesc{Width=(uint)w,Height=(uint)h,Mips=1,Arrays=1,Format=Bgra8,Samples=1};
                var data=new InitData{Address=raw.Scan0,Pitch=(uint)raw.Stride};
                Check(Method<TextureFn>(device,5)(device,ref desc,ref data,out cardTexture));
            } finally { image.UnlockBits(raw); }
        }
    }

    // GetFullscreenState reports the DXGI contract, not guaranteed physical scan-out.
    // Keep independent shell and frame measurements, including failed HRESULTs, in the log.
    bool Log(string type,int hr) {
        int enabled=0,quns=-1,gammaHr=NotAvailable,stateHr=NotAvailable,statsHr=NotAvailable,mediaHr=NotAvailable;
        IntPtr output=IntPtr.Zero;
        Statistics stats=new Statistics();
        MediaStats data=new MediaStats();
        if(chain!=IntPtr.Zero) {
            stateHr=Method<StateFn>(chain,11)(chain,out enabled,out output);
            if(output!=IntPtr.Zero) {
                try {
                    IntPtr caps=Marshal.AllocHGlobal(16+1025*4);
                    try { gammaHr=Method<CapsFn>(output,13)(output,caps); }
                    finally { Marshal.FreeHGlobal(caps); }
                } finally { Release(ref output); }
            }
            if(presents>0) {
                statsHr=Method<StatsFn>(chain,16)(chain,out stats);
                if(media!=IntPtr.Zero)mediaHr=Method<MediaFn>(media,3)(media,out data);
            }
        }
        if(SHQueryUserNotificationState(out quns)!=0)quns=-1;
        Rectangle box=RectangleToScreen(ClientRectangle);
        bool full=stateHr==0&&enabled!=0;
        Console.WriteLine("{\"type\":\""+type+"\",\"pid\":"+pid+",\"hwnd\":\""+Handle.ToInt64()+
            "\",\"x\":"+box.X+",\"y\":"+box.Y+",\"w\":"+box.Width+",\"h\":"+box.Height+
            ",\"foreground\":"+Bool(GetForegroundWindow()==Handle)+",\"fullscreen\":"+Bool(full)+
            ",\"quns\":"+quns+",\"hr\":"+Hex(hr)+",\"presents\":"+presents+",\"ms\":"+clock.ElapsedMilliseconds+
            ",\"fullscreenHr\":"+Hex(stateHr)+",\"gammaHr\":"+Hex(gammaHr)+",\"statsHr\":"+Hex(statsHr)+
            ",\"presentCount\":"+stats.PresentCount+",\"refreshCount\":"+stats.RefreshCount+
            ",\"mediaHr\":"+Hex(mediaHr)+",\"composition\":"+(mediaHr==0?data.Composition:-1)+
            ",\"topmost\":"+Bool((GetWindowLongW(Handle,-20)&8)!=0)+
            ",\"mode\":\""+(zorder?"zorder":flip?"flip":"blt")+"\",\"reason\":\""+(type=="exit"?reason:"")+"\"}");
        return full;
    }

    public int Run() {
        int exit=0;
        try {
            Show();
            ShowWindow(Handle,5);
            Activate();
            Application.DoEvents();
            Initialize();
            Log("init",0);
            if(stopping||GetForegroundWindow()!=Handle) {reason="no_focus";return 2;}
            int hr=zorder?0:Method<SetStateFn>(chain,10)(chain,1,IntPtr.Zero);
            if(Log("request",hr)==zorder||hr!=0){reason="request_failed";return 3;}
            if(zorder)new Thread(AwaitRaise){IsBackground=true}.Start();
            PrepareFrame();
            var copy=Method<CopyFn>(ctx,47);
            var present=Method<PresentFn>(chain,8);
            long next=0;
            while(!stopping&&clock.ElapsedMilliseconds<limit) {
                Application.DoEvents();
                if(stopping||GetForegroundWindow()!=Handle){reason=stopping?reason:"blur";break;}
                if(zorder)ReclaimTop();
                copy(ctx,buffer,cardTexture);
                hr=present(chain,1,0);
                Check(hr);
                if(hr==0)presents++;
                if(clock.ElapsedMilliseconds>=next) {
                    if(Log("frame",hr)==zorder){reason="unexpected_fullscreen_state";exit=4;break;}
                    next=clock.ElapsedMilliseconds+250;
                }
                if(hr!=0)Thread.Sleep(20);
            }
            if(presents==0)exit=5;
        } catch(Exception e) {
            reason=e.GetType().Name;
            Log("error",e.HResult);
            exit=1;
        } finally {
            try {
                Release(ref cardTexture);Release(ref buffer);
                int restore=chain==IntPtr.Zero?NotAvailable:zorder?0:Method<SetStateFn>(chain,10)(chain,0,IntPtr.Zero);
                if(Log("exit",restore)||restore<0)exit=6;
            } finally {
                Release(ref media);Release(ref chain);Release(ref ctx);Release(ref device);
                Hide();
            }
        }
        return exit;
    }
    [STAThread] static int Main(string[] args) {
        int seconds;
        if(args.Length==0||!int.TryParse(args[0],out seconds))seconds=7;
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        using(var form=new LensFullscreen(Math.Max(3,Math.Min(12,seconds)),args.Length>1?args[1]:"blt"))
            return form.Run();
    }
}
