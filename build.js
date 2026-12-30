const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { buildSync } = require("esbuild");
function build(outdir, testing) {
  fs.mkdirSync(outdir, { recursive: true });
  fs.cpSync("frontend/css", outdir + "/css", { recursive: true });
  buildSync({
    entryPoints: ["frontend/js/dashboard.js"],
    outfile: outdir + "/js/dashboard.js",
    bundle: true,
    minify: !testing,
    define: { TEST_EMULATORS: JSON.stringify(testing) },
  });
  // Each HTML release must load its own matching CSS and JavaScript.
  let html = fs.readFileSync("frontend/index.html", "utf8");
  for (const path of ["/css/style.css", "/js/dashboard.js"]) {
    const version = createHash("sha256")
      .update(fs.readFileSync(outdir + path))
      .digest("hex")
      .slice(0, 16);
    if (!html.includes('"' + path + '"')) throw Error("Missing asset " + path);
    html = html.replace('"' + path + '"', `"${path}?v=${version}"`);
  }
  fs.writeFileSync(outdir + "/index.html", html);
}
if (require.main === module) build("dist", false);
module.exports = build;
