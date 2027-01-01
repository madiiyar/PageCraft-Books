# Midterm Data Generation & Import (`data/`)

Author: **Kamza Asset** (Group SE-2532 — PageCraft Books)

This directory contains the reproducible synthetic dataset generator, `mongoimport` automation script, and live database integrity verifier for the `pagecraft_books` database.

## Files
- `data/generate_data.js` — Deterministic, zero-dependency Node.js generator producing **6,020** realistic documents in MongoDB Canonical Extended JSON v2 NDJSON format (`data/generated/*.ndjson`):
  - `authors`: **120** documents (including canonical anchor `67b000010000000000000101`)
  - `books`: **600** documents (including canonical anchor `67b000020000000000000201`, physical `paperback`/`hardcover`, valid ISBN-13 check digits, exact Computed `ratingSummary` & Subset `recentReviews` capped at 5)
  - `customers`: **1,000** documents (including canonical anchor `67b000030000000000000301` with address `67b000060000000000000601`, unique emails, E.164 phones, 1–3 addresses with exactly one `isDefault: true`, unique wishlist book IDs)
  - `orders`: **2,500** documents (including canonical anchor `67b000040000000000000401`, exact `Decimal128` arithmetic, ordered 1–6 step `statusHistory`)
  - `reviews`: **1,800** documents (including canonical anchor `67b000050000000000000501`, unique `(bookId, customerId)` pairs, ~80% `verifiedPurchase: true` strictly backed by `delivered` orders)
- `data/import_data.js` — End-to-end importer that runs `schema/create_collections.js`, clears existing documents via `deleteMany({})` (preserving strict `$jsonSchema` validators and unique indexes—never `mongoimport --drop`), imports all 5 NDJSON files via `mongoimport`, and runs `data/verify_import.js`.
- `data/verify_import.js` — `mongosh` verification suite asserting document counts, anchor IDs, strict BSON types (`Decimal128`, `Double`, `Int32`, `Date`, `ObjectId`), zero orphan references, Computed/Subset accuracy, order arithmetic, and verified-purchase integrity.

## Quick Start

### 1. Configure MongoDB connection
Copy `.env.example` to `.env` in the repository root and set your MongoDB Atlas or local URI:

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/
MONGODB_DB=pagecraft_books
```

### 2. Generate, Import, and Verify (one command)
```bash
node data/import_data.js
```

Or specify a connection URI directly via CLI:
```bash
node data/import_data.js --uri "mongodb://127.0.0.1:27017" --db pagecraft_books
```

### 3. Run Individual Steps Manually
```bash
# Generate reproducible NDJSON files (default seed = 2532)
node data/generate_data.js --seed 2532

# Apply strict schema validators and unique indexes
mongosh "$MONGODB_URI" --file schema/create_collections.js

# Import each collection (after clearing with deleteMany if re-importing)
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection authors   --file data/generated/authors.ndjson
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection books     --file data/generated/books.ndjson
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection customers --file data/generated/customers.ndjson
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection orders    --file data/generated/orders.ndjson
mongoimport --uri "$MONGODB_URI" --db pagecraft_books --collection reviews   --file data/generated/reviews.ndjson

# Run both schema validation tests (38 tests) and dataset integrity checks
mongosh "$MONGODB_URI" --file schema/test_validation.js
mongosh "$MONGODB_URI" --file data/verify_import.js
```
