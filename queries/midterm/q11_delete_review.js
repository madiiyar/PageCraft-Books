// Op 11. Can a moderator remove the demo review and rebuild the book's summary?
load("queries/midterm/_shared.js");
(async () => {
    show(await inTransaction(async tx => {
        const review = await tx.reviews.findOneAndDelete({ _id: demoReview });
        if (!review) throw new Error("Run Q07 to create the demo review before running Q11");
        return { removed: review._id, bookId: review.bookId,
            ...(await refreshReviewSummary(tx, review.bookId)) };
    }));

})();
