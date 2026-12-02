import json, re, sys, os
sys.path.insert(0, sys.argv[3])
from wiki import api
pages = json.load(open(sys.argv[1])); outdir = sys.argv[2]; os.makedirs(outdir, exist_ok=True)
n = 0
for y, titles in pages.items():
    for t in titles:
        if not t.startswith(y + " ") or "qualification" in t: continue
        fn = os.path.join(outdir, re.sub(r"[^A-Za-z0-9]+", "_", t) + ".json")
        if os.path.exists(fn): continue
        d = api({"action": "parse", "page": t, "prop": "wikitext", "redirects": 1})
        if "parse" not in d: print("FALTA", t, d.get("error", {}).get("info")); continue
        json.dump({"year": y, "title": t, "wikitext": d["parse"]["wikitext"]}, open(fn, "w"))
        n += 1
print("descargadas", n)
