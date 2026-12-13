# Evaluation folder guide

## Folder layout

| Location | Contents |
|---|---|
| `datasets/` | Dataset versions, review worksheets, build reports, and small test fixtures. |
| `results/` | Outputs from future evaluation runs and score calculations. |
| `results/prior_root_outputs/` | Preserved result files and score summary that were previously stored directly in `Evaluation/`. These are a separate rerun, not the frozen final benchmark. |
| `FINAL_V3_RESULTS/` | Frozen final-v3 result package used for the reported comparison. Kept unchanged. |
| `evidence/` | Saved pilot evidence. |
| `*.js`, `*.py` | Evaluation and dataset-building scripts. |

## Running the evaluation

Run commands from this `Evaluation/` folder or pass paths from the repository root. The scripts resolve dataset/result paths and always save generated run files under `Evaluation/results/`.

```powershell
node check_dataset.js datasets/shush_eval_1202_v3.jsonl 601 601
node run_eval.js datasets/shush_eval_1202_v3.jsonl B
node run_eval.js datasets/shush_eval_1202_v3.jsonl C
node score.js results/results_B_shush_eval_1202_v3.jsonl results/results_C_shush_eval_1202_v3.jsonl --expect 1202
```

The evaluation runner supports only **B** (unified model without channel context) and **C** (channel-aware SHUSH). In the study write-up, these map to Configuration **A** and Configuration **B**, respectively.

`run_eval.js` resumes by skipping IDs already present in its output file. Use the same dataset, configuration, model, and prompt to resume. For a genuinely fresh run or changed settings, first move or rename only that configuration's result file in `results/`; do not combine predictions from different setups. `score.js` writes/overwrites `results/scores_summary.csv`.

The dataset-building scripts write generated datasets and reports to `datasets/`. Rebuilding v3 requires its Python dependencies and upstream datasets, and overwrites the corresponding named files in `datasets/`; retain a copy first if the current dataset must remain frozen.

## Preserved result sets

`FINAL_V3_RESULTS/` remains unchanged and contains the score set used in the paper. The former root-level B/C outputs were moved to `results/prior_root_outputs/` without editing. They contain the same 1,202 record IDs but different predictions and metrics from `FINAL_V3_RESULTS`; treat them as a separate rerun, not as duplicates or replacements for the frozen final result. Compare datasets, model/runtime details, and code settings before interpreting the difference.
