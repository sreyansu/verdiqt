
import json
from pathlib import Path
from transformers import AutoTokenizer

MODEL_NAME = "bert-base-uncased"
MAX_LENGTH = 512
STRIDE = 64

tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

ROOT = Path("ml/datasets/processed/cuad")
SPLITS_DIR = ROOT / "splits"
TOKENIZED_DIR = ROOT / "tokenized"


def check_candidate(feature, answer, question, context):
    answer_text = answer["text"]
    start_char = answer["answer_start"]
    end_char = start_char + len(answer_text)

    # Verify the original annotation against the original context.
    if context[start_char:end_char] != answer_text:
        return False, "original_text_mismatch"

    encoded = tokenizer(
        question,
        context,
        truncation="only_second",
        max_length=MAX_LENGTH,
        stride=STRIDE,
        return_overflowing_tokens=True,
        return_offsets_mapping=True,
        padding="max_length"
    )

    chunk_index = feature["chunk_index"]

    if chunk_index >= len(encoded["input_ids"]):
        return False, "invalid_chunk_index"

    offsets = encoded["offset_mapping"][chunk_index]
    sequence_ids = encoded.sequence_ids(chunk_index)

    selected_start = feature["start_positions"]
    selected_end = feature["end_positions"]

    if selected_start > selected_end:
        return False, "invalid_token_positions"

    selected_offsets = []

    for index in range(selected_start, selected_end + 1):
        if sequence_ids[index] != 1:
            return False, "selected_token_not_context"

        token_start, token_end = offsets[index]

        if token_start < token_end:
            selected_offsets.append((token_start, token_end))

    if not selected_offsets:
        return False, "no_valid_token_offsets"

    # The selected tokens must cover the complete answer.
    first_start = selected_offsets[0][0]
    last_end = selected_offsets[-1][1]

    if first_start > start_char:
        return False, "incorrect_start_boundary"

    if last_end < end_char:
        return False, "incorrect_end_boundary"

    # Any uncovered characters between token offsets must be whitespace.
    cursor = start_char

    for token_start, token_end in selected_offsets:
        if token_end <= start_char or token_start >= end_char:
            continue

        overlap_start = max(token_start, start_char)
        overlap_end = min(token_end, end_char)

        if overlap_start > cursor:
            gap = context[cursor:overlap_start]

            if not gap.isspace():
                return False, "non_whitespace_character_gap"

        cursor = max(cursor, overlap_end)

    if cursor < end_char:
        gap = context[cursor:end_char]

        if not gap.isspace():
            return False, "incomplete_character_coverage"

    # Check that tokens do not extend beyond the answer into
    # non-whitespace text.
    if first_start < start_char:
        extra = context[first_start:start_char]

        if not extra.isspace():
            return False, "extra_text_before_answer"

    if last_end > end_char:
        extra = context[end_char:last_end]

        if not extra.isspace():
            return False, "extra_text_after_answer"

    return True, "valid"


for split in ["train", "validation", "test"]:
    print(f"\n--- {split.upper()} ---")

    with (SPLITS_DIR / f"{split}.json").open(
        "r", encoding="utf-8"
    ) as file:
        contracts = json.load(file)

    with (TOKENIZED_DIR / f"{split}.json").open(
        "r", encoding="utf-8"
    ) as file:
        features = json.load(file)

    question_lookup = {}

    for contract in contracts:
        for paragraph in contract["paragraphs"]:
            for qa in paragraph["qas"]:
                question_lookup[qa["id"]] = {
                    "qa": qa,
                    "context": paragraph["context"]
                }

    counts = {}
    total = 0
    examples = []

    for feature in features:
        if feature["is_impossible"]:
            continue

        total += 1

        original = question_lookup.get(feature["question_id"])

        if original is None:
            reason = "original_question_not_found"
        else:
            qa = original["qa"]
            context = original["context"]

            # Try all matching answer annotations. This avoids
            # incorrectly choosing the first repeated answer text.
            candidates = [
                answer
                for answer in qa["answers"]
                if answer["text"] == feature["answer_text"]
            ]

            if not candidates:
                reason = "answer_annotation_not_found"
            else:
                reasons = []

                valid = False

                for answer in candidates:
                    candidate_valid, candidate_reason = check_candidate(
                        feature,
                        answer,
                        qa["question"],
                        context
                    )

                    if candidate_valid:
                        valid = True
                        break

                    reasons.append(candidate_reason)

                if valid:
                    reason = "valid"
                else:
                    reason = reasons[0]

        counts[reason] = counts.get(reason, 0) + 1

        if reason != "valid" and len(examples) < 5:
            examples.append({
                "question_id": feature["question_id"],
                "answer": feature["answer_text"][:120],
                "reason": reason,
                "chunk_index": feature["chunk_index"],
                "start_positions": feature["start_positions"],
                "end_positions": feature["end_positions"]
            })

    valid_count = counts.get("valid", 0)

    print("Answer features checked:", total)
    print("Valid character alignments:", valid_count)
    print("Invalid alignments:", total - valid_count)

    print("\nDetailed results:")

    for reason, count in sorted(counts.items()):
        print(f"{reason}: {count}")

    if total:
        print(
            f"\nAlignment accuracy: "
            f"{valid_count / total * 100:.2f}%"
        )

    if examples:
        print("\nSample invalid examples:")

        for example in examples:
            print(json.dumps(example, indent=2))

print("\nCharacter-span validation completed.")
