
import json
import unicodedata
from pathlib import Path
from collections import Counter

from transformers import AutoTokenizer


# ============================================================
# CONFIGURATION
# ============================================================

MODEL_NAME = "bert-base-uncased"

MAX_LENGTH = 512
BASE_DIR = Path("ml/datasets/processed/cuad")
SPLIT_DIR = BASE_DIR / "splits"
OUTPUT_DIR = BASE_DIR / "tokenized_v3"

tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

if not tokenizer.is_fast:
    raise RuntimeError(
        "A fast tokenizer is required for offset alignment."
    )


# ============================================================
# CHARACTER HELPERS
# ============================================================

def is_ignorable_character(character):
    return (
        character.isspace()
        or unicodedata.category(character) == "Cf"
    )


# ============================================================
# TOKENIZATION HELPERS
# ============================================================

def tokenize_question_context(question, context):
    return tokenizer(
        question,
        context,
        add_special_tokens=True,
        truncation=False,
        return_offsets_mapping=True,
        return_token_type_ids=True,
    )


def get_context_token_indices(encoded):
    """
    Return token indices belonging to the context sequence.
    """

    sequence_ids = encoded.sequence_ids()

    return [
        index
        for index, sequence_id in enumerate(sequence_ids)
        if sequence_id == 1
    ]


def find_answer_token_positions(
    context,
    offsets,
    context_indices,
    answer_start,
    answer_end,
):
    """
    Find exact token boundaries for an answer.

    Partial-word annotations are rejected.
    Whitespace and Unicode format characters are ignored
    when checking token coverage.
    """

    overlapping = []

    for token_index in context_indices:

        token_start, token_end = offsets[token_index]

        if token_end <= token_start:
            continue

        if (
            token_end > answer_start
            and token_start < answer_end
        ):
            overlapping.append(
                (token_index, token_start, token_end)
            )

    if not overlapping:
        return None

    first_index, first_start, _ = overlapping[0]
    last_index, _, last_end = overlapping[-1]

    # Reject meaningful characters before the annotation.
    if first_start < answer_start:

        prefix = context[first_start:answer_start]

        if any(
            not is_ignorable_character(character)
            for character in prefix
        ):
            return None

    # Reject meaningful characters after the annotation.
    if last_end > answer_end:

        suffix = context[answer_end:last_end]

        if any(
            not is_ignorable_character(character)
            for character in suffix
        ):
            return None

    # Verify that every meaningful answer character
    # is covered by at least one selected token.
    for position in range(answer_start, answer_end):

        character = context[position]

        if is_ignorable_character(character):
            continue

        covered = any(
            token_start <= position < token_end
            for _, token_start, token_end in overlapping
        )

        if not covered:
            return None

    # Verify gaps between adjacent token offsets.
    for index in range(len(overlapping) - 1):

        current_end = overlapping[index][2]
        next_start = overlapping[index + 1][1]

        if next_start > current_end:

            gap = context[current_end:next_start]

            if any(
                not is_ignorable_character(character)
                for character in gap
            ):
                return None

    return first_index, last_index


# ============================================================
# ANSWER-AWARE WINDOW GENERATION
# ============================================================

