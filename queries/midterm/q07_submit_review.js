// Op 7. Can a customer who received a book leave their first verified review?
load("queries/midterm/_shared.js");
(async () => {
    show(await inTransaction(async tx => {
        const [purchase] = await tx.orders.aggregate([
            { $match: { status: "delivered" } },
            { $unwind: "$items" },
            { $sort: { _id: 1, "items.bookId": 1 } },
            { $lookup: {
                from: "reviews", let: { customer: "$customerId", book: "$items.bookId" },
                pipeline: [{ $match: { $expr: { $and: [
                    { $eq: ["$customerId", "$$customer"] },
                    { $eq: ["$bookId", "$$book"] }
                ] } } }],
                as: "existing"
            } },
            { $match: { existing: { $size: 0 } } },
            { $limit: 1 }
        ]).toArray();
        if (!purchase) throw new Error("No eligible unreviewed purchase in this dataset");
        const review = {
            _id: demoReview, customerId: purchase.customerId, bookId: purchase.items.bookId,
            verifiedPurchase: true, rating: Int32(4), helpfulVotes: Int32(0),
            title: "Useful addition to my bookshelf",
            body: "The examples were clear and helped me put the ideas into practice.",
            createdAt: new Date()
        };
        await tx.reviews.insertOne(review);
        return { review, ...(await refreshReviewSummary(tx, review.bookId)) };
    }));

})();
