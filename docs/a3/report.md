# Assignment 3 — Data Modeling: How to Think in Documents

**PageCraft Books — Topic #1: Online bookstore**  
**Team:** Kamza Asset, Madiyar Akylbek, Amir Kabdilmalik  
**Group:** SE-2532  
**Repository:** https://github.com/madiiyar/PageCraft-Books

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

![Conceptual ERD](erd.png)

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

## Step 2.2. Relationship Analysis

### 1. Author — Book (M:N)

Book details frequently display author names (Op 1),
while author profiles and bibliographies are queried
separately (Op 6). Author information can change
independently of books.

Decision: Keep authors in a separate collection and
embed author IDs and names in books, limited to
1–4 authors per book.

### 2. Book — Review (1:N)

Book details frequently display the latest reviews
(Op 1), while the full review history is queried
separately (Op 5). Reviews are added independently
and can grow without limit (Op 7).

Decision: Store all reviews in a separate collection
using bookId, and embed only the five newest review
summaries in each book.

### 3. Customer — Review (1:N)

Customer names and reviews are displayed together,
but customer profiles and reviews can be accessed
separately. Customers can update their profiles
independently of their reviews.

Decision: Store customerId in each review as a
reference to the customers collection. The recent-review card in books also stores the customer display name. It is a copy of the current display name: if the customer is renamed, refresh affected cached cards; retry failed propagation.

### 4. Customer — ShippingAddress (1:N)

Shipping addresses are accessed with customer
profiles during checkout and address management
(Op 3 and Op 9). They do not require independent
queries and belong to a single customer. Saved addresses can be edited without changing historical orders; their lifetime is owned by the customer.

Decision: Embed 1–5 shipping addresses inside
each customer document.

### 5. Customer — Order (1:N)

Customers frequently view their order history (Op 4),
but orders are also queried independently for
fulfillment (Op 8). Orders have their own lifecycle
and grow throughout the customer's lifetime.

Decision: Store orders in a separate collection
with customerId as a reference.

### 6. Order — OrderItem (1:N)

Order items are normally displayed together with
the order (Op 3 and Op 4). They do not require a
separate collection for the current workload and
belong to a single order. Items are fixed at checkout rather than independently edited when the catalog changes.

Decision: Embed 1–6 order items inside each order.

### 7. Book — OrderItem (1:N)

Purchased book information is displayed in order
history (Op 4), while books are queried independently
in the catalog (Op 1 and Op 2). Book prices and
titles may change after an order is placed.

Decision: Store bookId as a reference and embed
the title, ISBN and unit price at the time of
purchase as historical snapshots.

### 8. Customer — Book Wishlist (M:N)

Customers manage saved books through their profiles
(Op 9), but books are queried independently and
their prices and stock may change frequently.

Decision: Embed an array of up to 50 unique book
ObjectIds inside each customer document, without
duplicating complete book documents.

## Step 2.3. Collection Relationship Diagram (CRD)

![PageCraft Books CRD](crd.png)

The MongoDB model consists of five collections:
books, authors, customers, orders and reviews.

Unlike the conceptual ERD, the CRD embeds shipping
addresses inside customer documents and order items
inside order documents.

Bounded arrays and historical snapshots reduce
unnecessary database lookups, while ObjectId
references preserve relationships between
independent collections.

Unbounded data, such as orders and reviews, is
stored in separate collections to prevent
uncontrolled document growth.

## Step 3. Finalize collections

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

### 3.3. Customers Collection

Used by: Op 3, Op 4, Op 7, Op 9.

Sample document: data/samples/customers.json

```json
{
  "_id": { "$oid": "67b000030000000000000301" },
  "fullName": "Aigerim Nurlan",
  "email": "aigerim.nurlan@example.com",
  "loyaltyTier": "silver",
  "addresses": [
    {
      "addressId": { "$oid": "67b000060000000000000601" },
      "label": "Home",
      "street": "Example Street 12",
      "city": "Astana",
      "postalCode": "010000",
      "country": "Kazakhstan",
      "isDefault": true
    }
  ],
  "wishlist": [
    { "$oid": "67b000020000000000000201" }
  ],
  "createdAt": { "$date": "2026-01-15T09:00:00Z" }
}
```

