const fs = require("fs"), os = require("os"), path = require("path");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wpui-"));
for (const f of ["movies.json", "settings.json"]) fs.copyFileSync(path.join(__dirname, "..", "data", f), path.join(tmp, f));
process.env.WIKIPLOTZ_DATA = tmp;
require("./fakewiki.js")(JSON.parse(fs.readFileSync(path.join(tmp, "movies.json"))));
require("../server.js").server.listen(+process.argv[2] || 18766, () => console.log("up " + tmp));
