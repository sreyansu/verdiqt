
import json
from pathlib import Path

# Locate the original CUAD dataset
dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

# Open and read the JSON file
with dataset_path.open("r", encoding="utf-8") as file:
    data = json.load(file)

# Display basic information
print("Dataset loaded successfully!")
print("Top-level data type:", type(data).__name__)
print("Top-level keys:", list(data.keys()))


# Inspect the actual dataset records
print("\nDataset version:", data["version"])

records = data["data"]

print("Number of records:", len(records))
print("First record keys:", list(records[0].keys()))

# Display the first record's title
print("First contract title:", records[0].get("title"))


# Explore the first contract
first_contract = records[0]

print("\n--- FIRST CONTRACT ---")
print("Title:", first_contract["title"])

paragraphs = first_contract["paragraphs"]

print("Number of paragraphs:", len(paragraphs))

# Inspect the first paragraph
first_paragraph = paragraphs[0]

print("\n--- FIRST PARAGRAPH ---")
print("Available keys:", list(first_paragraph.keys()))
print("Paragraph text:")
print(first_paragraph["context"][:1000])


# Explore questions and annotations
qas = first_paragraph["qas"]

print("\n--- ANNOTATION DETAILS ---")
print("Number of questions:", len(qas))

# Display the first three questions
for index, qa in enumerate(qas[:3], start=1):
    print(f"\nQuestion {index}:")
    print("Question ID:", qa["id"])
    print("Question:", qa["question"])
    print("Answer count:", len(qa["answers"]))
    
    if qa["answers"]:
        print("First answer:", qa["answers"][0])



# Verify the first annotation against the original text
qa = qas[0]
answer = qa["answers"][0]

answer_text = answer["text"]
answer_start = answer["answer_start"]

actual_text = first_paragraph["context"][
    answer_start : answer_start + len(answer_text)
]

print("\n--- ANNOTATION VERIFICATION ---")
print("Expected answer:", answer_text)
print("Text found at position:", actual_text)
print("Annotation matches:", actual_text == answer_text)
