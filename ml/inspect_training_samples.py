
import json
from pathlib import Path

file_path = Path(
    "ml/datasets/processed/cuad/first_contract_samples.json"
)

with file_path.open("r", encoding="utf-8") as file:
    samples = json.load(file)

print("Total training samples:", len(samples))

# Inspect the first training sample
sample = samples[0]

print("\n--- FIRST TRAINING SAMPLE ---")
print("Contract:", sample["contract_title"])
print("Question:", sample["question"])
print("Answer:", sample["answer"])

print("\nContext preview:")
print(sample["context"][:500])
