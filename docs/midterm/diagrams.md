# Midterm — System Diagrams (Use Case & Operation 1 Sequence)

- **Author:** Kamza Asset
- **Team:** Kamza Asset, Madiyar Akylbek, Amir Kabdilmalik
- **Group:** SE-2532
- **Project:** PageCraft Books (Topic #1: Online Bookstore)

---

## 1. UML Use Case Diagram

- **Rendered image:** [use_case_diagram.png](use_case_diagram.png)
- **Editable source:** [use_case_diagram.drawio](use_case_diagram.drawio)

![PageCraft Books Use Case Diagram](use_case_diagram.png)

### Actors & Traceability to Assignment 3 Operations

The diagram maps all **11 ranked operations** from Assignment 3 (`docs/a3/report.md`, Step 1.3) to five system actors:

| Actor | Role | Mapped Operations |
|---|---|---|
| **Guest / Reader** | Unauthenticated storefront visitor | **Op 1** (View Book Detail Page), **Op 2** (Browse & Filter Catalog), **Op 5** (Paginate All Book Reviews — `«extend»` from Op 1 when `ratingSummary.count > 5`), **Op 6** (View Author Profile & Bibliography) |
| **Registered Customer** *(inherits Guest / Reader)* | Authenticated buyer (~80k → 130k accounts) | Inherits Op 1, 2, 5, 6 + **Op 3** (Place Order & Decrement Stock — ACID transaction), **Op 4** (View Order History), **Op 7** (Submit Book Review — ACID transaction), **Op 9** (Manage Addresses, Wishlist & Display Name), **Op 11** (Delete Own Review — ACID transaction) |
| **Fulfillment Staff** | Warehouse & shipping operators | **Op 8** (Update Order Fulfillment Status & append `statusHistory[]`) |
| **Catalog Admin** | Merchandising & catalog managers | **Op 10** (Admin Catalog Maintenance — single/batch books, pricing, stock, author bio/name propagation) |
| **Content Moderator** | Trust & safety review moderators | **Op 11** (Delete Review, refill `recentReviews[]` top 5, and recalculate `ratingSummary` atomically) |

---

## 2. UML Sequence Diagram — Operation 1 (Book Detail Page)

- **Rendered image:** [sequence_diagram_op1.png](sequence_diagram_op1.png)
- **Editable source:** [sequence_diagram_op1.drawio](sequence_diagram_op1.drawio)

![Operation 1 Sequence Diagram](sequence_diagram_op1.png)

### MongoDB Calls Shown in Operation 1

Operation 1 is the single highest-frequency endpoint in PageCraft Books (**180 req/s peak**, `< 50 ms` SLA). The sequence diagram explicitly shows every database interaction:

1. **Primary Page Load — Exactly 1 MongoDB Read (`books` collection):**
   ```javascript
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
   - **Index:** Uses the default primary key index `{ _id: 1 }` (`IDHACK` / single B-Tree lookup).
   - **Why zero joins are needed:** Three Assignment 3 patterns embedded directly inside `books` satisfy the entire Book Detail UI in one ~3.5 KB document read:
     - **Extended Reference:** `authors[]` (1–4 items with `authorId` and `fullName`) avoids querying `authors`.
     - **Computed Pattern:** `ratingSummary: { avg, count, sum }` avoids running `$avg` / `$count` over `reviews`.
     - **Subset Pattern:** `recentReviews[]` (capped at 0–5 newest review cards) avoids querying and sorting `reviews` on initial load.
   - **Error path (`alt` frame):** If `findOne` returns `null`, the API responds with `404 Not Found` without issuing any further database calls.

2. **Optional On-Demand Expansion (`opt` frame → Operation 5, `reviews` collection):**
   - Only when the reader explicitly clicks **"Show All Reviews"** (for books with `ratingSummary.count > 5`) does the API query the `reviews` collection:
     ```javascript
     db.reviews
       .find({ bookId: ObjectId("67b000020000000000000201") })
       .sort({ createdAt: -1, _id: -1 })
       .skip(0)
       .limit(20);
     ```
   - Backed by the compound index `{ bookId: 1, createdAt: -1, _id: -1 }` (`< 100 ms` SLA), keeping `books` bounded even for bestsellers with 2,000+ reviews.
