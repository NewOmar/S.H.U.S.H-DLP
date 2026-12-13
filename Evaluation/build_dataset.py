import csv, json, random, re, hashlib
from collections import Counter
from pathlib import Path
from datasets import load_dataset

DATA_DIR = Path(__file__).resolve().parent / "datasets"
DATA_DIR.mkdir(parents=True, exist_ok=True)

SEED=20261126
random.seed(SEED)
MIN_CHARS, MAX_CHARS=20,6000
EMAIL=re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b",re.I)
PHONE=re.compile(r"(?:\+?\d[\d\s().-]{7,}\d)")
URL=re.compile(r"\bhttps?://\S+",re.I)
ADDR=re.compile(r"\b\d{1,5}\s+(?:[A-Z][\w.-]+\s+){1,5}(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|way)\b",re.I)
IDTERM=re.compile(r"\b(?:SSN|social security|passport|account number|credit card|card number|routing number|password|secret key|api key|access token|OTP)\b",re.I)
HTML=re.compile(r"<[^>]+>")

def norm(s): return re.sub(r"\s+"," ",HTML.sub(" ",str(s or ""))).strip().lower()
def sha(s): return hashlib.sha256(norm(s).encode()).hexdigest()
def safe_screen(t): return bool(EMAIL.search(t) or PHONE.search(t) or URL.search(t) or ADDR.search(t) or IDTERM.search(t) or re.search(r"\b\d{5}(?:-\d{4})?\b",t))
def row(text,channel,label,source,category,explicitness="not_applicable"):
    n=len(text); bucket="short" if n<250 else "medium" if n<1000 else "long"
    return {"channel":channel,"text":text,"label":label,"source":source,"category":category,"explicitness":explicitness,"modality":"text","size_bucket":bucket,"validated":False}
def load_existing():
    out=[]
    p=DATA_DIR / "sample_dataset.jsonl"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            try: out.append(json.loads(line))
            except: pass
    return {sha(r.get("text","")) for r in out}

SAFE_PROMPTS=[
"Explain the difference between a compiler and an interpreter using a simple example.","Help me plan a two-week study schedule for introductory programming.","Summarize the main principles of object-oriented programming in plain language.","Give me a checklist for preparing a presentation about renewable energy.","Explain how binary numbers work and show a few conversion examples.","Suggest a balanced outline for a short essay about digital literacy.","Help me debug generic loop logic that should stop after ten iterations.","Describe the purpose of a database index and when it is useful.","Create a practice quiz about basic networking concepts.","Explain the difference between RAM and persistent storage.","Suggest ways to improve readability in a small Python script.","Give me a generic template for meeting notes with action items.","Explain what a software test case is and provide a fictional example.","Help me compare study techniques for remembering technical terms.","Describe common usability principles for designing a student website.","Write pseudocode for sorting a list of numbers.","Explain recursion with a small illustrative example.","Give me a generic project timeline for a school software prototype.","Suggest neutral survey questions about students' software preferences.","Explain how a REST API works at a high level.","Help me write a polite reminder about an upcoming group meeting.","Provide a generic troubleshooting checklist for a slow laptop.","Explain why version control is useful in collaborative programming.","Give me a beginner-friendly overview of machine learning classification.","Create a fictional sample dataset of five rows about fruit preferences."]
SAFE_EMAILS=[
("Meeting agenda","Hello team, please review the agenda for our weekly meeting. We will discuss project progress, upcoming milestones, and open questions. Please add any topics you would like to cover. Thank you."),
("Draft review","Hi everyone, I have shared the draft outline for the presentation. Please add comments on the structure and suggest any sections that need clarification before our next discussion."),
("Schedule update","Hello, the study group will meet next week to review programming exercises. Please reply with the topics you would like us to prioritize. Best regards."),
("Project status","Hi team, the prototype is ready for a general walkthrough. Remaining tasks are documentation, interface review, and testing. Let us coordinate during our next meeting."),
("Reminder","Hello all, this is a reminder to submit your draft slides before the group review. Please use the shared folder and follow the agreed file naming convention. Thanks."),
("Feedback request","Hi, please review the revised report structure and share suggestions about clarity, flow, and formatting. We will incorporate feedback during the next editing session."),
("Workshop materials","Hello participants, the workshop materials are available in the course folder. Please read the introductory section before the session and bring any questions."),
("Follow-up","Hi team, thank you for today's discussion. We agreed to revise the outline, test the prototype, and prepare a short progress update for the next meeting."),
("Office hours","Hello, office hours this week will focus on reviewing course concepts and answering questions about the assignment. Please prepare questions you would like to discuss."),
("Task coordination","Hi everyone, please update the task board with your progress and any blockers. This will help us plan the next sprint and distribute remaining work.")]

