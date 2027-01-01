"use strict";

const { MongoClient, ObjectId, Int32 } = require("mongodb");

async function main() {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error("Set MONGODB_URI before running the driver demo.");

    const bookId = new ObjectId("67b000020000000000000201");
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
    try {
        await client.connect();
        const books = client.db(process.env.MONGODB_DB || "pagecraft_books").collection("books");

        // Op 1: load the anchor book for the detail page.
        const book = await books.findOne({ _id: bookId }, {
            projection: { title: 1, authors: 1, ratingSummary: 1, stockQty: 1 }
        });
        if (!book) throw new Error("Anchor book missing. Import the generated dataset first.");
        console.log("Op 1 | Book detail:", JSON.stringify(book, null, 2));

        // Op 10: replenish inventory by one. This changes stock on each run.
        const updated = await books.findOneAndUpdate({ _id: bookId }, {
            $inc: { stockQty: new Int32(1) },
            $currentDate: { updatedAt: true }
        }, {
            returnDocument: "after",
            projection: { title: 1, stockQty: 1, updatedAt: 1 }
        });
        if (!updated) throw new Error("Book disappeared before the stock update.");
        console.log("Op 10 | Stock after replenishment:", JSON.stringify(updated, null, 2));
    } finally {
        await client.close();
    }
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
