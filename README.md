# PageCraft Books
Advanced Databases (NoSQL) — SE-2532, Topic #1: Online bookstore.

## Team
- Kamza Asset — Step 1 (workload), Step 2.1 (ERD), `books` & `authors` schemas
- Madiyar Akylbek — Step 2.2–2.3 (relationship analysis, CRD), `customers`, `orders` & `reviews` schemas
- Amir Kabdilmalik — Step 4 (design patterns), Step 5 (queries & evaluation)

## Assignment 3 — document data model
The design covers a physical-book catalog, customers, orders, and verified reviews.
- [Consolidated report (PDF)](docs/a3/A3_Kamza_Asset_Akylbek_Madiyar_Kabdilmalik_Amir_SE-2532.pdf)
- [Editable report](docs/a3/report.md)
- [Conceptual ERD](docs/a3/erd.png) ([draw.io source](docs/a3/erd.drawio))
- [MongoDB CRD](docs/a3/crd.png) ([draw.io source](docs/a3/crd.drawio))
- [Five Extended JSON samples](data/samples/)
- [Top three example operations](queries/a3/)

The five collections are books, authors, customers, orders, and reviews. Bounded embedded author/review cards, addresses and order items support high-priority reads; independent histories use ObjectId references. Order prices and addresses are historical snapshots. Review aggregates and the latest-five cache must be refreshed on review writes.

## Status
Assignment 3 defines the schema and workload. The individual Part 1–3 reports are working drafts; the consolidated report is authoritative. Queries are examples for mongosh; checkout requires a replica set or Atlas and the sample records. The queries have been syntax-checked, not executed against a live database. Midterm will add executable validators, reproducible seed/import scripts, query results, a driver application, and rebuild instructions.
