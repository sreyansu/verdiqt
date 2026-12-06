
import json
from pathlib import Path
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

# Find the question containing 55 annotated answers
target_qa = None
target_context = None

for contract in dataset["data"]:
    for paragraph in contract["paragraphs"]:
        for qa in paragraph["qas"]:
            if len(qa["answers"]) == 55:
                target_qa = qa
                target_context = paragraph["context"]
                break
        if target_qa:
            break
    if target_qa:
        break

if target_qa is None:
    raise ValueError("Could not find the QA with 55 answers.")

encoded = tokenizer(
    target_qa["question"],
    target_context,
    truncation="only_second",
    max_length=512,
    stride=64,
    return_overflowing_tokens=True,
    return_offsets_mapping=True
)

successful = []
unmatched = []

for answer_number, answer in enumerate(target_qa["answers"], start=1):

    answer_text = answer["text"]
    answer_start = answer["answer_start"]
    answer_end = answer_start + len(answer_text)

    # Verify the original annotation against the original context.
    if target_context[answer_start:answer_end] != answer_text:
        unmatched.append(answer_number)
        continue

    aligned = False

    for chunk_index in range(len(encoded["input_ids"])):

        offsets = encoded["offset_mapping"][chunk_index]
        sequence_ids = encoded.sequence_ids(chunk_index)

        answer_tokens = []

        for token_index, ((token_start, token_end), sequence_id) in enumerate(
            zip(offsets, sequence_ids)
        ):
            if sequence_id != 1:
                continue

            # Select context tokens overlapping the answer characters.
            if token_start < answer_end and token_end > answer_start:
                answer_tokens.append(token_index)

        if not answer_tokens:
            continue

        first_token = answer_tokens[0]
        last_token = answer_tokens[-1]

        first_offset = offsets[first_token]
        last_offset = offsets[last_token]

        # Check that the selected tokens cover both answer boundaries.
        start_covered = (
            first_offset[0] <= answer_start < first_offset[1]
        )

        end_covered = (
            last_offset[0] < answer_end <= last_offset[1]
        )

        if start_covered and end_covered:
            successful.append(answer_number)
            aligned = True
            break

    if not aligned:
        unmatched.append(answer_number)

print("=" * 55)
print("OFFSET-BASED ALIGNMENT RESULTS")
print("=" * 55)

print("Total answers:", len(target_qa["answers"]))
print("Successfully aligned:", len(successful))
print("Unmatched:", len(unmatched))

print("\nSuccessful answer numbers:")
print(successful)

print("\nUnmatched answer numbers:")
print(unmatched)

print("\nAlignment test completed!")

