
from transformers import AutoTokenizer

# ==========================================
# STEP 1: LOAD THE TOKENIZER
# ==========================================

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")


# ==========================================
# STEP 2: EXAMPLE LEGAL CONTRACT
# ==========================================

contract_text = """
The Distributor shall purchase products from the Company.
The Distributor must maintain accurate sales records.
The Company shall provide technical support to the Distributor.
The Distributor shall protect all confidential information.
The agreement shall remain valid for five years.
The Distributor must provide monthly sales reports.
The Company may terminate this agreement following a material breach.
"""


# ==========================================
# STEP 3: CONVERT TEXT INTO TOKEN IDs
# ==========================================

tokens = tokenizer(
    contract_text,
    add_special_tokens=False
)["input_ids"]

print("=" * 50)
print("DOCUMENT TOKENIZATION")
print("=" * 50)

print("Total tokens:", len(tokens))


# ==========================================
# STEP 4: DEFINE CHUNK SETTINGS
# ==========================================

chunk_size = 20
overlap = 5

# Each new chunk starts 15 tokens after the previous one
step = chunk_size - overlap

print("\nChunk size:", chunk_size)
print("Overlap:", overlap)
print("Step:", step)


# ==========================================
# STEP 5: CREATE OVERLAPPING CHUNKS
# ==========================================

chunks = []

for start in range(0, len(tokens), step):

    # Calculate the ending position
    end = min(start + chunk_size, len(tokens))

    # Extract the tokens belonging to this chunk
    chunk_tokens = tokens[start:end]

    # Stop if no tokens remain
    if not chunk_tokens:
        break

    # Store chunk information
    chunks.append({
        "chunk_number": len(chunks) + 1,
        "start_token": start,
        "end_token": end,
        "tokens": chunk_tokens
    })


# ==========================================
# STEP 6: DISPLAY EACH CHUNK
# ==========================================

print("\n" + "=" * 50)
print("CHUNK DETAILS")
print("=" * 50)

for chunk in chunks:

    chunk_text = tokenizer.decode(chunk["tokens"])

    print(f"\nCHUNK {chunk['chunk_number']}")

    print("Start token:", chunk["start_token"])
    print("End token:", chunk["end_token"])
    print("Token count:", len(chunk["tokens"]))

    print("Text:")
    print(chunk_text)


# ==========================================
# STEP 7: DISPLAY CHUNK SUMMARY
# ==========================================

print("\n" + "=" * 50)
print("CHUNK SUMMARY")
print("=" * 50)

print("Total document tokens:", len(tokens))
print("Total chunks created:", len(chunks))

for chunk in chunks:

    print(
        f"Chunk {chunk['chunk_number']}: "
        f"Tokens {chunk['start_token']} "
        f"to {chunk['end_token'] - 1}"
    )

print("\nChunking completed successfully!")
