using System;
using System.Runtime.InteropServices;

// 仅读取识别器已经锁定的游戏区域。位置以 1440 高度为基准，由计分板两条竖边校正。
public sealed class LensBoard {
    public int Row = -1;
    public string[] Icons;

    static int Pixel(IntPtr p, int stride, int w, int h, int x, int y) {
        if ((uint)x >= w || (uint)y >= h) return 0;
        return Marshal.ReadInt32(p, y * stride + x * 4);
    }

    static bool Rail(IntPtr p, int stride, int w, int h, int x) {
        int misses = 0;
        for (int j = 0; j < 20; j++) {
            int v = Pixel(p, stride, w, h, x, (5+j)*h/26);
            int r = (v>>16)&255, g = (v>>8)&255, b = v&255;
            if ((g<50 || g>180 || r<g-15 || r<=b+18) && ++misses>4) return false;
        }
        return true;
    }

    // 其他玩家在上方按钮显示细感叹号。仅本人显示有左右支架和底座的麦克风。
    static bool Microphone(IntPtr p, int stride, int w, int h, double x, double y, double scale) {
        int gold=0, blue=0, left=0, right=0, stem=0, baseLine=0, corners=0;
        for(int j=-10;j<=10;j++) for(int i=-10;i<=10;i++) {
            int v=Pixel(p,stride,w,h,(int)(x+i*scale),(int)(y+j*scale));
            int r=(v>>16)&255, g=(v>>8)&255;
            if(g-r>15 && g<75)blue++;
            if(r<=87 || g<=81)continue;
            gold++;
            if(j>=-2 && j<=5) {
                if(i>=4 && i<=8)right++;
                if(i<=-4 && i>=-8)left++;
            }
            if(j<=0 && j>=-7 && Math.Abs(i)<=2)stem++;
            if(j>=4 && j<=8 && Math.Abs(i)<=4)baseLine++;
            if(j<=-4 && Math.Abs(i)>=5)corners++;
        }
        return blue>=185 && gold>=70 && gold<=178 && left>=5 && right>=5 &&
               stem>=20 && baseLine>=6 && corners<10;
    }

    static string Tile(IntPtr p, int stride, int w, int h, double x, double y, double scale) {
        byte[] rgb=new byte[3072];
        for(int j=0;j<1024;j++) {
            int v=Pixel(p,stride,w,h,(int)(x+(j%32-15.5)*scale),(int)(y+(j/32-15.5)*scale));
            rgb[3*j]=(byte)(v>>16);
            rgb[3*j+1]=(byte)(v>>8);
            rgb[3*j+2]=(byte)v;
        }
        return Convert.ToBase64String(rgb);
    }

    public bool Read(IntPtr p, int stride, int w, int h, int H, int BW, int top) {
        Row=-1;
        Icons=null;
        if (p==IntPtr.Zero || w<320 || h<120 || H<=0 || BW<=0 || stride<w*4) return false;
        double normal=w*(double)H/(BW*1440.0);
        int first=-1, last=-1;
        for(int d=(int)(580*normal);d<Math.Min(w/2,885*normal);d++) {
            if(!Rail(p,stride,w,h,w/2+d) || !Rail(p,stride,w,h,w/2-1-d))continue;
            if(first<0)first=d;
            if(d-first>7*normal)return false;
            last=d;
        }
        if(first<0)return false;
        double scale=(first+last+1)/1539.0;
        double y0=(649-top*1440.0/H)*normal-202*scale;
        int row=-1;
        for(int i=0;i<10;i++) {
            double x=w*.5+(i<5 ? -735.5 : 735.5)*scale;
            double y=y0+(i%5)*101*scale;
            if(!Microphone(p,stride,w,h,x,y,scale))continue;
            if(row>=0)return false;
            row=i;
        }
        if(row<0)return false;
        Row=row;
        Icons=new string[5];
        for(int j=0;j<Icons.Length;j++) {
            double dx=row<5 ? -879.5+j%3*38.2 : 800.5+j%3*38.5;
            double dy=(row%5)*101-4.5+(j>=3 ? 42.5 : 0);
            Icons[j]=Tile(p,stride,w,h,w*.5+dx*scale,y0+dy*scale,scale);
        }
        return true;
    }
}
