
import json
import unicodedata
from pathlib import Path
from collections import Counter, defaultdict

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

OUTPUT_FILE = TOKENIZED_DIR / "deep_alignment_diagnostic.json"

tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)


# ==================================================
# CHARACTER HELPERS
# ==================================================

def is_ignorable(char):
    return (
        char.isspace()
        or unicodedata.category(char) == "Cf"
    )


# ==================================================
# TOKENIZER ANALYSIS
# ==================================================

def inspect_answer(
    context,
    answer_start,
    answer_end,
    encoded,
):
    """
    Determine why an answer could not be aligned.

    Categories:
    - answer_crosses_chunk_boundary
    - partial_token_at_start
    - partial_token_at_end
    - format_character_issue
    - internal_token_coverage_issue
    - other
    """

    answer_length = answer_end - answer_start

    all_chunks = []
    chunks_with_overlap = []

    for chunk_index in range(len(encoded["input_ids"])):

        offsets = encoded["offset_mapping"][chunk_index]
        sequence_ids = encoded.sequence_ids(chunk_index)

        context_offsets = []

        for token_index, ((start, end), sequence_id) in enumerate(
            zip(offsets, sequence_ids)
        ):
            if sequence_id != 1 or end <= start:
                continue

            context_offsets.append({
                "token_index": token_index,
                "start": start,
                "end": end,
            })

        all_chunks.append(context_offsets)

        overlapping = [
            token for token in context_offsets
            if token["end"] > answer_start
            and token["start"] < answer_end
        ]

        if overlapping:
            chunks_with_overlap.append({
                "chunk_index": chunk_index,
                "tokens": overlapping,
                "all_tokens": context_offsets,
            })

    if not chunks_with_overlap:
        return {
            "category": "other",
            "details": "No chunk contains an overlapping answer token",
        }

    # Check whether any one chunk contains all meaningful
    # answer characters, even if token boundaries are imperfect.

    for chunk in chunks_with_overlap:

        tokens = chunk["tokens"]

        first_start = tokens[0]["start"]
        last_end = tokens[-1]["end"]

        covered_positions = set()

        for token in tokens:
            for position in range(
                max(answer_start, token["start"]),
                min(answer_end, token["end"]),
            ):
                covered_positions.add(position)

        missing = [
            position
            for position in range(answer_start, answer_end)
            if not is_ignorable(context[position])
            and position not in covered_positions
        ]

        if missing:
            continue

        prefix = context[
            first_start:answer_start
        ] if first_start < answer_start else ""

        suffix = context[
            answer_end:last_end
        ] if last_end > answer_end else ""

        meaningful_prefix = any(
            not is_ignorable(char) for char in prefix
        )

        meaningful_suffix = any(
            not is_ignorable(char) for char in suffix
        )

        if meaningful_prefix:
            return {
                "category": "partial_token_at_start",
                "chunk_index": chunk["chunk_index"],
                "details": prefix[:80],
            }

        if meaningful_suffix:
            return {
                "category": "partial_token_at_end",
                "chunk_index": chunk["chunk_index"],
                "details": suffix[:80],
            }

        # The complete answer is covered by tokens with
        # acceptable boundaries. Check internal gaps.
        for index in range(len(tokens) - 1):

            gap_start = tokens[index]["end"]
            gap_end = tokens[index + 1]["start"]

            if gap_end > gap_start:

                gap = context[gap_start:gap_end]

                if any(not is_ignorable(c) for c in gap):
                    return {
                        "category": "internal_token_coverage_issue",
                        "chunk_index": chunk["chunk_index"],
                        "details": gap[:80],
                    }

        # If format characters occur in the answer,
        # record them for further investigation.
        if any(
            unicodedata.category(c) == "Cf"
            for c in context[answer_start:answer_end]
        ):
            return {
                "category": "format_character_issue",
                "chunk_index": chunk["chunk_index"],
                "details": "Answer contains Unicode format characters",
            }

    # If no single chunk covers the answer, inspect
    # whether multiple chunks collectively cover it.

    union_coverage = set()

    for chunk in chunks_with_overlap:

        for token in chunk["tokens"]:

            for position in range(
                max(answer_start, token["start"]),
                min(answer_end, token["end"]),
            ):
                union_coverage.add(position)

    missing_union = [
        position
        for position in range(answer_start, answer_end)
        if not is_ignorable(context[position])
        and position not in union_coverage
    ]

    if not missing_union:
        return {
            "category": "answer_crosses_chunk_boundary",
            "details": (
                f"Answer overlaps {len(chunks_with_overlap)} chunks "
                "but no single chunk fully covers it"
            ),
        }

    # Identify formatting characters as a possible cause.
    if any(
        unicodedata.category(c) == "Cf"
        for c in context[answer_start:answer_end]
    ):
        return {
            "category": "format_character_issue",
            "details": "Answer contains Unicode format characters",
        }

    return {
        "category": "other",
        "details": "Token coverage could not be classified",
    }


