# PageCraft Books

**Advanced Databases (NoSQL) · Midterm Project: From Data Model to Working Database**  
Astana IT University · SE-2532 · Topic #1: Online Bookstore

PageCraft Books is a MongoDB-based database for a physical-book store. It supports book discovery, author profiles, customer accounts, checkout, order history, inventory, and verified reviews. The project extends the Assignment 3 document model into a working, reproducible database.

## Team and contributions

| Member | Midterm responsibilities |
| --- | --- |
| Madiyar Akylbek | Final CRD, strict schema validation, unique integrity indexes, 38 validation tests, Atlas integration and final documentation |
| Kamza Asset | Reproducible synthetic data generation, hybrid import, 25 integrity checks, project framing, existing systems analysis and UML diagrams |
| Amir Kabdilmalik | 13 CRUD query scripts, transactions and consistency maintenance, Node.js driver, query documentation and execution evidence |

## Database design

Database name: `pagecraft_books`

| Collection | Purpose | Initial documents |
| --- | --- | ---: |
| `authors` | Author profiles and computed book counts | 120 |
| `books` | Catalog, inventory, embedded author cards, ratings and latest reviews | 600 |
| `customers` | Customer profiles, bounded address lists and wishlists | 1,000 |
| `orders` | Purchases, embedded items, status histories and historical price/address snapshots | 2,500 |
| `reviews` | Complete review history and verified-purchase information | 1,800 |
| **Total** | | **6,020** |

The design uses ObjectId references for independently growing collections, bounded embedding for frequent reads, the Extended Reference pattern for author cards, the Computed pattern for rating summaries and book counts, and the Subset pattern for the five newest reviews. All five collections enforce strict `$jsonSchema` validation with `validationAction: "error"`. Four unique integrity indexes enforce ISBN, email, order number and book/customer review uniqueness.

- [Final collection relationship diagram (CRD)](docs/midterm/final_crd.png) · [Editable diagram](docs/midterm/final_crd.drawio)
- [Schema validation report](docs/midterm/schema_report.md)
- [Project framing](docs/midterm/project_framing.md) · [Existing systems analysis](docs/midterm/existing_systems_analysis.md)
- [Use Case Diagram](docs/midterm/use_case_diagram.png) · [Sequence Diagram — Operation 1](docs/midterm/sequence_diagram_op1.png) · [Diagram documentation](docs/midterm/diagrams.md)

The initial book-detail operation retrieves the book, embedded author cards, computed rating summary and recent reviews in a single document read. Complete review history is queried separately when requested.

## Prerequisites and tested versions

| Component | Tested version / requirement |
| --- | --- |
| MongoDB Atlas | 8.0.40 (replica set; transactions required) |
| MongoDB Shell (`mongosh`) | 2.14.3 |
| MongoDB Database Tools (`mongoimport`) | 100.20.1 |
| Node.js | 20.20.2 tested; 20.19.0 or newer required by driver 7.x |
| MongoDB Node.js Driver | 7.10.1, pinned in `app/package.json` |
| npm | Included with Node.js; use the committed lockfile |

Install Node.js, mongosh and MongoDB Database Tools, and make each executable available on PATH. For Atlas, use a database user with permission to create/modify the collections, indexes and documents in the project database. Add only your own client's public IP to the project's IP Access List. A standalone MongoDB server is not sufficient for the transaction-based queries; use Atlas or a local replica set.

## Reproduce the project from an empty database

The commands below are for Windows PowerShell. Run them from the repository root.

### 1. Clone and configure

```powershell
git clone https://github.com/madiiyar/PageCraft-Books.git
cd PageCraft-Books
Copy-Item .env.example .env
```

If `.env` already exists, do not overwrite it. Open it locally and set your own connection string:

```dotenv
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/
MONGODB_DB=pagecraft_books
```

Replace all placeholders. Percent-encode reserved characters in URI credentials. Keep the database name `pagecraft_books`: the schema, data and query scripts target it. Never commit `.env` or share a connection string containing actual credentials.

Load the connection string into the current PowerShell session without printing it:

