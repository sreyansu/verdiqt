
import json
from pathlib import Path
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

# Find the question containing 55 answers
target_contract = None
target_paragraph = None
target_qa = None

for contract in dataset["data"]:
    for paragraph in contract["paragraphs"]:
        for qa in paragraph["qas"]:
            if len(qa["answers"]) == 55:
                target_contract = contract
                target_paragraph = paragraph
                target_qa = qa
                break
        if target_qa:
            break
    if target_qa:
        break

if target_qa is None:
    raise ValueError("Question with 55 answers was not found.")

question = target_qa["question"]
context = target_paragraph["context"]

encoded = tokenizer(
    question,
    context,
    truncation="only_second",
    max_length=512,
    stride=64,
    return_overflowing_tokens=True,
    return_offsets_mapping=True
)

unmatched = []

for answer_number, answer in enumerate(target_qa["answers"], start=1):

    answer_start = answer["answer_start"]
    answer_end = answer_start + len(answer["text"])

    found = False

    for chunk_index in range(len(encoded["input_ids"])):

        offsets = encoded["offset_mapping"][chunk_index]
        sequence_ids = encoded.sequence_ids(chunk_index)

        start_token = None
        end_token = None

        for token_index, (start, end) in enumerate(offsets):

            if sequence_ids[token_index] != 1:
                continue

            if start <= answer_start < end:
                start_token = token_index

            if start < answer_end <= end:
                end_token = token_index

        if start_token is not None and end_token is not None:
            predicted_ids = encoded["input_ids"][chunk_index][
                start_token:end_token + 1
            ]

            extracted = tokenizer.decode(
                predicted_ids,
                skip_special_tokens=True
            )

            if extracted.strip().lower() == answer["text"].strip().lower():
                found = True
                break

    if not found:
        unmatched.append({
            "number": answer_number,
            "text": answer["text"],
            "start": answer_start,
            "end": answer_end,
            "length": len(answer["text"]),
            "original_context_match": (
                context[answer_start:answer_end] == answer["text"]
            )
        })

print("=" * 55)
print("UNMATCHED ANSWER DIAGNOSTICS")
print("=" * 55)

for item in unmatched:

    print(f"\nAnswer #{item['number']}")
    print("Text:", repr(item["text"]))
    print("Start:", item["start"])
    print("End:", item["end"])
    print("Character length:", item["length"])
    print("Original context match:", item["original_context_match"])

print("\nTotal unmatched:", len(unmatched))
