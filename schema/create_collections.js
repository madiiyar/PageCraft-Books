(() => {
    const store = db.getSiblingDB("pagecraft_books");

    const objectId = { bsonType: "objectId" };
    const date = { bsonType: "date" };
    const bool = { bsonType: "bool" };

    const string = (min, max) => ({
        bsonType: "string",
        minLength: min,
        maxLength: max
    });

    const int = (min, max) => ({
        bsonType: "int",
        minimum: min,
        ...(max === undefined ? {} : { maximum: max })
    });

    const enumString = (values) => ({
        bsonType: "string",
        enum: values
    });

    const object = (required, properties) => ({
        bsonType: "object",
        required,
        properties
    });

    const array = (min, max, items, unique = false) => ({
        bsonType: "array",
        minItems: min,
        maxItems: max,
        items,
        ...(unique ? { uniqueItems: true } : {})
    });

    const isbn = {
        bsonType: "string",
        pattern: "^97[89]-[0-9]{10}$"
    };

    const currency = {
        bsonType: "string",
        pattern: "^[A-Z]{3}$"
    };

    const positiveAmount = {
        bsonType: "decimal",
        minimum: 0,
        exclusiveMinimum: true
    };

    const nonnegativeAmount = {
        bsonType: "decimal",
        minimum: 0
    };

    const orderStatus = enumString([
        "pending",
        "paid",
        "packed",
        "shipped",
        "delivered",
        "cancelled"
    ]);

    const addressFields = {
        street: string(1, 200),
        city: string(1, 100),
        postalCode: string(1, 20),
        country: string(1, 100)
    };

    const reviewFields = {
        rating: int(1, 5),
        title: string(1, 120),
        body: string(10, 2000),
        verifiedPurchase: bool,
        createdAt: date
    };

    function ensureCollection(name, schema) {
        const options = {
            validator: { $jsonSchema: schema },
            validationLevel: "strict",
            validationAction: "error"
        };

        const result = store.getCollectionInfos({ name }).length === 0
            ? store.createCollection(name, options)
            : store.runCommand({ collMod: name, ...options });

        if (result.ok !== 1) {
            throw new Error("Could not configure " + name);
        }

        print("READY: " + name + " (strict / error)");
    }

    // 1. AUTHORS

    ensureCollection("authors", object(
        ["_id", "fullName", "bookCount", "createdAt"],
        {
            _id: objectId,
            fullName: string(2, 120),
            bio: {
                bsonType: "string",
                maxLength: 2000
            },
            country: {
                bsonType: "string"
            },
            birthYear: int(1800, 2015),
            genres: array(1, 8, {
                bsonType: "string"
            }),
            website: {
                bsonType: "string",
                pattern: "^https://[^\\s]+$"
            },
            bookCount: int(0),
            createdAt: date
        }
    ));

    // 2. BOOKS

    ensureCollection("books", object(
        [
            "_id",
            "isbn",
            "title",
            "description",
            "genres",
            "format",
            "language",
            "price",
            "currency",
            "stockQty",
            "pages",
            "publisher",
            "publishedDate",
            "authors",
            "ratingSummary",
            "createdAt",
            "updatedAt"
        ],
        {
            _id: objectId,
            isbn,
            title: string(1, 200),
            description: string(10, 3000),
            genres: array(1, 5, {
                bsonType: "string"
            }),
            format: enumString(["paperback", "hardcover"]),
            language: {
                bsonType: "string",
                pattern: "^[a-z]{2}$"
            },
            price: positiveAmount,
            currency,
            stockQty: int(0),
            pages: int(1),
            publisher: string(1, 120),
            publishedDate: date,

            authors: array(1, 4, object(
                ["authorId", "fullName"],
                {
                    authorId: objectId,
                    fullName: string(2, 120)
                }
            )),

            ratingSummary: object(
                ["avg", "count", "sum"],
                {
                    avg: {
                        bsonType: "double",
                        minimum: 0,
                        maximum: 5
                    },
                    count: int(0),
                    sum: int(0)
                }
            ),

            recentReviews: array(0, 5, object(
                [
                    "reviewId",
                    "customerId",
                    "customerName",
                    "rating",
                    "title",
                    "body",
                    "verifiedPurchase",
                    "createdAt"
                ],
                {
                    reviewId: objectId,
                    customerId: objectId,
                    customerName: string(2, 120),
                    ...reviewFields
                }
            )),

            createdAt: date,
            updatedAt: date
        }
    ));

    // 3. CUSTOMERS

    ensureCollection("customers", object(
        [
            "_id",
            "fullName",
            "email",
            "loyaltyTier",
            "addresses",
            "wishlist",
            "createdAt"
        ],
        {
            _id: objectId,
            fullName: string(2, 120),

            email: {
                bsonType: "string",
                maxLength: 254,
                pattern: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"
            },

            phone: {
                bsonType: "string",
                pattern: "^\\+[1-9][0-9]{6,14}$"
            },

            loyaltyTier: enumString([
                "bronze",
                "silver",
                "gold"
            ]),

            addresses: array(1, 5, object(
                [
                    "addressId",
                    "label",
                    "street",
                    "city",
                    "postalCode",
                    "country",
                    "isDefault"
                ],
                {
                    addressId: objectId,
                    label: enumString(["Home", "Office"]),
                    ...addressFields,
                    isDefault: bool
                }
            )),

            wishlist: array(0, 50, objectId, true),
            createdAt: date
        }
    ));

    // 4. ORDERS

    ensureCollection("orders", object(
        [
            "_id",
            "orderNumber",
            "customerId",
            "items",
            "status",
            "statusHistory",
            "shippingAddressSnapshot",
            "paymentMethod",
            "currency",
            "subtotal",
            "shippingFee",
            "total",
            "createdAt"
        ],
        {
            _id: objectId,
            orderNumber: string(1, 40),
            customerId: objectId,

            items: array(1, 6, object(
                [
                    "itemId",
                    "bookId",
                    "titleSnapshot",
                    "isbnSnapshot",
                    "quantity",
                    "unitPrice"
                ],
                {
                    itemId: objectId,
                    bookId: objectId,
                    titleSnapshot: string(1, 200),
                    isbnSnapshot: isbn,
                    quantity: int(1, 20),
                    unitPrice: positiveAmount
                }
            )),

            status: orderStatus,

            statusHistory: array(1, 6, object(
                ["status", "changedAt"],
                {
                    status: orderStatus,
                    changedAt: date
                }
            )),

            shippingAddressSnapshot: object(
                [
                    "street",
                    "city",
                    "postalCode",
                    "country"
                ],
                addressFields
            ),

            paymentMethod: enumString([
                "card",
                "bank_transfer"
            ]),

            currency,
            subtotal: positiveAmount,
            shippingFee: nonnegativeAmount,
            total: positiveAmount,
            createdAt: date
        }
    ));

    // 5. REVIEWS

    ensureCollection("reviews", object(
        [
            "_id",
            "bookId",
            "customerId",
            "rating",
            "title",
            "body",
            "verifiedPurchase",
            "helpfulVotes",
            "createdAt"
        ],
        {
            _id: objectId,
            bookId: objectId,
            customerId: objectId,
            ...reviewFields,
            helpfulVotes: int(0)
        }
    ));

    // Unique integrity indexes

    store.books.createIndex(
        { isbn: 1 },
        { unique: true }
    );

    store.customers.createIndex(
        { email: 1 },
        { unique: true }
    );

    store.orders.createIndex(
        { orderNumber: 1 },
        { unique: true }
    );

    store.reviews.createIndex(
        { bookId: 1, customerId: 1 },
        { unique: true }
    );

    print("READY: 4 unique integrity indexes");
    print("SUCCESS: all five collections configured");

})();