
import json
from pathlib import Path

# Load the original CUAD dataset
dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    data = json.load(file)

training_samples = []

# Process the first contract only for now
contract = data["data"][0]
context = contract["paragraphs"][0]["context"]
questions = contract["paragraphs"][0]["qas"]

for qa in questions:
    for answer in qa["answers"]:
        training_samples.append({
            "contract_title": contract["title"],
            "question": qa["question"],
            "context": context,
            "answer": answer["text"]
        })

# Save samples separately from the original dataset
output_path = Path("ml/datasets/processed/cuad")
output_path.mkdir(parents=True, exist_ok=True)

output_file = output_path / "first_contract_samples.json"

with output_file.open("w", encoding="utf-8") as file:
    json.dump(training_samples, file, indent=2, ensure_ascii=False)

print("Training samples created!")
print("Number of samples:", len(training_samples))
print("Saved to:", output_file)
