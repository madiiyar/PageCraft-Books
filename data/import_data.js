#!/usr/bin/env node
/**
 * PageCraft Books — Reproducible Midterm Data Importer
 *
 * Imports the generated Canonical Extended JSON v2 NDJSON files into MongoDB
 * WITHOUT dropping collections (so strict `$jsonSchema` validators and unique
 * indexes configured by `schema/create_collections.js` remain active and
 * actively validate every single imported document):
 *   - `authors` (120 docs) -> imported via `db.authors.insertMany()` (`data/import_authors_insertmany.js`)
 *   - `books`, `customers`, `orders`, `reviews` (5,900 docs) -> imported via `mongoimport`
 *
 * Configuration priority:
 *   1. CLI flags: --uri <MONGODB_URI> --db <MONGODB_DB>
 *   2. Environment variables / .env file: MONGODB_URI, MONGODB_DB
 *   3. Local fallback: mongodb://127.0.0.1:27017 / pagecraft_books
 *
 * Usage:
 *   node data/import_data.js                  # generate + init schema + clear + import + verify
 *   node data/import_data.js --skip-generate  # import already-generated files
 *   node data/import_data.js --no-clear       # append without clearing existing docs
 *   node data/import_data.js --no-verify      # skip post-import verification script
 *   node data/import_data.js --uri "mongodb+srv://user:pass@cluster/" --db pagecraft_books
 */

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "..");

function loadDotEnv(envPath) {
  const vars = {};
  if (!fs.existsSync(envPath)) return vars;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function parseArgs(argv) {
  const envFile = loadDotEnv(path.join(REPO_ROOT, ".env"));
  const opts = {
    uri: process.env.MONGODB_URI || envFile.MONGODB_URI || "mongodb://127.0.0.1:27017",
    db: process.env.MONGODB_DB || envFile.MONGODB_DB || "pagecraft_books",
    inDir: path.join(__dirname, "generated"),
    skipGenerate: false,
    skipSchema: false,
    clearExisting: true,
    verify: true,
    seed: null
  };

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--uri" && argv[i + 1]) { opts.uri = argv[++i]; }
    else if (a === "--db" && argv[i + 1]) { opts.db = argv[++i]; }
    else if (a === "--in" && argv[i + 1]) { opts.inDir = path.resolve(argv[++i]); }
    else if (a === "--seed" && argv[i + 1]) { opts.seed = argv[++i]; }
    else if (a === "--skip-generate") { opts.skipGenerate = true; }
    else if (a === "--skip-schema") { opts.skipSchema = true; }
    else if (a === "--no-clear") { opts.clearExisting = false; }
    else if (a === "--no-verify") { opts.verify = false; }
  }
  return opts;
}

function redactUri(uri) {
  return uri.replace(/(mongodb(?:\+srv)?:\/\/[^:]+:)([^@]+)(@)/i, "$1***$3");
}

function run(cmd, args, label, extraEnv = {}) {
  console.log(`\n==> ${label}`);
  execFileSync(cmd, args, {
    stdio: "inherit",
    cwd: REPO_ROOT,
    env: { ...process.env, ...extraEnv }
  });
}

function main() {
  const opts = parseArgs(process.argv);
  const insertManyCollection = "authors";
  const mongoimportCollections = ["books", "customers", "orders", "reviews"];
  const allCollections = [insertManyCollection, ...mongoimportCollections];

  console.log("PageCraft Books — Midterm Data Importer");
  console.log(`  Target URI: ${redactUri(opts.uri)}`);
  console.log(`  Database:   ${opts.db}`);
  console.log(`  Strategy:   insertMany (${insertManyCollection}) + mongoimport (${mongoimportCollections.join(", ")})`);

  // 1. Generate deterministic dataset unless skipped
  if (!opts.skipGenerate) {
    const genArgs = [path.join("data", "generate_data.js"), "--out", opts.inDir];
    if (opts.seed !== null) genArgs.push("--seed", String(opts.seed));
    run(process.execPath, genArgs, "Generating deterministic Extended JSON v2 dataset");
  }

  for (const col of allCollections) {
    const file = path.join(opts.inDir, `${col}.ndjson`);
    if (!fs.existsSync(file)) {
      throw new Error(`Missing generated data file: ${file}. Run without --skip-generate first.`);
    }
  }

  // 2. Ensure strict $jsonSchema validators & unique indexes are configured
  if (!opts.skipSchema) {
    run(
      "mongosh",
      [opts.uri, "--quiet", "--file", path.join("schema", "create_collections.js")],
      "Ensuring 5 collections, strict validators, and unique indexes (schema/create_collections.js)"
    );
  }

  // 3. Clear existing documents WITHOUT dropping collections (preserves validators & indexes!)
  if (opts.clearExisting) {
    const evalCmd = `const s = db.getSiblingDB(${JSON.stringify(opts.db)}); ["reviews","orders","customers","books","authors"].forEach(c => { const r = s.getCollection(c).deleteMany({}); print("CLEARED: " + c + " (" + r.deletedCount + " docs)"); });`;
    run(
      "mongosh",
      [opts.uri, "--quiet", "--eval", evalCmd],
      "Clearing existing documents while preserving validators & indexes"
    );
  }

  // 4a. Import `authors` via mongosh insertMany() (preserving strict BSON types via EJSON)
  const authorsFile = path.join(opts.inDir, `${insertManyCollection}.ndjson`);
  run(
    "mongosh",
    [opts.uri, "--quiet", "--file", path.join("data", "import_authors_insertmany.js")],
    `Importing ${insertManyCollection} via insertMany() from ${path.relative(REPO_ROOT, authorsFile)}`,
    {
      MONGODB_DB: opts.db,
      AUTHORS_NDJSON: authorsFile
    }
  );

  // 4b. Import remaining 4 collections in dependency order using mongoimport
  for (const col of mongoimportCollections) {
    const file = path.join(opts.inDir, `${col}.ndjson`);
    run(
      "mongoimport",
      [
        "--uri", opts.uri,
        "--db", opts.db,
        "--collection", col,
        "--file", file,
        "--type", "json"
      ],
      `Importing ${col} via mongoimport from ${path.relative(REPO_ROOT, file)}`
    );
  }

  // 5. Run live database verification checks
  if (opts.verify) {
    run(
      "mongosh",
      [opts.uri, "--quiet", "--file", path.join("data", "verify_import.js")],
      "Verifying imported dataset integrity, BSON types, and denormalized consistency"
    );
  }

  console.log("\nSUCCESS: Midterm data import pipeline finished cleanly.");
}

main();
