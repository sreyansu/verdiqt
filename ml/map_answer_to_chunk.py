
import json
from pathlib import Path
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

contract = dataset["data"][0]
paragraph = contract["paragraphs"][0]
qa = paragraph["qas"][0]

question = qa["question"]
context = paragraph["context"]

answer = qa["answers"][0]
answer_text = answer["text"]

answer_start = answer["answer_start"]
answer_end = answer_start + len(answer_text)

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
print("ANSWER-TO-CHUNK ALIGNMENT")
print("=" * 50)

print("Expected answer:", answer_text)
print("Original character range:", answer_start, "-", answer_end)

answer_found = False

for chunk_index in range(len(encoded["input_ids"])):

    offsets = encoded["offset_mapping"][chunk_index]
    sequence_ids = encoded.sequence_ids(chunk_index)

    start_token = None
    end_token = None

    for token_index, (start, end) in enumerate(offsets):

        # Sequence ID 1 represents contract context
        if sequence_ids[token_index] != 1:
            continue

        if start <= answer_start < end:
            start_token = token_index

        if start < answer_end <= end:
            end_token = token_index

    if start_token is not None and end_token is not None:

        predicted_tokens = encoded["input_ids"][chunk_index][
            start_token:end_token + 1
        ]

        extracted_answer = tokenizer.decode(
            predicted_tokens,
            skip_special_tokens=True
        )

        print("\nAnswer found!")
        print("Chunk number:", chunk_index + 1)
        print("Start token index:", start_token)
        print("End token index:", end_token)
        print("Extracted answer:", extracted_answer)

        print(
            "Alignment verified:",
            extracted_answer.strip().lower() == answer_text.strip().lower()
        )

        answer_found = True
        break

if not answer_found:
    print("\nAnswer was not completely found in any chunk.")

print("\nAlignment experiment completed!")
