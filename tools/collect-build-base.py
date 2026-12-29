"""按本地版本配置获取离线校验输入。仅写指定缓存目录，既有文件保持原样。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
from urllib.request import urlopen
from urllib.error import URLError
from time import sleep

ROOT = Path(__file__).resolve().parents[1]


def collect(folder):
    config = json.loads((ROOT / 'data/build-version.json').read_text('utf-8'))
    patch = config['patch']
    version = config['baseVersion'].split('-')[0]
    if not re.fullmatch(r'\d+\.\d+', patch) or not re.fullmatch(re.escape(patch) + r'\.\d+', version):
        raise ValueError('数据版本不一致')
    folder.mkdir(exist_ok=True, parents=True)

    def read(name, url, limit=5 * 1024 * 1024):
        dest = folder / name
        if dest.exists():
            return json.loads(dest.read_text('utf-8'))
        for attempt in range(2):
            try:
                with urlopen(url, timeout=25) as response:
                    data = response.read(limit + 1)
                if len(data) > limit:
                    raise ValueError('快照超过上限 ' + name)
                parsed = json.loads(data)
                with dest.open('xb') as f:
                    f.write(data)
                return parsed
            except (URLError, TimeoutError):
                if attempt:
                    raise
                sleep(1)

    riot = f'https://ddragon.leagueoflegends.com/cdn/{version}/data/zh_CN/'
    dragon = f'https://raw.communitydragon.org/{patch}/'
    heroes = read('championFull.json', riot + 'championFull.json')
    read('item.json', riot + 'item.json')
    read('cherry-augments.json', dragon + 'plugins/rcp-be-lol-game-data/global/zh_cn/v1/cherry-augments.json')
    strings = 'game/zh_cn/data/menu/en_us/lol.stringtable.json'
    read(strings.replace('/', '_'), dragon + strings, 48 * 1024 * 1024)
    if heroes['version'] != version or len(heroes['data']) > 400:
        raise ValueError('英雄版本或数量异常')

    def hero(key):
        name = key.lower()
        if not re.fullmatch('[a-z0-9]{1,48}', name):
            raise ValueError('非法英文代号')
        filename = f'game/data/characters/{name}/{name}.bin.json'
        read(filename.replace('/', '_'), dragon + filename)

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(hero, heroes['data']))
    print('已备快照', version, len(heroes['data']))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    collect(parser.parse_args().folder)
