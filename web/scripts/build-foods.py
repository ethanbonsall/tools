"""Run from web with python3 scripts/build-foods.py <downloaded zip>.
USDA FoodData Central, FNDDS 2021–2023 (October 2024), public domain.
https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip
"""
import json
import sys
from zipfile import ZipFile

with ZipFile(sys.argv[1]) as archive:
    foods = json.load(archive.open("surveyDownload.json"))["SurveyFoods"]

with open("public/foods-fndds-2024.json", "w", encoding="utf8") as out:
    out.write("[\n")
    count = 0
    for food in foods:
        nutrients = {n["nutrient"]["id"]: n.get("amount") for n in food["foodNutrients"]}
        values = [nutrients.get(i) for i in (1008, 1003, 1005, 1004)]
        if None in values:
            continue
        portions = {}
        for p in sorted(food["foodPortions"], key=lambda p: p["sequenceNumber"]):
            label = p["portionDescription"].strip()
            if p["gramWeight"] > 0 and label and label != "Quantity not specified":
                portions.setdefault(label, p["gramWeight"])
        data = {"id": food["fdcId"], "name": food["description"].strip(),
                "per100": values, "portions": list(portions.items())}
        if count:
            out.write(",\n")
        out.write(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
        count += 1
    out.write("\n]\n")
print(count, "foods")
