// Op 2. Which available USD books in two genres cost over $20 and at most $70?
load("queries/midterm/_shared.js");
show(store.books.find({
    $and: [
        { genres: { $in: ["Databases", "Software Engineering"] } },
        { currency: "USD", price: { $gt: Decimal128("20.00"), $lte: Decimal128("70.00") } },
        { stockQty: { $gt: Int32(0) } },
        { $nor: [{ title: /^Preview:/ }] },
        { publisher: { $not: /^Internal / } }
    ]
}, { title: 1, format: 1, price: 1, "ratingSummary.avg": 1 })
    .sort({ "ratingSummary.avg": -1, _id: 1 }).limit(5).toArray());
