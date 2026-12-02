"""Cruza los partidos extraídos de Wikipedia con los planteles de la base del proyecto
y genera estadísticas por jugador y por Mundial.
Uso: python3 -I build_stats.py <matches.json> <base.json> <salida.js> <reporte.json>
Formato de salida por jugador:
  [minutos, partidos, titularidades, goles, figura_del_partido, victorias, empates,
   vallas_invictas, amarillas, rojas]
"""
import json, re, sys, unicodedata, difflib
from collections import defaultdict, Counter

def norm(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = s.replace("ß", "ss").replace("ø", "o").replace("æ", "ae").replace("ł", "l").replace("đ", "d").replace("ı", "i")
    return re.sub(r"[^a-z0-9]", "", s.lower())

def last_token(s):
    toks = [t for t in re.split(r"[\s\-]+", s or "") if t]
    return norm(toks[-1]) if toks else ""

matches, base, out_js, report_fn = sys.argv[1:5]
M = json.load(open(matches)); B = json.load(open(base))

report = {}
unsure = {}
stats = {}
team_matches = {}
for y in sorted(B):
    ed = B[y]
    idx = {}  # team -> {clave normalizada: nombre}
    for team, plist in (ed.get("players") or {}).items():
        full, last = {}, defaultdict(list)
        for n in plist:
            full[norm(n)] = n
            last[last_token(n)].append(n)
        idx[team] = (full, {k: v[0] for k, v in last.items() if len(v) == 1})

    def match_player(team, p, fuzzy=True):
        full, last = idx[team]
        for key in (norm(p["disp"]), norm(p["target"])):
            if key in full: return full[key]
        for key in (last_token(p["target"]), last_token(p["disp"])):
            if key in last: return last[key]
        if not fuzzy: return None
        # Coincidencia aproximada (transliteraciones): solo si hay un candidato claro en la selección
        key = norm(p["target"])
        scored = sorted(((difflib.SequenceMatcher(None, key, k).ratio(), k) for k in full), reverse=True)
        if scored and scored[0][0] >= 0.78 and (len(scored) == 1 or scored[0][0] - scored[1][0] >= 0.08):
            return full[scored[0][1]]
        # Nombre de la base contenido en el de Wikipedia o viceversa (ej. "Elkjær" / "Elkjær Larsen")
        cands = [k for k in full if len(k) >= 5 and (k in key or key in k)]
        if len(cands) == 1: return full[cands[0]]
        toks = [norm(t) for t in re.split(r"[\s\-]+", p["target"]) if norm(t)]
        if toks:
            # Mismo conjunto de palabras en otro orden (ej. "Natiq Hashim" / "Hashem Natik")
            tk = "".join(sorted(toks))
            sc = sorted(((difflib.SequenceMatcher(None, tk, "".join(sorted(norm(t) for t in re.split(r"[\s\-]+", n) if norm(t)))).ratio(), n) for n in full.values()), reverse=True)
            if sc and sc[0][0] >= 0.8 and (len(sc) == 1 or sc[0][0] - sc[1][0] >= 0.1):
                return sc[0][1]
            # Apellido aproximado con la misma inicial de nombre (ej. "Volodymyr Bezsonov" / "Vladimir Bessonov")
            ln = toks[-1]
            c2 = [n for n in full.values() if norm(n)[:1] == toks[0][:1] and difflib.SequenceMatcher(None, ln, last_token(n)).ratio() >= 0.8]
            if len(c2) == 1: return c2[0]
        return None

    # 1) Asociar cada código FIFA a una selección de la base por coincidencia de jugadores
    votes = defaultdict(Counter)
    for m in M.get(y, []):
        for code, lineup in ((m["t1"], m["l1"]), (m["t2"], m["l2"])):
            for team in idx:
                hits = sum(1 for p in lineup if match_player(team, p, fuzzy=False))
                if hits: votes[code][team] += hits
    code_team = {}
    for code, c in votes.items():
        team, hits = c.most_common(1)[0]
        if hits >= 5: code_team[code] = team

    S = defaultdict(lambda: [0] * 10)
    TM = Counter()
    unmatched = Counter()
    used_matches = 0
    for m in M.get(y, []):
        t1, t2 = code_team.get(m["t1"]), code_team.get(m["t2"])
        if not t1 or not t2: continue
        used_matches += 1
        length = 120 if m["aet"] else 90
        sides = ((t1, m["l1"], m["g1"], m["s1"], m["s2"]), (t2, m["l2"], m["g2"], m["s2"], m["s1"]))
        for team, lineup, goals, gf, ga in sides:
            TM[team] += 1
            res = "w" if gf > ga else "d" if gf == ga else "l"
            for p in lineup:
                name = match_player(team, p)
                if not name:
                    if p["starter"] or p["on"] is not None: unmatched[team + " | " + p["disp"]] += 1
                    continue
                if p["starter"]:
                    mins = (p["off"] if p["off"] is not None else length)
                elif p["on"] is not None:
                    mins = (p["off"] if p["off"] is not None else length) - p["on"]
                else:
                    mins = 0
                mins = max(0, min(length, mins))
                s = S[(team, name)]
                if mins > 0 or p["starter"]:
                    s[0] += mins; s[1] += 1
                    if p["starter"]: s[2] += 1
                    if res == "w": s[5] += 1
                    elif res == "d": s[6] += 1
                    if p["starter"] and mins >= 60 and ga == 0 and p["pos"] in ("GK",) or (p["starter"] and mins >= 60 and ga == 0 and p["pos"] not in ("GK",) and (ed.get("positions", {}).get(team, {}).get(name) == "DF")):
                        s[7] += 1
                s[8] += p["yel"]; s[9] += p["red"]
            # goles: por destino del enlace
            for target, n in goals.items():
                fake = {"disp": target, "target": target}
                name = match_player(team, fake)
                if name: S[(team, name)][3] += n
        if m.get("motm"):
            for team in (t1, t2):
                name = match_player(team, {"disp": m["motm"], "target": m["motm"]})
                if name: S[(team, name)][4] += 1; break

    ys = {}
    for (team, name), v in S.items():
        if v[1] == 0 and v[3] == 0: continue
        ys.setdefault(team, {})[name] = v
    stats[y] = ys
    unsure[y] = sorted({k.split(" | ")[0] for k in unmatched})
    team_matches[y] = dict(TM)
    total_players = sum(len(v) for v in (ed.get("players") or {}).values())
    report[y] = {
        "partidos_wiki": len(M.get(y, [])), "partidos_usados": used_matches,
        "selecciones_asociadas": len(code_team), "selecciones_base": len(ed["teams"]),
        "jugadores_con_minutos": sum(len(v) for v in ys.values()), "jugadores_base": total_players,
        "sin_asociar": sum(unmatched.values()), "ejemplos_sin_asociar": [k for k, _ in unmatched.most_common(8)],
        "codigos_sin_seleccion": [c for c in votes if c not in code_team],
    }

with open(out_js, "w") as f:
    f.write("// Estadísticas de rendimiento por Mundial, extraídas de las formaciones y resultados\n")
    f.write("// publicados en Wikipedia (en inglés), licencia CC BY-SA 4.0. Generado con tools/build_wc_stats.\n")
    f.write("// Por jugador: [minutos, partidos, titularidades, goles, figura del partido, victorias,\n")
    f.write("//               empates, vallas invictas (ARQ/DEF titulares 60'+), amarillas, rojas]\n")
    f.write("window.WC_STATS = " + json.dumps(stats, ensure_ascii=False, separators=(",", ":")) + ";\n")
    f.write("// Selecciones con algún jugador que jugó pero no se pudo asociar por nombre:\n")
    f.write("// a sus jugadores sin datos no se les aplica la valoración mínima.\n")
    f.write("window.WC_UNMATCHED_TEAMS = " + json.dumps(unsure, ensure_ascii=False, separators=(",", ":")) + ";\n")
    f.write("window.WC_TEAM_MATCHES = " + json.dumps(team_matches, ensure_ascii=False, separators=(",", ":")) + ";\n")
json.dump(report, open(report_fn, "w"), ensure_ascii=False, indent=1)
for y, r in report.items():
    print(y, {k: r[k] for k in ("partidos_wiki", "partidos_usados", "selecciones_asociadas", "selecciones_base", "jugadores_con_minutos", "sin_asociar")})
