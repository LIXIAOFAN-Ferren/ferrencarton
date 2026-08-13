const STYLE_META = {
  ins: { emoji: "📸" },
  vintage: { emoji: "🎞️" },
  summer: { emoji: "🌊" },
  guofeng: { emoji: "🏮" },
  anime: { emoji: "🎌" },
  pixar3d: { emoji: "🎬" },
  korean_chibi: { emoji: "🐣" },
  watercolor: { emoji: "🖌️" },
  cyberpunk: { emoji: "🌆" },
  pixel: { emoji: "🕹️" },
  minimal_line: { emoji: "✏️" },
  storybook: { emoji: "📖" },
  popart: { emoji: "🎯" },
  clay: { emoji: "🧸" },
};

const DEFAULT_CAPTION = "愿你也如画中一般，被世界温柔以待。";

const dropzone = document.getElementById("dropzone");
const dropzoneHint = document.getElementById("dropzoneHint");
const fileInput = document.getElementById("fileInput");
const previewImg = document.getElementById("previewImg");
const stylesGrid = document.getElementById("stylesGrid");
const extraInput = document.getElementById("extraInput");
const generateBtn = document.getElementById("generateBtn");
const statusMsg = document.getElementById("statusMsg");
const resultBox = document.getElementById("resultBox");
const compareHint = document.getElementById("compareHint");
const themeToggle = document.getElementById("themeToggle");
const historyStrip = document.getElementById("historyStrip");
const historyEmpty = document.getElementById("historyEmpty");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");

const wheelBtn = document.getElementById("wheelBtn");
const compareModeBtn = document.getElementById("compareModeBtn");
const compareModeHint = document.getElementById("compareModeHint");
const multiGenerateBtn = document.getElementById("multiGenerateBtn");
const multiSection = document.getElementById("multiSection");
const multiGrid = document.getElementById("multiGrid");

const resultTools = document.getElementById("resultTools");
const shapeSquareBtn = document.getElementById("shapeSquareBtn");
const shapeCircleBtn = document.getElementById("shapeCircleBtn");
const brightnessRange = document.getElementById("brightnessRange");
const saturateRange = document.getElementById("saturateRange");
const sepiaRange = document.getElementById("sepiaRange");
const downloadBtn = document.getElementById("downloadBtn");
const shareCardBtn = document.getElementById("shareCardBtn");

const revealOverlay = document.getElementById("revealOverlay");
const revealImg = document.getElementById("revealImg");
const revealCaption = document.getElementById("revealCaption");
const revealDownloadBtn = document.getElementById("revealDownloadBtn");
const revealShareBtn = document.getElementById("revealShareBtn");
const revealCloseBtn = document.getElementById("revealCloseBtn");
const confettiCanvas = document.getElementById("confettiCanvas");

const gateOverlay = document.getElementById("gateOverlay");
const gateInput = document.getElementById("gateInput");
const gateSubmitBtn = document.getElementById("gateSubmitBtn");
const gateError = document.getElementById("gateError");

const engineRow = document.getElementById("engineRow");
const engineOpenaiBtn = document.getElementById("engineOpenaiBtn");
const engineGeminiBtn = document.getElementById("engineGeminiBtn");

let selectedEngine = "";

let selectedFile = null;
let selectedStyle = null;
let selectedStyleLabel = "";
let originalDataUrl = null;
let styleLabelMap = {};

let compareMode = false;
let multiSelectedStyles = [];

let currentResultDataUrl = null;
let currentCaption = "";
let currentShape = "square";

let accessCode = localStorage.getItem("cartoonify-access-code") || "";

// 免费托管平台的网关经常有我们改不了的硬超时（比如 Render 大约 100 秒），
// 生成图片一旦超过这个时间，平台会先返回一个 HTML 错误页，直接 res.json() 会因为
// 收到的是 "<!doctype ..." 而报 "Unexpected token '<'"。这里统一兜底成人话提示。
async function safeJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error("服务器响应超时了（免费托管平台对慢请求有硬性超时限制），过一会儿再试一次，或者换个更快的风格试试");
  }
}

