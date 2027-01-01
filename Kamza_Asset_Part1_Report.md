# Assignment 3 — Data Modeling: How to Think in Documents
## Part 1: Workload, Conceptual ERD, and Core Catalog Collections (`books`, `authors`)

- **Author of Part 1:** Kamza Asset
- **Team members:** Kamza Asset, Madiyar Akylbek, Amir Kabdilmalik
- **Group:** SE-2532
- **Topic:** #1 — Online bookstore (`books`, `authors`, `customers`, `orders`, `reviews`)

---

## Step 1. Evaluate the Application Workload

### 1.1 System Scenario
**PageCraft Books** is a mid-sized B2C online bookstore serving individual readers who browse a catalog of physical books, read verified customer reviews, and place multi-item orders with tracked delivery. Customers most frequently open book detail pages, filter the catalog by genre, price, or rating, and compare recent reviews before buying. Checkout—creating an order while atomically decrementing inventory—and order history lookups are the highest-value business workflows, because lost orders or oversold stock directly harm revenue and trust. Catalog managers periodically add new releases and update prices or stock, while buyers submit reviews after receiving deliveries.

### 1.2 Reasoned Data Size Estimates
These planning estimates use a 20,000-title catalog and 80,000 existing accounts. The five collections total approximately 615 MB today and 1.28 GB after one year in raw document data, before indexes and storage overhead.

| Entity | Today | After 1 Year | Avg Doc Size | Reasoning Behind Estimate |
|---|---:|---:|---:|---|
| **Authors** | 4,000 | 5,200 | ~1.2 KB | About 20,000 author-book links under a one-author-per-book planning approximation (+100 net new authors/month, ~30% growth). Stores bio (~400 B), genres, website, and precomputed `bookCount`. |
| **Books** | 20,000 | 26,000 | ~3.5 KB | ~15 genres averaging ~1,330 titles each; +500 new releases/month. Includes description (~800 B), embedded author summary (~250 B), rating stats, and 5 recent reviews (~2 KB). |
| **Customers** | 80,000 | 130,000 | ~1.5 KB | Accumulated over 2 years; ~4,200 sign-ups/month. Includes profile, 1–5 embedded shipping addresses (~600 B), and capped wishlist of up to 50 book IDs (~600 B). |
| **Orders** *(unbounded)* | 180,000 | 420,000 | ~1.8 KB | 80k customers averaging ~2.25 lifetime orders today; +20,000 orders/month (~667/day avg, 3–4× holiday spikes). Includes about 2.4 embedded items (1–6), an address snapshot and status events. |
| **Reviews** *(unbounded)* | 120,000 | 290,000 | ~0.8 KB | ~30% of 240,000 new orders × 2.4 items yield a review (~14,000/month in Year 1). Heavily skewed: bestsellers reach 500–2,000+ reviews; niche titles have 0–3. Flat ~400 B body + metadata. |

### 1.3 Ranked Application Operations (Workload Matrix)
Book views and catalog browsing lead the estimated workload. Operations are ranked from #1 (highest priority) to #11 (lowest).

| # | Operation | Type | Frequency | Requirement (Latency / Durability) |
|---:|---|---|---|---|
| **1** | **Load book detail page** (metadata, author names, avg rating, review count, and 5 newest reviews) | `read` | **180/s peak** (~45/s avg) | **< 50 ms**; single-document read on primary revenue screen |
| **2** | **Browse & filter catalog** by genre and price range, sorted by rating or release date | `read` | **120/s peak** (~30/s avg) | **< 80 ms**; index-backed paginated scan, zero runtime joins |
| **3** | **Place new order & decrement stock** (freeze item prices and shipping address snapshot) | `write` | **5/s peak** (~667/day) | **Durable (`w: "majority"`)**, atomic, zero overselling |
| **4** | **View customer's order history** (paginated past orders with items & status, newest first) | `read` | **35/s peak** (~8/s avg) | **< 100 ms**; read-your-own-writes consistency after checkout |
| **5** | **Paginate all reviews for a book** (sorted by newest or most helpful when user expands all) | `read` | **25/s peak** (~6/s avg) | **< 100 ms**; scales smoothly for bestsellers (2,000+ reviews) |
| **6** | **Find author by name; view profile & bibliography** (bio, book count, and books sorted by publish date) | `read` | **20/s peak** (~5/s avg) | **< 100 ms**; indexed lookup on `authors` and `books` |
| **7** | **Submit new book review** (insert review, recompute book rating summary, refresh top 5) | `write` | **1/s peak** (~467/day) | **Durable (`w: "majority"`)**; atomic review and book-summary update; target < 1 s |
| **8** | **Update order fulfillment status** (`paid` → `packed` → `shipped` → `delivered`, append event) | `write` | **2/s peak** (~2,000/day) | **Durable (`w: "majority"`)**; ordered status audit trail |
| **9** | **Manage customer addresses & wishlist** (add/edit address or toggle saved book IDs or update display name) | `write` | **3/s peak** (~1,500/day) | **< 150 ms**, durable; atomic profile update; retry display-name propagation |
| **10** | **Admin catalog maintenance** (add new books (single or batch), update prices, replenish stock, or fix author name/bio) | `write` | **100/day** (rare batch) | **Durable**; async propagation to copies (< 5 s) acceptable |
| **11** | **Delete a review** after an authorized review writer or moderator request | `write` | ~10/day (planning estimate) | Durable, atomic across reviews and books. Refill the newest five from remaining reviews and recalculate the rating summary. |

