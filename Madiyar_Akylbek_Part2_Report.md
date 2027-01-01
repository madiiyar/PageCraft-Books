# Assignment 3 — Part 2: Document Data Modeling

**Author:** Madiyar Akylbek
**Team:** Kamza Asset, Madiyar Akylbek, Amir Kabdilmalik
**Group:** SE-2532
**Topic:** #1 — Online Bookstore (PageCraft Books)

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

![PageCraft Books CRD](docs/a3/crd.png)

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

## Step 3. Finalize Collections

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