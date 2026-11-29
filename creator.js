import { giftConfig as defaults } from "./config.js";
import { makeZip } from "./zip.js";

const $ = id => document.getElementById(id);
const value = id => $(id).value.trim();
const MAX_STICKERS = 12;
const defaultPoster = "./assets/poster.svg";
const builtInStickers = [
  { title: "爱心收好", src: "./assets/stickers/heart.svg", shade: "#ffe3ec" },
  { title: "送你一朵花", src: "./assets/stickers/flower.svg", shade: "#fff1c6" },
  { title: "今天要快乐", src: "./assets/stickers/cake.svg", shade: "#fce7dd" },
  { title: "好运满满", src: "./assets/stickers/star.svg", shade: "#f0e5ff" },
  { title: "小礼物给你", src: "./assets/stickers/gift.svg", shade: "#e3f3e7" },
  { title: "晚安好梦", src: "./assets/stickers/moon.svg", shade: "#e4ecff" },
];
const palettes = {
  rose: { paper: "#fff5ed", accent: "#d82a66", accentDark: "#a91247", ink: "#38222e", pink: "#ffc9dc" },
  orange: { paper: "#fff1de", accent: "#c95d2e", accentDark: "#93401b", ink: "#412b25", pink: "#ffd5b7" },
  blue: { paper: "#f1f4ff", accent: "#526ccb", accentDark: "#304697", ink: "#27324f", pink: "#c7d8ff" },
  green: { paper: "#eff8ef", accent: "#348156", accentDark: "#22623f", ink: "#263c34", pink: "#c5e8cf" },
};
const moodNames = { love: "喜欢你", happy: "笑起来", cheer: "为你打气", shy: "脸红红", sleepy: "晚安好梦", surprised: "惊喜一下" };
const fallbackModels = { openai: { models: ["gpt-image-1.5"] }, qwen: { models: ["qwen-image-3.0", "qwen-image-3.0-pro"] } };
let reference = null, selectedCover = null, video = null;
let stickers = [];
let providerInfo = fallbackModels, localReady = false, generating = false, exporting = false, loadingPhoto = false, loadingStickers = false;
let photoRevision = 0, nextStickerId = 1;

function status(id, message, error = false) {
  const element = $(id);
  element.textContent = message;
  element.classList.toggle("error", error);
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function lines(text, fallback) { const filtered = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean); return filtered.length ? filtered : fallback; }
function palette() { return palettes[document.querySelector('input[name="theme"]:checked')?.value] ?? palettes.rose; }
function makeStoryFields() {
  const container = $("moment-fields");
  const hints = ["一次难忘的小事", "一起做过的事", "送给她的愿望"];
  hints.forEach((hint, index) => {
    const entry = node("div", "moment-entry");
    const titleLabel = node("label", "", "标题");
    const title = node("input"); title.id = `moment-title-${index}`; title.maxLength = 36; title.placeholder = hint;
    const bodyLabel = node("label", "", "内容");
    const text = node("textarea"); text.id = `moment-text-${index}`; text.maxLength = 160; text.rows = 2; text.placeholder = "你们自己的小故事…";
    titleLabel.append(title); bodyLabel.append(text);
    entry.append(node("b", "", `小故事 ${String(index + 1).padStart(2, "0")}`), titleLabel, bodyLabel);
    container.append(entry);
  });
}

function fillDefaults() {
  $("recipient").value = defaults.recipient;
  $("sender").value = defaults.sender;
  $("occasion").value = defaults.occasion;
  $("gift-date").value = defaults.date;
  $("headline").value = defaults.titleLines.join("\n");
  $("intro").value = defaults.intro;
  $("letter").value = defaults.letterParagraphs.join("\n\n");
  $("finale").value = defaults.finale;
  $("secret").value = defaults.secret;
  makeStoryFields();
}

function coverSource() {
  const sticker = stickers.find(item => item.id === selectedCover);
  if (sticker) return sticker.url;
  if (reference && $("photo-as-cover").checked) return reference.url;
  return defaultPoster;
}

