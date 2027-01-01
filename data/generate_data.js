#!/usr/bin/env node
/**
 * PageCraft Books — Deterministic Midterm Synthetic Data Generator
 *
 * Generates Canonical Extended JSON v2 NDJSON files for all 5 collections
 * (`authors`, `books`, `customers`, `orders`, `reviews`) strictly conforming to
 * schema/create_collections.js ($jsonSchema strict/error validators & unique indexes).
 *
 * Preserves the 5 canonical sample documents from data/samples/ as anchor records
 * so Assignment 3 / Midterm queries referencing those ObjectIds work out of the box,
 * while recalculating all Computed (`bookCount`, `ratingSummary`) and Subset
 * (`recentReviews`) fields across the full generated dataset.
 *
 * Usage:
 *   node data/generate_data.js
 *   node data/generate_data.js --seed 2532 --authors 120 --books 600 --customers 1000 --orders 2500 --reviews 1800
 */

const fs = require("fs");
const path = require("path");

// -------------------- CLI Arguments --------------------

function parseArgs(argv) {
  const opts = {
    seed: 2532,
    authors: 120,
    books: 600,
    customers: 1000,
    orders: 2500,
    reviews: 1800,
    outDir: path.join(__dirname, "generated")
  };

  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    const val = argv[i + 1];
    if (!val) continue;
    if (key === "--seed") { opts.seed = Number(val); i++; }
    else if (key === "--authors") { opts.authors = Number(val); i++; }
    else if (key === "--books") { opts.books = Number(val); i++; }
    else if (key === "--customers") { opts.customers = Number(val); i++; }
    else if (key === "--orders") { opts.orders = Number(val); i++; }
    else if (key === "--reviews") { opts.reviews = Number(val); i++; }
    else if (key === "--out") { opts.outDir = path.resolve(val); i++; }
  }
  return opts;
}

// -------------------- Deterministic PRNG (Mulberry32) --------------------

function createRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// -------------------- Canonical Extended JSON v2 Helpers --------------------

const oid = (hex) => ({ $oid: hex });
const int32 = (n) => ({ $numberInt: String(Math.trunc(n)) });
const dbl = (n) => ({ $numberDouble: Number(n).toFixed(2) });
const dt = (date) => ({ $date: date.toISOString() });
const decFromCents = (cents) => {
  const c = BigInt(cents);
  const whole = c / 100n;
  const frac = String(c % 100n).padStart(2, "0");
  return { $numberDecimal: `${whole}.${frac}` };
};

function makeOid(prefixHex, seq) {
  const p = prefixHex.padEnd(16, "0").slice(0, 16);
  const s = seq.toString(16).padStart(8, "0");
  return p + s;
}

// -------------------- Domain Vocabularies --------------------

const GENRES = [
  "Databases",
  "Distributed Systems",
  "Software Engineering",
  "Algorithms",
  "Data Science",
  "Cybersecurity",
  "Science Fiction",
  "Fantasy",
  "History",
  "Business",
  "Biography",
  "Psychology",
  "Philosophy",
  "Economics",
  "Fiction"
];

const PUBLISHERS = [
  "O'Reilly Media",
  "MIT Press",
  "Addison-Wesley",
  "Pragmatic Bookshelf",
  "Manning Publications",
  "No Starch Press",
  "Penguin Random House",
  "HarperCollins",
  "Oxford University Press",
  "Cambridge University Press",
  "Tor Books",
  "Bloomsbury Publishing",
  "Simon & Schuster",
  "Foliant Press",
  "Springer Nature"
];

const COUNTRIES = [
  { name: "Kazakhstan", code: "77", cities: [
    { city: "Astana", postal: "010000" },
    { city: "Almaty", postal: "050000" },
    { city: "Shymkent", postal: "160000" },
    { city: "Karaganda", postal: "100000" },
    { city: "Aktobe", postal: "030000" }
  ]},
  { name: "Germany", code: "49", cities: [
    { city: "Berlin", postal: "10115" },
    { city: "Munich", postal: "80331" },
    { city: "Hamburg", postal: "20095" }
  ]},
  { name: "United Kingdom", code: "44", cities: [
    { city: "London", postal: "EC1A1BB" },
    { city: "Edinburgh", postal: "EH11YZ" },
    { city: "Manchester", postal: "M11AE" }
  ]},
  { name: "United States", code: "1", cities: [
    { city: "Seattle", postal: "98101" },
    { city: "Boston", postal: "02108" },
    { city: "Austin", postal: "78701" }
  ]},
  { name: "Canada", code: "1", cities: [
    { city: "Toronto", postal: "M5H2N2" },
    { city: "Vancouver", postal: "V6B1A1" }
  ]},
  { name: "Poland", code: "48", cities: [
    { city: "Warsaw", postal: "00001" },
    { city: "Krakow", postal: "31001" }
  ]},
  { name: "Japan", code: "81", cities: [
    { city: "Tokyo", postal: "1000001" },
    { city: "Kyoto", postal: "6008001" }
  ]},
  { name: "Netherlands", code: "31", cities: [
    { city: "Amsterdam", postal: "1012JS" },
    { city: "Utrecht", postal: "3511LX" }
  ]}
];

