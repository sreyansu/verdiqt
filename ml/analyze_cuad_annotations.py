
import json
from pathlib import Path

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

total_questions = 0
answerable_questions = 0
unanswerable_questions = 0
total_answers = 0
empty_answer_lists = 0

for contract in dataset["data"]:
    for paragraph in contract["paragraphs"]:
        for qa in paragraph["qas"]:

            total_questions += 1

            if qa["is_impossible"]:
                unanswerable_questions += 1
            else:
                answerable_questions += 1

            total_answers += len(qa["answers"])

            if len(qa["answers"]) == 0:
                empty_answer_lists += 1

print("=" * 45)
print("CUAD ANNOTATION ANALYSIS")
print("=" * 45)

print("Total questions:", total_questions)
print("Answerable questions:", answerable_questions)
print("Unanswerable questions:", unanswerable_questions)
print("Total answer annotations:", total_answers)
print("Questions with empty answer lists:", empty_answer_lists)

print("\nAnalysis completed!")
