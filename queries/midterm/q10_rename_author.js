// Op 10. Can staff correct an author's name in the profile and every book card?
load("queries/midterm/_shared.js");
(async () => {
    show(await inTransaction(async tx => {
        const fullName = "Martin J. Kleppmann";
        const author = await tx.authors.updateOne({ _id: anchorAuthor }, { $set: { fullName } });
        if (author.matchedCount !== 1) throw new Error("Author missing");
        const books = await tx.books.updateMany({ "authors.authorId": anchorAuthor }, {
            $set: { "authors.$[card].fullName": fullName },
            $currentDate: { updatedAt: true }
        }, { arrayFilters: [{ "card.authorId": anchorAuthor }] });
        return { authorId: anchorAuthor, fullName, matchedBooks: books.matchedCount,
            changedBooks: books.modifiedCount };
    }));

})();
