// Each adapter owns its endpoint, request schema, and response parsing.
// Never implement this as an unrestricted URL proxy: the local service holds a user's key.
export const PROVIDERS = {
  openai: { name: "OpenAI", models: ["gpt-image-1.5", "gpt-image-2.5-sunburst", "gpt-image-2.5-flare", "gpt-image-2.6-sunburst", "gpt-image-2.6-flare"] },
  qwen: { name: "通义千问 · 百炼", models: ["qwen-image-3.0", "qwen-image-3.0-pro"], regions: ["cn-beijing", "ap-southeast-1", "us-east-1", "eu-central-1", "ap-northeast-1", "cn-hongkong"] },
};

const moods = {
  love: "a warm smile, holding a little pink heart with both hands",
  happy: "joyful laughing expression, eyes sparkling, little confetti accents",
  cheer: "encouraging smile, waving a tiny cheer flag with one hand",
  shy: "sweet bashful expression, rosy cheeks, small floating hearts",
  sleepy: "sleepy peaceful expression, cuddling a soft pillow, small stars",
  surprised: "delighted, surprised expression with wide sparkling eyes",
};
const styles = {
  chibi: "cute Japanese-inspired chibi cartoon, rounded small body and oversized expressive head, soft pastel illustration",
  anime: "warm hand-drawn anime illustration, graceful expressive face and soft colored linework",
  flat: "modern polished flat vector-style cartoon illustration, simple shapes and minimal soft colors",
};
const INPUT_LIMIT = 2 * 1024 * 1024;
const OUTPUT_LIMIT = 12 * 1024 * 1024;

export class ImageRequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function requireInput(value, message) {
  if (!value) throw new ImageRequestError(400, message);
}

function imageKind(bytes) {
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  return "";
}

function decodeInput(value) {
  requireInput(typeof value === "string" && value.length <= INPUT_LIMIT * 1.4, "照片太大或格式不支持，请重新上传。");
  const match = value.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/);
  requireInput(match, "只接受本地上传的 JPG 或 PNG 图片。");
  const bytes = Buffer.from(match[2], "base64");
  requireInput(bytes.length <= INPUT_LIMIT && imageKind(bytes) === match[1], "照片内容无效或超过 2 MB。");
  return { dataUrl: `data:${match[1]};base64,${bytes.toString("base64")}`, bytes, mime: match[1] };
}

function decodeResult(value) {
  if (typeof value !== "string" || value.length > OUTPUT_LIMIT * 1.4) throw new ImageRequestError(502, "服务商没有返回可用的图片，或图片过大。");
  const base64 = value.replace(/^data:image\/(?:png|jpeg);base64,/, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new ImageRequestError(502, "服务商没有返回内嵌图片。请确认模型和接口版本支持 Base64 输出。");
  const bytes = Buffer.from(base64, "base64");
  const mime = imageKind(bytes);
  if (!mime || bytes.length > OUTPUT_LIMIT) throw new ImageRequestError(502, "返回的图片格式不支持或超过大小限制。");
  return { image: `data:${mime};base64,${bytes.toString("base64")}` };
}

function promptFor(mood, style) {
  return `Create exactly one cute, friendly illustrated sticker based on the authorized reference photo. Render the person in a ${styles[style]}. Preserve recognizable general facial features, hairstyle and clothing colors; use a tasteful, non-photorealistic transformation. Pose and emotion: ${moods[mood]}. One centered character, simple clean uncluttered background, a little margin around the figure, square composition. No text, lettering, frames, collage, logo or unrelated people. A gentle affectionate digital gift sticker, suitable for a chat app.`;
}

async function boundedJson(response) {
  const max = OUTPUT_LIMIT * 1.5 + 8192;
  if (Number(response.headers.get("content-length")) > max) throw new ImageRequestError(502, "返回内容超过大小限制。");
  if (!response.body) throw new ImageRequestError(502, "服务商返回空内容。");
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > max) { await reader.cancel(); throw new ImageRequestError(502, "返回内容超过大小限制。"); }
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error instanceof ImageRequestError) throw error;
    throw new ImageRequestError(502, "服务商返回的结果无法读取。");
  } finally { reader.releaseLock(); }
}