```powershell
Remove-Item Env:MONGODB_URI -ErrorAction SilentlyContinue
$uri = node --env-file=.env -p "process.env.MONGODB_URI"
mongosh $uri --quiet --eval "db.runCommand({ping:1})"
```

Expected: `{ ok: 1 }`.

### 2. Generate, create and import

> Use a dedicated, disposable educational database. The automated importer clears existing documents in the five project collections before reseeding them; it retains the collections, validators and indexes.

```powershell
node data/import_data.js
```

The importer generates the deterministic dataset (seed 2532), applies all validators and unique indexes, imports 120 authors with `insertMany()`, imports the other four collections with `mongoimport`, and executes the integrity verifier. The generated NDJSON files use Canonical Extended JSON v2 to preserve BSON types.

If the automatic import is interrupted, see [data/README.md](data/README.md) for the individual stages. In the final Atlas integration, authors had already been successfully inserted; the remaining generated collections were completed using the following resumable commands on the same dedicated database:

```powershell
foreach ($c in @('books','customers','orders','reviews')) {
    mongoimport --uri $uri --db pagecraft_books --collection $c --file "data/generated/$c.ndjson" --type json --mode upsert --stopOnError
    if ($LASTEXITCODE -ne 0) { break }
}
```

Run that recovery procedure only after the generated files and validators are present and all 120 authors have been loaded. Do not use it to reset live business data. If a connection error occurs, check Atlas access, credentials and network connectivity; keep any unredacted error output private.

### 3. Verify schema and initial dataset

```powershell
mongosh $uri --quiet --file schema/test_validation.js
mongosh $uri --quiet --file data/verify_import.js
```

Expected results:

- 38 schema validation tests pass; temporary test documents are removed.
- 25 dataset integrity checks pass; the fresh dataset contains 6,020 documents.
- No orphan references or rating-summary mismatches. BSON types, order totals, default addresses, bounded review subsets and verified purchases are also checked.

### 4. Run workload queries

```powershell
node --env-file=.env queries/midterm/run_all.cjs
```

The runner executes Q01–Q13 in numerical order and stops on a nonzero script exit code. Use the freshly imported dataset for the first run. Some scripts create or modify documents and Q11 depends on Q07. Do not rerun the entire sequence on a modified dataset without intentionally reseeding the dedicated demo database.

| Query | Workload operation | Main techniques |
| --- | --- | --- |
| [Q01](queries/midterm/q01_book_detail.js) | 1 — Book detail | `findOne`, projection, embedded data |
| [Q02](queries/midterm/q02_catalog.js) | 2 — Browse catalog | `$in`, `$gt`, `$lte`, `$and`, `$nor`, `$not`, sort and limit |
| [Q03](queries/midterm/q03_checkout.js) | 3 — Checkout | Transaction, `$inc`, `insertOne`, Decimal128 totals |
| [Q04](queries/midterm/q04_order_history.js) | 4 — Order history | Embedded item filter, `$ne`, projection and sort |
| [Q05](queries/midterm/q05_review_list.js) | 5 — Review list | `$or`, `$gt`, sort and limit |
| [Q06](queries/midterm/q06_author_profile.js) | 6 — Author profile | Reference traversal with `$lookup` |
| [Q07](queries/midterm/q07_submit_review.js) | 7 — Submit review | Transaction, `insertOne`, refresh computed and subset fields |
| [Q08](queries/midterm/q08_mark_order_paid.js) | 8 — Update order status | Conditional update, `$set`, `$push` |
| [Q09](queries/midterm/q09_edit_address.js) | 9 — Edit saved address | `$elemMatch`, positional `$set`; preserve order snapshot |
| [Q10](queries/midterm/q10_rename_author.js) | 10 — Catalog maintenance | Transaction, `updateOne`, `updateMany`, array filters |
| [Q11](queries/midterm/q11_delete_review.js) | 11 — Delete review | Transaction, `findOneAndDelete`, rebuild review summary |
| [Q12](queries/midterm/q12_add_catalog_book.js) | 10 — Add one title | `insertOne`, update computed author count |
| [Q13](queries/midterm/q13_add_catalog_batch.js) | 10 — Add titles in bulk | `insertMany`, update computed author count |

