using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

// Windows PowerShell 5.1 通过 Add-Type 加载。调用方负责前台游戏、同一客户区与失焦检查。
// DXGI 提供显示器帧。只把识别区域复制到 CPU 可读的纹理，不保存帧，不复用上次的图像。
public sealed class LensDxgi : IDisposable {
    static readonly Guid FactoryId = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
    static readonly Guid OutputId = new Guid("00cddea8-939b-4b83-a340-a685226666cc");
    static readonly Guid TextureId = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
    const int NotFound = unchecked((int)0x887a0002), Unsupported = unchecked((int)0x887a0004);
    const int Timeout = unchecked((int)0x887a0027), StillDrawing = unchecked((int)0x887a000a);
    const int Invalid = unchecked((int)0x80070057), BGRA8 = 87, MapDoNotWait = 0x100000;

    // DXGI_OUTPUT_DESC 的前 64 字节为 WCHAR DeviceName[32]，不用读取名称。
    [StructLayout(LayoutKind.Explicit, Size=96)]
    struct Output {
        [FieldOffset(64)] public int Left;
        [FieldOffset(68)] public int Top;
        [FieldOffset(72)] public int Right;
        [FieldOffset(76)] public int Bottom;
        [FieldOffset(80)] public int Attached;
        [FieldOffset(84)] public int Rotation;
        public bool Contains(int x,int y,int w,int h) {
            return Attached!=0 && Rotation==1 && x>=Left && y>=Top && (long)x+w<=Right && (long)y+h<=Bottom;
        }
    }
    [StructLayout(LayoutKind.Explicit, Size=48)]
    struct Frame {
        [FieldOffset(0)] public long LastPresentTime;
        [FieldOffset(24)] public int Protected;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Texture {
        public int Width,Height,MipLevels,ArraySize,Format,Count,Quality,Usage,BindFlags,CpuAccess,Misc;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Box { public int Left,Top,Front,Right,Bottom,Back; }
    [StructLayout(LayoutKind.Sequential)]
    struct Mapped { public IntPtr Data; public int Pitch,DepthPitch; }
    [StructLayout(LayoutKind.Sequential)]
    struct BitmapHeader {
        public int Size,Width,Height;
        public short Planes,Bits;
        public int Compression,ImageSize,Xppm,Yppm,Colors,Important;
    }
    [DllImport("dxgi.dll",ExactSpelling=true)]
    static extern int CreateDXGIFactory1(ref Guid id,out IntPtr factory);
    [DllImport("d3d11.dll",ExactSpelling=true)]
    static extern int D3D11CreateDevice(IntPtr adapter,int type,IntPtr software,int flags,
        IntPtr levels,int count,int sdk,out IntPtr device,out int level,out IntPtr context);
    [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc,int mode);
    [DllImport("gdi32.dll")] static extern bool SetBrushOrgEx(IntPtr dc,int x,int y,IntPtr old);
    [DllImport("gdi32.dll")] static extern int StretchDIBits(IntPtr dc,int x,int y,int w,int h,
        int sx,int sy,int sw,int sh,IntPtr pixels,ref BitmapHeader header,int colorMode,int rasterOp);
    [DllImport("gdi32.dll")] static extern bool GdiFlush();

    // 原生 COM 接口的固定方法槽。只调用当前进程自行创建的 DXGI/D3D11 对象。
    delegate int QueryInterface(IntPtr self,ref Guid id,out IntPtr value);
    delegate int Enumerate(IntPtr self,int index,out IntPtr value);
    delegate int Describe(IntPtr self,out Output value);
    delegate int Duplicate(IntPtr self,IntPtr device,out IntPtr duplication);
    delegate int Acquire(IntPtr self,int milliseconds,out Frame frame,out IntPtr resource);
    delegate int ReleaseFrame(IntPtr self);
    delegate void TextureDesc(IntPtr self,out Texture desc);
    delegate int CreateTexture(IntPtr self,ref Texture desc,IntPtr data,out IntPtr result);
    delegate void CopyRegion(IntPtr self,IntPtr dest,int sub,int x,int y,int z,IntPtr source,int srcSub,ref Box box);
    delegate void Flush(IntPtr self);
    delegate int Map(IntPtr self,IntPtr staging,int sub,int mode,int flags,out Mapped result);
    delegate void Unmap(IntPtr self,IntPtr staging,int sub);
    static T Method<T>(IntPtr instance,int slot) where T:class {
        IntPtr address=Marshal.ReadIntPtr(Marshal.ReadIntPtr(instance),slot*IntPtr.Size);
        return (T)(object)Marshal.GetDelegateForFunctionPointer(address,typeof(T));
    }
    static void Check(int hr) { if(hr<0)throw new COMException("DXGI",hr); }
    static void Release(ref IntPtr p) {
        if(p!=IntPtr.Zero) { Marshal.Release(p); p=IntPtr.Zero; }
    }
    static IntPtr Query(IntPtr p,Guid id) {
        IntPtr result;
        Check(Method<QueryInterface>(p,0)(p,ref id,out result));
        return result;
    }

    IntPtr device,context,duplication,staging;
    Output screen;
    int width,height;
    bool disposed;
    readonly Stopwatch clock=Stopwatch.StartNew();
    long retryAt;
    int backoff=250;
    public int LastError { get; private set; }
    void Reset() {
        Release(ref staging);
        Release(ref duplication);
        Release(ref context);
        Release(ref device);
        width=height=0;
    }
    public void Dispose() { disposed=true; Reset(); }
    void Connect(int x,int y,int w,int h) {
        Reset();
        IntPtr factory=IntPtr.Zero,adapter=IntPtr.Zero,output=IntPtr.Zero,output1=IntPtr.Zero;
        try {
            Guid id=FactoryId;
            Check(CreateDXGIFactory1(ref id,out factory));
            var adapters=Method<Enumerate>(factory,12); // IDXGIFactory1.EnumAdapters1
            for(int a=0;;a++) {
                int hr=adapters(factory,a,out adapter);
                if(hr==NotFound)break;
                Check(hr);
                try {
                    var outputs=Method<Enumerate>(adapter,7); // IDXGIAdapter.EnumOutputs
                    for(int j=0;;j++) {
                        hr=outputs(adapter,j,out output);
                        if(hr==NotFound)break;
                        Check(hr);
                        try {
                            Output desc;
                            if(Method<Describe>(output,7)(output,out desc)<0 || !desc.Contains(x,y,w,h))continue;
                            output1=Query(output,OutputId);
                            int level;
                            Check(D3D11CreateDevice(adapter,0,IntPtr.Zero,0x20,IntPtr.Zero,0,7,out device,out level,out context));
                            Check(Method<Duplicate>(output1,22)(output1,device,out duplication));
                            screen=desc;
                            return;
                        } finally { Release(ref output1); Release(ref output); }
                    }
                } finally { Release(ref adapter); }
            }
            throw new COMException("Output",NotFound);
        } finally { Release(ref factory); }
    }
    void EnsureStaging(int w,int h) {
        if(staging!=IntPtr.Zero && w==width && h==height)return;
        Release(ref staging);
        Texture desc=new Texture {
            Width=w,Height=h,MipLevels=1,ArraySize=1,Format=BGRA8,Count=1,
            Usage=3,CpuAccess=0x20000 // D3D11_USAGE_STAGING, D3D11_CPU_ACCESS_READ
        };
        Check(Method<CreateTexture>(device,5)(device,ref desc,IntPtr.Zero,out staging));
        width=w; height=h;
    }
    bool Read(IntPtr dc,int x,int y,int w,int h,int dw,int dh) {
        IntPtr resource=IntPtr.Zero,texture=IntPtr.Zero;
        Frame info;
        int hr=Method<Acquire>(duplication,8)(duplication,12,out info,out resource);
        if(hr==Timeout) { LastError=hr; return false; }
        Check(hr);
        try {
            if(info.LastPresentTime==0 || info.Protected!=0) {
                LastError=info.Protected!=0?Unsupported:Timeout;
                return false;
            }
            texture=Query(resource,TextureId);
            Texture source;
            Method<TextureDesc>(texture,10)(texture,out source);
            int left=x-screen.Left,top=y-screen.Top;
            if(source.Format!=BGRA8 || source.Count!=1 || source.Width!=screen.Right-screen.Left ||
               source.Height!=screen.Bottom-screen.Top || left<0 || top<0 ||
               w>source.Width-left || h>source.Height-top)throw new COMException("Mode",Unsupported);
            EnsureStaging(w,h);
            var box=new Box{Left=left,Top=top,Right=left+w,Bottom=top+h,Back=1};
            Method<CopyRegion>(context,46)(context,staging,0,0,0,0,texture,0,ref box);
            Method<Flush>(context,111)(context);
            var map=Method<Map>(context,14);
            Mapped data;
            long end=clock.ElapsedMilliseconds+12;
            while((hr=map(context,staging,0,1,MapDoNotWait,out data))==StillDrawing) {
                if(clock.ElapsedMilliseconds>=end) { LastError=hr; return false; }
                Thread.Yield();
            }
            Check(hr);
            try {
                if(!Blit(dc,data.Data,data.Pitch,w,h,dw,dh)) { LastError=Invalid; return false; }
                return true;
            } finally { Method<Unmap>(context,15)(context,staging,0); }
        } finally {
            Release(ref texture); Release(ref resource);
            Check(Method<ReleaseFrame>(duplication,14)(duplication));
        }
    }
    static bool Blit(IntPtr dc,IntPtr pixels,int pitch,int w,int h,int dw,int dh) {
        if(pixels==IntPtr.Zero || pitch<w*4 || pitch%4!=0)return false;
        // GPU 行末有对齐填充。把整行跨度写入 DIB 头，只绘制有效的源矩形。
        var header=new BitmapHeader{Size=40,Width=pitch/4,Height=-h,Planes=1,Bits=32};
        SetStretchBltMode(dc,4);
        SetBrushOrgEx(dc,0,0,IntPtr.Zero);
        int lines=StretchDIBits(dc,0,0,dw,dh,0,0,w,h,pixels,ref header,0,0x00cc0020);
        return GdiFlush() && lines>0;
    }
    public bool Capture(IntPtr targetHdc,int srcX,int srcY,int srcWidth,int srcHeight,int dstWidth,int dstHeight) {
        if(disposed || targetHdc==IntPtr.Zero || srcWidth<=0 || srcHeight<=0 || dstWidth<=0 || dstHeight<=0 ||
           srcWidth>16384 || srcHeight>16384 || dstWidth>16384 || dstHeight>16384) {
            LastError=Invalid; return false;
        }
        if(clock.ElapsedMilliseconds<retryAt)return false;
        try {
            if(duplication==IntPtr.Zero || !screen.Contains(srcX,srcY,srcWidth,srcHeight))
                Connect(srcX,srcY,srcWidth,srcHeight);
            if(!Read(targetHdc,srcX,srcY,srcWidth,srcHeight,dstWidth,dstHeight))return false;
            LastError=0; backoff=250; return true;
        } catch(COMException e) { LastError=e.ErrorCode; }
          catch(DllNotFoundException) { LastError=Unsupported; }
          catch(EntryPointNotFoundException) { LastError=Unsupported; }
        Reset();
        retryAt=clock.ElapsedMilliseconds+backoff;
        backoff=Math.Min(backoff*2,5000);
        return false;
    }
}
