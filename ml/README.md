# Verdiqt ML Extension (Experimental)

Isolated Python machine-learning workspace for dataset preparation, preprocessing, fine-tuning, evaluation, and controlled continual-learning research for Verdiqt.

## Isolation & Safety Rules

- **Monorepo isolation**: This directory is independent of `apps/web`, `apps/api`, and `packages/shared`. Do not install Python dependencies into the Node.js/TypeScript apps or modify root `package.json`.
- **Branch isolation**: Experimental work lives on `feature/verdiqt-model-training` (never modify or merge directly into `main`).
- **Data & secrets hygiene**: Raw/processed datasets, private evidence, credentials, API keys, and model weights/checkpoints are gitignored and must never be committed or hardcoded.
- **No automatic training/deployment**: Never train automatically on unreviewed AI-generated verdicts, and never deploy or integrate models into production automatically.

## Directory Layout

- `PROJECT_CONTEXT.md` — Continuity record read and updated on every task.
- `datasets/` — `raw/`, `interim/`, `processed/`, and `evaluation/` data stages (gitignored).
- `notebooks/` — Exploratory analysis notebooks.
- `src/` — Modular pipeline code (`data/`, `preprocessing/`, `training/`, `evaluation/`, `inference/`).
- `configs/` — Training, preprocessing, and evaluation configuration files.
- `checkpoints/` — Saved adapter/model checkpoints (gitignored).
- `experiments/` — Experiment logs and evaluation reports (gitignored).
- `requirements.txt` — Python dependencies for this isolated environment.

## Python Environment Setup

```bash
cd ml
python3 -m venv .venv
source .venv/bin/activate
# Install dependencies once specified in requirements.txt:
# pip install -r requirements.txt
```