| Field | BSON Type | Required | Allowed Values |
|---|---|---|---|
| _id | ObjectId | Yes | Unique identifier |
| fullName | String | Yes | 2–120 characters |
| email | String | Yes | Valid, unique email, max 254 characters |
| phone | String | No | Valid international phone number |
| loyaltyTier | String | Yes | bronze, silver, gold |
| addresses | Array of objects | Yes | 1–5 addresses |
| addresses.addressId | ObjectId | Yes | Unique within customer |
| addresses.label | String | Yes | Home, Office |
| addresses.street | String | Yes | 1–200 characters |
| addresses.city | String | Yes | 1–100 characters |
| addresses.postalCode | String | Yes | 1–20 characters |
| addresses.country | String | Yes | 1–100 characters |
| addresses.isDefault | Boolean | Yes | true or false |
| wishlist | Array of ObjectIds | Yes | 0–50 unique book IDs |
| createdAt | Date | Yes | UTC timestamp |

#### Planned Indexes

- { _id: 1 } — Op 3, Op 7, Op 9: customer lookup.
- { email: 1 } (unique) — Op 9: account lookup
  and email uniqueness.

#### Growth Check

The addresses array is limited to 5 documents,
and the wishlist is limited to 50 book IDs.
Orders and reviews are stored in separate
collections. Therefore, customer documents
remain bounded and well below 16 MB.

The application ensures that exactly one saved
address is marked as default.

### 3.4. Orders Collection

Used by: Op 3, Op 4, Op 7, Op 8.

Sample document: data/samples/orders.json

```json
{
  "_id": { "$oid": "67b000040000000000000401" },
  "orderNumber": "PC-20260310-0001",
  "customerId": { "$oid": "67b000030000000000000301" },
  "items": [
    {
      "itemId": { "$oid": "67b000070000000000000701" },
      "bookId": { "$oid": "67b000020000000000000201" },
      "titleSnapshot": "Designing Data-Intensive Applications",
      "isbnSnapshot": "978-1449373320",
      "quantity": { "$numberInt": "2" },
      "unitPrice": { "$numberDecimal": "48.99" }
    }
  ],
  "status": "delivered",
  "statusHistory": [
    {
      "status": "pending",
      "changedAt": { "$date": "2026-03-10T10:00:00Z" }
    },
    {
      "status": "paid",
      "changedAt": { "$date": "2026-03-10T10:05:00Z" }
    },
    {
      "status": "packed",
      "changedAt": { "$date": "2026-03-11T08:00:00Z" }
    },
    {
      "status": "shipped",
      "changedAt": { "$date": "2026-03-12T09:00:00Z" }
    },
    {
      "status": "delivered",
      "changedAt": { "$date": "2026-03-17T14:00:00Z" }
    }
  ],
  "shippingAddressSnapshot": {
    "street": "Example Street 12",
    "city": "Astana",
    "postalCode": "010000",
    "country": "Kazakhstan"
  },
  "paymentMethod": "card",
  "currency": "USD",
  "subtotal": { "$numberDecimal": "97.98" },
  "shippingFee": { "$numberDecimal": "4.99" },
  "total": { "$numberDecimal": "102.97" },
  "createdAt": { "$date": "2026-03-10T10:00:00Z" }
}
```

| Field | BSON Type | Required | Allowed Values |
|---|---|---|---|
| _id | ObjectId | Yes | Unique identifier |
| orderNumber | String | Yes | Unique, max 40 characters |
| customerId | ObjectId | Yes | Existing customer ID |
| items | Array of objects | Yes | 1–6 items |
| items.itemId | ObjectId | Yes | Unique within order |
| items.bookId | ObjectId | Yes | Existing book ID |
| items.titleSnapshot | String | Yes | 1–200 characters |
| items.isbnSnapshot | String | Yes | ISBN-13 |
| items.quantity | Int32 | Yes | 1–20 |
| items.unitPrice | Decimal128 | Yes | Greater than 0 |
| status | String | Yes | pending, paid, packed, shipped, delivered, cancelled |
| statusHistory | Array of objects | Yes | 1–6 status events |
| statusHistory.status | String | Yes | Allowed order status |
| statusHistory.changedAt | Date | Yes | UTC timestamp |
| shippingAddressSnapshot | Object | Yes | Address at checkout |
| shippingAddressSnapshot.street | String | Yes | 1–200 characters |
| shippingAddressSnapshot.city | String | Yes | 1–100 characters |
| shippingAddressSnapshot.postalCode | String | Yes | 1–20 characters |
| shippingAddressSnapshot.country | String | Yes | 1–100 characters |
| paymentMethod | String | Yes | card, bank_transfer |
| currency | String | Yes | ISO 4217 currency code |
| subtotal | Decimal128 | Yes | Greater than 0 |
| shippingFee | Decimal128 | Yes | Greater than or equal to 0 |
| total | Decimal128 | Yes | subtotal + shippingFee |
| createdAt | Date | Yes | UTC timestamp |