function providerError(status) {
  if (status === 401 || status === 403) return "Key 无效、权限不足或当前模型未开通。请核对所选服务商及账户配置。";
  if (status === 402 || status === 429) return "服务商余额、额度或调用频率受限。请检查账户后手动重试。";
  if (status === 400 || status === 404 || status === 422) return "服务商未接受请求。请检查模型、地区、工作空间与图片是否符合要求。";
  return "生图服务暂时不可用，请稍后手动重试。";
}

async function requestJson(fetchImpl, url, body, apiKey, json = false) {
  const headers = { Authorization: `Bearer ${apiKey}`, Accept: "application/json" };
  if (json) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetchImpl(url, { method: "POST", headers, body: json ? JSON.stringify(body) : body, redirect: "error", signal: AbortSignal.timeout(300_000) });
  } catch {
    throw new ImageRequestError(502, "连接生图服务失败或超时。请检查网络；工具不会自动重试或重复扣费。");
  }
  if (!response.ok) {
    if (response.body) await response.body.cancel().catch(() => {});
    throw new ImageRequestError(502, providerError(response.status));
  }
  return boundedJson(response);
}

const adapters = {
  async openai({ photo, prompt, model, apiKey, fetchImpl }) {
    const form = new FormData();
    form.append("model", model);
    form.append("image[]", new Blob([photo.bytes], { type: photo.mime }), photo.mime === "image/png" ? "reference.png" : "reference.jpg");
    form.append("prompt", prompt);
    form.append("size", "1024x1024");
    form.append("n", "1");
    form.append("quality", "medium");
    form.append("output_format", "png");
    const result = await requestJson(fetchImpl, "https://api.openai.com/v1/images/edits", form, apiKey);
    return decodeResult(result?.data?.[0]?.b64_json);
  },
  async qwen({ photo, prompt, model, apiKey, workspace, region, fetchImpl }) {
    requireInput(typeof workspace === "string" && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(workspace), "请填写百炼控制台中的业务空间 ID（Workspace ID）。");
    requireInput(PROVIDERS.qwen.regions.includes(region), "请选择百炼业务空间所在地域。");
    const endpoint = `https://${workspace}.${region}.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation`;
    const body = {
      model,
      input: { messages: [{ role: "user", content: [{ image: photo.dataUrl }, { text: prompt }] }] },
      parameters: { n: 1, size: "1024*1024", response_format: "b64_json", prompt_extend: false },
    };
    const result = await requestJson(fetchImpl, endpoint, body, apiKey, true);
    const image = result?.output?.choices?.[0]?.message?.content?.find?.(part => typeof part.image === "string")?.image;
    return decodeResult(image);
  },
};

export async function generateSticker(input, fetchImpl = globalThis.fetch) {
  requireInput(input && typeof input === "object" && !Array.isArray(input), "无效请求。");
  const { provider, model, apiKey, image, mood, style, workspace, region, consent } = input;
  requireInput(Object.hasOwn(adapters, provider), "请选择支持的生图服务商。");
  requireInput(PROVIDERS[provider].models.includes(model), "请选择该服务商支持的模型。");
  requireInput(typeof apiKey === "string" && apiKey.length >= 8 && apiKey.length <= 512 && /^[\x21-\x7e]+$/.test(apiKey), "请填写所选服务商的 API Key。");
  requireInput(consent === true, "请确认照片使用授权及服务商的数据处理和费用。");
  requireInput(Object.hasOwn(moods, mood) && Object.hasOwn(styles, style), "请选择有效的表情和画风。");
  const photo = decodeInput(image);
  return adapters[provider]({ photo, prompt: promptFor(mood, style), model, apiKey, workspace, region, fetchImpl });
}
