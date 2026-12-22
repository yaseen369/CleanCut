// Serves the docs folder at http://localhost:3000 for local use. Needs nothing but Node.js.
const fs = require("fs");
const http = require("http");
const path = require("path");

const root = path.join(__dirname, "docs");
const port = Number(process.env.PORT || 3000);
const types = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".wasm": "application/wasm",
};

http
  .createServer((req, res) => {
    let file;
    try {
      file = path.join(root, decodeURIComponent(new URL(req.url, "http://localhost").pathname));
    } catch {
      res.writeHead(400).end("Bad request");
      return;
    }

    if (file.endsWith(path.sep)) {
      file += "index.html";
    }

    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile() || !file.startsWith(root + path.sep)) {
        res.writeHead(404).end("Not found");
        return;
      }

      res.writeHead(200, {
        "Content-Length": stat.size,
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
      });
      fs.createReadStream(file).pipe(res);
    });
  })
  .listen(port, "127.0.0.1", () => console.log(`CleanCut running at http://localhost:${port}`));
