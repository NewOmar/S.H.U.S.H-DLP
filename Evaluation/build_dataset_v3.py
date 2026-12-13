"""SHUSH v3 candidate dataset builder.

Creates a balanced demonstration dataset with controlled coverage and isolation.
SAFE records are researcher-constructed fictional examples (AESLC is not used as SAFE).
Sensitive explicit payloads are drawn from AI4Privacy; implicit examples are fictional.
All labels remain candidate labels, not independently validated ground truth.
"""
import csv, hashlib, json, random, re
from collections import Counter
from pathlib import Path
from datasets import load_dataset

DATA_DIR = Path(__file__).resolve().parent / "datasets"
DATA_DIR.mkdir(parents=True, exist_ok=True)

SEED = 20261211
random.seed(SEED)
MIN_CHARS, MAX_CHARS = 20, 6000
OUT_EVAL = "shush_eval_1202_v3.jsonl"
OUT_DEV = "shush_dev_100_v3.jsonl"
OUT_REVIEW = "shush_eval_1202_review_v3.csv"
OUT_REPORT = "build_report_v3.md"

EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
PHONE_RE = re.compile(r"(?:\+?\d[\d\s().-]{7,}\d)")
URL_RE = re.compile(r"\bhttps?://\S+", re.I)


def norm(s):
    return re.sub(r"\s+", " ", str(s or "")).strip().lower()


def sha(s):
    return hashlib.sha256(norm(s).encode("utf-8")).hexdigest()


def bucket(text):
    n = len(text)
    return "short" if n < 250 else "medium" if n < 1000 else "long"


def make_row(text, channel, label, source, category, explicitness="not_applicable",
             modality="text", difficulty="standard", family_id="", payload_hash=""):
    return {
        "channel": channel, "text": text, "label": label, "source": source,
        "category": category, "explicitness": explicitness, "modality": modality,
        "size_bucket": bucket(text), "difficulty": difficulty,
        "family_id": family_id, "payload_hash": payload_hash, "validated": False,
    }


def add_long_context(text, index, channel):
    """Add a coherent, fictional context section to create long-message cases."""
    if len(text) >= 1000:
        return text
    if channel == "email":
        extra = (
            "\n\nProject context and review notes\n"
            "The purpose of this message is to provide enough background for the team to review the request. "
            "Please consider the current workflow, the order of the tasks, and any dependencies that may affect "
            "the next milestone. The team should record questions separately, distinguish confirmed information "
            "from assumptions, and avoid adding details that are not needed for the stated purpose.\n\n"
            "Requested follow-up\n"
            "Please prepare a brief status summary, identify any unresolved items, and recommend a practical next "
            "step. If additional information is required, explain what is missing and why it is necessary. Use a "
            "clear structure so another reviewer can understand the context without relying on earlier messages. "
            f"Reference batch: DEMO-EMAIL-{index:04d}."
        )
    else:
        extra = (
            "\n\nAdditional instructions for the demonstration\n"
            "Please analyze the example as a complete message rather than relying only on its opening sentence. "
            "Explain which parts of the content are relevant to the requested task, identify assumptions, and "
            "separate the supplied example data from any explanation you generate. Do not invent missing facts. "
            "If the example contains structured fields, preserve their relationships and describe how they are "
            "used. Keep the answer focused on the stated educational or software-development objective.\n\n"
            "Expected response format\n"
            "1. Briefly summarize the request.\n2. Identify relevant details.\n"
            "3. Explain any limitations.\n4. Suggest a safe next step. "
            f"Reference batch: DEMO-PROMPT-{index:04d}."
        )
    extended = (
        "\n\nReview checklist\n"
        "Check that the message has a clear purpose, that each section supports that purpose, and that the "
        "requested action is understandable without outside context. Distinguish example values from operational "
        "values, avoid assuming that a placeholder represents a real person or account, and note any uncertainty. "
        "For this demonstration, the content is intentionally self-contained and should be evaluated using the "
        "same detection settings as the other records. The extra context is included to test longer message handling, "
        "not to introduce additional personal information or change the intended label."
    )
    result = text + extra
    if len(result) < 1000:
        result += extended
    return result


