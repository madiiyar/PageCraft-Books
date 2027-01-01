# Handoff Guide for Teammates (Part 1 → Part 2 & Part 3)

**From:** Kamza Asset (Group SE-2532, Topic #1: Online Bookstore)  
**Contents of `Kamza_Asset_Part1_SE-2532.zip`:**
- `Kamza_Asset_Part1_SE-2532.pdf` — Formatted PDF of Part 1 (Title Page + Step 1 + Step 2.1 ERD + Step 3.1–3.2 `books` & `authors`)
- `Kamza_Asset_Part1_Report.md` — Markdown source of Part 1 for easy merging into the final team report
- `docs/a3/erd.png`, `erd.svg`, `erd.drawio` — Conceptual ERD (editable in draw.io)
- `data/samples/authors.json`, `data/samples/books.json` — Valid Extended JSON v2 samples for `authors` and `books`

## Shared Reference IDs (keep consistent in Part 2 & Part 3!)

To make sure all 5 JSON files in `data/samples/` and all queries in Step 5 cross-reference cleanly:

| Collection | Sample `_id` (`$oid`) | Key Values |
|---|---|---|
| `authors` | `67b000010000000000000101` | `fullName: "Martin Kleppmann"` |
| `books` | `67b000020000000000000201` | `isbn: "978-1449373320"`, `title: "Designing Data-Intensive Applications"`, `price: 48.99` |
| `customers` *(for Madiyar)* | `67b000030000000000000301` | `fullName: "Aigerim Nurlan"` (referenced in `books.recentReviews[0]`) |
| `reviews` *(for Madiyar)* | `67b000050000000000000501` | `bookId: 67b000020000000000000201`, `customerId: 67b000030000000000000301`, `rating: 5` |

## Operation Numbers to Reference (from Step 1)
- **Op 1** (180/s read): Load book detail page (< 50 ms)
- **Op 2** (120/s read): Browse & filter catalog (< 80 ms)
- **Op 3** (5/s write): Place new order & decrement stock (durable, atomic)
- **Op 4** (35/s read): View customer order history (< 100 ms)
- **Op 5** (25/s read): Paginate all reviews for a book (< 100 ms)
- **Op 6** (20/s read): View author profile & bibliography (< 100 ms)
- **Op 7** (1/s write): Submit new book review
- **Op 8** (2/s write): Update order fulfillment status
- **Op 9** (3/s write): Manage customer addresses & wishlist
- **Op 10** (100/day write): Admin catalog maintenance (including single/batch additions)
- **Op 11** (~10/day write): Delete a review, refill cached newest five, and recalculate summary atomically
