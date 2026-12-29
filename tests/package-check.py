"""从干净源码目录复核便携包的全部条目及单文件预览，仅使用 Python 标准库。"""
import argparse
import json
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory
import zipfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'tools'))
import pack


def require(condition, note):
    if not condition:
        raise ValueError(note)


def compare(expected, actual, name):
    # Electron 主程序很大，按块检查，避免一次把两个副本都读入内存。
    while True:
        a = expected.read(1024 * 1024)
        b = actual.read(1024 * 1024)
        require(a == b, f'文件内容不符 {name}')
        if not a:
            return


def verify(runtime, output):
    bundle = pack.BUNDLE
    archive = output / (bundle + '-Windows-x64.zip')
    preview = output / (bundle + '-Preview.html')
    require(pack.digest(runtime) == pack.CHECKSUM, '运行时摘要不符')
    with TemporaryDirectory() as temp:
        rebuilt = Path(temp) / 'preview.html'
        pack.preview(rebuilt)
        require(pack.digest(rebuilt) == pack.digest(preview), '单文件预览与源码不一致')

    # 对照输入构造清单，未打包的开发文件不能意外混入；Windows 的路径比较忽略大小写。
    source_files = {name: root / name for name in [*pack.DOCS, 'tools/update_data.py']}
    for kind, names in [('app', pack.REQUIRED), ('mcp', pack.MCP), ('tests', pack.CHECKS)]:
        for name in names:
            source_files[f'resources/{kind}/{name}'] = root / kind / name
    with zipfile.ZipFile(runtime) as upstream, zipfile.ZipFile(archive) as dist:
        names = {'HexLens.exe': 'electron.exe', 'HexLens_wer.dll': 'electron_wer.dll',
                 'LICENSE.electron.txt': 'LICENSE'}
        excluded = set(names.values()) | {'resources/default_app.asar'}
        names.update({item.filename: item.filename for item in upstream.infolist()
                      if not item.is_dir() and item.filename not in excluded})
        entries = dist.namelist()
        expected = {bundle + '/' + f for f in [*source_files, *names]}
        require(len(entries) == len({f.casefold() for f in entries}), '便携包包含重名条目')
        require(set(entries) == expected, '清单差异 ' + str(sorted(expected ^ set(entries))[:10]))
        require(dist.read(bundle + '/version').decode().strip() == pack.VERSION, '运行时版本不符')
        app = json.loads(dist.read(bundle + '/resources/app/package.json'))
        require(app['version'] == pack.APP_VERSION and app['main'] == 'main.cjs', '启动入口或版本不符')
        with dist.open(bundle + '/HexLens.exe') as exe:
            head = exe.read(4096)
            require(head[:2] == b'MZ' and len(head) >= 64, '缺少 DOS 文件头')
            offset = struct.unpack_from('<I', head, 60)[0]
            require(head[offset:offset + 6] == b'PE\0\0\x64\x86', '不是 Windows x64 PE 文件')
        for name, source in source_files.items():
            with source.open('rb') as a, dist.open(bundle + '/' + name) as b:
                compare(a, b, name)
        for name, original in names.items():
            with upstream.open(original) as a, dist.open(bundle + '/' + name) as b:
                compare(a, b, name)

    return {'version': pack.APP_VERSION, 'electron': pack.VERSION, 'arch': 'win32-x64',
            'sourceFiles': len(source_files), 'runtimeFiles': len(names),
            'entries': len(entries), 'previewSha256': pack.digest(preview),
            'archiveSha256': pack.digest(archive)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--runtime', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(verify(args.runtime, args.output), indent=2))
