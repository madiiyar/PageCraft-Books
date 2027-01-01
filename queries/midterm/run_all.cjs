// Run from the repository root against a freshly seeded demo database.
const { readdirSync } = require("node:fs");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");

const uri = process.env.MONGODB_URI;
if (!uri) {
    console.error("Set MONGODB_URI before running the Midterm queries.");
    process.exit(1);
}

const directory = join("queries", "midterm");
const scripts = readdirSync(directory).filter(name => /^q\d{2}_.*\.js$/.test(name)).sort();
for (const script of scripts) {
    console.log("\n=== " + script + " ===");
    const result = spawnSync("mongosh", [uri, "--quiet", "--file", join(directory, script)], {
        stdio: "inherit"
    });
    if (result.error) console.error(result.error.message);
    if (result.status !== 0) process.exit(result.status ?? 1);
}
