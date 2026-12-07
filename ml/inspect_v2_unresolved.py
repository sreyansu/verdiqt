
import json
import unicodedata
from pathlib import Path
from collections import Counter, defaultdict

BASE_DIR = Path("ml/datasets/processed/cuad/tokenized_v2")

SPLITS = ["train", "validation", "test"]

all_records = []
reason_counts = Counter()
split_counts = Counter()


def classify_answer(record):
    """
    Classify why an answer may not align with BERT token boundaries.

    This is a preliminary text-level diagnostic.
    It does not independently prove the exact tokenizer failure.
    """

    answer = record.get("answer_text", "")

    if not answer:
        return "empty_answer"

    if answer[0].isspace() or answer[-1].isspace():
        return "leading_or_trailing_whitespace"

    if any(unicodedata.category(c) == "Cf" for c in answer):
        return "contains_format_character"

    if answer[0].islower() and answer[0].isalpha():
        return "possible_partial_word_at_start"

    if answer[-1].isalpha() and answer[-1].islower():
        return "possible_partial_word_at_end"

    if answer[-1].isupper() and answer[-1].isalpha():
        return "possible_truncated_uppercase_word"

    return "other_requires_tokenizer_inspection"


def main():

    for split in SPLITS:

        file_path = BASE_DIR / f"{split}_unresolved.json"

        with file_path.open("r", encoding="utf-8") as file:
            records = json.load(file)

        print("\n" + "=" * 65)
        print(f"{split.upper()} UNRESOLVED ANNOTATIONS")
        print("=" * 65)

        split_counts[split] = len(records)

        for record in records:

            category = classify_answer(record)

            reason_counts[category] += 1

            record["diagnostic_category"] = category
            record["split"] = split

            all_records.append(record)

        print("Unresolved annotations:", len(records))

    print("\n" + "=" * 65)
    print("OVERALL DIAGNOSTIC SUMMARY")
    print("=" * 65)

    print("Total unresolved:", len(all_records))

    for category, count in reason_counts.most_common():
        percentage = count / len(all_records) * 100 if all_records else 0

        print(
            f"{category}: {count} ({percentage:.2f}%)"
        )

    # Save categorized report.
    output_path = BASE_DIR / "unresolved_diagnostic.json"

    with output_path.open("w", encoding="utf-8") as file:
        json.dump(
            all_records,
            file,
            ensure_ascii=False,
            indent=2,
        )

    # Print representative examples.
    print("\n" + "=" * 65)
    print("REPRESENTATIVE EXAMPLES")
    print("=" * 65)

    grouped = defaultdict(list)

    for record in all_records:
        grouped[record["diagnostic_category"]].append(record)

    for category, records in grouped.items():

        print(f"\nCATEGORY: {category}")
        print("-" * 65)

        for record in records[:3]:

            print("Split:", record["split"])
            print("Contract:", record["contract_title"])
            print("Question ID:", record["question_id"])
            print("Answer:", repr(record["answer_text"]))
            print("Character start:", record.get("answer_start"))
            print()

    print("\nSaved report:", output_path)


if __name__ == "__main__":
    main()

