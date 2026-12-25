#!/usr/bin/env python3
"""把国服常规模式的公开统计打包为 HexLens 离线数据。用法见 NOTICE-data.md。"""

import argparse
import hashlib
import json
import re
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen

REPO = "https://raw.githubusercontent.com/czgreat/aramhex-data"
HERO_LIST = "https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js"
ROOT = Path(__file__).resolve().parents[1]
APP_DATA = (ROOT / 'resources' if (ROOT / 'resources' / 'app').is_dir() else ROOT) / 'app' / 'data.js' 
MAX_BYTES = 16 * 1024 * 1024
BANDS = {"all": "", "low": "bands/casual/", "mid": "bands/mid/", "high": "bands/high/"}


def read_json(local, name, url, entry=None):
    # 下载地址和文件名由程序给出，源站 .js 后缀的英雄表也仅作为 JSON 解析。
    if local:
        with (local / name).open("rb") as f:
            raw = f.read(MAX_BYTES + 1)
    else:
        request = Request(url, headers={"User-Agent": "HexLens-data/1.0"})
        with urlopen(request, timeout=30) as f:
            raw = f.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError(f"{name} 超过单文件大小上限")
    if entry is not None:
        if len(raw) != entry["size"] or hashlib.sha256(raw).hexdigest() != entry["sha256"]:
            raise ValueError(f"{name} 大小或 SHA-256 与该期清单不符")
    return json.loads(raw.decode("utf-8-sig"))


def counts(row):
    w, g = row["wins"], row["games"]
    if type(w) is not int or type(g) is not int or not 0 <= w <= g or g == 0:
        raise ValueError(f"无效的胜场或场次 {w!r}/{g!r}")
    return [w, g]


def collect(local):
    manifest = read_json(local, "latest.json", f"{REPO}/main/latest.json")
    version, seq = manifest["patch"], manifest["seq"]
    if (manifest["mode"] != "normal" or manifest["schema_version"] != 1
            or not re.fullmatch(r"[0-9]+\.[0-9]+", version) or type(seq) is not int):
        raise ValueError("上游常规模式清单格式变化，请检查数据说明")
    path = f"patches/{version}/normal"
    if path != manifest["path"]:
        raise ValueError("清单中的数据目录与版本不一致")
    files = manifest["files"]

    def table(name):
        # 锁定同一发布序号，避免上游切换版本期间拼接两批数据。
        return read_json(local, name, f"{REPO}/data-v{seq}/{path}/{name}", files[name])

    meta = table("meta.json")
    if (meta["patch"] != version or meta["mode"] != "normal"
            or meta["license"] != "CC BY-NC 4.0" or meta["snapshot_at"] != manifest["snapshot_at"]):
        raise ValueError("元数据、授权或发布日期与预期不符")
    champions, pairs = {}, {}
    for key, prefix in BANDS.items():
        if key == "all" or prefix + "heroes.json" in files:
            champions[key] = table(prefix + "heroes.json")
            pairs[key] = table(prefix + "hero_augments.json")
    heroes = champions["all"]
    valid = meta["matches"]["valid"]
    if (len(heroes) != meta["heroes"] or sum(h["games"] for h in heroes.values()) != valid * 10
            or sum(h["wins"] for h in heroes.values()) != valid * 5):
        raise ValueError("英雄统计与有效对局总数不一致")
    augments = table("augments.json")
    rarities = {a["name"]: a["rarity"] for a in augments.values()}
    if len(rarities) != len(augments):
        raise ValueError("上游存在同名强化符文，需改用 ID 区分")
    gear = table("item_metadata.json")
    holdings = table("hero_items.json")
    builds = table("core_builds.json")
    core = meta["components"]["core"]
    official = {h["heroId"]: h for h in read_json(local, "hero_list.json", HERO_LIST)["hero"]}
    result = []
    for cid in sorted(heroes, key=int):
        hero = heroes[cid]
        ref = official.get(cid, {})
        stats, by_augment = {}, {}
        for band, rows in champions.items():
            if cid not in rows:
                continue
            stats[band] = counts(rows[cid])
            for aid, record in pairs[band].get(cid, {}).items():
                name = augments[aid]["name"]
                by_augment.setdefault(name, {})[band] = counts(record)
        items, routes = [], []
        for iid, record in holdings.get(cid, {}).items():
            w, g = counts(record)
            items.append(dict(id=int(iid), name=gear[iid]["name"], wins=w, games=g))
        items.sort(key=lambda x: -x["games"])
        for route in builds.get(cid, []):
            w, g = counts(route)
            # 第 29 期佛耶戈虽然有推荐次序，元数据明确胜场按组合计。
            combination = seq == 29 and cid == "234"
            routes.append(dict(items=[gear[i]["name"] for i in route["items"]], wins=w, games=g,
                               band="all" if cid in core["all_fallback_heroes"] else core["default_band"],
                               ordered=route["ordered"] and not combination))
        result.append(dict(id=int(cid), name=hero["name"], title=hero["title"], en=ref.get("alias", ""),
                           keywords=ref.get("keywords", ""), roles=ref.get("roles", []),
                           stats=stats, augments=by_augment, items=items, builds=routes))
    return dict(version=version, date=meta["snapshot_at"][:10], matches=valid, seq=seq,
                itemTypes={i["name"]: i["types"] for i in gear.values()},
                augmentIds={key: row["name"] for key, row in augments.items()},
                rarityCount=len(rarities), rarities=rarities, champions=result,
                regions=meta["regions"], lowSample=meta["low_sample_threshold"],
                bands=list(champions), notes=meta["notes"], limitations=meta["limitations"])


def write_data(data, output):
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    # 输出也可内联进离线 HTML，避免名称中的结束标签影响页面。
    payload = payload.replace("<", r"\u003c").replace("\u2028", r"\u2028").replace("\u2029", r"\u2029")
    header = "// 改编自 github.com/czgreat/aramhex-data · CC BY-NC 4.0 · 详见 NOTICE-data.md\n"
    output.parent.mkdir(parents=True, exist_ok=True)
    # 只在完整写入后替换旧文件，离线查询不受网络中断或无效数据影响。
    f = tempfile.NamedTemporaryFile(dir=output.parent, delete=False)
    temp = Path(f.name)
    try:
        with f:
            f.write((header + "globalThis.HEX_DATA=" + payload + ";\n").encode("utf-8"))
        temp.chmod(0o644)
        temp.replace(output)
    finally:
        temp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="从本地数据目录读取，完全离线")
    parser.add_argument("--output", type=Path, default=APP_DATA, help="输出位置，默认 app/data.js")
    args = parser.parse_args()
    try:
        data = collect(args.source)
        write_data(data, args.output)
    except (OSError, KeyError, ValueError, TypeError) as e:
        parser.exit(1, f"数据未更新，原因是 {e}\n")
    print(f"{data['version']} · data-v{data['seq']} · {data['date']} · "
          f"{len(data['champions'])} 名英雄 · {data['matches']:,} 场有效对局 → {args.output}")


if __name__ == "__main__":
    main()
