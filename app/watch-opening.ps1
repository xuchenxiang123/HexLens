# 只对“全程跟局”复用既有前台图像的中心区域。仅返回白名单 ID，不外传识别行。
# 16.24 国服文本 kiwi_goh_*_title 与 *_short_desc。短标题必须与对应效果相邻。
$script:showRules=@(
  @('command-line','命令行','被黑入的刷新|刷新.{0,14}稀有度'),
  @('kda','KDA','集齐.{0,6}[4四]张卡片|投掷明星卡'),
  @('heartsteel','心之钢','强化符文.{0,7}乐队|强化符文贴上贴纸'),
  @('true-damage','真实伤害','锻造器之雨|队伍掉落锻造器'),
  @('pentakill','五杀乐队','强化你的技能|强化你的一个基础技能'),
  @('space-groove','太空律动','跃入舞池|迪斯科灯球'),
  @('cafe-cuties','咖啡甜心','治疗圣物获得强化|治疗圣物光环'),
  @('bees','小蜜蜂(?:乐队)?','蜂蜜躲开蜜蜂|蜂蜜和蜜蜂'),
  @('superfans','超级粉丝','21级.{0,6}额外强化符文|等级上限提升至21'),
  @('maestro','音乐大师(?:烬)?','从[4四]个强化符文中选择|传给你一个额外的强化符文'),
  @('debonair','执事乐队(?:劫)?','强化符文还会提供额外金币'),
  @('arcade','比特狂飙','击杀.{0,4}获得复活币|消耗4代币复活'),
  @('la-ilusion','彼岸灵花','阵亡时会掉落一支蜡烛')
)
function Get-LensOpening($rows) {
  # Read-LensBand 最多返回 48 行。达到上限时，不能排除后面还有其它选项。
  if (!$rows -or $rows.Count -ge 48) { return '' }
  $parts=@()
  foreach($row in $rows){
    if($row.text -isnot [string] -or $row.text.Length -gt 36 -or $row.text -match '[#\p{Cc}]' -or
       !($row.w -gt 0 -and $row.h -gt 0 -and $row.x -ge 0 -and $row.y -ge 0 -and
         $row.x+$row.w -le 1.001 -and $row.y+$row.h -le 1.001)){return ''}
    $t=$row.text.Normalize([Text.NormalizationForm]::FormKC) -replace '[^\p{L}\p{N}]',''
    if($t){$parts+=@{text=$t; left=$row.x; right=($row.x+$row.w); y=$row.y; h=$row.h}}
  }
  if(!$parts.Count){return ''}
  # 只合并同一行且挨近的字块。跨栏拼接只用来排除投票或其它效果，不能作为采信证据。
  $lines=@()
  foreach($p in ($parts | Sort-Object y,left)){
    $last=$lines[-1]
    if($last -and [Math]::Abs($last.y-$p.y) -le 0.35*[Math]::Min($last.h,$p.h) -and
       $p.left -ge $last.right-0.005 -and $p.left-$last.right -le 0.055){
      $last.text+=$p.text
      $last.right=$p.right
    }else{$lines+=$p}
  }
  $all=$lines.text -join ''
  if($all -match '投票|候选|选择乐队|尚未|请选择|预览|投给|选择赛季之星|票数|表决|得票|票选|已投'){return ''}
  $title=$rule=$null
  $inline=$false
  foreach($line in $lines){
    $line.x=($line.left+$line.right)/2
    foreach($r in $script:showRules){
      $name='^(?:赛季之星)?'+$r[1]
      # 紧邻标题与效果可能被 WinRT 合成一行。整行必须完全匹配，不允许拼到其他列或只靠标题。
      $combined=$line.text -match ($name+'(?:'+$r[2]+')$')
      if($combined -or $line.text -match ($name+'$')){
        if($title){return ''}
        $title=$line
        $rule=$r
        $inline=$combined
      }
    }
  }
  if(!$title -or [Math]::Abs($title.x-0.5) -gt 0.24){return ''}
  foreach($r in $script:showRules){
    if($r[0] -ne $rule[0] -and ($all -match $r[2] -or ($inline -and $title.text -match $r[1]))){return ''}
  }
  if($inline){return $rule[0]}
  $near=@($lines | Where-Object {
    $_.y -gt $title.y -and $_.y-$title.y -lt 0.42 -and [Math]::Abs($_.x-$title.x) -lt 0.24
  } | Select-Object -First 3)
  $effect=''
  $prev=$null
  foreach($line in $near){
    if($prev -and ($line.y-$prev.y -lt 0.5*[Math]::Min($line.h,$prev.h) -or [Math]::Abs($prev.x-$line.x) -gt 0.18)){
      $effect=''
    }
    $effect+=$line.text
    if($effect -match $rule[2]){return $rule[0]}
    $prev=$line
  }
  return ''
}
$script:showLast=-1000
$script:showGap=780
$script:showTimeouts=0
$script:showStop=$probe.Now+[Math]::Min(120000,[int]$env:HEXLENS_OPENING_MS)
function Add-LensOpening($msg,$image) {
  if ($probe.IntroDone -or $probe.Now -ge $script:showStop -or $probe.Now-$script:showLast -lt $script:showGap -or
      $probe.LowContrast -or $probe.FollowClick -or $probe.Armed -or !$probe.Pulse()) {return}
  $script:showLast=$probe.Now
  $confirming=$script:showGap -lt 780
  $script:showGap=780
  $part=$null
  try {
    $width=[int]($image.Width*.6)
    $rect=[Drawing.Rectangle]::new([int](($image.Width-$width)/2),0,$width,$image.Height)
    $part=$image.Clone($rect,$image.PixelFormat)
    $layout=@{W=$width; H=$part.Height; Left=0; Top=0; ScaleX=1; ScaleY=1; Intro=$true}
    $rows=@(Read-LensBand $part $layout)
    if($probe.Pulse()){
      $msg.opening=Get-LensOpening $rows
      # 短暂的演出只在首次得到完整证据后提早复核一次。卡面和点击仍有优先权。
      if($msg.opening -and !$confirming){$script:showGap=360}
    }
  } catch {
    # 一次 WinRT 超时不必放弃整场。断开本次证据，下一次仅在原有开场时限内重试。
    if($_.Exception.Message -eq 'timeout' -and $script:showTimeouts -eq 0 -and $probe.Now+1500 -lt $script:showStop){
      $script:showTimeouts++
      $script:showLast=$probe.Now
      $script:showGap=1500
      $msg.opening=''
      return
    }
    $script:showStop=0
    $msg.openingIssue='ocr'
  } finally {
    if($part){$part.Dispose()}
  }
}
