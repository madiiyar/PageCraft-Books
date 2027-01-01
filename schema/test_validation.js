(() => {
    const store = db.getSiblingDB("pagecraft_books");
    let passed = 0;

    function checkResult(label, error, expectedCode) {
        if (expectedCode === null && !error) {
            print("PASS: " + label + " - accepted");
        } else if (error && error.code === expectedCode) {
            print("PASS: " + label + " - rejected (Error " + error.code + ")");
            print("      " + error.message);
        } else {
            throw new Error(
                "FAIL: " + label + " - " +
                (error ? error.message : "invalid write was accepted")
            );
        }

        passed++;
    }

    function testInsert(name, label, document, expectedCode = null) {
        const collection = store.getCollection(name);
        const doc = { ...document, _id: ObjectId() };

        let error = null;
        let inserted = false;

        try {
            collection.insertOne(doc);
            inserted = true;
        } catch (e) {
            error = e;
        }

        try {
            checkResult(label, error, expectedCode);
        } finally {
            if (inserted) {
                collection.deleteOne({ _id: doc._id });
            }
        }
    }

    function testDuplicate(name, label, document) {
        const collection = store.getCollection(name);
        const first = { ...document, _id: ObjectId() };
        const second = { ...document, _id: ObjectId() };

        try {
            collection.insertOne(first);

            let error = null;

            try {
                collection.insertOne(second);
            } catch (e) {
                error = e;
            }

            checkResult(label, error, 11000);
        } finally {
            collection.deleteMany({
                _id: { $in: [first._id, second._id] }
            });
        }
    }

    function testInvalidUpdate(name, label, document, update) {
        const collection = store.getCollection(name);
        const doc = { ...document, _id: ObjectId() };

        try {
            collection.insertOne(doc);

            let error = null;

            try {
                collection.updateOne({ _id: doc._id }, update);
            } catch (e) {
                error = e;
            }

            checkResult(label, error, 121);
        } finally {
            collection.deleteOne({ _id: doc._id });
        }
    }

    const INVALID = 121;
    const now = new Date();

    const authorId = ObjectId();
    const bookId = ObjectId();
    const customerId = ObjectId();
    const suffix = ObjectId().toHexString();

    function unusedTestIsbn() {
        for (let i = 0; i < 100; i++) {
            const body = "978" +
                String(Math.floor(Math.random() * 1000000000))
                    .padStart(9, "0");

            const checksum = [...body].reduce(
                (sum, ch, j) =>
                    sum + Number(ch) * (j % 2 === 0 ? 1 : 3),
                0
            );

            const value =
                body.slice(0, 3) + "-" +
                body.slice(3) +
                ((10 - checksum % 10) % 10);

            if (!store.books.findOne({ isbn: value })) {
                return value;
            }
        }

        throw new Error("Could not allocate test ISBN");
    }

    // TEST DOCUMENTS

    const author = {
        fullName: "Validation Test Author",
        bio: "Synthetic author for validation testing.",
        country: "Kazakhstan",
        birthYear: NumberInt(1985),
        genres: ["Databases"],
        website: "https://example.com",
        bookCount: NumberInt(0),
        createdAt: now
    };

    const reviewCard = {
        reviewId: ObjectId(),
        customerId,
        customerName: "Validation Test Customer",
        rating: NumberInt(5),
        title: "Useful reference",
        body: "A synthetic review for schema validation.",
        verifiedPurchase: true,
        createdAt: now
    };

    const book = {
        isbn: unusedTestIsbn(),
        title: "Validation Test Book",
        description: "A synthetic book for schema validation.",
        genres: ["Databases"],
        format: "paperback",
        language: "en",
        price: NumberDecimal("48.99"),
        currency: "USD",
        stockQty: NumberInt(142),
        pages: NumberInt(300),
        publisher: "Test Press",
        publishedDate: new Date("2024-01-01T00:00:00Z"),

        authors: [{
            authorId,
            fullName: author.fullName
        }],

        ratingSummary: {
            avg: Double(5),
            count: NumberInt(1),
            sum: NumberInt(5)
        },

        recentReviews: [reviewCard],
        createdAt: now,
        updatedAt: now
    };

    const address = {
        addressId: ObjectId(),
        label: "Home",
        street: "Example Street 12",
        city: "Astana",
        postalCode: "010000",
        country: "Kazakhstan",
        isDefault: true
    };

    const customer = {
        fullName: "Validation Test Customer",
        email: "schema-test-" + suffix + "@example.com",
        phone: "+77001234567",
        loyaltyTier: "silver",
        addresses: [address],
        wishlist: [bookId],
        createdAt: now
    };

    const item = {
        itemId: ObjectId(),
        bookId,
        titleSnapshot: book.title,
        isbnSnapshot: book.isbn,
        quantity: NumberInt(2),
        unitPrice: NumberDecimal("48.99")
    };

    const order = {
        orderNumber: "PC-TEST-" + suffix,
        customerId,
        items: [item],
        status: "pending",

        statusHistory: [{
            status: "pending",
            changedAt: now
        }],

        shippingAddressSnapshot: {
            street: address.street,
            city: address.city,
            postalCode: address.postalCode,
            country: address.country
        },

        paymentMethod: "card",
        currency: "USD",
        subtotal: NumberDecimal("97.98"),
        shippingFee: NumberDecimal("4.99"),
        total: NumberDecimal("102.97"),
        createdAt: now
    };

    const review = {
        bookId,
        customerId,
        rating: NumberInt(5),
        title: "Useful reference",
        body: "A synthetic review for schema validation.",
        verifiedPurchase: true,
        helpfulVotes: NumberInt(0),
        createdAt: now
    };

    // 1. AUTHOR TESTS

    print("\n=== AUTHORS ===");

    testInsert("authors", "Valid author", author);

    testInsert("authors", "Name too short", {
        ...author,
        fullName: "A"
    }, INVALID);

    testInsert("authors", "Negative bookCount", {
        ...author,
        bookCount: NumberInt(-1)
    }, INVALID);

    testInsert("authors", "Wrong birthYear type", {
        ...author,
        birthYear: "1985"
    }, INVALID);

    const { fullName, ...missingName } = author;

    testInsert(
        "authors",
        "Missing required fullName",
        missingName,
        INVALID
    );

    // 2. BOOK TESTS

    print("\n=== BOOKS ===");

    testInsert("books", "Valid book", book);

    testInsert("books", "Price must be Decimal128", {
        ...book,
        price: "48.99"
    }, INVALID);

    testInsert("books", "Price must be positive", {
        ...book,
        price: NumberDecimal("0.00")
    }, INVALID);

    testInsert("books", "Negative stock", {
        ...book,
        stockQty: NumberInt(-1)
    }, INVALID);

    testInsert("books", "More than four authors", {
        ...book,
        authors: Array.from({ length: 5 }, () => ({
            authorId: ObjectId(),
            fullName: author.fullName
        }))
    }, INVALID);

    testInsert("books", "More than five recent reviews", {
        ...book,
        recentReviews: Array.from({ length: 6 }, () => ({
            ...reviewCard,
            reviewId: ObjectId()
        }))
    }, INVALID);

    testInsert("books", "Invalid embedded rating", {
        ...book,
        recentReviews: [{
            ...reviewCard,
            rating: NumberInt(6)
        }]
    }, INVALID);

    testInsert("books", "Average must be Double", {
        ...book,
        ratingSummary: {
            ...book.ratingSummary,
            avg: NumberInt(5)
        }
    }, INVALID);

    testInvalidUpdate(
        "books",
        "Negative stock update",
        book,
        { $set: { stockQty: NumberInt(-1) } }
    );

    testDuplicate("books", "Duplicate ISBN", book);

    // 3. CUSTOMER TESTS

    print("\n=== CUSTOMERS ===");

    testInsert("customers", "Valid customer", customer);

    testInsert("customers", "Invalid email", {
        ...customer,
        email: "not-an-email"
    }, INVALID);

    testInsert("customers", "Invalid loyalty tier", {
        ...customer,
        loyaltyTier: "platinum"
    }, INVALID);

    testInsert("customers", "Empty addresses array", {
        ...customer,
        addresses: []
    }, INVALID);

    testInsert("customers", "More than five addresses", {
        ...customer,
        addresses: Array.from({ length: 6 }, () => ({
            ...address,
            addressId: ObjectId()
        }))
    }, INVALID);

    testInsert("customers", "Invalid address label", {
        ...customer,
        addresses: [{
            ...address,
            label: "Other"
        }]
    }, INVALID);

    testInsert("customers", "More than fifty wishlist entries", {
        ...customer,
        wishlist: Array.from(
            { length: 51 },
            () => ObjectId()
        )
    }, INVALID);

    testInsert("customers", "Duplicate wishlist ObjectId", {
        ...customer,
        wishlist: [bookId, bookId]
    }, INVALID);

    testDuplicate("customers", "Duplicate email", customer);

    // 4. ORDER TESTS

    print("\n=== ORDERS ===");

    testInsert("orders", "Valid order", order);

    testInsert("orders", "Zero item quantity", {
        ...order,
        items: [{
            ...item,
            quantity: NumberInt(0)
        }]
    }, INVALID);

    testInsert("orders", "More than six items", {
        ...order,
        items: Array.from({ length: 7 }, () => ({
            ...item,
            itemId: ObjectId(),
            bookId: ObjectId()
        }))
    }, INVALID);

    testInsert("orders", "Invalid order status", {
        ...order,
        status: "unknown"
    }, INVALID);

    testInsert("orders", "More than six status events", {
        ...order,
        statusHistory: Array.from({ length: 7 }, () => ({
            status: "pending",
            changedAt: now
        }))
    }, INVALID);

    testInsert("orders", "Negative shipping fee", {
        ...order,
        shippingFee: NumberDecimal("-1.00")
    }, INVALID);

    testInsert("orders", "Missing postalCode", {
        ...order,
        shippingAddressSnapshot: {
            street: "Example Street",
            city: "Astana",
            country: "Kazakhstan"
        }
    }, INVALID);

    testDuplicate("orders", "Duplicate order number", order);

    // 5. REVIEW TESTS

    print("\n=== REVIEWS ===");

    testInsert("reviews", "Valid review", review);

    testInsert("reviews", "Rating above five", {
        ...review,
        rating: NumberInt(6)
    }, INVALID);

    testInsert("reviews", "Negative helpfulVotes", {
        ...review,
        helpfulVotes: NumberInt(-1)
    }, INVALID);

    testInsert("reviews", "Wrong verifiedPurchase type", {
        ...review,
        verifiedPurchase: "true"
    }, INVALID);

    testInsert("reviews", "Review body too short", {
        ...review,
        body: "Bad"
    }, INVALID);

    testDuplicate(
        "reviews",
        "Duplicate review by same customer",
        review
    );

    print("\nSUCCESS: " + passed +
        " tests passed. All temporary test documents removed.");

})();