import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { generateSticker, ImageRequestError, PROVIDERS } from "./image-providers.mjs";

// Loopback-only preview and optional image-provider requests. No persisted input or keys.
const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const port = Number(process.argv[2] || process.env.PORT || 4182);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid preview port");
const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const publicFiles = new Set(["index.html", "styles.css", "app.js", "config.js", "creator.html", "creator.css", "creator.js", "zip.js", "LICENSE"]);
const MAX_BODY = 3 * 1024 * 1024;
let generating = false;
const types = new Map([
  [".html", "text/html; charset=utf-8"], [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"], [".svg", "image/svg+xml"],
  [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"],
  [".webp", "image/webp"], [".gif", "image/gif"], [".mp4", "video/mp4"], [".webm", "video/webm"],
]);

function replyJson(res, code, data) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  if (Number(req.headers["content-length"]) > MAX_BODY) {
    req.resume();
    throw new ImageRequestError(413, "照片太大，请缩小后重试。");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new ImageRequestError(413, "照片太大，请缩小后重试。");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new ImageRequestError(400, "无效的 JSON 请求。"); }
}

createServer(async (req, res) => {
  try {
    // A different Host, or a request initiated by a foreign page, is not allowed to call the service.
    if (!hosts.has(req.headers.host)) { res.writeHead(403).end("Forbidden"); return; }
    const requested = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
    if (requested === "/api/capabilities" && req.method === "GET") {
      replyJson(res, 200, { local: true, providers: PROVIDERS }); return;
    }
    if (requested === "/api/stickers/generate") {
      if (req.method !== "POST") { replyJson(res, 405, { error: "只支持 POST 请求。" }); return; }
      if (req.headers.origin !== `http://${req.headers.host}` || req.headers["sec-fetch-site"] === "cross-site") {
        req.resume(); replyJson(res, 403, { error: "只允许本地制作工作台发起生成请求。" }); return;
      }
      if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || "")) {
        req.resume(); replyJson(res, 415, { error: "只接受 JSON 请求。" }); return;
      }
      if (generating) { req.resume(); replyJson(res, 409, { error: "正在生成贴纸，请等当前请求结束。" }); return; }
      generating = true;
      try {
        const input = await readJson(req);
        const result = await generateSticker(input);
        replyJson(res, 200, result);
      } catch (error) {
        const known = error instanceof ImageRequestError;
        replyJson(res, known ? error.status : 502, { error: known ? error.message : "生图请求失败，请确认接口配置后手动重试。" });
      } finally { generating = false; }
      return;
    }
    if (!new Set(["GET", "HEAD"]).has(req.method)) { res.writeHead(405).end(); return; }
    const relative = requested === "/" ? "index.html" : requested.slice(1);
    if (!publicFiles.has(relative) && !relative.startsWith("assets/")) {
      res.writeHead(404).end("Not found"); return;
    }
    const target = resolve(root, relative);
    const type = relative === "LICENSE" ? "text/plain; charset=utf-8" : types.get(extname(target).toLowerCase());
    if (!target.startsWith(root + sep) || (relative.startsWith("assets/") && !target.startsWith(resolve(root, "assets") + sep)) || !type) { res.writeHead(404).end("Not found"); return; }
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
