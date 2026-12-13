(async function () {
  "use strict";
  const appShell = document.getElementById("app-shell");
  const lightbox = document.getElementById("lightbox");
  const lightCanvas = document.getElementById("lightbox-canvas");
  const closeButton = document.getElementById("lightbox-close-btn");
  const previousButton = document.getElementById("prev-shot-btn");
  const nextButton = document.getElementById("next-shot-btn");
  const status = document.getElementById("gallery-status");
  const counter = document.getElementById("lightbox-counter");
  const frames = new Map();
  let records = [], active = -1, selection = 0, returnFocus = null;
  const shielded = () => window.__SAAD_SHIELD__?.isShielded();

  function clear(canvas) {
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  }

  function draw(canvas, source) {
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext("2d").drawImage(source, 0, 0);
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

  function loadFrame(record) {
    const entry = frames.get(record.id);
    const { frame, canvas, message } = entry;
    entry.requested = true;
    if (entry.rendered) return Promise.resolve(true);
    if (shielded()) return Promise.resolve(false);
    if (entry.pending) return entry.pending;
    frame.setAttribute("aria-busy", "true");
    message.textContent = "جارٍ تحميل الصورة…";
    entry.pending = (async () => {
      let bitmap;
      try {
        const response = await fetch(record.asset);
        if (!response.ok) throw new Error(`Image ${record.id}: ${response.status}`);
        bitmap = await decodeImage(await response.blob());
        if (bitmap.width !== record.width || bitmap.height !== record.height) {
          throw new Error(`Unexpected dimensions: ${record.id}`);
        }
        if (shielded()) return false;
        draw(canvas, bitmap);
        message.hidden = true;
        entry.rendered = true;
        return true;
      } catch (error) {
        message.textContent = "تعذّر تحميل الصورة. اضغط لإعادة المحاولة.";
        message.hidden = false;
        console.error(error);
        return false;
      } finally {
        bitmap?.close?.();
        entry.pending = null;
        frame.setAttribute("aria-busy", "false");
      }
    })();
    return entry.pending;
  }

  async function select(index) {
    active = (index + records.length) % records.length;
    const version = ++selection;
    const record = records[active];
    const group = record.zoneLabel || "الصور الخارجية";
    const position = `${group} · ${active + 1} / ${records.length}`;
    clear(lightCanvas);
    lightCanvas.style.aspectRatio = `${record.width} / ${record.height}`;
    lightCanvas.setAttribute("aria-label", record.label);
    counter.textContent = `${position} — جارٍ التحميل…`;
    const ready = await loadFrame(record);
    if (version !== selection || shielded()) return;
    if (!ready) {
      counter.textContent = "تعذّر تحميل الصورة. أعد فتحها للمحاولة.";
      return;
    }
    draw(lightCanvas, frames.get(record.id).canvas);
    counter.textContent = position;
  }

  function open(index, frame) {
    if (shielded()) return;
    returnFocus = frame;
    lightbox.classList.remove("is-hidden");
    appShell.inert = true;
    document.body.style.overflow = "hidden";
    closeButton.focus({ preventScroll: true });
    select(index);
  }

  function close() {
    ++selection;
    active = -1;
    lightbox.classList.add("is-hidden");
    appShell.inert = false;
    document.body.style.overflow = "";
    clear(lightCanvas);
    returnFocus?.focus({ preventScroll: true });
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
      event.preventDefault();
      buttons[(index + (event.shiftKey ? 2 : 1)) % 3].focus();
    }
  });
  window.addEventListener("saad:shield-engaged", () => {
    frames.forEach(entry => {
      if (entry.rendered) clear(entry.canvas);
      entry.rendered = false;
    });
    clear(lightCanvas);
  });
  window.addEventListener("saad:shield-released", () => {
    for (const record of records) {
      const entry = frames.get(record.id);
      if (entry?.requested) loadFrame(record);
    }
    if (active >= 0) select(active);
  });

  try {
    const response = await fetch("data/gallery.json?v=20261213-full");
    if (!response.ok) throw new Error(`Manifest: ${response.status}`);
    ({ records } = await response.json());
    if (!Array.isArray(records) || !records.length) throw new Error("Empty gallery");
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        loadFrame(records[Number(entry.target.dataset.index)]);
      }
    }, { rootMargin: "800px 0px" }) : null;
    let zone = null;
    records.forEach((record, index) => {
      const grid = document.getElementById(`${record.section}-gallery`);
      if (record.zone && zone !== record.zone) {
        zone = record.zone;
        const heading = document.createElement("h3");
        heading.className = "zone-heading";
        heading.textContent = record.zoneLabel;
        grid.append(heading);
      }
      const frame = document.createElement("div");
      frame.className = "shot-frame";
      frame.tabIndex = 0;
      frame.setAttribute("role", "button");
      frame.setAttribute("aria-label", `فتح الصورة — ${record.label}`);
      frame.setAttribute("aria-haspopup", "dialog");
      frame.dataset.index = index;
      const canvas = document.createElement("canvas");
      canvas.className = "shot-canvas";
      canvas.width = 1;
      canvas.height = 1;
      canvas.style.aspectRatio = `${record.width} / ${record.height}`;
      canvas.setAttribute("aria-hidden", "true");
      const message = document.createElement("span");
      message.className = "shot-message";
      message.textContent = "جارٍ تحميل الصورة…";
      frames.set(record.id, { frame, canvas, message });
      frame.append(canvas, message);
      frame.addEventListener("click", () => open(index, frame));
      frame.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open(index, frame);
        }
      });
      grid.append(frame);
      if (observer) observer.observe(frame);
      else loadFrame(record);
    });
    status.hidden = true;
  } catch (error) {
    status.textContent = "تعذّر تحميل المعرض. حدّث الصفحة لإعادة المحاولة.";
    console.error(error);
  }
})();
