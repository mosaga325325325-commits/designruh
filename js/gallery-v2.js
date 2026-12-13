(async function () {
  "use strict";
  const grid = document.getElementById("gallery-grid");
  const appShell = document.getElementById("app-shell");
  const pinDialog = document.getElementById("image-pin-dialog");
  const pinForm = document.getElementById("image-pin-form");
  const pinInput = document.getElementById("image-pin");
  const pinError = document.getElementById("image-pin-error");
  const pinSubmit = document.getElementById("image-pin-submit");
  const lightbox = document.getElementById("lightbox");
  const lightCanvas = document.getElementById("lightbox-canvas");
  const closeButton = document.getElementById("lightbox-close-btn");
  const previousButton = document.getElementById("prev-shot-btn");
  const nextButton = document.getElementById("next-shot-btn");
  const status = document.getElementById("gallery-status");
  const counter = document.getElementById("lightbox-counter");
  const previews = new Map(), frames = new Map();
  let records = [], pinLock, pinRequest = null;
  let active = -1, fullKey = null, fullBitmap = null, fullLoad = null, returnFocus = null;
  const shielded = () => window.__SAAD_SHIELD__?.isShielded();
  function clear(canvas) {
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  }
  function draw(canvas, bitmap) {
    if (shielded()) { clear(canvas); return; }
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d", { alpha: false }).drawImage(bitmap, 0, 0);
  }
  async function decodeImage(blob) {
    if (typeof createImageBitmap === "function") return createImageBitmap(blob);
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally { URL.revokeObjectURL(url); }
  }
  function base64Bytes(value) {
    return Uint8Array.from(atob(value), character => character.charCodeAt(0));
  }
  async function unlock(pin) {
    const { subtle } = window.crypto;
    const password = await subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
    const wrappingKey = await subtle.deriveKey({
      name: "PBKDF2", hash: "SHA-256", salt: base64Bytes(pinLock.salt), iterations: pinLock.iterations,
    }, password, { name: "AES-GCM", length: 256 }, false, ["unwrapKey"]);
    return subtle.unwrapKey("raw", base64Bytes(pinLock.wrappedKey), wrappingKey, {
      name: "AES-GCM", iv: base64Bytes(pinLock.iv),
    }, "AES-GCM", false, ["decrypt"]);
  }
  async function decodeFull(record, key, signal) {
    const response = await fetch(record.full, { signal });
    if (!response.ok) throw new Error(`Original ${record.id}: ${response.status}`);
    // Each file begins with its 12-byte AES-GCM IV, followed by ciphertext and tag.
    const encrypted = await response.arrayBuffer();
    const png = await window.crypto.subtle.decrypt({
      name: "AES-GCM", iv: new Uint8Array(encrypted, 0, 12),
    }, key, new Uint8Array(encrypted, 12));
    try { return await decodeImage(new Blob([png], { type: "image/png" })); }
    finally { new Uint8Array(png).fill(0); }
  }
  async function loadFrame(record) {
    const { frame, canvas, message } = frames.get(record.id);
    if (previews.has(record.id) || frame.getAttribute("aria-busy") === "true") return;
    frame.setAttribute("aria-busy", "true");
    message.textContent = "جارٍ تحميل الصورة…";
    try {
      const response = await fetch(record.preview);
      if (!response.ok) throw new Error(`Preview ${record.id}: ${response.status}`);
      const bitmap = await decodeImage(await response.blob());
      previews.set(record.id, bitmap);
      draw(canvas, bitmap);
      message.hidden = true;
    } catch (error) {
      message.textContent = "تعذّر تحميل الصورة. اضغط لإعادة المحاولة.";
      message.hidden = false; console.error(error);
    } finally { frame.setAttribute("aria-busy", "false"); }
  }
  async function select(index) {
    if (!fullKey) return;
    fullLoad?.abort();
    fullBitmap?.close?.();
    fullBitmap = null;
    const load = new AbortController();
    fullLoad = load;
    active = (index + records.length) % records.length;
    const record = records[active];
    clear(lightCanvas);
    lightCanvas.style.aspectRatio = `${record.width} / ${record.height}`;
    lightCanvas.setAttribute("aria-label", record.label);
    counter.textContent = `${record.zoneLabel} · ${active + 1} / ${records.length} — جارٍ التحميل…`;
    try {
      const bitmap = await decodeFull(record, fullKey, load.signal);
      if (load.signal.aborted) { bitmap.close?.(); return; }
      if (bitmap.width !== record.width || bitmap.height !== record.height) {
        bitmap.close?.();
        throw new Error(`Unexpected dimensions: ${record.id}`);
      }
      fullBitmap = bitmap;
      draw(lightCanvas, bitmap);
      counter.textContent = `${record.zoneLabel} · ${active + 1} / ${records.length}`;
    } catch (error) {
      if (load.signal.aborted) return;
      counter.textContent = "تعذّر تحميل الصورة. أعد فتحها للمحاولة.";
      console.error(error);
    }
  }
  function open(index, frame, key) {
    fullKey = key;
    returnFocus = frame;
    lightbox.classList.remove("is-hidden");
    appShell.inert = true;
    document.body.style.overflow = "hidden";
    closeButton.focus({ preventScroll: true });
    select(index);
  }
  function close() {
    fullLoad?.abort();
    fullLoad = null;
    fullKey = null;
    fullBitmap?.close?.();
    fullBitmap = null;
    active = -1;
    lightbox.classList.add("is-hidden");
    appShell.inert = false;
    document.body.style.overflow = "";
    clear(lightCanvas); returnFocus?.focus({ preventScroll: true });
  }
  function closePin() {
    pinRequest = null;
    pinInput.value = "";
    pinDialog.close();
  }
  function askForPin(index, frame) {
    if (pinDialog.open || shielded()) return;
    pinRequest = { index, frame };
    pinInput.value = "";
    pinInput.readOnly = false;
    pinInput.removeAttribute("aria-invalid");
    pinError.textContent = "";
    pinSubmit.disabled = false;
    pinDialog.showModal();
  }
  document.getElementById("image-pin-cancel").addEventListener("click", closePin);
  pinDialog.addEventListener("cancel", event => { event.preventDefault(); closePin(); });
  pinForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!pinRequest || pinSubmit.disabled) return;
    const request = pinRequest;
    const pin = pinInput.value
      .replace(/[٠-٩]/g, digit => "٠١٢٣٤٥٦٧٨٩".indexOf(digit))
      .replace(/[۰-۹]/g, digit => "۰۱۲۳۴۵۶۷۸۹".indexOf(digit));
    if (!/^\d{4}$/.test(pin)) {
      pinInput.setAttribute("aria-invalid", "true");
      pinError.textContent = "أدخل الرقم السري المكوّن من أربعة أرقام.";
      return;
    }
    pinInput.removeAttribute("aria-invalid");
    pinError.textContent = "";
    pinInput.readOnly = true;
    pinSubmit.disabled = true;
    try {
      const key = await unlock(pin);
      if (pinRequest !== request) return;
      closePin();
      open(request.index, request.frame, key);
    } catch (error) {
      if (pinRequest !== request) return;
      if (error.name === "OperationError") {
        pinInput.setAttribute("aria-invalid", "true");
        pinError.textContent = "الرقم السري غير صحيح. حاول مرة أخرى.";
      } else {
        pinError.textContent = "تعذّر فتح الصورة في هذا المتصفح.";
        console.error(error);
      }
      pinInput.value = "";
      pinInput.readOnly = false;
      pinSubmit.disabled = false;
      pinInput.focus();
    }
  });
  closeButton.addEventListener("click", close);
  previousButton.addEventListener("click", () => select(active - 1));
  nextButton.addEventListener("click", () => select(active + 1));
  lightbox.addEventListener("click", event => {
    if (event.target === lightbox || event.target.id === "canvas-viewport") close();
  });
  window.addEventListener("keydown", event => {
    if (active < 0 || shielded()) return;
    if (event.key === "Escape") close();
    if (event.key === "ArrowRight") select(active - 1);
    if (event.key === "ArrowLeft") select(active + 1);
    if (event.key === "Tab") {
      const buttons = [closeButton, previousButton, nextButton];
      const index = buttons.indexOf(document.activeElement);
      event.preventDefault(); buttons[(index + (event.shiftKey ? 2 : 1)) % 3].focus();
    }
  });
  window.addEventListener("saad:shield-engaged", () => {
    if (pinDialog.open) closePin();
    frames.forEach(({ canvas }) => clear(canvas)); clear(lightCanvas);
  });
  window.addEventListener("saad:shield-released", () => {
    frames.forEach(({ canvas }, id) => { if (previews.has(id)) draw(canvas, previews.get(id)); });
    if (fullBitmap) draw(lightCanvas, fullBitmap);
  });
  try {
    const response = await fetch("data/gallery.json?v=20261213-q15");
    if (!response.ok) throw new Error(`Manifest: ${response.status}`);
    ({ records, pinLock } = await response.json());
    if (!Array.isArray(records) || !records.length) throw new Error("Empty gallery");
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        observer.unobserve(entry.target); loadFrame(records[Number(entry.target.dataset.index)]);
      }
    }, { rootMargin: "800px 0px" }) : null;
    let zone = null;
    records.forEach((record, index) => {
      if (zone !== record.zone) {
        zone = record.zone;
        const heading = document.createElement("h2");
        heading.className = "zone-heading"; heading.textContent = record.zoneLabel; grid.append(heading);
      }
      const frame = document.createElement("div");
      frame.className = "shot-frame"; frame.tabIndex = 0;
      frame.setAttribute("role", "button");
      frame.setAttribute("aria-label", `${record.zoneLabel} — ${record.label} — عرض الصورة بالدقة الكاملة`);
      frame.setAttribute("aria-haspopup", "dialog");
      frame.dataset.index = index;
      const canvas = document.createElement("canvas");
      canvas.className = "shot-canvas"; canvas.width = 1; canvas.height = 1;
      canvas.style.aspectRatio = `${record.width} / ${record.height}`;
      canvas.setAttribute("aria-hidden", "true");
      const message = document.createElement("span");
      message.className = "shot-message"; message.textContent = "جارٍ تحميل الصورة…";
      frames.set(record.id, { frame, canvas, message }); frame.append(canvas, message);
      const activate = () => { loadFrame(record); askForPin(index, frame); };
      frame.addEventListener("click", activate);
      frame.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); }
      });
      grid.append(frame);
      if (observer) observer.observe(frame); else loadFrame(record);
    });
    status.hidden = true;
  } catch (error) {
    status.textContent = "تعذّر تحميل المعرض. حدّث الصفحة لإعادة المحاولة."; console.error(error);
  }
})();
