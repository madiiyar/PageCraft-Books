# Midterm — Project Framing & MongoDB Justification

- **Author:** Kamza Asset
- **Team:** Kamza Asset, Madiyar Akylbek, Amir Kabdilmalik
- **Group:** SE-2532
- **Project:** PageCraft Books (Topic #1: Online Bookstore)

---

## 1. Project Goal

**PageCraft Books** is a B2C online bookstore database and backend data platform designed to support fast catalog discovery, verified community book reviews, multi-item physical book checkout with atomic inventory control, and end-to-end order fulfillment tracking.

The primary engineering goal of the project is to design, validate, populate, and verify a production-style **MongoDB document data model** that serves our read-heavy storefront workloads with predictable low latency (`< 50 ms` for book detail views, `< 80 ms` for catalog filtering) while maintaining strict financial and inventory integrity (`w: "majority"`, multi-document ACID transactions, `Decimal128` monetary precision, and strict `$jsonSchema` validation) across **five core collections**: `authors`, `books`, `customers`, `orders`, and `reviews`.

---

## 2. Relevance & Problem Statement

Modern online bookstores operate under an asymmetric data-access profile that creates structural friction in traditional normalized relational databases:

1. **Composite product pages on every click:** Opening a single book detail page requires combining book metadata, 1–4 co-author names, aggregate rating statistics (average rating, total review count), and the newest customer reviews. Under a classic 3NF schema, this forces multi-table `JOIN`s and live `AVG()`/`COUNT()` aggregations on the single highest-traffic endpoint.
2. **Skewed, unbounded user-generated content:** A niche title may have 0–3 reviews while a bestseller accumulates 500–2,000+ reviews. Naive full embedding violates document growth limits, whereas pure normalization degrades storefront reads.
3. **Immutable historical commercial records:** Book titles, ISBN editions, prices, and customer shipping addresses evolve over time, yet past orders must permanently preserve the exact price (`Decimal128`), title, ISBN, and delivery address at checkout for accounting, disputes, and delivery tracking.
4. **Strict transactional boundaries on writes:** Physical inventory cannot be oversold during concurrent checkouts, and adding or deleting a review must keep the full `reviews` collection synchronized with cached book ratings and recent review previews.

PageCraft Books addresses these real-world e-commerce challenges by combining workload-driven document modeling (Extended Reference, Subset, Computed, and Snapshot patterns) with MongoDB's schema validation, unique integrity indexes, and replica-set transactions.

---

## 3. Target Audience & Stakeholders

| Stakeholder Group | Primary Goals | Key System Operations (Assignment 3) |
|---|---|---|
| **Individual Readers & Book Buyers** *(Guests & Registered Customers — ~80,000 accounts growing to 130,000/yr)* | Discover physical books by genre, price, and rating; inspect book details and verified reviews before purchasing; manage shipping addresses and wishlists; place multi-item orders and track delivery history. | Op 1 (Book Detail), Op 2 (Browse/Filter Catalog), Op 3 (Checkout), Op 4 (Order History), Op 5 (Paginate Reviews), Op 6 (Author Profile), Op 7 (Submit Review), Op 9 (Addresses & Wishlist), Op 11 (Delete Own Review) |
| **Catalog Administrators** | Maintain a growing catalog of 20,000 → 26,000 physical titles (`paperback` / `hardcover`), onboard new releases (single or batch), update pricing/stock levels, and correct author biographies or display names. | Op 10 (Admin Catalog Maintenance) |
| **Order Fulfillment & Warehouse Staff** | Process paid orders through deterministic fulfillment stages (`pending` → `paid` → `packed` → `shipped` → `delivered` / `cancelled`) while maintaining an ordered status audit trail. | Op 8 (Update Order Fulfillment Status) |
| **Content Moderators** | Remove abusive or policy-violating reviews while ensuring book rating statistics and cached recent reviews remain mathematically accurate. | Op 11 (Delete Review & Recalculate Summary) |

---

## 4. Justification for Choosing MongoDB Based on Workload

Our choice of **MongoDB (Atlas 8.0)** is driven directly by the quantified workload and data-size estimates established in **Assignment 3 (`docs/a3/report.md`, Step 1)**:

### 4.1 Read-Heavy Storefront Profile (~97% Peak Reads)

Summing peak operation rates from the Assignment 3 Workload Matrix:

| Workload Category | Operations | Combined Peak Rate | Share of Peak Traffic | Latency / Durability Target |
|---|---|---:|---:|---|
| **Hot Storefront Reads** | Op 1 (180/s), Op 2 (120/s) | **300 req/s** | **76.7%** | `< 50 ms` (Op 1), `< 80 ms` (Op 2) |
| **Secondary Reads** | Op 4 (35/s), Op 5 (25/s), Op 6 (20/s) | **80 req/s** | **20.5%** | `< 100 ms` |
| **Transactional & Profile Writes** | Op 3 (5/s), Op 9 (3/s), Op 8 (2/s), Op 7 (1/s), Op 10 & Op 11 (low/day) | **~11 req/s** | **2.8%** | Durable (`w: "majority"`), atomic |
| **Total Peak Workload** | Op 1 – Op 11 | **~391 req/s** | **100%** | — |

Over **97% of peak traffic consists of reads**, and **Op 1 + Op 2 alone account for 76.7% of all database load**. MongoDB's document model is uniquely suited to this profile because data accessed together can be stored together in a single BSON document:

- **Op 1 (180/s, `< 50 ms`) in 1 single-document lookup:** By applying the **Extended Reference** (`authors[]`, 1–4 items), **Computed** (`ratingSummary: { avg, count, sum }`), and **Subset** (`recentReviews[]`, capped at 5) patterns inside `books`, the entire Book Detail Page is served by a single primary-key lookup (`db.books.findOne({ _id })`) with **zero runtime `$lookup` / JOINs** and zero on-the-fly aggregation.
- **Op 2 (120/s, `< 80 ms`) via compound indexing on `books`:** Genre arrays (`genres[]`) and precomputed `ratingSummary.avg` allow compound multikey indexes directly on `books` without joining an intermediate `book_genres` or `reviews` table.

### 4.2 Natural Alignment with Bounded Aggregates & Historical Snapshots

Several domain entities in an online bookstore have clear ownership and bounded cardinality:

- **`customers` → `addresses[]` (1–5) & `wishlist[]` (0–50 unique ObjectIds):** Always accessed together with the customer profile (Op 3, Op 9). Embedding eliminates extra round-trips while strict `$jsonSchema` array bounds (`maxItems: 5`, `maxItems: 50`, `uniqueItems: true`) guarantee documents stay near ~1.5 KB.
- **`orders` → `items[]` (1–6), `shippingAddressSnapshot`, `statusHistory[]` (1–6):** Order line items and delivery addresses are immutable historical snapshots frozen at checkout. Storing them directly inside the `orders` document makes Op 4 (Order History, 35/s) a single indexed collection scan and prevents later catalog price changes or address edits from corrupting past receipts.
- **Controlled separation of unbounded collections:** Because `orders` (180k → 420k docs/yr) and `reviews` (120k → 290k docs/yr, up to 2,000+ per bestseller) grow indefinitely, keeping them in dedicated collections referenced by `ObjectId` prevents unbounded document growth and keeps every document orders of magnitude below MongoDB's 16 MB BSON limit (average document sizes are 0.8–3.5 KB; total raw data is ~615 MB today and ~1.28 GB after Year 1).

### 4.3 ACID Guarantees & Schema Rigor Where Business Integrity Requires It

Choosing MongoDB does **not** sacrifice transactional safety or data quality for PageCraft Books:

- **Multi-document ACID transactions (Replica Set / Atlas):** Checkout (Op 3) atomically reads the customer's shipping address, conditionally decrements `books.stockQty` (`stockQty: { $gte: quantity }`), and inserts the `orders` document with `writeConcern: { w: "majority" }`—eliminating overselling. Likewise, review submission (Op 7) and review deletion (Op 11) update `reviews` and refresh `books.ratingSummary` + `books.recentReviews` atomically.
- **Native BSON `Decimal128`:** Financial amounts (`books.price`, `orders.subtotal`, `shippingFee`, `total`, `items.unitPrice`) use exact base-10 `Decimal128`, avoiding IEEE-754 floating-point rounding bugs.
- **Database-enforced `$jsonSchema` & unique indexes:** All 5 collections enforce `validationLevel: "strict"` and `validationAction: "error"` plus 4 unique indexes (`books.isbn`, `customers.email`, `orders.orderNumber`, and compound `(bookId, customerId)` on `reviews`), providing relational-grade local structural integrity alongside document-model read performance.

### 4.4 Why Not Purely Relational (SQL) or Key-Value / Columnar NoSQL?

| Database Family | Fit for PageCraft Books Workload | Key Limitation vs. MongoDB |
|---|---|---|
| **Relational (PostgreSQL / MySQL)** | Strong ACID & foreign keys | Serving Op 1 (180/s) and Op 2 (120/s) in 3NF requires joining `books`, `book_authors`, `authors`, `book_genres`, and aggregating `reviews`, or manually building JSONB/materialized cache tables that recreate MongoDB's document patterns with extra complexity. |
| **Pure Key-Value (Redis / DynamoDB KV)** | Ultra-fast single-key reads | Weak support for multi-attribute catalog filtering/sorting (Op 2: genre + currency + price range + rating sort), rich secondary indexes, and flexible aggregation verification. |
| **Wide-Column (Cassandra)** | High write throughput | Optimized for write-heavy workloads, whereas PageCraft Books is **97% read-heavy** and requires multi-document ACID transactions (Op 3, Op 7, Op 11) and ad-hoc filtering. |
| **Document Store (MongoDB Atlas)** | **Best fit** | Single-document reads for 76.7% of peak traffic, rich compound/multikey indexes for catalog search, native `Decimal128`, strict `$jsonSchema`, multi-document ACID transactions, and straightforward horizontal scaling via sharding if catalog/orders scale beyond Year 1. |
