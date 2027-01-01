// Op 2. Show the first page of USD database books priced from $30 to $60.
db.books.find(
  {
    genres: "Databases",
    currency: "USD",
    price: { $gte: NumberDecimal("30.00"), $lte: NumberDecimal("60.00") }
  },
  { title: 1, format: 1, price: 1, currency: 1, "ratingSummary.avg": 1 }
).sort({ "ratingSummary.avg": -1, _id: 1 }).limit(10);
