
import json
import unicodedata
from pathlib import Path

from transformers import AutoTokenizer


# ==================================================
# CONFIGURATION
# ==================================================

MODEL_NAME = "bert-base-uncased"
MAX_LENGTH = 512
STRIDE = 64

BASE_DIR = Path("ml/datasets/processed/cuad")
SPLIT_DIR = BASE_DIR / "splits"

# Preserve the previous tokenized dataset.
OUTPUT_DIR = BASE_DIR / "tokenized_v2"

tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

if not tokenizer.is_fast:
    raise RuntimeError(
        "A fast tokenizer is required for character offset alignment."
    )


# ==================================================
# CHARACTER HELPERS
# ==================================================

def is_ignorable_character(character):
    """
    Characters that do not need their own model token.

    Examples:
    - spaces and tabs
    - newlines
    - Unicode format characters such as soft hyphens

    The original contract text is never modified.
    """

    return (
        character.isspace()
        or unicodedata.category(character) == "Cf"
    )


# ==================================================
# STRICT ANSWER ALIGNMENT
# ==================================================

def find_answer_token_positions(
    context,
    offsets,
    sequence_ids,
    answer_start,
    answer_end,
):
    """
    Map an answer character span to BERT token positions.

    The selected tokens must represent the complete answer.
    Partial-token matches are rejected.

    Returns:
        (start_token, end_token) if alignment is valid.
        None otherwise.
    """

    overlapping = []

    for token_index, ((token_start, token_end), sequence_id) in enumerate(
        zip(offsets, sequence_ids)
    ):
        if sequence_id != 1:
            continue

        if token_end <= token_start:
            continue

        if token_end > answer_start and token_start < answer_end:
            overlapping.append(
                (token_index, token_start, token_end)
            )

    if not overlapping:
        return None

    first_index, first_start, _ = overlapping[0]
    last_index, _, last_end = overlapping[-1]

    # The selected first token must not contain
    # meaningful characters before the answer.
    if first_start < answer_start:
        prefix = context[first_start:answer_start]

        if any(
            not is_ignorable_character(char)
            for char in prefix
        ):
            return None

    # The selected last token must not contain
    # meaningful characters after the answer.
    if last_end > answer_end:
        suffix = context[answer_end:last_end]

        if any(
            not is_ignorable_character(char)
            for char in suffix
        ):
            return None

    # Every meaningful character in the answer must
    # be covered by at least one selected token.
    for char_position in range(answer_start, answer_end):

        character = context[char_position]

        if is_ignorable_character(character):
            continue

        covered = any(
            token_start <= char_position < token_end
            for _, token_start, token_end in overlapping
        )

        if not covered:
            return None

    # Check gaps between adjacent token offsets.
    for index in range(len(overlapping) - 1):

        current_end = overlapping[index][2]
        next_start = overlapping[index + 1][1]

        if next_start > current_end:

            gap = context[current_end:next_start]

            if any(
                not is_ignorable_character(char)
                for char in gap
            ):
                return None

    return first_index, last_index


# ==================================================
# PROCESS ONE DATASET SPLIT
# ==================================================