const FIRST_NAMES = [
  "Aigerim", "Nurlan", "Daniyar", "Alina", "Timur", "Madina", "Arman", "Zarina",
  "Baurzhan", "Dinara", "Erlan", "Saltanat", "Ruslan", "Kamila", "Olzhas", "Aruzhan",
  "Askar", "Dana", "Serik", "Amina", "Elena", "Marcus", "Hannah", "Lucas",
  "Clara", "Owen", "Nadia", "Liam", "Sofia", "David", "Rachel", "Viktor",
  "Kenji", "Yuki", "Marek", "Anika", "Stefan", "Priya", "Amir", "Madiyar",
  "Asset", "Samat", "Aidana", "Talgat", "Farida", "Dias", "Klara", "Ilya"
];

const LAST_NAMES = [
  "Nurlan", "Serikov", "Kassymov", "Akhmetova", "Bekturov", "Suleimenov", "Tolegen",
  "Ospanov", "Zhakupova", "Mukhamedov", "Kenzhebay", "Nurpeisov", "Abdrakhman", "Sadykova",
  "Rakhimov", "Kalmurat", "Smirnov", "Volkova", "Novak", "Kowalski", "Weber", "Fischer",
  "Bennett", "Patel", "Tanaka", "Sato", "Carter", "Mitchell", "Hayes", "Brooks",
  "Lindholm", "Vargas", "Morales", "Keller", "Schneider", "Bauer", "Rossi", "Moreau"
];

const STREETS = [
  "Mangilik El Ave", "Kabanbay Batyr Ave", "Turan Ave", "Abay Ave", "Dostyk Ave",
  "Al-Farabi Ave", "Saryarka Ave", "Republic Ave", "Baker Street", "Friedrichstrasse",
  "King Street", "Maple Avenue", "Oakwood Road", "Harbor View Drive", "Lindenstrasse"
];

const TITLE_PREFIXES = [
  "Practical", "Modern", "Mastering", "Foundations of", "Designing", "Understanding",
  "Essential", "Principles of", "Inside", "Beyond", "The Art of", "Patterns in",
  "Applied", "Building", "Hands-On", "Deep Dive into", "Introduction to", "Advanced"
];

const TITLE_SUBJECTS = {
  "Databases": ["Document Databases", "Query Engines", "Storage Internals", "Relational & NoSQL Systems", "Schema Design", "Indexing Strategies"],
  "Distributed Systems": ["Consensus Protocols", "Event-Driven Systems", "Fault-Tolerant Clusters", "Cloud-Native Services", "Stream Processing", "Microservice Reliability"],
  "Software Engineering": ["Clean Architecture", "System Refactoring", "Testing at Scale", "API Design", "Maintainable Backends", "Developer Tooling"],
  "Algorithms": ["Graph Algorithms", "Dynamic Programming", "Randomized Structures", "Competitive Problem Solving", "Search & Optimization"],
  "Data Science": ["Statistical Modeling", "Feature Engineering", "Time-Series Forecasting", "Causal Inference", "Applied Machine Learning"],
  "Cybersecurity": ["Zero-Trust Networks", "Applied Cryptography", "Threat Modeling", "Web Application Security", "Cloud Defense"],
  "Science Fiction": ["Orbital Horizons", "The Quantum Meridian", "Echoes of Europa", "Starlight Colony", "The Glass Astrolabe"],
  "Fantasy": ["Crown of Ash", "The Steppe Alchemist", "Chronicles of the Iron Gate", "Songs of the Silver Wind", "Lanterns of Winter"],
  "History": ["The Silk Road Networks", "Empires of the Steppe", "Maritime Trade Routes", "Cities of the Ancient World", "Industrial Transitions"],
  "Business": ["Product Strategy", "Scaling Operations", "Customer-Centric Growth", "Pricing Architecture", "Sustainable Ventures"],
  "Biography": ["Engineers of the Digital Age", "Voices from the Observatory", "Lives in Mathematics", "Pioneers of Computing"],
  "Psychology": ["Decision Heuristics", "Cognitive Habits", "Attention & Deep Work", "Behavioral Economics in Practice"],
  "Philosophy": ["Logic & Epistemology", "Ethics of Automation", "Reasoning Under Uncertainty", "Philosophy of Science"],
  "Economics": ["Monetary Systems", "Global Supply Chains", "Market Microstructure", "Development Economics"],
  "Fiction": ["The Midnight Bookshop", "Letters from Almaty", "Autumn on the Ishim", "The Cartographer's Daughter", "Quiet Harbor"]
};

