const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.resolve("dist/suaoficina-frontend/browser");
const port = 4300;
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

function listFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(absolute) : [absolute];
  });
}

const files = new Map(
  listFiles(root).map((absolute) => ["/" + path.relative(root, absolute).split(path.sep).join("/"), absolute]),
);
const fallback = files.get("/index.html");

const server = http.createServer((req, res) => {
  const urlPath = req.url.split("?")[0];
  const file = files.get(urlPath) || fallback;
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, async () => {
  let code = 1;
  try {
    const result = await require("cypress").run({
      config: {
        baseUrl: `http://localhost:${port}`,
        specPattern: "cypress/e2e/demo/**/*.cy.ts",
      },
    });
    code = result.status === "failed" || result.totalFailed > 0 ? 1 : 0;
  } finally {
    server.close();
  }
  process.exit(code);
});
