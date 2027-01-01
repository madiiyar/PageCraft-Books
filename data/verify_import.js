(() => {
  const store = db.getSiblingDB("pagecraft_books");
  let passed = 0;

  function check(label, condition, detail = "") {
    if (!condition) {
      throw new Error("FAIL: " + label + (detail ? " -> " + detail : ""));
    }
    print("PASS: " + label + (detail ? " (" + detail + ")" : ""));
    passed++;
  }

  print("\n=== PAGECRAFT BOOKS — IMPORTED DATASET VERIFICATION ===\n");

  // 1. Document counts
  const counts = {
    authors: store.authors.countDocuments(),
    books: store.books.countDocuments(),
    customers: store.customers.countDocuments(),
    orders: store.orders.countDocuments(),
    reviews: store.reviews.countDocuments()
  };

  check("Authors count >= 100", counts.authors >= 100, String(counts.authors));
  check("Books count >= 500", counts.books >= 500, String(counts.books));
  check("Customers count >= 500", counts.customers >= 500, String(counts.customers));
  check("Orders count >= 1000", counts.orders >= 1000, String(counts.orders));
  check("Reviews count >= 1000", counts.reviews >= 1000, String(counts.reviews));

  // 2. Canonical sample anchor records exist (required by queries/a3/*.js)
  check("Anchor author 67b00001...0101 exists", !!store.authors.findOne({ _id: ObjectId("67b000010000000000000101") }));
  check("Anchor book 67b00002...0201 exists", !!store.books.findOne({ _id: ObjectId("67b000020000000000000201") }));
  check(
    "Anchor customer 67b00003...0301 + address 67b00006...0601 exist",
    !!store.customers.findOne({
      _id: ObjectId("67b000030000000000000301"),
      "addresses.addressId": ObjectId("67b000060000000000000601")
    })
  );
  check("Anchor order 67b00004...0401 exists", !!store.orders.findOne({ _id: ObjectId("67b000040000000000000401") }));
  check("Anchor review 67b00005...0501 exists", !!store.reviews.findOne({ _id: ObjectId("67b000050000000000000501") }));

  // 3. Strict BSON types preserved by mongoimport
  check(
    "books.price is Decimal128 everywhere",
    store.books.countDocuments({ price: { $not: { $type: "decimal" } } }) === 0
  );
  check(
    "books.ratingSummary.avg is Double everywhere",
    store.books.countDocuments({ "ratingSummary.avg": { $not: { $type: "double" } } }) === 0
  );
  check(
    "books.stockQty & pages are Int32 everywhere",
    store.books.countDocuments({
      $or: [
        { stockQty: { $not: { $type: "int" } } },
        { pages: { $not: { $type: "int" } } }
      ]
    }) === 0
  );
  check(
    "orders monetary fields are Decimal128 everywhere",
    store.orders.countDocuments({
      $or: [
        { subtotal: { $not: { $type: "decimal" } } },
        { shippingFee: { $not: { $type: "decimal" } } },
        { total: { $not: { $type: "decimal" } } }
      ]
    }) === 0
  );

  // 4. Referential integrity (zero orphan ObjectIds)
  const orphanBookAuthors = store.books.aggregate([
    { $unwind: "$authors" },
    { $lookup: { from: "authors", localField: "authors.authorId", foreignField: "_id", as: "a" } },
    { $match: { a: { $size: 0 } } },
    { $count: "n" }
  ]).toArray();
  check("Zero orphan books.authors.authorId", orphanBookAuthors.length === 0);

  const orphanOrderCustomers = store.orders.aggregate([
    { $lookup: { from: "customers", localField: "customerId", foreignField: "_id", as: "c" } },
    { $match: { c: { $size: 0 } } },
    { $count: "n" }
  ]).toArray();
  check("Zero orphan orders.customerId", orphanOrderCustomers.length === 0);

  const orphanOrderBooks = store.orders.aggregate([
    { $unwind: "$items" },
    { $lookup: { from: "books", localField: "items.bookId", foreignField: "_id", as: "b" } },
    { $match: { b: { $size: 0 } } },
    { $count: "n" }
  ]).toArray();
  check("Zero orphan orders.items.bookId", orphanOrderBooks.length === 0);

  const orphanReviews = store.reviews.aggregate([
    { $lookup: { from: "books", localField: "bookId", foreignField: "_id", as: "b" } },
    { $lookup: { from: "customers", localField: "customerId", foreignField: "_id", as: "c" } },
    { $match: { $or: [{ b: { $size: 0 } }, { c: { $size: 0 } }] } },
    { $count: "n" }
  ]).toArray();
  check("Zero orphan reviews (bookId & customerId)", orphanReviews.length === 0);

  // 5. Computed Pattern consistency: authors.bookCount
  const bookCountMismatches = store.authors.aggregate([
    { $lookup: { from: "books", localField: "_id", foreignField: "authors.authorId", as: "b" } },
    { $match: { $expr: { $ne: ["$bookCount", { $size: "$b" }] } } },
    { $count: "n" }
  ]).toArray();
  check("authors.bookCount matches actual books count", bookCountMismatches.length === 0);

  // 6. Computed Pattern consistency: books.ratingSummary
  const ratingMismatches = store.books.aggregate([
    { $lookup: { from: "reviews", localField: "_id", foreignField: "bookId", as: "revs" } },
    {
      $addFields: {
        actualCount: { $size: "$revs" },
        actualSum: { $sum: "$revs.rating" }
      }
    },
    {
      $addFields: {
        actualAvg: {
          $cond: [
            { $eq: ["$actualCount", 0] },
            0.0,
            { $round: [{ $divide: ["$actualSum", "$actualCount"] }, 2] }
          ]
        }
      }
    },
    {
      $match: {
        $expr: {
          $or: [
            { $ne: ["$ratingSummary.count", "$actualCount"] },
            { $ne: ["$ratingSummary.sum", "$actualSum"] },
            { $gt: [{ $abs: { $subtract: ["$ratingSummary.avg", "$actualAvg"] } }, 0.001] }
          ]
        }
      }
    },
    { $project: { _id: 1, title: 1, ratingSummary: 1, actualCount: 1, actualSum: 1, actualAvg: 1 } }
  ]).toArray();
  check(
    "books.ratingSummary (avg, count, sum) matches reviews",
    ratingMismatches.length === 0,
    ratingMismatches.length ? JSON.stringify(ratingMismatches.slice(0, 3)) : "0 mismatches"
  );

  // 7. Subset Pattern consistency: books.recentReviews (<= 5 & sorted desc)
  const badSubsetSize = store.books.countDocuments({
    $expr: { $gt: [{ $size: "$recentReviews" }, 5] }
  });
  check("books.recentReviews length <= 5 everywhere", badSubsetSize === 0);

  const booksWithOver5Reviews = store.books.countDocuments({ "ratingSummary.count": { $gt: 5 } });
  check("Dataset exercises Subset cap (books with >5 reviews)", booksWithOver5Reviews >= 10, `${booksWithOver5Reviews} books`);

  // 8. Customer single-default-address invariant
  const badDefaultAddr = store.customers.aggregate([
    {
      $addFields: {
        defaultCount: {
          $size: { $filter: { input: "$addresses", as: "a", cond: { $eq: ["$$a.isDefault", true] } } }
        }
      }
    },
    { $match: { defaultCount: { $ne: 1 } } },
    { $count: "n" }
  ]).toArray();
  check("Every customer has exactly 1 default shipping address", badDefaultAddr.length === 0);

  // 9. Order arithmetic & statusHistory final-state consistency
  const badOrders = store.orders.aggregate([
    {
      $addFields: {
        calcSubtotal: {
          $reduce: {
            input: "$items",
            initialValue: NumberDecimal("0.00"),
            in: { $add: ["$$value", { $multiply: ["$$this.unitPrice", "$$this.quantity"] }] }
          }
        },
        lastHistoryStatus: { $getField: { field: "status", input: { $arrayElemAt: ["$statusHistory", -1] } } }
      }
    },
    {
      $match: {
        $expr: {
          $or: [
            { $ne: ["$subtotal", "$calcSubtotal"] },
            { $ne: ["$total", { $add: ["$subtotal", "$shippingFee"] }] },
            { $ne: ["$status", "$lastHistoryStatus"] }
          ]
        }
      }
    },
    { $count: "n" }
  ]).toArray();
  check("Order subtotal, total, and statusHistory final status match everywhere", badOrders.length === 0);

  // 10. Verified purchase reviews strictly backed by delivered orders
  const badVerified = store.reviews.aggregate([
    { $match: { verifiedPurchase: true } },
    {
      $lookup: {
        from: "orders",
        let: { cid: "$customerId", bid: "$bookId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$customerId", "$$cid"] },
                  { $eq: ["$status", "delivered"] },
                  { $in: ["$$bid", "$items.bookId"] }
                ]
              }
            }
          }
        ],
        as: "deliveredOrders"
      }
    },
    { $match: { deliveredOrders: { $size: 0 } } },
    { $count: "n" }
  ]).toArray();
  check("Every verifiedPurchase review has a matching delivered order", badVerified.length === 0);

  print(`\nSUCCESS: ${passed} dataset verification checks passed (${counts.authors + counts.books + counts.customers + counts.orders + counts.reviews} total documents).\n`);
})();
