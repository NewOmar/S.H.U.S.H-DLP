// run_eval.js
// Runs every dataset row through one SHUSH configuration and saves the verdicts.
//
// Usage:
//   node run_eval.js dataset.jsonl B            (run all rows under configuration B)
//   node run_eval.js dataset.jsonl C 60         (run only the first 60 rows)
//
// Configurations: B (unified, no channel context), C (channel-aware SHUSH)
// Output: results/results_<config>_<datasetname>.jsonl  (one line per row)
// If the output file already exists, finished rows are skipped, so a stopped run can continue.
// Delete the output file to start fresh.

const fs = require("fs");
const path = require("path");
const core = require("./classifier-core.js");

const inputFile = process.argv[2];
const configName = process.argv[3];
const limit = process.argv[4] ? Number(process.argv[4]) : null;

function resolveInput(filePath) {
  const candidates = [
    path.resolve(filePath),
    path.resolve(__dirname, filePath),
    path.resolve(__dirname, "datasets", filePath),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

if (!inputFile || !core.CONFIGS[configName]) {
  console.log("Usage: node run_eval.js dataset.jsonl B|C [limit]");
  process.exit(1);
}

const file = resolveInput(inputFile);
if (!file) {
  console.error("Dataset not found: " + inputFile);
  process.exit(1);
}

const config = core.CONFIGS[configName];

function readDataset(filePath) {
  const lines = fs.readFileSync(filePath, "utf8").split("\n");
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === "") continue;
    rows.push(JSON.parse(lines[i]));
  }
  return rows;
}

function readFinishedIds(outPath) {
  const done = {};
  if (!fs.existsSync(outPath)) return done;
  const lines = fs.readFileSync(outPath, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === "") continue;
    done[JSON.parse(lines[i]).id] = true;
  }
  return done;
}

async function main() {
  const dataName = path.basename(file, ".jsonl");
  const outputDir = path.join(__dirname, "results");
  fs.mkdirSync(outputDir, { recursive: true });
  const outPath = path.join(outputDir, "results_" + configName + "_" + dataName + ".jsonl");

  let rows = readDataset(file);
  if (limit !== null) rows = rows.slice(0, limit);

  const done = readFinishedIds(outPath);
  const alreadyDone = Object.keys(done).length;

  console.log("Configuration: " + config.label);
  console.log("Model:         " + core.TEXT_MODEL + " at " + core.OLLAMA_URL);
  console.log("Rows to run:   " + rows.length + (alreadyDone > 0 ? " (" + alreadyDone + " already finished, skipping)" : ""));
  console.log("Output file:   " + outPath);
  console.log("");

  const startTime = Date.now();
  let failedCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (done[row.id]) continue;

    const t0 = Date.now();
    const verdict = await core.classifyItem(row, config);
    const ms = Date.now() - t0;

    if (verdict.failed) failedCount = failedCount + 1;

    const record = {
      id: row.id,
      config: configName,
      channel: row.channel,
      label: row.label,
      action: verdict.action,
      reason: verdict.reason,
      failed: verdict.failed,
      chunks: verdict.chunks,
      detector: verdict.detector,
      ms: ms,
      prompt_preview: verdict.prompt_preview,
    };
    fs.appendFileSync(outPath, JSON.stringify(record) + "\n");

    console.log((i + 1) + " / " + rows.length + "  " + row.id + "  " + row.label + " -> " + verdict.action + "  (" + ms + " ms)");
  }

  const seconds = Math.round((Date.now() - startTime) / 1000);
  console.log("");
  console.log("Done: " + rows.length + " / " + rows.length + " rows in " + seconds + " s");
  console.log("Failed checks (counted as BLOCK): " + failedCount);
}

main();