function renderPreview() {
  const theme = palette(), phone = $("phone-preview");
  const variables = { paper: "--preview-paper", accent: "--preview-accent", accentDark: "--preview-dark", ink: "--preview-ink", pink: "--preview-pink" };
  for (const [key, name] of Object.entries(variables)) phone.style.setProperty(name, theme[key]);
  $("preview-occasion").textContent = value("occasion") || "JUST FOR YOU";
  $("preview-recipient").textContent = `To: ${value("recipient") || "亲爱的你"}`;
  $("preview-headline").replaceChildren(...lines(value("headline"), defaults.titleLines).map(line => node("span", "", line)));
  $("preview-intro").textContent = value("intro");
  $("preview-date").textContent = value("gift-date") ? `♥ ${value("gift-date")}` : "";
  $("preview-video-label").textContent = video ? "专属视频 ▶" : "♡";
  const cover = coverSource();
  if ($("preview-cover").getAttribute("src") !== cover) $("preview-cover").src = cover;
  // Preview a sample of the full gallery. The archive contains all selected stickers.
  const images = [...stickers.map(item => ({ src: item.url, title: item.title })), ...($("include-default-stickers").checked ? builtInStickers : [])];
  $("preview-stickers").replaceChildren(...images.slice(0, 9).map(item => {
    const img = node("img"); img.src = item.src; img.alt = item.title; return img;
  }));
  $("preview-sticker-empty").hidden = images.length !== 0;
  const moments = Array.from({ length: 3 }, (_, i) => [value(`moment-title-${i}`), value(`moment-text-${i}`)]).filter(parts => parts.some(Boolean));
  $("preview-moments").hidden = moments.length === 0;
  $("preview-moments").replaceChildren(node("p", "mini-section-label", "01 / LITTLE THINGS"), ...moments.map(([title, text]) => { const story = node("article", "mini-moment"); story.append(node("b", "", title || "给你的心意"), node("p", "", text)); return story; }));
  $("preview-letter").textContent = value("letter").slice(0, 140) + (value("letter").length > 140 ? "…" : "");
  $("preview-sender").textContent = `With love, ${value("sender") || "送礼的人"}`;
}

function updateControls() {
  const provider = value("provider"), needsWorkspace = provider === "qwen";
  $("provider-fields").disabled = !localReady || generating;
  $("reference-file").disabled = generating;
  $("remove-reference").disabled = generating;
  $("sticker-file").disabled = generating || loadingStickers || stickers.length >= MAX_STICKERS;
  $("generate").disabled = !localReady || !reference || !value("api-key") || !$("image-consent").checked || (needsWorkspace && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(value("workspace"))) || generating || loadingPhoto || loadingStickers || stickers.length >= MAX_STICKERS;
  $("generate").textContent = generating ? "正在为你画贴纸…" : "✦ 生成一张动漫贴纸";
  $("export").disabled = exporting || generating || loadingPhoto || loadingStickers;
}

function updateEndpoint() {
  const qwen = value("provider") === "qwen";
  $("provider-endpoint").textContent = qwen ? `https://${value("workspace") || "{WorkspaceId}"}.${value("region")}.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation` : "https://api.openai.com/v1/images/edits";
}

function changeProvider(clearKey = true) {
  const provider = value("provider");
  const qwen = provider === "qwen";
  $("workspace-row").hidden = $("region-row").hidden = !qwen;
  $("model").replaceChildren(...(providerInfo[provider]?.models ?? fallbackModels[provider].models).map(model => { const option = node("option", "", model); option.value = model; return option; }));
  if (clearKey) { $("api-key").value = ""; $("image-consent").checked = false; status("generate-status", ""); }
  updateEndpoint(); updateControls();
}

async function discoverLocal() {
  // The public Pages build never accepts a key or uses an external relay.
  if (location.protocol === "http:" && ["127.0.0.1", "localhost"].includes(location.hostname)) {
    try {
      const response = await fetch("./api/capabilities", { cache: "no-store", credentials: "omit" });
      if (response.ok) {
        const info = await response.json();
        if (info.local === true && Array.isArray(info.providers?.openai?.models) && Array.isArray(info.providers?.qwen?.models)) {
          localReady = true; providerInfo = info.providers;
        }
      }
    } catch { /* No local service; text/asset editing and export remain available. */ }
  }
  $("api-pill").textContent = localReady ? "本地服务已连接" : "网页模式";
  $("api-pill").classList.toggle("active", localReady);
  $("connection-state").textContent = localReady ? "本地工作台 · AI 可用" : "浏览器制作 · 无需登录";
  $("connection-state").classList.toggle("connected", localReady);
  if (localReady) {
    $("api-note").textContent = "你的 Key 只用于本次工作台，不被保存。生成时会从本机向所选服务商发起 HTTPS 请求；不会由模板作者的服务转发。";
  } else {
    const link = node("a", "link-button", "下载源码与运行说明 ↗");
    link.href = "https://github.com/akdddddcccc/love-gift-template";
    link.target = "_blank"; link.rel = "noopener noreferrer";
    $("api-note").replaceChildren(document.createTextNode("此模式可直接编辑和导出网页、手动上传贴纸。需要 AI 生图时，请下载项目，在电脑运行 npm start 后打开本地工作台。"), link);
  }
  changeProvider(false);
}