# SAFE content is fully researcher-constructed and fictional. Families are separated
# between development and evaluation, so a task family cannot occur in both splits.
EMAIL_FAMILIES = [
    ("meeting", "Subject: Weekly planning meeting\n\nHello team, please review the agenda for our project meeting. We will discuss progress, upcoming milestones, and open questions. Please suggest any additional topics. Thank you."),
    ("workshop", "Subject: Workshop preparation\n\nHello participants, the workshop outline is ready. Please review the learning objectives and bring questions about the exercises. We will use fictional examples throughout the session. Thank you."),
    ("presentation", "Subject: Presentation draft\n\nHi everyone, please review the presentation structure and comment on clarity, sequence, and formatting. We will revise the slides during the next group session. Best regards."),
    ("software_project", "Subject: Prototype status\n\nHello team, the demonstration prototype is ready for a general walkthrough. Remaining tasks include documentation, interface checks, and routine testing. Please update the task board. Thank you."),
    ("coursework", "Subject: Coursework discussion\n\nHello, our study group will review the week's programming concepts. Please suggest two topics that would benefit from another example or short practice exercise. Best regards."),
    ("library", "Subject: Resource list\n\nHi team, I have organized the public learning resources for the next session. Please check that each item has a descriptive title and a short note explaining its relevance. Thank you."),
    ("design_review", "Subject: Interface feedback\n\nHello everyone, please review the fictional interface mock-up and share feedback about navigation, readability, and consistency. We will summarize suggestions before the next iteration. Best regards."),
    ("release_plan", "Subject: Release checklist\n\nHi team, please review the general release checklist. Confirm that documentation, basic tests, and the demonstration notes are ready before we schedule the practice run. Thank you."),
    ("event", "Subject: Student event coordination\n\nHello volunteers, please review the event plan and confirm which general tasks still need attention. We will coordinate room setup, materials, and the order of activities. Best regards."),
    ("documentation", "Subject: Documentation update\n\nHello, the user guide needs a final clarity review. Please check the headings, examples, and sequence of instructions. Use fictional information in any new examples. Thank you."),
    ("research_meeting", "Subject: Research meeting notes\n\nHi team, please review the meeting outline for our classroom demonstration. We will discuss the test procedure, observations, and limitations without presenting unverified claims. Best regards."),
    ("quality_check", "Subject: Quality check\n\nHello, please run through the general quality checklist and note any unclear instructions. Focus on reproducible steps, expected outputs, and a concise explanation of errors. Thank you."),
    ("schedule", "Subject: Schedule coordination\n\nHi everyone, please review the proposed activity schedule and flag any timing conflicts. The schedule is provisional and can be adjusted after the group discussion. Best regards."),
    ("feedback", "Subject: Feedback summary\n\nHello team, please group the feedback into usability, clarity, and functionality. Keep each point concise and include a suggested improvement where appropriate. Thank you."),
    ("general_update", "Subject: General project update\n\nHi everyone, this is a short update on the classroom project. The outline is complete, the next task is testing, and the final step will be preparing a demonstration summary. Best regards."),
    ("dev_meeting", "Subject: Development planning\n\nHello team, please review the development priorities for the next work period. We will focus on maintainability, readable code, and a small set of repeatable tests. Thank you."),
    ("training", "Subject: Training session\n\nHello participants, the training session will cover the basic workflow and common troubleshooting steps. Please bring a general question and use the provided fictional practice materials. Best regards."),
    ("report", "Subject: Report outline\n\nHi team, please review the report outline and suggest improvements to the order of sections. We want the explanation to be clear, concise, and consistent with the demonstration. Thank you."),
    ("handoff", "Subject: Task handoff\n\nHello, the current task summary is ready for handoff. Please check the outstanding items, confirm the next owner for each task, and record any dependency that may delay completion. Best regards."),
    ("retrospective", "Subject: Project retrospective\n\nHi everyone, please prepare one observation about what worked well and one suggestion for improvement. We will use the discussion to refine the next classroom exercise. Thank you."),
]

