/**
 * Multi-layer anti-download, anti-copy, anti-print, and screenshot-deterrent shield
 * for عمارة سعد البقمي التجارية.
 */
(function () {
  "use strict";

  const toastEl = document.getElementById("protection-toast");
  const shieldReasonEl = document.getElementById("privacy-shield-reason");
  const resumeBtn = document.getElementById("privacy-resume-btn");
  const shieldEl = document.getElementById("privacy-shield");

  let toastTimer = null;
  let lockUntil = 0;

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("is-visible");
    }, 2400);
  }

  function engageShield(reason, minLockMs) {
    if (shieldReasonEl && reason) {
      shieldReasonEl.textContent = reason;
    }
    if (minLockMs) {
      lockUntil = Math.max(lockUntil, Date.now() + minLockMs);
    }
    document.body.classList.add("is-shielded");
    window.dispatchEvent(new CustomEvent("saad:shield-engaged"));
  }

  function releaseShield(force) {
    if (!force && Date.now() < lockUntil) {
      return;
    }
    if (document.visibilityState === "hidden") {
      return;
    }
    lockUntil = 0;
    document.body.classList.remove("is-shielded");
    window.dispatchEvent(new CustomEvent("saad:shield-released"));
  }

  // 1. Disable common canvas exports as a UI deterrent; not a security boundary
  (function sealCanvasReadback() {
    const blockedError = () => {
      showToast("التصدير واستخراج الصور معطّلان لحماية حقوق المشروع");
      throw new DOMException("Canvas export is disabled on this protected gallery.", "SecurityError");
    };

    try {
      Object.defineProperty(HTMLCanvasElement.prototype, "toDataURL", {
        value: blockedError,
        writable: false,
        configurable: false,
      });
      Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
        value: blockedError,
        writable: false,
        configurable: false,
      });
      if ("captureStream" in HTMLCanvasElement.prototype) {
        Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
          value: blockedError,
          writable: false,
          configurable: false,
        });
      }
      Object.defineProperty(CanvasRenderingContext2D.prototype, "getImageData", {
        value: blockedError,
        writable: false,
        configurable: false,
      });
    } catch (_) {
      // Fallback assignments if defineProperty is restricted
      try {
        HTMLCanvasElement.prototype.toDataURL = blockedError;
        HTMLCanvasElement.prototype.toBlob = blockedError;
        CanvasRenderingContext2D.prototype.getImageData = blockedError;
      } catch (_) {}
    }
  })();

  // 2. Block right-click, selection, dragging, copy/cut
  const blockWithNotice = (msg) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (msg) showToast(msg);
    return false;
  };

  document.addEventListener(
    "contextmenu",
    blockWithNotice("القائمة المختصرة وحفظ الصور معطّلان لحماية المحتوى"),
    { capture: true }
  );
  document.addEventListener("dragstart", (e) => {
    e.preventDefault();
    return false;
  }, { capture: true });
  document.addEventListener("selectstart", (e) => {
    e.preventDefault();
    return false;
  }, { capture: true });
  document.addEventListener(
    "copy",
    blockWithNotice("النسخ معطّل في هذا المعرض المحمي"),
    { capture: true }
  );
  document.addEventListener("cut", (e) => {
    e.preventDefault();
    return false;
  }, { capture: true });

  // 3. Block keyboard shortcuts for screenshots, saving, printing, viewing source, DevTools
  function handleKeyBlock(e) {
    const key = (e.key || "").toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    // PrintScreen / Snipping triggers
    if (key === "printscreen" || e.keyCode === 44) {
      e.preventDefault();
      e.stopPropagation();
      engageShield(
        "تم رصد محاولة التقاط لقطة شاشة. الصور محجوبة لحماية حقوق عمارة سعد البقمي التجارية.",
        1800
      );
      showToast("تم إخفاء العرض مؤقتاً");
      return false;
    }

    // macOS screenshot combos (Cmd+Shift+3/4/5) or Windows/Browser snipping (Ctrl/Meta+Shift+S)
    if (ctrlOrMeta && e.shiftKey && ["3", "4", "5", "s"].includes(key)) {
      e.preventDefault();
      e.stopPropagation();
      engageShield("تم إخفاء العرض مؤقتاً لحماية المحتوى.", 1500);
      showToast("تم إخفاء العرض مؤقتاً");
      return false;
    }

    // Save / Print / View Source / Copy / Select All
    if (ctrlOrMeta && ["s", "p", "u", "c", "a", "x"].includes(key)) {
      e.preventDefault();
      e.stopPropagation();
      showToast("الحفظ والطباعة والنسخ معطّلة لهذا المعرض");
      return false;
    }

    // DevTools shortcuts: F12 or Ctrl/Cmd+Shift+I/J/C
    if (
      e.key === "F12" ||
      e.keyCode === 123 ||
      (ctrlOrMeta && e.shiftKey && ["i", "j", "c"].includes(key))
    ) {
      e.preventDefault();
      e.stopPropagation();
      showToast("اختصار الفحص معطّل في هذا العرض");
      return false;
    }

    return true;
  }

  window.addEventListener("keydown", handleKeyBlock, { capture: true });
  window.addEventListener("keyup", (e) => {
    if ((e.key || "").toLowerCase() === "printscreen" || e.keyCode === 44) {
      handleKeyBlock(e);
    }
  }, { capture: true });

  // 4. Instant Privacy Shield on focus loss / tab switch / print attempt
  window.addEventListener("blur", () => {
    engageShield(
      "تم إخفاء الصور تلقائياً عند مغادرة نافذة العرض أو فتح أداة التقاط. انقر للعودة.",
      0
    );
  });

  window.addEventListener("focus", () => {
    setTimeout(() => {
      if (document.hasFocus()) {
        releaseShield(false);
      }
    }, 120);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      engageShield("تم إخفاء الصور مؤقتاً أثناء تبديل التبويب لحماية المحتوى.", 0);
    } else if (document.hasFocus()) {
      releaseShield(false);
    }
  });

  window.addEventListener("beforeprint", () => {
    engageShield("الطباعة أو التصدير إلى PDF غير متاحين لهذا المعرض المحمي.", 2000);
  });

  window.addEventListener("afterprint", () => {
    releaseShield(false);
  });

  if (resumeBtn) {
    resumeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      releaseShield(true);
    });
  }
  if (shieldEl) {
    shieldEl.addEventListener("click", () => {
      releaseShield(false);
    });
  }

  window.addEventListener("pagehide", () => engageShield("تم إخفاء العرض مؤقتاً.", 0));
  if (document.visibilityState === "hidden") engageShield("عُد إلى نافذة العرض للمتابعة.", 0);

  // Expose minimal safe hook for gallery status messages
  window.__SAAD_SHIELD__ = {
    notify: showToast,
    isShielded: () => document.body.classList.contains("is-shielded"),
  };
})();