#### Planned Indexes

- { _id: 1 } — Op 8: locate an individual order.
- { orderNumber: 1 } (unique) — Op 4, Op 8:
  locate orders by their order number.
- { customerId: 1, createdAt: -1 } — Op 4:
  customer order history, newest first.
- { status: 1, createdAt: 1 } — Op 8:
  fulfillment queue.
- { customerId: 1, status: 1, "items.bookId": 1 }
  — Op 7: verify a customer's purchase.

#### Growth Check

An order contains a maximum of 6 distinct book
items, with a quantity of 1–20 units per item.
The status history is limited to 6 events.

The application prevents repeated or invalid status
transitions and ensures that the current status
matches the final event in statusHistory.

Book prices, titles and shipping addresses are
stored as historical snapshots. Order documents
remain bounded and well below 16 MB.

During checkout, order creation and inventory
decrement must execute within a transaction.
The application also verifies all references
and monetary calculations.

### 3.5. Reviews Collection

Used by: Op 5, Op 7, Op 11 (Op 1 reads the derived subset in books).

Sample document: data/samples/reviews.json

```json
{
  "_id": { "$oid": "67b000050000000000000501" },
  "bookId": { "$oid": "67b000020000000000000201" },
  "customerId": { "$oid": "67b000030000000000000301" },
  "rating": { "$numberInt": "5" },
  "title": "Essential reference for backend engineers",
  "body": "The chapters on replication, partitioning, and consensus explain complex trade-offs with rare clarity. Worth reading cover to cover.",
  "verifiedPurchase": true,
  "helpfulVotes": { "$numberInt": "0" },
  "createdAt": { "$date": "2026-03-18T14:22:10Z" }
}
```

| Field | BSON Type | Required | Allowed Values |
|---|---|---|---|
| _id | ObjectId | Yes | Unique identifier |
| bookId | ObjectId | Yes | Existing book ID |
| customerId | ObjectId | Yes | Existing customer ID |
| rating | Int32 | Yes | 1–5 |
| title | String | Yes | 1–120 characters |
| body | String | Yes | 10–2000 characters |
| verifiedPurchase | Boolean | Yes | true or false |
| helpfulVotes | Int32 | Yes | Greater than or equal to 0 |
| createdAt | Date | Yes | UTC timestamp |

#### Planned Indexes

- { _id: 1 } — Op 7, Op 11: locate an individual review.
- { bookId: 1, createdAt: -1, _id: -1 } — Op 5, Op 7, Op 11:
  newest reviews for a book.
- { bookId: 1, helpfulVotes: -1, createdAt: -1 }
  — Op 5: sort reviews by helpfulness.
- { bookId: 1, customerId: 1 } (unique) — Op 7:
  prevent duplicate reviews by the same customer
  for the same book.

#### Growth Check

The reviews collection may grow indefinitely,
but individual review documents have bounded
text fields and contain no growing arrays.

Full review history remains in the reviews
collection, while only the 5 newest review
summaries are embedded in each book.

The application verifies a delivered purchase
before permitting a verified customer review.
When a review is added or deleted (Op 7 / Op 11),
the book's ratingSummary and recentReviews
are refreshed in the same transaction. For a
refill, use the remaining reviews sorted by
createdAt and _id descending.

## Step 4. Apply Design Patterns

The following before-and-after examples are document excerpts. IDs use Extended JSON.

### 4.1 Extended Reference — Author Names on a Book

**Before:** the book holds author IDs and Op 1 reads author names separately.

```json
{
  "authorIds": [{ "$oid": "67b000010000000000000101" }]
}
```

**After:** the book holds bounded author cards with references to the full profiles.

```json
{
  "authors": [{
    "authorId": { "$oid": "67b000010000000000000101" },
    "fullName": "Martin Kleppmann"
  }]
}
```

