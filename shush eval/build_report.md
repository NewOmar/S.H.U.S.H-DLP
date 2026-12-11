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
- This first build does not guarantee hard-negative, implicit/explicit, code-prompt, or size distributions. Audit and refine before evaluation.

## Output files
- shush_eval_1202.jsonl
- shush_dev_100.jsonl
- shush_eval_1202_review.csv
- build_report.md