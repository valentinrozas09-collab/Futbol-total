"""Compara las convocatorias oficiales 2010 (Wikipedia) con la base y propone el plantel corregido."""
import json, re, sys, difflib, unicodedata
from collections import Counter
sq = json.load(open(sys.argv[1]))["wikitext"]; B = json.load(open(sys.argv[2]))["2010"]
def norm(s):
    s = unicodedata.normalize("NFD", s or ""); s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", s.lower())
LINK = re.compile(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]")
wiki = {}
for sec in re.split(r"\n===\s*", sq)[1:]:
    team = sec.split("===")[0].strip()
    rows = []
    for m in re.finditer(r"\{\{\s*nat fs (?:g )?player\s*\|([^\n]*)", sec):
        body = m.group(1)
        pos = re.search(r"\|?\s*pos\s*=\s*([A-Z]{2})", body)
        nm = re.search(r"name\s*=\s*(\[\[[^\]]+\]\]|[^|}]+)", body)
        if not (pos and nm): continue
        lk = LINK.search(nm.group(1))
        name = (lk.group(2) or re.sub(r"\s*\(.*?\)$", "", lk.group(1))).strip() if lk else nm.group(1).strip()
        rows.append((name, pos.group(1)))
    if rows: wiki[team] = rows
def same(a, b):
    na, nb = norm(a), norm(b)
    if na == nb: return True
    if difflib.SequenceMatcher(None, na, nb).ratio() >= 0.85: return True
    ta, tb = [norm(x) for x in a.split() if norm(x)], [norm(x) for x in b.split() if norm(x)]
    if len(ta) > 1 and len(tb) > 1 and ta[-1] == tb[-1] and ta[0][:1] == tb[0][:1]: return True
    # todas las palabras del nombre corto están en el largo ("Simão" / "Simão Sabrosa", "Yusuf Ayila" / "Ayila Yussuf")
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    if short and all(any(difflib.SequenceMatcher(None, w, x).ratio() >= 0.8 for x in long_) for w in short) and (len(short) > 1 or len(short[0]) >= 4):
        return True
    return False
# asociar selección inglés -> base por coincidencias
mapping = {}
for t, rows in wiki.items():
    best = max(B["players"], key=lambda bt: sum(1 for n, _ in rows if any(same(n, x) for x in B["players"][bt])))
    mapping[t] = best
out, report = {}, {}
for t, rows in wiki.items():
    bt = mapping[t]; base = B["players"][bt]
    players, positions, missing, kept = [], {}, [], set()
    for n, pos in rows:
        hit = next((x for x in base if x not in kept and same(n, x)), None)
        name = hit or n
        if hit: kept.add(hit)
        else: missing.append(n)
        players.append(name); positions[name] = pos
    extra = [x for x in base if x not in kept]
    out[bt] = {"players": players, "positions": positions}
    if missing or extra or len(base) != len(rows):
        report[bt] = {"wiki_en": t, "base": len(base), "oficial": len(rows), "faltaban": missing, "sobraban": extra}
json.dump({"squads": out, "report": report}, open(sys.argv[3], "w"), ensure_ascii=False, indent=1)
print("selecciones en la página:", len(wiki), "| asociadas distintas:", len(set(mapping.values())))
print("selecciones con diferencias:", len(report), "de", len(out))
tot_m = sum(len(r["faltaban"]) for r in report.values()); tot_e = sum(len(r["sobraban"]) for r in report.values())
print("jugadores que faltaban:", tot_m, "| que sobraban:", tot_e)
for bt, r in report.items():
    print(f"- {bt}: base {r['base']} / oficial {r['oficial']} | faltaban: {', '.join(r['faltaban']) or '—'} | sobraban: {', '.join(r['sobraban']) or '—'}")
