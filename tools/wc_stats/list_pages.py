import json, re, sys
sys.path.insert(0, sys.argv[2])
from wiki import api
out = {}
for y in [1982,1986,1990,1994,1998,2002,2006,2010,2014,2018,2022,2026]:
    d = api({"action": "query", "list": "prefixsearch", "pssearch": f"{y} FIFA World Cup ", "pslimit": 100})
    titles = [p["title"] for p in d["query"]["prefixsearch"]]
    out[y] = sorted(t for t in set(titles) if re.search(r"Group [A-L1-6]$|knockout stage$|[Ss]econd round$|[Ff]inal$", t))
    print(y, len(out[y]), out[y], flush=True)
json.dump(out, open(sys.argv[1], "w"), indent=1)