// Re-encode files on the device to remove source filenames, metadata, and SVG/script content.
async function rasterize(blob, mime, maxSide = 1024) {
  if (blob.size > 15 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(blob.type)) throw new Error("请使用不超过 15 MB 的 JPG、PNG 或 WebP 图片。");
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 40_000_000) throw new Error("图片分辨率过大或无法读取。");
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (mime === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error("无法转换图片。")), mime, .86));
  } finally { URL.revokeObjectURL(url); }
}

function asDataUrl(blob) {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error("无法读取照片。")); reader.readAsDataURL(blob); });
}

function releaseReference() {
  if (reference) URL.revokeObjectURL(reference.url);
  reference = null;
  $("reference-image").removeAttribute("src");
  $("reference-image").hidden = true;
  $("reference-placeholder").hidden = false;
  $("remove-reference").hidden = $("photo-cover-row").hidden = true;
  $("photo-as-cover").checked = false;
  $("image-consent").checked = false;
}

async function loadReference(file) {
  const revision = ++photoRevision;
  loadingPhoto = true; updateControls(); status("photo-status", "正在本地处理照片…");
  try {
    const blob = await rasterize(file, "image/jpeg");
    if (revision !== photoRevision) return;
    if (blob.size > 2 * 1024 * 1024) throw new Error("压缩后的照片仍太大，请重新选择。");
    releaseReference();
    reference = { blob, url: URL.createObjectURL(blob) };
    $("reference-image").src = reference.url;
    $("reference-image").hidden = false;
    $("reference-placeholder").hidden = true;
    $("remove-reference").hidden = $("photo-cover-row").hidden = false;
    status("photo-status", "照片已在本地准备好。默认不会出现在导出的网页中。");
  } catch (error) { if (revision === photoRevision) status("photo-status", error.message || "这张照片无法读取，请重新选择。", true); }
  finally { if (revision === photoRevision) { loadingPhoto = false; renderPreview(); updateControls(); } }
}

function addSticker(blob, title) {
  if (stickers.length >= MAX_STICKERS) throw new Error(`最多添加 ${MAX_STICKERS} 张专属贴纸。`);
  stickers.push({ id: nextStickerId++, blob, url: URL.createObjectURL(blob), title });
  renderGallery();
}

function renderGallery() {
  $("custom-stickers").replaceChildren(...stickers.map(item => {
    const article = node("article", "custom-sticker");
    const img = node("img"); img.src = item.url; img.alt = item.title;
    const name = node("input", "sticker-name"); name.value = item.title; name.maxLength = 30; name.setAttribute("aria-label", "贴纸名称");
    name.addEventListener("change", () => { item.title = name.value.trim() || "专属贴纸"; name.value = item.title; img.alt = item.title; renderPreview(); });
    const actions = node("div", "sticker-card-actions");
    const cover = node("button", "", selectedCover === item.id ? "✓ 当前封面" : "设为封面"); cover.type = "button"; cover.setAttribute("aria-pressed", String(selectedCover === item.id));
    cover.addEventListener("click", () => { selectedCover = selectedCover === item.id ? null : item.id; $("photo-as-cover").checked = false; renderGallery(); });
    const remove = node("button", "", "移除"); remove.type = "button"; remove.setAttribute("aria-label", `移除${item.title}`);
    remove.addEventListener("click", () => { stickers = stickers.filter(sticker => sticker.id !== item.id); if (selectedCover === item.id) selectedCover = null; URL.revokeObjectURL(item.url); renderGallery(); });
    actions.append(cover, remove); article.append(img, name, actions); return article;
  }));
  $("sticker-count").textContent = String(stickers.length);
  renderPreview(); updateControls();
}

async function importStickers(files) {
  loadingStickers = true; updateControls(); status("sticker-status", "正在本地处理贴纸…");
  let added = 0, skipped = 0;
  for (const file of files) {
    if (stickers.length >= MAX_STICKERS) { skipped++; continue; }
    try { addSticker(await rasterize(file, "image/png"), `专属贴纸 ${stickers.length + 1}`); added++; }
    catch { skipped++; }
  }
  status("sticker-status", `已添加 ${added} 张${skipped ? `；${skipped} 张格式、大小不符或超过 ${MAX_STICKERS} 张上限` : ""}。`, !added && skipped > 0);
  loadingStickers = false; updateControls();
}

