// Op 1. What information appears on the anchor book's detail page?
load("queries/midterm/_shared.js");
const book = store.books.findOne({ _id: anchorBook }, {
    title: 1, isbn: 1, description: 1, genres: 1, format: 1, stockQty: 1,
    authors: 1, ratingSummary: 1, recentReviews: 1, price: 1, currency: 1
});
if (!book) throw new Error("Anchor book missing. Import the dataset first.");
show(book);
