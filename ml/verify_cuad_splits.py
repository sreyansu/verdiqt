
import json
from pathlib import Path

# Folder containing the three split files
split_dir = Path("ml/datasets/processed/cuad/splits")

# Load all three datasets
def load_split(name):
    file_path = split_dir / f"{name}.json"

    with file_path.open("r", encoding="utf-8") as file:
        return json.load(file)

train = load_split("train")
validation = load_split("validation")
test = load_split("test")

# Extract contract titles as unique identifiers
train_ids = {contract["title"] for contract in train}
validation_ids = {contract["title"] for contract in validation}
test_ids = {contract["title"] for contract in test}

# Check overlap
train_validation_overlap = train_ids & validation_ids
train_test_overlap = train_ids & test_ids
validation_test_overlap = validation_ids & test_ids

# Display results
print("--- DATASET VERIFICATION ---")

print("Training contracts:", len(train_ids))
print("Validation contracts:", len(validation_ids))
print("Testing contracts:", len(test_ids))

print("\nTotal unique contracts:",
      len(train_ids | validation_ids | test_ids))

print("\n--- DATA LEAKAGE CHECK ---")

print("Training vs Validation overlap:",
      len(train_validation_overlap))

print("Training vs Testing overlap:",
      len(train_test_overlap))

print("Validation vs Testing overlap:",
      len(validation_test_overlap))

# Final result
if (
    not train_validation_overlap
    and not train_test_overlap
    and not validation_test_overlap
    and len(train_ids | validation_ids | test_ids) == 510
):
    print("\nSUCCESS: No contract overlap detected!")
else:
    print("\nWARNING: Dataset verification failed!")
