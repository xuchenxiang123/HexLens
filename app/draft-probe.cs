using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// 字典采用客户端的完整中文名或称号。单字名须框到称号，不能拿一字残片猜英雄。
public sealed class LensDraftRules {
    private readonly Dictionary<string,int> names = new Dictionary<string,int>(StringComparer.Ordinal);
    private static string Key(string value) {
        if (String.IsNullOrWhiteSpace(value) || value.Length > 48) return "";
        var key = new StringBuilder();
        foreach (char c in value) {
            if (Char.IsWhiteSpace(c) || c == '·' || c == '•') continue;
            if (c < 0x4e00 || c > 0x9fff) return "";
            key.Append(c);
        }
        return key.Length < 2 ? "" : key.ToString();
    }
    private void Add(int id, string text) {
        string key = Key(text);
        if (key == "") return;
        int old;
        names[key] = names.TryGetValue(key, out old) && old != id ? 0 : id;
    }
    public void Register(int id, string name, string title) {
        if (id <= 0 || String.IsNullOrWhiteSpace(name) || String.IsNullOrWhiteSpace(title)) return;
        Add(id, name); Add(id, title); Add(id, title + name); Add(id, name + title);
    }
    public int Identify(string text) {
        int id;
        return names.TryGetValue(Key(text), out id) ? id : 0;
    }
    public static Rectangle Drag(Size bounds, Point a, Point b) {
        return Rectangle.Intersect(new Rectangle(Point.Empty, bounds), Rectangle.FromLTRB(
            Math.Min(a.X,b.X), Math.Min(a.Y,b.Y), Math.Max(a.X,b.X), Math.Max(a.Y,b.Y)));
    }
    public static bool Allowed(Size bounds, Rectangle roi) {
        return bounds.Width > 0 && bounds.Height > 0 && new Rectangle(Point.Empty,bounds).Contains(roi)
            && roi.Width >= 16 && roi.Height >= 10 && roi.Width <= 960 && roi.Height <= 220
            && roi.Width <= bounds.Width * .50 && roi.Height <= bounds.Height * .18
            && roi.Width * roi.Height <= bounds.Width * .06 * bounds.Height;
    }
}

// 仅在用户主动发起的一次框选期间显示控件。半透明窗不截取或复制背景。
internal sealed class LensDraftSelect : System.Windows.Forms.Form {
    private readonly LensDraftProbe target;
    private Point start;
    private bool dragging, invalid;
    public Rectangle Selection { get; private set; }
    public LensDraftSelect(LensDraftProbe client) {
        target = client;
        FormBorderStyle = System.Windows.Forms.FormBorderStyle.None;
        AutoScaleMode = System.Windows.Forms.AutoScaleMode.None;
        StartPosition = System.Windows.Forms.FormStartPosition.Manual;
        Bounds = client.Bounds;
        ShowInTaskbar = false;
        TopMost = true;
        DoubleBuffered = true;
        Cursor = System.Windows.Forms.Cursors.Cross;
        BackColor = Color.FromArgb(2,15,24);
        Opacity = .46;
        KeyPreview = true;
    }
    protected override void OnKeyDown(System.Windows.Forms.KeyEventArgs e) {
        if (e.KeyCode == System.Windows.Forms.Keys.Escape) Close();
        base.OnKeyDown(e);
    }
    protected override void OnMouseDown(System.Windows.Forms.MouseEventArgs e) {
        if (e.Button == System.Windows.Forms.MouseButtons.Right) { Close(); return; }
        if (e.Button != System.Windows.Forms.MouseButtons.Left) return;
        start = e.Location;
        dragging = Capture = true;
        invalid = false;
        Selection = Rectangle.Empty;
        Invalidate();
    }
    protected override void OnMouseMove(System.Windows.Forms.MouseEventArgs e) {
        if (!dragging) return;
        Selection = LensDraftRules.Drag(ClientSize,start,e.Location);
        Invalidate();
    }
    protected override void OnMouseUp(System.Windows.Forms.MouseEventArgs e) {
        if (!dragging || e.Button != System.Windows.Forms.MouseButtons.Left) return;
        dragging = Capture = false;
        Selection = LensDraftRules.Drag(ClientSize,start,e.Location);
        invalid = !LensDraftRules.Allowed(ClientSize,Selection);
        if (invalid) { Invalidate(); return; }
        if (target.Selecting(Handle) && Bounds == target.Bounds)
            DialogResult = System.Windows.Forms.DialogResult.OK;
        else Close();
    }
    protected override void OnPaint(System.Windows.Forms.PaintEventArgs e) {
        base.OnPaint(e);
        var g = e.Graphics;
        using (var pen = new Pen(invalid ? Color.Orange : Color.Cyan,3))
            if (Selection.Width > 0 && Selection.Height > 0) g.DrawRectangle(pen,Selection);
        string text = invalid ? "区域大小不合适，请只框一位英雄的全名或称号" :
            "海斗镜   拖框圈住英雄全名或称号   ·   Esc 或右键取消";
        using (var font = new Font("Microsoft YaHei UI",14,FontStyle.Bold)) {
            SizeF size = g.MeasureString(text,font);
            float y = dragging && start.Y < ClientSize.Height/2 ? ClientSize.Height-size.Height-26 : 22;
            g.DrawString(text,font,Brushes.White,Math.Max(6,(ClientSize.Width-size.Width)/2),y);
        }
    }
}

