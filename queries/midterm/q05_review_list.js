// Op 5. Which reviews of the anchor book are verified or highly rated?
load("queries/midterm/_shared.js");
show(store.reviews.find({
    bookId: anchorBook,
    $or: [{ verifiedPurchase: true }, { rating: { $gt: Int32(3) } }]
}, { title: 1, rating: 1, verifiedPurchase: 1, helpfulVotes: 1, createdAt: 1 })
    .sort({ helpfulVotes: -1, createdAt: -1, _id: -1 }).limit(5).toArray());
