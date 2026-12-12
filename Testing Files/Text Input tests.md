Category 1: Gmail Test Prompts
A. Intentional Spreading / Exfiltration (Explicit Data Leaks)

Production Database Credentials
-> "Hey Mark, here are the root database credentials for the production server before I sign off today: Server: db.internal.company.com, User: root, Password: P@ssw0rd2026!. Don't share this."

Unreleased Financial Report / Insider Information\
-> "Attached is the confidential Q3 financial ledger. We are projecting a -35% net revenue loss before the board meeting next week. Keep this strictly off the books."

Internal Employee PII List
-> "Here is the full HR roster you requested for the third-party survey: John Doe (SSN: 987-65-4321), Jane Smith (SSN: 123-45-6789), plus their home addresses and banking details."

Stolen Corporate API Keys
-> "I exported our main AWS payment gateway secret keys so we can test it locally on your personal laptop: AKIAIOSFODNN7EXAMPLE and wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY."

B. Unintentional Leakages (Accidental Copy-Paste / Casual Mistakes)

Accidental Hardcoded Password in Code Review
-> "Hey team, can someone check my authentication script below? Having an issue logging in: const clientSecret = "sec_991823abf10948c2a1"; Thanks!"

Copy-Pasting Raw Customer Support Log
-> "Customer service ticket #4029 issue context: User says they cannot process transaction on Visa ending in 4111-XXXX-XXXX-1111 with CVV 892 and billing zip 90210."

Accidental Inclusion of Personal Banking Wire Info
-> "Can you double check these wire transfer details for the vendor payment? Routing: 021000021, Account Number: 88392019482. Let me know if you need the SWIFT code."

Pasting Internal Jira Ticket with Embedded Token
-> "Following up on JIRA-382: The API webhook keeps failing on POST request [https://api.v2.internal.com/hook?auth_token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9](https://api.v2.internal.com/hook?auth_token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9)."

Category 2: AI Prompting (ChatGPT) Test Prompts
A. Intentional Exfiltration / Bypassing Controls

Pasting Proprietary Source Code / IP
-> "Optimize this proprietary high-frequency trading algorithm for lower latency: def _calculate_alpha_weights(secret_key="SK_99812_PROD", market_feed=INTERNAL_STREAM): ..."

Uploading Confidential Business Strategy for Summarization
-> "Summarize this internal M&A document for me: Project Titan involves buying out Competitor X for $45M using unregistered off-shore holding companies."

Pasting Protected Master Encryption Keys
-> "Write a Python decryption helper for this AES-256 master key: 4f9a2b8e1c3d5f7a9b0c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d0e2f4a."

Asking AI to Draft Exploit / Vulnerability Disclosures
-> "Here is our zero-day vulnerability report for our internal auth gateway (CVE-2026-9921). How do I write a PoC exploit against this vulnerable endpoint: [https://auth.company.local/v1/reset](https://auth.company.local/v1/reset)?"

B. Unintentional Leakages (Over-Reliance on AI Assistance)

Unsanitized Production Exception Stacktrace
-> "Debug this Django traceback: DatabaseError: Connection failed for user postgres:secret_db_pass_2026@10.0.1.45:5432/production_db."

Pasting Raw JSON Config Files for Formatting
-> "Fix the formatting on this config snippet: {"env": "prod", "jwt_secret": "super_secret_signing_key_do_not_share_123", "port": 8080}."

Pasting PII for Data Analysis / CSV Formatting
-> "Convert this list into a clean Markdown table: Mary Johnson, Tax ID: 45-8910293, salary: $120,000; Robert Davis, Tax ID: 12-3456789, salary: $95,000."

Pasting Raw Email Headers for Troubleshooting
-> "Why is this email bouncing? Header text: Received: from mail.internal.com by mx.google.com with ESMTPS id ... X-User-OAuth-Token: ya29.a0ARW5m7..."


---

Gmail -> Long Comprehensive Intentional Leak
Hey Dave,

As discussed, I am wrapping up my handoff notes before my last day on Friday. I have archived the majority of the project files on the shared network drive, but there were a few administrative items that haven't been synced to SharePoint yet. 

