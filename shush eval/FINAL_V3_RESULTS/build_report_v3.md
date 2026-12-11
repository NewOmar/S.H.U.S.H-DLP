# SHUSH v3 dataset build report

**Status:** Demonstration candidate dataset. Labels are proposed and have not been independently validated.
**Random seed:** 20261211

## Sources and construction
- AI4Privacy English source_text used for explicit sensitive candidate payloads.
- Researcher-constructed fictional examples used for implicit-sensitive and all SAFE records.
- AESLC is not used as a SAFE source in v3, avoiding reliance on heuristic screening of real-world emails.
- Existing sample_dataset*.jsonl files found and excluded by exact normalized text hash: 1 file(s).

## Evaluation counts
- email / SENSITIVE: 301
- email / SAFE: 300
- ai_prompt / SENSITIVE: 301
- ai_prompt / SAFE: 300

## Development counts
- email / SENSITIVE: 25
- email / SAFE: 25
- ai_prompt / SENSITIVE: 25
- ai_prompt / SAFE: 25

## Coverage diagnostics
- Sensitive explicit: 458; implicit: 194.
- AI prompt code modality: 155/651 (23.8%).
- SAFE hard negatives: 260/650 (40.0%).
- Long records: evaluation 181/1202 (15.1%); development 15/100 (15.0%).
- Unique sensitive payload hashes: 652/652.
- SAFE family overlap between splits: 0.
- Duplicate full texts: evaluation 0; development 0; cross-split 0.

## Limitations
- AI4Privacy payload provenance and license terms must be checked before redistribution or publication.
- Fictional implicit-sensitive examples test contextual confidentiality cues; they are not equivalent to real-world implicit PII.
- SAFE hard negatives use explicit placeholder values and may be easier than real enterprise content.
- Candidate labels are not ground truth; inspect samples and disclose dataset construction in the demonstration.
- This dataset supports a controlled demonstration, not a claim of broad real-world detection performance.

## Output files
- shush_eval_1202_v3.jsonl
- shush_dev_100_v3.jsonl
- shush_eval_1202_review_v3.csv
- build_report_v3.md