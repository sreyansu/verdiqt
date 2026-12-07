
import json
from pathlib import Path
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

base_dir = Path("ml/datasets/processed/cuad/tokenized")

for split in ["train", "validation", "test"]:

    with (base_dir / f"{split}.json").open(
        "r", encoding="utf-8"
    ) as file:
        features = json.load(file)

    checked = 0
    matched = 0
    mismatches = []

    for feature in features:

        if feature["is_impossible"]:
            continue

        start = feature["start_positions"]
        end = feature["end_positions"]

        predicted_tokens = feature["input_ids"][start:end + 1]

        reconstructed = tokenizer.decode(
            predicted_tokens,
            skip_special_tokens=True
        ).strip().lower()

        expected = feature["answer_text"].strip().lower()

        checked += 1

        if reconstructed == expected:
            matched += 1
        elif len(mismatches) < 10:
            mismatches.append({
                "expected": expected[:150],
                "reconstructed": reconstructed[:150],
            })

    print(f"\n--- {split.upper()} ---")
    print("Checked:", checked)
    print("Exact reconstruction matches:", matched)
    print("Mismatches:", checked - matched)

    for item in mismatches:
        print(json.dumps(item, ensure_ascii=False, indent=2))

print("\nAnswer reconstruction test completed.")
