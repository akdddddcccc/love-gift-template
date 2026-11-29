import assert from "node:assert/strict";
import { generateSticker, ImageRequestError } from "./image-providers.mjs";
import { crc32, makeZip } from "../zip.js";

// Synthetic 1x1 PNG. No real photos or credentials. Network calls are replaced with responses below.
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mP8/x8AAwMCAO+aT1sAAAAASUVORK5CYII=";
const image = `data:image/png;base64,${png}`;
const fixture = { provider: "openai", model: "gpt-image-1.5", apiKey: "unit-test-not-a-key", image, mood: "love", style: "chibi", consent: true };
const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let calls = 0;
const openai = await generateSticker(fixture, async (url, options) => {
  calls++;
  assert.equal(url, "https://api.openai.com/v1/images/edits");
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "error");
  assert.equal(options.headers.Authorization, `Bearer ${fixture.apiKey}`);
  assert.equal(options.body.get("model"), "gpt-image-1.5");
  assert.equal(options.body.get("n"), "1");
  assert.equal(options.body.get("output_format"), "png");
  assert.match(options.body.get("prompt"), /reference photo/);
  assert.equal(Buffer.from(await options.body.get("image[]").arrayBuffer()).toString("base64"), png);
  return jsonResponse({ data: [{ b64_json: png }] });
});
assert.deepEqual(openai, { image });

const qwenInput = { ...fixture, provider: "qwen", model: "qwen-image-3.0", workspace: "ws-test", region: "cn-beijing" };
const qwen = await generateSticker(qwenInput, async (url, options) => {
  calls++;
  assert.equal(url, "https://ws-test.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation");
  assert.equal(options.headers["Content-Type"], "application/json");
  const body = JSON.parse(options.body);
  assert.equal(body.model, "qwen-image-3.0");
  assert.equal(body.parameters.response_format, "b64_json");
  assert.equal(body.parameters.n, 1);
  assert.equal(body.parameters.size, "1024*1024");
  assert.equal(body.input.messages[0].content[0].image, image);
  assert.match(body.input.messages[0].content[1].text, /sticker/);
  return jsonResponse({ output: { choices: [{ message: { content: [{ image }] } }] } });
});
assert.deepEqual(qwen, { image });
assert.equal(calls, 2);

const neverCall = () => { throw new Error("Invalid input must not reach a provider."); };
for (const input of [
  { ...fixture, consent: false }, { ...fixture, model: "unsupported" }, { ...fixture, provider: "unknown" },
  { ...fixture, image: "not an image" }, { ...fixture, apiKey: "" }, { ...fixture, mood: "unknown" },
  { ...qwenInput, workspace: "" }, { ...qwenInput, region: "unsupported" },
]) {
  await assert.rejects(generateSticker(input, neverCall), error => error instanceof ImageRequestError && error.status === 400);
}
await assert.rejects(generateSticker(fixture, async () => jsonResponse({ error: fixture.apiKey }, 401)), error => error instanceof ImageRequestError && !error.message.includes(fixture.apiKey));
await assert.rejects(generateSticker(fixture, async () => jsonResponse({ data: [] })), error => error instanceof ImageRequestError && error.status === 502);

assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
const zipped = await makeZip([{ name: "hello.txt", data: "Hello!" }, { name: "素材/贴纸.png", data: Buffer.from(png, "base64") }]);
const bytes = Buffer.from(await zipped.arrayBuffer());
assert.equal(bytes.readUInt32LE(0), 0x04034b50);
assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50);
assert.equal(bytes.readUInt16LE(bytes.length - 12), 2);
await assert.rejects(makeZip([{ name: "../invalid.txt", data: "" }]), /路径/);
console.log("PASS: OpenAI and Qwen request/response adapters (mocked), input validation, sanitized errors, and ZIP integrity.");
