# Midterm Data Generation & Import (`data/`)

Author: **Kamza Asset** (Group SE-2532 — PageCraft Books)

This directory contains the reproducible synthetic dataset generator, hybrid data import pipeline (`insertMany` + `mongoimport`), and live database integrity verifier for the `pagecraft_books` database.

## Import Strategy (Hybrid `insertMany` + `mongoimport`)

To satisfy the Midterm data ingestion requirements while preserving strict `$jsonSchema` validation (`validationLevel: "strict"`, `validationAction: "error"`) and all 4 unique integrity indexes from `schema/create_collections.js`:

| Collection | Documents | Import Method | Script / Tool | Why This Method |
|---|---:|---|---|---|
| `authors` | **120** | **`insertMany()`** | `mongosh` → `data/import_authors_insertmany.js` | Demonstrates programmatic bulk insertion via `db.authors.insertMany(docs, { ordered: true })` with `EJSON.parse(..., { relaxed: false })` to preserve strict `ObjectId`, `Int32`, and `Date` BSON types. |
| `books` | **600** | **`mongoimport`** | `mongoimport --type json` | High-throughput Canonical Extended JSON v2 ingestion preserving `Decimal128` prices, `Double` rating averages, and `Int32` counts. |
| `customers` | **1,000** | **`mongoimport`** | `mongoimport --type json` | Fast bulk ingestion of customer profiles, bounded `addresses[]`, and unique `wishlist[]` arrays. |
| `orders` | **2,500** | **`mongoimport`** | `mongoimport --type json` | Bulk ingestion of multi-item orders with `Decimal128` financial totals and `statusHistory[]`. |
| `reviews` | **1,800** | **`mongoimport`** | `mongoimport --type json` | Bulk ingestion of review history with unique `(bookId, customerId)` enforcement. |
| **Total** | **6,020** | **Hybrid** | `node data/import_data.js` | Re-imports use `deleteMany({})` (never `mongoimport --drop`) so validators and indexes remain active on every inserted document. |

## Files
- `data/generate_data.js` — Deterministic, zero-dependency Node.js generator producing **6,020** realistic documents in MongoDB Canonical Extended JSON v2 NDJSON format (`data/generated/*.ndjson`):
  - `authors`: **120** documents (including canonical anchor `67b000010000000000000101`)
  - `books`: **600** documents (including canonical anchor `67b000020000000000000201`, physical `paperback`/`hardcover`, valid ISBN-13 check digits, exact Computed `ratingSummary` & Subset `recentReviews` capped at 5)
  - `customers`: **1,000** documents (including canonical anchor `67b000030000000000000301` with address `67b000060000000000000601`, unique emails, E.164 phones, 1–3 addresses with exactly one `isDefault: true`, unique wishlist book IDs)
  - `orders`: **2,500** documents (including canonical anchor `67b000040000000000000401`, exact `Decimal128` arithmetic, ordered 1–6 step `statusHistory`)
  - `reviews`: **1,800** documents (including canonical anchor `67b000050000000000000501`, unique `(bookId, customerId)` pairs, ~80% `verifiedPurchase: true` strictly backed by `delivered` orders)
- `data/import_authors_insertmany.js` — Standalone `mongosh` script that parses `data/generated/authors.ndjson` via `EJSON.parse(line, { relaxed: false })` and inserts all 120 author documents using `db.authors.insertMany(batch, { ordered: true })`.
- `data/import_data.js` — End-to-end importer that runs `data/generate_data.js`, ensures strict validators and unique indexes via `schema/create_collections.js`, clears existing documents via `deleteMany({})`, imports `authors` via `insertMany()` (`data/import_authors_insertmany.js`), imports the remaining 4 collections (`books`, `customers`, `orders`, `reviews`) via `mongoimport`, and runs `data/verify_import.js`.
- `data/verify_import.js` — `mongosh` verification suite asserting document counts, anchor IDs, strict BSON types (`Decimal128`, `Double`, `Int32`, `Date`, `ObjectId`), zero orphan references, Computed/Subset accuracy, order arithmetic, and verified-purchase integrity.

## Quick Start

### 1. Configure MongoDB connection
Copy `.env.example` to `.env` in the repository root and set your MongoDB Atlas or local URI:

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/
MONGODB_DB=pagecraft_books
```

### 2. Generate, Import (`insertMany` + `mongoimport`), and Verify (one command)
```bash
node data/import_data.js
```

Or specify a connection URI directly via CLI:
```bash
node data/import_data.js --uri "mongodb+srv://<username>:<password>@<cluster-host>/" --db pagecraft_books
```

### 3. Run Individual Steps Manually
```bash
# 1. Generate reproducible NDJSON files (default seed = 2532)
node data/generate_data.js --seed 2532

# 2. Apply strict schema validators and unique indexes
mongosh "$MONGODB_URI" --file schema/create_collections.js

# 3. Clear existing documents without dropping validators/indexes (if re-importing)
mongosh "$MONGODB_URI" --eval 'const s = db.getSiblingDB("pagecraft_books"); ["reviews","orders","customers","books","authors"].forEach(c => s.getCollection(c).deleteMany({}));'

# 4a. Import `authors` (120 docs) via insertMany()
mongosh "$MONGODB_URI" --file data/import_authors_insertmany.js

# 4b. Import the remaining 4 collections (5,900 docs) via mongoimport
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection books     --file data/generated/books.ndjson     --type json
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection customers --file data/generated/customers.ndjson --type json
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection orders    --file data/generated/orders.ndjson    --type json
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection reviews   --file data/generated/reviews.ndjson   --type json

# 5. Run both schema validation tests (38 tests) and dataset integrity checks (22 checks)
mongosh "$MONGODB_URI" --file schema/test_validation.js
mongosh "$MONGODB_URI" --file data/verify_import.js
```
