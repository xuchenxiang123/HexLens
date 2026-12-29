# pwsh -NoProfile -File tests/native-geometry-check.ps1 [matrix.json]
# 从生产代码中取出独立的 View、Bottom 和 Scale。无需 Forms，不创建窗口或读取游戏。
param([string]$Matrix)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$source=[IO.File]::ReadAllText((Join-Path $root 'app/native.cs'))
$parts=foreach($heading in 'public sealed class Card','public sealed class View','static int Bottom','static float Scale'){
    $matchesForPart=[regex]::Matches($source,'(?ms)^    '+[regex]::Escape($heading)+'\b.*?^    \}')
    if($matchesForPart.Count -ne 1){throw "Missing or ambiguous definition: $heading"}
    $matchesForPart[0].Value
}
Add-Type -TypeDefinition @"
using System;
public static class LensGeometry {
$($parts -join [Environment]::NewLine)
    public static double[] Probe(int w,int h,int count,int percent,int lift) {
        View v=new View{w=w,h=h,cards=new Card[count],scale=percent,lift=lift};
        double scaleValue=Scale(v);
        int bottom=Bottom(v);
        return new double[]{bottom,scaleValue};
    }
}
"@
$total=0
foreach($size in @(@(640,360),@(1024,768),@(1280,720),@(1366,768),@(1920,1080),@(2560,1440),@(3440,1440),@(3840,2160))){
    $w,$h=$size
    foreach($n in 0,3,4){
        $logical=if($n){106}else{84}
        $anchor=if($n){.158}else{.17}
        foreach($lift in 0..4){
            $last=0
            foreach($percent in 80,85,90,95,100,105,110,115,120,125){
                $bottom,$scale=[LensGeometry]::Probe($w,$h,$n,$percent,$lift)
                if($bottom -ne [Math]::Floor($h*($anchor-$lift/100.0))-2 -or $scale -lt $last -or
                    $scale -le 0 -or $scale*$logical -gt $bottom+.001){throw "Layout: $w $h $n $percent $lift"}
                $total++
                $last=$scale
            }
        }
    }
}
"PASS: $total C# geometry cases."
if($Matrix){
    $data=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Resolve-Path -LiteralPath $Matrix)))
    if($data.samples.Count -ne 200 -or $data.failures.Count){throw 'Incomplete or failed Electron matrix'}
    $maxHeight=0.0
    $maxEdge=0.0
    foreach($sample in $data.samples){
        $edge,$scale=[LensGeometry]::Probe($sample.w,$sample.h,$sample.n,$sample.scale,$sample.lift)
        $height=[Math]::Min($edge,[Math]::Ceiling([single](106*$scale)))
        $factor=[double]$sample.dpi
        $heightError=[Math]::Abs($sample.height*$factor-$height)
        $edgeError=[Math]::Abs(($sample.height+$sample.top)*$factor-$edge)
        # 两端分别取物理像素整值与 DIP 整值，另有显示器整高换算到 DIP 的舍入误差。
        if($heightError -gt $factor+.1 -or $edgeError -gt $factor+.1){throw "DIP drift: $($sample.label) ($heightError, $edgeError)"}
        $maxHeight=[Math]::Max($maxHeight,$heightError)
        $maxEdge=[Math]::Max($maxEdge,$edgeError)
    }
    "PASS: 200 Electron layouts compared. Max height delta $maxHeight px, bottom delta $maxEdge px."
}
