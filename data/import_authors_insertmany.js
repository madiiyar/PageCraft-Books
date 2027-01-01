(() => {
  const fs = require("fs");
  const path = require("path");

  const dbName = process.env.MONGODB_DB || "pagecraft_books";
  const defaultFile = fs.existsSync(path.join("data", "generated", "authors.ndjson"))
    ? path.join("data", "generated", "authors.ndjson")
    : path.join("generated", "authors.ndjson");
  const inputFile = process.env.AUTHORS_NDJSON || defaultFile;

  if (!fs.existsSync(inputFile)) {
    throw new Error(
      `Missing authors NDJSON file at "${inputFile}". Run "node data/generate_data.js" first.`
    );
  }

  const store = db.getSiblingDB(dbName);
  const rawLines = fs
    .readFileSync(inputFile, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Parse Canonical Extended JSON v2 with relaxed: false so Int32, ObjectId, and Date
  // BSON types are preserved exactly as required by strict $jsonSchema validators.
  const docs = rawLines.map((line, idx) => {
    try {
      return EJSON.parse(line, { relaxed: false });
    } catch (err) {
      throw new Error(`Failed to parse EJSON on line ${idx + 1} of ${inputFile}: ${err.message}`);
    }
  });

  if (docs.length === 0) {
    throw new Error(`No documents found in ${inputFile}`);
  }

  const BATCH_SIZE = 1000;
  let totalInserted = 0;

  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = docs.slice(i, i + BATCH_SIZE);
    const res = store.authors.insertMany(batch, { ordered: true });
    totalInserted += Object.keys(res.insertedIds).length;
  }

  const finalCount = store.authors.countDocuments();
  print(
    `INSERTMANY: authors <- ${inputFile} (${totalInserted} documents inserted via insertMany; collection count = ${finalCount})`
  );
})();
