
import json
from pathlib import Path
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

dataset_path = Path("ml/datasets/raw/cuad/CUAD_v1.json")
report_path = Path("ml/datasets/processed/cuad_alignment_diagnostic.json")

with dataset_path.open("r", encoding="utf-8") as file:
    dataset = json.load(file)

counts = {
    "aligned": 0,
    "too_long": 0,
    "crosses_chunk_boundary": 0,
    "whitespace_boundary": 0,
    "no_chunk_coverage": 0,
    "invalid_original_offset": 0,
    "other": 0,
}

unresolved_examples = []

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
                return_offsets_mapping=True,
            )

            for answer in qa["answers"]:
                text = answer["text"]
                start = answer["answer_start"]
                end = start + len(text)

                if context[start:end] != text:
                    counts["invalid_original_offset"] += 1
                    continue

                left_trimmed = len(text) - len(text.lstrip())
                right_trimmed = len(text.rstrip())

                meaningful_start = start + left_trimmed
                meaningful_end = start + right_trimmed

                if meaningful_start >= meaningful_end:
                    counts["other"] += 1
                    continue

                aligned = False
                meaningful_covered = False
                exact_covered = False

                for chunk_index in range(len(encoded["input_ids"])):
                    offsets = encoded["offset_mapping"][chunk_index]
                    sequence_ids = encoded.sequence_ids(chunk_index)

                    context_tokens = [
                        (token_start, token_end)
                        for (token_start, token_end), sequence_id
                        in zip(offsets, sequence_ids)
                        if sequence_id == 1 and token_end > token_start
                    ]

                    if not context_tokens:
                        continue

                    chunk_start = min(token_start for token_start, _ in context_tokens)
                    chunk_end = max(token_end for _, token_end in context_tokens)

                    if (
                        chunk_start <= meaningful_start
                        and meaningful_end <= chunk_end
                    ):
                        meaningful_covered = True

                    if chunk_start <= start and end <= chunk_end:
                        exact_covered = True

                    overlapping_tokens = [
                        (token_start, token_end)
                        for token_start, token_end in context_tokens
                        if token_end > meaningful_start
                        and token_start < meaningful_end
                    ]

                    if not overlapping_tokens:
                        continue

                    first_token_start = overlapping_tokens[0][0]
                    last_token_end = overlapping_tokens[-1][1]

                    if (
                        first_token_start <= meaningful_start
                        and last_token_end >= meaningful_end
                        and chunk_start <= meaningful_start
                        and meaningful_end <= chunk_end
                    ):
                        aligned = True
                        break

                if aligned:
                    counts["aligned"] += 1
                    continue

                if meaningful_covered:
                    if not exact_covered:
                        category = "whitespace_boundary"
                    else:
                        category = "other"

                else:
                    answer_token_count = len(
                        tokenizer(
                            text,
                            add_special_tokens=False,
                        )["input_ids"]
                    )

                    if answer_token_count > 478:
                        category = "too_long"
                    else:
                        category = "crosses_chunk_boundary"

                counts[category] += 1

                if len(unresolved_examples) < 100:
                    unresolved_examples.append({
                        "contract": contract["title"],
                        "question_id": qa["id"],
                        "category": category,
                        "answer_tokens": len(
                            tokenizer(
                                text,
                                add_special_tokens=False,
                            )["input_ids"]
                        ),
                        "answer_characters": len(text),
                        "answer_start": start,
                        "answer_end": end,
                        "answer_preview": text[:300],
                    })

report_path.parent.mkdir(parents=True, exist_ok=True)

report = {
    "tokenizer": "bert-base-uncased",
    "max_length": 512,
    "stride": 64,
    "counts": counts,
    "unresolved_examples": unresolved_examples,
}

with report_path.open("w", encoding="utf-8") as file:
    json.dump(report, file, ensure_ascii=False, indent=2)

print("\n" + "=" * 55)
print("CORRECTED CUAD ALIGNMENT DIAGNOSTIC")
print("=" * 55)

for category, count in counts.items():
    print(f"{category}: {count}")

total = sum(counts.values())
print("\nTotal answer annotations:", total)

if total:
    print(
        "Aligned percentage:",
        f"{counts['aligned'] / total * 100:.2f}%"
    )

print("\nReport saved to:", report_path)
print("Unresolved examples saved:", len(unresolved_examples))
print("\nDiagnostic completed.")
