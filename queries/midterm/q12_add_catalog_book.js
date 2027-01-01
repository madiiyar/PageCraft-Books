// Op 10. Can a manager publish one new book and update the author's book count?
load("queries/midterm/_shared.js");
(async () => {
    show(await inTransaction(tx => addCatalogBooks(tx, [{
        isbn: "979-9999999907", title: "Practical Document Modeling"
    }], false)));

})();
