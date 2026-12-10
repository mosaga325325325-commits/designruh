/**
 * Minimal Unified Pure-Photo Protected Canvas Gallery
 * Decodes XOR-scrambled image records into memory (ImageBitmap) and draws
 * directly onto <canvas> at full native resolution (zero <img> tags or URLs).
 */
(function () {
  "use strict";

  function normalizeVault(val) {
    if (Array.isArray(val)) return val;
    if (val && typeof val === "object") return [val];
    return [];
  }

  const exteriorRaw = normalizeVault(window.__SAAD_EXTERIOR_VAULT__);
  const interiorRaw = normalizeVault(window.__SAAD_INTERIOR_VAULT__);

  try {
    window.__SAAD_EXTERIOR_VAULT__ = null;
    window.__SAAD_INTERIOR_VAULT__ = null;
  } catch (_) {}

  const allRecords = [...exteriorRaw, ...interiorRaw];
  const bitmapCache = new Map();
  const frameCanvases = new Map();

  const galleryGrid = document.getElementById("gallery-grid");
  const lightboxEl = document.getElementById("lightbox");
  const lightboxCanvas = document.getElementById("lightbox-canvas");
  const prevShotBtn = document.getElementById("prev-shot-btn");
  const nextShotBtn = document.getElementById("next-shot-btn");
  const closeBtn = document.getElementById("lightbox-close-btn");

  let activeIndex = -1;

  function decodeBase64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function reverseString(str) {
    let out = "";
    for (let i = str.length - 1; i >= 0; i--) {
      out += str[i];
    }
    return out;
  }

  async function decodeRecordToBitmap(record) {
    if (bitmapCache.has(record.id)) {
      return bitmapCache.get(record.id);
    }

    const keyBytes = decodeBase64ToBytes(record.k);
    const normalB64 = reverseString(record.p);
    const scrambled = decodeBase64ToBytes(normalB64);

    const klen = keyBytes.length;
    for (let i = 0; i < scrambled.length; i++) {
      scrambled[i] ^= keyBytes[i % klen];
    }

    const blob = new Blob([scrambled], { type: record.mime || "image/jpeg" });
    scrambled.fill(0);
    keyBytes.fill(0);

    const bitmap = await createImageBitmap(blob);
    record.p = "";
    record.k = "";
    bitmapCache.set(record.id, bitmap);
    return bitmap;
  }

  function drawCornerSignature(ctx, width, height) {
    ctx.save();
    const fontSize = Math.max(11, Math.round(width * 0.012));
    ctx.font = `600 ${fontSize}px "Cairo", sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.shadowColor = "rgba(0, 0, 0, 0.7)";
    ctx.shadowBlur = 5;
    ctx.fillStyle = "rgba(243, 241, 236, 0.24)";
    ctx.fillText(
      "عمارة سعد البقمي التجارية",
      Math.round(width * 0.016),
      height - Math.round(height * 0.02)
    );
    ctx.restore();
  }

  function clearCanvas(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#0b0c0e";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function renderBitmapToCanvas(canvas, bitmap) {
    if (!canvas || !bitmap) return;
    if (window.__SAAD_SHIELD__ && window.__SAAD_SHIELD__.isShielded()) {
      clearCanvas(canvas);
      return;
    }
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height);
    drawCornerSignature(ctx, bitmap.width, bitmap.height);
  }

  function clearAllCanvases() {
    frameCanvases.forEach((c) => clearCanvas(c));
    clearCanvas(lightboxCanvas);
  }

  function repaintAllCanvases() {
    frameCanvases.forEach((canvas, id) => {
      const bmp = bitmapCache.get(id);
      if (bmp) renderBitmapToCanvas(canvas, bmp);
    });
    if (!lightboxEl.classList.contains("is-hidden") && activeIndex >= 0) {
      const rec = allRecords[activeIndex];
      const bmp = rec && bitmapCache.get(rec.id);
      if (bmp) renderBitmapToCanvas(lightboxCanvas, bmp);
    }
  }

  async function renderGallery() {
    frameCanvases.clear();
    galleryGrid.innerHTML = "";

    const fragment = document.createDocumentFragment();
    allRecords.forEach((rec, idx) => {
      const frame = document.createElement("div");
      frame.className = "shot-frame";
      frame.tabIndex = 0;

      const canvas = document.createElement("canvas");
      canvas.className = "shot-canvas";
      canvas.width = rec.width;
      canvas.height = rec.height;
      frameCanvases.set(rec.id, canvas);

      frame.appendChild(canvas);
      frame.addEventListener("click", () => openLightbox(idx));
      frame.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openLightbox(idx);
        }
      });

      fragment.appendChild(frame);
    });

    galleryGrid.appendChild(fragment);

    for (const rec of allRecords) {
      try {
        const bitmap = await decodeRecordToBitmap(rec);
        const canvas = frameCanvases.get(rec.id);
        if (canvas) {
          renderBitmapToCanvas(canvas, bitmap);
        }
      } catch (err) {
        console.error("Decode error:", rec.id, err);
      }
    }
  }

  async function selectLightboxIndex(index) {
    if (allRecords.length === 0) return;
    activeIndex = (index + allRecords.length) % allRecords.length;
    const rec = allRecords[activeIndex];
    const bitmap = await decodeRecordToBitmap(rec);
    renderBitmapToCanvas(lightboxCanvas, bitmap);
  }

  async function openLightbox(index) {
    lightboxEl.classList.remove("is-hidden");
    document.body.style.overflow = "hidden";
    await selectLightboxIndex(index);
  }

  function closeLightbox() {
    lightboxEl.classList.add("is-hidden");
    document.body.style.overflow = "";
    activeIndex = -1;
    clearCanvas(lightboxCanvas);
  }

  closeBtn.addEventListener("click", closeLightbox);
  lightboxEl.addEventListener("click", (e) => {
    if (e.target === lightboxEl || e.target.id === "canvas-viewport") {
      closeLightbox();
    }
  });
  prevShotBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    selectLightboxIndex(activeIndex - 1);
  });
  nextShotBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    selectLightboxIndex(activeIndex + 1);
  });

  window.addEventListener("keydown", (e) => {
    if (lightboxEl.classList.contains("is-hidden")) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowRight") selectLightboxIndex(activeIndex - 1);
    else if (e.key === "ArrowLeft") selectLightboxIndex(activeIndex + 1);
  });

  window.addEventListener("saad:shield-engaged", clearAllCanvases);
  window.addEventListener("saad:shield-released", repaintAllCanvases);

  renderGallery();
})();
