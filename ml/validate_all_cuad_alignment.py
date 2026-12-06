
import json
from pathlib import Path
from transformers import AutoTokenizer

# --------------------------------------------------
# 1. Load tokenizer and raw dataset
# --------------------------------------------------

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

# --------------------------------------------------
# 2. Counters
# --------------------------------------------------

total_questions = 0
answerable_questions = 0
unanswerable_questions = 0

total_answers = 0
successfully_aligned = 0
unmatched_answers = 0
invalid_original_offsets = 0

failed_examples = []

# --------------------------------------------------
# 3. Process every contract and question
# --------------------------------------------------

for contract_index, contract in enumerate(dataset["data"]):

    contract_title = contract["title"]

    for paragraph in contract["paragraphs"]:

        context = paragraph["context"]

        for qa in paragraph["qas"]:

            total_questions += 1

            question = qa["question"]
            answers = qa["answers"]

            if qa["is_impossible"]:
                unanswerable_questions += 1
                continue

            answerable_questions += 1

            # Tokenize the question and full context.
            encoded = tokenizer(
                question,
                context,
                truncation="only_second",
                max_length=512,
                stride=64,
                return_overflowing_tokens=True,
                return_offsets_mapping=True
            )

            # --------------------------------------------------
            # 4. Validate each annotated answer
            # --------------------------------------------------

            for answer_index, answer in enumerate(answers):

                total_answers += 1

                answer_text = answer["text"]
                answer_start = answer["answer_start"]
                answer_end = answer_start + len(answer_text)

                # First verify the original character offsets.
                if context[answer_start:answer_end] != answer_text:

                    invalid_original_offsets += 1
                    unmatched_answers += 1

                    if len(failed_examples) < 20:
                        failed_examples.append({
                            "contract": contract_title,
                            "question_id": qa["id"],
                            "answer_index": answer_index,
                            "reason": "Original character offset mismatch",
                            "answer": answer_text
                        })

                    continue

                aligned = False

                # Check all overflow chunks.
                for chunk_index in range(len(encoded["input_ids"])):

                    offsets = encoded["offset_mapping"][chunk_index]
                    sequence_ids = encoded.sequence_ids(chunk_index)

                    answer_tokens = []

                    for token_index, ((token_start, token_end), sequence_id) in enumerate(
                        zip(offsets, sequence_ids)
                    ):

                        if sequence_id != 1:
                            continue

                        # Find tokens overlapping the answer characters.
                        if (
                            token_start < answer_end
                            and token_end > answer_start
                        ):
                            answer_tokens.append(token_index)

                    if not answer_tokens:
                        continue

                    first_token = answer_tokens[0]
                    last_token = answer_tokens[-1]

                    first_offset = offsets[first_token]
                    last_offset = offsets[last_token]

                    start_covered = (
                        first_offset[0] <= answer_start < first_offset[1]
                    )

                    end_covered = (
                        last_offset[0] < answer_end <= last_offset[1]
                    )

                    if start_covered and end_covered:
                        aligned = True
                        break

                if aligned:
                    successfully_aligned += 1
                else:
                    unmatched_answers += 1

                    if len(failed_examples) < 20:
                        failed_examples.append({
                            "contract": contract_title,
                            "question_id": qa["id"],
                            "answer_index": answer_index,
                            "reason": "Could not map answer to a token chunk",
                            "answer": answer_text
                        })

    # Progress indicator
    if (contract_index + 1) % 50 == 0:
        print(
            f"Processed {contract_index + 1}/"
            f"{len(dataset['data'])} contracts..."
        )

# --------------------------------------------------
# 5. Print final report
# --------------------------------------------------

print("\n" + "=" * 60)
print("FULL CUAD TOKEN ALIGNMENT VALIDATION")
print("=" * 60)

print("Total contracts:", len(dataset["data"]))
print("Total questions:", total_questions)

print("Answerable questions:", answerable_questions)
print("Unanswerable questions:", unanswerable_questions)

print("\nTotal annotated answers:", total_answers)
print("Successfully aligned:", successfully_aligned)
print("Unmatched answers:", unmatched_answers)
print("Invalid original offsets:", invalid_original_offsets)

if total_answers:
    success_rate = successfully_aligned / total_answers * 100
    print(f"Alignment success rate: {success_rate:.2f}%")

print("\nFirst failed examples:")

if failed_examples:
    for example in failed_examples:
        print(json.dumps(example, ensure_ascii=False, indent=2))
else:
    print("None")

print("\nValidation completed!")
