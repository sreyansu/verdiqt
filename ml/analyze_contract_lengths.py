
import json
from pathlib import Path
from transformers import AutoTokenizer

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

contract_lengths = []

for contract in dataset["data"]:

    full_text = "\n".join(
        paragraph["context"]
        for paragraph in contract["paragraphs"]
    )

    token_count = len(
        tokenizer(
            full_text,
            add_special_tokens=False
        )["input_ids"]
    )

    contract_lengths.append(token_count)

contract_lengths.sort()

total = len(contract_lengths)

print("=" * 50)
print("CONTRACT TOKEN LENGTH ANALYSIS")
print("=" * 50)

print("Total contracts:", total)
print("Shortest contract:", contract_lengths[0])
print("Longest contract:", contract_lengths[-1])

print(
    "Average tokens:",
    round(sum(contract_lengths) / total)
)

print("Median tokens:", contract_lengths[total // 2])

print("\nCONTRACT LENGTH DISTRIBUTION")

for limit in [512, 1024, 2048, 4096, 8192, 16384]:
    count = sum(length <= limit for length in contract_lengths)

    print(
        f"Contracts with <= {limit} tokens: "
        f"{count} ({count / total * 100:.2f}%)"
    )

print("\nAnalysis completed!")
