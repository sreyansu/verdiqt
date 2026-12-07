
import json
from pathlib import Path
from collections import Counter
from transformers import AutoTokenizer

MODEL_NAME = "bert-base-uncased"

BASE_DIR = Path("ml/datasets/processed/cuad")
SPLIT_DIR = BASE_DIR / "splits"
TOKENIZED_DIR = BASE_DIR / "tokenized_v3"

tokenizer = AutoTokenizer.from_pretrained(
    MODEL_NAME,
    use_fast=True
)


def load_json(path):
    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def build_qa_lookup(contracts):
    lookup = {}

    for contract in contracts:
        for paragraph in contract["paragraphs"]:
            for qa in paragraph["qas"]:
                lookup[qa["id"]] = {
                    "context": paragraph["context"],
                    "answers": qa["answers"],
                    "question": qa["question"],
                    "is_impossible": qa["is_impossible"],
                }

    return lookup


def validate_feature(feature, qa_lookup):
    qa = qa_lookup.get(feature["question_id"])

    if qa is None:
        return "missing_qa"

    if feature["is_impossible"]:
        if not qa["is_impossible"]:
            return "impossible_flag_mismatch"
        return "unanswerable"

    if qa["is_impossible"]:
        return "impossible_flag_mismatch"

    context = qa["context"]
    question = qa["question"]
    answer_text = feature["answer_text"]

    start = feature["start_positions"]
    end = feature["end_positions"]

    encoded = tokenizer(
        question,
        context,
        truncation=False,
        return_offsets_mapping=True,
        return_token_type_ids=True,
    )

    offsets = encoded["offset_mapping"]
    sequence_ids = encoded.sequence_ids()

    if not (0 <= start < len(offsets) and 0 <= end < len(offsets)):
        return "token_index_out_of_range"

    if sequence_ids[start] != 1 or sequence_ids[end] != 1:
        return "label_not_in_context"

    matching_answers = [
        answer for answer in qa["answers"]
        if answer["text"] == answer_text
    ]

    if not matching_answers:
        return "answer_not_in_original_qa"

    for answer in matching_answers:
        answer_start = answer["answer_start"]
        answer_end = answer_start + len(answer_text)

        if context[answer_start:answer_end] != answer_text:
            continue

        token_start = offsets[start][0]
        token_end = offsets[end][1]

        if token_start > answer_start or token_end < answer_end:
            continue

        if context[token_start:answer_start].strip():
            continue

        if context[answer_end:token_end].strip():
            continue

        covered = set()

        for index in range(start, end + 1):
            if sequence_ids[index] != 1:
                continue

            token_char_start, token_char_end = offsets[index]

            for char_index in range(
                max(token_char_start, answer_start),
                min(token_char_end, answer_end),
            ):
                covered.add(char_index)

        required = {
            index
            for index in range(answer_start, answer_end)
            if not context[index].isspace()
        }

        if required.issubset(covered):
            return "valid"

    return "character_span_mismatch"


def validate_split(split_name):
    contracts = load_json(SPLIT_DIR / f"{split_name}.json")
    features = load_json(TOKENIZED_DIR / f"{split_name}.json")

    qa_lookup = build_qa_lookup(contracts)
    results = Counter()

    for feature in features:
        result = validate_feature(feature, qa_lookup)
        results[result] += 1

    answerable_total = sum(
        count for category, count in results.items()
        if category != "unanswerable"
    )

    invalid_total = answerable_total - results["valid"]

    print(f"\n{split_name.upper()}")
    print("-" * 45)
    print("Total features:", len(features))
    print("Valid answer spans:", results["valid"])
    print("Invalid answer spans:", invalid_total)
    print("Unanswerable features:", results["unanswerable"])

    for category, count in results.items():
        if category not in ("valid", "unanswerable"):
            print(f"  {category}: {count}")

    return results


def main():
    totals = Counter()

    for split_name in ("train", "validation", "test"):
        totals.update(validate_split(split_name))

    answerable_total = sum(
        count for category, count in totals.items()
        if category != "unanswerable"
    )

    valid = totals["valid"]

    print("\n" + "=" * 45)
    print("OVERALL CHARACTER-SPAN VALIDATION")
    print("=" * 45)
    print("Answerable features:", answerable_total)
    print("Valid spans:", valid)
    print("Invalid spans:", answerable_total - valid)
    print("Unanswerable features:", totals["unanswerable"])

    if answerable_total:
        print(f"Alignment rate: {valid / answerable_total * 100:.2f}%")


if __name__ == "__main__":
    main()
