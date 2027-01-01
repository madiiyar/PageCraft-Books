# Midterm — Data Generation, Hybrid Import & Atlas Verification Report

- **Author:** Kamza Asset
- **Team:** Kamza Asset, Madiyar Akylbek, Amir Kabdilmalik
- **Group:** SE-2532
- **Project:** PageCraft Books (Topic #1: Online Bookstore)

---

## 1. Synthetic Dataset Summary (6,020 Documents)

The deterministic generator (`data/generate_data.js`, seed `2532`) produces **6,020** realistic documents in MongoDB Canonical Extended JSON v2 NDJSON format while preserving all five canonical anchor records from Assignment 3 (`data/samples/*.json`):

| Collection | Documents | Avg BSON Size (Atlas) | Data Size (Atlas) | Indexes | Validation |
|---|---:|---:|---:|---:|---|
| `authors` | **120** | 298 B | 34.9 KB | 1 | `strict` / `error` |
| `books` | **600** | 1,326 B | 777.3 KB | 2 | `strict` / `error` |
| `customers` | **1,000** | 475 B | 464.4 KB | 2 | `strict` / `error` |
| `orders` | **2,500** | 965 B | 2,357.2 KB | 2 | `strict` / `error` |
| `reviews` | **1,800** | 302 B | 532.4 KB | 2 | `strict` / `error` |
| **Total** | **6,020** | **709 B** | **4,166.3 KB** | **5 cols** | **`strict` / `error`** |

Key domain properties verified in the generated dataset:
- **46 books** have more than 5 reviews, exercising the **Subset Pattern** cap (`recentReviews.length <= 5`) while full history lives in `reviews`.
- **1,441 / 1,800 reviews (80.1%)** carry `verifiedPurchase: true`, each strictly backed by a `delivered` order for the same `(customerId, bookId)`.
- All monetary values (`books.price`, `orders.subtotal`, `shippingFee`, `total`, `items.unitPrice`) preserve exact BSON `Decimal128`.

---

## 2. Hybrid Import Strategy (`insertMany` + `mongoimport`)

The automated import pipeline (`node data/import_data.js`) applies strict schema validators (`schema/create_collections.js`), clears prior documents via `deleteMany({})` (never `mongoimport --drop`, preserving validators and unique indexes), and ingests the five collections using both required methods:

1. **`insertMany()` — `authors` (120 documents):**
   - Executed via `mongosh --file data/import_authors_insertmany.js`.
   - Parses `data/generated/authors.ndjson` with `EJSON.parse(line, { relaxed: false })` so `ObjectId`, `Int32`, and `Date` BSON types satisfy the strict `$jsonSchema` validator on `authors`.
   - Inserts documents programmatically via `db.authors.insertMany(batch, { ordered: true })`.
2. **`mongoimport` — `books`, `customers`, `orders`, `reviews` (5,900 documents):**
   - Executed in dependency order (`books` → `customers` → `orders` → `reviews`) using `mongoimport --type json`.
   - All 5,900 documents imported with **0 validation or duplicate-key failures**.

---

## 3. Live MongoDB Atlas Testing & Evidence

All tests were executed live against **MongoDB Atlas 8.0.40** (`PageCraftCluster`, database `pagecraft_books`).

### 3.1 Successful Hybrid Import (`insertMany` + `mongoimport`)
Shows schema setup (`strict` / `error`), `deleteMany({})` reset, `authors` insertion via `insertMany()` (120 docs), and `mongoimport` for `books` (600), `customers` (1,000), `orders` (2,500), and `reviews` (1,800) with **0 failed documents**.

![Successful hybrid import in Atlas](results/import_success.png)

### 3.2 Collection Document Counts & Storage Stats in Atlas
Confirms all **6,020 documents** across the 5 collections with active `strict / error` validation and integrity indexes on MongoDB Atlas 8.0.40.

![MongoDB Atlas document counts](results/document_counts.png)

### 3.3 Post-Import Verification (`data/verify_import.js` — 25/25 PASS)
Confirms all 25 automated integrity checks pass with **zero errors**: document counts, all 5 canonical Assignment 3 anchor ObjectIds, strict BSON types (`Decimal128`, `Double`, `Int32`), zero orphan references across all collections, exact Computed Pattern consistency (`authors.bookCount`, `books.ratingSummary`), Subset Pattern cap (`recentReviews <= 5`), single default shipping address per customer, exact `Decimal128` order totals and `statusHistory` final states, and delivered-order backing for every `verifiedPurchase: true` review.

![verify_import.js 25/25 PASS](results/verify_import.png)
