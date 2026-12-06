/*
 * pager.js — iPad 友善的單頁瀏覽器
 *
 * 在執行期把長內容依「目前視窗高度」切成一頁一頁，一次只顯示一頁，
 * 用左右滑動、鍵盤方向鍵或底部按鈕翻頁，不再上下捲動。
 *
 * 三種模式（自動偵測）：
 *   book   : 教科書，每個 .book-page 內再細分子頁；子頁到底時接續 #book-next / #book-prev
 *   lesson : 學生操作網頁，每個 .lesson-stage 內細分子頁（活動之間仍由原本的解鎖機制控制）
 *   doc    : 一般長頁面（入口、教學指引、無設備備援），以 header.hero / main / footer 為內容來源
 *
 * 切頁規則：
 *   1. 以容器的直接子元素為基本單位（atom）。
 *   2. atom 太高而且只是純閱讀容器（block 排版、沒有 canvas / 表單 / 影片）時，往下一層拆，
 *      拆出來的子元素會放進同樣 class 的外殼，所以版面樣式不變。
 *   3. 互動面板（有 canvas、input 等）不拆，自成一頁；真的超過視窗高度時該頁可內部捲動。
 *   4. 標題不會孤零零留在頁尾，會跟著下一個 atom 一起換頁。
 */
