# Midterm — CRUD Queries and Application Driver

**Project:** PageCraft Books, Online Bookstore  
**Contributor:** Amir Kabdilmalik  
**Group:** SE-2532  
**Integration branch:** `feature/midterm-queries`

## Query evidence

The team's import pipeline loaded 6,020 synthetic documents into five strictly validated collections and passed all 25 import verification checks. The queries ran in numerical order on that dataset. The full terminal outputs and PNGs rendered from excerpts of those outputs are in [results/amir/](results/amir/). Figures can be selected for the team report, with full scripts and logs available in the repository.

| Query | Workload | Business question and implementation | Observed result |
|---|---:|---|---|
| [Q01](../../queries/midterm/q01_book_detail.js) | 1 | What appears on the detail page? `findOne` with a projection on the anchor book. | Returned the book, author card, rating summary and recent reviews in one read. |
| [Q02](../../queries/midterm/q02_catalog.js) | 2 | Which available titles meet the genre and price criteria? `$in`, `$gt`, `$lte`, `$and`, `$nor`, `$not`, projection, sorted limit. | Returned five titles ordered by rating, starting with Principles of Microservice Reliability. |
| [Q03](../../queries/midterm/q03_checkout.js) | 3 | Can a customer order two copies at the stored price? Conditional `$inc` on stock and `orders.insertOne` in a transaction. | Created a pending order for two copies. USD 97.98 subtotal plus USD 4.99 shipping gave USD 102.97. Stock fell from 142 to 140. |
| [Q04](../../queries/midterm/q04_order_history.js) | 4 | Which recent orders included the book? Read the embedded `items.bookId` and exclude cancelled orders with `$ne`. | Returned the new order and the seeded delivered order. |
| [Q05](../../queries/midterm/q05_review_list.js) | 5 | Which reviews were verified or rated above three? `$or`, helpfulness sort and limit. | Returned five eligible reviews in helpfulness order. |
| [Q06](../../queries/midterm/q06_author_profile.js) | 6 | What is the author's profile and recent bibliography? `$lookup` follows `books.authors.authorId`. | Returned Martin Kleppmann and five linked titles. |
| [Q07](../../queries/midterm/q07_submit_review.js) | 7 | Can a delivered-order customer leave a first review? Identify an eligible pair, `insertOne` and rebuild book aggregates in a transaction. | Created a verified review and updated the book to count 20, sum 78 and average 3.90. |
| [Q08](../../queries/midterm/q08_mark_order_paid.js) | 8 | Can staff record payment? Guard on pending state and history size, then use `$set` and `$push`. | Moved the new order to paid and appended exactly one history event. |
| [Q09](../../queries/midterm/q09_edit_address.js) | 9 | Can a customer edit their saved default address? Match the embedded address and use positional `$set`. | The saved street became Example Street 24. The order snapshot is a separate field and the query writes only to customers. |
| [Q10](../../queries/midterm/q10_rename_author.js) | 10 | Can staff correct both the author profile and the copied book names? Transactional `updateOne` and `updateMany` with array filters. | Set the name to Martin J. Kleppmann and updated all seven matching book documents. |
| [Q11](../../queries/midterm/q11_delete_review.js) | 11 | Can a moderator remove the demo review and refresh the book? `findOneAndDelete` and recomputation in one transaction. | Deleted the Q07 review. Count returned to 19, sum to 74, and average to 3.89. The cache was refilled to five cards. |
| [Q12](../../queries/midterm/q12_add_catalog_book.js) | 10 | Can staff publish one new title? `insertOne` and update the author's computed count. | Inserted Practical Document Modeling. The author's book count became 8. |
| [Q13](../../queries/midterm/q13_add_catalog_batch.js) | 10 | Can staff publish a batch? `insertMany` and update the count in one transaction. | Inserted two books. The author's book count became 10. |

## Consistency and failure handling

Checkout takes the stored price and customer address at purchase time. Its stock check and conditional decrement prevent overselling. If the order insert fails, the transaction aborts and the stock decrement rolls back. Monetary arithmetic uses integer cents before storing Decimal128 values.

The author rename commits the profile and book cards together. If a write fails, neither update commits. Review creation and deletion update the source document, rating aggregate and bounded newest-five cache together. A review deletion refills the cache from the remaining reviews. New catalog books derive the author card from the profile and update the author's count in the same transaction.

## Application driver and reproduction

`app/index.js` uses MongoDB Node.js Driver 6.21.0. It uses `MONGODB_URI` from the environment and defaults to the team's `pagecraft_books` database. It performs the book-detail read (Op 1) and increments stock by one for a catalog replenishment (Op 10). The captured run read stock 140 and returned stock 141 after the write.

See the [root README](../../README.md) for exact run commands. Evidence was captured on a local MongoDB **7.0.24 replica set** with mongosh 2.5.6, Database Tools 100.12.2 and Node.js 24.24.0. MongoDB 8.x could not start in the evidence environment, so use the team's MongoDB 8.x replica set or Atlas for the final demonstration and rerun the same commands there. IDs of newly created documents and timestamps can vary.

## AI usage

ChatGPT drafted the query and driver code, wrote integration instructions and ran the captured tests. Before submission, each team member should review the code they will defend and document their own checks and changes in the team's AI Usage section.
