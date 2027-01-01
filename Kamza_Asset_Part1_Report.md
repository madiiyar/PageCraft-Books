# Assignment 3 — Data Modeling: How to Think in Documents
## Part 1: Workload, Conceptual ERD, and Core Catalog Collections (`books`, `authors`)

- **Author of Part 1:** Kamza Asset
- **Team members:** Kamza Asset, Madiyar Akylbek, Amir Kabdimalik
- **Group:** SE-2532
- **Topic:** #1 — Online bookstore (`books`, `authors`, `customers`, `orders`, `reviews`)

---

## Step 1. Evaluate the Application Workload

### 1.1 System Scenario
**PageCraft Books** is a mid-sized B2C online bookstore serving individual readers who browse a catalog of print and digital books, read verified customer reviews, and place multi-item orders with tracked delivery. Customers most frequently open book detail pages, filter the catalog by genre, price, or rating, and compare recent reviews before buying. Checkout—creating an order while atomically decrementing inventory—and order history lookups are the highest-value business workflows, because lost orders or oversold stock directly harm revenue and trust. Catalog managers periodically add new releases and update prices or stock, while buyers submit reviews after receiving deliveries.

### 1.2 Reasoned Data Size Estimates
Estimates are derived from a 20,000-title catalog across ~15 genres, 80,000 registered accounts over 2 years, and 30–60% projected annual growth. Total raw data grows from **~615 MB today** to **~1.3 GB after 1 year**, fitting comfortably in RAM on a single MongoDB replica set.

| Entity | Today | After 1 Year | Avg Doc Size | Reasoning Behind Estimate |
|---|---:|---:|---:|---|
| **Authors** | 4,000 | 5,200 | ~1.2 KB | 20,000 books averaging ~5 titles/author (+100 new authors/month, ~30% growth). Stores bio (~400 B), genres, website, and precomputed `bookCount`. |
| **Books** | 20,000 | 26,000 | ~3.5 KB | ~15 genres averaging ~1,330 titles each; +500 new releases/month. Includes description (~800 B), embedded author summary (~250 B), rating stats, and 5 recent reviews (~2 KB). |
| **Customers** | 80,000 | 130,000 | ~1.5 KB | Accumulated over 2 years; ~4,200 sign-ups/month. Includes profile, 1–5 embedded shipping addresses (~600 B), and capped wishlist of up to 50 book IDs (~600 B). |
| **Orders** *(unbounded)* | 180,000 | 420,000 | ~1.8 KB | 80k customers averaging ~2.25 lifetime orders today; +20,000 orders/month (~667/day avg, 3–4× holiday spikes). Avg 2.4 embedded items (1–6), address snapshot, 4–6 status events. |
| **Reviews** *(unbounded)* | 120,000 | 290,000 | ~0.8 KB | ~25–30% of ordered items yield a review (~14,000/month in Year 1). Heavily skewed: bestsellers reach 500–2,000+ reviews; niche titles have 0–3. Flat ~400 B body + metadata. |

### 1.3 Ranked Application Operations (Workload Matrix)
Our storefront is strongly **read-heavy (~100:1)**, dominated by book views and catalog browsing, paired with low-volume but mission-critical transactional writes. Operations are strictly ranked from #1 (highest priority) to #10 (lowest):

| # | Operation | Type | Frequency | Requirement (Latency / Durability) |
|---:|---|---|---|---|
| **1** | **Load book detail page** (metadata, author names, avg rating, review count, and 5 newest reviews) | `read` | **180/s peak** (~45/s avg) | **< 50 ms**; single-document read on primary revenue screen |
| **2** | **Browse & filter catalog** by genre and price range, sorted by rating or release date | `read` | **120/s peak** (~30/s avg) | **< 80 ms**; index-backed paginated scan, zero runtime joins |
| **3** | **Place new order & decrement stock** (freeze item prices and shipping address snapshot) | `write` | **5/s peak** (~667/day) | **Durable (`w: "majority"`)**, atomic, zero overselling |
| **4** | **View customer's order history** (paginated past orders with items & status, newest first) | `read` | **35/s peak** (~8/s avg) | **< 100 ms**; read-your-own-writes consistency after checkout |
| **5** | **Paginate all reviews for a book** (sorted by newest or most helpful when user expands all) | `read` | **25/s peak** (~6/s avg) | **< 100 ms**; scales smoothly for bestsellers (2,000+ reviews) |
| **6** | **View author profile & bibliography** (bio, book count, and books sorted by publish date) | `read` | **20/s peak** (~5/s avg) | **< 100 ms**; indexed lookup on `authors` and `books` |
| **7** | **Submit new book review** (insert review, recompute book rating summary, refresh top 5) | `write` | **1/s peak** (~467/day) | **Durable (`w: "majority"`)**; stats eventually consistent (< 1 s) |
| **8** | **Update order fulfillment status** (`paid` → `packed` → `shipped` → `delivered`, append event) | `write` | **2/s peak** (~2,000/day) | **Durable (`w: "majority"`)**; ordered status audit trail |
| **9** | **Manage customer addresses & wishlist** (add/edit address or toggle saved book IDs) | `write` | **3/s peak** (~1,500/day) | **< 150 ms**, durable; atomic single-document update |
| **10** | **Admin catalog maintenance** (update book price, replenish stock, or fix author name/bio) | `write` | **100/day** (rare batch) | **Durable**; async propagation to copies (< 5 s) acceptable |