function fromDataUrl(value) {
  const match = typeof value === "string" && value.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) throw new Error("没有收到可用的图片。");
  const content = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
  if (content.length > 12 * 1024 * 1024) throw new Error("生成的图片过大。");
  return new Blob([content], { type: match[1] });
}

async function generate() {
  if ($("generate").disabled || !reference) return;
  generating = true; updateControls();
  const mood = value("mood");
  status("generate-status", "服务商正在生成图片，通常需要一点时间。此页面不会自动重试。");
  try {
    const image = await asDataUrl(reference.blob);
    const response = await fetch("./api/stickers/generate", {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", credentials: "omit",
      body: JSON.stringify({ provider: value("provider"), model: value("model"), apiKey: value("api-key"), workspace: value("workspace"), region: value("region"), style: value("style"), mood, image, consent: $("image-consent").checked }),
      signal: AbortSignal.timeout(320_000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "生图请求未完成。");
    addSticker(await rasterize(fromDataUrl(result.image), "image/png"), moodNames[mood]);
    status("generate-status", "你的专属贴纸已加入下方相册。可继续换表情、设为封面或导出。");
  } catch (error) {
    status("generate-status", error?.name === "TimeoutError" ? "请求等待超时，服务商可能已经收到；请先确认账户使用记录再重试。" : error?.message || "生成失败，请检查接口设置。", true);
  } finally { generating = false; updateControls(); }
}

function readGift() {
  const recipient = value("recipient") || "亲爱的你", sender = value("sender") || "送礼的人";
  const icons = ["✿", "✧", "♡"], labels = ["一件小事", "一个愿望", "一份心意"];
  const moments = [];
  for (let i = 0; i < 3; i++) {
    const title = value(`moment-title-${i}`), text = value(`moment-text-${i}`);
    if (title || text) moments.push({ icon: icons[i], label: labels[i], title: title || "给你的心意", text });
  }
  // Explicitly build the gift config, not the entire editor state; there is no API field here.
  return {
    demo: false, siteTitle: `Little Gift · 给${recipient}`, recipient, sender,
    occasion: value("occasion") || "JUST FOR YOU", date: value("gift-date"), titleLines: lines(value("headline"), defaults.titleLines), intro: value("intro"),
    theme: { ...palette() }, media: { poster: defaultPoster, posterAlt: "礼物封面", video: "", autoplay: true },
    momentsTitle: "把喜欢留在日常里", moments, stickers: [], letterTitleLines: ["想说的话，", "都藏在这里"],
    letterParagraphs: value("letter").split(/\r?\n[\s\r]*\n/).map(p => p.trim()).filter(Boolean),
    finale: value("finale") || "愿你今天，也特别快乐。", finaleText: "把这束好运带在身边，今天和以后的每一天。", secret: value("secret") || "被喜欢的事物包围，是我送你的愿望。", shareUrl: "",
  };
}

async function fetchAsset(path) {
  const response = await fetch(path, { credentials: "omit" });
  if (!response.ok) throw new Error(`无法读取模板文件：${path}。请刷新页面后重试。`);
  return response.blob();
}

async function exportGift() {
  if ($("export").disabled) return;
  exporting = true; updateControls(); status("export-status", "正在打包你的礼物…");
  try {
    const config = readGift();
    const entries = [];
    // Snapshot the content, not the working inputs or reference files.
    const currentStickers = [...stickers];
    const defaultStickers = $("include-default-stickers").checked ? builtInStickers : [];
    const personalStickers = currentStickers.map((item, i) => {
      const name = `assets/personal/sticker-${String(i + 1).padStart(2, "0")}.png`;
      entries.push({ name, data: item.blob });
      if (selectedCover === item.id) config.media.poster = `./${name}`;
      return { title: item.title, src: `./${name}`, shade: config.theme.pink };
    });
    if (reference && $("photo-as-cover").checked && !selectedCover) {
      entries.push({ name: "assets/personal/cover.jpg", data: reference.blob });
      config.media.poster = "./assets/personal/cover.jpg";
    }
    config.stickers = [...personalStickers, ...defaultStickers];
    if (video) { const name = `assets/personal/hello.${video.type === "video/webm" ? "webm" : "mp4"}`; entries.push({ name, data: video }); config.media.video = `./${name}`; }
    const publicPaths = ["styles.css", "assets/poster.svg", "assets/mark.svg", "LICENSE", ...defaultStickers.map(item => item.src.slice(2))];
    const [htmlBlob, appBlob, ...assets] = await Promise.all(["index.html", "app.js", ...publicPaths].map(fetchAsset));
    const htmlSource = await htmlBlob.text(), appSource = await appBlob.text();
    const html = htmlSource.replace(/<a\b[^>]*data-creator-link[^>]*>[\s\S]*?<\/a>/, "").replace('<script type="module" src="./app.js"></script>', '<script defer src="./config.js"></script>\n  <script defer src="./app.js"></script>');
    const script = appSource.replace(/^import\s*\{\s*giftConfig\s+as\s+config\s*\}\s*from\s*"\.\/config\.js";\s*/, "const config = window.giftConfig;\n");
    if (html === htmlSource || script === appSource) throw new Error("网页模板版本不一致，请刷新后重试。");
    entries.push(
      { name: "index.html", data: html }, { name: "app.js", data: script },
      { name: "config.js", data: `// Your gift. No API settings.\nwindow.giftConfig = ${JSON.stringify(config, null, 2)};\n` },
      ...publicPaths.map((path, i) => ({ name: path, data: assets[i] })),
      { name: "使用说明.txt", data: "Little Gift · 你的专属礼物\n\n1. 解压整个 ZIP（保留 assets 文件夹和其他文件）。\n2. 双击 index.html 即可在浏览器打开。\n3. 如需用链接发送，把整个文件夹上传至静态网站托管服务，或直接将整个 ZIP 私下发送给收礼人。\n4. 本文件包无 API Key、AI 制作工作台、账号或后台。仅包含已选择的网页内容及素材。\n\n注意：公开托管后，知道网址的人也可能访问这些图片、视频和文字。请按授权范围分享。\n" },
    );
    const zip = await makeZip(entries);
    const url = URL.createObjectURL(zip), link = node("a"); link.href = url; link.download = "little-gift.zip";
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    status("export-status", `礼物已打包（${(zip.size / 1024 / 1024).toFixed(1)} MB）。解压后打开 index.html 就好。`);
  } catch (error) { status("export-status", error.message || "导出失败，请重试。", true); }
  finally { exporting = false; updateControls(); }
}

fillDefaults();
changeProvider(false);
renderGallery();
$("editor").addEventListener("input", event => {
  if (!["api-key", "workspace", "region", "model", "provider", "mood", "style", "image-consent"].includes(event.target.id)) renderPreview();
  if (event.target.id === "workspace") updateEndpoint();
  updateControls();
});
$("provider").addEventListener("change", () => changeProvider());
$("region").addEventListener("change", () => { $("image-consent").checked = false; updateEndpoint(); updateControls(); });
$("clear-key").addEventListener("click", () => { $("api-key").value = ""; updateControls(); });
$("reference-file").addEventListener("change", event => { const file = event.target.files[0]; event.target.value = ""; if (file) loadReference(file); });
$("remove-reference").addEventListener("click", () => { ++photoRevision; loadingPhoto = false; releaseReference(); status("photo-status", "参考照片已移除。"); renderPreview(); updateControls(); });
$("photo-as-cover").addEventListener("change", () => { if ($("photo-as-cover").checked) selectedCover = null; renderGallery(); });
$("sticker-file").addEventListener("change", event => { const files = [...event.target.files]; event.target.value = ""; if (files.length) importStickers(files); });
$("video-file").addEventListener("change", event => {
  const file = event.target.files[0]; event.target.value = "";
  if (!file) return;
  if (!["video/mp4", "video/webm"].includes(file.type) || file.size > 35 * 1024 * 1024) { status("video-status", "请选择不超过 35 MB 的 MP4 或 WebM。", true); return; }
  video = file; $("remove-video").hidden = false; status("video-status", "视频已选择，将作为礼物短片导出。"); renderPreview();
});
$("remove-video").addEventListener("click", () => { video = null; $("remove-video").hidden = true; status("video-status", "视频已移除。"); renderPreview(); });
$("generate").addEventListener("click", generate);
$("export").addEventListener("click", exportGift);
// Never persist a photo, an API key or a draft; clear a password if the page is put into a navigation cache.
window.addEventListener("pagehide", () => { $("api-key").value = ""; });
discoverLocal();
