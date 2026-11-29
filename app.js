import { giftConfig as config } from "./config.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const asText = (value, fallback = "") => typeof value === "string" ? value : fallback;

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = asText(value);
}

function setLines(selector, values) {
  const element = $(selector);
  if (!element || !Array.isArray(values) || !values.length) return;
  element.replaceChildren(...values.map(value => {
    const span = document.createElement("span");
    span.className = "title-line";
    span.textContent = asText(value);
    return span;
  }));
}

function setTheme(theme = {}) {
  const mapping = { paper: "--paper", accent: "--accent", accentDark: "--accent-dark", ink: "--ink", pink: "--pink" };
  for (const [key, variable] of Object.entries(mapping)) {
    const color = theme[key];
    if (typeof color === "string" && CSS.supports("color", color)) {
      document.documentElement.style.setProperty(variable, color);
    }
  }
  if (typeof theme.paper === "string" && CSS.supports("color", theme.paper)) {
    $('meta[name="theme-color"]').content = theme.paper;
  }
  document.body.toggleAttribute("data-custom-theme", typeof theme.accent === "string" && theme.accent !== "#d82a66");
}

// Only media under this site's assets folder is rendered. The demo has no external requests.
function mediaUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const root = new URL("./assets/", document.baseURI);
    const url = new URL(value, document.baseURI);
    if (url.protocol !== root.protocol || url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return "";
    return url.href;
  } catch {
    return "";
  }
}

function createElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = asText(text);
  return node;
}

function renderCopy() {
  document.title = asText(config.siteTitle, document.title);
  setTheme(config.theme);
  setText("[data-occasion]", config.occasion);
  setText("[data-recipient]", `To: ${asText(config.recipient, "亲爱的你")}`);
  setLines("[data-title]", config.titleLines);
  setText("[data-intro]", config.intro);
  setText("[data-date]", config.date);
  setText("[data-moments-title]", config.momentsTitle);
  setLines("[data-letter-title]", config.letterTitleLines);
  setText("[data-letter-recipient]", config.recipient);
  setText("[data-signature]", `With love, ${asText(config.sender, "送礼的人")}`);
  setText("[data-finale]", config.finale);
  setText("[data-finale-text]", config.finaleText);
  setText("[data-secret]", config.secret);
  setText("[data-sender]", config.sender);
  const paragraphs = Array.isArray(config.letterParagraphs) ? config.letterParagraphs : [];
  $("[data-letter-paragraphs]").replaceChildren(...paragraphs.map(line => createElement("p", "", line)));
  if (!config.demo) {
    for (const element of $$('[data-demo-label], [data-demo-footer], .aside-note')) element.hidden = true;
  }
  $('[data-creator-link]')?.toggleAttribute('hidden', !config.demo);
}

function renderMoments() {
  const moments = Array.isArray(config.moments) ? config.moments : [];
  const container = $("[data-moments]");
  container.replaceChildren(...moments.map(item => {
    const card = createElement("article", "moment");
    const icon = createElement("span", "moment-icon", item.icon);
    icon.setAttribute("aria-hidden", "true");
    card.append(icon, createElement("span", "moment-label", item.label), createElement("h3", "", item.title), createElement("p", "", item.text));
    return card;
  }));
  if (!moments.length) { $("#moments").hidden = true; $('nav a[href="#moments"]').hidden = true; }
}

const dialog = $("[data-modal]");
const modalImage = $("[data-modal-img]");
const modalTitle = $("[data-modal-title]");
const modalDownload = $("[data-modal-download]");
let priorFocus = null;
const stickers = (Array.isArray(config.stickers) ? config.stickers : []).map(item => ({
  title: asText(item?.title, "小贴纸"),
  src: mediaUrl(item?.src),
  shade: typeof item?.shade === "string" && CSS.supports("color", item.shade) ? item.shade : "#ffe3ec",
})).filter(item => item.src);