// ---------- 访问码 ----------
async function initGate() {
  try {
    const res = await fetch("/api/access-status");
    const data = await res.json();
    if (!data.required) {
      gateOverlay.hidden = true;
      return;
    }
    if (accessCode) {
      const ok = await verifyAccessCode(accessCode);
      if (ok) {
        gateOverlay.hidden = true;
        return;
      }
    }
    gateOverlay.hidden = false;
    gateInput.focus();
  } catch (err) {
    // 状态接口都请求不到，大概率是本地开发，别拦用户
    gateOverlay.hidden = true;
  }
}

async function verifyAccessCode(code) {
  const form = new FormData();
  form.append("access_code", code);
  const res = await fetch("/api/check-access", { method: "POST", body: form });
  const data = await safeJson(res);
  return !!data.ok;
}

async function submitGate() {
  const code = gateInput.value.trim();
  if (!code) return;
  gateSubmitBtn.disabled = true;
  gateError.textContent = "";
  let ok = false;
  try {
    ok = await verifyAccessCode(code);
  } catch (err) {
    gateSubmitBtn.disabled = false;
    gateError.textContent = err.message || "校验失败，请重试";
    return;
  }
  gateSubmitBtn.disabled = false;
  if (ok) {
    accessCode = code;
    localStorage.setItem("cartoonify-access-code", code);
    gateOverlay.hidden = true;
  } else {
    gateError.textContent = "邀请码不对，再试试？";
  }
}
gateSubmitBtn.addEventListener("click", submitGate);
gateInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitGate();
});

// ---------- 主题 ----------
function applyTheme(theme) {
  if (theme === "dark" || theme === "light") {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
  themeToggle.textContent = (document.documentElement.dataset.theme === "dark") ? "☀️" : "🌙";
}

(function initTheme() {
  const saved = localStorage.getItem("cartoonify-theme");
  applyTheme(saved);
})();

themeToggle.addEventListener("click", () => {
  const current = document.documentElement.dataset.theme
    || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next = current === "dark" ? "light" : "dark";
  localStorage.setItem("cartoonify-theme", next);
  applyTheme(next);
});

// ---------- 状态提示 ----------
function setStatus(text, kind) {
  statusMsg.textContent = text || "";
  statusMsg.className = "status-msg" + (kind ? " " + kind : "");
}

function updateGenerateEnabled() {
  generateBtn.disabled = !(selectedFile && selectedStyle);
}

// ---------- 风格加载 ----------
async function loadStyles() {
  const res = await fetch("/api/styles");
  const styles = await res.json();
  stylesGrid.innerHTML = "";
  styles.forEach((s) => {
    styleLabelMap[s.id] = s.label;
    const card = document.createElement("div");
    card.className = "style-card";
    card.dataset.id = s.id;
    const emoji = (STYLE_META[s.id] && STYLE_META[s.id].emoji) || "✨";
    card.innerHTML = `<span class="emoji">${emoji}</span>${s.label}`;
    card.addEventListener("click", () => {
      if (compareMode) {
        toggleMultiSelect(s.id, card);
      } else {
        selectedStyle = s.id;
        selectedStyleLabel = s.label;
        [...stylesGrid.children].forEach((c) => c.classList.remove("selected"));
        card.classList.add("selected");
        updateGenerateEnabled();
      }
    });
    stylesGrid.appendChild(card);
  });
}

// ---------- 生成引擎 ----------
function updateEngineUI() {
  engineOpenaiBtn.classList.toggle("active", selectedEngine === "openai");
  engineGeminiBtn.classList.toggle("active", selectedEngine === "gemini");
}

async function loadEngines() {
  try {
    const res = await fetch("/api/engines");
    const data = await res.json();
    selectedEngine = data.default || "openai";
    if (data.available && data.available.openai && data.available.gemini) {
      engineRow.hidden = false;
      updateEngineUI();
    }
  } catch (err) {
    // 拿不到就都不管，交给后端用默认引擎
  }
}

engineOpenaiBtn.addEventListener("click", () => {
  selectedEngine = "openai";
  updateEngineUI();
});
engineGeminiBtn.addEventListener("click", () => {
  selectedEngine = "gemini";
  updateEngineUI();
});

// ---------- 上传 ----------
function handleFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    setStatus("请上传图片文件", "error");
    return;
  }
  selectedFile = file;
  const reader = new FileReader();
  reader.onload = (e) => {
    originalDataUrl = e.target.result;
    previewImg.src = originalDataUrl;
    previewImg.hidden = false;
    dropzoneHint.hidden = true;
  };
  reader.readAsDataURL(file);
  updateGenerateEnabled();
  updateMultiGenerateBtn();
  setStatus("");
}

