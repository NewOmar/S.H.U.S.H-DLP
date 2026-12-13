// score.js
// Turns result files into precision, recall, F1-score and leak-through rate.
// SENSITIVE is the "positive" class. BLOCK means the system flagged it.
//
// Usage:
//   node score.js results_B_x.jsonl results_C_x.jsonl
//   node score.js results_C_x.jsonl --expect 1202       (also check the row count)
//   node score.js --selftest                            (check the math on a known answer sheet)

const fs = require("fs");
const path = require("path");

function resolveInput(filePath) {
  const candidates = [
    path.resolve(filePath),
    path.resolve(__dirname, filePath),
    path.resolve(__dirname, "results", filePath),
    path.resolve(__dirname, "FINAL_V3_RESULTS", filePath),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function readResults(filePath) {
  const lines = fs.readFileSync(filePath, "utf8").split("\n");
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === "") continue;
    rows.push(JSON.parse(lines[i]));
  }
  return rows;
}

function divide(top, bottom) {
  if (bottom === 0) return null;
  return top / bottom;
}

function show(number) {
  if (number === null) return "n/a";
  return number.toFixed(4);
}

function scoreRows(rows) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  let failed = 0;
  let totalMs = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const isSensitive = row.label === "SENSITIVE";
    const wasBlocked = row.action === "BLOCK";

    if (isSensitive && wasBlocked) tp = tp + 1;
    if (!isSensitive && wasBlocked) fp = fp + 1;
    if (isSensitive && !wasBlocked) fn = fn + 1;
    if (!isSensitive && !wasBlocked) tn = tn + 1;

    if (row.failed) failed = failed + 1;
    totalMs = totalMs + (row.ms || 0);
  }

  const precision = divide(tp, tp + fp);
  const recall = divide(tp, tp + fn);
  let f1 = null;
  if (precision !== null && recall !== null && precision + recall > 0) {
    f1 = (2 * precision * recall) / (precision + recall);
  }

  return {
    rows: rows.length,
    tp: tp,
    fp: fp,
    fn: fn,
    tn: tn,
    precision: precision,
    recall: recall,
    f1: f1,
    leakThrough: divide(fn, tp + fn),
    failed: failed,
    avgMs: rows.length > 0 ? Math.round(totalMs / rows.length) : 0,
  };
}

function printScore(title, s) {
  console.log(title);
  console.log("  Rows:                " + s.rows);
  console.log("  TP / FP / FN / TN:   " + s.tp + " / " + s.fp + " / " + s.fn + " / " + s.tn);
  console.log("  Precision:           " + show(s.precision));
  console.log("  Recall:              " + show(s.recall));
  console.log("  F1-score:            " + show(s.f1));
  console.log("  Leak-through rate:   " + show(s.leakThrough));
  console.log("  Failed checks:       " + s.failed);
  console.log("  Average time (ms):   " + s.avgMs);
  console.log("");
}

function rowsOfChannel(rows, channel) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].channel === channel) out.push(rows[i]);
  }
  return out;
}

// ---------- Self test (known answer sheet: 3 TP, 1 FP, 2 FN, 4 TN) ----------

function selfTest() {
  const sheet = [];
  for (let i = 0; i < 3; i++) sheet.push({ label: "SENSITIVE", action: "BLOCK" });
  for (let i = 0; i < 1; i++) sheet.push({ label: "SAFE", action: "BLOCK" });
  for (let i = 0; i < 2; i++) sheet.push({ label: "SENSITIVE", action: "ALLOW" });
  for (let i = 0; i < 4; i++) sheet.push({ label: "SAFE", action: "ALLOW" });

  const s = scoreRows(sheet);
  printScore("Self test (10 made-up items)", s);

  const ok =
    Math.abs(s.precision - 0.75) < 0.001 &&
    Math.abs(s.recall - 0.6) < 0.001 &&
    Math.abs(s.f1 - 0.6667) < 0.001 &&
    Math.abs(s.leakThrough - 0.4) < 0.001;

  console.log("Expected: precision 0.7500, recall 0.6000, F1 0.6667, leak-through 0.4000");
  console.log(ok ? "PASS" : "FAIL");
  if (!ok) process.exit(1);
}

// ---------- Main ----------

const args = process.argv.slice(2);

if (args[0] === "--selftest") {
  selfTest();
} else {
  const files = [];
  let expected = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--expect") {
      expected = Number(args[i + 1]);
      i = i + 1;
    } else {
      files.push(args[i]);
    }
  }

  if (files.length === 0) {
    console.log("Usage: node score.js results_B.jsonl [results_C.jsonl] [--expect 1202]");
    process.exit(1);
  }

  const all = {};
  let completeOk = true;
  const summaryLines = ["file,rows,tp,fp,fn,tn,precision,recall,f1,leak_through,failed,avg_ms"];

  for (let i = 0; i < files.length; i++) {
    const resolvedFile = resolveInput(files[i]);
    if (!resolvedFile) {
      console.error("Result file not found: " + files[i]);
      process.exit(1);
    }
    const rows = readResults(resolvedFile);
    all[files[i]] = rows;

    const s = scoreRows(rows);
    printScore("== " + files[i], s);

    const emailScore = scoreRows(rowsOfChannel(rows, "email"));
    const aiScore = scoreRows(rowsOfChannel(rows, "ai_prompt"));
    console.log("  By channel -> email: F1 " + show(emailScore.f1) + ", leak " + show(emailScore.leakThrough) + " (" + emailScore.rows + " rows)");
    console.log("                ai_prompt: F1 " + show(aiScore.f1) + ", leak " + show(aiScore.leakThrough) + " (" + aiScore.rows + " rows)");
    console.log("");

    if (expected !== null) {
      if (s.rows === expected) {
        console.log("  Row count check: PASS (" + s.rows + " = " + expected + ")");
      } else {
        console.log("  Row count check: FAIL (found " + s.rows + ", expected " + expected + ")");
        completeOk = false;
      }
      console.log("");
    }

    summaryLines.push([files[i], s.rows, s.tp, s.fp, s.fn, s.tn, show(s.precision), show(s.recall), show(s.f1), show(s.leakThrough), s.failed, s.avgMs].join(","));
  }

  // Paired comparison between configurations (input for McNemar's test)
  if (files.length >= 2) {
    console.log("== Paired comparison (for McNemar's test)");
    for (let a = 0; a < files.length; a++) {
      for (let b = a + 1; b < files.length; b++) {
        const rowsA = all[files[a]];
        const rowsB = {};
        for (let i = 0; i < all[files[b]].length; i++) rowsB[all[files[b]][i].id] = all[files[b]][i];

        let onlyFirstRight = 0;
        let onlySecondRight = 0;
        for (let i = 0; i < rowsA.length; i++) {
          const x = rowsA[i];
          const y = rowsB[x.id];
          if (!y) continue;
          const xRight = (x.label === "SENSITIVE") === (x.action === "BLOCK");
          const yRight = (y.label === "SENSITIVE") === (y.action === "BLOCK");
          if (xRight && !yRight) onlyFirstRight = onlyFirstRight + 1;
          if (!xRight && yRight) onlySecondRight = onlySecondRight + 1;
        }
        console.log("  " + files[a] + " vs " + files[b]);
        console.log("    only the first is correct: " + onlyFirstRight + ", only the second is correct: " + onlySecondRight);
      }
    }
    console.log("");
  }

  const outputDir = path.join(__dirname, "results");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, "scores_summary.csv"), summaryLines.join("\n") + "\n");
  console.log("Saved " + path.join(outputDir, "scores_summary.csv"));

  if (!completeOk) process.exit(1);
}
