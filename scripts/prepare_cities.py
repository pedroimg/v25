"""Fetch the official IBGE municipality directory at build time (not on device)."""
import json
import time
import urllib.request
from pathlib import Path

URL = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios'
DEST = Path(__file__).resolve().parents[1] / 'app/src/main/assets/municipios-ibge.json'
UF = dict(zip((11,12,13,14,15,16,17,21,22,23,24,25,26,27,28,29,31,32,33,35,41,42,43,50,51,52,53), 'RO AC AM RR PA AP TO MA PI CE RN PB PE AL SE BA MG ES RJ SP PR SC RS MS MT GO DF'.split()))

def convert(records):
    rows = []
    for record in records:
        code = int(record['id'])
        name = str(record['nome']).strip()
        state = UF[int(str(code)[:2])]
        if not name:
            raise ValueError(f'Nome ausente: {code}')
        rows.append([code, name, state])
    if len(rows) < 5500 or len({r[0] for r in rows}) != len(rows) or {r[2] for r in rows} != set(UF.values()):
        raise ValueError('Base IBGE incompleta ou inválida')
    return sorted(rows, key=lambda r: (r[2], r[1]))

def main():
    for attempt in range(4):
        try:
            request = urllib.request.Request(URL, headers={'User-Agent': 'MollyTV Android build/25', 'Accept': 'application/json'})
            with urllib.request.urlopen(request, timeout=60) as response:
                rows = convert(json.load(response))
            DEST.write_text(json.dumps(rows, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
            print(f'IBGE: {len(rows)} municípios incorporados ao APK')
            return
        except Exception as exc:
            print(f'Tentativa {attempt+1}: {exc}', flush=True)
            if attempt == 3:
                raise
            time.sleep(3 * (attempt + 1))

if __name__ == '__main__':
    main()