Op 1 shows author names with the book in a single read. Op 6 can still retrieve the full author profile and find books by `authors.authorId`. The cost is repeating a display name across books. The `authors` collection owns the current name. A rename in Op 10 propagates to those copies, and a failed batch needs a retry. The book holds one to four author cards.

### 4.2 Subset — Latest Five Reviews

**Before:** the book and its reviews are separate. The detail page reads the book, then reads and sorts its reviews.

```json
{ "_id": { "$oid": "67b000020000000000000201" },
  "title": "Designing Data-Intensive Applications" }
```

**After:** the book also embeds the newest five review cards, or all available cards when there are fewer than five.

```json
{
  "title": "Designing Data-Intensive Applications",
  "recentReviews": [{
    "reviewId": { "$oid": "67b000050000000000000501" },
    "customerId": { "$oid": "67b000030000000000000301" },
    "customerName": "Aigerim Nurlan",
    "rating": 5,
    "title": "Essential reference for backend engineers",
    "body": "The chapters on replication, partitioning, and consensus explain complex trade-offs with rare clarity. Worth reading cover to cover.",
    "verifiedPurchase": true,
    "createdAt": { "$date": "2026-03-18T14:22:10Z" }
  }]
}
```

Op 1 reads the cards with the book. Op 5 paginates the full `reviews` collection, which can grow independently. The cache duplicates review fields and adds work to review writes. When a review is deleted (Op 11), query the remaining reviews ordered by `createdAt` and `_id` descending and refill up to five cards. A transaction updates the review and its affected book together. Separate customer references preserve identity. When refreshing cards, retrieve their current customer names; if a customer is renamed, refresh affected cached cards and retry failed propagation.

### 4.3 Computed — Book Rating and Author Book Count

**Before:** there is one review rated 5 and one book linked to the author. An average or count is calculated from source documents each time.

```json
{ "bookId": { "$oid": "67b000020000000000000201" }, "rating": 5 }
```

**After:** the book and author store the derived values used by reads.

```json
{ "ratingSummary": { "avg": 5.0, "count": 1, "sum": 5 } }
```

```json
{ "bookCount": 1 }
```

Op 1 reads the average and total review count, Op 2 sorts by the stored average, and Op 6 reads the author's book count. The rating summary covers every review, including reviews outside the newest-five subset. After a review write, recalculate the affected book's sum, count and average from its reviews in the same transaction as the subset refresh. When the last review is deleted, use zero for all three values. When a book or its author links change, update the affected authors' counts. During Midterm data generation, derive both sets of values from the generated source records. The cost is additional work on writes and the possibility of stale values if a write path skips the refresh.

## Step 5. Evaluate the Model

### Op 1 — Load the Book Detail Page

Projection includes the author card, rating summary and newest review cards. With the supplied samples, expect Martin Kleppmann, one review and an average of 5.0.


```javascript
// Op 1. Show the sample book's detail page in one read.
db.books.findOne(
  { _id: ObjectId("67b000020000000000000201") },
  {
    title: 1, isbn: 1, description: 1, genres: 1, format: 1,
    language: 1, pages: 1, publisher: 1, publishedDate: 1,
    price: 1, currency: 1, stockQty: 1, authors: 1,
    ratingSummary: 1, recentReviews: 1
  }
);
```

### Op 2 — Browse and Filter the Catalog

Filter by genre, currency and Decimal128 price. Sort by average rating and use the unique ID to break ties. The first page includes the sample database book at USD 48.99. The query is compatible with the model. The proposed catalog index begins with genre and currency followed by rating and the stable _id tie-breaker; price is filtered as part of the scan. Verify the final compound index and sort behavior with execution statistics during implementation.


```javascript
// Op 2. Show the first page of USD database books priced from $30 to $60.
db.books.find(
  {
    genres: "Databases",
    currency: "USD",
    price: { $gte: NumberDecimal("30.00"), $lte: NumberDecimal("60.00") }
  },
  { title: 1, format: 1, price: 1, currency: 1, "ratingSummary.avg": 1 }
).sort({ "ratingSummary.avg": -1, _id: 1 }).limit(10);
```

### Op 3 — Place an Order and Decrement Inventory

The one-line checkout uses IDs from the samples and takes its title, ISBN, unit price and shipping address snapshots from the stored data. Expected result after one successful run on fresh samples: stock 142 → 140 and a new pending order with subtotal USD 97.98 and total USD 102.97. The conditional stock update prevents overselling. Any failed stock check or order insert aborts the transaction, so it cannot leave a stock decrement by itself. The transaction requires Atlas or a replica set.