def create_answer_aware_feature(
    question,
    context,
    answer_start,
    answer_end,
):
    """
    Create a 512-token input containing the complete answer.

    The answer is kept intact. Surrounding context is selected
    from the original paragraph wherever possible.
    """

    encoded = tokenize_question_context(
        question,
        context,
    )

    offsets = encoded["offset_mapping"]
    context_indices = get_context_token_indices(encoded)

    if not context_indices:
        return None, "no_context_tokens"

    positions = find_answer_token_positions(
        context=context,
        offsets=offsets,
        context_indices=context_indices,
        answer_start=answer_start,
        answer_end=answer_end,
    )

    if positions is None:
        return None, "partial_token_or_invalid_alignment"

    answer_first_token, answer_last_token = positions

    answer_token_count = (
        answer_last_token - answer_first_token + 1
    )

    # Count all non-context tokens:
    # [CLS], question tokens, [SEP], and final [SEP].
    total_tokens = len(encoded["input_ids"])
    context_token_count = len(context_indices)

    non_context_tokens = total_tokens - context_token_count

    available_context_tokens = (
        MAX_LENGTH - non_context_tokens
    )

    if answer_token_count > available_context_tokens:
        return None, "answer_exceeds_512_token_capacity"

    # The context token indices are contiguous in a
    # standard BERT pair encoding.
    first_context_token = context_indices[0]
    last_context_token = context_indices[-1]

    answer_relative_start = (
        answer_first_token - first_context_token
    )

    answer_relative_end = (
        answer_last_token - first_context_token
    )

    # Distribute remaining context around the answer.
    remaining = (
        available_context_tokens - answer_token_count
    )

    left_context = remaining // 2
    right_context = remaining - left_context

    start_relative = max(
        0,
        answer_relative_start - left_context,
    )

    end_relative = min(
        context_token_count,
        answer_relative_end + right_context + 1,
    )

    # Use any unused capacity on the opposite side.
    current_length = end_relative - start_relative

    if current_length < available_context_tokens:

        missing = available_context_tokens - current_length

        extra_left = min(start_relative, missing)
        start_relative -= extra_left
        missing -= extra_left

        extra_right = min(
            context_token_count - end_relative,
            missing,
        )
        end_relative += extra_right

    selected_context_indices = context_indices[
        start_relative:end_relative
    ]

    if not selected_context_indices:
        return None, "empty_context_window"

    selected_start = selected_context_indices[0]
    selected_end = selected_context_indices[-1]

    # Include all question and special tokens.
    # Replace the original full context with the selected window.
    input_ids = (
        encoded["input_ids"][:first_context_token]
        + [
            encoded["input_ids"][index]
            for index in selected_context_indices
        ]
        + [tokenizer.sep_token_id]
    )

    attention_mask = [1] * len(input_ids)

    token_type_ids = (
        encoded["token_type_ids"][:first_context_token]
        + [
            encoded["token_type_ids"][index]
            for index in selected_context_indices
        ]
        + [1]
    )

    # Determine answer positions in the new feature.
    start_position = (
        len(encoded["input_ids"][:first_context_token])
        + answer_relative_start
        - start_relative
    )

    end_position = (
        len(encoded["input_ids"][:first_context_token])
        + answer_relative_end
        - start_relative
    )

    if not (
        0 <= start_position <= end_position < len(input_ids)
    ):
        return None, "invalid_new_token_positions"

    if len(input_ids) > MAX_LENGTH:
        return None, "generated_feature_exceeds_max_length"

    padding_length = MAX_LENGTH - len(input_ids)

    input_ids += [
        tokenizer.pad_token_id
    ] * padding_length

    attention_mask += [0] * padding_length
    token_type_ids += [0] * padding_length

    return {
        "input_ids": input_ids,
        "attention_mask": attention_mask,
        "token_type_ids": token_type_ids,
        "start_positions": start_position,
        "end_positions": end_position,
        "answer_token_count": answer_token_count,
        "context_window_start_token": selected_start,
        "context_window_end_token": selected_end,
    }, None


# ============================================================
# PROCESS ONE SPLIT
# ============================================================

