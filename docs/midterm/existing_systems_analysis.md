# Midterm — Existing Systems Analysis

- **Author:** Kamza Asset
- **Team:** Kamza Asset, Madiyar Akylbek, Amir Kabdilmalik
- **Group:** SE-2532
- **Project:** PageCraft Books (Topic #1: Online Bookstore)

---

## 1. Purpose of Comparison

To validate the architectural and data-modeling choices of **PageCraft Books**, we compare our 5-collection MongoDB document model (`authors`, `books`, `customers`, `orders`, `reviews`) against two real-world online book retail platforms representing different scales and operational models:

1. **Amazon Books** — global, high-volume marketplace and multi-format book retailer.
2. **Bookshop.org** — focused online bookstore dedicated to physical books and independent booksellers.

---

## 2. System Profiles

### 2.1 Amazon Books (`amazon.com/books`)
- **Business Model:** Massive multi-vendor catalog covering physical books (`paperback`, `hardcover`), Kindle eBooks, and Audible audiobooks, with third-party marketplace sellers, dynamic pricing, and millions of customer reviews.
- **Core Capabilities:**
  - Deep catalog browsing with multi-facet filtering (genre/category, format, price range, average star rating, publication date, language).
  - Rich product detail pages displaying book metadata, author links, star-rating histogram, verified-purchase review badges, and top/most-recent reviews immediately above the fold, with pagination for thousands of remaining reviews.
  - Multi-address customer profiles, wishlists ("Lists"), and high-concurrency checkout with real-time inventory checks and immutable order receipts.
- **Architectural Characteristics:** Operates a polyglot microservices architecture combining NoSQL key-value/document stores (such as DynamoDB) for high-QPS product/cart/session reads, search engines for faceted catalog discovery, and transactional order/inventory pipelines.

### 2.2 Bookshop.org (`bookshop.org`)
- **Business Model:** Mission-driven B2C online bookstore specializing primarily in physical books shipped via centralized wholesale fulfillment (Ingram) while sharing revenue with local independent bookstores.
- **Core Capabilities:**
  - Clean physical-book catalog (ISBN-13 keyed editions, hardcover/paperback formats, publisher details, author pages, curated genre lists).
  - Customer accounts with saved shipping addresses, wishlists, order history, and tracked fulfillment statuses (`paid`, `packed`, `shipped`, `delivered`).
  - Lighter social/review footprint compared to Amazon—focusing on curated recommendations, bookstore lists, and concise book detail pages without complex third-party seller bidding.
- **Architectural Characteristics:** Closer in domain scope and catalog scale to PageCraft Books (single-fulfillment physical book inventory rather than a multi-seller bidding marketplace), traditionally built on relational/Rails-style stacks with caching layers for catalog and product detail pages.

---

## 3. Feature & Data Model Comparison

| Dimension | Amazon Books | Bookshop.org | PageCraft Books (Our MongoDB Model) |
|---|---|---|---|
| **Catalog Scope & Formats** | Physical (`paperback`, `hardcover`), eBooks (Kindle), Audiobooks, multiple third-party offers per ISBN | Primarily physical books (`paperback`, `hardcover`) with unified wholesale stock | Physical books (`paperback`, `hardcover`) with single-retailer inventory (`books.stockQty`), unique ISBN-13 (`books.isbn`), exact `Decimal128` price |
| **Book Detail Page Load (Op 1)** | Served via heavily cached/denormalized product-view services + separate review/offer widgets | Product query + joined author/edition records, typically fronted by page/fragment cache | **Single-document MongoDB read** (`db.books.findOne({ _id })`): embeds `authors[]` (Extended Reference), `ratingSummary` (Computed), and top 5 `recentReviews[]` (Subset) |
| **Catalog Filtering & Sorting (Op 2)** | Dedicated search cluster (faceted search by genre, rating, price, release date) | Database/search-index filtering by category, price, and release date | Compound & multikey indexes directly on `books` (`genres`, `currency`, `ratingSummary.avg`, `price`, `publishedDate`)—zero joins |
| **Author Profiles & Bibliography (Op 6)** | Dedicated Author Central pages with bio, books, and follow features | Dedicated author pages linking to all works by that author | Separate `authors` collection (`bio`, `country`, `birthYear`, `genres[]`, computed `bookCount`) + indexed lookup on `books.authors.authorId`; supports M:N co-authorship (1–4 authors/book) |
| **Reviews & Verified Purchases (Op 5, Op 7, Op 11)** | Separate review service; "Verified Purchase" badge tied to order delivery; helpfulness voting & full pagination | Minimal/curated review features compared to full user-review marketplaces | Dedicated `reviews` collection (unbounded history, unique `(bookId, customerId)`, `verifiedPurchase` strictly backed by `delivered` orders, `helpfulVotes`) + top 5 cached in `books.recentReviews[]` refreshed transactionally |
| **Customer Addresses & Wishlists (Op 9)** | Unlimited address book and multiple custom wishlists | Saved shipping addresses and curated/personal wishlists | Bounded arrays embedded inside `customers`: `addresses[]` (1–5 with single `isDefault: true`) and `wishlist[]` (0–50 unique book ObjectIds) |
| **Checkout & Historical Order Integrity (Op 3, Op 4, Op 8)** | Distributed checkout saga with stock reservation, immutable order line snapshots, and shipment event tracking | Centralized checkout with fixed receipt snapshots and order status tracking | Multi-document **ACID transaction** (`w: "majority"`): conditional `$gte` stock decrement + immutable `orders` document embedding `items[]` (`titleSnapshot`, `isbnSnapshot`, `unitPrice`), `shippingAddressSnapshot`, and ordered `statusHistory[]` (1–6 events) |
| **Schema & Data Integrity Enforcement** | Service-layer contracts + database constraints per microservice | Relational DDL constraints and foreign keys | Database-enforced `$jsonSchema` (`strict` / `error`) on all 5 collections + 4 unique indexes + application/transaction checks for cross-collection references |

---

## 4. Key Takeaways: Strengths & Trade-Offs of PageCraft Books

### What PageCraft Books Adopts from Existing Systems
1. **Amazon-style read optimization for high-traffic product pages:** Like Amazon's pre-materialized product views, PageCraft Books avoids assembling author names, star averages, and recent reviews on every page view by embedding bounded summaries directly inside `books`.
2. **Amazon-style verified purchase integrity:** Just as Amazon distinguishes verified buyers, PageCraft Books verifies `verifiedPurchase: true` strictly against `delivered` orders in `orders` and prevents duplicate reviews via a unique compound index on `(bookId, customerId)`.
3. **Bookshop.org-style focused physical fulfillment scope:** Limiting v1 to physical books (`paperback` / `hardcover`) with unified stock and immutable shipping address snapshots keeps checkout (`Op 3`) clean, atomic, and auditable without over-engineering multi-vendor marketplace complexity.

### Intentional Differences & Trade-Offs
- **No separate full-text search engine in Midterm scope:** Unlike Amazon's dedicated search cluster, PageCraft Books handles structured genre/price/rating/date filtering directly with MongoDB compound indexes (`Op 2`). For future free-text typo-tolerant search across titles and descriptions, MongoDB **Atlas Search** can be layered onto the exact same `books` collection without schema changes.
- **Controlled denormalization maintenance cost:** Embedding `authors[].fullName`, `ratingSummary`, and `recentReviews[]` speeds up **76.7% of peak traffic (Op 1 & Op 2)** at the cost of extra write logic during rare operations: author renames (`Op 10`), customer renames (`Op 9`), and review create/delete transactions (`Op 7`, `Op 11`).
- **Application-enforced referential integrity:** Unlike a relational Bookshop.org backend with native `FOREIGN KEY` constraints, MongoDB validates structure locally per collection via `$jsonSchema`; cross-collection references are enforced in transactional write paths and verified by our automated `data/verify_import.js` integrity suite.
