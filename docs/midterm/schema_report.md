# Midterm — Schema Design and Validation

Author: Madiyar Akylbek
Group: SE-2532
Project: PageCraft Books

## 1. Final Collection Relationship Diagram

![Final CRD](final_crd.png)

The five-collection structure designed in Assignment 3
was implemented without structural changes.

All embedded documents, ObjectId references, bounded
arrays and design patterns were preserved.

The Midterm implementation introduces executable
schema validators and unique integrity indexes.

## 2. Schema Validation

MongoDB Atlas 8.0.40 was used to implement five
collections with $jsonSchema validation.

Every collection uses:

- validationLevel: "strict"
- validationAction: "error"

| Collection | Main validation rules |
|---|---|
| authors | Required fields, birth year, non-negative book count and maximum 8 genre tags |
| books | Decimal128 prices, non-negative stock, 1–4 authors, maximum 5 recent reviews and rating limits |
| customers | Email format, loyalty tier, 1–5 addresses and maximum 50 unique wishlist IDs |
| orders | 1–6 items, quantity limits, valid statuses, shipping address and monetary fields |
| reviews | Rating from 1 to 5, required references, Boolean verification and non-negative helpful votes |

The implementation is available in
schema/create_collections.js.

## 3. Unique Integrity Indexes

Four unique indexes enforce business-level uniqueness:

- books.isbn
- customers.email
- orders.orderNumber
- reviews: bookId + customerId

These indexes prevent duplicate catalog entries,
customer emails, order numbers and repeated reviews
by the same customer for the same book.

## 4. Validation Testing

A total of 38 automated tests were executed successfully
against the MongoDB Atlas database.

The tests cover:

- Valid documents
- Missing required fields
- Incorrect BSON types
- Invalid numeric values
- Invalid nested documents
- Array size restrictions
- Duplicate values
- Invalid updates

All temporary test documents were removed after testing.

Error 121 confirms that invalid documents are rejected.

Error 11000 confirms that unique indexes prevent duplicates.

The test script is available in schema/test_validation.js.

## 5. Test Evidence

![Collection setup](results/schema_config.PNG)

![Validation configuration](results/schema_setup.PNG)

![38 successful tests](results/schema_tests.PNG)

## 6. Validation Limitations

JSON Schema validates document structure and local values.
Cross-collection references, exact monetary totals,
status transitions and consistency of computed fields
must be verified by the data generation and application layers.

### Rejected Document Example

The following insertion was rejected by MongoDB because
the fullName field violates the minimum length requirement
of 2 characters.

![Rejected document](results/invalid_insert.PNG)