def process_split(split_name):

    input_path = SPLIT_DIR / f"{split_name}.json"
    output_path = OUTPUT_DIR / f"{split_name}.json"

    with input_path.open("r", encoding="utf-8") as file:
        contracts = json.load(file)

    features = []
    unresolved = []

    stats = {
        "contracts": len(contracts),
        "questions": 0,
        "answerable_questions": 0,
        "unanswerable_questions": 0,
        "answer_annotations": 0,
        "aligned_answer_annotations": 0,
        "unmatched_answer_annotations": 0,
        "invalid_original_offsets": 0,
        "unanswerable_features": 0,
    }

    for contract in contracts:

        contract_title = contract["title"]

        for paragraph in contract["paragraphs"]:

            context = paragraph["context"]

            for qa in paragraph["qas"]:

                stats["questions"] += 1

                question = qa["question"]
                answers = qa["answers"]
                is_impossible = qa["is_impossible"]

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

                # ----------------------------------
                # UNANSWERABLE QUESTIONS
                # ----------------------------------

                if is_impossible:

                    stats["unanswerable_questions"] += 1

                    # Keep the existing first-chunk strategy
                    # for this alignment experiment.
                    input_ids = encoded["input_ids"][0]

                    cls_position = input_ids.index(
                        tokenizer.cls_token_id
                    )

                    features.append({
                        "contract_title": contract_title,
                        "question_id": qa["id"],
                        "chunk_index": 0,
                        "input_ids": input_ids,
                        "attention_mask": encoded[
                            "attention_mask"
                        ][0],
                        "token_type_ids": encoded[
                            "token_type_ids"
                        ][0]
                        if "token_type_ids" in encoded
                        else None,
                        "start_positions": cls_position,
                        "end_positions": cls_position,
                        "is_impossible": True,
                    })

                    stats["unanswerable_features"] += 1
                    continue

                # ----------------------------------
                # ANSWERABLE QUESTIONS
                # ----------------------------------

                stats["answerable_questions"] += 1

                for answer_index, answer in enumerate(answers):

                    stats["answer_annotations"] += 1

                    answer_text = answer["text"]
                    answer_start = answer["answer_start"]
                    answer_end = answer_start + len(answer_text)

                    # First verify the original dataset offsets.
                    if context[answer_start:answer_end] != answer_text:

                        stats["unmatched_answer_annotations"] += 1
                        stats["invalid_original_offsets"] += 1

                        unresolved.append({
                            "contract_title": contract_title,
                            "question_id": qa["id"],
                            "answer_index": answer_index,
                            "reason": "invalid_original_offset",
                            "answer_start": answer_start,
                            "answer_end": answer_end,
                            "answer_text": answer_text,
                        })

                        continue

                    aligned = False

                    # Find a chunk that contains the complete
                    # answer and has exact token boundaries.
                    for chunk_index in range(len(encoded["input_ids"])):

                        positions = find_answer_token_positions(
                            context=context,
                            offsets=encoded["offset_mapping"][chunk_index],
                            sequence_ids=encoded.sequence_ids(chunk_index),
                            answer_start=answer_start,
                            answer_end=answer_end,
                        )

                        if positions is None:
                            continue

                        start_position, end_position = positions

                        features.append({
                            "contract_title": contract_title,
                            "question_id": qa["id"],
                            "chunk_index": chunk_index,
                            "input_ids": encoded["input_ids"][chunk_index],
                            "attention_mask": encoded[
                                "attention_mask"
                            ][chunk_index],
                            "token_type_ids": encoded[
                                "token_type_ids"
                            ][chunk_index]
                            if "token_type_ids" in encoded
                            else None,
                            "start_positions": start_position,
                            "end_positions": end_position,
                            "is_impossible": False,
                            "answer_text": answer_text,
                        })

                        aligned = True
                        break

                    if aligned:

                        stats["aligned_answer_annotations"] += 1

                    else:

                        stats["unmatched_answer_annotations"] += 1

                        unresolved.append({
                            "contract_title": contract_title,
                            "question_id": qa["id"],
                            "answer_index": answer_index,
                            "reason": (
                                "not_exactly_token_aligned_or_"
                                "not_contained_in_one_chunk"
                            ),
                            "answer_start": answer_start,
                            "answer_end": answer_end,
                            "answer_text": answer_text,
                        })

    # ----------------------------------------------
    # SAVE OUTPUTS
    # ----------------------------------------------

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    with output_path.open("w", encoding="utf-8") as file:
        json.dump(features, file)

    unresolved_path = (
        OUTPUT_DIR / f"{split_name}_unresolved.json"
    )

    with unresolved_path.open("w", encoding="utf-8") as file:
        json.dump(
            unresolved,
            file,
            ensure_ascii=False,
            indent=2,
        )

    print("\n" + "=" * 55)
    print(f"{split_name.upper()} PREPROCESSING")
    print("=" * 55)

    for key, value in stats.items():
        print(f"{key}: {value}")

    print("Generated features:", len(features))
    print("Unresolved annotations:", len(unresolved))
    print("Saved features:", output_path)
    print("Saved unresolved report:", unresolved_path)

    return stats


# ==================================================
# MAIN
# ==================================================

if __name__ == "__main__":

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    all_stats = {}

    for split in ["train", "validation", "test"]:
        all_stats[split] = process_split(split)

    summary_path = OUTPUT_DIR / "preprocessing_summary.json"

    with summary_path.open("w", encoding="utf-8") as file:
        json.dump(
            all_stats,
            file,
            ensure_ascii=False,
            indent=2,
        )

    print("\nAll dataset splits processed.")
    print("Summary:", summary_path)
