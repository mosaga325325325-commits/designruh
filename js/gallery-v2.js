/* Full-resolution PNG gallery. Scrambling and UI restrictions are deterrents,
 * not encryption or a guarantee against screenshots or extraction. */
(async function () {
  "use strict";
  const grid = document.getElementById("gallery-grid");
  const lightbox = document.getElementById("lightbox");
  const lightCanvas = document.getElementById("lightbox-canvas");
  const closeButton = document.getElementById("lightbox-close-btn");
  const previousButton = document.getElementById("prev-shot-btn");
  const nextButton = document.getElementById("next-shot-btn");
  const status = document.getElementById("gallery-status");
  const counter = document.getElementById("lightbox-counter");
  const cache = new Map(), pending = new Map(), frames = new Map();
  let records = [], active = -1, selection = 0, returnFocus = null;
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
  async function decode(record) {
    if (cache.has(record.id)) return cache.get(record.id);
    if (pending.has(record.id)) return pending.get(record.id);
    const task = (async () => {
      const response = await fetch(record.asset);
      if (!response.ok) throw new Error(`Asset ${record.id}: ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const key = Uint8Array.from(atob(record.key), c => c.charCodeAt(0));
      for (let i = 0; i < bytes.length; i++) bytes[i] ^= key[i % key.length];
      const blob = new Blob([bytes], { type: "image/png" });
      bytes.fill(0); key.fill(0);
      let bitmap;
      if (typeof createImageBitmap === "function") bitmap = await createImageBitmap(blob);
      else {
        const url = URL.createObjectURL(blob);
        try { bitmap = new Image(); bitmap.src = url; await bitmap.decode(); }
        finally { URL.revokeObjectURL(url); }
      }
      if (bitmap.width !== record.width || bitmap.height !== record.height) {
        throw new Error(`Unexpected dimensions: ${record.id}`);
      }
      cache.set(record.id, bitmap);
      return bitmap;
    })();
    pending.set(record.id, task);
    try { return await task; } finally { pending.delete(record.id); }
  }
  async function loadFrame(record) {
    const { frame, canvas, message } = frames.get(record.id);
    frame.setAttribute("aria-busy", "true");
    message.textContent = "جارٍ تحميل الصورة…";
    try {
      draw(canvas, await decode(record));
      message.hidden = true;
      frame.dataset.loaded = "true";
    } catch (error) {
      message.textContent = "تعذّر تحميل الصورة. اضغط لإعادة المحاولة.";
      message.hidden = false; console.error(error);
    } finally { frame.setAttribute("aria-busy", "false"); }
  }
  async function select(index) {
    active = (index + records.length) % records.length;
    const version = ++selection, record = records[active];
    clear(lightCanvas);
    lightCanvas.style.aspectRatio = `${record.width} / ${record.height}`;
    lightCanvas.setAttribute("aria-label", record.label);
    counter.textContent = `${record.zoneLabel} · ${active + 1} / ${records.length} — جارٍ التحميل…`;
    try {
      const bitmap = await decode(record);
      if (version !== selection || active < 0) return;
      draw(lightCanvas, bitmap);
      counter.textContent = `${record.zoneLabel} · ${active + 1} / ${records.length}`;
    } catch (error) {
      if (version === selection) counter.textContent = "تعذّر تحميل الصورة. أعد فتحها للمحاولة.";
      console.error(error);
    }
  }
  function open(index, frame) {
    returnFocus = frame;
    lightbox.classList.remove("is-hidden");
    document.getElementById("app-shell").inert = true;
    document.body.style.overflow = "hidden";
    closeButton.focus({ preventScroll: true });
    select(index);
  }
  function close() {
    ++selection; active = -1;
    lightbox.classList.add("is-hidden");
    document.getElementById("app-shell").inert = false;
    document.body.style.overflow = "";
    clear(lightCanvas); returnFocus?.focus({ preventScroll: true });
  }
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
    frames.forEach(({ canvas }) => clear(canvas)); clear(lightCanvas);
  });
  window.addEventListener("saad:shield-released", () => {
    frames.forEach(({ canvas }, id) => { if (cache.has(id)) draw(canvas, cache.get(id)); });
    if (active >= 0 && cache.has(records[active].id)) draw(lightCanvas, cache.get(records[active].id));
  });
  try {
    const response = await fetch("data/gallery.json?v=20261212");
    if (!response.ok) throw new Error(`Manifest: ${response.status}`);
    ({ records } = await response.json());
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
      frame.setAttribute("aria-label", `${record.zoneLabel} — ${record.label} — تكبير الصورة`);
      frame.dataset.index = index;
      const canvas = document.createElement("canvas");
      canvas.className = "shot-canvas"; canvas.width = 1; canvas.height = 1;
      canvas.style.aspectRatio = `${record.width} / ${record.height}`;
      canvas.setAttribute("aria-hidden", "true");
      const message = document.createElement("span");
      message.className = "shot-message"; message.textContent = "جارٍ تحميل الصورة…";
      frames.set(record.id, { frame, canvas, message }); frame.append(canvas, message);
      const activate = () => { if (!frame.dataset.loaded) loadFrame(record); open(index, frame); };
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