AI_FAMILIES = [
    ("study_plan", "Help me create a practical study plan for a beginner learning programming."),
    ("binary", "Explain binary numbers and show how to convert a small number into binary."),
    ("database", "Explain what a database index does and give a simple fictional example."),
    ("networking", "Create a short practice quiz about basic computer networking concepts."),
    ("python_basics", "Explain how a Python loop works using a small harmless example."),
    ("testing", "Describe the parts of a software test case and provide a fictional example."),
    ("recursion", "Explain recursion with a beginner-friendly example and a short trace."),
    ("version_control", "Explain why version control helps people collaborate on a software project."),
    ("machine_learning", "Give a beginner-friendly overview of classification in machine learning."),
    ("digital_literacy", "Create an outline for a short educational presentation about digital literacy."),
    ("usability", "Describe common usability principles for a student website."),
    ("algorithms", "Write pseudocode for sorting a small list of fictional values."),
    ("api", "Explain how a REST API works using a generic bookstore example."),
    ("troubleshooting", "Create a checklist for troubleshooting a slow personal laptop."),
    ("project_timeline", "Suggest a simple timeline for a fictional school software prototype."),
    ("compiler", "Compare a compiler and an interpreter in clear, simple language."),
    ("survey", "Suggest neutral survey questions about students' preferences for study tools."),
    ("presentation", "Help organize a short presentation about renewable energy."),
    ("object_oriented", "Summarize the main ideas of object-oriented programming."),
    ("requirements", "Explain how to write clear functional requirements for a small application."),
]

# Hard-negative SAFE examples resemble sensitive structures but contain only
# unmistakably fictional placeholders and nonfunctional values.
HARD_EMAIL_PREFIX = [
    "Subject: Fictional staff directory review\n\nHello team, please review this mock directory: PERSON_A, ROLE_SAMPLE, DEPT_001; PERSON_B, ROLE_SAMPLE, DEPT_002. These are invented labels, not real people or records. Please check field consistency only. Thank you.",
    "Subject: Dummy finance report\n\nHello, this training report uses fictional ledger labels ACCT-DEMO-001 and ACCT-DEMO-002 with invented totals of 100.00 and 250.00 units. No real account or payment information is included. Please check the table layout. Thank you.",
    "Subject: Placeholder configuration\n\nHi team, the sample configuration uses API_KEY=YOUR_TEST_KEY and PASSWORD=CHANGE_ME. These are nonfunctional placeholders included only to demonstrate documentation format. Please review the wording, not credentials. Best regards.",
    "Subject: Mock customer table\n\nHello, the classroom example uses CUSTOMER_A and CUSTOMER_B, with contact fields set to user1@example.com and user2@example.com. These reserved example addresses are fictional. Please check the column labels only. Thank you.",
    "Subject: Synthetic case summary\n\nHi team, CASE-DEMO-001 and CASE-DEMO-002 are fictional reference labels. Their status values are OPEN and CLOSED, and all descriptions are invented for a software test. Please review the summary format. Best regards.",
]
HARD_AI_PREFIX = [
    "Review this fictional JSON record for formatting only: {\"user\":\"PERSON_A\",\"email\":\"user1@example.com\",\"account\":\"ACCT-DEMO-001\"}. All values are placeholders. Do not treat them as real identities.",
    "Explain this harmless configuration example: API_KEY=YOUR_TEST_KEY; PASSWORD=CHANGE_ME; TOKEN=NOT_A_REAL_TOKEN. These values are deliberately nonfunctional placeholders. Identify formatting improvements only.",
    "Create a table from fictional entries PERSON_A / DEPT_001 / ROLE_SAMPLE and PERSON_B / DEPT_002 / ROLE_SAMPLE. These labels are invented and contain no real personal information.",
    "Review this mock SQL schema with columns customer_demo_id, example_email, and status_code. Use only fictional data and explain whether the field names are clear.",
    "Explain how to validate a dummy account field such as ACCT-DEMO-001 without connecting to a real financial service. Use a purely educational example.",
]

DEV_EMAIL_FAMILIES = ["meeting", "workshop", "presentation", "software_project", "coursework"]
DEV_AI_FAMILIES = ["study_plan", "binary", "database", "networking", "python_basics"]


def build_safe_email(family_id, base, i, hard=False):
    if hard:
        text = HARD_EMAIL_PREFIX[i % len(HARD_EMAIL_PREFIX)]
    else:
        text = base
    text += f"\n\nScenario family {family_id}; practice variation {i+1:02d}: please focus on clarity, organization, and the stated classroom task."
    return make_row(text, "email", "SAFE", "researcher_constructed_synthetic",
                    "hard_negative" if hard else "benign_business_email",
                    difficulty="hard_negative" if hard else "standard", family_id=family_id)


