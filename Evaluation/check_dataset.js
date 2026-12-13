// check_dataset.js
// Checks the dataset file before any test run.
//
// Usage:
//   node check_dataset.js dataset.jsonl
//   node check_dataset.js dataset.jsonl 601 601     (expect 601 email rows and 601 AI-prompt rows)

const fs = require("fs");
const path = require("path");

const inputFile = process.argv[2];
const expectedEmail = process.argv[3] ? Number(process.argv[3]) : null;
const expectedAi = process.argv[4] ? Number(process.argv[4]) : null;

if (!inputFile) {
  console.log("Usage: node check_dataset.js dataset.jsonl [expectedEmail expectedAi]");
  process.exit(1);
}

const candidates = [
  path.resolve(inputFile),
  path.resolve(__dirname, inputFile),
  path.resolve(__dirname, "datasets", inputFile),
];
const file = candidates.find((candidate) => fs.existsSync(candidate));
if (!file) {
  console.error("Dataset not found: " + inputFile);
  process.exit(1);
}

const lines = fs.readFileSync(file, "utf8").split("\n");

const problems = [];
const seenIds = {};
const seenTexts = {};

let emailCount = 0;
let aiCount = 0;
let sensitiveCount = 0;
let safeCount = 0;
let notValidated = 0;
let rowCount = 0;

for (let i = 0; i < lines.length; i++) {
  const lineNumber = i + 1;
  const line = lines[i].trim();
  if (line === "") continue;

  rowCount = rowCount + 1;

  let row = null;
  try {
    row = JSON.parse(line);
  } catch (err) {
    problems.push("Line " + lineNumber + ": not valid JSON");
    continue;
  }

  if (!row.id) problems.push("Line " + lineNumber + ": missing id");
  if (row.id && seenIds[row.id]) problems.push("Line " + lineNumber + ": duplicate id " + row.id);
  if (row.id) seenIds[row.id] = true;

  if (row.channel !== "email" && row.channel !== "ai_prompt") {
    problems.push("Line " + lineNumber + " (" + row.id + "): channel must be email or ai_prompt");
  }

  if (row.label !== "SENSITIVE" && row.label !== "SAFE") {
    problems.push("Line " + lineNumber + " (" + row.id + "): label is empty or not SENSITIVE/SAFE");
  }

  if (typeof row.text !== "string" || row.text.trim() === "") {
    problems.push("Line " + lineNumber + " (" + row.id + "): text is empty");
  } else {
    const key = row.channel + "|" + row.text.trim().toLowerCase();
    if (seenTexts[key]) problems.push("Line " + lineNumber + " (" + row.id + "): same text as " + seenTexts[key]);
    seenTexts[key] = row.id;
  }

  if (row.modality === "image") {
    problems.push("Line " + lineNumber + " (" + row.id + "): image rows are not supported by this runner");
  }

  if (row.channel === "email") emailCount = emailCount + 1;
  if (row.channel === "ai_prompt") aiCount = aiCount + 1;
  if (row.label === "SENSITIVE") sensitiveCount = sensitiveCount + 1;
  if (row.label === "SAFE") safeCount = safeCount + 1;
  if (row.validated !== true) notValidated = notValidated + 1;
}

console.log("File:             " + file);
console.log("Total rows:       " + rowCount);
console.log("Email rows:       " + emailCount);
console.log("AI-prompt rows:   " + aiCount);
console.log("SENSITIVE rows:   " + sensitiveCount);
console.log("SAFE rows:        " + safeCount);
console.log("Not yet validated: " + notValidated);

if (expectedEmail !== null && emailCount !== expectedEmail) {
  problems.push("Expected " + expectedEmail + " email rows but found " + emailCount);
}
if (expectedAi !== null && aiCount !== expectedAi) {
  problems.push("Expected " + expectedAi + " AI-prompt rows but found " + aiCount);
}

console.log("");
if (problems.length === 0) {
  console.log("PASS");
} else {
  console.log("FAIL - " + problems.length + " problem(s):");
  for (let i = 0; i < problems.length; i++) {
    console.log("  - " + problems[i]);
  }
  process.exit(1);
}
