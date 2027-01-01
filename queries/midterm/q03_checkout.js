// Op 3. Can the anchor customer order two copies at the stored price?
// Run on the generated dataset in Atlas or a replica set.
(async () => {
    const bookId = ObjectId("67b000020000000000000201");
    const customerId = ObjectId("67b000030000000000000301");
    const addressId = ObjectId("67b000060000000000000601");
    const orderId = ObjectId();
    const itemId = ObjectId();
    const orderNumber = "PC-" + orderId.toHexString().toUpperCase();
    const quantity = 2;
    const session = db.getSiblingDB("pagecraft_books").getMongo().startSession();

    function usdCents(price) {
      const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(price.toString());
      if (!match) throw new Error("Expected a USD price in whole cents");
      return BigInt(match[1]) * 100n + BigInt((match[2] || "").padEnd(2, "0"));
    }

    function decimalFromCents(cents) {
      const fraction = String(cents % 100n).padStart(2, "0");
      return NumberDecimal(`${cents / 100n}.${fraction}`);
    }

    try {
      await session.withTransaction(async () => {
        const store = session.getDatabase("pagecraft_books");
        const customer = await store.customers.findOne(
          { _id: customerId, "addresses.addressId": addressId },
          { addresses: { $elemMatch: { addressId } } }
        );
        if (!customer) throw new Error("Shipping address unavailable");
        const { street, city, postalCode, country } = customer.addresses[0];

        const book = await store.books.findOneAndUpdate(
          {
            _id: bookId, currency: "USD", stockQty: { $gte: NumberInt(quantity) },
            format: { $in: ["paperback", "hardcover"] }
          },
          { $inc: { stockQty: NumberInt(-quantity) }, $currentDate: { updatedAt: true } },
          { returnDocument: "before" }
        );
        if (!book) throw new Error("Book unavailable or insufficient stock");

        const createdAt = new Date();
        const subtotal = usdCents(book.price) * BigInt(quantity);
        const shippingFee = 499n;

        await store.orders.insertOne({
          _id: orderId, orderNumber, customerId,
          items: [{
            itemId, bookId, titleSnapshot: book.title, isbnSnapshot: book.isbn,
            quantity: NumberInt(quantity), unitPrice: book.price
          }],
          status: "pending",
          statusHistory: [{ status: "pending", changedAt: createdAt }],
          shippingAddressSnapshot: { street, city, postalCode, country },
          paymentMethod: "card", currency: book.currency,
          subtotal: decimalFromCents(subtotal),
          shippingFee: decimalFromCents(shippingFee),
          total: decimalFromCents(subtotal + shippingFee),
          createdAt
        });
      }, { writeConcern: { w: "majority" } });
      printjson(db.getSiblingDB("pagecraft_books").orders.findOne({ _id: orderId }));
    } finally {
      await session.endSession();
    }

})();
