
import json
import re
from pathlib import Path

input_dir = Path("ml/datasets/processed/cuad/splits")
output_dir = Path("ml/datasets/processed/cuad/cleaned")

output_dir.mkdir(parents=True, exist_ok=True)


def clean_text(text):
    # Replace repeated whitespace with a single space
    text = re.sub(r"\s+", " ", text)

    return text.strip()


for split_name in ["train", "validation", "test"]:

    input_file = input_dir / f"{split_name}.json"

    with input_file.open("r", encoding="utf-8") as file:
        contracts = json.load(file)

    cleaned_samples = []
    invalid_annotations = 0

    for contract in contracts:
        for paragraph in contract["paragraphs"]:

            context = paragraph["context"]

            for qa in paragraph["qas"]:
                for answer in qa["answers"]:

                    answer_text = answer["text"]
                    answer_start = answer["answer_start"]

                    # Validate annotation against ORIGINAL context
                    actual_text = context[
                        answer_start:
                        answer_start + len(answer_text)
                    ]

                    if actual_text != answer_text:
                        invalid_annotations += 1
                        continue

                    cleaned_samples.append({
                        "contract_title": contract["title"],
                        "question": clean_text(qa["question"]),
                        "context": clean_text(context),
                        "answer": clean_text(answer_text)
                    })

    output_file = output_dir / f"{split_name}.json"

    with output_file.open("w", encoding="utf-8") as file:
        json.dump(
            cleaned_samples,
            file,
            indent=2,
            ensure_ascii=False
        )

    print(f"\n{split_name.upper()}")
    print("Valid samples:", len(cleaned_samples))
    print("Invalid annotations:", invalid_annotations)

print("\nData cleaning completed!")
