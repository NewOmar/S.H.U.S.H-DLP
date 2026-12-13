# SHUSH Evaluation Runner Guide

This guide covers the two configurations in the final study comparison, and the basic dataset and scoring checks.

## Final study configurations

The evaluation runner supports these two configurations:

| Study label | Runner label | Meaning |
|---|---|---|
| Configuration A | B | Unified model without channel context |
| Configuration B | C | Channel-aware SHUSH |

The runner's rule prefilter is disabled so this experiment compares model prompting. Failed classifier checks are treated as BLOCK.

## Where files are stored

- Datasets and test fixtures: `datasets/`
- New prediction files and score summary: `results/`
- Frozen final benchmark files: `FINAL_V3_RESULTS/`
- Earlier root-level rerun outputs: `results/prior_root_outputs/`

The JavaScript commands below can be run from this `Evaluation/` folder. Input paths can also be supplied relative to the repository root.

## 1. Check scoring arithmetic

```powershell
node score.js --selftest
```

Expected: precision 0.7500, recall 0.6000, F1 0.6667, leak-through 0.4000, then `PASS`.

## 2. Validate the dataset

```powershell
node check_dataset.js datasets/sample_dataset.jsonl 6 6
node check_dataset.js datasets/shush_eval_1202_v3.jsonl 601 601
```

The v3 dataset should report 1,202 rows, 601 per channel, and `PASS`. The validator reports unvalidated labels; a `PASS` does not mean labels are independently verified.

## 3. Check malformed and long input handling

```powershell
node check_dataset.js datasets/bad_rows.jsonl
node run_eval.js datasets/long_row.jsonl C
```

The invalid dataset should fail validation. The long-row run should complete; inspect `results/results_C_long_row.jsonl` for the six-chunk cap.

## 4. Smoke-test both study configurations

```powershell
node run_eval.js datasets/sample_dataset.jsonl B 5
node run_eval.js datasets/sample_dataset.jsonl C 5
```

Inspect the files under `results/`. Configuration B's prompt preview should omit channel/policy context; C's preview should include it. Score the two smoke runs with:

```powershell
node score.js results/results_B_sample_dataset.jsonl results/results_C_sample_dataset.jsonl --expect 5
```

## 5. Run the final v3 dataset

Confirm the dataset and classifier settings are frozen, then run:

```powershell
node run_eval.js datasets/shush_eval_1202_v3.jsonl B
node run_eval.js datasets/shush_eval_1202_v3.jsonl C
```

The per-row predictions are saved in `results/`. If interrupted, repeat the same command; finished IDs are skipped. A resumed run is only comparable when its existing result rows were produced with the same dataset, model, and prompts.

Score the completed runs:

```powershell
node score.js results/results_B_shush_eval_1202_v3.jsonl results/results_C_shush_eval_1202_v3.jsonl --expect 1202
```

The score summary is written to `results/scores_summary.csv`. The frozen benchmark previously reported in the paper remains in `FINAL_V3_RESULTS/`; rerunning inference can produce different predictions, so do not replace the frozen metrics without documenting the rerun.

## Important notes

- Before a fresh run with changed settings, move or rename only the corresponding output file under `results/`. Do not delete all saved results.
- If a run fails for a technical reason, inspect its `failed` count before interpreting score metrics.
- The candidate labels in v3 are not independently validated; report metrics as preliminary results on this dataset.
- Image/file examples are not part of this automated text benchmark.
