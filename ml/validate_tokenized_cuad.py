
import json
from pathlib import Path

BASE_DIR = Path("ml/datasets/processed/cuad")
SPLIT_DIR = BASE_DIR / "splits"
TOKENIZED_DIR = BASE_DIR / "tokenized"

MAX_LENGTH = 512

def load_json(path):
    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def validate_split(split_name):
    print("\n" + "=" * 55)
    print(f"VALIDATING {split_name.upper()}")
    print("=" * 55)

    features = load_json(TOKENIZED_DIR / f"{split_name}.json")
    contracts = load_json(SPLIT_DIR / f"{split_name}.json")

    contract_titles = {contract["title"] for contract in contracts}

    errors = []
    answerable = 0
    unanswerable = 0

    for index, feature in enumerate(features):

        input_ids = feature["input_ids"]
        attention_mask = feature["attention_mask"]
        token_type_ids = feature["token_type_ids"]

        start = feature["start_positions"]
        end = feature["end_positions"]

        if len(input_ids) != MAX_LENGTH:
            errors.append(f"Feature {index}: incorrect input length")

        if len(attention_mask) != MAX_LENGTH:
            errors.append(f"Feature {index}: incorrect attention mask length")

        if not token_type_ids or len(token_type_ids) != MAX_LENGTH:
            errors.append(f"Feature {index}: invalid token type IDs")

        if not (0 <= start < MAX_LENGTH):
            errors.append(f"Feature {index}: invalid start position")

        if not (0 <= end < MAX_LENGTH):
            errors.append(f"Feature {index}: invalid end position")

        if start > end:
            errors.append(f"Feature {index}: start position exceeds end")

        if feature["contract_title"] not in contract_titles:
            errors.append(f"Feature {index}: contract missing from source split")

        if feature["is_impossible"]:
            unanswerable += 1

            if start != end:
                errors.append(f"Feature {index}: invalid no-answer labels")

            if input_ids[start] != 101:
                errors.append(f"Feature {index}: no-answer label is not CLS")

        else:
            answerable += 1

            if not all(attention_mask[start:end + 1]):
                errors.append(f"Feature {index}: answer overlaps padding")

            if not all(
                token_type_ids[position] == 1
                for position in range(start, end + 1)
            ):
                errors.append(f"Feature {index}: answer labels include non-context tokens")

            if not feature.get("answer_text"):
                errors.append(f"Feature {index}: missing answer text")

    print("Source contracts:", len(contracts))
    print("Generated features:", len(features))
    print("Answerable features:", answerable)
    print("Unanswerable features:", unanswerable)
    print("Validation errors:", len(errors))

    for error in errors[:20]:
        print("ERROR:", error)

    return {
        "contracts": contract_titles,
        "features": len(features),
        "answerable": answerable,
        "unanswerable": unanswerable,
        "errors": errors,
    }


if __name__ == "__main__":

    results = {}

    for split in ["train", "validation", "test"]:
        results[split] = validate_split(split)

    train_titles = results["train"]["contracts"]
    validation_titles = results["validation"]["contracts"]
    test_titles = results["test"]["contracts"]

    train_validation_overlap = train_titles & validation_titles
    train_test_overlap = train_titles & test_titles
    validation_test_overlap = validation_titles & test_titles

    print("\n" + "=" * 55)
    print("CROSS-SPLIT VALIDATION")
    print("=" * 55)

    print("Train-validation overlap:", len(train_validation_overlap))
    print("Train-test overlap:", len(train_test_overlap))
    print("Validation-test overlap:", len(validation_test_overlap))

    total_errors = sum(
        len(results[split]["errors"])
        for split in results
    )

    print("\nTotal validation errors:", total_errors)

    if total_errors == 0 and not (
        train_validation_overlap
        or train_test_overlap
        or validation_test_overlap
    ):
        print("SUCCESS: All current structural checks passed.")
    else:
        print("WARNING: Investigate the reported errors before training.")
