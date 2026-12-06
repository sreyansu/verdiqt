
import json
import random
from pathlib import Path

# 1. Define paths
input_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")
output_dir = Path("ml/datasets/processed/cuad/splits")

# 2. Load the original dataset
with input_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

contracts = dataset["data"]

# 3. Shuffle contracts reproducibly
random.seed(42)

shuffled_contracts = contracts.copy()
random.shuffle(shuffled_contracts)

# 4. Calculate split boundaries
total = len(shuffled_contracts)

train_end = int(total * 0.80)
validation_end = int(total * 0.90)

# 5. Split by contract, not by individual question
train_contracts = shuffled_contracts[:train_end]
validation_contracts = shuffled_contracts[train_end:validation_end]
test_contracts = shuffled_contracts[validation_end:]

# 6. Create output directory
output_dir.mkdir(parents=True, exist_ok=True)

# 7. Save each split
splits = {
    "train": train_contracts,
    "validation": validation_contracts,
    "test": test_contracts
}

for split_name, split_data in splits.items():
    output_path = output_dir / f"{split_name}.json"

    with output_path.open("w", encoding="utf-8") as file:
        json.dump(split_data, file, indent=2, ensure_ascii=False)

    print(f"{split_name}: {len(split_data)} contracts")

print("\nDataset splitting completed!")
