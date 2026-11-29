import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Local preview only. No dependencies, account access, or externally accessible listener.
const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const port = Number(process.argv[2] || process.env.PORT || 4182);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid preview port");
const types = new Map([
  [".html", "text/html; charset=utf-8"], [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"], [".svg", "image/svg+xml"],
  [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"],
  [".webp", "image/webp"], [".gif", "image/gif"], [".mp4", "video/mp4"], [".webm", "video/webm"],
]);

createServer(async (req, res) => {
  try {
    if (!new Set(["GET", "HEAD"]).has(req.method)) { res.writeHead(405).end(); return; }
    const requested = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    const relative = requested === "/" ? "index.html" : requested.slice(1);
    if (!["index.html","styles.css","app.js","config.js"].includes(relative) && !relative.startsWith("assets/")) {
      res.writeHead(404).end("Not found"); return;
    }
    const target = resolve(root, relative);
    const type = types.get(extname(target).toLowerCase());
    if (!target.startsWith(root + sep) || !type) { res.writeHead(404).end("Not found"); return; }
    const file = await stat(target);
    if (!file.isFile()) { res.writeHead(404).end("Not found"); return; }
    const isVideo = type.startsWith("video/");
    const range = isVideo && req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    const headers = { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    if (isVideo) headers["Accept-Ranges"] = "bytes";
    if (range) {
      const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : file.size - 1, file.size - 1);
      if (start > end || start >= file.size) { res.writeHead(416, { "Content-Range": `bytes */${file.size}` }).end(); return; }
      res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${file.size}`, "Content-Length": end - start + 1 });
      if (req.method === "HEAD") res.end(); else createReadStream(target, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { ...headers, "Content-Length": file.size });
    if (req.method === "HEAD") res.end(); else createReadStream(target).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`Little Gift: http://127.0.0.1:${port}/`));
