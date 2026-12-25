"""Builds public/usda-foods.json from the USDA FoodData Central downloads (public domain, CC0).
Usage: python3 scripts/usda-foods.py <folder with the unzipped Foundation, Survey and SR Legacy JSON files>
Each row: [fdc id, name, kcal, protein, carbs, fat, saturated fat, fiber, serving name, serving grams]. All per 100 g; null means not stated."""
import json, re, sys
from pathlib import Path

NUTRIENTS = [1008, 1003, 1005, 1004, 1258, 1079]
LIMITS = [950, 100, 100, 100, 100, 100]

def num(x):
    x = round(x, 2)
    return int(x) if x == int(x) else x

def values(food):
    n = {f['nutrient']['id']: f.get('amount') for f in food['foodNutrients'] if 'nutrient' in f}
    n[1008] = next((n[i] for i in (1008, 2048, 2047) if n.get(i) is not None), None)  # newer foods state energy as Atwater specific or general
    return [None if n.get(i) is None or not 0 <= n[i] <= top + 0.5 else num(min(n[i], top)) for i, top in zip(NUTRIENTS, LIMITS)]

def portion(food):
    best = None
    for p in sorted(food.get('foodPortions') or [], key=lambda p: p.get('sequenceNumber', 99)):
        grams, unit = p.get('gramWeight'), p.get('measureUnit', {}).get('name', '')
        if not grams or grams <= 0: continue
        if p.get('portionDescription'):
            name = p['portionDescription']
        else:
            amount = p.get('amount') or p.get('value') or 1
            name = ' '.join(str(x) for x in (num(amount), '' if unit in ('undetermined', '') else unit, p.get('modifier') or '') if x != '')
        name = re.sub(r'\s+', ' ', name).strip()
        if not name or 'not specified' in name.lower() or 'RACC' in name or re.fullmatch(r'[\d.]+', name): continue
        weight_only = bool(re.search(r'\b(oz|lb|cubic inch)\b', re.sub(r'\bfl oz\b', '', name)))
        rank = (not 10 <= grams <= 400, weight_only)  # a cup or a cookie says more than an ounce, a single chip or a whole roast
        if best is None or rank < best[0]: best = (rank, [name[:80], num(grams)])
    return best[1] if best else [None, None]

def clean(name):
    name = re.sub(r', NFS\b', '', name)
    name = re.sub(r'\bNS as to ([^,]+)', r'\1 not specified', name)
    return re.sub(r'\s+', ' ', name).strip()

rows, seen = [], set()
folder = Path(sys.argv[1])
for pattern, key in (('*foundation*.json', 'FoundationFoods'), ('survey*.json', 'SurveyFoods'), ('*sr_legacy*.json', 'SRLegacyFoods')):
    for food in json.loads(next(folder.glob(pattern)).read_text())[key]:
        if not food: continue
        v, name = values(food), clean(food['description'])
        if v[0] is None or None in v[1:4] or name.lower() in seen: continue
        seen.add(name.lower())
        rows.append([food['fdcId'], name, *v, *portion(food)])
out = Path(__file__).parent.parent / 'public' / 'usda-foods.json'
out.write_text(json.dumps(rows, ensure_ascii=False, separators=(',', ':')))
print(len(rows), 'foods', out.stat().st_size, 'bytes')
