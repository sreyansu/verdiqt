
import json
from pathlib import Path
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

# Find the question with 55 answers
for contract in dataset["data"]:
    for paragraph in contract["paragraphs"]:
        for qa in paragraph["qas"]:
            if len(qa["answers"]) == 55:
                target_contract = contract
                target_paragraph = paragraph
                target_qa = qa
                break
        else:
            continue
        break
    else:
        continue
    break

# Select answer #3
answer = target_qa["answers"][2]

question = target_qa["question"]
context = target_paragraph["context"]

answer_start = answer["answer_start"]
answer_end = answer_start + len(answer["text"])

encoded = tokenizer(
    question,
    context,
    truncation="only_second",
    max_length=512,
    stride=64,
    return_overflowing_tokens=True,
    return_offsets_mapping=True
)

print("=" * 55)
print("TOKEN OFFSET DIAGNOSTIC")
print("=" * 55)

print("Answer:", repr(answer["text"]))
print("Character range:", answer_start, answer_end)

found_candidate = False

for chunk_index in range(len(encoded["input_ids"])):

    offsets = encoded["offset_mapping"][chunk_index]
    sequence_ids = encoded.sequence_ids(chunk_index)

    context_offsets = [
        (index, start, end)
        for index, ((start, end), seq_id)
        in enumerate(zip(offsets, sequence_ids))
        if seq_id == 1
    ]

    if not context_offsets:
        continue

    chunk_start = min(start for _, start, _ in context_offsets)
    chunk_end = max(end for _, _, end in context_offsets)

    if chunk_start <= answer_start and answer_end <= chunk_end:

        found_candidate = True

        print("\nCandidate chunk:", chunk_index + 1)

        print("\nTokens around answer:")

        for index, start, end in context_offsets:

            if start <= answer_end + 20 and end >= answer_start - 20:

                token = tokenizer.convert_ids_to_tokens(
                    encoded["input_ids"][chunk_index][index]
                )

                print(
                    f"Token index: {index:3} | "
                    f"Offset: ({start}, {end}) | "
                    f"Text: {token!r}"
                )

        print("\nOriginal answer:")
        print(repr(context[answer_start:answer_end]))

        print("\nAnswer character boundaries:")
        print("Start:", answer_start)
        print("End:", answer_end)

        break

if not found_candidate:
    print("\nNo single chunk contains the complete answer range.")

print("\nOffset diagnostic completed!")
