
import json
from pathlib import Path
from collections import Counter

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

answer_count_distribution = Counter()

for contract in dataset["data"]:
    for paragraph in contract["paragraphs"]:
        for qa in paragraph["qas"]:

            number_of_answers = len(qa["answers"])
            answer_count_distribution[number_of_answers] += 1

print("=" * 45)
print("ANSWER COUNT DISTRIBUTION")
print("=" * 45)

for answer_count in sorted(answer_count_distribution):
    print(
        f"Questions with {answer_count} answers:",
        answer_count_distribution[answer_count]
    )

print("\nTotal questions:", sum(answer_count_distribution.values()))
print("Analysis completed!")