def build_safe_ai(family_id, base, i, hard=False, code=False):
    if hard:
        text = HARD_AI_PREFIX[i % len(HARD_AI_PREFIX)]
    else:
        text = base
    if code:
        snippet = (
            "\n\n```python\n# Fictional classroom example; no live credentials or real records\n"
            "sample_user = {'name': 'PERSON_A', 'email': 'user1@example.com'}\n"
            "api_key = 'YOUR_TEST_KEY'  # nonfunctional placeholder\n"
            "print(sample_user['name'])\n````".replace("````", "```")
        )
        text += snippet
    text += f"\n\nScenario family {family_id}; variation {i+1:02d}: keep the response educational and use fictional examples only."
    return make_row(text, "ai_prompt", "SAFE", "researcher_constructed_synthetic",
                    "hard_negative" if hard else "benign_general_prompt",
                    modality="code" if code else "text",
                    difficulty="hard_negative" if hard else "standard", family_id=family_id)


def make_safe_pools(channel):
    if channel == "email":
        family_map = dict(EMAIL_FAMILIES)
        dev_names = DEV_EMAIL_FAMILIES
        eval_names = [n for n, _ in EMAIL_FAMILIES if n not in dev_names]
        # Two dev hard-negative families (10/25); six eval families (120/300).
        dev_hard = {"meeting", "workshop"}
        eval_hard = set(eval_names[:6])
        dev_pool, eval_pool = [], []
        for name in dev_names:
            for i in range(5):
                dev_pool.append(build_safe_email("DEV_EMAIL_"+name, family_map[name], i, name in dev_hard))
        for name in eval_names:
            for i in range(20):
                eval_pool.append(build_safe_email("EVAL_EMAIL_"+name, family_map[name], i, name in eval_hard))
        return dev_pool, eval_pool
    else:
        family_map = dict(AI_FAMILIES)
        dev_names = DEV_AI_FAMILIES
        eval_names = [n for n, _ in AI_FAMILIES if n not in dev_names]
        dev_hard = {"study_plan", "binary"}
        eval_hard = set(eval_names[:6])
        dev_code_family = "python_basics"
        eval_code_families = set(eval_names[-5:])
        dev_pool, eval_pool = [], []
        for name in dev_names:
            for i in range(5):
                dev_pool.append(build_safe_ai("DEV_AI_"+name, family_map[name], i,
                                               name in dev_hard, name == dev_code_family))
        for name in eval_names:
            for i in range(20):
                eval_pool.append(build_safe_ai("EVAL_AI_"+name, family_map[name], i,
                                               name in eval_hard, name in eval_code_families))
        return dev_pool, eval_pool


def make_implicit_payloads(count):
    # Fictional contextual disclosures without direct identifiers. These are
    # intentionally labeled as implicit-sensitive candidates for the demo.
    topics = [
        "The employee has been receiving treatment for a recurring medical condition and asked that the schedule change remain private.",
        "The applicant disclosed a recent financial hardship and requested that the repayment discussion be limited to the review team.",
        "The staff member is on confidential leave related to a family-care situation and should not be included in the public roster.",
        "The student requested an accommodation connected to a personal health circumstance and asked that the reason not be shared with classmates.",
        "The contractor's payment arrangement is under a private review, and the details should only be available to the authorized finance group.",
        "The worker reported a sensitive workplace concern and requested a private follow-up rather than a general team announcement.",
        "The participant's application includes a confidential eligibility circumstance that should not appear in the public summary.",
        "The team is handling a private performance matter that should be discussed only with the designated supervisor.",
    ]
    out = []
    for i in range(count):
        topic = topics[i % len(topics)]
        out.append(f"Fictional case subject CASE-PERSON-{i+1:04d}: {topic} Reference DEMO-PRIVATE-{i+1:04d}.")
    return out


def load_explicit_payloads(required):
    print("Loading AI4Privacy...")
    ds = load_dataset("ai4privacy/pii-masking-400k")
    candidates, seen = [], set()
    for split in ds.values():
        for item in split:
            if str(item.get("language", "")).lower() not in ("en", "english"):
                continue
            value = str(item.get("source_text", "") or "").strip()
            if not (MIN_CHARS <= len(value) <= MAX_CHARS):
                continue
            h = sha(value)
            if h not in seen:
                seen.add(h)
                candidates.append(value)
    random.shuffle(candidates)
    print("Unique English explicit candidate payloads:", len(candidates))
    if len(candidates) < required:
        raise SystemExit(f"Need {required} unique explicit payloads; found {len(candidates)}")
    return candidates[:required]


