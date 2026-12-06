
import json
from pathlib import Path

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

for contract in dataset["data"]:
    for paragraph in contract["paragraphs"]:
        for qa in paragraph["qas"]:

            if len(qa["answers"]) == 55:

                print("=" * 55)
                print("QUESTION WITH 55 ANSWERS")
                print("=" * 55)

                print("\nContract:", contract["title"])
                print("Question ID:", qa["id"])
                print("Question:", qa["question"])
                print("Answerable:", not qa["is_impossible"])
                print("Number of answers:", len(qa["answers"]))

                print("\nFIRST FIVE ANSWERS")
                
                for index, answer in enumerate(qa["answers"][:5], start=1):
                    start = answer["answer_start"]
                    text = answer["text"]
                    end = start + len(text)

                    extracted = paragraph["context"][start:end]

                    print(f"\nAnswer {index}")
                    print("Text:", text)
                    print("Start:", start)
                    print("End:", end)
                    print("Position verified:", extracted == text)

                break
        else:
            continue
        break
    else:
        continue
    break
else:
    print("No question with exactly 55 answers found.")

