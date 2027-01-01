# Assignment 3 — PageCraft Books
## Part 3. Design Patterns and Model Evaluation

**Author of Part 3:** Amir Kabdilmalik  
**Team:** Kamza Asset, Madiyar Akylbek, Amir Kabdilmalik  
**Group:** SE-2532  
**Topic:** #1 — Online bookstore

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