dropzone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", (e) => handleFile(e.target.files[0]));

["dragenter", "dragover"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  })
);
["dragleave", "drop"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
  })
);
dropzone.addEventListener("drop", (e) => {
  const file = e.dataTransfer.files && e.dataTransfer.files[0];
  handleFile(file);
});

// ---------- 多风格拼图对比模式 ----------
compareModeBtn.addEventListener("click", () => {
  compareMode = !compareMode;
  compareModeBtn.classList.toggle("active", compareMode);
  compareModeHint.hidden = !compareMode;
  generateBtn.hidden = compareMode;
  multiGenerateBtn.hidden = !compareMode;
  wheelBtn.disabled = compareMode;

  [...stylesGrid.children].forEach((c) => c.classList.remove("selected"));
  multiSelectedStyles = [];
  selectedStyle = null;
  updateMultiGenerateBtn();
  updateGenerateEnabled();
});

function toggleMultiSelect(id, card) {
  const i = multiSelectedStyles.indexOf(id);
  if (i >= 0) {
    multiSelectedStyles.splice(i, 1);
    card.classList.remove("selected");
  } else {
    if (multiSelectedStyles.length >= 3) {
      setStatus("最多同时选 3 个风格对比", "error");
      return;
    }
    multiSelectedStyles.push(id);
    card.classList.add("selected");
  }
  updateMultiGenerateBtn();
}

function updateMultiGenerateBtn() {
  multiGenerateBtn.textContent = `生成拼图对比 (已选 ${multiSelectedStyles.length}/3)`;
  multiGenerateBtn.disabled = !(selectedFile && multiSelectedStyles.length > 0);
}

multiGenerateBtn.addEventListener("click", async () => {
  if (!selectedFile || multiSelectedStyles.length === 0) return;
  multiGenerateBtn.disabled = true;
  multiSection.hidden = false;
  multiGrid.innerHTML = "";
  setStatus(`正在依次生成 ${multiSelectedStyles.length} 种风格...`, "");

  const cells = multiSelectedStyles.map((id) => {
    const cell = document.createElement("div");
    cell.className = "multi-cell";
    cell.innerHTML = `<div class="multi-cell-label">${styleLabelMap[id] || id}</div>
      <div class="multi-cell-body"><div class="spinner"></div></div>`;
    multiGrid.appendChild(cell);
    return cell;
  });

  for (let i = 0; i < multiSelectedStyles.length; i++) {
    const styleId = multiSelectedStyles[i];
    const cell = cells[i];
    try {
      const form = new FormData();
      form.append("image", selectedFile);
      form.append("style", styleId);
      form.append("with_caption", "0");
      if (selectedEngine) form.append("engine", selectedEngine);
      if (accessCode) form.append("access_code", accessCode);
      if (extraInput.value.trim()) form.append("extra", extraInput.value.trim());

      const res = await fetch("/api/cartoonify", { method: "POST", body: form });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "生成失败");

      cell.querySelector(".multi-cell-body").innerHTML = `<img src="${data.image}" alt="${styleLabelMap[styleId]}" />`;
      const dl = document.createElement("a");
      dl.href = data.image;
      dl.download = `cartoonified-${styleId}.png`;
      dl.className = "text-btn";
      dl.textContent = "下载这张";
      dl.style.display = "block";
      dl.style.marginTop = "6px";
      cell.appendChild(dl);

      saveHistoryItem({
        id: `${Date.now()}-${styleId}-${Math.random().toString(36).slice(2, 6)}`,
        ts: Date.now(),
        style: styleId,
        label: styleLabelMap[styleId],
        before: originalDataUrl,
        after: data.image,
        caption: "",
      }).then(renderHistory);
    } catch (err) {
      cell.querySelector(".multi-cell-body").innerHTML = `<div class="result-placeholder">失败：${err.message}</div>`;
    }
  }

  setStatus("拼图对比生成完成", "ok");
  multiGenerateBtn.disabled = !(selectedFile && multiSelectedStyles.length > 0);
});

