"""Build a server-only index from USDA FoodData Central (public domain).
Run in web: python3 scripts/build-brands.py <downloaded zip>
https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_json_2026-10-29.zip
"""
import gzip
import json
import re
import sys
from zipfile import ZipFile


def clean(text):
    return " ".join((text or "").split()).strip(" ,")


# The archive is several GB uncompressed. Read one product per line.
count = 0
with ZipFile(sys.argv[1]) as archive, archive.open(archive.namelist()[0]) as source, \
        open("data/branded.tsv.gz", "wb") as dest, \
        gzip.GzipFile(fileobj=dest, mode="wb", compresslevel=6, mtime=0) as out:
    for line in source:
        if not line.startswith(b'{"foodClass"'):
            continue
        product = json.loads(line.strip().removesuffix(b"]}").removesuffix(b","))
        if product.get("marketCountry") != "United States" or product.get("discontinuedDate"):
            continue
        size = product.get("servingSize")
        unit = (product.get("servingSizeUnit") or "").lower()
        brand = clean(product.get("brandName") or product.get("brandOwner"))
        name = clean(product.get("description"))
        label = product.get("labelNutrients", {})
        values = [label.get(n, {}).get("value") for n in ("calories", "protein", "carbohydrates", "fat")]
        if not (name and brand and size and 0 < size <= 10000 and unit in ("g", "ml")):
            continue
        if any(n is None or n < 0 for n in values):
            continue
        if unit == "g" and (sum(values[1:]) > size * 1.25 + 2 or values[0] > size * 10 + 5):
            continue
        if not name.lower().startswith(brand.lower()):
            name = brand + " — " + name
        if name.isupper():
            name = re.sub(r"(?<=[a-z])'S\b", "'s", name.title())
        portion = clean(product.get("householdServingFullText"))
        if not portion or re.fullmatch(r"[0-9.]+ (g|ml|grm|onz|oza|mlt)", portion, re.I):
            portion = "1 serving"
        fields = [product["fdcId"], name, portion, size, unit, *values, clean(product.get("gtinUpc"))]
        out.write(("\t".join(map(str, fields)) + "\n").encode())
        count += 1
print(count, "products")
