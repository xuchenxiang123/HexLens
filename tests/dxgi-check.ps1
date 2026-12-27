# 默认仅合成带行填充的图案，不抓桌面。-LiveDxgi 额外验证本机 API 的返回值和重连，
# 仅在内存处理很小的输出区域，不读取实机像素内容、不创建窗口、不写图片。
param([switch]$LiveDxgi)
$ErrorActionPreference='Stop'
$root=if($PSScriptRoot){Split-Path -Parent $PSScriptRoot}else{$PWD.Path}
$source=[IO.File]::ReadAllText((Join-Path $root 'app/dxgi.cs'))
Add-Type -TypeDefinition $source
Add-Type -AssemblyName System.Drawing
$reader=[LensDxgi]::new()
$bitmap=[Drawing.Bitmap]::new(20,16,[Drawing.Imaging.PixelFormat]::Format32bppRgb)
$graphics=[Drawing.Graphics]::FromImage($bitmap)
try {
    $graphics.Clear([Drawing.Color]::Black)
    $pixels=[int[]]::new(64*32)
    for($y=0;$y -lt 32;$y++) {
        for($x=0;$x -lt 64;$x++) {
            $pixels[$y*64+$x]=if($x -ge 40){0xffffff} elseif($y -ge 16){0x0000ff} elseif($x -ge 20){0x00ff00}else{0xff0000}
        }
    }
    $pin=[Runtime.InteropServices.GCHandle]::Alloc($pixels,'Pinned')
    try {
        $dc=$graphics.GetHdc()
        try {
            $blit=[LensDxgi].GetMethod('Blit',[Reflection.BindingFlags]'NonPublic,Static')
            $ptr=$pin.AddrOfPinnedObject()
            if($blit.Invoke($null,@($dc,$ptr,100,40,32,20,16))){throw 'Invalid pitch accepted'}
            if(-not $blit.Invoke($null,@($dc,$ptr,256,40,32,20,16))){throw 'Synthetic blit failed'}
            if($reader.Capture([IntPtr]::Zero,0,0,40,32,20,16)){throw 'Null HDC accepted'}
            if($reader.Capture($dc,0,0,0,32,20,16)){throw 'Empty source accepted'}
            if($reader.Capture($dc,0,0,40,32,-1,16)){throw 'Invalid destination accepted'}
        } finally { $graphics.ReleaseHdc($dc) }
    } finally { $pin.Free() }
    if(($bitmap.GetPixel(3,3).ToArgb() -band 0xffffff) -ne 0xff0000 -or
       ($bitmap.GetPixel(17,3).ToArgb() -band 0xffffff) -ne 0x00ff00 -or
       ($bitmap.GetPixel(17,13).ToArgb() -band 0xffffff) -ne 0x0000ff){throw 'Scale, orientation, RGB, padding or stale-write failure'}
    'OK: no screen access, synthetic BGRA, padded pitch, downscale, orientation, invalid inputs.'

    if($LiveDxgi) {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DxgiTestDpi {
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
}
'@
        $previous=[DxgiTestDpi]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
        if($previous -eq [IntPtr]::Zero){throw 'Per-monitor DPI awareness required'}
        try {
            $dc=$graphics.GetHdc()
            try {
                foreach($width in @(43,65,43)) {
                    $ok=$false
                    foreach($i in 1..55) {
                        $ok=$reader.Capture($dc,0,0,$width,37,20,16)
                        if($ok){break}
                        Start-Sleep -Milliseconds 45
                    }
                    if(-not $ok){throw ('DXGI capture unavailable (0x{0:X8})' -f $reader.LastError)}
                    "OK: live DXGI width $width, attempt $i."
                    if($width -eq 65) {
                        if($reader.Capture($dc,[int]::MaxValue,0,65,37,20,16)){throw 'Off-screen frame accepted'}
                        if($reader.Capture($dc,0,0,65,37,20,16)){throw 'Missing retry delay'}
                    }
                }
            } finally { $graphics.ReleaseHdc($dc) }
        } finally { $null=[DxgiTestDpi]::SetThreadDpiAwarenessContext($previous) }
    }
    $reader.Dispose()
    $dc=$graphics.GetHdc()
    try {
        if($reader.Capture($dc,0,0,43,37,20,16)){throw 'Capture accepted after disposal'}
    } finally { $graphics.ReleaseHdc($dc) }
    'OK: capture disabled after disposal.'
} finally {
    $reader.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()
}
