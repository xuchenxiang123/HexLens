# 仅调用离屏位图绘制与标记采样，不启动消息循环、创建悬浮窗或读取屏幕。
$ErrorActionPreference='Stop'
$root=if($PSScriptRoot){Split-Path -Parent $PSScriptRoot}else{$PWD.Path}
$dir=Join-Path $root 'app'
Add-Type -Path @((Join-Path $dir 'dxgi.cs'),(Join-Path $dir 'composition.cs'),(Join-Path $dir 'native.cs')) -ReferencedAssemblies System.Drawing,System.Windows.Forms,System.Web.Extensions,System,System.Core
$draw=[LensRibbon].GetMethod('Draw',[Reflection.BindingFlags]'NonPublic,Static')
$plan=[LensRibbon].GetMethod('PlanCheck',[Reflection.BindingFlags]'NonPublic,Static')
$reader=Join-Path $root 'tests/fullscreen-readback.ps1'
& ([scriptblock]::Create([IO.File]::ReadAllText($reader))) -LoadOnly

function Test-LensReadback([LensRibbon+View]$view,[Drawing.Bitmap]$image,[int]$y) {
    # 复用全屏检测算法，仅把合成位图叠到测试底色，绝不读取窗口。
    $test=[LensReadback]::new(0,0,0,0,$view.w,$view.h,$view.scale,$view.lift)
    $bitmap=[Drawing.Bitmap]::new($view.w,[int][Math]::Floor(.24*$view.h),[Drawing.Imaging.PixelFormat]::Format32bppRgb)
    try {
        $g=[Drawing.Graphics]::FromImage($bitmap)
        try {
            $g.Clear([Drawing.Color]::FromArgb(12,33,57))
            $g.DrawImageUnscaled($image,0,$y)
        } finally { $g.Dispose() }
        $test.Check($bitmap)
        $expected=$view.cards.value -join ''
        if(!$test.Clean -or !$test.Visible -or ($test.Grades -join '') -ne $expected){
            throw "Unexpected grade pixels at $($view.w): $($test.Grades) / $($test.Pixels), expected $expected"
        }
        if($view.w -eq 3840 -and !$view.scale){
            # 在标称 2.16 倍下抽取上缘实色，检查高亮不抹掉内层的棱彩色带。
            $prism=$image.GetPixel(1043,4)
            $gold=$image.GetPixel(1811,4)
            $silver=$image.GetPixel(2579,4)
            if($gold.R-$gold.B -lt 60 -or $silver.B-$silver.R -lt 20){throw 'Gold/silver rims lost'}
            if($view.cards[0].focus){
                if($prism.G-$prism.R -lt 90){throw 'Focus missing'}
                $prism=$image.GetPixel(1043,11)
            }
            if($prism.B-$prism.G -lt 48){throw 'Prismatic rim missing'}
        }
    } finally { $bitmap.Dispose() }
}

function Test-LensBitmap([LensRibbon+View]$view) {
    $drawArgs=[object[]]@($view,0,[Drawing.Point]::Empty)
    $image=$draw.Invoke($null,$drawArgs)
    try {
        $bottom=$drawArgs[1]+$image.Height-$view.y
        $max=if($view.cards.Length){.158}else{.17}
        if($bottom -ne [Math]::Floor($view.h*($max-$view.lift/100.0))-2 -or $drawArgs[1] -lt $view.y){throw 'Beyond reserved overlay area'}
        if(!$view.cards.Length -and $view.left -and $drawArgs[2].X -ge $view.w/2){throw 'Left marker did not move'}
        $check=[object[]]@($image,$view,$drawArgs[1],$drawArgs[2],$null,$null)
        $null=$plan.Invoke($null,$check)
        $pixels=0
        foreach($color in $check[5]){
            if($color.G-$color.R -ge 50 -and $color.A -ge 210 -and $color.G -ge 150){$pixels++}
        }
        if($pixels -lt 6){throw "Insufficient marker for $($view.w) width, $($view.cards.Length) slots, $($view.tag), $pixels pixels"}
        if($view.cards.Length){
            $scale=$image.Height / 106.0
            foreach($c in $view.cards){
                $x=[int]($c.x*$view.w)
                if($image.GetPixel($x,[int](48*$scale)).A -lt 220){throw 'Missing panel'}
                if($image.GetPixel($x,[int](78*$scale)).A -gt 0){throw 'Card meets footer'}
            }
            if($image.GetPixel([int]($view.w/2),[int](93*$scale)).A -lt 220){throw 'Missing footer'}
            if($view.cards.Length -eq 3){Test-LensReadback $view $image ($drawArgs[1]-$view.y)}
        }
        return $image.Height
    } finally { $image.Dispose() }
}

foreach($size in @(@(640,360),@(1024,768),@(1280,720),@(1366,768),@(1920,1080),@(2560,1440),@(3440,1440),@(3840,2160))){
    $view=[LensRibbon+View]@{x=-1920;y=95;w=$size[0];h=$size[1];cards=@();tag='海斗镜';scene='idle';status='已连接';gear='出装变化';counter='对策'}
    $one=Test-LensBitmap $view
    $view.left=$true
    $view.lift=4
    $view.scale=125
    $null=Test-LensBitmap $view
    $view.left=$false
    $view.lift=$view.scale=0
    $view.scene='gear'
    $view.tag='装备'
    $three=Test-LensBitmap $view
    $view.scene='pick'
    $view.tag='本轮已选'
    $view.counter=''
    $two=Test-LensBitmap $view
    if(!($one -lt $two -and $two -lt $three)){throw 'Incorrect status height'}
    $view.scene='idle'
    $view.supplement=@('灵巧','回归基本功','亮出你的剑','火上浇油')
    if((Test-LensBitmap $view) -ne $three){throw 'Missing supplement'}
    $view.supplement=$null
    $view.show='关注 · 火药桶专精 · 未拿核心'
    foreach($n in 3,4){
        $view.cards=@(
            [LensRibbon+Card]@{name='回归基本功';why='强化小技能，失去大招炮幕';note='火药桶专精 · 核心';rarity='prismatic';focus=$true;value='S'},
            [LensRibbon+Card]@{name='易损';why='装备和持续伤害可暴击';note='技能暴击 · 核心';rarity='gold';value='A'},
            [LensRibbon+Card]@{name='由心及物';why='法力值转生命值';note='法力转化 · 核心';rarity='silver';value='C'},
            [LensRibbon+Card]@{name='识别中';note='等待卡面稳定'}
        )[0..($n-1)]
        $step=if($n -eq 3){.2}else{.16}
        for($i=0;$i -lt $n;$i++){$view.cards[$i].x=.5+($i-($n-1)/2)*$step}
        $null=Test-LensBitmap $view
        if($view.h -ge 720){
            foreach($pair in @(@(80,0),@(125,0),@(125,4))){
                $view.scale=$pair[0]
                $view.lift=$pair[1]
                $null=Test-LensBitmap $view
            }
            $view.lift=$view.scale=0
        }
        if($n -eq 3){
            # 改评级不改品质，检查识别器没有把金属边框认成评级。
            $view.cards[0].value='D';$view.cards[0].focus=$false
            $view.cards[1].value='B';$view.cards[1].low=$true
            $view.cards[2].value='S';$view.cards[2].caution=$true
            $null=Test-LensBitmap $view
        }
    }
}
'OK: offscreen S/A/C and D/B/S, status heights, supplement, footer boundary and readback marker.'
