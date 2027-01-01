// Op 6. Who is the anchor author and what are their five latest titles?
load("queries/midterm/_shared.js");
show(store.authors.aggregate([
    { $match: { _id: anchorAuthor } },
    { $lookup: {
        from: "books", localField: "_id", foreignField: "authors.authorId",
        pipeline: [
            { $sort: { publishedDate: -1, _id: 1 } },
            { $limit: 5 },
            { $project: { title: 1, publishedDate: 1 } }
        ],
        as: "bibliography"
    } },
    { $project: { fullName: 1, bio: 1, bookCount: 1, bibliography: 1 } }
]).toArray());
