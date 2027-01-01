// Op 8. Can staff record payment for a pending order without duplicating history?
load("queries/midterm/_shared.js");
const changedAt = new Date();
const order = store.orders.findOneAndUpdate({
    status: "pending",
    "statusHistory.5": { $exists: false }
}, {
    $set: { status: "paid" },
    $push: { statusHistory: { status: "paid", changedAt } }
}, {
    sort: { createdAt: -1, _id: -1 }, returnDocument: "after",
    projection: { orderNumber: 1, status: 1, statusHistory: 1 }
});
if (!order) throw new Error("No pending order can be moved to paid");
show(order);