// ---------- 手气不错（随机抽风格） ----------
function spinWheel() {
  if (compareMode) {
    setStatus("拼图对比模式下暂不支持手气不错，先退出对比模式", "error");
    return;
  }
  const cards = [...stylesGrid.children];
  if (!cards.length) return;

  wheelBtn.disabled = true;
  let idx = Math.floor(Math.random() * cards.length);
  let step = 0;
  const totalSteps = 16 + Math.floor(Math.random() * 6);

  function tick() {
    cards.forEach((c) => c.classList.remove("wheel-active"));
    idx = (idx + 1) % cards.length;
    cards[idx].classList.add("wheel-active");
    step++;
    if (step < totalSteps) {
      const delay = 60 + (step / totalSteps) * 180;
      setTimeout(tick, delay);
    } else {
      setTimeout(() => {
        cards[idx].classList.remove("wheel-active");
        cards[idx].click();
        wheelBtn.disabled = false;
      }, 200);
    }
  }
  tick();
}
wheelBtn.addEventListener("click", spinWheel);

// ---------- 对比滑块 ----------
function renderCompare(beforeSrc, afterSrc) {
  resultBox.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "compare-wrap";
  wrap.innerHTML = `
    <img class="compare-img after" src="${afterSrc}" alt="卡通图" />
    <span class="compare-label after">卡通</span>
    <div class="compare-before-wrap">
      <img class="compare-img before" src="${beforeSrc}" alt="原图" />
    </div>
    <span class="compare-label before">原图</span>
    <div class="compare-handle"></div>
  `;
  resultBox.appendChild(wrap);
  compareHint.hidden = false;
  resultTools.hidden = false;
  downloadBtn.hidden = false;
  shareCardBtn.hidden = false;

  const beforeWrap = wrap.querySelector(".compare-before-wrap");
  const handle = wrap.querySelector(".compare-handle");
  const beforeImg = wrap.querySelector(".compare-img.before");

  function syncBeforeWidth() {
    beforeImg.style.width = wrap.clientWidth + "px";
  }
  syncBeforeWidth();
  window.addEventListener("resize", syncBeforeWidth);

  function setPosition(clientX) {
    const rect = wrap.getBoundingClientRect();
    let pct = ((clientX - rect.left) / rect.width) * 100;
    pct = Math.max(0, Math.min(100, pct));
    beforeWrap.style.width = pct + "%";
    handle.style.left = pct + "%";
  }

  let dragging = false;
  wrap.addEventListener("mousedown", (e) => { dragging = true; setPosition(e.clientX); });
  window.addEventListener("mousemove", (e) => { if (dragging) setPosition(e.clientX); });
  window.addEventListener("mouseup", () => { dragging = false; });

  wrap.addEventListener("touchstart", (e) => { dragging = true; setPosition(e.touches[0].clientX); }, { passive: true });
  wrap.addEventListener("touchmove", (e) => { if (dragging) setPosition(e.touches[0].clientX); }, { passive: true });
  wrap.addEventListener("touchend", () => { dragging = false; });

  applyLiveFilter();
  updateShapeUI();
}

// ---------- 圆形头像 / 方形预览 ----------
function updateShapeUI() {
  resultBox.classList.toggle("as-avatar", currentShape === "circle");
  shapeSquareBtn.classList.toggle("active", currentShape === "square");
  shapeCircleBtn.classList.toggle("active", currentShape === "circle");
}
shapeSquareBtn.addEventListener("click", () => { currentShape = "square"; updateShapeUI(); });
shapeCircleBtn.addEventListener("click", () => { currentShape = "circle"; updateShapeUI(); });

// ---------- 效果强度微调 ----------
function getFilterCss() {
  return `brightness(${brightnessRange.value}%) saturate(${saturateRange.value}%) sepia(${sepiaRange.value}%)`;
}
function applyLiveFilter() {
  const img = resultBox.querySelector(".compare-img.after");
  if (img) img.style.filter = getFilterCss();
}
function resetFilters() {
  brightnessRange.value = 100;
  saturateRange.value = 100;
  sepiaRange.value = 0;
  applyLiveFilter();
}
[brightnessRange, saturateRange, sepiaRange].forEach((r) => r.addEventListener("input", applyLiveFilter));

