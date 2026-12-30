# 合成 WinRT 行，不启动屏幕读取、COM 或游戏。验证同一运行期的标题、相邻规则与失败分支。
$ErrorActionPreference='Stop'
$probe=@{Now=1000;LowContrast=$false;FollowClick=$false;Armed=$false}
$probe | Add-Member -MemberType ScriptMethod -Name Pulse -Value {return $true}
$env:HEXLENS_OPENING_MS='90000'
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'app/watch-opening.ps1')
function New-LensOpeningLine($text,$y,$x=.35) {
  return @{text=$text; x=$x; y=$y; w=.30; h=.04}
}
$cases=@(
  @('命令行','被黑入的刷新','command-line'),
  @('K/DA','集齐所有4张卡片','kda'),
  @('心之钢','强化符文已被这支乐队','heartsteel'),
  @('真实伤害','锻造器之雨','true-damage'),
  @('五杀乐队','强化你的技能','pentakill'),
  @('太空律动','跃入舞池','space-groove'),
  @('咖啡甜心','治疗圣物获得强化','cafe-cuties'),
  @('小蜜蜂乐队','蜂蜜，躲开蜜蜂','bees'),
  @('超级粉丝','21级给额外强化符文','superfans'),
  @('音乐大师 烬','从4个强化符文中选择','maestro'),
  @('执事乐队 劫','强化符文还会提供额外金币','debonair'),
  @('比特狂飙','击杀可获得复活币','arcade'),
  @('彼岸灵花','阵亡时会掉落一支蜡烛','la-ilusion')
)
foreach($case in $cases){
  $a=New-LensOpeningLine $case[0] .28
  $b=New-LensOpeningLine $case[1] .46
  if((Get-LensOpening @($a,$b)) -ne $case[2]){throw ('title '+$case[2])}
  if((Get-LensOpening @($a)) -or (Get-LensOpening @($b))){throw 'missing corroboration'}
  if(Get-LensOpening @($a,$b,(New-LensOpeningLine '请选择' .14))){throw 'vote'}
  if(Get-LensOpening @($a,(New-LensOpeningLine $case[1] .05))){throw 'wrong order'}
  if(Get-LensOpening @($a,(New-LensOpeningLine $case[1] .93))){throw 'far apart'}
  foreach($other in $cases){
    if($other[2] -eq $case[2]){continue}
    if(Get-LensOpening @($a,(New-LensOpeningLine $other[1] .46))){throw 'other effect'}
    if(Get-LensOpening @($a,$b,(New-LensOpeningLine $other[0] .2))){throw 'ambiguous'}
    if(Get-LensOpening @($a,$b,(New-LensOpeningLine $other[1] .54))){throw 'second effect'}
  }
}
if(Get-LensOpening @((New-LensOpeningLine '心之钢' .25),(New-LensOpeningLine '装备' .43))){throw 'item'}
if(Get-LensOpening @((New-LensOpeningLine '真实伤害' .24),(New-LensOpeningLine '造成伤害' .37))){throw 'damage'}
if(Get-LensOpening @((New-LensOpeningLine '音乐大师' .24),(New-LensOpeningLine '四列' .37))){throw 'columns'}
if((Get-LensOpening @((New-LensOpeningLine '音乐大师烬' .24),(New-LensOpeningLine '从4个强化' .37),(New-LensOpeningLine '符文中选择' .42))) -ne 'maestro'){throw 'wrapped'}
# 两个字块的投票提示、重复标题与跨栏断句都不能被拼成已采纳结果。
$a=New-LensOpeningLine '音乐大师' .17
$b=New-LensOpeningLine '从4个强化符文中选择' .29
foreach($parts in @(
  @((New-LensOpeningLine '投' .06 .13),(New-LensOpeningLine '票' .06 .55)),
  @((New-LensOpeningLine '请选' .05),(New-LensOpeningLine '择' .09)),
  @((New-LensOpeningLine '音乐大师' .09)),
  @((New-LensOpeningLine '目前票数' .11)),
  @((New-LensOpeningLine ('请选择'+('字'*34)) .04)),
  @((New-LensOpeningLine '未完整' .95 .92)),
  @((New-LensOpeningLine '无效' ([double]::NaN)))
)){
  if(Get-LensOpening (@($a,$b)+$parts)){throw 'partial/duplicate/vote'}
}
if(Get-LensOpening (@($a,$b)+@((New-LensOpeningLine '其它' .71))*46)){throw 'capped OCR'}
if(Get-LensOpening @($a,(New-LensOpeningLine '从4个强化' .28 .14),(New-LensOpeningLine '符文中选择' .28 .56))){throw 'across columns'}
if(Get-LensOpening @($a,(New-LensOpeningLine '从4个强化' .28 .14),(New-LensOpeningLine '符文中选择' .36 .56))){throw 'diagonal'}
if((Get-LensOpening @($a,(New-LensOpeningLine '从４个强化符文中选择' .29))) -ne 'maestro'){throw 'wide digits'}
if((Get-LensOpening @((New-LensOpeningLine 'Ｋ／ＤＡ' .15),(New-LensOpeningLine '集齐所有４张卡片' .3))) -ne 'kda'){throw 'full width'}
if((Get-LensOpening @((New-LensOpeningLine '音乐' .17 .18),(New-LensOpeningLine '大师' .17 .52),$b)) -ne 'maestro'){throw 'split title'}
if((Get-LensOpening @((New-LensOpeningLine '符文中选择' .36),$a,(New-LensOpeningLine '从4个强化' .28))) -ne 'maestro'){throw 'reading order'}
# 按正式 WinRT 坐标换算测试长行被过滤后误收标题的情形，不实例化系统识别器。
$source=[IO.File]::ReadAllText((Join-Path (Split-Path -Parent $PSScriptRoot) 'app/watch.ps1'))
$ast=[System.Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$null)
$convert=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Convert-LensLines'},$true)
. ([scriptblock]::Create($convert.Extent.Text))
function New-LensWordLine($s,$y) {
  @{Words=@(@{Text=$s;BoundingRect=@{X=350.0;Y=$y;Width=300.0;Height=30.0}})}
}
$layout=@{W=1000;H=500;ScaleX=1;ScaleY=1;Top=0;Left=0}
$lines=@((New-LensWordLine ('投票'+('字'*40)) 10),(New-LensWordLine $a.text 100),(New-LensWordLine $b.text 150))
if(@(Convert-LensLines $lines $layout).Count -ne 2){throw 'card path changed'}
$layout.Intro=$true
$local=@(Convert-LensLines $lines $layout)
if($local.Count -ne 3 -or (Get-LensOpening $local)){throw 'discarded long vote'}
# 系统未能执行 OCR 时，只上报技术原因。保留原有卡面识别。
$probe.Armed=$true
$msg=@{}
Add-LensOpening $msg $null
if($msg.Count){throw 'while armed'}
$probe.Armed=$false
$probe.IntroDone=$true
Add-LensOpening $msg $null
if($msg.Count){throw 'extra OCR after confirmation'}
$probe.IntroDone=$false
Add-LensOpening $msg $null
if($msg.openingIssue -ne 'ocr' -or $msg.Count -ne 1){throw 'failure not reported'}
$probe.Now=3000
$msg=@{}
Add-LensOpening $msg $null
if($msg.Count){throw 'retry after failed OCR'}
'OK: 13 synthetic show title/effect pairs, 468 cross-checks, timing, collisions, votes, delayed OCR and degradation.'

