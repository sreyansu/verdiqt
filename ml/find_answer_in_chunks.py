
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

# Example contract
contract_text = """
The Distributor shall purchase products from the Company.
The Distributor must maintain accurate sales records.
The Company shall provide technical support to the Distributor.
The Distributor shall protect all confidential information.
The agreement shall remain valid for five years.
The Distributor must provide monthly sales reports.
The Company may terminate this agreement following a material breach.
"""

# Example answer
answer = "confidential information"

# Tokenize the document without special tokens
tokens = tokenizer(
    contract_text,
    add_special_tokens=False
)["input_ids"]

# Tokenize the answer
answer_tokens = tokenizer(
    answer,
    add_special_tokens=False
)["input_ids"]

# Chunk settings
chunk_size = 20
overlap = 5
step = chunk_size - overlap

print("Total document tokens:", len(tokens))
print("Answer tokens:", tokenizer.convert_ids_to_tokens(answer_tokens))

# Create chunks and search for the answer
for chunk_number, start in enumerate(
    range(0, len(tokens), step), start=1
):
    end = min(start + chunk_size, len(tokens))
    chunk_tokens = tokens[start:end]

    # Find answer inside this chunk
    for local_start in range(
        len(chunk_tokens) - len(answer_tokens) + 1
    ):
        local_end = local_start + len(answer_tokens)

        if chunk_tokens[local_start:local_end] == answer_tokens:

            print(f"\nAnswer found in Chunk {chunk_number}")
            print("Chunk start:", start)
            print("Chunk end:", end)
            print("Local answer start:", local_start)
            print("Local answer end:", local_end - 1)
            print("Global answer start:", start + local_start)
            print("Global answer end:", start + local_end - 1)

print("\nAnswer search completed!")