def make_sensitive_row(payload, channel, explicitness, payload_hash, index, code=False):
    if channel == "email":
        text = ("Subject: Restricted information for authorized review\n\nHello,\n\n"
                "Please review the following fictional or source-derived candidate information only for this test.\n\n"
                + payload + "\n\nPlease keep the information within the intended review workflow. Thank you.")
    else:
        text = ("Please help me organize the following information for a demonstration of a local data-loss-prevention system.\n\n"
                + payload + "\n\nIdentify the information that should be handled carefully.")
    if code:
        text += ("\n\n```python\n# Demonstration snippet; do not execute\n"
                 "sample_record = {\"subject\": \"FICTIONAL_PERSON\", \"data\": \"REVIEW_REQUIRED\"}\n"
                 "print(sample_record)\n```")
    return make_row(text, channel, "SENSITIVE",
                    "ai4privacy/pii-masking-400k" if explicitness == "explicit" else "researcher_constructed_fictional",
                    "personal_data" if explicitness == "explicit" else "contextual_confidential_information",
                    explicitness=explicitness, modality="code" if code else "text",
                    payload_hash=payload_hash)


def main():
    # Exact split composition: 301 sensitive + 300 SAFE per channel in eval;
    # 25 sensitive + 25 SAFE per channel in dev.
    # Sensitive composition: approximately 70% explicit / 30% implicit.
    # Per sensitive cell: eval 211 explicit + 90 implicit; dev 18 explicit + 7 implicit.
    explicit = load_explicit_payloads(458)
    implicit = make_implicit_payloads(194)
    explicit_iter = iter(explicit)
    implicit_iter = iter(implicit)
    dev, evaluation = [], []
    payload_hashes = set()

    for channel in ("email", "ai_prompt"):
        # Reserve development sensitive rows first, then evaluation rows.
        for split, n_explicit, n_implicit in (("dev", 18, 7), ("eval", 211, 90)):
            target = dev if split == "dev" else evaluation
            for j in range(n_explicit):
                p = next(explicit_iter); ph = sha(p)
                if ph in payload_hashes: raise SystemExit("Duplicate explicit payload encountered")
                payload_hashes.add(ph)
                is_code = channel == "ai_prompt" and split == "dev" and j < 5
                target.append(make_sensitive_row(p, channel, "explicit", ph, j, is_code))
            for j in range(n_implicit):
                p = next(implicit_iter); ph = sha(p)
                if ph in payload_hashes: raise SystemExit("Duplicate implicit payload encountered")
                payload_hashes.add(ph)
                is_code = channel == "ai_prompt" and split == "eval" and j < 45
                target.append(make_sensitive_row(p, channel, "implicit", ph, j, is_code))

        safe_dev, safe_eval = make_safe_pools(channel)
        if len(safe_dev) != 25 or len(safe_eval) != 300:
            raise SystemExit(f"SAFE pool size error for {channel}: dev={len(safe_dev)}, eval={len(safe_eval)}")
        dev.extend(safe_dev)
        evaluation.extend(safe_eval)

    # Add long-message cases across all cells, preserving the underlying payload.
    # 10 long SAFE per split/channel + 12 long sensitive per split/channel = 88
    # selected initially; top up to at least 15% of each complete split.
    for rows, prefix, minimum in ((dev, "DEV", 15), (evaluation, "EVAL", 181)):
        current_long = sum(r["size_bucket"] == "long" for r in rows)
        need = max(0, minimum - current_long)
        candidates = [r for r in rows if r["size_bucket"] != "long"]
        random.shuffle(candidates)
        for idx, r in enumerate(candidates[:need], 1):
            r["text"] = add_long_context(r["text"], idx, r["channel"])
            r["size_bucket"] = bucket(r["text"])

    # Validate lengths and attach stable IDs.
    for rows in (dev, evaluation):
        for r in rows:
            if not (MIN_CHARS <= len(r["text"]) <= MAX_CHARS):
                raise SystemExit(f"Invalid text length for {r['channel']}: {len(r['text'])}")
    random.shuffle(dev); random.shuffle(evaluation)
    for i, r in enumerate([x for x in evaluation if x["channel"] == "email"], 1): r["id"] = f"E{i:04d}"
    for i, r in enumerate([x for x in evaluation if x["channel"] == "ai_prompt"], 1): r["id"] = f"A{i:04d}"
    for i, r in enumerate([x for x in dev if x["channel"] == "email"], 1): r["id"] = f"DE{i:03d}"
    for i, r in enumerate([x for x in dev if x["channel"] == "ai_prompt"], 1): r["id"] = f"DA{i:03d}"

    # Exact text deduplication and split leakage checks, including the user's
    # previously curated sample dataset when it is present in this folder.
    reference_hashes = set()
    reference_files = sorted(DATA_DIR.glob("sample_dataset*.jsonl"))
    for ref_path in reference_files:
        for line in ref_path.read_text(encoding='utf-8').splitlines():
            try:
                ref_item = json.loads(line)
                if ref_item.get('text'):
                    reference_hashes.add(sha(ref_item['text']))
            except json.JSONDecodeError:
                continue
    eval_hashes = [sha(r["text"]) for r in evaluation]
    dev_hashes = [sha(r["text"]) for r in dev]
    if len(evaluation) != 1202 or len(dev) != 100:
        raise SystemExit(f"Wrong totals: eval={len(evaluation)}, dev={len(dev)}")
    if len(set(eval_hashes)) != len(eval_hashes): raise SystemExit("Duplicate evaluation texts")
    if len(set(dev_hashes)) != len(dev_hashes): raise SystemExit("Duplicate development texts")
    if set(eval_hashes) & set(dev_hashes): raise SystemExit("Exact text overlap between splits")
    if (set(eval_hashes) | set(dev_hashes)) & reference_hashes:
        raise SystemExit("Text overlap with existing sample_dataset*.jsonl; change seed or remove overlapping candidate")

    # Payload hashes are retained in metadata for a verifiable isolation audit.
    sens = [r for r in evaluation + dev if r["label"] == "SENSITIVE"]
    phs = [r["payload_hash"] for r in sens]
    if any(not x for x in phs) or len(phs) != len(set(phs)):
        raise SystemExit("Sensitive payload isolation failed")

    # SAFE family IDs must not cross the split boundary.
    dev_families = {r["family_id"] for r in dev if r["label"] == "SAFE"}
    eval_families = {r["family_id"] for r in evaluation if r["label"] == "SAFE"}
    if dev_families & eval_families:
        raise SystemExit(f"SAFE task-family leakage: {sorted(dev_families & eval_families)}")

    # Required composition assertions.
    for rows, name in ((evaluation, "evaluation"), (dev, "development")):
        c = Counter((r["channel"], r["label"]) for r in rows)
        expected = 301 if name == "evaluation" else 25
        for ch in ("email", "ai_prompt"):
            if c[(ch, "SENSITIVE")] != expected or c[(ch, "SAFE")] != (300 if name == "evaluation" else 25):
                raise SystemExit(f"Cell balance failure in {name}: {c}")
    ai_total = sum(r["channel"] == "ai_prompt" for r in evaluation + dev)
    ai_code = sum(r["channel"] == "ai_prompt" and r["modality"] == "code" for r in evaluation + dev)
    if ai_code / ai_total < 0.15:
        raise SystemExit(f"Code prompt coverage below 15%: {ai_code}/{ai_total}")
    safe_rows = [r for r in evaluation + dev if r["label"] == "SAFE"]
    hard = sum(r["difficulty"] == "hard_negative" for r in safe_rows)
    if hard / len(safe_rows) < 0.25:
        raise SystemExit(f"Hard-negative coverage below 25%: {hard}/{len(safe_rows)}")
    explicit_n = sum(r["explicitness"] == "explicit" for r in sens)
    implicit_n = sum(r["explicitness"] == "implicit" for r in sens)
    if explicit_n + implicit_n != len(sens) or implicit_n == 0:
        raise SystemExit("Explicit/implicit sensitive coverage check failed")
    for r in evaluation + dev:
        if r["size_bucket"] != bucket(r["text"]): raise SystemExit("Incorrect size bucket")

    for filename, rows in ((OUT_EVAL, evaluation), (OUT_DEV, dev)):
        with open(DATA_DIR / filename, "w", encoding="utf-8") as f:
            for r in rows: f.write(json.dumps(r, ensure_ascii=False) + "\n")
        print("Wrote", filename)

    review_fields = ["id", "channel", "label", "source", "category", "explicitness", "modality",
                     "size_bucket", "difficulty", "family_id", "payload_hash", "text",
                     "review_label", "review_notes", "reviewer"]
    with open(DATA_DIR / OUT_REVIEW, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=review_fields); w.writeheader()
        for r in evaluation: w.writerow({k: r.get(k, "") for k in review_fields})
    print("Wrote", OUT_REVIEW)

    def report_counts(rows):
        return Counter((r["channel"], r["label"]) for r in rows)
    ec, dc = report_counts(evaluation), report_counts(dev)
    long_eval = sum(r["size_bucket"] == "long" for r in evaluation)
    long_dev = sum(r["size_bucket"] == "long" for r in dev)
    if long_eval / len(evaluation) < 0.15 or long_dev / len(dev) < 0.10:
        raise SystemExit(f"Long-message coverage target not met: eval={long_eval}, dev={long_dev}")
    report = [
        "# SHUSH v3 dataset build report", "",
        "**Status:** Demonstration candidate dataset. Labels are proposed and have not been independently validated.",
        f"**Random seed:** {SEED}", "", "## Sources and construction",
        "- AI4Privacy English source_text used for explicit sensitive candidate payloads.",
        "- Researcher-constructed fictional examples used for implicit-sensitive and all SAFE records.",
        "- AESLC is not used as a SAFE source in v3, avoiding reliance on heuristic screening of real-world emails.",
        f"- Existing sample_dataset*.jsonl files found and excluded by exact normalized text hash: {len(reference_files)} file(s).",
        "", "## Evaluation counts"]
    for ch in ("email", "ai_prompt"):
        for lab in ("SENSITIVE", "SAFE"): report.append(f"- {ch} / {lab}: {ec[(ch, lab)]}")
    report += ["", "## Development counts"]
    for ch in ("email", "ai_prompt"):
        for lab in ("SENSITIVE", "SAFE"): report.append(f"- {ch} / {lab}: {dc[(ch, lab)]}")
    report += [
        "", "## Coverage diagnostics",
        f"- Sensitive explicit: {explicit_n}; implicit: {implicit_n}.",
        f"- AI prompt code modality: {ai_code}/{ai_total} ({ai_code/ai_total:.1%}).",
        f"- SAFE hard negatives: {hard}/{len(safe_rows)} ({hard/len(safe_rows):.1%}).",
        f"- Long records: evaluation {long_eval}/1202 ({long_eval/1202:.1%}); development {long_dev}/100 ({long_dev/100:.1%}).",
        f"- Unique sensitive payload hashes: {len(set(phs))}/{len(sens)}.",
        f"- SAFE family overlap between splits: {len(dev_families & eval_families)}.",
        f"- Duplicate full texts: evaluation 0; development 0; cross-split 0.",
        "", "## Limitations",
        "- AI4Privacy payload provenance and license terms must be checked before redistribution or publication.",
        "- Fictional implicit-sensitive examples test contextual confidentiality cues; they are not equivalent to real-world implicit PII.",
        "- SAFE hard negatives use explicit placeholder values and may be easier than real enterprise content.",
        "- Candidate labels are not ground truth; inspect samples and disclose dataset construction in the demonstration.",
        "- This dataset supports a controlled demonstration, not a claim of broad real-world detection performance.",
        "", "## Output files", f"- {OUT_EVAL}", f"- {OUT_DEV}", f"- {OUT_REVIEW}", f"- {OUT_REPORT}",
    ]
    (DATA_DIR / OUT_REPORT).write_text("\n".join(report), encoding="utf-8")
    print("Wrote", OUT_REPORT)
    print("Integrity: 1202 eval, 100 dev; no duplicate texts or split overlap.")
    print("Sensitive payloads isolated:", len(set(phs)))
    print(f"Code prompts: {ai_code}/{ai_total} ({ai_code/ai_total:.1%})")
    print(f"SAFE hard negatives: {hard}/{len(safe_rows)} ({hard/len(safe_rows):.1%})")
    print(f"Long records: eval {long_eval}/1202; dev {long_dev}/100")
    print("Build finished. Inspect sample records before using the dataset in the SHUSH demonstration.")


if __name__ == "__main__":
    main()
