# Verdiqt ML Extension — Project Context

> Primary continuity record for the isolated experimental machine-learning extension of Verdiqt. Read this file first at the start of every task and update it after completing each task.

## 1. Project Architecture and Relevant Existing Technologies
- **Monorepo Structure**:
  - `apps/web`: Next.js, React, and TypeScript frontend.
  - `apps/api`: Node.js and Express backend.
  - `packages/shared`: Shared TypeScript types.
  - `ml/`: Isolated experimental machine-learning extension (no shared runtime/dependencies with `apps/web` or `apps/api`).
- **Existing Stack**:
  - MongoDB Atlas and Mongoose
  - Firebase Authentication
  - Cloudinary
  - Socket.IO
  - LangGraph.js
  - Google Gemini
  - Deterministic Neuro-Symbolic Quantum Meruit Engine (NS-QME)
- **Existing Mediation Workflow**:
  1. Dispute initiation and simulated escrow freeze.
  2. Statement exchange and evidence upload.
  3. SHA-256 evidence hashing.
  4. Both parties certify readiness.
  5. Versioned analysis run creation.
  6. LangGraph multi-agent analysis.
  7. Legal context and evidence evaluation.
  8. Deterministic NS-QME calculation.
  9. Advisory verdict generation and validation.
  10. Human review, challenges and resolution.

## 2. Current Git Branch
- Active branch: `feature/verdiqt-model-training`
- Creation point: `origin/main` at `2dadbec73d22ad89efcf0bd2eb050878f44a0b7f` (`2dadbec Merge pull request #6 from sreyansu/beta-deployment`)
- Previous branch: `beta-deployment`
- Commands used:
  - `git status && git branch -a`
  - `git fetch origin main && git rev-parse main origin/main && git log -1 --oneline origin/main`
  - `git checkout -b feature/verdiqt-model-training origin/main`
- Safety constraint: Never modify `main`, never merge into `main`, and preserve all untracked/uncommitted files (including `ml/` and `demo-credentials.local.md`).

## 3. Training Objective
- Prepare, clean, and preprocess datasets for freelance dispute mediation / legal-reasoning tasks.
- Fine-tune an existing open-weight model in an isolated Python environment.
- Evaluate the fine-tuned model against clear metrics.
- Eventually design a controlled continual-learning pipeline (never automatically training on unreviewed AI-generated verdicts, and never automatically deploying/integrating into production).

## 4. Dataset Sources and Licences
- **CUAD v1 (`ml/datasets/raw/cuad/CUAD_v1.json`)**: Contract Understanding Atticus Dataset (public legal contract QA dataset, CC BY 4.0). Raw and processed dataset files remain gitignored under `ml/datasets/`.
- Must continue to exclude private information, secrets, credentials, or real dispute evidence.

## 5. Files Created or Modified
- Created: `ml/PROJECT_CONTEXT.md`
- Created: `ml/.gitignore` (ignores `.venv/`, raw/interim/processed/evaluation datasets, checkpoints, experiment outputs, model weights, caches, and credentials)
- Created: `ml/requirements.txt` (placeholder for isolated Python dependencies; no large ML packages installed yet)
- Created: `ml/README.md`
- Created: `ml/.venv/` (isolated Python 3.12.7 virtual environment, gitignored)
- Created directory structure with `.gitkeep` placeholders:
  - `ml/datasets/{raw,interim,processed,evaluation}/`
  - `ml/notebooks/`
  - `ml/src/{data,preprocessing,training,evaluation,inference}/`
  - `ml/configs/`
  - `ml/checkpoints/`
  - `ml/experiments/`
- Created CUAD inspection & annotation analysis scripts (`8a31e93`):
  - `ml/analyze_answer_counts.py`, `ml/analyze_contract_lengths.py`, `ml/analyze_cuad_annotations.py`, `ml/inspect_cuad_annotations.py`, `ml/inspect_multiple_answers.py`, `ml/inspect_training_samples.py`
- Created CUAD sampling, splitting, and cleaning scripts (`899529d`):
  - `ml/create_cuad_sample.py`, `ml/split_cuad_dataset.py`, `ml/verify_cuad_splits.py`, `ml/clean_cuad_dataset.py`
- Created CUAD tokenization, chunking, and offset alignment scripts (`4c9e577`):
  - `ml/chunking_experiment.py`, `ml/tokenize_cuad.py`, `ml/experiment_overflow_chunks.py`, `ml/find_answer_in_chunks.py`, `ml/map_answer_to_chunk.py`, `ml/inspect_answer_offsets.py`, `ml/test_offset_based_alignment.py`, `ml/test_multiple_answer_alignment.py`, `ml/debug_unmatched_answers.py`, `ml/diagnose_unmatched_cuad_answers.py`, `ml/validate_all_cuad_alignment.py`

## 6. Dataset Preparation Decisions
- Exploring CUAD v1 (`CUAD_v1.json`) with train/val/test splits (`ml/datasets/processed/cuad/splits`) and text cleaning (`ml/datasets/processed/cuad/cleaned`).

## 7. Preprocessing Decisions
- Experimenting with `bert-base-uncased` tokenization, sliding-window overflow chunking, and character-offset-based answer span alignment (including multi-answer handling and unmatched-answer diagnostics).

## 8. Model and Training Configuration
- *Pending.* (Isolated Python 3.12.7 virtual environment created at `ml/.venv`; no packages installed or models downloaded yet. Do not install experimental Python dependencies into `apps/api` or `apps/web`.)

## 9. Completed Tasks
- Verified initial Git branch (`beta-deployment`) and clean working-tree status.
- Created `ml/PROJECT_CONTEXT.md` to establish project continuity.
- Fetched latest `origin/main` (`2dadbec`) and created isolated branch `feature/verdiqt-model-training` from `origin/main` without modifying `main` or existing application files.
- Created isolated `ml/` workspace directory structure, `ml/.gitignore`, `ml/requirements.txt`, `ml/README.md`, and `ml/.venv` (Python 3.12.7) without modifying root `package.json` or any existing apps/packages.
- Added and committed 21 CUAD exploration, splitting, cleaning, chunking, and offset-alignment scripts across 3 commits (`8a31e93`, `899529d`, `4c9e577`).

## 10. Pending Tasks
- Consolidate validated CUAD preprocessing & alignment logic into modular `ml/src/data/` and `ml/src/preprocessing/` modules.
- Pin Python dependencies in `ml/requirements.txt`.
- Select open-weight base model and fine-tuning configuration.
- Run fine-tuning and evaluation.
- Design controlled continual-learning pipeline (human-reviewed data only).

## 11. Known Issues and Limitations
- No ML packages are installed in `ml/.venv` yet, and no datasets or training scripts exist yet.
- Existing application code (`apps/web`, `apps/api`, `packages/shared`), schemas, auth, Gemini workflow, and NS-QME must remain untouched.
- Note: `demo-credentials.local.md` is present as an untracked file in the working tree on `feature/verdiqt-model-training`; do not commit it.

## 12. Exact Next Recommended Action
- Define the target fine-tuning task schema (inputs, outputs, and evaluation criteria aligned with Verdiqt's mediation workflow) and select public/synthetic dataset sources with verified licences.
