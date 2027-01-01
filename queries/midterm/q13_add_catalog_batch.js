// Op 10. Can a manager import two new books and update the author's book count?
load("queries/midterm/_shared.js");
(async () => {
    show(await inTransaction(tx => addCatalogBooks(tx, [
        { isbn: "979-9999999914", title: "Query Design in Practice" },
        { isbn: "979-9999999921", title: "Reliable Database Workflows" }
    ], true)));

})();
