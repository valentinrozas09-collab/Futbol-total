"""Descarga las páginas de partidos que las páginas de grupos/eliminatorias insertan con {{#lst:...}}."""
import json, re, sys, os, glob
sys.path.insert(0, sys.argv[2])
from wiki import api
raw = sys.argv[1]
have = {json.load(open(f))["title"] for f in glob.glob(os.path.join(raw, "*.json"))}
want = {}
for f in glob.glob(os.path.join(raw, "*.json")):
    d = json.load(open(f))
    for t in re.findall(r"\{\{\s*#lst(?:h)?\s*:\s*([^|}]+)", d["wikitext"]):
        t = t.strip()
        if t and t not in have: want[t] = d["year"]
print("a descargar:", len(want), sorted(want))
for t, y in sorted(want.items()):
    fn = os.path.join(raw, re.sub(r"[^A-Za-z0-9]+", "_", t) + ".json")
    if os.path.exists(fn): continue
    d = api({"action": "parse", "page": t, "prop": "wikitext", "redirects": 1})
    if "parse" not in d: print("FALTA", t); continue
    json.dump({"year": y, "title": t, "wikitext": d["parse"]["wikitext"]}, open(fn, "w"))
print("listo")