For more details, read the [query and driver report](docs/midterm/amir_queries_driver_report.md). Original individual query output logs and log-rendered PNGs are stored in [results/amir](docs/midterm/results/amir/). Those original results were captured with MongoDB 7.0.24 locally; the full query runner was subsequently executed on MongoDB Atlas 8.0.40 during integration.

### 5. Run the application driver

```powershell
npm ci --prefix app
node --env-file=.env app/index.js
```

The Node.js application reads the anchor book (Operation 1) and replenishes its stock by one (Operation 10) using the MongoDB driver. It closes the database connection even if an operation fails. Each execution increases stock, so exact stock values depend on previous runs.

To inspect the installed dependency security status:

```powershell
npm audit --prefix app
```

The final integration upgraded the original driver from 6.21.0 to 7.10.1, retested the read/write demonstration and obtained zero reported npm vulnerabilities at the time of testing.

### 6. Verify after the write operations

```powershell
mongosh $uri --quiet --file data/verify_import.js
```

Expected total after one complete query run: **6,024 documents** (120 authors, 603 books, 1,000 customers, 2,501 orders, 1,800 reviews). Q07 inserts a review and Q11 removes that demo review, so the review count returns to its initial value. The driver changes stock without adding a document.

## Final integration results — MongoDB Atlas 8.x

| Verification | Result | Evidence |
| --- | --- | --- |
| Deterministic generation | 6,020 documents | [Screenshot](docs/midterm/results/data_generation.png) |
| Hybrid ingestion | 120 authors via insertMany; 5,900 documents via mongoimport | [Authors/import evidence](docs/midterm/results/import_success.png) · [Atlas integration](docs/midterm/results/integration_import.png) |
| Initial integrity verification | 25/25 checks, 6,020 documents | [Screenshot](docs/midterm/results/integration_verify.png) |
| Schema validation | 38/38 tests | [Screenshot](docs/midterm/results/integration_schema_tests.png) |
| CRUD workload execution | All 13 scripts reached completion | [Last query outputs](docs/midterm/results/integration_queries.png) · [Individual original logs](docs/midterm/results/amir/) |
| Node.js driver | Successful read and stock update on driver 7.10.1 | [Screenshot](docs/midterm/results/integration_driver.png) |
| Post-CRUD integrity | 25/25 checks, 6,024 documents | [Screenshot](docs/midterm/results/integration_post_crud_verify.png) |
| Dependency audit | 0 reported vulnerabilities after upgrade | [Screenshot](docs/midterm/results/integration_npm_audit.png) |

## Repository structure

```text
PageCraft-Books/
├── schema/             Strict validators, indexes and validation tests
├── data/               Generator, hybrid importer and integrity verifier
│   ├── samples/        Assignment 3 Extended JSON examples
│   └── generated/      Generated NDJSON (local, ignored by Git)
├── queries/
│   ├── a3/             Original workload examples
│   └── midterm/        13 executable queries and runner
├── app/                MongoDB Node.js driver demo and dependency lockfile
├── docs/
│   ├── a3/             Assignment 3 report, ERD and CRD
│   └── midterm/        Final designs, contributor reports and result evidence
├── .env.example        Connection template (no credentials)
└── README.md
```

## Assignment 3 foundations

- [Consolidated Assignment 3 report (PDF)](docs/a3/A3_Kamza_Asset_Akylbek_Madiyar_Kabdilmalik_Amir_SE-2532.pdf)
- [Editable Assignment 3 report](docs/a3/report.md)
- [Conceptual ERD](docs/a3/erd.png) · [Original CRD](docs/a3/crd.png)
- [Extended JSON samples](data/samples/) · [Original workload queries](queries/a3/)

## AI usage

ChatGPT assisted with drafting and reviewing code, documentation, schema and query test cases, troubleshooting, and organizing the final integration evidence. The team executed the database work and verified the recorded results; each contributor is responsible for understanding and defending their own implementation. Original and final verification evidence are distinguished above.