const REVIEW_TEMPLATES = {
  5: [
    { title: "Outstanding depth and clarity", body: "Explains complex concepts with crystal-clear examples and practical trade-offs. Easily one of the best books I have read in this subject." },
    { title: "Worth every page", body: "Well-structured chapters, realistic case studies, and zero fluff. I have already recommended it to my entire team." },
    { title: "Instant reference on my desk", body: "Everything is grounded in real-world engineering and careful reasoning. The diagrams and summaries make revisiting topics effortless." },
    { title: "Exceeded my expectations", body: "Clear writing style, thoughtful progression from fundamentals to advanced topics, and very high print quality." }
  ],
  4: [
    { title: "Very solid and informative", body: "Great coverage of the core material with useful worked examples. A couple of middle chapters move quickly, but overall very rewarding." },
    { title: "Recommended for practitioners", body: "Strong practical advice and clear structure throughout. Would have liked a few more exercises at the end of each chapter." },
    { title: "Good balance of theory and practice", body: "Readable, well-organized, and directly applicable to everyday work. Delivery arrived quickly and in great condition." }
  ],
  3: [
    { title: "Decent overview, somewhat uneven", body: "The introductory chapters are strong and approachable, though later sections feel condensed and assume extra background." },
    { title: "Useful but not exhaustive", body: "Good as a starting point for newcomers, while experienced readers may already know much of the material." }
  ],
  2: [
    { title: "Expected deeper examples", body: "Covers the basics acceptably, but many sections stay too high-level when concrete walkthroughs were needed." }
  ],
  1: [
    { title: "Not the right fit for me", body: "The pacing felt disjointed and several explanations lacked the detail promised in the description." }
  ]
};

// -------------------- ISBN-13 Helper --------------------

