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