// ---------- 生成最终图片（形状 + 滤镜烘焙） ----------
function composeFinalImage({ srcDataUrl, shape, filterCss }) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (shape === "circle") {
        ctx.save();
        ctx.beginPath();
        ctx.arc(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) / 2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
      }
      ctx.filter = filterCss || "none";
      ctx.drawImage(img, 0, 0);
      if (shape === "circle") ctx.restore();
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = reject;
    img.src = srcDataUrl;
  });
}

async function downloadCurrent() {
  if (!currentResultDataUrl) return;
  const out = await composeFinalImage({ srcDataUrl: currentResultDataUrl, shape: currentShape, filterCss: getFilterCss() });
  const a = document.createElement("a");
  a.href = out;
  a.download = "cartoonified.png";
  a.click();
}
downloadBtn.addEventListener("click", downloadCurrent);
revealDownloadBtn.addEventListener("click", downloadCurrent);

// ---------- 分享卡片 ----------
function wrapCanvasText(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function composeShareCard() {
  if (!currentResultDataUrl) return;
  setStatus("正在生成分享卡片...", "");

  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = currentResultDataUrl;
  });

  const cardW = 720;
  const imgW = cardW - 80;
  const imgH = imgW * (img.height / img.width);
  const font = '22px "STKaiti", "KaiTi", "华文楷体", "Kaiti SC", serif';

  const measure = document.createElement("canvas").getContext("2d");
  measure.font = font;
  const captionText = currentCaption || DEFAULT_CAPTION;
  const lines = wrapCanvasText(measure, captionText, cardW - 100);
  const lineHeight = 32;
  const captionH = lines.length * lineHeight + 16;

  const cardH = 50 + imgH + 36 + captionH + 50;
  const canvas = document.createElement("canvas");
  canvas.width = cardW;
  canvas.height = cardH;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 0, cardH);
  grad.addColorStop(0, "#fff7f2");
  grad.addColorStop(1, "#ffe4d9");
  ctx.fillStyle = grad;
  roundRect(ctx, 0, 0, cardW, cardH, 26);
  ctx.fill();

  ctx.save();
  roundRect(ctx, 40, 40, imgW, imgH, 16);
  ctx.clip();
  ctx.filter = getFilterCss();
  ctx.drawImage(img, 40, 40, imgW, imgH);
  ctx.restore();
  ctx.filter = "none";

  ctx.fillStyle = "#3a2b22";
  ctx.font = font;
  ctx.textAlign = "center";
  let ty = 40 + imgH + 46;
  lines.forEach((line) => {
    ctx.fillText(line, cardW / 2, ty);
    ty += lineHeight;
  });

  ctx.fillStyle = "#a08b7d";
  ctx.font = '15px "STKaiti", "KaiTi", sans-serif';
  ctx.fillText("🎨 Ferren的卡通馆", cardW / 2, cardH - 22);

  const out = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = out;
  a.download = "share-card.png";
  a.click();
  setStatus("分享卡片已生成并下载", "ok");
}
shareCardBtn.addEventListener("click", composeShareCard);
revealShareBtn.addEventListener("click", composeShareCard);

// ---------- 抽奖式揭晓弹窗 ----------
function fireConfetti() {
  const canvas = confettiCanvas;
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ["#ff6b4a", "#ffd166", "#06d6a0", "#4cc9f0", "#f72585"];
  const particles = Array.from({ length: 140 }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 240,
    y: canvas.height * 0.35,
    vx: (Math.random() - 0.5) * 11,
    vy: Math.random() * -15 - 4,
    size: Math.random() * 6 + 4,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * 360,
    vr: (Math.random() - 0.5) * 20,
  }));
  let frame = 0;
  const maxFrames = 110;
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach((p) => {
      p.vy += 0.35;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    });
    frame++;
    if (frame < maxFrames) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  tick();
}

function openReveal(imgSrc, caption) {
  revealImg.src = imgSrc;
  revealCaption.textContent = caption || DEFAULT_CAPTION;
  revealOverlay.hidden = false;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => revealOverlay.classList.add("show"));
  });
  fireConfetti();
}
function closeReveal() {
  revealOverlay.classList.remove("show");
  setTimeout(() => { revealOverlay.hidden = true; }, 250);
}
revealCloseBtn.addEventListener("click", closeReveal);
revealOverlay.addEventListener("click", (e) => {
  if (e.target === revealOverlay) closeReveal();
});

