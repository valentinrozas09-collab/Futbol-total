# Estadísticas de rendimiento mundialista (`data/wc_stats.js`)

Genera, para cada Mundial de la base (1982–2026), las estadísticas de cada jugador a partir
de las formaciones y resultados publicados en Wikipedia en inglés (licencia CC BY-SA 4.0).
`data/ratings.js` usa estos datos para calcular el OVR por rendimiento.

## Datos por jugador
`[minutos, partidos, titularidades, goles, figura del partido, victorias, empates,
  vallas invictas (ARQ/DEF titulares 60'+), amarillas, rojas]`

`WC_TEAM_MATCHES` guarda los partidos jugados por cada selección y `WC_UNMATCHED_TEAMS`
las selecciones con algún jugador que jugó pero no se pudo asociar por nombre con la base.

## Cómo regenerarlo
Requiere Python 3 y Node, con acceso a `en.wikipedia.org`. Desde la raíz del repositorio:

```bash
mkdir -p /tmp/wc && node -e 'global.window={};require("./data/mundiales.js");const W=window.WORLD_CUPS;const o={};for(const y in W)o[y]={teams:W[y].teams,players:W[y].players,positions:W[y].positions,winner:W[y].winner,runnerUp:W[y].runnerUp};require("fs").writeFileSync("/tmp/wc/base.json",JSON.stringify(o))'
python3 -I tools/wc_stats/list_pages.py /tmp/wc/pages.json "$PWD/tools/wc_stats"
python3 -I tools/wc_stats/fetch_pages.py /tmp/wc/pages.json /tmp/wc/raw "$PWD/tools/wc_stats"
python3 -I tools/wc_stats/fetch_extra.py /tmp/wc/raw "$PWD/tools/wc_stats"
python3 -I tools/wc_stats/parse_matches.py /tmp/wc/raw /tmp/wc/matches.json
python3 -I tools/wc_stats/build_stats.py /tmp/wc/matches.json /tmp/wc/base.json data/wc_stats.js /tmp/wc/report.json
```

La descarga respeta los límites de Wikipedia (pausas y reintentos), por lo que puede tardar
entre 20 y 40 minutos. `report.json` resume la cobertura por Mundial.

## Cobertura de la generación actual
Todos los partidos de los 12 Mundiales (52, 64 y 104 en 2026). Quedan algunas apariciones sin asociar
por diferencias de nombres entre Wikipedia y la base (principalmente Kuwait 1982, Irak 1986 y
los dos homónimos "Pak Nam-chol" de Corea del Norte 2010). Los planteles de 2010 se corrigieron
con la convocatoria oficial usando `squads2010.py`.