Operations #1 and #2 drive the read design. Checkout (#3) and review deletion (#11) require consistent multi-document writes.

| Embedded entity | Today | After 1 year | Approx. BSON size per object | Basis |
|---|---:|---:|---:|---|
| ShippingAddress | ~160,000 saved | ~260,000 saved | ~150 B saved, ~100 B order snapshot | Assume two saved addresses per customer. The sample saved address is 150 B and the four-field order snapshot is 99 B. Orders add one snapshot each. |
| OrderItem | ~432,000 | ~1,008,000 | ~175 B | 2.4 items per order. The sample item is 176 B with two ObjectIds, two snapshot strings, an Int32 quantity and Decimal128 price. |

These embedded volumes already contribute to the customer and order document estimates.

---

## Step 2.1 Conceptual Entity–Relationship Diagram (ERD)

Diagram files: `docs/a3/erd.png`, `docs/a3/erd.svg`, and editable `docs/a3/erd.drawio`.

![Conceptual ERD](docs/a3/erd.png)

### Conceptual Entities (7) and Numeric Cardinalities (8 Relationships)
- **Core Entities (5):** `Author`, `Book`, `Customer`, `Order`, `Review`
- **Dependent / Associative Conceptual Entities (2):** `ShippingAddress`, `OrderItem`
- **Relationships with Numeric Cardinalities:**
  1. `Author` — `Book` (**M:N**): `1–4` authors per book; `1–40` books per author (avg 5)
  2. `Book` — `Review` (**1:N**): `1` book; `0–2,000+` reviews (unbounded, avg 6)
  3. `Customer` — `Review` (**1:N**): `1` customer; `0–200+` reviews
  4. `Customer` — `ShippingAddress` (**1:N**): `1` customer; `1–5` addresses (bounded)
  5. `Customer` — `Order` (**1:N**): `1` customer; `0–100+` orders (unbounded)
  6. `Order` — `OrderItem` (**1:N**): `1` order; `1–6` items (bounded, avg 2.4)
  7. `Book` — `OrderItem` (**1:N**): `1` book; `0–50,000+` order items (resolves Order–Book M:N)
  8. `Customer` — `Book` (*wishlists*, **M:N**): `0–50` books per customer; `0–30,000+` customers per popular book

---

## Step 3 (Part 1). Finalize Core Catalog Collections (`books` & `authors`)

Sample JSON documents use **MongoDB Extended JSON v2** (strictly valid RFC 8259 JSON with explicit wrappers for dates, ObjectIds and Decimal128 prices. The catalog files use relaxed JSON numbers. The Midterm loader should explicitly cast Int32 fields and the Double average before applying strict validators).

### 3.1 `books` Collection
- **Used by Step 1 Operations:** Op 1, Op 2, Op 3, Op 6, Op 7, Op 9, Op 10, Op 11 (~20k → 26k docs)
- **Sample file:** `data/samples/books.json`

| Field | BSON Type | Required | Allowed Values / Range |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Auto-generated primary key |
| `isbn` | String | Yes | Unique ISBN-13 (`^97[89]-[0-9]{10}$`) |
| `title` | String | Yes | 1–200 chars |
| `description` | String | Yes | 10–3,000 chars |
| `genres[]` | Array\<String\> | Yes | 1–5 controlled genre tags |
| `format` | String | Yes | `paperback \| hardcover` |
| `language` | String | Yes | ISO 639-1 code (e.g. `en`) |
| `price` | Decimal128 | Yes | `> 0.00` |
| `currency` | String | Yes | ISO 4217 code (e.g. `USD`) |
| `stockQty` | Int32 | Yes | `>= 0` |
| `pages` | Int32 | Yes | `>= 1` |
| `publisher` | String | Yes | 1–120 chars |
| `publishedDate` | Date | Yes | Valid UTC date |
| `authors[]` | Array\<Object\> | Yes | 1–4 items: `{ authorId: ObjectId, fullName: String }` |
| `ratingSummary` | Object | Yes | `Required: avg Double (0–5), count Int32 (≥0), sum Int32 (≥0). With no reviews, all three are zero.` |
| `recentReviews[]` | Array\<Object\> | No | 0–5 newest review cards. Types detailed below. |
| `createdAt`, `updatedAt` | Date | Yes | UTC timestamps |

Every recent review card requires `reviewId` and `customerId` (ObjectId), `customerName` (String, 2–120 chars), `rating` (Int32, 1–5), `title` (String, 1–120 chars), `body` (String, 10–2,000 chars), `verifiedPurchase` (Boolean), and `createdAt` (Date).

For the current scope, checkout ships physical books and always requires a shipping address and stock decrement. An ebook edition would need a separate digital fulfillment workflow before it can be sold.