> **Workload Takeaway:** Operations #1 (180/s) and #2 (120/s) account for >75% of peak database traffic. Downstream modeling decisions prioritize making Op 1 and Op 2 single-collection, index-backed reads without runtime `$lookup` joins, while keeping Op 3 strictly atomic and durable.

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

Sample JSON documents use **MongoDB Extended JSON v2** (strictly valid RFC 8259 JSON preserving exact BSON types for `mongoimport`).

### 3.1 `books` Collection
- **Used by Step 1 Operations:** Op 1, Op 2, Op 3, Op 6, Op 7, Op 10 (~20k → 26k docs)
- **Sample file:** `data/samples/books.json`

| Field | BSON Type | Required | Allowed Values / Range |
|---|---|---:|---|
| `_id` | ObjectId | Yes | Auto-generated primary key |
| `isbn` | String | Yes | Unique ISBN-13 (`^97[89]-[0-9]{10}$`) |
| `title` | String | Yes | 1–200 chars |
| `description` | String | Yes | 10–3,000 chars |
| `genres[]` | Array\<String\> | Yes | 1–5 controlled genre tags |
| `format` | String | Yes | `paperback \| hardcover \| ebook` |
| `language` | String | Yes | ISO 639-1 code (e.g. `en`) |
| `price` | Decimal128 | Yes | `> 0.00` |
| `currency` | String | Yes | ISO 4217 code (e.g. `USD`) |
| `stockQty` | Int32 | Yes | `>= 0` |
| `pages` | Int32 | Yes | `>= 1` |
| `publisher` | String | Yes | 1–120 chars |
| `publishedDate` | Date | Yes | Valid UTC date |
| `authors[]` | Array\<Object\> | Yes | 1–4 items: `{ authorId: ObjectId, fullName: String }` |
| `ratingSummary` | Object | Yes | `{ avg: 0..5, count >= 0, sum >= 0 }` |
| `recentReviews[]` | Array\<Object\> | No | **Max 5** newest review cards (`reviewId, customerId, customerName, rating, title, body, verifiedPurchase, createdAt`) |
| `createdAt`, `updatedAt` | Date | Yes | UTC timestamps |

- **Planned Indexes (tied to Step 1):**
  - `{ _id: 1 }` (default) → **Op 1** (detail page), **Op 3** (stock decrement), **Op 7**, **Op 10**
  - `{ isbn: 1 }` (unique) → **Op 2 / Op 10** (ISBN lookup & catalog uniqueness)
  - `{ genres: 1, "ratingSummary.avg": -1, price: 1 }` → **Op 2** (genre/price filter + rating sort)
  - `{ genres: 1, publishedDate: -1 }` → **Op 2** (genre filter + newest releases sort)
  - `{ "authors.authorId": 1, publishedDate: -1 }` → **Op 6** (all books by author)
- **Growth Check (`books`):** `authors[]` (1–4) and `genres[]` (1–5) are small and naturally bounded. The only growing array is `recentReviews[]`, which is strictly capped at **5 elements** on every write via `$push: { recentReviews: { $each: [r], $sort: { createdAt: -1 }, $slice: 5 } }`; full review history lives in `reviews`. Maximum document size stays **< 10 KB** (0.06% of the 16 MB BSON limit).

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
  - `{ fullName: 1 }` → **Op 2 / Op 6** (author name search & autocomplete)
- **Growth Check (`authors`):** Contains no unbounded arrays—books are NOT embedded inside `authors`, and `genres[]` is capped at 8 tags. Document size stays consistently **< 3 KB**, far below 16 MB.
