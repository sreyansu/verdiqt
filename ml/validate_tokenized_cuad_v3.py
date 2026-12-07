
import json
from pathlib import Path
from collections import Counter

BASE_DIR = Path("ml/datasets/processed/cuad")
SPLIT_DIR = BASE_DIR / "splits"
TOKENIZED_DIR = BASE_DIR / "tokenized_v3"

MAX_LENGTH = 512
CLS_TOKEN_ID = 101


def load_json(path):
    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def validate_split(split_name):
    features = load_json(TOKENIZED_DIR / f"{split_name}.json")
    contracts = load_json(SPLIT_DIR / f"{split_name}.json")

    contract_titles = {contract["title"] for contract in contracts}
    errors = Counter()

    answerable = 0
    unanswerable = 0

    for index, feature in enumerate(features):
        input_ids = feature.get("input_ids", [])
        attention_mask = feature.get("attention_mask", [])
        token_type_ids = feature.get("token_type_ids", [])

        if len(input_ids) != MAX_LENGTH:
            errors["input_ids_length"] += 1

        if len(attention_mask) != MAX_LENGTH:
            errors["attention_mask_length"] += 1

        if len(token_type_ids) != MAX_LENGTH:
            errors["token_type_ids_length"] += 1

        start = feature.get("start_positions", -1)
        end = feature.get("end_positions", -1)

        if not isinstance(start, int) or not (0 <= start < MAX_LENGTH):
            errors["invalid_start_position"] += 1
            continue

        if not isinstance(end, int) or not (0 <= end < MAX_LENGTH):
            errors["invalid_end_position"] += 1
            continue

        if start > end:
            errors["start_after_end"] += 1

        if feature.get("contract_title") not in contract_titles:
            errors["unknown_contract"] += 1

        if feature.get("is_impossible"):
            unanswerable += 1

            if start != end:
                errors["unanswerable_start_end_mismatch"] += 1

            if input_ids[start] != CLS_TOKEN_ID:
                errors["unanswerable_not_cls"] += 1

        else:
            answerable += 1

            if attention_mask[start] != 1 or attention_mask[end] != 1:
                errors["answer_on_padding"] += 1

            if token_type_ids[start] != 1 or token_type_ids[end] != 1:
                errors["answer_outside_context"] += 1

            if not feature.get("answer_text"):
                errors["missing_answer_text"] += 1

    print(f"\n{split_name.upper()}")
    print("-" * 45)
    print("Features:", len(features))
    print("Answerable:", answerable)
    print("Unanswerable:", unanswerable)
    print("Errors:", sum(errors.values()))

    if errors:
        for error, count in errors.items():
            print(f"  {error}: {count}")
    else:
        print("All structural checks passed.")

    return errors


def main():
    all_errors = Counter()

    for split in ("train", "validation", "test"):
        all_errors.update(validate_split(split))

    print("\n" + "=" * 45)
    print("TOTAL VALIDATION ERRORS:", sum(all_errors.values()))
    print("=" * 45)


if __name__ == "__main__":
    main()
