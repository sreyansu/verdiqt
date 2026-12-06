
import json
from pathlib import Path
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

counts = {
    "too_long": 0,
    "whitespace_boundary": 0,
    "no_chunk_coverage": 0,
    "other": 0
}

examples = []

for contract in dataset["data"]:

    for paragraph in contract["paragraphs"]:

        context = paragraph["context"]

        for qa in paragraph["qas"]:

            if qa["is_impossible"]:
                continue

            question = qa["question"]

            encoded = tokenizer(
                question,
                context,
                truncation="only_second",
                max_length=512,
                stride=64,
                return_overflowing_tokens=True,
                return_offsets_mapping=True
            )

            for answer in qa["answers"]:

                text = answer["text"]
                start = answer["answer_start"]
                end = start + len(text)

                if context[start:end] != text:
                    counts["other"] += 1
                    continue

                # Identify non-whitespace boundaries.
                left_trimmed = len(text) - len(text.lstrip())
                right_trimmed = len(text.rstrip())

                meaningful_start = start + left_trimmed
                meaningful_end = start + right_trimmed

                if meaningful_start >= meaningful_end:
                    counts["other"] += 1
                    continue

                # Check whether the meaningful answer fits in any chunk.
                meaningful_covered = False
                exact_covered = False

                for chunk_index in range(len(encoded["input_ids"])):

                    offsets = encoded["offset_mapping"][chunk_index]
                    sequence_ids = encoded.sequence_ids(chunk_index)

                    context_offsets = [
                        (token_start, token_end)
                        for (token_start, token_end), sequence_id
                        in zip(offsets, sequence_ids)
                        if sequence_id == 1 and token_end > token_start
                    ]

                    if not context_offsets:
                        continue

                    chunk_start = min(x[0] for x in context_offsets)
                    chunk_end = max(x[1] for x in context_offsets)

                    if (
                        chunk_start <= meaningful_start
                        and meaningful_end <= chunk_end
                    ):
                        meaningful_covered = True

                    if (
                        chunk_start <= start
                        and end <= chunk_end
                    ):
                        exact_covered = True

                if meaningful_covered:
                    if not exact_covered:
                        counts["whitespace_boundary"] += 1
                        reason = "Whitespace boundary"
                    else:
                        # The earlier script should have aligned this.
                        counts["other"] += 1
                        reason = "Needs further inspection"

                else:
                    answer_token_count = len(
                        tokenizer(
                            text,
                            add_special_tokens=False
                        )["input_ids"]
                    )

                    if answer_token_count > 478:
                        counts["too_long"] += 1
                        reason = "Answer likely exceeds context window"
                    else:
                        counts["no_chunk_coverage"] += 1
                        reason = "No single chunk covers meaningful answer"

                if len(examples) < 20:
                    examples.append({
                        "contract": contract["title"],
                        "question_id": qa["id"],
                        "reason": reason,
                        "answer_tokens": answer_token_count
                        if not meaningful_covered else None,
                        "answer_characters": len(text),
                        "answer_preview": text[:180]
                    })

print("\n" + "=" * 55)
print("UNMATCHED ANSWER DIAGNOSTIC")
print("=" * 55)

print("Too long:", counts["too_long"])
print("Whitespace boundary:", counts["whitespace_boundary"])
print("No chunk coverage:", counts["no_chunk_coverage"])
print("Other:", counts["other"])

print("\nFirst 20 diagnostic examples:")

for example in examples:
    print(json.dumps(example, ensure_ascii=False, indent=2))

print("\nDiagnostic completed!")

