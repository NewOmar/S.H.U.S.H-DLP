# SHUSH Objective 5 - Step-by-Step Testing Guide

Objective 5: compare configurations A, B and C on precision, recall, F1-score and leak-through rate using the labeled dataset of 1,202 outbound messages (601 email, 601 AI prompt).

## What is in this folder

| File | What it does |
|---|---|
| `classifier-core.js` | SHUSH's prompt, policies, chunking and Ollama call, plus the three configurations |
| `check_dataset.js` | Checks the dataset file (TC-06, TC-10) |
| `run_eval.js` | Runs every row under one configuration and saves the verdicts (TC-08, TC-09, TC-10) |
| `score.js` | Computes the metrics (TC-07, TC-09) |
| `sample_dataset.jsonl` | 12 made-up rows for practice and the pilot |
| `bad_rows.jsonl` | A file with an empty label, for TC-10 |
| `long_row.jsonl` | One 20,000-character message, for TC-10 |

The three configurations:
- **A:** two single-channel detectors. Email rows go to an email-only detector, AI-prompt rows to an AI-only detector.
- **B:** one model, no channel context (the Channel, Policy and Content type lines are left out of the prompt).
- **C:** SHUSH, one model with channel context.

Rule prefilter: **not used** in these scripts, so the comparison measures the model only. Failed checks count as BLOCK (fail-closed), the same as the extension.

## Dataset row format

One JSON object per line (`.jsonl`):

```
{"id":"E004","channel":"email","text":"...","label":"SENSITIVE","source":"researcher-built","explicitness":"explicit","modality":"text","size_bucket":"short","validated":true}
```

Required: `id`, `channel` (`email` or `ai_prompt`), `text`, `label` (`SENSITIVE` or `SAFE`). The other fields are for your moderator analysis and for proof that the faculty validated the label. Images are not supported by this runner.

---

## Step 0 - Setup (once)

1. Install Node.js 18 or newer. Check it with `node -v`.
2. Make sure Ollama is running and the model is installed:
   `ollama pull qwen2.5:1.5b`
3. Open a terminal inside this folder (`shush-eval`).
4. Check Ollama answers: `ollama list` should show `qwen2.5:1.5b`.

## Step 1 - TC-07: check the scoring math

```
node score.js --selftest
```

Expected: precision 0.7500, recall 0.6000, F1 0.6667, leak-through 0.4000, then `PASS`.
Proof: screenshot of the terminal.

## Step 2 - TC-06: check the dataset

Practice on the sample first:

```
node check_dataset.js sample_dataset.jsonl 6 6
```

Expected: 6 email rows, 6 AI-prompt rows, `PASS`.

Then on the real file once it is built:

```
node check_dataset.js shush_eval_1202.jsonl 601 601
```

Expected: 1,202 rows, 601 email, 601 AI prompt, nothing missing, `PASS`. The "Not yet validated" line should be 0 before the final run.
Proof: screenshot of the output, and a screenshot of the first few lines of the file.

## Step 3 - TC-10: bad input

Part 1, the empty label:

```
node check_dataset.js bad_rows.jsonl
```

Expected: `FAIL`, naming line 2 (B002) as having an empty label.

Part 2, the very long message (20,000 characters):

```
node run_eval.js long_row.jsonl C
```

Expected: the run finishes (1 / 1), no crash. Open `results_C_long_row.jsonl`: `"chunks"` is 6, meaning the message was split and capped at six model calls.
Proof: both terminal screenshots.

## Step 4 - TC-08: the three configurations really differ

Run the first 5 rows of the sample under each configuration:

```
node run_eval.js sample_dataset.jsonl A 5
node run_eval.js sample_dataset.jsonl B 5
node run_eval.js sample_dataset.jsonl C 5
```

Open the three result files (`results_A_sample_dataset.jsonl` and so on) in a text editor and look at one line each:
- **C:** `prompt_preview` starts with `Channel: email`, a `Policy:` line and a `Content type:` line.
- **B:** `prompt_preview` starts straight at `Text to classify:` with no channel lines.
- **A:** the same as B in the preview, but `"detector"` says `email-only detector` (or `ai_prompt-only detector`), and `"config"` is `A`.

