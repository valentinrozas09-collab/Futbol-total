import json, time, urllib.request, urllib.parse, urllib.error
UA = {"User-Agent": "FutbolTotal-stats-builder/1.0 (educational, low-volume; python-urllib)"}
def api(params, tries=6):
    url = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": 2, "maxlag": 5})
    wait = 5
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                data = json.load(r)
            time.sleep(1.2)
            return data
        except urllib.error.HTTPError as e:
            if e.code in (429, 503):
                ra = e.headers.get("Retry-After")
                time.sleep(int(ra) if ra and ra.isdigit() else wait); wait *= 2; continue
            raise
    raise RuntimeError("demasiados reintentos")