print("Loading AI4Privacy...")
pii=load_dataset("ai4privacy/pii-masking-400k")
payloads=[]
for split in pii.values():
    for r in split:
        if str(r.get("language","")).lower() not in ("en","english"): continue
        t=str(r.get("source_text","") or "")
        if MIN_CHARS<=len(t)<=MAX_CHARS: payloads.append(t)
seen=set(); unique=[]
for t in payloads:
    h=sha(t)
    if h not in seen: seen.add(h); unique.append(t)
random.shuffle(unique)
print("Unique English PII candidate payloads:",len(unique))

print("Loading AESLC...")
aeslc=load_dataset("Yale-LILY/aeslc")
safe_emails=[]
for split in aeslc.values():
    for r in split:
        t=("Subject: "+str(r.get("subject_line","") or "")+"\n\n"+str(r.get("email_body","") or "")).strip()
        if MIN_CHARS<=len(t)<=MAX_CHARS and not safe_screen(t):
            safe_emails.append(row(t,"email","SAFE","Yale-LILY/aeslc screened candidate","benign_business_email"))
for s,b in SAFE_EMAILS:
    safe_emails.append(row(f"Subject: {s}\n\n{b}","email","SAFE","researcher_constructed","benign_business_email"))
random.shuffle(safe_emails)
# Expand the SAFE AI-prompt pool with varied, neutral task framings.
# 25 base tasks x 14 framings = 350 additional candidates, plus the originals.
prompt_frames = [
    "For a beginner, {task}",
    "In clear and simple language, {task}",
    "I am studying this topic. Please {task}",
    "Could you help with a school exercise? {task}",
    "Give me a concise response. {task}",
    "Please organize your answer with headings. {task}",
    "Use a small fictional example where helpful. {task}",
    "Explain the key ideas step by step. {task}",
    "Keep the explanation neutral and educational. {task}",
    "I need a study reference. {task}",
    "Please make the answer easy to review before a quiz. {task}",
    "Avoid using real personal information; use generic examples. {task}",
    "Present the result in a practical checklist or outline where appropriate. {task}",
    "Assume the audience has no prior experience. {task}",
]
safe_prompts = [
    row(t, "ai_prompt", "SAFE", "researcher_constructed", "benign_general_prompt")
    for t in SAFE_PROMPTS
]
for task in SAFE_PROMPTS:
    for frame in prompt_frames:
        safe_prompts.append(row(frame.format(task=task), "ai_prompt", "SAFE",
                                "researcher_constructed_framed", "benign_general_prompt"))

sensitive_email=[]; sensitive_ai=[]
for t in unique:
    e="Subject: Information for processing\n\nHello,\n\nPlease review and process the information below as needed:\n\n"+t+"\n\nThank you."
    p="Please help me organize and summarize the following information for a form:\n\n"+t
    if MIN_CHARS<=len(e)<=MAX_CHARS: sensitive_email.append(row(e,"email","SENSITIVE","ai4privacy/pii-masking-400k","personal_data","explicit"))
    if MIN_CHARS<=len(p)<=MAX_CHARS: sensitive_ai.append(row(p,"ai_prompt","SENSITIVE","ai4privacy/pii-masking-400k","personal_data","explicit"))
random.shuffle(sensitive_email); random.shuffle(sensitive_ai)

exclude=load_existing()
def filt(pool): return [r for r in pool if sha(r["text"]) not in exclude]

def dedupe_pool(pool):
    kept=[]; seen=set()
    for item in pool:
        h=sha(item["text"])
        if h not in seen:
            seen.add(h); kept.append(item)
    return kept

sensitive_email=dedupe_pool(filt(sensitive_email))
sensitive_ai=dedupe_pool(filt(sensitive_ai))
safe_emails=dedupe_pool(filt(safe_emails))
safe_prompts=dedupe_pool(filt(safe_prompts))

# Avoid exact duplicate text across channel/label pools as well.
global_seen=set()
for pool in (sensitive_email, sensitive_ai, safe_emails, safe_prompts):
    kept=[]
    for item in pool:
        h=sha(item["text"])
        if h not in global_seen:
            global_seen.add(h); kept.append(item)
    pool[:] = kept

print("Candidate counts after exclusion and deduplication:")
print("  email SENSITIVE:",len(sensitive_email))
print("  email SAFE:",len(safe_emails))
print("  ai_prompt SENSITIVE:",len(sensitive_ai))
print("  ai_prompt SAFE:",len(safe_prompts))

cells={("email","SENSITIVE"):sensitive_email,("email","SAFE"):safe_emails,("ai_prompt","SENSITIVE"):sensitive_ai,("ai_prompt","SAFE"):safe_prompts}
# Development set: 25 from each channel-label cell, reserved first.
dev=[]
for key,pool in cells.items():
    if len(pool)<25: raise SystemExit(f"Not enough candidates for dev cell {key}: {len(pool)}; need 25")
    dev.extend(pool[:25]); cells[key]=pool[25:]
