using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// 独立的无焦点提示层。仅接收主进程已核对的文字、等级和相对卡位，不接收截图或指令。
public sealed class LensRibbon : NativeWindow, IDisposable {
    public sealed class Card {
        public double x {get;set;}
        public string name {get;set;}
        public string note {get;set;}
        public string why {get;set;}
        public string value {get;set;}
        public string rarity {get;set;}
        public bool low {get;set;}
        public bool focus {get;set;}
        public bool caution {get;set;}
    }
    public sealed class View {
        public int pid {get;set;}
        public int revision {get;set;}
        public bool exclusive {get;set;}
        public int x {get;set;}
        public int y {get;set;}
        public int w {get;set;}
        public int h {get;set;}
        public string status {get;set;}
        public string gear {get;set;}
        public string counter {get;set;}
        public string notice {get;set;}
        public string scene {get;set;}
        public string tag {get;set;}
        public string show {get;set;}
        public string brief {get;set;}
        public string[] supplement {get;set;}
        public Card[] cards {get;set;}
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Box { public int l,t,r,b; }
    [StructLayout(LayoutKind.Sequential,Pack=1)]
    struct Blend { public byte op, flags, alpha, format; }
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h,ref Point p);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h,out Box r);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int ht,uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetTopWindow(IntPtr parent);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h,int command);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h,int index);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int cmd);
    [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr h,IntPtr dst,ref Point pos,ref Size size,
        IntPtr dc,ref Point src,int key,ref Blend blend,int flags);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc,IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    readonly Stopwatch clock=Stopwatch.StartNew();
    readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=32768,RecursionLimit=6};
    volatile bool done;
    string next,previous;
    View current;
    long refreshed,raised,nextCheck;
    static readonly bool trace=Environment.GetEnvironmentVariable("HEXLENS_TEST_DISPLAY")=="1";
    void Trace(string action) {
        if(trace)Console.Error.WriteLine("display "+clock.ElapsedMilliseconds+" "+action+
            " layered="+layered+" above="+AboveGame()+" misses="+misses+" hits="+hits);
    }
    // 全屏与桌面合成可以同时出现。只比较窗口次序，不改变游戏窗口或焦点。
    bool AboveGame() {
        if(Handle==IntPtr.Zero||!IsWindowVisible(Handle)||(GetWindowLongW(Handle,-20)&8)==0)return false;
        IntPtr game=GetForegroundWindow();
        IntPtr w=GetTopWindow(IntPtr.Zero);
        for(int i=0;w!=IntPtr.Zero&&i<128;i++,w=GetWindow(w,2)){
            if(w==Handle)return true;
            if(w==game)return false;
        }
        return true; // 枚举过程中层级发生变化，交由画面复核。
    }
    void Raise() {
        // HWND_TOPMOST 加入置顶组，HWND_TOP 在该组内前移。全程 NOACTIVATE。
        if(!SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x253)||
           !SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,0x213))
            throw new InvalidOperationException("zorder");
        raised=clock.ElapsedMilliseconds;
    }
    static bool Changed(View a,View b) {
        if(a==null||a.pid!=b.pid||a.x!=b.x||a.y!=b.y||a.w!=b.w||a.h!=b.h||
           a.exclusive!=b.exclusive||a.cards.Length!=b.cards.Length)return true;
        if(a.cards.Length==0)return Tag(a)!=Tag(b);
        for(int i=0;i<a.cards.Length;i++){
            Card c=a.cards[i],d=b.cards[i];
            if(c.name!=d.name||c.value!=d.value||Math.Abs(c.x-d.x)*b.w>1)return true;
        }
        return false;
    }
    bool layered;
    LensComposition gpu;
    LensDxgi monitor;
    long checkAt;
    int tries,hits,misses;
    Rectangle patch;
    Point sampledAt;
    Color[] expected;
    static float Scale(View v) {
        // 最小窗口也保留识别区域上方的安全边距。
        float available=(float)Math.Floor(v.h*.21)-2;
        return Math.Min(available/114f,Math.Min(2.5f,Math.Max(.72f,Math.Min(v.h/1000f,v.w/1330f))));
    }
    static void PlanCheck(Bitmap bm,View v,int y,Point marker,out Rectangle region,out Color[] samples) {
        // 核对自己绘制的编号或品牌文字，不检查用户输入或读取其他窗口文本。
        float scale=Scale(v);
        int left=bm.Width, right=0, top=bm.Height, bottom=0;
        int step=scale<1?1:2;
        for(int j=marker.Y;j<Math.Min(marker.Y+(int)(27*scale),bm.Height);j+=step){
            for(int i=marker.X;i<Math.Min(bm.Width,marker.X+(v.cards.Length>0?24:56)*scale);i+=step){
                Color c=bm.GetPixel(i,j);
                if(c.A>210&&c.G>185&&c.G-c.R>68&&c.B>150){
                    left=Math.Min(i,left); right=Math.Max(i,right);
                    top=Math.Min(j,top); bottom=Math.Max(j,bottom);
                }
            }
        }
        if(right<=left||bottom<=top){region=Rectangle.Empty;samples=null;return;}
        int w=Math.Min(85,right-left+1),h=Math.Min(68,bottom-top+1);
        region=new Rectangle(v.x+left,y+top,w,h);samples=new Color[w*h];
        for(int j=0;j<h;j++)for(int i=0;i<w;i++)samples[j*w+i]=bm.GetPixel(left+i,top+j);
    }
    void EndCheck(){
        if(monitor!=null){monitor.Dispose();monitor=null;}
        expected=null;
    }
    // 回读有延迟。显式带上画面编号，主进程才能拒收换牌前的结果。
    void Report(string state){
        if(current!=null)Console.WriteLine(state+":"+current.revision);
    }
    void Verify(){
        if(expected==null||clock.ElapsedMilliseconds<checkAt)return;
        checkAt=clock.ElapsedMilliseconds+240;
        tries++;
        bool ok=false;
        try{
            if(monitor==null)monitor=new LensDxgi();
            using(var b=new Bitmap(patch.Width,patch.Height,PixelFormat.Format32bppRgb)){
                using(Graphics g=Graphics.FromImage(b)){
                    IntPtr dc=g.GetHdc();
                    try{ok=SameGame(current)&&monitor.Capture(dc,patch.X,patch.Y,b.Width,b.Height,b.Width,b.Height);}
                    finally{g.ReleaseHdc(dc);}
                }
                if(ok&&SameGame(current)){
                    int n=0,good=0;
                    for(int j=0;j<b.Height;j++)for(int i=0;i<b.Width;i++){
                        Color p=expected[j*b.Width+i];
                        if(p.G-p.R<50||p.A<210||p.G<150)continue;
                        Color q=b.GetPixel(i,j);
                        n++;
                        if(Math.Abs(p.R-q.R)+Math.Abs(p.G-q.G)+Math.Abs(p.B-q.B)<80)good++;
                    }
                    if(n>=6){if(good>=n*.60)hits++;else misses++;}
                }
            }
        }catch{EndCheck();nextCheck=clock.ElapsedMilliseconds+1800;Report("unknown");return;}
        Trace("sample");
        if(hits>=2||misses>=3||tries>=7){
            EndCheck();
            if(misses>=3&&!layered){
                Release();layered=true;verifyNext=true;
                DrawWindow(current);return;
            }
            nextCheck=clock.ElapsedMilliseconds+(hits>=2?4200:1800);
            Report(hits>=2?"readback":misses>=3?"missing":"unknown");
        }
    }
    static readonly Color Mint=Color.FromArgb(100,244,226);
    static readonly Color Ivory=Color.FromArgb(248,235,207);
    static readonly Color Mist=Color.FromArgb(226,234,242);
    static readonly Color Blue=Color.FromArgb(177,200,222);
    static readonly Color Amber=Color.FromArgb(255,207,128);
    static readonly Color Gold=Color.FromArgb(217,181,116);
    static readonly Color Ink=Color.FromArgb(2,11,19);
    static Color Grade(string s) {
        switch(s) {
            case "S": return Color.FromArgb(255,211,98);
            case "A": return Color.FromArgb(204,170,255);
            case "B": return Color.FromArgb(107,191,255);
            case "C": return Color.FromArgb(181,198,220);
            case "D": return Color.FromArgb(255,138,132);
            default: return Color.FromArgb(168,181,197);
        }
    }
    static string Pair(string a,string b) {
        if(String.IsNullOrEmpty(a))return b;
        return String.IsNullOrEmpty(b)?a:a+"　·　"+b;
    }
    static float Measure(Graphics g,string text,float pixels,bool bold=false) {
        if(String.IsNullOrEmpty(text))return 0;
        using(var font=new Font("Microsoft YaHei UI",pixels,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel))
            return g.MeasureString(text,font).Width;
    }
    static void Label(Graphics g,string text,float pixels,Color color,float x,float y,float w,float h,
            bool bold=false,StringAlignment align=StringAlignment.Near,float minSize=0,string family="Microsoft YaHei UI") {
        if(String.IsNullOrEmpty(text)||w<1)return;
        if(minSize>0){
            float measured=Measure(g,text,pixels,bold);
            if(measured>w)pixels=Math.Max(minSize,pixels*(w-2)/measured);
        }
        using(var font=new Font(family,pixels,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel))
        using(var ink=new SolidBrush(color))
        using(var fmt=new StringFormat(StringFormatFlags.NoWrap)) {
            fmt.Alignment=align;
            fmt.LineAlignment=StringAlignment.Center;
            fmt.Trimming=StringTrimming.EllipsisCharacter;
            g.DrawString(text,font,ink,new RectangleF(x,y,w,h),fmt);
        }
    }
    static GraphicsPath Cut(float x,float y,float w,float h,float cut) {
        var p=new GraphicsPath();
        p.AddPolygon(new []{
            new PointF(x+cut,y),new PointF(x+w-cut,y),new PointF(x+w,y+cut),new PointF(x+w,y+h-cut),
            new PointF(x+w-cut,y+h),new PointF(x+cut,y+h),new PointF(x,y+h-cut),new PointF(x,y+cut)
        });
        return p;
    }
    static void Panel(Graphics g,float x,float y,float w,float h,float cut) {
        using(var p=Cut(x,y,w,h,cut))
        using(var bg=new LinearGradientBrush(new RectangleF(x,y,w,h),Color.FromArgb(248,10,27,42),Color.FromArgb(247,Ink),15f))
        using(var pen=new Pen(Color.FromArgb(204,Gold),1)){
            g.FillPath(bg,p);g.DrawPath(pen,p);
        }
    }
    static LinearGradientBrush Metal(RectangleF box,string rarity) {
        Color[] stops;
        switch(rarity){
            case "prismatic":
                stops=new []{Color.FromArgb(128,230,248),Color.FromArgb(198,172,255),
                             Color.FromArgb(254,225,255),Color.FromArgb(114,218,230)};
                break;
            case "gold":
                stops=new []{Color.FromArgb(198,150,84),Color.FromArgb(255,227,162),
                             Color.FromArgb(198,150,84),Color.FromArgb(255,227,162)};
                break;
            case "silver":
                stops=new []{Color.FromArgb(130,150,172),Color.FromArgb(223,237,255),
                             Color.FromArgb(130,150,172),Color.FromArgb(223,237,255)};
                break;
            default:
                stops=new []{Color.FromArgb(109,79,51),Color.FromArgb(163,128,87),
                             Color.FromArgb(119,85,57),Color.FromArgb(152,116,72)};
                break;
        }
        var brush=new LinearGradientBrush(box,stops[0],stops[3],32f);
        brush.InterpolationColors=new ColorBlend{Colors=stops,Positions=new []{0f,.32f,.66f,1f}};
        return brush;
    }
    static void Diamond(Graphics g,float x,float y,float r,Color color) {
        using(var brush=new SolidBrush(color))g.FillPolygon(brush,new []{
            new PointF(x,y-r),new PointF(x+r,y),new PointF(x,y+r),new PointF(x-r,y)});
    }
    static void Frame(Graphics g,float x,float w,Card card) {
        var bounds=new RectangleF(x,2,w,82);
        using(var outer=Cut(x,2,w,82,10))
        using(var inner=Cut(x+3,5,w-6,76,8))
        using(var metal=Metal(bounds,card.rarity))
        using(var baseInk=new LinearGradientBrush(bounds,Color.FromArgb(250,10,27,42),Color.FromArgb(248,Ink),18f))
        using(var rim=new Pen(metal,1.5f))
        using(var fine=new Pen(metal,.9f))
        using(var shadow=new Pen(Color.FromArgb(102,Ink),1)){
            g.FillPath(baseInk,outer);
            g.DrawPath(fine,inner);
            if(!card.focus)g.DrawPath(shadow,inner);
            if(card.focus){
                // 外圈指示流派，内圈和切角仍显示强化品质。
                using(var light=new LinearGradientBrush(bounds,Color.FromArgb(33,Mint),Color.FromArgb(0,Mint),65f))
                using(var edge=new Pen(Mint,2)){
                    g.FillPath(light,inner);
                    g.DrawPath(edge,outer);
                }
                g.DrawLines(rim,new []{new PointF(x+3,22),new PointF(x+3,13),new PointF(x+11,5),new PointF(x+23,5)});
                g.DrawLines(rim,new []{new PointF(x+w-23,81),new PointF(x+w-11,81),new PointF(x+w-3,73),new PointF(x+w-3,64)});
            }else g.DrawPath(rim,outer);
            float mid=x+w*.5f;
            g.DrawLine(fine,mid-17,81,mid+17,81);
            Diamond(g,mid,80,4.4f,Ink);
            Diamond(g,mid,80,3,card.focus?Mint:Gold);
        }
    }
    static GraphicsPath Shield(float cx,float cy,float halfW,float halfH) {
        var p=new GraphicsPath();
        p.AddPolygon(new []{
            new PointF(cx,cy-halfH),new PointF(cx+halfW,cy-halfH*.55f),new PointF(cx+halfW,cy+halfH*.55f),
            new PointF(cx,cy+halfH),new PointF(cx-halfW,cy+halfH*.55f),new PointF(cx-halfW,cy-halfH*.55f)
        });
        return p;
    }
    // 返回徽章左边界，让文字与回读检查都能按实际卡宽避让。
    static float Badge(Graphics g,string grade,float right,float w) {
        bool small=w<220, medium=w<275;
        float cx=right-(small?23:medium?29:37),cy=small?20:43;
        float dx=small?13:medium?20:25,dy=small?14:medium?24:30;
        float size=small?16:medium?22:26;
        Color accent=Grade(grade);
        using(var outer=Shield(cx,cy,dx,dy))
        using(var inner=Shield(cx,cy,dx-3,dy-3.5f))
        using(var fill=new LinearGradientBrush(outer.GetBounds(),Color.FromArgb(22,43,59),Ink,90f))
        using(var metal=Metal(outer.GetBounds(),"gold"))
        using(var rim=new Pen(metal,small?1:1.6f))
        using(var stroke=new Pen(Color.FromArgb(156,Gold),.8f)){
            g.FillPath(fill,outer);
            g.DrawPath(rim,outer);
            if(!small){
                using(var glow=new PathGradientBrush(inner)){
                    glow.CenterColor=Color.FromArgb(65,accent);
                    glow.SurroundColors=new []{Color.FromArgb(0,accent)};
                    g.FillPath(glow,inner);
                }
                g.DrawPath(stroke,inner);
                Diamond(g,cx,cy-dy+7,1.6f,Gold);
                Diamond(g,cx,cy+dy-7,1.6f,Gold);
            }
            Label(g,grade,size,accent,cx-dx,cy-dy,2*dx,2*dy,true,StringAlignment.Center,0,"Georgia");
        }
        return cx-dx;
    }
    static bool Supplement(View v){return v.supplement!=null&&v.supplement.Length>0;}
    static string Tag(View v){return Supplement(v)?"补记":String.IsNullOrEmpty(v.tag)?"海斗镜":v.tag;}
    public static Bitmap Draw(View v,out int top) {
        Point marker;
        return Draw(v,out top,out marker);
    }
    static Bitmap Draw(View v,out int top,out Point marker) {
        marker=Point.Empty;
        bool cards=v.cards.Length>=3;
        float scale=Scale(v);
        bool idle=v.scene=="idle"&&!Supplement(v);
        string title=String.IsNullOrEmpty(v.notice)?v.status:v.notice;
        string detail=idle?null:v.gear, counter=idle?null:v.counter;
        if(!cards&&Supplement(v)){
            title="未确认选择 · Ctrl + Alt + 数字补记";
            detail=counter="";
            for(int i=0;i<v.supplement.Length;i++){
                string name=(i+1)+" "+v.supplement[i];
                if(v.supplement.Length==4&&i>=2)counter=Pair(counter,name);
                else detail=Pair(detail,name);
            }
        }
        if(String.IsNullOrEmpty(detail)){detail=counter;counter=null;}
        int lines=String.IsNullOrEmpty(detail)?1:String.IsNullOrEmpty(counter)?2:3;
        float logicalHeight=cards?114:38+(lines-1)*23;
        int height=(int)Math.Ceiling(logicalHeight*scale);
        top=v.y+Math.Max(0,(int)Math.Floor(v.h*(cards?.21:.17))-height-2);
        var bm=new Bitmap(v.w,height,PixelFormat.Format32bppPArgb);
        using(Graphics g=Graphics.FromImage(bm)){
            g.Clear(Color.Transparent);
            g.ScaleTransform(scale,scale);
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
            float width=v.w/scale;
            if(cards){
                // 局部识别偏差可能使相邻两列比平均列距更近。
                float pitch=width;
                for(int k=1;k<v.cards.Length;k++)
                    pitch=Math.Min(pitch,(float)(v.cards[k].x-v.cards[k-1].x)*width);
                float w=Math.Max(88,Math.Min(316,pitch*.94f));
                int i=0;
                foreach(var card in v.cards){
                    float x=Math.Max(2,Math.Min(width-w-2,(float)card.x*width-w/2));
                    float pad=w<220?8:w<275?10:13;
                    if(i==0)marker=new Point((int)((x+pad)*scale),(int)(5*scale));
                    Color note=card.caution||card.low?Amber:card.focus?Mint:Blue;
                    Frame(g,x,w,card);
                    float right=x+w-pad;
                    if(!String.IsNullOrEmpty(card.value))right=Badge(g,card.value,x+w,w)-5;
                    float textWidth=(w<220?x+w-pad:right)-x-pad;
                    Label(g,(++i).ToString("D2"),14,Mint,x+pad,6,25,25,true);
                    using(var rule=new Pen(Color.FromArgb(170,Gold)))g.DrawLine(rule,x+pad+24,12,x+pad+24,26);
                    Label(g,card.name,17,Ivory,x+pad+29,6,right-x-pad-29,26,true,StringAlignment.Near,12);
                    Label(g,card.why,15,Mist,x+pad,31,textWidth,23,minSize:11.5f);
                    if(!String.IsNullOrEmpty(card.note))Diamond(g,x+pad+5,66,3,Gold);
                    Label(g,card.note,14,note,x+pad+13,55,textWidth-13,22,card.focus||card.caution,minSize:11.5f);
                }
                string footer=Pair(v.show,v.brief);
                if(!String.IsNullOrEmpty(footer)){
                    float fw=Math.Min(width-12,Measure(g,footer,13)+24);
                    Panel(g,(width-fw)/2,89,fw,22,5);
                    Label(g,footer,13,Ivory,(width-fw)/2+8,89,fw-16,22,false,StringAlignment.Center,11);
                }
            }else{
                string tag=Tag(v);
                float size=idle?14:16;
                float offset=Measure(g,tag,14,true)+30;
                float content=Math.Max(Measure(g,title,size,true),Math.Max(Measure(g,detail,15),Measure(g,counter,14)));
                float w=Math.Min(width-18,Math.Min(idle?520:820,offset+Math.Max(48,content)+16));
                float x=width-w-8;
                Panel(g,x,2,w,logicalHeight-4,8);
                marker=new Point((int)((x+10)*scale),(int)(6*scale));
                Label(g,tag,14,Mint,x+10,6,offset-26,25,true);
                using(var rule=new Pen(Color.FromArgb(170,Gold)))
                    g.DrawLine(rule,x+offset-9,11,x+offset-9,27);
                Label(g,title,size,Ivory,x+offset,6,w-offset-10,25,true,minSize:12);
                Label(g,detail,15,Mist,x+offset,30,w-offset-10,23,minSize:12);
                Label(g,counter,14,Blue,x+offset,53,w-offset-10,23,minSize:12);
            }
        }
        return bm;
    }
    protected override void WndProc(ref Message m) {
        if(m.Msg==0x84){m.Result=new IntPtr(-1);return;} // HTTRANSPARENT
        if(m.Msg==0x21){m.Result=new IntPtr(3);return;} // MA_NOACTIVATE
        if(m.Msg==0x14){m.Result=new IntPtr(1);return;}
        base.WndProc(ref m);
    }
    void Open(){
        // 无任务栏图标，无焦点。只置顶本进程的提示，不操作游戏窗口。
        CreateHandle(new CreateParams {Caption="HexLens 0.7",Style=unchecked((int)0x80000000),
            ExStyle=0x080800a8|(layered?0:0x200000)});
        if(!layered)gpu=new LensComposition(Handle);
    }
    void Release(){
        EndCheck();
        if(Handle!=IntPtr.Zero)ShowWindow(Handle,0);
        if(gpu!=null){gpu.Dispose();gpu=null;}
        if(Handle!=IntPtr.Zero)DestroyHandle();
    }
    bool SameGame(View v) {
        IntPtr hwnd=GetForegroundWindow();
        uint pid;
        Box box;
        Point origin=new Point();
        return hwnd!=IntPtr.Zero&&GetWindowThreadProcessId(hwnd,out pid)!=0&&pid==v.pid&&
            GetClientRect(hwnd,out box)&&ClientToScreen(hwnd,ref origin)&&origin.X==v.x&&origin.Y==v.y&&
            box.r==v.w&&box.b==v.h&&GetForegroundWindow()==hwnd;
    }
    void Layer(Bitmap image,Point pos) {
        IntPtr dc=CreateCompatibleDC(IntPtr.Zero),bmp=IntPtr.Zero,old=IntPtr.Zero;
        try {
            bmp=image.GetHbitmap(Color.FromArgb(0));
            old=SelectObject(dc,bmp);
            var origin=new Point();var size=image.Size;
            var b=new Blend {alpha=255,format=1};
            if(!UpdateLayeredWindow(Handle,IntPtr.Zero,ref pos,ref size,dc,ref origin,0,ref b,2))
                throw new InvalidOperationException("layered");
        } finally{
            if(old!=IntPtr.Zero)SelectObject(dc,old);
            if(bmp!=IntPtr.Zero)DeleteObject(bmp);
            if(dc!=IntPtr.Zero)DeleteDC(dc);
        }
    }
    void DrawWindow(View v) {
        int y;
        Point marker;
        using(var bm=Draw(v,out y,out marker)){
            for(;;){
                try {
                    if(Handle==IntPtr.Zero)Open();
                    if(layered)Layer(bm,new Point(v.x,y));
                    else gpu.Present(bm);
                    if(!SameGame(v)){CloseView();return;}
                    if(!SetWindowPos(Handle,new IntPtr(-1),v.x,y,v.w,bm.Height,0x250))
                        throw new InvalidOperationException("position");
                    int x=v.cards.Length==0?v.w-60:(int)(v.w*v.cards[0].x);
                    if(WindowFromPoint(new Point(v.x+x,y+bm.Height/3))==Handle)
                        throw new InvalidOperationException("hit test");
                    Raise();
                    Trace("draw");
                    Report(layered?"layered":"dcomp");
                    // 检查期间若装备或补记改变状态条宽度，必须改用新坐标重新采样。
                    if(verifyNext||(expected!=null&&marker!=sampledAt)){
                        sampledAt=marker;
                        verifyNext=false;
                        EndCheck();tries=hits=misses=0;
                        PlanCheck(bm,v,y,marker,out patch,out expected);
                        checkAt=raised+150;
                        nextCheck=raised+2200;
                        Report(expected==null?"unknown":"checking");
                    }
                    return;
                }catch{
                    Release();
                    if(layered)throw;
                    layered=true;verifyNext=true;
                }
            }
        }
    }
    bool verifyNext=true;
    void CloseView(){
        EndCheck();verifyNext=true;
        previous=null;current=null;
        if(Handle!=IntPtr.Zero)ShowWindow(Handle,0);
    }
    void Read(){
        try{
            using(var input=new StreamReader(Console.OpenStandardInput(),new UTF8Encoding(false))){
                string s;
                while((s=input.ReadLine())!=null&&s.Length<=32768)Interlocked.Exchange(ref next,s);
            }
        }catch(IOException){}finally{done=true;}
    }
    void Tick(object sender,EventArgs e){
        try{
            if(done){CloseView();Application.ExitThread();return;}
            string line=Interlocked.Exchange(ref next,null);
            if(line!=null){
                refreshed=clock.ElapsedMilliseconds;
                if(line=="hide"){CloseView();return;}
                if(line!=previous){
                    View v=json.Deserialize<View>(line);
                    if(v==null||v.pid<=0||v.w<640||v.h<360||v.w>12000||v.h>5000||v.cards==null||
                      (v.cards.Length!=0&&v.cards.Length!=3&&v.cards.Length!=4))throw new InvalidDataException();
                    if(!SameGame(v)){CloseView();return;}
                    if(current!=null&&current.exclusive!=v.exclusive&&layered){Release();layered=false;}
                    if(Changed(current,v)||current.revision!=v.revision)verifyNext=true;
                    previous=line;current=v;
                    DrawWindow(v);
                }
            }
            if(current!=null){
                if(clock.ElapsedMilliseconds-refreshed>7500||!SameGame(current)){CloseView();return;}
                long now=clock.ElapsedMilliseconds;
                if(now-raised>=160&&!AboveGame()){
                    Trace("lost order");
                    Raise();
                    if(expected==null)nextCheck=now;
                }
                if(expected==null&&now>=nextCheck){
                    verifyNext=true;
                    DrawWindow(current);
                }
                if(current!=null)Verify();
            }
        }catch{CloseView();Console.WriteLine("failed");Application.ExitThread();}
    }
    public void Dispose(){Release();}
    public static void Run(){
        if(SetThreadDpiAwarenessContext(new IntPtr(-4))==IntPtr.Zero&&
           SetThreadDpiAwarenessContext(new IntPtr(-3))==IntPtr.Zero)
            throw new InvalidOperationException("DPI");
        Console.OutputEncoding=new UTF8Encoding(false);
        using(var view=new LensRibbon())
        using(var tick=new System.Windows.Forms.Timer()){
            tick.Interval=32;
            tick.Tick+=view.Tick;
            new Thread(view.Read){IsBackground=true}.Start();
            tick.Start();
            Console.WriteLine("ready");
            Application.Run();
        }
    }
}
