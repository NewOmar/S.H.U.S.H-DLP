
import json
import random
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "datasets"
random.seed(20261211)

groups = {
    ("email", "SENSITIVE"): [],
    ("email", "SAFE"): [],
    ("ai_prompt", "SENSITIVE"): [],
    ("ai_prompt", "SAFE"): []
}

with open(DATA_DIR / "shush_eval_1202_v3.jsonl", encoding="utf-8") as f:
    for line in f:
        row = json.loads(line)
        groups[(row["channel"], row["label"])].append(row)

pilot = []

for key, records in groups.items():
    if len(records) < 15:
        raise ValueError(f"Not enough records in {key}")
    pilot.extend(random.sample(records, 15))

random.shuffle(pilot)

with open(DATA_DIR / "pilot_60.jsonl", "w", encoding="utf-8") as f:
    for row in pilot:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")

print("Pilot created:", len(pilot), "records")
for key, records in groups.items():
    print(key, "selected:", sum(
        1 for row in pilot
        if (row["channel"], row["label"]) == key
    ))