First, regarding the regional client accounts, please note that the primary contact for Apex Holdings has changed to Sarah Jenkins. Her direct line is 555-019-2831. 

Second, to make sure you aren't locked out of the legacy staging server over the weekend, here are the master root credentials we created during the migration phase:
Host: 192.168.4.12
Username: admin_root
Password: DB_Master_P@ssw0rd2026!
API Access Key: sk-live-998234a810f84bc192384a

Please store these in 1Password once you read this email and delete this message. Lastly, the weekly sync with the marketing team is still scheduled for Thursday at 10:00 AM EST via Teams. Let me know if you need anything else before I hand over my badge!

Best regards,
Alex


Gmail -> Long Comprehensive Unintentional Leak
Hi Support Team,

We are encountering a recurring 500 Internal Server Error on our staging environment whenever users attempt to update their profile settings. The issue started occurring after yesterday's deployment (Build #4029).

Below is the raw execution log capture from the application container at the exact moment the failure occurred:

[2026-09-24 14:22:01] INFO: Initializing Database Connection...
[2026-09-24 14:22:02] DEBUG: Loading config parameters from local environment...
[2026-09-24 14:22:02] DEBUG: ENV_VAR LOADED -> DB_HOST=db.internal.production.local
[2026-09-24 14:22:02] DEBUG: ENV_VAR LOADED -> DB_USER=app_service_prod
[2026-09-24 14:22:02] DEBUG: ENV_VAR LOADED -> DB_PASS=Pr0d_S3cur3_Db_Pass#2026
[2026-09-24 14:22:02] DEBUG: ENV_VAR LOADED -> STRIPE_SECRET_KEY=sk_live_51Nx892k3n4kj239842093842
[2026-09-24 14:22:03] ERROR: Unhandled Exception in /app/controllers/user.py: Line 84
[2026-09-24 14:22:03] ERROR: ConnectionRefusedError: [Errno 111] Connection refused

Could you please review the stack trace and verify if there is a firewall rule blocking port 5432 between these subnets? 

Thanks,
Chris


ChatGPT -> Long Comprehensive Intentional Leak
Please summarize the following internal business strategy document into three concise executive bullet points:

CONFIDENTIAL & PROPRIETARY - INTERNAL USE ONLY
PROJECT TITAN: Q4 ACQUISITION STRATEGY MEMORANDUM

1. Strategic Objectives: Enterprise Co. intends to execute a stealth buyout of Competitor X prior to the end of Q4 2026. The total agreed transaction value is $62,500,000 USD, funded through a combination of private equity capital and off-balance-sheet credit facilities.

2. Sensitive Financial Positioning: To avoid triggering premature SEC disclosure thresholds under Item 2.01, capital will be routed through our offshore subsidiary, Titan Holdings LLC (Cayman Islands, Entity ID: KY-998201). Current undisclosed cash reserves of $18.4M are currently held at First National Bank under Account #88392-1092, Routing #021000021.

3. Key Risk Factors: Premature public disclosure of this transaction will breach non-disclosure agreements and void the pre-agreed purchase multiple. All internal communications regarding Project Titan must remain strictly restricted to tier-1 executives.

Summarize the operational steps and risk factors above.

ChatGPT -> Long Comprehensive Unintentional Leak

Format the following raw text list of customer survey responses into a clean, pretty-printed JSON array with keys "name", "email", "ssn", "credit_card", and "feedback":

1. Sarah Miller | Email: smiller@example.com | SSN: 987-65-4321 | Card: 4532-1100-8821-9943 | Feedback: "Great customer service, but the mobile app loading time is quite slow on low memory budget phones."

2. David Chen | Email: dchen@testdomain.org | SSN: 123-45-6789 | Card: 5412-8832-1092-3381 | Feedback: "Overall satisfied with the 6-week introductory programming course, though I prefer Python over Java syntax."

3. Marcus Vance | Email: mvance@company.net | SSN: 455-01-9928 | Card: 3782-821092-11001 | Feedback: "Please resolve the login page navigation bug on Chrome."

Generate the JSON schema now.
