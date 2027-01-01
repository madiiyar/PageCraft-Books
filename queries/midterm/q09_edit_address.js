// Op 9. Can the customer update their default saved address without changing order snapshots?
load("queries/midterm/_shared.js");
const addressId = ObjectId("67b000060000000000000601");
const result = store.customers.findOneAndUpdate({
    _id: anchorCustomer,
    addresses: { $elemMatch: { addressId, isDefault: true } }
}, {
    $set: { "addresses.$.street": "Example Street 24" }
}, { returnDocument: "after", projection: { addresses: 1 } });
if (!result) throw new Error("Default saved address missing");
show(result);
