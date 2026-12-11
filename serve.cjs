"use strict";
const { createServer, get } = require("node:http"),
  { readFile } = require("node:fs/promises"),
  path = require("node:path");
const { spawn } = require("node:child_process");
const origin = "http://127.0.0.1:43157",
  port = 43157;
function open() {
  if (!process.argv.includes("--open")) return;
  const cmd =
    process.platform === "win32"
      ? ["rundll32.exe", ["url.dll,FileProtocolHandler", origin]]
      : process.platform === "darwin"
        ? ["open", [origin]]
        : ["xdg-open", [origin]];
  spawn(...cmd, { stdio: "ignore", windowsHide: true })
    .on("error", () => console.log(origin))
    .unref();
}
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};
const server = createServer(async (req, res) => {
  if (req.headers.host === "localhost:" + port) {
    res
      .writeHead(302, {
        Location: origin + (req.url || "/"),
        "Cache-Control": "no-store",
      })
      .end();
    return;
  }
  if (req.headers.host !== "127.0.0.1:" + port) {
    res.writeHead(403).end();
    return;
  }
  const { pathname } = new URL(req.url, origin);
  if (pathname === "/.well-known/lich-gon") {
    res.writeHead(200, { "Content-Type": "text/plain" }).end("lich-gon");
    return;
  }
  const file =
    pathname === "/"
      ? "/index.html"
      : pathname === "/favicon.ico"
        ? "/app/assets/icon-48.png"
        : pathname;
  if (
    !["GET", "HEAD"].includes(req.method) ||
    !(
      file === "/index.html" ||
      file === "/sw.js" ||
      file === "/manifest.json" ||
      file === "/app/allow.html" ||
      /^\/app\/(?:[a-z-]+\.(?:js|css)|assets\/[a-z0-9-]+\.(?:ttf|svg|png))$/.test(
        file,
      )
    )
  ) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(path.join(__dirname, file));
    res
      .writeHead(200, {
        "Content-Type": mime[path.extname(file)],
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://generativelanguage.googleapis.com http://127.0.0.1:* http://localhost:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      })
      .end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404).end();
  }
});
server.on("error", (e) => {
  if (e.code !== "EADDRINUSE") {
    console.error(e.message);
    process.exitCode = 1;
    return;
  }
  get(origin + "/.well-known/lich-gon", (r) => {
    let body = "";
    r.on("data", (d) => (body += d));
    r.on("end", () => {
      if (body === "lich-gon") open();
      else {
        console.error("Cổng " + port + " đang được ứng dụng khác sử dụng.");
        process.exitCode = 1;
      }
    });
  }).on("error", (err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
});
server.listen(port, "127.0.0.1", () => {
  console.log("Lịch Gọn · " + origin);
  open();
});
