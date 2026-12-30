"""用经过校验的 Electron 发行文件构建 Windows x64 便携包和单文件离线预览。"""
from pathlib import Path
import argparse
import hashlib
import base64
import shutil
import zipfile
import re
import json
from tempfile import TemporaryDirectory

SOURCE = Path(__file__).resolve().parents[1]
APP = SOURCE / 'app'
APP_VERSION = json.loads((APP/'package.json').read_text('utf-8'))['version']
# 正式版沿用原有目录名。候选保留完整后缀，避免误盖同主次版本的正式包。
BUNDLE = 'HexLens-' + (APP_VERSION if '-' in APP_VERSION else '.'.join(APP_VERSION.split('.')[:2]))
VERSION = "45.8.2"
CHECKSUM = "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3"
STYLES = ['style.css', 'experience-pick.css', 'experience-paths.css', 'experience-draft.css', 'experience-catalog.css', 'experience-odds.css',
          'experience-auto.css', 'experience-launch.css', 'experience-journey.css', 'experience-choice.css', 'experience-recap.css', 'build-ui.css']
SCRIPTS = ['data.js', 'engine.js', 'session.js', 'shows.js', 'paths.js',
           'tracking.js', 'insights.js', 'card-tips.js', 'build-data.js', 'build-calculations.js',
           'build-observation.js', 'build-match.js', 'build-recap.js', 'build-schema.js', 'build-runtime.js', 'build-probability.js', 'build-profile.js',
           'build-client.js', 'agent-context.js', 'agent-library.js', 'agent-search.js', 'agent-intent.js', 'agent-draft.js',
           'agent-research.js', 'agent-personal.js', 'agent-review.js', 'experience-paths.js', 'experience-draft.js',
           'experience-catalog.js', 'experience-odds.js', 'experience-auto.js', 'experience-launch.js', 'experience-journey.js', 'experience-live.js', 'experience-choice.js', 'experience-signal.js', 'experience-recap.js', 'hud.js', 'coach.js', 'analysis.js',
           'draft.js', 'draft-ui.js', 'build-editor.js', 'build-odds-ui.js', 'build-library-ui.js',
           'build-ui.js', 'ui.js']
REQUIRED = STYLES + SCRIPTS + ['package.json','main.cjs','preload.cjs','ai.cjs','game.cjs','ocr.ps1','riotgames.pem',
            'experience-draft-panel.html','experience-draft-panel.css','experience-draft-panel.js',
            'draft-panel-preload.cjs','draft-panel.cjs','draft-anchor.cjs','draft-anchor.ps1','draft-surface.cjs',
            'draft-bench-preload.cjs','experience-draft-bench.html','experience-draft-bench.css','experience-draft-bench.js',
            'index.html','draft-client.cjs','draft-follow.cjs','draft-watch.cjs','draft-watch.ps1','draft-probe.cs',
            'build-host.cjs','build-store.cjs','build-package.cjs',
            'assistant.cjs','controls.cjs','game-assist.cjs','game-assist.html','lexicon.cjs','icons.cjs','icon-store.cjs','icon-index.json','watcher.cjs','watch.ps1','watch-opening.ps1','board.cs','dxgi.cs',
            'native.cjs','native.cs','composition.cs','overlay.html','overlay.js','overlay-preload.cjs']
MCP = ['server.cjs','tools.cjs','catalog.json']
CHECKS = ['windows-check.ps1','watch-check.ps1','press-check.ps1','board-check.ps1','dxgi-check.ps1',
          'native-draw-check.ps1','fullscreen-readback.ps1','draft-ocr-check.ps1','watch-opening-check.ps1']
DOCS = ['LICENSE','README.md','算法说明.md','识别说明.md','流派资料.md','NOTICE-data.md','MCP说明.md',
        'CHANGELOG.md','docs/FULLSCREEN.md','docs/TEST_MATRIX.md','docs/PERFORMANCE.md',
        'docs/v0.9/BORDERLESS_RC.md','docs/v0.9/PLAYER_GUIDE.md','docs/v0.9/AUTO_FOLLOW.md','docs/v0.9/EXPERIENCE_LIVE.md','docs/v0.9/EXPERIENCE_CHOICE.md',
        'docs/v0.9/TEST_MATRIX.md','docs/v0.9/ROSTER_VERIFICATION.md','docs/v0.9/REVISIONS.md',
        'docs/v0.9/BUILD_CATALOG.md','docs/PLAYER_FLOW.md','docs/DRAFT_FOLLOW.md','docs/DESIGN_SYSTEM.md','docs/WINDOWS_ACCEPTANCE.md']
