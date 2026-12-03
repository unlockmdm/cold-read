#!/usr/bin/env python3
"""
Rewrite the Claude Design asset URLs (/_blob/<id>) in src/Main.dc.html to the
local files in assets/, using assets/asset-map.json.

    python3 tools/localize_assets.py            # writes src/Main.local.html
    python3 tools/localize_assets.py --check    # only reports unmapped ids

The output still uses the Claude Design component format (<x-dc>, {{holes}},
<sc-if>, <sc-for>, class Component extends DCLogic), so it does NOT run in a
plain browser by itself. Use it as the source of truth while porting (see
README.md, "Porting to a normal web stack").
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(ROOT, "src", "Main.dc.html")
out = os.path.join(ROOT, "src", "Main.local.html")
amap = {a["blobId"]: a["file"] for a in json.load(open(os.path.join(ROOT, "assets", "asset-map.json")))}
html = open(src, encoding="utf-8").read()
ids = sorted(set(re.findall(r"/_blob/([0-9a-f]{32})", html)))
missing = [i for i in ids if i not in amap]
if missing:
    print("Unmapped asset ids:", *missing, sep="\n  ")
if "--check" in sys.argv:
    print(f"{len(ids)} asset ids referenced, {len(ids) - len(missing)} mapped.")
    sys.exit(1 if missing else 0)
html = re.sub(r"/_blob/([0-9a-f]{32})", lambda m: "../" + amap.get(m.group(1), m.group(0).lstrip("/")), html)
open(out, "w", encoding="utf-8").write(html)
print(f"Wrote {out} ({len(ids)} asset references rewritten).")
