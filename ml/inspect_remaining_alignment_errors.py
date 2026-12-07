
import json
from pathlib import Path
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("bert-base-uncased")

ROOT = Path("ml/datasets/processed/cuad")
SPLITS_DIR = ROOT / "splits"
TOKENIZED_DIR = ROOT / "tokenized"


def inspect_split(split):
    with (SPLITS_DIR / f"{split}.json").open(
        "r", encoding="utf-8"
    ) as f:
        contracts = json.load(f)

    with (TOKENIZED_DIR / f"{split}.json").open(
        "r", encoding="utf-8"
    ) as f:
        features = json.load(f)

    lookup = {}

    for contract in contracts:
        for paragraph in contract["paragraphs"]:
            for qa in paragraph["qas"]:
                lookup[qa["id"]] = {
                    "qa": qa,
                    "context": paragraph["context"]
                }

    print(f"\n{'=' * 25} {split.upper()} {'=' * 25}")

    displayed = 0

    for feature in features:
        if feature["is_impossible"]:
            continue

        original = lookup.get(feature["question_id"])

        if original is None:
            continue

        qa = original["qa"]
        context = original["context"]

        candidates = [
            answer for answer in qa["answers"]
            if answer["text"] == feature["answer_text"]
        ]

        if not candidates:
            continue

        encoded = tokenizer(
            qa["question"],
            context,
            truncation="only_second",
            max_length=512,
            stride=64,
            return_overflowing_tokens=True,
            return_offsets_mapping=True,
            padding="max_length"
        )

        chunk = feature["chunk_index"]

        if chunk >= len(encoded["input_ids"]):
            continue

        offsets = encoded["offset_mapping"][chunk]
        sequence_ids = encoded.sequence_ids(chunk)

        start = feature["start_positions"]
        end = feature["end_positions"]

        selected = [
            offsets[i]
            for i in range(start, end + 1)
            if sequence_ids[i] == 1 and offsets[i][0] < offsets[i][1]
        ]

        if not selected:
            continue

        for answer in candidates:
            answer_start = answer["answer_start"]
            answer_end = answer_start + len(answer["text"])

            first_start = selected[0][0]
            last_end = selected[-1][1]

            if first_start <= answer_start and last_end >= answer_end:
                gaps = []
                cursor = answer_start

                for token_start, token_end in selected:
                    left = max(token_start, answer_start)
                    right = min(token_end, answer_end)

                    if left > cursor:
                        gaps.append(context[cursor:left])

                    cursor = max(cursor, right)

                if cursor < answer_end:
                    gaps.append(context[cursor:answer_end])

                bad_gap = any(not gap.isspace() for gap in gaps)

                extra_before = (
                    context[first_start:answer_start]
                    if first_start < answer_start else ""
                )

                extra_after = (
                    context[answer_end:last_end]
                    if last_end > answer_end else ""
                )

                bad_before = bool(extra_before.strip())
                bad_after = bool(extra_after.strip())

                if bad_gap or bad_before or bad_after:
                    print("\nQuestion:", qa["question"])
                    print("Answer:", repr(answer["text"]))
                    print("Reason:", {
                        "character_gap": bad_gap,
                        "extra_before": bad_before,
                        "extra_after": bad_after
                    })
                    print("Expected offsets:", answer_start, answer_end)
                    print("Selected offsets:", selected[0], selected[-1])
                    print("Extra before:", repr(extra_before))
                    print("Extra after:", repr(extra_after))
                    print("Gaps:", [repr(gap) for gap in gaps])

                    displayed += 1
                    break

            else:
                # A boundary failure: show this example too.
                print("\nQuestion:", qa["question"])
                print("Answer:", repr(answer["text"]))
                print("Expected offsets:", answer_start, answer_end)
                print("Selected offsets:", selected[0], selected[-1])

                displayed += 1
                break

        if displayed >= 10:
            break

    print(f"\nDisplayed {displayed} examples.")


for split in ["train", "validation", "test"]:
    inspect_split(split)

print("\nInspection completed.")
