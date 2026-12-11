# SHUSH dataset build report

**Status:** Candidate dataset; labels are proposed, not faculty-validated.
**Random seed:** 20261126

## Sources
- AI4Privacy English source_text: sensitive candidates wrapped in channel context.
- AESLC email_body and subject_line: screened SAFE email candidates; screening is heuristic.
- Researcher-built generic SAFE prompts and emails used as supplements.
- Matching text from sample_dataset.jsonl excluded by normalized text hash where found.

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

## Limitations
- Automated screening cannot prove that a SAFE candidate contains no sensitive information.
- Labels require faculty review; these are not ground-truth labels.
- Review licensing and redistribution terms of each source before publication.
- Sensitive source payloads are assigned to only one channel and one split in v2.
- SAFE AI prompt variants still share a small number of base task families; do not treat this version as final until family-level separation and composition targets are addressed.
- This version does not yet guarantee hard-negative, implicit-sensitive, code-prompt, or size distributions. Audit and refine before evaluation.

## Output files
- shush_eval_1202_v2.jsonl
- shush_dev_100_v2.jsonl
- shush_eval_1202_review_v2.csv
- build_report_v2.md