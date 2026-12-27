using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

// 仅在提示窗自己的 UI 线程上使用。所有表面都来自本进程的 DirectComposition 设备。
public sealed class LensComposition : IDisposable {
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("kernel32.dll")]
    static extern uint GetCurrentProcessId();
    [DllImport("d3d11.dll")]
    static extern int D3D11CreateDevice(IntPtr adapter, int driver, IntPtr software, uint flags,
        IntPtr levels, uint count, uint sdk, out IntPtr device, out uint level, out IntPtr context);
    [DllImport("dcomp.dll")]
    static extern int DCompositionCreateDevice(IntPtr dxgi, ref Guid iid, out IntPtr device);

    [StructLayout(LayoutKind.Sequential)]
    struct Offset { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    struct Box { public int Left, Top, Front, Right, Bottom, Back; }

    // 以下 COM 方法序号包含 IUnknown 的三个方法。只使用 Windows SDK 的基础接口。
    delegate int ActionMethod(IntPtr self);
    delegate int BindMethod(IntPtr self, IntPtr value);
    delegate int CreateTarget(IntPtr self, IntPtr hwnd, int topmost, out IntPtr result);
    delegate int CreateVisual(IntPtr self, out IntPtr result);
    delegate int CreateSurface(IntPtr self, int w, int h, int format, int alpha, out IntPtr result);
    delegate int StartDraw(IntPtr self, IntPtr rect, ref Guid iid, out IntPtr result, out Offset point);
    delegate void Upload(IntPtr self, IntPtr texture, uint subresource, ref Box destination,
        IntPtr data, int rowPitch, int depthPitch);

    static T Method<T>(IntPtr self, int index) where T : class {
        IntPtr address = Marshal.ReadIntPtr(Marshal.ReadIntPtr(self), index * IntPtr.Size);
        return (T)(object)Marshal.GetDelegateForFunctionPointer(address, typeof(T));
    }
    static void Check(int hr) {
        if (hr < 0) Marshal.ThrowExceptionForHR(hr, new IntPtr(-1));
    }
    static void Release(ref IntPtr value) {
        if (value == IntPtr.Zero) return;
        Marshal.Release(value);
        value = IntPtr.Zero;
    }

    IntPtr device, context, composition, target, visual, surface;
    int width, height;

    public LensComposition(IntPtr hwnd) {
        uint pid;
        if (GetWindowThreadProcessId(hwnd, out pid) == 0 || pid != GetCurrentProcessId())
            throw new ArgumentException("Expected a local overlay window.", "hwnd");
        IntPtr dxgi = IntPtr.Zero;
        try {
            // HARDWARE, BGRA_SUPPORT, D3D11_SDK_VERSION
            uint level;
            Check(D3D11CreateDevice(IntPtr.Zero, 1, IntPtr.Zero, 0x20, IntPtr.Zero, 0, 7,
                out device, out level, out context));
            Guid dxgiDevice = new Guid("54ec77fa-1377-44e6-8c32-88fd5f44c84c");
            Guid dcompDevice = new Guid("c37ea93a-e7aa-450d-b16f-9746cb0407f3");
            Check(Marshal.QueryInterface(device, ref dxgiDevice, out dxgi));
            Check(DCompositionCreateDevice(dxgi, ref dcompDevice, out composition));
            Check(Method<CreateTarget>(composition, 6)(composition, hwnd, 1, out target));
            Check(Method<CreateVisual>(composition, 7)(composition, out visual));
            Check(Method<BindMethod>(target, 3)(target, visual)); // SetRoot
        } catch {
            Dispose();
            throw;
        } finally { Release(ref dxgi); }
    }

    void Resize(int w, int h) {
        if (width == w && height == h) return;
        IntPtr next = IntPtr.Zero;
        try {
            // DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_ALPHA_MODE_PREMULTIPLIED
            Check(Method<CreateSurface>(composition, 8)(composition, w, h, 87, 1, out next));
            Check(Method<BindMethod>(visual, 15)(visual, next)); // SetContent
            Release(ref surface);
            surface = next;
            next = IntPtr.Zero;
            width = w;
            height = h;
        } finally { Release(ref next); }
    }

    public void Present(Bitmap bitmap) {
        if (composition == IntPtr.Zero) throw new ObjectDisposedException("LensComposition");
        if (bitmap == null) throw new ArgumentNullException("bitmap");
        Resize(bitmap.Width, bitmap.Height);
        Guid dxgiSurface = new Guid("cafcb56c-6ac3-4889-bf47-9e23bbd260ec");
        Guid texture2D = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
        Offset origin;
        IntPtr frame, texture = IntPtr.Zero;
        Check(Method<StartDraw>(surface, 3)(surface, IntPtr.Zero, ref dxgiSurface, out frame, out origin));
        int end;
        try {
            Check(Marshal.QueryInterface(frame, ref texture2D, out texture));
            // 即使全表面更新，BeginDraw 也可能给出位于共享纹理内部的非零偏移。
            Box box = new Box { Left = origin.X, Top = origin.Y, Right = origin.X + width,
                Bottom = origin.Y + height, Back = 1 };
            BitmapData data = bitmap.LockBits(new Rectangle(0, 0, width, height),
                ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
            try {
                if (data.Stride < width * 4) throw new ArgumentException("Invalid bitmap pitch.", "bitmap");
                Method<Upload>(context, 48)(context, texture, 0, ref box, data.Scan0, data.Stride, 0);
            } finally { bitmap.UnlockBits(data); }
        } finally {
            Release(ref texture);
            Release(ref frame);
            end = Method<ActionMethod>(surface, 4)(surface); // EndDraw
        }
        Check(end);
        Check(Method<ActionMethod>(device, 39)(device)); // GetDeviceRemovedReason
        Check(Method<ActionMethod>(composition, 3)(composition)); // Commit
    }

    public void Dispose() {
        Release(ref surface);
        Release(ref visual);
        Release(ref target);
        Release(ref composition);
        Release(ref context);
        Release(ref device);
    }
}
