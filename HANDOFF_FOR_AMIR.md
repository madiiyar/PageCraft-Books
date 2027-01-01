# Handoff — Part 2 to Part 3

Author: Madiyar Akylbek
Group: SE-2532
Project: PageCraft Books

## Completed

- Step 2.2: All eight relationship decisions.
- Step 2.3: MongoDB CRD.
- Step 3: Customers, orders and reviews schemas.

## Shared Sample IDs

- Author: 67b000010000000000000101
- Book: 67b000020000000000000201
- Customer: 67b000030000000000000301
- Order: 67b000040000000000000401
- Review: 67b000050000000000000501

## Sample Data Corrections

The sample book contains one review:
ratingSummary.avg = 5.0
ratingSummary.count = 1
ratingSummary.sum = 5

The author's bookCount is 1.

These values must be recalculated when generating
the larger midterm dataset.

## Recommended Design Patterns

1. Extended Reference — books.authors
2. Subset — books.recentReviews
3. Computed — books.ratingSummary and authors.bookCount

## Top Three Operations for Step 5

1. Load a book detail page.
2. Browse and filter the catalogue.
3. Place an order and decrement inventory atomically.

Use the exact field names and BSON types from
the five sample JSON files.

Checkout must use a transaction in the midterm.

## Important Limits

- Authors per book: 1–4
- Recent reviews per book: maximum 5
- Customer addresses: 1–5
- Wishlist: maximum 50 book IDs
- Order items: 1–6
- Quantity per item: 1–20
- Order status history: maximum 6

## Final A3 reconciliation
Op 10 includes catalog additions. Op 11 deletes a review and atomically refreshes the book summary and newest-five subset. The consolidated report in docs/a3 is authoritative.