# 开场证据可在同一行，但必须排除投票、孤立标题、混杂其他演出和跨列的效果。
foreach($case in $cases){
  $line=New-LensOpeningLine ('赛季之星 · '+$case[0]+'  '+$case[1]) .27
  if((Get-LensOpening @($line)) -ne $case[2]){throw ('inline '+$case[2])}
  foreach($marker in @('投票','候选','票选','得票','已投','预览')){
    if(Get-LensOpening @($line,(New-LensOpeningLine $marker .16))){throw ('ambiguous '+$marker)}
  }
  if(Get-LensOpening @($line,(New-LensOpeningLine $case[0] .07))){throw 'duplicate inline title'}
}
if((Get-LensOpening @((New-LensOpeningLine '音乐大师 烬 从四个强化符文中选择' .3))) -ne 'maestro'){throw 'four'}
if(Get-LensOpening @((New-LensOpeningLine '音乐大师 从四个强化符文中选择 预选项' .3))){throw 'inline suffix'}
if(Get-LensOpening @((New-LensOpeningLine 'KDA 集齐心之钢 4 张卡片' .3))){throw 'inline conflict'}
if(Get-LensOpening @((New-LensOpeningLine '音乐大师' .3 .1),(New-LensOpeningLine '从4个强化符文中选择' .3 .6))){throw 'separate columns'}

# 只用测试图像对象驱动调度，不读取屏幕。验证首次命中后提早复核、跳过选卡和单次超时恢复。
$probe.Now=0
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'app/watch-opening.ps1')
$script:partsDisposed=0
$image=[PSCustomObject]@{Width=1000;Height=430;PixelFormat=0}
$image | Add-Member -MemberType ScriptMethod -Name Clone -Value {
  $tile=[PSCustomObject]@{Height=430}
  $tile | Add-Member -MemberType ScriptMethod -Name Dispose -Value {$script:partsDisposed++}
  return $tile
}
function Read-LensBand($image,$layout){
  if($script:synthTimeout){throw 'timeout'}
  New-LensOpeningLine '音乐大师' .19
  New-LensOpeningLine '从4个强化符文中选择' .38
}
function Read-LensOpeningFixture($at){
  $probe.Now=$at
  $msg=@{}
  Add-LensOpening $msg $image
  return $msg
}
if((Read-LensOpeningFixture 0).opening -ne 'maestro'){throw 'first hit'}
if((Read-LensOpeningFixture 250).Count){throw 'too soon'}
$probe.FollowClick=$true
if((Read-LensOpeningFixture 365).Count){throw 'while clicking'}
$probe.FollowClick=$false
if((Read-LensOpeningFixture 390).opening -ne 'maestro'){throw 'quick corroboration'}
if((Read-LensOpeningFixture 800).Count){throw 'continuous fast lane'}
$script:synthTimeout=$true
$bad=Read-LensOpeningFixture 1500
if(!$bad.ContainsKey('opening') -or $bad.opening -ne '' -or $bad.openingIssue){throw 'first timeout must break evidence'}
if((Read-LensOpeningFixture 2600).Count){throw 'retry too soon'}
$script:synthTimeout=$false
if((Read-LensOpeningFixture 3000).opening -ne 'maestro'){throw 'retry lost'}
$script:synthTimeout=$true
if((Read-LensOpeningFixture 3500).openingIssue -ne 'ocr'){throw 'second timeout must stop'}
if((Read-LensOpeningFixture 8500).Count -or $script:partsDisposed -ne 5){throw 'unbounded retry or part leak'}
'OK: 13 combined titles, voting exclusions, short confirmation window and bounded timeout recovery.'