# ==================================================
# MAIN DIAGNOSTIC
# ==================================================

def main():

    results = []
    category_counts = Counter()

    for split in ["train", "validation", "test"]:

        unresolved_path = (
            TOKENIZED_DIR / f"{split}_unresolved.json"
        )

        with unresolved_path.open(
            "r", encoding="utf-8"
        ) as file:
            unresolved = json.load(file)

        with (
            SPLIT_DIR / f"{split}.json"
        ).open("r", encoding="utf-8") as file:
            contracts = json.load(file)

        # Build question lookup.
        question_lookup = {}

        for contract in contracts:

            for paragraph in contract["paragraphs"]:

                for qa in paragraph["qas"]:

                    question_lookup[qa["id"]] = {
                        "context": paragraph["context"],
                        "question": qa["question"],
                    }

        print(
            f"\nInspecting {split}: "
            f"{len(unresolved)} unresolved annotations"
        )

        for record in unresolved:

            question_id = record["question_id"]

            source = question_lookup.get(question_id)

            if source is None:
                continue

            context = source["context"]
            question = source["question"]

            answer_start = record.get("answer_start")
            answer_text = record.get("answer_text")

            if answer_start is None or answer_text is None:
                continue

            answer_end = answer_start + len(answer_text)

            # Verify original answer offset.
            if context[answer_start:answer_end] != answer_text:

                category = "invalid_original_offset"

                analysis = {
                    "category": category,
                    "details": "Original answer offset does not match",
                }

            else:

                encoded = tokenizer(
                    question,
                    context,
                    truncation="only_second",
                    max_length=MAX_LENGTH,
                    stride=STRIDE,
                    return_overflowing_tokens=True,
                    return_offsets_mapping=True,
                    padding="max_length",
                )

                analysis = inspect_answer(
                    context,
                    answer_start,
                    answer_end,
                    encoded,
                )

                category = analysis["category"]

            category_counts[category] += 1

            results.append({
                **record,
                "split": split,
                "diagnostic_category": category,
                "diagnostic_details": analysis.get("details"),
                "chunk_index": analysis.get("chunk_index"),
            })

    # ==================================================
    # SAVE REPORT
    # ==================================================

    TOKENIZED_DIR.mkdir(parents=True, exist_ok=True)

    with OUTPUT_FILE.open(
        "w", encoding="utf-8"
    ) as file:
        json.dump(
            results,
            file,
            ensure_ascii=False,
            indent=2,
        )

    # ==================================================
    # PRINT SUMMARY
    # ==================================================

    print("\n" + "=" * 65)
    print("DEEP TOKENIZER ALIGNMENT DIAGNOSTIC")
    print("=" * 65)

    print("Total inspected:", len(results))

    for category, count in category_counts.most_common():

        percentage = (
            count / len(results) * 100
            if results else 0
        )

        print(
            f"{category}: {count} ({percentage:.2f}%)"
        )

    print("\nRepresentative examples:")

    grouped = defaultdict(list)

    for record in results:
        grouped[record["diagnostic_category"]].append(record)

    for category, records in grouped.items():

        print("\nCATEGORY:", category)
        print("-" * 60)

        for record in records[:3]:

            print("Split:", record["split"])
            print("Contract:", record["contract_title"])
            print("Answer:", repr(record["answer_text"][:250]))
            print("Start:", record.get("answer_start"))
            print("Details:", record.get("diagnostic_details"))
            print()

    print("Saved report:", OUTPUT_FILE)


if __name__ == "__main__":
    main()