Proof: a screenshot of one line from each file side by side.

Delete these 5-row result files before the pilot so they don't get mixed in:
`del results_*_sample_dataset.jsonl` (Windows) or `rm results_*_sample_dataset.jsonl` (Mac/Linux).

## Step 5 - Pilot run (about 60 rows)

1. Make a pilot file with 30 email and 30 AI-prompt rows (mixed sensitive and safe) taken from your dataset. Call it `pilot_60.jsonl`.
2. Check it: `node check_dataset.js pilot_60.jsonl 30 30`
3. Run all three:

```
node run_eval.js pilot_60.jsonl A
node run_eval.js pilot_60.jsonl B
node run_eval.js pilot_60.jsonl C
```

4. Score them:

```
node score.js results_A_pilot_60.jsonl results_B_pilot_60.jsonl results_C_pilot_60.jsonl --expect 60
```

Expected: each file reports 60 rows and `Row count check: PASS`. This is your **pilot evidence**. Label it as a pilot in any write-up. A short pilot also tells you how long one call takes, so you can plan the full run.

## Step 6 - TC-09: the full run (1,202 rows x 3 = 3,606 checks)

Before starting:
- Freeze the code and prompt. Don't change them after this point.
- Delete any old `results_*` files for the dataset.
- Plug in the laptop, turn off sleep, and close heavy programs. Run A, B and C under the same conditions.

```
node run_eval.js shush_eval_1202.jsonl A
node run_eval.js shush_eval_1202.jsonl B
node run_eval.js shush_eval_1202.jsonl C
```

If a run stops, start the same command again. It skips finished rows and continues. When it ends, the terminal shows `1202 / 1202` and the number of failed checks.

Then score:

```
node score.js results_A_shush_eval_1202.jsonl results_B_shush_eval_1202.jsonl results_C_shush_eval_1202.jsonl --expect 1202
```

Expected: 1,202 rows in each file, `Row count check: PASS` three times, and the metrics table. The paired-comparison lines at the bottom (how many items only one configuration got right) are the inputs for McNemar's test. `scores_summary.csv` is saved for your tables.
Proof: the terminal at `1202 / 1202` for each configuration, the three result files with their row counts, and the score output.

## Proof checklist

| Test | What to capture |
|---|---|
| TC-06 | `check_dataset.js` output (601 / 601 / PASS) and the first lines of the dataset |
| TC-07 | `--selftest` output next to your hand calculation (3/4, 3/5, F1, 2/5) |
| TC-08 | One result line from each of A, B and C showing the prompt and detector difference |
| TC-09 | `1202 / 1202` for each configuration, plus the `score.js` output with three PASS lines |
| TC-10 | The rejection of line 2 in `bad_rows.jsonl`, and the long message finishing with `chunks: 6` |

Every screenshot should show the date and time, the folder name and the command you ran.

## Troubleshooting

| Problem | Fix |
|---|---|
| Every row says `Failed checks` and `Classifier error` | Ollama isn't running. Start it, then delete the result file and run again |
| `Model qwen2.5:1.5b not installed` | Run `ollama pull qwen2.5:1.5b` |
| `node` is not recognized | Install Node.js and reopen the terminal |
| Row count check FAIL | A run stopped early. Run the same command again to resume, then re-score |
| The run is slow | Time the pilot first. Close other programs. The first call is slower because the model has to load |

## Things to confirm with your groupmate

1. `classifier-core.js` is a copy of the prompt and chunking from `background.js`. If you change the prompt in the extension, change it here too, or the test no longer matches what you ship. The long-message chunk ranking uses a simple keyword count instead of the extension's pattern match, which only matters for messages over about 16,000 characters.
2. Config A here uses two detector prompts on the same model. If the paper says the detectors are loaded as two separate models (needed for the Objective 6 memory comparison), create two Ollama models and point each channel at its own. The accuracy test in Objective 5 is unaffected.
3. Leak-through rate is the sensitive items that were allowed, divided by all sensitive items. This equals 1 minus recall, so state that in the methodology.
