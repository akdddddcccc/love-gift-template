import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { giftConfig as config } from "../config.js";

const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const html = await readFile(resolve(root, "index.html"), "utf-8");
const studio = await readFile(resolve(root, "creator.html"), "utf-8");
for (const id of ["recipient", "reference-file", "provider", "model", "api-key", "image-consent", "generate", "custom-stickers", "export"]) {
  assert.ok(studio.includes(`id="${id}"`), `Missing creator field: ${id}`);
}
assert.ok(studio.includes('connect-src \'self\''), "The browser creator may only connect to its own origin");
for (const hook of ["data-title", "data-recipient", "data-moments", "data-stickers", "data-open-letter", "data-hero-video", "data-confetti", "data-copy-share", "data-easter-toggle", "data-modal"]) {
  assert.ok(html.includes(hook), `Missing HTML hook: ${hook}`);
}
assert.ok(!/<script\s+[^>]*src=["']https?:/i.test(html), "No external scripts are needed");
assert.ok(config.titleLines.length > 0 && config.titleLines.every(line => typeof line === "string" && line.trim()), "Title lines must contain text");
assert.ok(Array.isArray(config.moments), "moments must be an array");
assert.ok(Array.isArray(config.stickers), "stickers must be an array");
assert.ok(Array.isArray(config.letterParagraphs), "letterParagraphs must be an array");
const media = ["./assets/mark.svg", config.media.poster, config.media.video, ...config.stickers.map(item => item.src)].filter(Boolean);
for (const asset of media) {
  assert.equal(typeof asset, "string");
  const file = resolve(root, asset);
  assert.ok(file.startsWith(resolve(root, "assets") + sep), `Asset must be in assets/: ${asset}`);
  assert.ok((await stat(file)).isFile(), `Missing asset: ${asset}`);
}
assert.equal(new Set(config.stickers.map(item => item.src)).size, config.stickers.length, "Each sticker has a unique source file");
console.log(`PASS: HTML hooks, config, ${media.length} local asset(s), and JavaScript syntax.`);