(function () {
  "use strict";
  // 網址加 ?nopager=1 可暫時關閉單頁模式（除錯或比對用）
  if (/[?&]nopager=1/.test(location.search)) return;

  const BAR_H = 56;
  const SAFETY = 24; // 量測誤差保留空間（margin 折疊等）
  const SPLITTABLE_TAGS = new Set(["DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "ASIDE"]);
  const INTERACTIVE = "canvas,video,iframe,input,select,textarea,button,[data-pg-atomic]";
  const HEADING = /^(H1|H2|H3|H4|HEADER)$/;

  // ---------- 模式偵測 ----------
  const mode = document.querySelector(".book-page") ? "book"
    : document.querySelector(".lesson-stage") ? "lesson"
    : "doc";

  function getContainers() {
    if (mode === "book") return Array.from(document.querySelectorAll(".book-page"));
    if (mode === "lesson") return Array.from(document.querySelectorAll(".lesson-stage"));
    // doc 模式：把 hero、main、footer 包進同一個根容器，讓 hero 與 footer 各自成為一個不可拆的單位
    const root = document.createElement("div");
    root.className = "pg-root";
    let parts = ["body > header", "main", "body > footer"].map((s) => document.querySelector(s)).filter(Boolean);
    if (!parts.length) {
      // 內容直接放在 body 的頁面（例如無設備備援）
      parts = Array.from(document.body.children).filter((el) => !/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(el.tagName) && !el.classList.contains("portal-back") && !el.classList.contains("pg-bar"));
    }
    document.body.insertBefore(root, parts[0]);
    parts.forEach((el) => root.appendChild(el));
    return [root];
  }
  const containers = getContainers();
  if (!containers.length) return;

  document.documentElement.classList.add("pg-on", "pg-" + mode);

  // ---------- 底部翻頁列 ----------
  const bar = document.createElement("div");
  bar.className = "pg-bar";
  bar.innerHTML =
    '<button type="button" class="pg-prev" aria-label="上一頁"><i data-lucide="chevron-left"></i></button>' +
    '<div class="pg-status"><span class="pg-title"></span><b class="pg-count"></b></div>' +
    '<button type="button" class="pg-next" aria-label="下一頁"><i data-lucide="chevron-right"></i></button>';
  document.body.appendChild(bar);
  if (window.lucide) lucide.createIcons({ nodes: [bar] });
  const prevBtn = bar.querySelector(".pg-prev");
  const nextBtn = bar.querySelector(".pg-next");
  const titleEl = bar.querySelector(".pg-title");
  const countEl = bar.querySelector(".pg-count");

  // ---------- 工具 ----------
  const px = (v) => parseFloat(v) || 0;
  function outerHeight(el) {
    const cs = getComputedStyle(el);
    return el.getBoundingClientRect().height + px(cs.marginTop) + px(cs.marginBottom);
  }
  function shellExtra(el) {
    const cs = getComputedStyle(el);
    return px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth) + px(cs.marginTop) + px(cs.marginBottom);
  }
  function isSplittable(el) {
    if (!SPLITTABLE_TAGS.has(el.tagName) || el.hasAttribute("data-pg-atomic")) return false;
    const d = getComputedStyle(el).display;
    if (d !== "block" && d !== "flow-root") return false;
    // Student activities contain entire inquiry rounds inside ID-bearing reveal/card
    // wrappers. Those are layout shells, not indivisible interactions.
    if (mode === "lesson") {
      if (el.matches("form, figure, .multimodal-figure, .comparison-figure, .water-figure, .inquiry-return, .inquiry-summary, .simulation-card, .response-block, .q1-submit-check")) return false;
      if (el.matches(".lab-panel:not(.water-lab), .canvas-frame")) return false;
      if (Array.from(el.children).some(k => k.matches("input:not([type=hidden]),select,textarea,video,iframe"))) return false;
      return el.children.length > 0;
    }
    if (el.id && mode !== "doc") return false;
    if (el.matches(".lab-panel, .panel, form, figure, .exam-box, .multimodal-figure, .comparison-figure, .water-figure, .page-summary, .socratic-note, .scope-note")) return false;
    if (Array.from(el.children).some(k => k.matches(INTERACTIVE))) return false;
    return el.children.length >= 1;
  }
  // 以垂直範圍重疊分列：同一列的卡片即使因置中而頂端不同，也算同一列
  function gridRows(el) {
    const flow = Array.from(el.children).filter((k) => meaningful(k) && !/^(absolute|fixed)$/.test(getComputedStyle(k).position));
    const items = flow.map((k) => { const b = k.getBoundingClientRect(); return { k, top: b.top, bottom: b.bottom }; }).sort((a, b) => a.top - b.top);
    const rows = [];
    items.forEach((it) => {
      const row = rows[rows.length - 1];
      if (row && it.top < row.bottom - 1) { row.els.push(it.k); row.bottom = Math.max(row.bottom, it.bottom); }
      else rows.push({ els: [it.k], top: it.top, bottom: it.bottom });
    });
    return rows;
  }
  function isRowGrid(el) {
    if (!SPLITTABLE_TAGS.has(el.tagName) || el.hasAttribute("data-pg-atomic") || (el.id && mode !== "doc" && mode !== "lesson")) return false;
    const cs = getComputedStyle(el);
    if (cs.display !== "grid" && !(cs.display === "flex" && cs.flexWrap === "wrap")) return false;
    return gridRows(el).length > 1;
  }
  function meaningful(el) {
    return !/^(SCRIPT|STYLE|TEMPLATE|LINK)$/.test(el.tagName) && !el.classList.contains("pg-page");
  }

  // ---------- 拆頁 ----------
  function collectAtoms(shell, limit, depth, chain) {
    const atoms = [];
    Array.from(shell.children).filter(meaningful).forEach((el) => {
      const h = el.hidden ? 0 : outerHeight(el);
      if (h > limit && el.tagName === "TABLE" && el.tBodies.length && el.tBodies[0].rows.length > 1) {
        // 表格太高：以列為單位拆頁，表頭會在每一頁重複
        const tbody = el.tBodies[0];
        const headH = el.tHead ? outerHeight(el.tHead) : 0;
        Array.from(tbody.rows).forEach((row) => atoms.push({ el: row, h: outerHeight(row), chain: chain.concat(el, tbody), headH }));
      } else if (h > limit && depth < (mode === "lesson" ? 8 : 3) && isSplittable(el)) {
        atoms.push(...collectAtoms(el, limit - shellExtra(el), depth + 1, chain.concat(el)));
      } else if (h > limit && depth < (mode === "lesson" ? 8 : 3) && isRowGrid(el)) {
        // 卡片格線太高：以「同一列」為單位拆頁，每頁仍是同樣的 grid 外殼；絕對定位的裝飾跟第一列走
        const gap = px(getComputedStyle(el).rowGap);
        const rows = gridRows(el);
        const deco = Array.from(el.children).filter((k) => meaningful(k) && /^(absolute|fixed)$/.test(getComputedStyle(k).position));
        rows.forEach((row, ri) => {
          const els = ri === 0 ? deco.concat(row.els) : row.els;
          atoms.push({ els, el: row.els[0], h: row.bottom - row.top + gap, chain: chain.concat(el) });
        });
      } else {
        atoms.push({ el, h, chain });
      }
    });
    return atoms;
  }

  function availableHeight(container) {
    const cs = getComputedStyle(container);
    const top = container.getBoundingClientRect().top + px(cs.paddingTop);
    let bottom = mode === "lesson" ? 92 : BAR_H;
    if (mode === "book") {
      const f = document.querySelector(".book-footer");
      if (f && getComputedStyle(f).display !== "none") bottom = Math.max(bottom, f.getBoundingClientRect().height);
    }
    return Math.max(220, window.innerHeight - top - bottom - px(cs.paddingBottom) - 8);
  }

  function unwrap(container) {
    const pages = Array.from(container.querySelectorAll(":scope > .pg-page"));
    if (!pages.length) return;
    pages.forEach((page) => {
      page.querySelectorAll("[data-pg-fit]").forEach(clearFit);
      // 把每個 atom 還回原本的外殼；複製出來的外殼會被清掉
      Array.from(page.querySelectorAll("[data-pg-clone]")).reverse().forEach((clone) => {
        const orig = clone.__pgOriginal;
        if (orig) { Array.from(clone.childNodes).forEach((k) => { if (orig.tagName === "TABLE" && k.nodeType === 1 && /^(CAPTION|COLGROUP|THEAD)$/.test(k.tagName)) k.remove(); else orig.appendChild(k); }); }
        clone.remove();
      });
      Array.from(page.children).forEach(clearFit);
      while (page.firstChild) container.appendChild(page.firstChild);
      page.remove();
    });
    // 把還原時暫時搬到容器末端的原外殼恢復順序
    (container.__pgOrder || []).forEach((el) => container.appendChild(el));
    container.__pgOrder = null;
  }

  function pack(container) {
    unwrap(container);
    container.__pgOrder = Array.from(container.children).filter(meaningful);
    const H = availableHeight(container);
    const atomic = container.matches("[data-pg-atomic], .cover-page");
    const atoms = atomic
      ? Array.from(container.children).filter(meaningful).map((el) => ({ el, h: 0, chain: [] }))
      : collectAtoms(container, H, 0, []);
    const pages = [];
    let cur = null, used = 0, openShells = new Map();

    function newPage() {
      cur = { atoms: [], height: 0 };
      pages.push(cur);
      used = 0;
      openShells = new Map();
    }
    newPage();

    let joinNext = false; // 前一個是標題：下一個 atom 無論多高都放同一頁（過高時由 zoom 縮小）
    atoms.forEach((a, i) => {
      if (mode === "lesson" && a.el?.hasAttribute("data-pg-break-before") && cur.atoms.some(item => item.h > 0)) {
        newPage();
        joinNext = false;
      }
      let extra = 0;
      a.chain.forEach((s) => { if (!openShells.has(s)) extra += shellExtra(s) + (s.tagName === "TABLE" && s.tHead ? outerHeight(s.tHead) : 0); });
      const next = atoms[i + 1];
      let nextH = next ? next.h : 0;
      if (next) next.chain.forEach((s) => { if (!openShells.has(s) && !a.chain.includes(s)) nextH += shellExtra(s) + (s.tagName === "TABLE" && s.tHead ? outerHeight(s.tHead) : 0); });
      const isHeading = a.el && (HEADING.test(a.el.tagName) || a.el.classList.contains("chapter-head") || a.el.classList.contains("section-head") || a.el.classList.contains("stage-header") || a.el.classList.contains("inquiry-phase") || (mode === "lesson" && a.el.matches(".question-head,.question-title")));
      const needed = a.h + extra + (isHeading && a.h < H * 0.35 ? Math.min(nextH, 220) : 0);
      if (a.h > 0 && cur.atoms.length && used + needed > H - SAFETY && !joinNext) newPage();
      // 只有「短」的標題才黏住下一塊；首頁 hero 這類大型 <header> 不算標題
      joinNext = isHeading && !!next && a.h < H * 0.35;
      a.chain.forEach((s) => { if (!openShells.has(s)) { openShells.set(s, true); used += shellExtra(s) + (s.tagName === "TABLE" && s.tHead ? outerHeight(s.tHead) : 0); } });
      cur.atoms.push(a);
      used += a.h;
    });

    // 建立 DOM
    const frag = document.createDocumentFragment();
    const shellUsed = new Set();
    pages.forEach((p) => {
      const page = document.createElement("div");
      page.className = "pg-page";
      page.hidden = true;
      const shellMap = new Map();
      p.atoms.forEach((a) => {
        let parent = page;
        a.chain.forEach((s) => {
          if (!shellMap.has(s)) {
            let node;
            if (!shellUsed.has(s)) { node = s; shellUsed.add(s); }
            else {
              node = s.cloneNode(false); node.removeAttribute("id"); node.setAttribute("data-pg-clone", ""); node.__pgOriginal = s;
              if (s.tagName === "TABLE") { Array.from(s.children).forEach((k) => { if (/^(CAPTION|COLGROUP|THEAD)$/.test(k.tagName)) node.appendChild(k.cloneNode(true)); }); }
            }
            // 清空既有子元素（它們會依 atom 順序重新放回）；表格保留表頭
            if (node === s) { Array.from(node.childNodes).forEach((k) => { if (!(s.tagName === "TABLE" && k.nodeType === 1 && /^(CAPTION|COLGROUP|THEAD)$/.test(k.tagName))) node.removeChild(k); }); }
            parent.appendChild(node);
            shellMap.set(s, node);
          }
          parent = shellMap.get(s);
        });
        (a.els || [a.el]).forEach((el) => parent.appendChild(el));
      });
      page.style.height = H + "px";
      frag.appendChild(page);
    });
    container.appendChild(frag);
    container.__pgPages = Array.from(container.querySelectorAll(":scope > .pg-page"));
    // 最後防線：互動面板等無法再拆的單位若仍略高於一頁，等比例縮小到剛好放得下
    container.__pgPages.forEach((page) => { page.hidden = false; fitPage(page); page.hidden = true; });
    container.__pgIndex = Math.min(container.__pgIndex || 0, container.__pgPages.length - 1);
    container.__pgReady = true;
    container.__pgWidth = window.innerWidth;
    container.__pgHeight = window.innerHeight;
  }

  function fitLessonPage(page) {
    // Fix the unscaled width before zooming so media and text shrink together.
    // Auto width otherwise expands under zoom and can leave the page too tall.
    const children = Array.from(page.children);
    children.forEach(clearFit);
    if (page.clientHeight <= 0 || page.scrollHeight <= page.clientHeight + 1) return;
    const widths = children.map(k => k.getBoundingClientRect().width);
    children.forEach((k,i) => {
      k.__pgFitStyles = Object.fromEntries(["width","minWidth","maxWidth","zoom","marginLeft","marginRight"].map(key => [key,k.style[key]]));
      k.style.width = widths[i] + "px";
      k.style.minWidth = "0";
      k.style.maxWidth = "none";
      k.style.marginLeft = "auto";
      k.style.marginRight = "auto";
      k.dataset.pgFit = "1";
    });
    let scale = 1;
    for (let pass=0;pass<8;pass++) {
      const excess = page.scrollHeight-page.clientHeight;
      if (excess <= 1) break;
      scale = Math.max(.35,Math.floor(scale*(page.clientHeight-4)/page.scrollHeight*1000)/1000);
      children.forEach(k => k.style.zoom = scale);
    }
  }

  function fitPage(page) {
    if (mode === "lesson") return fitLessonPage(page);
    let z = Number((page.firstElementChild && page.firstElementChild.style.zoom) || 1) || 1;
    for (let pass = 0; pass < 3; pass++) {
      const over = page.scrollHeight - page.clientHeight;
      if (over <= 2 || page.clientHeight <= 0) break;
      const next = Math.max(0.55, Math.floor(z * (page.clientHeight / page.scrollHeight) * 100 - 1) / 100);
      if (next >= z) break;
      Array.from(page.children).forEach((k) => { k.style.zoom = next; k.dataset.pgFit = "1"; });
      if (page.scrollHeight - page.clientHeight >= over) { Array.from(page.children).forEach((k) => { k.style.zoom = z === 1 ? "" : z; }); break; }
      z = next;
    }
    // zoom 對「寬度決定高度」的內容無效（滿寬的畫布、圖片：縮放後仍填滿寬度，高度不變）。
    // 仍超高時改成收窄並置中，高度會跟著等比例縮小。
    let wv = Number(page.dataset.pgNarrow || 1) || 1;
    for (let pass = 0; pass < 4; pass++) {
      const over = page.scrollHeight - page.clientHeight;
      if (over <= 2 || page.clientHeight <= 0 || wv <= 0.45) break;
      const prev = wv;
      const apply = (v) => Array.from(page.children).forEach((k) => {
        if (v >= 1) { k.style.maxWidth = ""; k.style.marginLeft = ""; k.style.marginRight = ""; delete k.dataset.pgNarrowed; }
        else { k.style.maxWidth = (v * 100) + "%"; k.style.marginLeft = "auto"; k.style.marginRight = "auto"; k.dataset.pgNarrowed = "1"; k.dataset.pgFit = "1"; }
      });
      wv = Math.max(0.45, Math.floor(wv * (page.clientHeight / page.scrollHeight) * 100 - 1) / 100);
      apply(wv);
      // 純文字收窄後反而變高：還原，不要越改越糟
      if (page.scrollHeight - page.clientHeight >= over) { wv = prev; apply(wv); break; }
      page.dataset.pgNarrow = wv;
    }
  }
  function clearFit(k) {
    if (k.__pgFitStyles) {
      Object.entries(k.__pgFitStyles).forEach(([key,value]) => k.style[key] = value);
      delete k.__pgFitStyles;
      delete k.dataset.pgFit;
      return;
    }
    delete k.dataset.pgFit;
    k.style.zoom = "";
    if (k.dataset.pgNarrowed) { k.style.maxWidth = ""; k.style.marginLeft = ""; k.style.marginRight = ""; delete k.dataset.pgNarrowed; }
    if (k.parentElement && k.parentElement.dataset) delete k.parentElement.dataset.pgNarrow;
  }
  // 頁面明顯超高（量測時字型或圖片還沒到位）：重新切頁，不要硬縮
  function tooTall(page) {
    if (mode !== "lesson") Array.from(page.children).forEach(clearFit);
    return page.scrollHeight - page.clientHeight > page.clientHeight * 0.12;
  }
  let lateTimer = null;
  function lateLayoutCheck() {
    clearTimeout(lateTimer);
    lateTimer = setTimeout(() => {
      const c = activeContainer();
      if (!c || !c.__pgReady) return;
      const page = c.__pgPages[c.__pgIndex];
      if (!page || page.hidden) return;
      if (tooTall(page) && (c.__pgLateRepacks || 0) < 3) {
        c.__pgLateRepacks = (c.__pgLateRepacks || 0) + 1;
        const idx = c.__pgIndex;
        pack(c);
        show(c, Math.min(idx, c.__pgPages.length - 1));
      } else {
        fitPage(page);
      }
    }, 150);
  }
  document.addEventListener("load", (e) => { if (e.target && e.target.tagName === "IMG") lateLayoutCheck(); }, true);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(lateLayoutCheck);

  // ---------- 顯示 ----------
  function activeContainer() {
    if (mode === "doc") return containers[state.docIndex];
    return containers.find((c) => !c.hidden && getComputedStyle(c).display !== "none") || null;
  }
  const state = { docIndex: 0 };

  let fitFrame = 0;
  const lessonSizeObserver = mode === "lesson" && window.ResizeObserver ? new ResizeObserver(() => {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => {
      const c=activeContainer(),page=c?.__pgPages?.[c.__pgIndex];
      if(page&&!page.hidden&&page.scrollHeight>page.clientHeight+1)fitPage(page);
    });
  }) : null;

  function show(container, index) {
    if (!container.__pgReady || container.__pgWidth !== window.innerWidth || container.__pgHeight !== window.innerHeight) pack(container);
    const pages = container.__pgPages;
    index = Math.max(0, Math.min(pages.length - 1, index));
    container.__pgIndex = index;
    pages.forEach((p, i) => { p.hidden = i !== index; if (i === index) { p.scrollTop = 0; fitPage(p); } });
    if (mode === "doc") containers.forEach((c) => { c.hidden = c !== container; });
    container.scrollTop = 0;
    // 讓模擬與 reveal 動畫知道尺寸變了
    window.dispatchEvent(new Event("resize"));
    pages[index].querySelectorAll(".reveal").forEach((r) => r.classList.add("is-visible"));
    updateBar(container);
    if (lessonSizeObserver) {
      lessonSizeObserver.disconnect();
      Array.from(pages[index].children).forEach(node=>lessonSizeObserver.observe(node));
      requestAnimationFrame(()=>{
        if(!pages[index].hidden && pages[index].scrollHeight>pages[index].clientHeight+1)fitPage(pages[index]);
      });
    }
  }

  function outerLabel(container) {
    if (mode === "book") { const s = document.getElementById("page-status"); return s ? s.textContent : ""; }
    if (mode === "lesson") { const h = container.querySelector("h2"); return h ? h.textContent.trim().slice(0, 18) : ""; }
    if (container.matches("header.hero")) return "首頁";
    if (container.matches("footer")) return "";
    return "";
  }
  function globalPosition(container) {
    // doc 模式跨容器計算總頁數
    let before = 0, total = 0;
    containers.forEach((c) => {
      if (!c.__pgReady) { if (c === container) pack(c); else return total += 1; }
      if (c === container) before = total;
      total += c.__pgPages.length;
    });
    return { cur: before + container.__pgIndex + 1, total };
  }
  function updateBar(container) {
    const pages = container.__pgPages;
    const i = container.__pgIndex;
    if (mode === "doc") {
      const g = globalPosition(container);
      titleEl.textContent = outerLabel(container);
      countEl.textContent = g.cur + " / " + g.total;
      prevBtn.disabled = state.docIndex === 0 && i === 0;
      nextBtn.disabled = state.docIndex === containers.length - 1 && i === pages.length - 1;
    } else {
      titleEl.textContent = outerLabel(container);
      countEl.textContent = (i + 1) + " / " + pages.length;
      const canOuterPrev = mode === "book" && !(document.getElementById("book-prev") || {}).disabled;
      const canOuterNext = mode === "book" && !(document.getElementById("book-next") || {}).disabled;
      prevBtn.disabled = i === 0 && !canOuterPrev;
      const issues = mode === "lesson" ? (window.InquiryPageGate?.issues(pages[i]) || []) : [];
      nextBtn.disabled = (i === pages.length - 1 && !canOuterNext) || issues.length > 0;
      if (mode === "lesson") window.InquiryPageGate?.note(issues);
    }
  }

  function next() {
    const c = activeContainer(); if (!c) return;
    if (mode === "lesson" && window.InquiryPageGate && !window.InquiryPageGate.allow(c.__pgPages[c.__pgIndex])) return;
    if (c.__pgIndex < c.__pgPages.length - 1) return show(c, c.__pgIndex + 1);
    if (mode === "book") { const b = document.getElementById("book-next"); if (b && !b.disabled) { b.click(); } return; }
    if (mode === "doc" && state.docIndex < containers.length - 1) { state.docIndex += 1; show(containers[state.docIndex], 0); }
  }
  function prev() {
    const c = activeContainer(); if (!c) return;
    if (c.__pgIndex > 0) return show(c, c.__pgIndex - 1);
    if (mode === "book") { const b = document.getElementById("book-prev"); if (b && !b.disabled) { state.enterFromEnd = true; b.click(); } return; }
    if (mode === "doc" && state.docIndex > 0) { state.docIndex -= 1; const t = containers[state.docIndex]; if (!t.__pgReady) { t.hidden = false; pack(t); } show(t, t.__pgPages.length - 1); }
  }

  // ---------- 外層切換（book / lesson 由原本的 JS 控制 hidden） ----------
  if (mode !== "doc") {
    const mo = new MutationObserver((records) => {
      const c = activeContainer(); if (!c) return;
      if (records.some((r) => r.target === c && ((r.attributeName === "hidden" && r.oldValue !== null && !c.hidden) || (r.attributeName === "class" && !/(?:is-visible|is-active)/.test(r.oldValue || "") && /(?:is-visible|is-active)/.test(c.className)))) && !c.hidden) {
        clearTimeout(state.innerTimer);
        pack(c);
        show(c, state.enterFromEnd ? c.__pgPages.length - 1 : 0);
        state.enterFromEnd = false;
      }
    });
    containers.forEach((c) => mo.observe(c, { attributes: true, attributeFilter: ["hidden", "class"], attributeOldValue: true }));
    // 內容內部的顯示/隱藏（例如展開解答、完成面板）→ 重新切頁但停在同一頁
    // 只理會「內容本身」的 hidden 變化。分頁器自己切換 .pg-page 也會改 hidden，
    // 若不排除，重新切頁會再觸發自己，每 120ms 重排一次、永不停止，輸入框因此不斷失焦。
    const inner = new MutationObserver((records) => {
      const c = activeContainer(); if (!c || !c.__pgReady || state.repacking) return;
      // 也排除「值沒變」的重設（教科書動畫每幀都會重寫同一張 canvas 的 hidden）
      const changes=records.filter(r => {
        if (!c.contains(r.target) || containers.includes(r.target) || r.target.classList?.contains("pg-page")) return false;
        if (r.type === "childList") return !!r.target.closest?.(".validation,[data-prompt-template]");
        if (r.attributeName === "open") return true;
        return (r.oldValue !== null) !== r.target.hidden;
      });
      if(!changes.length)return;
      if(changes.every(r=>r.attributeName==="open")){
        clearTimeout(state.innerTimer);
        state.innerTimer=setTimeout(()=>{if(c!==activeContainer()||c.hidden)return;show(c,c.__pgIndex);inner.takeRecords();},120);
        return;
      }
      clearTimeout(state.innerTimer);
      state.innerTimer = setTimeout(() => {
        if(c !== activeContainer() || c.hidden)return;
        state.repacking = true;
        const current = document.activeElement;
        const anchor = c.contains(current) && current !== c ? current : (c.__pgPages[c.__pgIndex] && c.__pgPages[c.__pgIndex].querySelector("[id]"));
        const focused = keepFocus();
        pack(c);
        let idx = c.__pgIndex;
        if (anchor) { const p = anchor.closest(".pg-page"); if (p) idx = c.__pgPages.indexOf(p); }
        show(c, idx);
        focused();
        inner.takeRecords(); // 丟掉這次重排自己產生的紀錄
        state.repacking = false;
      }, 120);
    });
    containers.forEach((c) => inner.observe(c, { attributes: true, attributeFilter: ["hidden","open"], attributeOldValue: true, subtree: true, childList: true }));
  }

  // 重新切頁會搬動節點，正在輸入的欄位會失焦；記下來，切完還原焦點與游標位置
  function isTextField(el) { return !!el && (/^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === "INPUT" && !/^(radio|checkbox|button|submit|range|file)$/.test(el.type)) || el.isContentEditable); }
  function keepFocus() {
    const el = document.activeElement;
    if (!isTextField(el)) return () => {};
    let range = null;
    try { if (el.selectionStart != null) range = [el.selectionStart, el.selectionEnd]; } catch (e) { /* 部分 input type 不支援 */ }
    return () => {
      if (!el.isConnected || el.closest("[hidden]")) return;
      if (document.activeElement !== el) el.focus({ preventScroll: true });
      if (range) { try { el.setSelectionRange(range[0], range[1]); } catch (e) { /* 同上 */ } }
    };
  }

  // ---------- 操作 ----------
  prevBtn.addEventListener("click", prev);
  nextBtn.addEventListener("click", next);
  document.addEventListener("keydown", (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || "")) || e.target.isContentEditable) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); e.stopImmediatePropagation(); next(); }
    if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); e.stopImmediatePropagation(); prev(); }
  }, true);
  let touch = null;
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    if (e.target.closest("canvas,input,textarea,select,[data-no-swipe],.pg-bar")) { touch = null; return; }
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    const dt = Date.now() - touch.t;
    touch = null;
    if (dt > 800 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    dx < 0 ? next() : prev();
  }, { passive: true });

  // 頁內錨點連結 → 跳到該元素所在的頁
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || mode !== "doc") return;
    const id = a.getAttribute("href").slice(1);
    const target = id && document.getElementById(id);
    if (!target) { if (id === "top") { e.preventDefault(); state.docIndex = 0; show(containers[0], 0); } return; }
    const container = containers.find((c) => c.contains(target));
    if (!container) return;
    e.preventDefault();
    state.docIndex = containers.indexOf(container);
    if (!container.__pgReady) { container.hidden = false; pack(container); }
    const page = target.closest(".pg-page");
    show(container, page ? container.__pgPages.indexOf(page) : 0);
  });

  // 視窗尺寸／方向改變 → 重新切頁
  let rt;
  window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      const c = activeContainer(); if (!c || !c.__pgReady) return;
      if (c.__pgWidth === window.innerWidth && c.__pgHeight === window.innerHeight) return;
      // 螢幕鍵盤彈出只會改高度；此時重新切頁會讓輸入欄失焦、鍵盤收起，再觸發一次 resize
      if (c.__pgWidth === window.innerWidth && isTextField(document.activeElement)) return;
      const anchor = c.__pgPages[c.__pgIndex] && c.__pgPages[c.__pgIndex].querySelector("[id],h1,h2,h3,p");
      pack(c);
      let idx = 0;
      if (anchor) { const p = anchor.closest(".pg-page"); if (p) idx = c.__pgPages.indexOf(p); }
      show(c, idx);
    }, 150);
  });


  // Local inquiry returns must reveal the page containing the original evidence node.
  window.CoursePager = {
    next, prev,
    refresh() { const c=activeContainer(); if(c?.__pgReady) updateBar(c); },
    reveal(target) {
      const c = containers.find(c => c.contains(target)); if (!c) return false;
      if (!c.__pgReady) pack(c);
      const p = target.closest('.pg-page'); const i = p ? c.__pgPages.indexOf(p) : 0;
      if (mode === 'doc') state.docIndex = containers.indexOf(c);
      show(c, Math.max(0, i)); return true;
    },
    info() { const c=activeContainer(); return c ? {index:c.__pgIndex||0,count:c.__pgPages?.length||1,mode} : null; }
  };

  // ---------- 啟動 ----------
  function boot() {
    if (mode === "doc") {
      containers.forEach((c, i) => { c.hidden = i !== 0; });
      pack(containers[0]);
      show(containers[0], 0);
      return;
    }
    const c = activeContainer();
    if (c) { if (!c.__pgReady) pack(c); show(c, c.__pgIndex || 0); }
  }
  if (document.readyState === "complete") setTimeout(boot, 50);
  else window.addEventListener("load", () => setTimeout(boot, 50));
})();