- **Planned Indexes (tied to Step 1):**
  - `{ _id: 1 }` (default) → **Op 1** (detail page), **Op 3** (stock decrement), **Op 7**, **Op 10**, **Op 11**
  - `{ isbn: 1 }` (unique) → **Op 2 / Op 10** (ISBN lookup & catalog uniqueness)
  - `{ genres: 1, currency: 1, "ratingSummary.avg": -1, _id: 1, price: 1 }` → **Op 2** (genre/currency filter + rating sort + price filter; verify with explain in Endterm)
  - `{ genres: 1, publishedDate: -1 }` → **Op 2** (genre filter + newest releases sort)
  - `{ "authors.authorId": 1, publishedDate: -1 }` → **Op 6 / Op 10** (bibliography and author-name propagation)
  - `{ "recentReviews.customerId": 1 }` → **Op 9** (find cached cards when a customer is renamed)
- **Growth Check (`books`):** `authors[]` (1–4) and `genres[]` (1–5) are small and naturally bounded. The only growing array is `recentReviews[]`, which is strictly capped at **5 elements** on every write via `$push: { recentReviews: { $each: [r], $sort: { createdAt: -1, reviewId: -1 }, $slice: 5 } }`; full review history lives in `reviews`. String lengths and array caps keep documents comfortably within the 16 MB BSON limit. On deletion (#11), refill the newest-five subset from the remaining reviews in the same transaction as the rating recalculation. Review create/delete commits its derived data together.

### 3.2 `authors` Collection
- **Used by Step 1 Operations:** Op 6, Op 10 (~4k → 5.2k docs)
- **Sample file:** `data/samples/authors.json`

| Field | BSON Type | Required | Allowed Values / Range |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Auto-generated primary key |
| `fullName` | String | Yes | 2–120 chars |
| `bio` | String | No | Up to 2,000 chars |
| `country` | String | No | Country name |
| `birthYear` | Int32 | No | 1800–2015 |
| `genres[]` | Array\<String\> | No | 1–8 genre tags |
| `website` | String | No | Valid `https://` URL |
| `bookCount` | Int32 | Yes | `>= 0` (Computed pattern) |
| `createdAt` | Date | Yes | UTC timestamp |

- **Planned Indexes (tied to Step 1):**
  - `{ _id: 1 }` (default) → **Op 6** (author profile), **Op 10** (bio update)
  - `{ fullName: 1 }` → **Op 6** (author name search)
- **Growth Check (`authors`):** Contains no unbounded arrays—books are NOT embedded inside `authors`, and `genres[]` is capped at 8 tags. The bounded fields keep documents well below the 16 MB limit.

### Catalog sample values

The corrected book has one review, with an average of 5.0, count of 1 and sum of 5. The corrected author has one linked book, so its bookCount is 1. The complete realistic documents are shown below.

**books**

```json
{
  "_id": { "$oid": "67b000020000000000000201" },
  "isbn": "978-1449373320",
  "title": "Designing Data-Intensive Applications",
  "description": "A comprehensive guide to the fundamental principles behind reliable, scalable, and maintainable data systems, covering storage engines, replication, partitioning, transactions, and stream processing.",
  "genres": [
    "Distributed Systems",
    "Databases",
    "Software Engineering"
  ],
  "format": "paperback",
  "price": { "$numberDecimal": "48.99" },
  "currency": "USD",
  "stockQty": 142,
  "publisher": "O'Reilly Media",
  "publishedDate": { "$date": "2017-03-16T00:00:00Z" },
  "pages": 616,
  "language": "en",
  "authors": [
    {
      "authorId": { "$oid": "67b000010000000000000101" },
      "fullName": "Martin Kleppmann"
    }
  ],
    "ratingSummary": {
    "avg": 5.0,
    "count": 1,
    "sum": 5
  },
  "recentReviews": [
    {
      "reviewId": { "$oid": "67b000050000000000000501" },
      "customerId": { "$oid": "67b000030000000000000301" },
      "customerName": "Aigerim Nurlan",
      "rating": 5,
      "title": "Essential reference for backend engineers",
      "body": "The chapters on replication, partitioning, and consensus explain complex trade-offs with rare clarity. Worth reading cover to cover.",
      "verifiedPurchase": true,
      "createdAt": { "$date": "2026-03-18T14:22:10Z" }
    }
  ],
  "createdAt": { "$date": "2024-03-10T09:15:00Z" },
  "updatedAt": { "$date": "2026-03-18T14:22:11Z" }
}
```

**authors**

```json
{
  "_id": { "$oid": "67b000010000000000000101" },
  "fullName": "Martin Kleppmann",
  "bio": "Researcher in distributed systems and local-first software at TU Munich, formerly a software engineer at LinkedIn and co-founder of Rapportive.",
  "country": "Germany",
  "birthYear": 1983,
  "genres": [
    "Distributed Systems",
    "Software Engineering",
    "Databases"
  ],
  "website": "https://martin.kleppmann.com",
  "bookCount": 1,
  "createdAt": { "$date": "2024-03-10T09:00:00Z" }
}
```
