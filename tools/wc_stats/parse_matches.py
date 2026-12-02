"""Extrae de las páginas de Wikipedia (wikitext) los partidos de cada Mundial:
equipos, resultado, alargue, goles por jugador, formaciones (titulares/suplentes,
minutos de cambio), tarjetas y figura del partido.
Uso: python3 -I parse_matches.py <dir_raw> <salida.json>
"""
import json, os, re, sys, glob

def norm_minute(s):
    m = re.match(r"\s*(\d+)", s or "")
    return int(m.group(1)) if m else None

LINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]")

def strip_target(t):
    return re.sub(r"\s*\(.*?\)\s*$", "", t).strip()

def team_code(field):
    m = re.search(r"fb(?:-rt)?\s*\|\s*([A-Z]{3})", field or "")
    if m: return m.group(1)
    m = LINK.search(field or "")
    return strip_target(m.group(1)) if m else (field or "").strip()

def parse_score(field):
    m = re.search(r"(\d+)\s*[–\-]\s*(\d+)", field or "")
    return (int(m.group(1)), int(m.group(2))) if m else None

def box_params(text, start):
    """Devuelve (dict de parámetros, fin) del template Football box que empieza en start."""
    depth, i = 0, start
    while i < len(text):
        if text.startswith("{{", i): depth += 1; i += 2; continue
        if text.startswith("}}", i):
            depth -= 1; i += 2
            if depth == 0: break
            continue
        i += 1
    body = text[start:i]
    params, cur, key, d = {}, "", None, 0
    j = 2
    while j < len(body) - 2:
        c2 = body[j:j+2]
        if c2 in ("{{", "[["): d += 1; cur += c2; j += 2; continue
        if c2 in ("}}", "]]"): d -= 1; cur += c2; j += 2; continue
        if body[j] == "|" and d == 0:
            if key is not None: params[key] = cur
            seg_end = body.find("|", j + 1)
            eq = body.find("=", j + 1)
            cur = ""; j += 1
            # nombre del parámetro hasta '='
            m = re.match(r"\s*([A-Za-z_0-9]+)\s*=", body[j:])
            if m: key = m.group(1).lower(); j += m.end()
            else: key = None
            continue
        cur += body[j]; j += 1
    if key is not None: params[key] = cur
    return params, i

def goals_from(field):
    """{target: goles} sin contar goles en contra."""
    out = {}
    for line in re.split(r"\n|<br\s*/?>", field or ""):
        m = LINK.search(line)
        if not m: continue
        target = strip_target(m.group(1))
        if not re.search(r"\{\{\s*goal\s*\|", line):
            # Formato de texto (2026): "[[Jugador|Apellido]] 9', 45+2' (pen.)"; se excluyen goles en contra
            rest = LINK.sub("", line)
            n = 0
            for mm in re.finditer(r"(\d{1,3})(?:\+\d{1,2})?'?\s*(\((?:[^)]*)\))?", rest):
                if mm.group(2) and re.search(r"o\.?g", mm.group(2), re.I): continue
                n += 1
            if n: out[target] = out.get(target, 0) + n
            continue
        for g in re.finditer(r"\{\{\s*goal\s*\|([^}]*)\}\}", line):
            parts = [p.strip() for p in g.group(1).split("|")]
            n, k = 0, 0
            while k < len(parts):
                p = parts[k]
                if re.match(r"^\d", p):
                    nxt = parts[k + 1].lower() if k + 1 < len(parts) else ""
                    if "o.g" in nxt or nxt == "og": k += 2; continue
                    n += 1
                k += 1
            if n: out[target] = out.get(target, 0) + n
    return out

ROW = re.compile(r"^\|\s*([A-Z]{2,3})\s*\|\|\s*'''?\s*\d*\s*'''?\s*\|\|(.*)$")

def parse_lineup(block):
    players, subs_section = [], False
    for line in block.split("\n"):
        if re.search(r"Substitut", line): subs_section = True; continue
        m = ROW.match(line.strip())
        if not m: continue
        rest = m.group(2)
        lk = LINK.search(rest)
        if not lk: continue
        target = strip_target(lk.group(1)); disp = (lk.group(2) or lk.group(1)).strip()
        off = re.search(r"\{\{\s*suboff\s*\|([^}|]*)", rest)
        on = re.search(r"\{\{\s*subon\s*\|([^}|]*)", rest)
        yel = len(re.findall(r"\{\{\s*yel\s*\|", rest))
        red = len(re.findall(r"\{\{\s*(?:sent off|red)\s*\|", rest))
        players.append({"pos": m.group(1), "target": target, "disp": disp, "starter": not subs_section,
                        "on": norm_minute(on.group(1)) if on else None, "off": norm_minute(off.group(1)) if off else None,
                        "yel": yel, "red": red})
    return players

def split_tables(seg):
    """Tablas de formación: bloques '{|' que contienen filas de jugadores (|GK ||...)."""
    tables, depth, start = [], 0, None
    lines = seg.split("\n")
    buf = []
    for ln in lines:
        s = ln.strip()
        if s.startswith("{|"):
            depth += 1; buf.append([])
        if buf: buf[-1].append(ln)
        if s.startswith("|}"):
            depth -= 1
            if buf:
                t = "\n".join(buf.pop())
                if re.search(r"^\|\s*GK\s*\|\|", t, re.M): tables.append(t)
                if buf: buf[-1].append(t)
    return tables

def parse_page(text):
    matches = []
    starts = [m.start() for m in re.finditer(r"\{\{\s*(?:#invoke:\s*)?Football box", text, re.I)]
    for idx, st in enumerate(starts):
        params, end = box_params(text, st)
        nxt = starts[idx + 1] if idx + 1 < len(starts) else len(text)
        seg = text[end:nxt]
        tables = split_tables(seg)
        if len(tables) < 2: continue
        score = parse_score(params.get("score", ""))
        if not score: continue
        aet = bool(re.search(r"a\.e\.t|aet\s*=\s*y|after extra time", params.get("score", "") + params.get("aet", "") + params.get("result", ""), re.I)) or "penaltyscore" in params
        motm = None
        mm = re.search(r"Man of the [Mm]atch[^\n]*\n?(?:<br\s*/?>)?\s*\[\[([^\]|]+)", seg)
        if mm: motm = strip_target(mm.group(1))
        date = re.sub(r"\s+", "", params.get("date", ""))[:40]
        matches.append({
            "t1": team_code(params.get("team1")), "t2": team_code(params.get("team2")),
            "s1": score[0], "s2": score[1], "aet": aet, "date": date,
            "g1": goals_from(params.get("goals1")), "g2": goals_from(params.get("goals2")),
            "l1": parse_lineup(tables[0]), "l2": parse_lineup(tables[1]), "motm": motm,
        })
    return matches

def main(raw, out):
    by_year = {}
    for fn in sorted(glob.glob(os.path.join(raw, "*.json"))):
        d = json.load(open(fn))
        y = d["year"]
        for m in parse_page(d["wikitext"]):
            key = (m["date"], tuple(sorted([m["t1"], m["t2"]])))
            lst = by_year.setdefault(y, {})
            if key not in lst: lst[key] = m
    res = {y: list(v.values()) for y, v in by_year.items()}
    json.dump(res, open(out, "w"))
    for y in sorted(res): print(y, "partidos:", len(res[y]))

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
