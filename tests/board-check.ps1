# 只合成记分板裁剪区的像素。不创建窗口，不采集桌面，不读取游戏或用户输入。
$ErrorActionPreference='Stop'
$file=Join-Path (Split-Path -Parent $PSScriptRoot) 'app/board.cs'
Add-Type -TypeDefinition ([IO.File]::ReadAllText($file))
Add-Type -TypeDefinition @'
public static class BoardFixture {
    // 2560×1440 客户区中，从 (121,302) 开始的 2318×604 画面。
    const int Width=2318, Height=604, Gold=0x907441, Ink=0xd2c395;
    static void Box(int[] pixels, double x, double y, int w, int h, int rgb) {
        int left=(int)System.Math.Floor(x-w*.5+.5)-121;
        int top=(int)System.Math.Floor(y-h*.5+.5)-302;
        for(int dy=0;dy<h;dy++) for(int dx=0;dx<w;dx++)
            pixels[(top+dy)*Width+left+dx]=rgb;
    }
    public static int[] Pixels(int w,int h,int pitch,int people,int mics,int rails) {
        int[] image=new int[Width*Height];
        if((rails&1)!=0) Box(image,1280-769.5,650,4,501,Gold);
        if((rails&2)!=0) Box(image,1280+769.5,650,4,501,Gold);
        for(int row=0;row<10;row++) {
            if((people&(1<<row))==0) continue;
            int i=row%5;
            double x=1280+(row<5?-735.5:735.5);
            int y=447+101*i;
            Box(image,x,y,21,21,0x042331);
            if((mics&(1<<row))!=0) {
                Box(image,x,y-3,5,9,Ink);
                Box(image,x-5.5,y+1.5,2,6,Ink);
                Box(image,x+5.5,y+1.5,2,6,Ink);
                Box(image,x,y+4.5,9,2,Ink);
                Box(image,x,y+6.5,3,2,Ink);
            } else {
                Box(image,x,y,3,13,Ink);
            }
            // R/B 区分图标，G 区分玩家。读到另一行、交换通道或次序都会失败。
            for(int j=0;j<5;j++) {
                double cx=1280+(row<5?-879.5+38.2*(j%3):800.5+38.5*(j%3));
                double cy=443+101*i+(j>=3?42.5:0);
                Box(image,cx,cy,30,30,((35+j*41)<<16)|((37+row*17)<<8)|(213-j*19));
            }
        }
        if(w==Width && h==Height && pitch==w) return image;
        int[] scaled=new int[pitch*h];
        for(int y=0;y<h;y++) for(int x=0;x<w;x++)
            scaled[y*pitch+x]=image[((2*y+1)*Height/(2*h))*Width+(2*x+1)*Width/(2*w)];
        return scaled;
    }
}
'@

$board=[LensBoard]::new()
function Test-BoardFrame([string]$name,[int]$expected,[int]$mics,[int]$people=1023,[int]$rails=3,
                         [int]$width=2318,[int]$height=604,[int]$padding=0,[int]$clientHeight=1440) {
    $pitch=$width+$padding
    $pixels=[BoardFixture]::Pixels($width,$height,$pitch,$people,$mics,$rails)
    [Runtime.InteropServices.Marshal]::Copy($pixels,0,$memory,$pixels.Length)
    $bandWidth=[int][Math]::Floor($clientHeight*1.61)
    $top=[int][Math]::Floor($clientHeight*0.21)
    $found=$board.Read($memory,4*$pitch,$width,$height,$clientHeight,$bandWidth,$top)
    if ($found -ne ($expected -ge 0)) { throw "$name unexpected presence=$found row=$($board.Row)" }
    if (-not $found) {
        if ($board.Row -ne -1 -or $board.Icons.Length) { throw "$name retained a previous player" }
        return
    }
    if ($board.Row -ne $expected) { throw "$name expected row=$expected got=$($board.Row)" }
    if ($board.Icons.Length -ne 5) { throw "$name missing icon slots" }
    for ($j=0;$j -lt 5;$j++) {
        $rgb=[Convert]::FromBase64String($board.Icons[$j])
        if ($rgb.Length -ne 3072) { throw "$name wrong RGB dimensions at $j" }
        $k=3*(16*32+16)
        if ($rgb[$k] -ne (35+$j*41) -or $rgb[$k+1] -ne (37+$expected*17) -or $rgb[$k+2] -ne (213-$j*19)) {
            throw "$name unexpected icon $j center RGB $($rgb[$k..($k+2)] -join ',')"
        }
    }
}

$memory=[Runtime.InteropServices.Marshal]::AllocHGlobal(2318*604*4)
try {
    foreach ($row in 0..9) { Test-BoardFrame "full row $row" $row (1 -shl $row) }
    Test-BoardFrame 'no microphone' -1 0
    Test-BoardFrame 'solo left' 0 1 1
    Test-BoardFrame 'two microphones same side' -1 3
    Test-BoardFrame 'solo right' 5 32 32
    Test-BoardFrame 'two microphones opposite sides' -1 33
    Test-BoardFrame 'left rail missing' -1 32 1023 2
    Test-BoardFrame 'right rail missing' -1 1 1023 1
    Test-BoardFrame 'buttons without rails' -1 1 1023 0
    Test-BoardFrame 'rails without players' -1 0 0
    # 与实际观察器相同的缩小宽度。每行附加七个像素，防止用图像宽度代替行跨度。
    Test-BoardFrame 'scaled left' 4 16 1023 3 1880 490 7
    Test-BoardFrame 'scaled right' 9 512 1023 3 1880 490 7
    Test-BoardFrame '2160p client' 7 128 1023 3 1880 490 0 2160
    Test-BoardFrame 'blackout' -1 0 0 0
} finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($memory) }
'OK: synthetic board, both teams, solo, unique player, missing rails, empty frames, RGB order and scaling.'