function makeValidIsbn13(prefix3, nineDigitsInt) {
  const body = prefix3 + String(nineDigitsInt).padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${body.slice(0, 3)}-${body.slice(3)}${check}`;
}

// -------------------- Main Generator --------------------

function generate(opts) {
  const rand = createRng(opts.seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
  const pickUnique = (arr, count) => {
    const copy = arr.slice();
    const out = [];
    const n = Math.min(count, copy.length);
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rand() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  };
  const randDate = (startMs, endMs) => new Date(startMs + Math.floor(rand() * (endMs - startMs)));

  const DATE_2024_START = Date.parse("2024-01-15T00:00:00Z");
  const DATE_2026_END = Date.parse("2026-03-20T00:00:00Z");

  // ---------- 1. AUTHORS ----------
  const authors = [];
  const usedAuthorNames = new Set(["Martin Kleppmann"]);

  // Canonical anchor author (#0)
  authors.push({
    _idHex: "67b000010000000000000101",
    fullName: "Martin Kleppmann",
    bio: "Researcher in distributed systems and local-first software at TU Munich, formerly a software engineer at LinkedIn and co-founder of Rapportive.",
    country: "Germany",
    birthYear: 1983,
    genres: ["Distributed Systems", "Software Engineering", "Databases"],
    website: "https://martin.kleppmann.com",
    bookCount: 0,
    createdAt: new Date("2024-03-10T09:00:00Z")
  });

  for (let i = 1; i < opts.authors; i++) {
    let fullName = "";
    for (let attempt = 0; attempt < 50; attempt++) {
      const fn = pick(FIRST_NAMES);
      const ln = pick(LAST_NAMES);
      const candidate = attempt < 25 ? `${fn} ${ln}` : `${fn} ${String.fromCharCode(65 + (i % 26))}. ${ln}`;
      if (!usedAuthorNames.has(candidate)) {
        fullName = candidate;
        usedAuthorNames.add(candidate);
        break;
      }
    }
    const countryObj = pick(COUNTRIES);
    const authorGenres = pickUnique(GENRES, randInt(1, 3));
    const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    authors.push({
      _idHex: makeOid("67b0000100000000", 0x0101 + i),
      fullName,
      bio: `Author and researcher based in ${countryObj.name} focusing on ${authorGenres.join(", ").toLowerCase()}.`,
      country: countryObj.name,
      birthYear: randInt(1942, 1996),
      genres: authorGenres,
      website: rand() < 0.75 ? `https://${slug}.example.org` : undefined,
      bookCount: 0,
      createdAt: randDate(DATE_2024_START, Date.parse("2025-12-31T00:00:00Z"))
    });
  }

  // ---------- 2. BOOKS ----------
  const books = [];
  const usedIsbns = new Set(["978-1449373320"]);

  // Canonical anchor book (#0)
  books.push({
    _idHex: "67b000020000000000000201",
    isbn: "978-1449373320",
    title: "Designing Data-Intensive Applications",
    description: "A comprehensive guide to the fundamental principles behind reliable, scalable, and maintainable data systems, covering storage engines, replication, partitioning, transactions, and stream processing.",
    genres: ["Distributed Systems", "Databases", "Software Engineering"],
    format: "paperback",
    language: "en",
    priceCents: 4899n,
    currency: "USD",
    stockQty: 142,
    pages: 616,
    publisher: "O'Reilly Media",
    publishedDate: new Date("2017-03-16T00:00:00Z"),
    authors: [{ authorIdHex: authors[0]._idHex, fullName: authors[0].fullName }],
    createdAt: new Date("2024-03-10T09:15:00Z"),
    updatedAt: new Date("2024-03-10T09:15:00Z"),
    reviewsList: []
  });

  for (let i = 1; i < opts.books; i++) {
    // Generate unique valid ISBN-13
    let isbn = "";
    let seq = 100000000 + i * 137;
    while (true) {
      const candidate = makeValidIsbn13(i % 5 === 0 ? "979" : "978", seq++);
      if (!usedIsbns.has(candidate)) {
        isbn = candidate;
        usedIsbns.add(candidate);
        break;
      }
    }

    // Ensure every author gets at least 1 book first, then weighted distribution
    const primaryAuthor = i < authors.length ? authors[i] : pick(authors);
    const coAuthorRoll = rand();
    const authorCount = coAuthorRoll < 0.78 ? 1 : coAuthorRoll < 0.96 ? 2 : 3;
    const bookAuthors = [primaryAuthor];
    while (bookAuthors.length < authorCount) {
      const co = pick(authors);
      if (!bookAuthors.some((a) => a._idHex === co._idHex)) {
        bookAuthors.push(co);
      }
    }

    const primaryGenre = pick(primaryAuthor.genres);
    const extraGenres = pickUnique(GENRES.filter((g) => g !== primaryGenre), randInt(0, 2));
    const bookGenres = [primaryGenre, ...extraGenres];

    const subject = pick(TITLE_SUBJECTS[primaryGenre] || ["Modern Concepts"]);
    const prefix = pick(TITLE_PREFIXES);
    const editionSuffix = rand() < 0.25 ? `, ${randInt(2, 4)}nd Ed.`.replace("3nd", "3rd").replace("4nd", "4th") : "";
    const title = `${prefix} ${subject}${editionSuffix}`;

    const format = rand() < 0.65 ? "paperback" : "hardcover";
    const langRoll = rand();
    const language = langRoll < 0.80 ? "en" : langRoll < 0.88 ? "ru" : langRoll < 0.92 ? "kk" : langRoll < 0.96 ? "de" : "fr";

    // Price in USD cents ($11.99 to $79.99; Databases/tech books nicely cover $30-$60)
    const dollars = bookGenres.includes("Databases") || bookGenres.includes("Distributed Systems")
      ? randInt(28, 68)
      : randInt(11, 59);
    const centsPart = pick([0, 49, 50, 95, 99]);
    const priceCents = BigInt(dollars * 100 + centsPart);

    const stockQty = rand() < 0.04 ? 0 : randInt(5, 220);
    const pages = randInt(144, 880);
    const publisher = pick(PUBLISHERS);
    const publishedDate = randDate(Date.parse("1998-01-01T00:00:00Z"), Date.parse("2026-02-01T00:00:00Z"));
    const createdAt = randDate(DATE_2024_START, Date.parse("2026-02-15T00:00:00Z"));

    books.push({
      _idHex: makeOid("67b0000200000000", 0x0201 + i),
      isbn,
      title,
      description: `An in-depth exploration of ${subject.toLowerCase()} within ${bookGenres.join(" and ").toLowerCase()}, written by ${bookAuthors.map((a) => a.fullName).join(" and ")} and published by ${publisher}.`,
      genres: bookGenres,
      format,
      language,
      priceCents,
      currency: "USD",
      stockQty,
      pages,
      publisher,
      publishedDate,
      authors: bookAuthors.map((a) => ({ authorIdHex: a._idHex, fullName: a.fullName })),
      createdAt,
      updatedAt: createdAt,
      reviewsList: []
    });
  }

  // Compute exact authors.bookCount
  const authorMap = new Map(authors.map((a) => [a._idHex, a]));
  for (const b of books) {
    for (const ref of b.authors) {
      authorMap.get(ref.authorIdHex).bookCount += 1;
    }
  }

  // ---------- 3. CUSTOMERS ----------
  const customers = [];
  const usedEmails = new Set(["aigerim.nurlan@example.com"]);
  let addressSeq = 0x0602;

  // Canonical anchor customer (#0)
  customers.push({
    _idHex: "67b000030000000000000301",
    fullName: "Aigerim Nurlan",
    email: "aigerim.nurlan@example.com",
    phone: undefined,
    loyaltyTier: "silver",
    addresses: [
      {
        addressIdHex: "67b000060000000000000601",
        label: "Home",
        street: "Example Street 12",
        city: "Astana",
        postalCode: "010000",
        country: "Kazakhstan",
        isDefault: true
      }
    ],
    wishlistHexes: ["67b000020000000000000201"],
    createdAt: new Date("2026-01-15T09:00:00Z")
  });

  for (let i = 1; i < opts.customers; i++) {
    const fn = pick(FIRST_NAMES);
    const ln = pick(LAST_NAMES);
    const fullName = `${fn} ${ln}`;
    const domains = ["example.com", "mail.example.kz", "readers.example.org"];
    const emailBase = `${fn.toLowerCase()}.${ln.toLowerCase()}.${i}`;
    const email = `${emailBase}@${pick(domains)}`;
    usedEmails.add(email);

    const countryObj = rand() < 0.65 ? COUNTRIES[0] : pick(COUNTRIES);
    const hasPhone = rand() < 0.80;
    const phoneDigits = String(randInt(100000000, 999999999));
    const phone = hasPhone ? `+${countryObj.code}${phoneDigits}` : undefined;

    const tierRoll = rand();
    const loyaltyTier = tierRoll < 0.55 ? "bronze" : tierRoll < 0.85 ? "silver" : "gold";

    const addrCount = rand() < 0.58 ? 1 : rand() < 0.90 ? 2 : 3;
    const addresses = [];
    for (let a = 0; a < addrCount; a++) {
      const cityObj = pick(countryObj.cities);
      addresses.push({
        addressIdHex: makeOid("67b0000600000000", addressSeq++),
        label: a === 0 ? "Home" : "Office",
        street: `${pick(STREETS)} ${randInt(1, 180)}, Apt ${randInt(1, 95)}`,
        city: cityObj.city,
        postalCode: cityObj.postal,
        country: countryObj.name,
        isDefault: a === 0 // exactly one default address
      });
    }

    const wishCount = rand() < 0.35 ? 0 : randInt(1, 10);
    const wishlistBooks = pickUnique(books, wishCount);
    const createdAt = randDate(DATE_2024_START, Date.parse("2026-02-20T00:00:00Z"));

    customers.push({
      _idHex: makeOid("67b0000300000000", 0x0301 + i),
      fullName,
      email,
      phone,
      loyaltyTier,
      addresses,
      wishlistHexes: wishlistBooks.map((b) => b._idHex),
      createdAt
    });
  }

  // ---------- 4. ORDERS ----------
  const orders = [];
  const deliveredPurchases = []; // { customer, book, deliveredAt }
  const deliveredPairSet = new Set();
  let itemSeq = 0x0702;

  // Canonical anchor order (#0)
  orders.push({
    _idHex: "67b000040000000000000401",
    orderNumber: "PC-20260310-0001",
    customerIdHex: customers[0]._idHex,
    items: [
      {
        itemIdHex: "67b000070000000000000701",
        bookIdHex: books[0]._idHex,
        titleSnapshot: books[0].title,
        isbnSnapshot: books[0].isbn,
        quantity: 2,
        unitPriceCents: 4899n
      }
    ],
    status: "delivered",
    statusHistory: [
      { status: "pending", changedAt: new Date("2026-03-10T10:00:00Z") },
      { status: "paid", changedAt: new Date("2026-03-10T10:05:00Z") },
      { status: "packed", changedAt: new Date("2026-03-11T08:00:00Z") },
      { status: "shipped", changedAt: new Date("2026-03-12T09:00:00Z") },
      { status: "delivered", changedAt: new Date("2026-03-17T14:00:00Z") }
    ],
    shippingAddressSnapshot: {
      street: "Example Street 12",
      city: "Astana",
      postalCode: "010000",
      country: "Kazakhstan"
    },
    paymentMethod: "card",
    currency: "USD",
    subtotalCents: 9798n,
    shippingFeeCents: 499n,
    totalCents: 10297n,
    createdAt: new Date("2026-03-10T10:00:00Z")
  });
  deliveredPairSet.add(`${books[0]._idHex}:${customers[0]._idHex}`);

  // Skew book popularity so top ~40 books are bestsellers (creates realistic Subset Pattern usage)
  function pickBookSkewed() {
    if (rand() < 0.35) {
      return books[randInt(0, Math.min(39, books.length - 1))];
    }
    return pick(books);
  }

  for (let i = 1; i < opts.orders; i++) {
    const customer = pick(customers);
    const addr = pick(customer.addresses);

    const minOrderMs = Math.max(customer.createdAt.getTime() + 3600_000, Date.parse("2024-02-01T00:00:00Z"));
    const maxOrderMs = Date.parse("2026-03-15T00:00:00Z");
    const createdAt = minOrderMs < maxOrderMs
      ? randDate(minOrderMs, maxOrderMs)
      : new Date(maxOrderMs);

    const y = createdAt.getUTCFullYear();
    const m = String(createdAt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(createdAt.getUTCDate()).padStart(2, "0");
    const orderNumber = `PC-${y}${m}${d}-${String(i + 1).padStart(4, "0")}`;

    const itemCountRoll = rand();
    const itemCount = itemCountRoll < 0.38 ? 1 : itemCountRoll < 0.72 ? 2 : itemCountRoll < 0.89 ? 3 : itemCountRoll < 0.96 ? 4 : itemCountRoll < 0.99 ? 5 : 6;

    const chosenBooks = [];
    while (chosenBooks.length < itemCount) {
      const b = pickBookSkewed();
      if (!chosenBooks.some((x) => x._idHex === b._idHex)) {
        chosenBooks.push(b);
      }
    }

    let subtotalCents = 0n;
    const items = chosenBooks.map((b) => {
      const qty = rand() < 0.75 ? 1 : rand() < 0.92 ? 2 : randInt(3, 5);
      // Slight historical price difference on older orders
      let unitPriceCents = b.priceCents;
      if (createdAt.getUTCFullYear() === 2024 && rand() < 0.30) {
        const discounted = (b.priceCents * 90n) / 100n;
        if (discounted > 0n) unitPriceCents = discounted;
      }
      subtotalCents += unitPriceCents * BigInt(qty);
      return {
        itemIdHex: makeOid("67b0000700000000", itemSeq++),
        bookIdHex: b._idHex,
        titleSnapshot: b.title,
        isbnSnapshot: b.isbn,
        quantity: qty,
        unitPriceCents
      };
    });

    const shippingFeeCents = subtotalCents >= 10000n ? 0n : (rand() < 0.75 ? 499n : 799n);
    const totalCents = subtotalCents + shippingFeeCents;

    // Realistic lifecycle statusHistory (1..6 events, strictly increasing timestamps)
    const statusRoll = rand();
    let chain;
    if (statusRoll < 0.68) chain = ["pending", "paid", "packed", "shipped", "delivered"];
    else if (statusRoll < 0.77) chain = ["pending", "paid", "packed", "shipped"];
    else if (statusRoll < 0.83) chain = ["pending", "paid", "packed"];
    else if (statusRoll < 0.88) chain = ["pending", "paid"];
    else if (statusRoll < 0.92) chain = ["pending"];
    else chain = rand() < 0.5 ? ["pending", "cancelled"] : ["pending", "paid", "cancelled"];

    const statusHistory = [];
    let t = createdAt.getTime();
    for (let sIdx = 0; sIdx < chain.length; sIdx++) {
      if (sIdx === 1) t += randInt(2, 45) * 60_000;
      else if (sIdx > 1) t += randInt(4, 72) * 3600_000;
      statusHistory.push({ status: chain[sIdx], changedAt: new Date(t) });
    }
    const finalStatus = chain[chain.length - 1];

    orders.push({
      _idHex: makeOid("67b0000400000000", 0x0401 + i),
      orderNumber,
      customerIdHex: customer._idHex,
      items,
      status: finalStatus,
      statusHistory,
      shippingAddressSnapshot: {
        street: addr.street,
        city: addr.city,
        postalCode: addr.postalCode,
        country: addr.country
      },
      paymentMethod: rand() < 0.82 ? "card" : "bank_transfer",
      currency: "USD",
      subtotalCents,
      shippingFeeCents,
      totalCents,
      createdAt
    });

    if (finalStatus === "delivered") {
      const deliveredAt = statusHistory[statusHistory.length - 1].changedAt;
      for (const b of chosenBooks) {
        const pairKey = `${b._idHex}:${customer._idHex}`;
        if (!deliveredPairSet.has(pairKey)) {
          deliveredPairSet.add(pairKey);
          deliveredPurchases.push({ customer, book: b, deliveredAt });
        }
      }
    }
  }

  // ---------- 5. REVIEWS ----------
  const reviews = [];
  const reviewedPairs = new Set(["67b000020000000000000201:67b000030000000000000301"]);

  // Canonical anchor review (#0)
  const anchorReview = {
    _idHex: "67b000050000000000000501",
    bookIdHex: books[0]._idHex,
    customerIdHex: customers[0]._idHex,
    customerName: customers[0].fullName,
    rating: 5,
    title: "Essential reference for backend engineers",
    body: "The chapters on replication, partitioning, and consensus explain complex trade-offs with rare clarity. Worth reading cover to cover.",
    verifiedPurchase: true,
    helpfulVotes: 0,
    createdAt: new Date("2026-03-18T14:22:10Z")
  };
  reviews.push(anchorReview);

  function sampleRating() {
    const r = rand();
    if (r < 0.46) return 5;
    if (r < 0.76) return 4;
    if (r < 0.90) return 3;
    if (r < 0.96) return 2;
    return 1;
  }

  // Shuffle deliveredPurchases deterministically for verified reviews (~80% of target)
  const shuffledDelivered = deliveredPurchases.slice();
  for (let i = shuffledDelivered.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffledDelivered[i], shuffledDelivered[j]] = [shuffledDelivered[j], shuffledDelivered[i]];
  }

  const verifiedTarget = Math.min(Math.floor(opts.reviews * 0.80), shuffledDelivered.length);
  let reviewSeq = 0x0502;

  for (let i = 0; i < verifiedTarget && reviews.length < opts.reviews; i++) {
    const { customer, book, deliveredAt } = shuffledDelivered[i];
    const key = `${book._idHex}:${customer._idHex}`;
    if (reviewedPairs.has(key)) continue;
    reviewedPairs.add(key);

    const rating = sampleRating();
    const tpl = pick(REVIEW_TEMPLATES[rating]);
    const createdAt = new Date(deliveredAt.getTime() + randInt(1, 21) * 86400_000 + randInt(0, 80000) * 1000);

    reviews.push({
      _idHex: makeOid("67b0000500000000", reviewSeq++),
      bookIdHex: book._idHex,
      customerIdHex: customer._idHex,
      customerName: customer.fullName,
      rating,
      title: tpl.title,
      body: tpl.body,
      verifiedPurchase: true,
      helpfulVotes: rand() < 0.45 ? 0 : randInt(1, 65),
      createdAt
    });
  }

  // Remaining ~20% unverified reviews (weighted toward popular books so bestsellers exceed 5 reviews)
  let guard = 0;
  while (reviews.length < opts.reviews && guard < opts.reviews * 20) {
    guard++;
    const book = pickBookSkewed();
    const customer = pick(customers);
    const key = `${book._idHex}:${customer._idHex}`;
    if (reviewedPairs.has(key)) continue;
    reviewedPairs.add(key);

    const rating = sampleRating();
    const tpl = pick(REVIEW_TEMPLATES[rating]);
    const minMs = Math.max(book.createdAt.getTime(), customer.createdAt.getTime()) + 3600_000;
    const createdAt = minMs < DATE_2026_END ? randDate(minMs, DATE_2026_END) : new Date(DATE_2026_END);

    reviews.push({
      _idHex: makeOid("67b0000500000000", reviewSeq++),
      bookIdHex: book._idHex,
      customerIdHex: customer._idHex,
      customerName: customer.fullName,
      rating,
      title: tpl.title,
      body: tpl.body,
      verifiedPurchase: false,
      helpfulVotes: rand() < 0.60 ? 0 : randInt(1, 25),
      createdAt
    });
  }

  // ---------- 6. RECONCILE COMPUTED (ratingSummary) & SUBSET (recentReviews) ----------
  const bookMap = new Map(books.map((b) => [b._idHex, b]));
  for (const r of reviews) {
    bookMap.get(r.bookIdHex).reviewsList.push(r);
  }

  for (const b of books) {
    b.reviewsList.sort((x, y) => {
      const diff = y.createdAt.getTime() - x.createdAt.getTime();
      if (diff !== 0) return diff;
      return y._idHex.localeCompare(x._idHex);
    });
    const count = b.reviewsList.length;
    const sum = b.reviewsList.reduce((acc, r) => acc + r.rating, 0);
    // Exact round-half-to-even (matches MongoDB $round behavior)
    let avg = 0.0;
    if (count > 0) {
      const scaledNum = sum * 100;
      const q = Math.floor(scaledNum / count);
      const rem = scaledNum % count;
      const twoRem = rem * 2;
      const rounded = twoRem > count ? q + 1 : (twoRem < count ? q : (q % 2 === 0 ? q : q + 1));
      avg = rounded / 100;
    }
    b.ratingSummary = { avg, count, sum };
    b.recentReviews = b.reviewsList.slice(0, 5);
    if (count > 0 && b.recentReviews[0].createdAt > b.updatedAt) {
      b.updatedAt = new Date(b.recentReviews[0].createdAt.getTime() + 1000);
    }
  }

  // ---------- 7. SERIALIZE TO CANONICAL EXTENDED JSON v2 (NDJSON) ----------
  fs.mkdirSync(opts.outDir, { recursive: true });

  const writeNdjson = (filename, docs) => {
    const outPath = path.join(opts.outDir, filename);
    const lines = docs.map((d) => JSON.stringify(d));
    fs.writeFileSync(outPath, lines.join("\n") + "\n", "utf8");
    return { path: outPath, count: docs.length, bytes: fs.statSync(outPath).size };
  };

  const authorDocs = authors.map((a) => {
    const doc = {
      _id: oid(a._idHex),
      fullName: a.fullName,
      bio: a.bio,
      country: a.country,
      birthYear: int32(a.birthYear),
      genres: a.genres
    };
    if (a.website) doc.website = a.website;
    doc.bookCount = int32(a.bookCount);
    doc.createdAt = dt(a.createdAt);
    return doc;
  });

  const bookDocs = books.map((b) => ({
    _id: oid(b._idHex),
    isbn: b.isbn,
    title: b.title,
    description: b.description,
    genres: b.genres,
    format: b.format,
    language: b.language,
    price: decFromCents(b.priceCents),
    currency: b.currency,
    stockQty: int32(b.stockQty),
    pages: int32(b.pages),
    publisher: b.publisher,
    publishedDate: dt(b.publishedDate),
    authors: b.authors.map((a) => ({
      authorId: oid(a.authorIdHex),
      fullName: a.fullName
    })),
    ratingSummary: {
      avg: dbl(b.ratingSummary.avg),
      count: int32(b.ratingSummary.count),
      sum: int32(b.ratingSummary.sum)
    },
    recentReviews: b.recentReviews.map((r) => ({
      reviewId: oid(r._idHex),
      customerId: oid(r.customerIdHex),
      customerName: r.customerName,
      rating: int32(r.rating),
      title: r.title,
      body: r.body,
      verifiedPurchase: r.verifiedPurchase,
      createdAt: dt(r.createdAt)
    })),
    createdAt: dt(b.createdAt),
    updatedAt: dt(b.updatedAt)
  }));

  const customerDocs = customers.map((c) => {
    const doc = {
      _id: oid(c._idHex),
      fullName: c.fullName,
      email: c.email
    };
    if (c.phone) doc.phone = c.phone;
    doc.loyaltyTier = c.loyaltyTier;
    doc.addresses = c.addresses.map((a) => ({
      addressId: oid(a.addressIdHex),
      label: a.label,
      street: a.street,
      city: a.city,
      postalCode: a.postalCode,
      country: a.country,
      isDefault: a.isDefault
    }));
    doc.wishlist = c.wishlistHexes.map((id) => oid(id));
    doc.createdAt = dt(c.createdAt);
    return doc;
  });

  const orderDocs = orders.map((o) => ({
    _id: oid(o._idHex),
    orderNumber: o.orderNumber,
    customerId: oid(o.customerIdHex),
    items: o.items.map((it) => ({
      itemId: oid(it.itemIdHex),
      bookId: oid(it.bookIdHex),
      titleSnapshot: it.titleSnapshot,
      isbnSnapshot: it.isbnSnapshot,
      quantity: int32(it.quantity),
      unitPrice: decFromCents(it.unitPriceCents)
    })),
    status: o.status,
    statusHistory: o.statusHistory.map((ev) => ({
      status: ev.status,
      changedAt: dt(ev.changedAt)
    })),
    shippingAddressSnapshot: o.shippingAddressSnapshot,
    paymentMethod: o.paymentMethod,
    currency: o.currency,
    subtotal: decFromCents(o.subtotalCents),
    shippingFee: decFromCents(o.shippingFeeCents),
    total: decFromCents(o.totalCents),
    createdAt: dt(o.createdAt)
  }));

  const reviewDocs = reviews.map((r) => ({
    _id: oid(r._idHex),
    bookId: oid(r.bookIdHex),
    customerId: oid(r.customerIdHex),
    rating: int32(r.rating),
    title: r.title,
    body: r.body,
    verifiedPurchase: r.verifiedPurchase,
    helpfulVotes: int32(r.helpfulVotes),
    createdAt: dt(r.createdAt)
  }));

  const stats = [
    writeNdjson("authors.ndjson", authorDocs),
    writeNdjson("books.ndjson", bookDocs),
    writeNdjson("customers.ndjson", customerDocs),
    writeNdjson("orders.ndjson", orderDocs),
    writeNdjson("reviews.ndjson", reviewDocs)
  ];

  const totalDocs = stats.reduce((s, x) => s + x.count, 0);
  const totalBytes = stats.reduce((s, x) => s + x.bytes, 0);
  const booksWithOver5 = books.filter((b) => b.reviewsList.length > 5).length;
  const verifiedCount = reviews.filter((r) => r.verifiedPurchase).length;

  console.log(`\nPageCraft Books — Synthetic Data Generated (seed=${opts.seed})`);
  console.log("------------------------------------------------------------");
  for (const s of stats) {
    console.log(`  ${path.basename(s.path).padEnd(18)} ${String(s.count).padStart(6)} docs  (${(s.bytes / 1024).toFixed(1)} KB)`);
  }
  console.log("------------------------------------------------------------");
  console.log(`  Total:             ${String(totalDocs).padStart(6)} docs  (${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`);
  console.log(`  Verified reviews:  ${verifiedCount}/${reviews.length} (${((verifiedCount / reviews.length) * 100).toFixed(1)}%)`);
  console.log(`  Books >5 reviews:  ${booksWithOver5} (demonstrating Subset Pattern cap=5)`);
  console.log(`  Output directory:  ${opts.outDir}\n`);
}

if (require.main === module) {
  generate(parseArgs(process.argv));
}

module.exports = { generate, parseArgs };