// ---------- 历史记录 (IndexedDB) ----------
const HISTORY_DB = "cartoonify-history";
const HISTORY_STORE = "items";
const HISTORY_MAX = 12;

function openHistoryDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HISTORY_DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(HISTORY_STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveHistoryItem(item) {
  const db = await openHistoryDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, "readwrite");
    tx.objectStore(HISTORY_STORE).put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  await trimHistory();
}

async function getAllHistory() {
  const db = await openHistoryDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, "readonly");
    const req = tx.objectStore(HISTORY_STORE).getAll();
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.ts - a.ts));
    req.onerror = () => reject(req.error);
  });
}

async function deleteHistoryItem(id) {
  const db = await openHistoryDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, "readwrite");
    tx.objectStore(HISTORY_STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function clearAllHistory() {
  const db = await openHistoryDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, "readwrite");
    tx.objectStore(HISTORY_STORE).clear();
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function trimHistory() {
  const all = await getAllHistory();
  if (all.length > HISTORY_MAX) {
    for (const item of all.slice(HISTORY_MAX)) {
      await deleteHistoryItem(item.id);
    }
  }
}

async function renderHistory() {
  const all = await getAllHistory();
  historyStrip.querySelectorAll(".history-item").forEach((el) => el.remove());
  historyEmpty.hidden = all.length > 0;
  clearHistoryBtn.hidden = all.length === 0;

  all.forEach((item) => {
    const el = document.createElement("div");
    el.className = "history-item";
    el.innerHTML = `
      <img src="${item.after}" alt="${item.label}" />
      <div class="history-label">${item.label}</div>
      <button class="history-del" title="删除">×</button>
    `;
    el.querySelector("img").addEventListener("click", () => {
      originalDataUrl = item.before;
      currentResultDataUrl = item.after;
      currentCaption = item.caption || "";
      currentShape = "square";
      resetFilters();
      renderCompare(item.before, item.after);
      setStatus(`已加载历史记录：${item.label}`, "ok");
    });
    el.querySelector(".history-del").addEventListener("click", async (e) => {
      e.stopPropagation();
      await deleteHistoryItem(item.id);
      renderHistory();
    });
    historyStrip.appendChild(el);
  });
}

clearHistoryBtn.addEventListener("click", async () => {
  await clearAllHistory();
  renderHistory();
});

// ---------- 生成 ----------
generateBtn.addEventListener("click", async () => {
  if (!selectedFile || !selectedStyle) return;

  generateBtn.disabled = true;
  setStatus("正在生成，可能需要 10~40 秒...", "");
  resultTools.hidden = true;
  downloadBtn.hidden = true;
  shareCardBtn.hidden = true;
  compareHint.hidden = true;
  resultBox.innerHTML = '<div class="spinner"></div>';

  try {
    const form = new FormData();
    form.append("image", selectedFile);
    form.append("style", selectedStyle);
    if (selectedEngine) form.append("engine", selectedEngine);
    if (accessCode) form.append("access_code", accessCode);
    if (extraInput.value.trim()) form.append("extra", extraInput.value.trim());

    const res = await fetch("/api/cartoonify", { method: "POST", body: form });
    const data = await safeJson(res);

    if (res.status === 401) {
      gateOverlay.hidden = false;
      gateError.textContent = "邀请码已失效，请重新输入";
      throw new Error(data.error || "访问码不正确");
    }
    if (!res.ok) {
      throw new Error(data.error || "生成失败");
    }

    currentResultDataUrl = data.image;
    currentCaption = data.caption || "";
    currentShape = "square";
    resetFilters();
    renderCompare(originalDataUrl, data.image);

    setStatus("生成完成", "ok");
    openReveal(data.image, currentCaption);

    saveHistoryItem({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ts: Date.now(),
      style: selectedStyle,
      label: selectedStyleLabel,
      before: originalDataUrl,
      after: data.image,
      caption: currentCaption,
    }).then(renderHistory);
  } catch (err) {
    resultBox.innerHTML = '<div class="result-placeholder">生成失败</div>';
    setStatus(err.message || "生成失败，请重试", "error");
  } finally {
    updateGenerateEnabled();
  }
});

loadStyles();
loadEngines();
renderHistory();
initGate();
