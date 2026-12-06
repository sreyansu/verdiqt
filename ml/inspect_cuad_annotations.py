
import json
from pathlib import Path

# Load original CUAD dataset
dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

# Select the first contract
contract = dataset["data"][0]
paragraph = contract["paragraphs"][0]

print("=" * 50)
print("ORIGINAL CUAD ANNOTATION")
print("=" * 50)

print("\nContract:", contract["title"])

print("\nParagraph keys:")
print(list(paragraph.keys()))

# Select the first question
qa = paragraph["qas"][0]

print("\nQuestion ID:", qa["id"])
print("Question:", qa["question"])

print("\nOther annotation fields:")
print({
    key: value
    for key, value in qa.items()
    if key not in ["id", "question", "answers"]
})

# Inspect answer annotations
print("\nAnswers:")

for index, answer in enumerate(qa["answers"], start=1):

    answer_text = answer["text"]
    answer_start = answer["answer_start"]
    answer_end = answer_start + len(answer_text)

    print(f"\nAnswer {index}")
    print("Text:", answer_text)
    print("Start character:", answer_start)
    print("End character:", answer_end)

    # Verify against original context
    extracted = paragraph["context"][answer_start:answer_end]

    print("Original context match:", extracted == answer_text)

print("\nAnnotation inspection completed!")