def process_split(split_name):

    input_path = SPLIT_DIR / f"{split_name}.json"

    with input_path.open(
        "r",
        encoding="utf-8",
    ) as file:
        contracts = json.load(file)

    features = []
    unresolved = []

    stats = Counter()

    stats["contracts"] = len(contracts)

    for contract in contracts:

        contract_title = contract["title"]

        for paragraph in contract["paragraphs"]:

            context = paragraph["context"]

            for qa in paragraph["qas"]:

                stats["questions"] += 1

                question = qa["question"]
                answers = qa["answers"]

                # -----------------------------------------
                # UNANSWERABLE QUESTIONS
                # -----------------------------------------

                if qa["is_impossible"]:

                    stats["unanswerable_questions"] += 1

                    # Use the first fixed tokenizer chunk for
                    # now. This preserves the previous experiment.
                    encoded = tokenizer(
                        question,
                        context,
                        truncation="only_second",
                        max_length=MAX_LENGTH,
                        stride=64,
                        return_overflowing_tokens=True,
                        padding="max_length",
                    )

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
                        ][0],
                        "start_positions": cls_position,
                        "end_positions": cls_position,
                        "is_impossible": True,
                    })

                    stats["unanswerable_features"] += 1

                    continue

                # -----------------------------------------
                # ANSWERABLE QUESTIONS
                # -----------------------------------------

                stats["answerable_questions"] += 1

                for answer_index, answer in enumerate(answers):

                    stats["answer_annotations"] += 1

                    answer_text = answer["text"]
                    answer_start = answer["answer_start"]
                    answer_end = answer_start + len(answer_text)

                    # Verify original CUAD annotation.
                    if context[answer_start:answer_end] != answer_text:

                        stats["invalid_original_offsets"] += 1
                        stats["unmatched_answer_annotations"] += 1

                        unresolved.append({
                            "contract_title": contract_title,
                            "question_id": qa["id"],
                            "answer_index": answer_index,
                            "answer_text": answer_text,
                            "answer_start": answer_start,
                            "answer_end": answer_end,
                            "reason": "invalid_original_offset",
                        })

                        continue

                    feature, reason = create_answer_aware_feature(
                        question=question,
                        context=context,
                        answer_start=answer_start,
                        answer_end=answer_end,
                    )

                    if feature is None:

                        stats["unmatched_answer_annotations"] += 1
                        stats[f"unresolved_{reason}"] += 1

                        unresolved.append({
                            "contract_title": contract_title,
                            "question_id": qa["id"],
                            "answer_index": answer_index,
                            "answer_text": answer_text,
                            "answer_start": answer_start,
                            "answer_end": answer_end,
                            "reason": reason,
                        })

                        continue

                    features.append({
                        "contract_title": contract_title,
                        "question_id": qa["id"],
                        "chunk_index": 0,
                        "input_ids": feature["input_ids"],
                        "attention_mask": feature["attention_mask"],
                        "token_type_ids": feature["token_type_ids"],
                        "start_positions": feature["start_positions"],
                        "end_positions": feature["end_positions"],
                        "is_impossible": False,
                        "answer_text": answer_text,
                        "answer_token_count": feature[
                            "answer_token_count"
                        ],
                        "context_window_start_token": feature[
                            "context_window_start_token"
                        ],
                        "context_window_end_token": feature[
                            "context_window_end_token"
                        ],
                    })

                    stats["aligned_answer_annotations"] += 1

    # -----------------------------------------
    # SAVE OUTPUT
    # -----------------------------------------

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    output_path = OUTPUT_DIR / f"{split_name}.json"

    unresolved_path = (
        OUTPUT_DIR / f"{split_name}_unresolved.json"
    )

    with output_path.open(
        "w",
        encoding="utf-8",
    ) as file:
        json.dump(
            features,
            file,
            ensure_ascii=False,
        )

    with unresolved_path.open(
        "w",
        encoding="utf-8",
    ) as file:
        json.dump(
            unresolved,
            file,
            ensure_ascii=False,
            indent=2,
        )

    print("\n" + "=" * 60)
    print(split_name.upper(), "PREPROCESSING")
    print("=" * 60)

    for key, value in stats.items():
        print(f"{key}: {value}")

    print("Generated features:", len(features))
    print("Unresolved annotations:", len(unresolved))
    print("Saved:", output_path)

    return dict(stats)


# ============================================================
# MAIN
# ============================================================

if __name__ == "__main__":

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    all_stats = {}

    for split_name in [
        "train",
        "validation",
        "test",
    ]:
        all_stats[split_name] = process_split(split_name)

    summary_path = (
        OUTPUT_DIR / "preprocessing_summary.json"
    )

    with summary_path.open(
        "w",
        encoding="utf-8",
    ) as file:
        json.dump(
            all_stats,
            file,
            ensure_ascii=False,
            indent=2,
        )

    print("\n" + "=" * 60)
    print("ALL SPLITS PROCESSED")
    print("=" * 60)
    print("Output directory:", OUTPUT_DIR)
    print("Summary:", summary_path)

