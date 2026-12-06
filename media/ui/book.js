/* 都卜勒效應教科書：頁面切換與概念檢核。供 textbook-forest.js 使用 window.BookController。 */
(function () {
  "use strict";
  const pages = Array.from(document.querySelectorAll(".book-page"));
  const pageButtons = Array.from(document.querySelectorAll("[data-page-go]"));
  const prev = document.getElementById("book-prev");
  const next = document.getElementById("book-next");
  const status = document.getElementById("page-status");
  const progress = document.getElementById("page-progress");
  const names = pages.map((p, i) => i === 0 ? "封面" : `第 ${i} 頁／${p.dataset.short || ""}`);
  let current = 0;

  function showPage(n) {
    current = Math.max(0, Math.min(pages.length - 1, n));
    pages.forEach((page, i) => {
      const on = i === current;
      page.hidden = !on;
      page.classList.toggle("is-active", on);
      if (on) page.scrollTop = 0;
    });
    pageButtons.forEach((b) => {
      const s = Number(b.dataset.pageGo), e = Number(b.dataset.pageEnd || s);
      b.classList.toggle("is-active", current >= s && current <= e);
    });
    if (status) status.textContent = names[current];
    if (progress) progress.style.width = `${((current + 1) / pages.length) * 100}%`;
    if (prev) prev.disabled = current === 0;
    if (next) next.disabled = current === pages.length - 1;
    document.title = `${names[current]}｜都卜勒效應`;
    document.dispatchEvent(new CustomEvent("book-source-changed", { detail: { index: current } }));
  }
  prev?.addEventListener("click", () => showPage(current - 1));
  next?.addEventListener("click", () => showPage(current + 1));
  pageButtons.forEach((b) => b.addEventListener("click", () => showPage(Number(b.dataset.pageGo))));

  // 概念檢核：每個 fieldset 以 data-answer、data-explain 判讀
  document.querySelectorAll("form.exam-form").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      form.querySelectorAll("fieldset").forEach((fs) => {
        const chosen = fs.querySelector("input:checked");
        const panel = fs.querySelector(".answer-panel");
        const ok = chosen && chosen.value === fs.dataset.answer;
        panel.classList.add("is-visible");
        panel.classList.toggle("is-wrong", !ok);
        panel.innerHTML = chosen ? `<b>${ok ? "答對了" : "再看一次題幹"}</b>　${fs.dataset.explain}` : "<b>尚未作答</b>　請先選擇一個答案。";
      });
    });
  });

  document.getElementById("fullscreen-book")?.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.();
  });

  window.BookController = { showPage, get index() { return current; } };
  const start = Number((location.hash.match(/p=(\d+)/) || [])[1] || 0);
  showPage(start);
})();