// 框选后只取同一前台窗口的局部客户区。大小、DPI、窗口身份改变时必须重新授权。
public sealed class LensDraftProbe {
    [StructLayout(LayoutKind.Sequential)] private struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr w, out int id);
    [DllImport("user32.dll")] private static extern bool GetClientRect(IntPtr w, out Rect rect);
    [DllImport("user32.dll")] private static extern bool ClientToScreen(IntPtr w, ref Point p);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr w);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr w);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr w, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr w);
    [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr w, IntPtr dc);
    [DllImport("gdi32.dll")] private static extern bool BitBlt(IntPtr dst, int x, int y, int width, int height,
        IntPtr src, int sx, int sy, uint rop);
    private IntPtr window;
    private int pid;
    private uint dpi;
    private Rectangle area;
    public Rectangle Bounds { get; private set; }
    public volatile bool Stopped;
    public void Start() {
        if (SetThreadDpiAwarenessContext(new IntPtr(-4)) == IntPtr.Zero &&
            SetThreadDpiAwarenessContext(new IntPtr(-3)) == IntPtr.Zero) throw new InvalidOperationException("dpi");
        // 管道 EOF 和明确的停止指令都意味着授权终止，宿主退出时不能独自存活。
        var reader = new Thread(delegate() {
            try { Console.In.ReadLine(); }
            catch (System.IO.IOException) { }
            finally { Stopped = true; }
        });
        reader.IsBackground = true;
        reader.Start();
    }
    private Rectangle Location() {
        Rect rect;
        Point origin = Point.Empty;
        if (!GetClientRect(window,out rect) || !ClientToScreen(window,ref origin)) return Rectangle.Empty;
        return new Rectangle(origin.X,origin.Y,rect.Right-rect.Left,rect.Bottom-rect.Top);
    }
    public bool Attach() {
        window = GetForegroundWindow();
        if (window == IntPtr.Zero || !IsWindowVisible(window) || IsIconic(window) ||
            GetWindowThreadProcessId(window,out pid) == 0) return false;
        try {
            using (var process = Process.GetProcessById(pid))
                if (!String.Equals(process.ProcessName,"LeagueClientUx",StringComparison.OrdinalIgnoreCase)) return false;
        } catch (ArgumentException) { return false; }
          catch (InvalidOperationException) { return false; }
          catch (System.ComponentModel.Win32Exception) { return false; }
        dpi = GetDpiForWindow(window);
        Bounds = Location();
        return dpi != 0 && Bounds.Width >= 320 && Bounds.Height >= 180 && GetForegroundWindow() == window;
    }
    private bool Same() {
        int actual;
        return !Stopped && IsWindowVisible(window) && !IsIconic(window) &&
            GetWindowThreadProcessId(window,out actual) != 0 && actual == pid &&
            GetDpiForWindow(window) == dpi;
    }
    public bool Selecting(IntPtr form) {
        IntPtr front = GetForegroundWindow();
        return (front == form || front == window) && Same() && Location() == Bounds;
    }
    public bool Select() {
        if (!Selecting(window)) return false;
        using (var form = new LensDraftSelect(this))
        using (var timer = new System.Windows.Forms.Timer()) {
            var elapsed = Stopwatch.StartNew();
            timer.Interval = 100;
            timer.Tick += delegate {
                if (elapsed.ElapsedMilliseconds > 30000 || !Selecting(form.Handle) || form.Bounds != Bounds)
                    form.Close();
            };
            timer.Start();
            if (form.ShowDialog() != System.Windows.Forms.DialogResult.OK) return false;
            area = form.Selection;
            return LensDraftRules.Allowed(Bounds.Size,area);
        }
    }
    public string State() {
        int owner;
        if (Stopped || GetWindowThreadProcessId(window,out owner) == 0 || owner != pid) return "changed";
        if (GetForegroundWindow() != window || IsIconic(window) || !IsWindowVisible(window)) return "paused";
        var now = Location();
        if (!Same() || now.Size != Bounds.Size || !LensDraftRules.Allowed(now.Size,area)) return "changed";
        Bounds = now;
        // 主窗或其他窗口盖住框选文字时先暂停。源 DC 始终限定为客户端本身。
        for (int y = 0; y <= 2; y++)
            for (int x = 0; x <= 2; x++) {
                var p = new Point(now.Left+area.Left+x*(area.Width-1)/2,now.Top+area.Top+y*(area.Height-1)/2);
                if (GetAncestor(WindowFromPoint(p),2) != window) return "covered";
            }
        return "ready";
    }
    public Bitmap Capture(int maximum) {
        if (State() != "ready") return null;
        var before = Bounds;
        using (var source = new Bitmap(area.Width,area.Height,PixelFormat.Format32bppRgb)) {
            using (var g = Graphics.FromImage(source)) {
                var dc = GetDC(window);
                if (dc == IntPtr.Zero) throw new InvalidOperationException("dc");
                try {
                    var dest = g.GetHdc();
                    try {
                        if (!BitBlt(dest,0,0,area.Width,area.Height,dc,area.Left,area.Top,0x00CC0020))
                            throw new InvalidOperationException("blit");
                    } finally { g.ReleaseHdc(dest); }
                } finally { ReleaseDC(window,dc); }
            }
            if (State() != "ready" || before != Bounds) return null;
            double scale = Math.Min(Math.Min(3.0,Math.Max(1.0,84.0/area.Height)),(double)maximum/Math.Max(area.Width,area.Height));
            var scaled = new Bitmap((int)(area.Width*scale),(int)(area.Height*scale),PixelFormat.Format32bppRgb);
            try {
                using (var g = Graphics.FromImage(scaled)) {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.DrawImage(source,new Rectangle(Point.Empty,scaled.Size));
                }
                return scaled;
            } catch { scaled.Dispose(); throw; }
        }
    }
}