function openSticker(index) {
  const item = stickers[index];
  if (!item || dialog.open) return;
  priorFocus = document.activeElement;
  modalImage.src = item.src;
  modalImage.alt = item.title;
  modalTitle.textContent = item.title;
  modalDownload.href = item.src;
  modalDownload.download = new URL(item.src).pathname.split("/").at(-1);
  dialog.style.setProperty("--modal-shade", item.shade);
  dialog.showModal();
  $("[data-close]").focus();
}

function renderStickers() {
  const grid = $("[data-stickers]");
  grid.replaceChildren(...stickers.map((item, index) => {
    const card = createElement("button", "sticker-card");
    card.type = "button";
    card.setAttribute("aria-label", `预览${item.title}`);
    card.dataset.sticker = String(index);
    card.style.setProperty("--sticker-shade", item.shade);
    const surface = createElement("span", "sticker-surface");
    const image = document.createElement("img");
    image.src = item.src;
    image.alt = "";
    image.loading = "lazy";
    surface.append(image);
    card.append(surface, createElement("span", "sticker-title", item.title));
    card.addEventListener("click", () => openSticker(index));
    return card;
  }));
  if (!stickers.length) { $("#stickers").hidden = true; $('nav a[href="#stickers"]').hidden = true; }
  $("[data-shuffle]").addEventListener("click", () => {
    if (stickers.length) openSticker(Math.floor(Math.random() * stickers.length));
  });
  $("[data-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => {
    modalImage.removeAttribute("src");
    if (priorFocus instanceof HTMLElement && priorFocus.isConnected) priorFocus.focus();
  });
}

const heroArt = $(".hero-art");
const poster = $("[data-poster]");
const video = $("[data-hero-video]");
const playButton = $("[data-play-video]");
const soundButton = $("[data-sound-toggle]");
const replayButton = $("[data-replay-video]");

function videoState(state) {
  heroArt.dataset.mediaState = state;
  playButton.hidden = state !== "ready" && state !== "paused";
  soundButton.hidden = state !== "playing";
  replayButton.hidden = state !== "ended";
}

async function playVideo() {
  try {
    await video.play();
    videoState("playing");
  } catch {
    // Autoplay may be blocked; leave an explicit play control and the poster.
    videoState("ready");
  }
}

function syncSound() {
  const muted = video.muted;
  soundButton.setAttribute("aria-pressed", String(!muted));
  soundButton.setAttribute("aria-label", muted ? "打开视频声音" : "关闭视频声音");
  $("[data-muted-icon]").toggleAttribute("hidden", !muted);
  $("[data-sound-icon]").toggleAttribute("hidden", muted);
}

function setupHero() {
  const media = config.media ?? {};
  const configuredPoster = mediaUrl(media.poster);
  if (configuredPoster) poster.src = configuredPoster;
  poster.alt = asText(media.posterAlt, "礼物海报");
  poster.addEventListener("error", () => {
    const fallback = mediaUrl("./assets/poster.svg");
    if (poster.src !== fallback) poster.src = fallback;
  });
  const source = mediaUrl(media.video);
  if (!source) { videoState("poster"); return; }
  video.poster = poster.src;
  video.muted = true;
  video.defaultMuted = true;
  video.autoplay = false; // autoplay is controlled below to respect reduced motion.
  video.playsInline = true;
  video.addEventListener("playing", () => videoState("playing"));
  video.addEventListener("pause", () => { if (!video.ended && heroArt.dataset.mediaState === "playing") videoState("paused"); });
  video.addEventListener("ended", () => videoState("ended"));
  video.addEventListener("error", () => videoState("unavailable"));
  video.addEventListener("volumechange", syncSound);
  soundButton.addEventListener("click", () => { video.muted = !video.muted; syncSound(); });
  playButton.addEventListener("click", playVideo);
  replayButton.addEventListener("click", () => { video.currentTime = 0; playVideo(); });
  syncSound();
  video.src = source;
  videoState("ready");
  if (media.autoplay !== false && !reducedMotion.matches) playVideo();
}

