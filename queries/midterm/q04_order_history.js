// Op 4. Which of the customer's latest non-cancelled orders includes this book?
load("queries/midterm/_shared.js");
show(store.orders.find({
    customerId: anchorCustomer,
    "items.bookId": anchorBook,
    status: { $ne: "cancelled" }
}, { orderNumber: 1, createdAt: 1, items: 1, status: 1, total: 1 })
    .sort({ createdAt: -1, _id: -1 }).limit(5).toArray());