def digest(file):
    h=hashlib.sha256()
    with file.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024*1024), b''):
            h.update(chunk)
    return h.hexdigest()

def portable(runtime, target):
    if digest(runtime)!=CHECKSUM:
        raise ValueError(f'校验失败，需要官方 electron-v{VERSION}-win32-x64.zip')
    rename={'LICENSE':'LICENSE.electron.txt','electron.exe':'HexLens.exe','electron_wer.dll':'HexLens_wer.dll'}
    with zipfile.ZipFile(runtime) as old, zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as new:
        for entry in old.infolist():
            name=entry.filename
            if name=='resources/default_app.asar' or entry.is_dir():
                continue
            with old.open(entry) as f, new.open(BUNDLE+'/'+rename.get(name,name),'w') as out:
                shutil.copyfileobj(f,out,1024*1024)
        for name in REQUIRED:
            new.write(APP/name,BUNDLE+'/resources/app/'+name)
        for name in MCP:
            new.write(SOURCE/'mcp'/name,BUNDLE+'/resources/mcp/'+name)
        for name in CHECKS:
            new.write(SOURCE/'tests'/name,BUNDLE+'/resources/tests/'+name)
        for name in DOCS:
            new.write(SOURCE/name,BUNDLE+'/'+name)
        new.write(SOURCE/'tools/update_data.py',BUNDLE+'/tools/update_data.py')
    with zipfile.ZipFile(target) as archive:
        if len(set(archive.namelist())) != len(archive.namelist()):
            raise ValueError('便携包中存在重名文件')
        if archive.testzip() is not None:
            raise ValueError('便携包校验未通过')
        for name in DOCS+['tools/update_data.py']:
            if archive.read(BUNDLE+'/'+name)!=(SOURCE/name).read_bytes():
                raise ValueError(f'{name} 与源码目录不一致')
        for name in CHECKS:
            if archive.read(BUNDLE+'/resources/tests/'+name)!=(SOURCE/'tests'/name).read_bytes():
                raise ValueError(f'{name} 与离线检查脚本不一致')
        for name in MCP:
            if archive.read(BUNDLE+'/resources/mcp/'+name)!=(SOURCE/'mcp'/name).read_bytes():
                raise ValueError(f'{name} 与 MCP 源码不一致')
        for name in REQUIRED:
            if archive.read(BUNDLE+'/resources/app/'+name)!=(APP/name).read_bytes():
                raise ValueError(f'{name} 与源码目录不一致')

def preview(target):
    page=(APP/'index.html').read_text('utf-8')
    style_tag=r'<link rel="stylesheet" href="\./([\w.-]+\.css)">'
    script_tag=r'<script src="\./([\w.-]+\.js)"></script>'
    if re.findall(style_tag,page)!=STYLES or re.findall(script_tag,page)!=SCRIPTS:
        raise ValueError('页面资源或脚本加载顺序与清单不符')
    def stylesheet(match):
        css=(APP/match.group(1)).read_text('utf-8')
        if '</style' in css.lower():
            raise ValueError('内联样式中含结束标签')
        return '<style>'+css+'</style>'
    page=re.sub(style_tag,stylesheet,page)
    hashes=[]
    # 按单个脚本计算摘要，不为离线预览放开外部或任意内联脚本。
    def embed(m):
        code=(APP/m.group(1)).read_text('utf-8')
        if '</script' in code.lower():
            raise ValueError('内联脚本中含结束标签')
        h=base64.b64encode(hashlib.sha256(code.encode('utf-8')).digest()).decode('ascii')
        hashes.append("'sha256-"+h+"'")
        return '<script>'+code+'</script>'
    page=re.sub(script_tag,embed,page)
    page=page.replace("script-src 'self'",'script-src '+' '.join(hashes))
    if len(hashes)!=len(SCRIPTS):
        raise ValueError('页面资源未完整打包')
    target.write_bytes(page.encode('utf-8'))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--runtime',type=Path,help=f'官方 electron-v{VERSION}-win32-x64.zip')
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=args.output) as temp:
        files=[Path(temp)/(BUNDLE+'-Preview.html')]
        preview(files[0])
        if args.runtime:
            files.append(Path(temp)/(BUNDLE+'-Windows-x64.zip'))
            portable(args.runtime,files[-1])
        for file in files:
            file.replace(args.output/file.name)
            print(digest(args.output/file.name),file.name)