function celebrate() {
  setText("[data-celebration-feedback]", "送你一份特别的祝福！");
  if (reducedMotion.matches) return;
  const layer = $("[data-confetti-layer]");
  if (layer.childElementCount > 60) return;
  const box = $("[data-confetti]").getBoundingClientRect();
  const colors = ["#d82a66", "#ff84b8", "#f7c95d", "#93c9a0", "#9a90e8", "#fff"];
  for (let index = 0; index < 42; index++) {
    const piece = createElement("span", "confetti-piece");
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    piece.style.left = `${x}px`;
    piece.style.top = `${y}px`;
    piece.style.background = colors[index % colors.length];
    layer.append(piece);
    const dx = (Math.random() - .5) * Math.min(window.innerWidth, 650);
    const rise = 90 + Math.random() * 220;
    const spin = (Math.random() - .5) * 850;
    const fall = Math.min(window.innerHeight - y + 35, 390);
    const animation = piece.animate([
      { transform: "translate(0,0) rotate(0)", opacity: 1 },
      { transform: `translate(${dx * .6}px,${-rise}px) rotate(${spin * .45}deg)`, opacity: 1, offset: .46 },
      { transform: `translate(${dx}px,${fall}px) rotate(${spin}deg)`, opacity: 0 },
    ], { duration: 1050 + Math.random() * 450, easing: "cubic-bezier(.12,.68,.35,1)", fill: "forwards" });
    animation.finished.catch(() => {}).finally(() => piece.remove());
  }
}

function setupLetter() {
  const toggle = $("[data-open-letter]");
  const paper = $("[data-letter-paper]");
  toggle.addEventListener("click", () => {
    const open = paper.hidden;
    paper.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "收起信件" : "♡ 打开信封";
    $(".letter-frame").classList.toggle("is-open", open);
  });
}

function getShareUrl() {
  try {
    const url = new URL(asText(config.shareUrl) || location.href);
    if (url.protocol !== "https:" && url.protocol !== "http:") return location.href;
    url.hash = "";
    return url.href;
  } catch { return location.href; }
}

async function copyShareLink() {
  if (location.protocol === "file:" && !asText(config.shareUrl)) {
    setText("[data-copy-feedback]", "这是本地礼物文件。部署后即可复制公开链接；或者直接分享整个礼物文件夹。");
    return;
  }
  const url = getShareUrl();
  const feedback = $("[data-copy-feedback]");
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
    else throw new Error("Clipboard API unavailable");
    feedback.textContent = "链接已复制，可以送给你的重要的人啦。";
  } catch {
    const field = document.createElement("textarea");
    field.value = url;
    field.setAttribute("aria-label", "礼物链接");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    try {
      if (!document.execCommand("copy")) throw new Error("Copy failed");
      feedback.textContent = "链接已复制。";
    } catch {
      feedback.textContent = `请手动复制：${url}`;
    } finally {
      field.remove();
      $("[data-copy-share]").focus();
    }
  }
}

function setupEasterEgg() {
  const toggle = $("[data-easter-toggle]");
  const egg = $("[data-easter-egg]");
  const setOpen = (open) => {
    egg.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "收起小彩蛋" : "还有一份小彩蛋 ✧";
  };
  toggle.addEventListener("click", () => setOpen(egg.hidden));
  // Retain the original site's playful bottom-pull gesture, with a keyboard-friendly button above.
  let startY = 0;
  window.addEventListener("touchstart", event => { startY = event.touches[0]?.clientY ?? 0; }, { passive: true });
  window.addEventListener("touchmove", event => {
    const y = event.touches[0]?.clientY ?? startY;
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3;
    if (atBottom && startY - y > 35 && egg.hidden) setOpen(true);
  }, { passive: true });
}

renderCopy();
renderMoments();
renderStickers();
setupHero();
setupLetter();
setupEasterEgg();
$("[data-confetti]").addEventListener("click", celebrate);
$("[data-copy-share]").addEventListener("click", copyShareLink);
