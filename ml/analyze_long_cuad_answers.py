
import json
import statistics
from pathlib import Path
from collections import Counter

from transformers import AutoTokenizer


# ==================================================
# CONFIGURATION
# ==================================================

MODEL_NAME = "bert-base-uncased"

MAX_LENGTH = 512
STRIDE = 64

BASE_DIR = Path("ml/datasets/processed/cuad")
SPLIT_DIR = BASE_DIR / "splits"
TOKENIZED_DIR = BASE_DIR / "tokenized_v2"

DIAGNOSTIC_FILE = TOKENIZED_DIR / "deep_alignment_diagnostic.json"
OUTPUT_FILE = TOKENIZED_DIR / "long_answer_analysis.json"

tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)


# ==================================================
# HELPERS
# ==================================================

def get_context_token_count(context):
    """
    Count BERT tokens in the complete context.
    No truncation is applied.
    """
    return len(
        tokenizer(
            context,
            add_special_tokens=False,
            truncation=False,
        )["input_ids"]
    )


def get_answer_token_count(answer):
    """
    Count BERT tokens in the answer text.
    """
    return len(
        tokenizer(
            answer,
            add_special_tokens=False,
            truncation=False,
        )["input_ids"]
    )


def get_window_capacity(question):
    """
    Calculate how many context tokens fit alongside
    the question within a 512-token input.
    """
    question_tokens = len(
        tokenizer(
            question,
            add_special_tokens=False,
        )["input_ids"]
    )

    # BERT pair encoding uses:
    # [CLS] question [SEP] context [SEP]
    special_tokens = tokenizer.num_special_tokens_to_add(
        pair=True
    )

    return MAX_LENGTH - question_tokens - special_tokens


def classify_answer_length(answer_tokens, capacity):
    if answer_tokens <= capacity:
        return "fits_512_token_window"

    if answer_tokens <= 1024:
        return "fits_1024_token_window"

    if answer_tokens <= 2048:
        return "fits_2048_token_window"

    return "exceeds_2048_tokens"


# ==================================================
# MAIN
# ==================================================

def main():

    with DIAGNOSTIC_FILE.open(
        "r",
        encoding="utf-8",
    ) as file:
        diagnostic_records = json.load(file)

    long_records = [
        record
        for record in diagnostic_records
        if record.get("diagnostic_category")
        == "answer_crosses_chunk_boundary"
    ]

    # Load original contract data.
    split_contracts = {}

    for split in ["train", "validation", "test"]:

        with (
            SPLIT_DIR / f"{split}.json"
        ).open("r", encoding="utf-8") as file:
            split_contracts[split] = json.load(file)

    question_lookup = {}

    for split, contracts in split_contracts.items():

        for contract in contracts:

            for paragraph_index, paragraph in enumerate(
                contract["paragraphs"]
            ):

                for qa in paragraph["qas"]:

                    question_lookup[qa["id"]] = {
                        "split": split,
                        "contract_title": contract["title"],
                        "paragraph_index": paragraph_index,
                        "context": paragraph["context"],
                        "question": qa["question"],
                    }

    results = []
    classifications = Counter()

    for record in long_records:

        question_id = record["question_id"]

        source = question_lookup.get(question_id)

        if source is None:
            continue

        answer = record["answer_text"]
        question = source["question"]
        context = source["context"]

        answer_start = record["answer_start"]
        answer_end = answer_start + len(answer)

        # Verify that the annotation still matches
        # the original context.
        if context[answer_start:answer_end] != answer:
            continue

        answer_tokens = get_answer_token_count(answer)
        context_tokens = get_context_token_count(context)
        capacity = get_window_capacity(question)

        classification = classify_answer_length(
            answer_tokens,
            capacity,
        )

        classifications[classification] += 1

        results.append({
            "split": source["split"],
            "contract_title": source["contract_title"],
            "paragraph_index": source["paragraph_index"],
            "question_id": question_id,
            "question": question,
            "answer_text": answer,
            "answer_start": answer_start,
            "answer_end": answer_end,
            "answer_characters": len(answer),
            "answer_tokens": answer_tokens,
            "context_tokens": context_tokens,
            "question_tokens": capacity,
            "available_context_tokens": capacity,
            "classification": classification,
        })

    # ==================================================
    # SAVE DETAILED REPORT
    # ==================================================

    with OUTPUT_FILE.open(
        "w",
        encoding="utf-8",
    ) as file:
        json.dump(
            results,
            file,
            ensure_ascii=False,
            indent=2,
        )

    # ==================================================
    # SUMMARY
    # ==================================================

    print("\n" + "=" * 65)
    print("LONG CUAD ANSWER ANALYSIS")
    print("=" * 65)

    print("Total chunk-boundary cases:", len(long_records))
    print("Successfully analyzed:", len(results))

    print("\nClassification:")

    for category, count in classifications.most_common():

        percentage = (
            count / len(results) * 100
            if results else 0
        )

        print(
            f"{category}: {count} ({percentage:.2f}%)"
        )

    if results:

        lengths = [
            item["answer_tokens"]
            for item in results
        ]

        print("\nAnswer token statistics:")

        print("Minimum:", min(lengths))
        print("Maximum:", max(lengths))
        print("Average:", round(statistics.mean(lengths), 2))
        print("Median:", statistics.median(lengths))

        print("\nAnswer length distribution:")

        for limit in [128, 256, 384, 478, 512, 768, 1024, 2048]:

            count = sum(
                1 for length in lengths
                if length <= limit
            )

            print(
                f"At or below {limit} tokens: "
                f"{count} ({count / len(lengths) * 100:.2f}%)"
            )

        print("\nLongest 10 answers:")

        longest = sorted(
            results,
            key=lambda item: item["answer_tokens"],
            reverse=True,
        )[:10]

        for index, item in enumerate(longest, start=1):

            print(f"\n{index}. {item['answer_tokens']} tokens")
            print("Split:", item["split"])
            print("Contract:", item["contract_title"])
            print("Characters:", item["answer_characters"])
            print("Answer preview:", repr(item["answer_text"][:250]))

    print("\nSaved report:", OUTPUT_FILE)


if __name__ == "__main__":
    main()

