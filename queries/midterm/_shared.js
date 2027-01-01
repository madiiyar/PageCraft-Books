// Loaded from the repository root by the Midterm write scripts.
const store = db.getSiblingDB("pagecraft_books");
const anchorBook = ObjectId("67b000020000000000000201");
const anchorAuthor = ObjectId("67b000010000000000000101");
const anchorCustomer = ObjectId("67b000030000000000000301");
const demoReview = ObjectId("67b00005ffffffffffffff01");

async function inTransaction(operation) {
    const session = store.getMongo().startSession();
    try {
        return await session.withTransaction(
            () => operation(session.getDatabase(store.getName())),
            { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }
        );
    } finally {
        await session.endSession();
    }
}

async function refreshReviewSummary(tx, bookId) {
    const [summary] = await tx.reviews.aggregate([
        { $match: { bookId } },
        { $group: { _id: null, count: { $sum: 1 }, sum: { $sum: "$rating" },
            avg: { $avg: "$rating" } } },
        { $project: { count: 1, sum: 1, avg: { $round: ["$avg", 2] } } }
    ]).toArray();
    const recentReviews = await tx.reviews.aggregate([
        { $match: { bookId } },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: 5 },
        { $lookup: { from: "customers", localField: "customerId",
            foreignField: "_id", as: "customer" } },
        { $project: { _id: 0, reviewId: "$_id", customerId: 1,
            customerName: { $first: "$customer.fullName" },
            rating: 1, title: 1, body: 1, verifiedPurchase: 1, createdAt: 1 } }
    ]).toArray();

    const ratingSummary = {
        avg: Double(summary?.avg ?? 0),
        count: Int32(summary?.count ?? 0),
        sum: Int32(summary?.sum ?? 0)
    };
    const result = await tx.books.updateOne({ _id: bookId }, {
        $set: { recentReviews, ratingSummary },
        $currentDate: { updatedAt: true }
    });
    if (result.matchedCount !== 1) throw new Error("Review book does not exist");
    return { ratingSummary, recentReviewIds: recentReviews.map(card => card.reviewId) };
}

function show(result) {
    print(EJSON.stringify(result, null, 2, { relaxed: false }));
}

async function addCatalogBooks(tx, entries, bulk) {
    const author = await tx.authors.findOne({ _id: anchorAuthor });
    if (!author) throw new Error("Catalog author missing");
    const now = new Date();
    const books = entries.map(({ isbn, title }) => ({
        _id: ObjectId(), isbn, title,
        description: "A practical introduction with examples for independent study.",
        genres: ["Databases"], format: "paperback", language: "en",
        price: Decimal128("29.95"), currency: "USD", stockQty: Int32(24),
        pages: Int32(220), publisher: "PageCraft Press", publishedDate: now,
        authors: [{ authorId: author._id, fullName: author.fullName }],
        ratingSummary: { avg: Double(0), count: Int32(0), sum: Int32(0) },
        recentReviews: [], createdAt: now, updatedAt: now
    }));

    // Write the author in this transaction, also serializing against Q10's rename.
    const count = await tx.books.countDocuments({ "authors.authorId": author._id });
    await tx.authors.updateOne({ _id: author._id }, {
        $set: { bookCount: Int32(count + books.length) }
    });
    if (bulk) {
        await tx.books.insertMany(books);
    } else {
        await tx.books.insertOne(books[0]);
    }
    return { inserted: books.map(({ _id, isbn, title }) => ({ _id, isbn, title })),
        authorBookCount: count + books.length };
}