```javascript
// Op 3. Place a one-line order for two units and decrement stock atomically.
// Run against a replica set or Atlas, with the supplied samples loaded.
const bookId = ObjectId("67b000020000000000000201");
const customerId = ObjectId("67b000030000000000000301");
const addressId = ObjectId("67b000060000000000000601");
const orderId = ObjectId();
const itemId = ObjectId();
const orderNumber = "PC-" + orderId.toHexString().toUpperCase();
const quantity = 2;
const session = db.getMongo().startSession();

function usdCents(price) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(price.toString());
  if (!match) throw new Error("Expected a USD price in whole cents");
  return BigInt(match[1]) * 100n + BigInt((match[2] || "").padEnd(2, "0"));
}

function decimalFromCents(cents) {
  const fraction = String(cents % 100n).padStart(2, "0");
  return NumberDecimal(`${cents / 100n}.${fraction}`);
}

try {
  await session.withTransaction(async () => {
    const store = session.getDatabase(db.getName());
    const customer = await store.customers.findOne(
      { _id: customerId, "addresses.addressId": addressId },
      { addresses: { $elemMatch: { addressId } } }
    );
    if (!customer) throw new Error("Shipping address unavailable");
    const { street, city, postalCode, country } = customer.addresses[0];

    const book = await store.books.findOneAndUpdate(
      {
        _id: bookId, currency: "USD", stockQty: { $gte: NumberInt(quantity) },
        format: { $in: ["paperback", "hardcover"] }
      },
      { $inc: { stockQty: NumberInt(-quantity) }, $currentDate: { updatedAt: true } },
      { returnDocument: "before" }
    );
    if (!book) throw new Error("Book unavailable or insufficient stock");

    const createdAt = new Date();
    const subtotal = usdCents(book.price) * BigInt(quantity);
    const shippingFee = 499n;

    await store.orders.insertOne({
      _id: orderId, orderNumber, customerId,
      items: [{
        itemId, bookId, titleSnapshot: book.title, isbnSnapshot: book.isbn,
        quantity: NumberInt(quantity), unitPrice: book.price
      }],
      status: "pending",
      statusHistory: [{ status: "pending", changedAt: createdAt }],
      shippingAddressSnapshot: { street, city, postalCode, country },
      paymentMethod: "card", currency: book.currency,
      subtotal: decimalFromCents(subtotal),
      shippingFee: decimalFromCents(shippingFee),
      total: decimalFromCents(subtotal + shippingFee),
      createdAt
    });
  }, { writeConcern: { w: "majority" } });
  print("Created order " + orderNumber);
} finally {
  await session.endSession();
}
```

### Relational Comparison and Choice of Approach

A normalized relational design would use core tables for books, authors, customers, orders and reviews, a book-author join table, separate tables for saved addresses and order items, and foreign keys to protect references. A detail-page query would join book and author records and retrieve the latest reviews and rating aggregates, unless the relational system also maintained cached summaries. Checkout could use a relational transaction with a conditional inventory update and separate order-line inserts.

Our CRD turns those same five core entities into collections. A book stores a few author cards and recent review cards. A customer stores a small address list and wishlist. An order stores its line items and address snapshot at the time of purchase. Embedding the order lines gives one order document to read or update. Separating independent author profiles and growing histories keeps individual documents bounded. The detail page and the catalog query operate on the books collection, and checkout still needs a transaction for the inventory and order writes.

Our approach is **a bit of both**. We duplicate the specific fields needed by the busiest reads and keep source records in their own collections. This makes detail and catalog reads simple and preserves historical order values. We accept extra update work for copied names and review summaries. MongoDB does not enforce foreign keys between these collections, so checkout and other application writes must verify references, and the Midterm data loader should check for orphans.

## AI usage

ChatGPT was used as an assistant for brainstorming and explaining MongoDB concepts, suggesting model decisions, drafting and reviewing example documents and queries, and formatting the reports and diagrams. The team selected the bookstore topic, allocated the work, coordinated the files, and revised the workload and sample documents. Madiyar worked with the JSON and diagram files in VS Code and draw.io, created the team repository, committed Parts 1–2, and pulled Amir’s contributions. The revised documents and query syntax were checked with AI assistance; no live MongoDB execution is claimed. All three members are responsible for understanding and defending the final decisions.
