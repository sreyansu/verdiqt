
import json
from pathlib import Path
from transformers import AutoTokenizer

# Load tokenizer
tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

# Load CUAD dataset
dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

# Select first contract and first question
contract = dataset["data"][0]
paragraph = contract["paragraphs"][0]
qa = paragraph["qas"][0]

question = qa["question"]
context = paragraph["context"]

# Create overlapping input windows
encoded = tokenizer(
    question,
    context,
    truncation="only_second",
    max_length=512,
    stride=64,
    return_overflowing_tokens=True,
    return_offsets_mapping=True
)

print("=" * 50)
print("OVERFLOW CHUNKING EXPERIMENT")
print("=" * 50)

print("Contract:", contract["title"])
print("Question:", question)
print("Original context characters:", len(context))
print("Number of chunks:", len(encoded["input_ids"]))

for index, input_ids in enumerate(encoded["input_ids"]):

    tokens = tokenizer.convert_ids_to_tokens(input_ids)

    print(f"\nCHUNK {index + 1}")
    print("Total input tokens:", len(input_ids))
    print("First 15 tokens:", tokens[:15])
    print("Context token count:", sum(
        sequence_id == 1
        for sequence_id in encoded.sequence_ids(index)
    ))

print("\nOverflow experiment completed!")

