# 用本地 .NET Framework 4.8 引用程序集做 C# 5 离线编译检查。PowerShell 7 自带 Roslyn。
param([Parameter(Mandatory=$true)][string]$References)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$refs=[Microsoft.CodeAnalysis.MetadataReference[]]@(
    foreach($name in 'mscorlib','System','System.Core','System.Drawing','System.Windows.Forms','System.Web.Extensions'){
        $path=(Resolve-Path -LiteralPath (Join-Path $References "$name.dll")).Path
        [Microsoft.CodeAnalysis.MetadataReference]::CreateFromFile($path)
    }
)
$opt=[Microsoft.CodeAnalysis.CSharp.CSharpParseOptions]::Default.WithLanguageVersion([Microsoft.CodeAnalysis.CSharp.LanguageVersion]::CSharp5)
$target=[Microsoft.CodeAnalysis.CSharp.CSharpCompilationOptions]::new([Microsoft.CodeAnalysis.OutputKind]::DynamicallyLinkedLibrary)
function Test-LensSources([string[]]$files){
    $trees=[Microsoft.CodeAnalysis.SyntaxTree[]]@(
        foreach($name in $files){
            $source=[IO.File]::ReadAllText((Join-Path $root $name))
            if($name.EndsWith('.ps1')){
                $tree=[System.Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$null)
                $source=$tree.Find({param($n) $n -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $n.Value.Contains('public sealed class Lens')},$true).Value
                if(!$source){throw "Missing embedded class in $name"}
            }
            [Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText($source,$opt,$name)
        }
    )
    $comp=[Microsoft.CodeAnalysis.CSharp.CSharpCompilation]::Create('LensCheck',$trees,$refs,$target)
    $result=$comp.Emit([IO.Stream]::Null)
    if(!$result.Success){throw ($result.Diagnostics -join [Environment]::NewLine)}
    "COMPILED: $files"
}
Test-LensSources @('app/native.cs','app/dxgi.cs','app/composition.cs')
Test-LensSources @('app/watch.ps1','app/board.cs','app/dxgi.cs')
Test-LensSources @('tests/fullscreen-fixture.cs')
Test-LensSources @('tests/fullscreen-readback.ps1')

Test-LensSources @('app/draft-probe.cs')