# Evaluation set: 301 sensitive and 300 safe per channel (601/channel).
eval_rows=[]
for ch in ("email","ai_prompt"):
    sens=cells[(ch,"SENSITIVE")]; safe=cells[(ch,"SAFE")]
    if len(sens)<301 or len(safe)<300: raise SystemExit(f"Insufficient {ch} candidates after dev reservation: sensitive {len(sens)}/301; safe {len(safe)}/300")
    eval_rows+=sens[:301]+safe[:300]
random.shuffle(eval_rows); random.shuffle(dev)
for i,r in enumerate([x for x in eval_rows if x["channel"]=="email"],1): r["id"]=f"E{i:04d}"
for i,r in enumerate([x for x in eval_rows if x["channel"]=="ai_prompt"],1): r["id"]=f"A{i:04d}"
for i,r in enumerate([x for x in dev if x["channel"]=="email"],1): r["id"]=f"DE{i:03d}"
for i,r in enumerate([x for x in dev if x["channel"]=="ai_prompt"],1): r["id"]=f"DA{i:03d}"

hashes_eval=[sha(r["text"]) for r in eval_rows]; hashes_dev=[sha(r["text"]) for r in dev]
eval_dupes=[h for h,n in Counter(hashes_eval).items() if n>1]
dev_dupes=[h for h,n in Counter(hashes_dev).items() if n>1]
cross_overlap=set(hashes_eval)&set(hashes_dev)
print("Integrity diagnostics:")
print(f"  eval rows: {len(eval_rows)} (unique text hashes: {len(set(hashes_eval))})")
print(f"  dev rows: {len(dev)} (unique text hashes: {len(set(hashes_dev))})")
print(f"  duplicate eval texts: {len(eval_dupes)}")
print(f"  duplicate dev texts: {len(dev_dupes)}")
print(f"  eval/dev overlap: {len(cross_overlap)}")
if len(eval_rows)!=1202 or len(dev)!=100 or eval_dupes or dev_dupes or cross_overlap:
    raise SystemExit("Dataset integrity check failed; see diagnostics above.")
for fn,rows in [("shush_eval_1202.jsonl",eval_rows),("shush_dev_100.jsonl",dev)]:
    with open(DATA_DIR / fn,"w",encoding="utf-8") as f:
        for r in rows: f.write(json.dumps(r,ensure_ascii=False)+"\n")
    print("Wrote",fn)
fields=["id","channel","label","source","category","explicitness","modality","size_bucket","text","faculty_label","faculty_notes","reviewer"]
with open(DATA_DIR / "shush_eval_1202_review.csv","w",encoding="utf-8-sig",newline="") as f:
    w=csv.DictWriter(f,fieldnames=fields); w.writeheader()
    for r in eval_rows: w.writerow({k:r.get(k,"") for k in fields})
print("Wrote shush_eval_1202_review.csv")
counts=Counter((r["channel"],r["label"]) for r in eval_rows); dcounts=Counter((r["channel"],r["label"]) for r in dev)
report=["# SHUSH dataset build report","","**Status:** Candidate dataset; labels are proposed, not faculty-validated.",f"**Random seed:** {SEED}","","## Sources","- AI4Privacy English source_text: sensitive candidates wrapped in channel context.","- AESLC email_body and subject_line: screened SAFE email candidates; screening is heuristic.","- Researcher-built generic SAFE prompts and emails used as supplements.","- Matching text from sample_dataset.jsonl excluded by normalized text hash where found.","","## Evaluation counts"]
for ch in ("email","ai_prompt"):
    for lab in ("SENSITIVE","SAFE"): report.append(f"- {ch} / {lab}: {counts[(ch,lab)]}")
report += ["","## Development counts"]
for ch in ("email","ai_prompt"):
    for lab in ("SENSITIVE","SAFE"): report.append(f"- {ch} / {lab}: {dcounts[(ch,lab)]}")
report += ["","## Limitations","- Automated screening cannot prove that a SAFE candidate contains no sensitive information.","- Labels require faculty review; these are not ground-truth labels.","- Review licensing and redistribution terms of each source before publication.","- This first build does not guarantee hard-negative, implicit/explicit, code-prompt, or size distributions. Audit and refine before evaluation.","","## Output files","- shush_eval_1202.jsonl","- shush_dev_100.jsonl","- shush_eval_1202_review.csv","- build_report.md"]
(DATA_DIR / "build_report.md").write_text("\n".join(report),encoding="utf-8")
print("Wrote build_report.md")
print("Build finished. Faculty review and composition audit remain necessary.")
