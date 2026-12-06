
import json
from pathlib import Path
from transformers import AutoTokenizer

# Load the pretrained tokenizer
tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

# Load the first contract from CUAD
dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

contract = dataset["data"][0]
paragraph = contract["paragraphs"][0]
qa = paragraph["qas"][0]

context = paragraph["context"]
question = qa["question"]
answer = qa["answers"][0]["text"]

# Tokenize the contract question and context together
encoded = tokenizer(
    question,
    context,
    truncation=True,
    max_length=512
)

print("CONTRACT:", contract["title"])
print("\nQUESTION:", question)
print("ANSWER:", answer)

print("\nQUESTION TOKENS:")
print(tokenizer.tokenize(question))

print("\nANSWER TOKENS:")
print(tokenizer.tokenize(answer))

print("\nTOTAL INPUT TOKENS:")
print(len(encoded["input_ids"]))

print("\nFIRST 20 TOKEN IDs:")
print(encoded["input_ids"][:20])



# Check whether the answer appears in the retained input
answer_tokens = tokenizer.tokenize(answer)

input_tokens = tokenizer.convert_ids_to_tokens(encoded["input_ids"])

print("\n--- ANSWER PRESENCE CHECK ---")
print("Answer tokens:", answer_tokens)

answer_found = any(
    input_tokens[i:i + len(answer_tokens)] == answer_tokens
    for i in range(len(input_tokens) - len(answer_tokens) + 1)
)

print("Answer present in tokenized input:", answer_found)

# Display special tokens
print("\n--- SPECIAL TOKENS ---")
print("CLS token:", tokenizer.cls_token)
print("SEP token:", tokenizer.sep_token)
print("PAD token:", tokenizer.pad_token)


# Find the exact answer token positions

# Tokenize question and context while preserving character offsets
full_encoding = tokenizer(
    question,
    context,
    truncation=True,
    max_length=512,
    return_offsets_mapping=True
)

offsets = full_encoding["offset_mapping"]
sequence_ids = full_encoding.sequence_ids()

answer_start = paragraph["qas"][0]["answers"][0]["answer_start"]
answer_end = answer_start + len(answer)

start_token = None
end_token = None

for index, (start, end) in enumerate(offsets):
    # sequence_id 1 means this token belongs to the contract context
    if sequence_ids[index] == 1:
        if start <= answer_start < end:
            start_token = index

        if start < answer_end <= end:
            end_token = index

print("\n--- ANSWER TOKEN POSITIONS ---")
print("Character start:", answer_start)
print("Character end:", answer_end)
print("Start token index:", start_token)
print("End token index:", end_token)

if start_token is not None and end_token is not None:
    print(
        "Extracted answer:",
        tokenizer.decode(
            full_encoding["input_ids"][start_token:end_token + 1]
        )
    )
else:
    print("Answer not fully present in this tokenized input.")


# Verify the extracted answer against the original annotation

if start_token is not None and end_token is not None:
    extracted_text = tokenizer.decode(
        full_encoding["input_ids"][start_token:end_token + 1]
    )

    expected_text = tokenizer.convert_tokens_to_string(
        tokenizer.tokenize(answer)
    )

    print("\n--- AUTOMATIC ALIGNMENT VERIFICATION ---")
    print("Expected:", expected_text)
    print("Extracted:", extracted_text)

    if extracted_text.strip() == expected_text.strip():
        print("SUCCESS: Answer alignment verified!")
    else:
        print("WARNING: Answer alignment mismatch!")
else:
    print("WARNING: Cannot verify answer alignment.")
