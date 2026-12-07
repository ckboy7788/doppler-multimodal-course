/* Pair the original textbook nodes in the supplied forest reading template. */
(() => {
  'use strict';
  const sources = [...document.querySelectorAll('.book-page')];
  if (!sources.length || !window.BookController) return;
  document.documentElement.classList.add('forest-book');
  const storage = document.createElement('div');
  storage.className = 'forest-storage'; storage.hidden = true;
  document.body.append(storage);
  const original = [...document.querySelectorAll('.book-page :is(p,h1,h2,h3,figcaption,legend,label,li,th,td,summary)')];
  original.forEach((e, i) => e.dataset.bookSourceItem = String(i));
  const normalize = s => s.replace(/\s+/g, ' ').trim();
  const originalText = original.map(e => normalize(e.textContent));
  const takeaways = [
    '',
    '警笛本身的頻率沒有改變；救護車<strong>接近</strong>時聽到的頻率較高，<strong>遠離</strong>時較低。<strong>音量</strong>與<strong>音高</strong>要分開判斷。',
    '聲源移動時，波速不變；前方<strong>波長變短、頻率變高</strong>，後方<strong>波長變長、頻率變低</strong>。',
    '觀察者移動時，空氣中的<strong>波長不變</strong>；改變的是觀察者<strong>每秒接收的波前數</strong>。',
    '<strong>視波速</strong>只和觀察者的移動有關，<strong>視波長</strong>只和波源的移動有關，<strong>視頻率</strong>和兩者的相對速度有關：相對接近變高，相對遠離變低。',
    '決定頻率的是沿波源與觀察者<strong>連線方向</strong>的速度分量（<strong>接近速度</strong> v cosθ），不是相對速度的大小；速度和連線垂直時，頻率不變。',
    '光譜線往長波長移動稱為<strong>紅移</strong>，表示光源遠離；往短波長移動稱為<strong>藍移</strong>，表示光源接近。',
    '<strong>測速雷達</strong>、<strong>都卜勒超音波</strong>與<strong>氣象雷達</strong>都由反射波的頻率變化判斷物體的運動。',
    '只看<strong>連線上</strong>的相對運動：相對接近，視頻率變高；相對遠離，視頻率變低。觀察者移動改變<strong>視波速</strong>，波源移動改變<strong>視波長</strong>。',
    '本教材的圖片、模擬與聲音檔皆為自製；外部資源僅以連結引用。'
  ];
  const data = sources.map((source, index) => ({ source, index, recipes: [], sheets: [], notes: [], built: false, view: 0 }));
  const visibleText = e => normalize(e.textContent).length || e.querySelector('canvas,img,svg,input,button');
  const moveToStorage = e => { storage.append(e); return e; };
  function groupProse(article, groups) {
    let nodes = [];
    const flush = () => { if (nodes.length) { groups.push(nodes); nodes.forEach(moveToStorage); nodes = []; } };
    for (const node of [...article.children]) {
      if (node.matches('.ai-prompt-card')) continue;
      if (node.matches('h2') && nodes.length) flush();
      if(node.matches('ul,ol')&&node.children.length>1){for(const item of [...node.children]){const list=node.cloneNode(false);list.removeAttribute('id');list.append(item);nodes.push(list);}}else nodes.push(node);
    }
    flush();
  }
  for (const d of data.slice(1)) {
    const source = d.source;
    const head = source.querySelector('.chapter-head');
    d.title = head?.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim() || document.title;
    d.kicker = head?.querySelector('.chapter-kicker')?.textContent || '都卜勒效應';
    d.intro = head?.querySelector('.chapter-deck')?.textContent || '';
    d.header = head; if (head) moveToStorage(head);
    source.querySelector('.page-number')?.remove();
    d.notes = [...source.querySelectorAll('.ai-prompt-card')]; d.notes.forEach(moveToStorage);
    const groups = [], media = [], extras = [];
    for (const article of source.querySelectorAll('article.prose-column,article.closing-prose')) groupProse(article, groups);
    const figures = [...source.querySelectorAll('figure.multimodal-figure')].filter(e => !e.parentElement.closest('figure.multimodal-figure'));
    for (const figure of figures) {
      // Each apparatus photograph remains readable, with its original caption.
      for (const nested of figure.querySelectorAll(':scope > .real-photo-grid > figure,:scope > .film-photo-pair > figure')) media.push(moveToStorage(nested));
      media.push(moveToStorage(figure));
    }
    for (const node of [...source.querySelectorAll('.page4-interference-map,.compare-table')]) { const boundary=node.querySelector('.book-energy-boundary');if(boundary)groups.push([moveToStorage(boundary)]);media.push(moveToStorage(node)); }
    const visit = node => {
      if (!visibleText(node)) return;
      if(node.matches('.light-concept-check')){
        for(const part of [...node.children]){if(part.matches('.concept-head,.concept-item,.concept-actions'))extras.push({type:'concept',node:moveToStorage(part),text:[]});}
        return;
      }
      if (node.matches('.exam-box')) {
        const fields = [...node.querySelectorAll('fieldset')];
        extras.push(...fields.map((field, question) => ({ type: 'exercise', node, fields, question, text: [] })));
        moveToStorage(node); return;
      }
      if (node.matches('.photo-gallery')) {
        const photos = [...node.children]; photos.forEach(moveToStorage);
        for (let i = 0; i < photos.length; i += 2) extras.push({ type: 'gallery', photos: photos.slice(i, i + 2), text: [] });
        return;
      }
      if (node.matches('.reference-grid')) {
        for (const section of [...node.children]) {
          const heading = section.querySelector('h2');
          const items = [...section.querySelectorAll('ol > li')];
          items.forEach((item, i) => {
            const list = document.createElement('ol'); list.start = i + 1; list.append(item);
            groups.push(i === 0 && heading ? [moveToStorage(heading), moveToStorage(list)] : [moveToStorage(list)]);
          });
        }
        return;
      }
      if (node.matches('p,aside,ol,ul,table,details,.world-intro,.mechanism-grid')) { groups.push([moveToStorage(node)]); return; }
      if (node.children.length) for (const child of [...node.children]) visit(child);
      else if (visibleText(node)) groups.push([moveToStorage(node)]);
    };
    for (const child of [...source.children]) visit(child);
    // The same original media node follows the related text across reading pages.
    // Controls, model state, images and field listeners are never cloned.
    const byId = id => media.find(m => m.id === id);
    let lastMedia = null;
    groups.forEach((text, i) => {
      const tagged = text.flatMap(n => [n, ...n.querySelectorAll('[data-fig]')]).find(n => n.dataset && n.dataset.fig && byId(n.dataset.fig));
      const m = tagged ? byId(tagged.dataset.fig) : (lastMedia || (media.length ? media[Math.min(media.length - 1, Math.floor(i * media.length / groups.length))] : null));
      lastMedia = m; d.recipes.push({ type: 'reading', text, media: m });
    });
    const used = new Set(d.recipes.map(r => r.media));
    media.filter(e => !used.has(e)).forEach(node => d.recipes.push({ type: 'reading', text: [], media: node }));
    const packed=[];for(const recipe of d.recipes){const previous=packed.at(-1);if(previous?.type==='reading'&&recipe.type==='reading'&&previous.media===recipe.media)previous.text.push(...recipe.text);else packed.push(recipe);}d.recipes=packed;
    d.recipes.push(...extras);
    for (const child of [...source.children]) child.remove();
  }
  const pager = document.createElement('nav'); pager.className = 'forest-pager'; pager.setAttribute('aria-label', '教科書翻頁');
  pager.innerHTML = '<button type="button" class="forest-prev" aria-label="上一頁">← <span>上一頁</span></button><div class="forest-page-count" role="status" aria-live="polite"><b></b><span></span></div><button type="button" class="forest-next" aria-label="下一頁"><span>下一頁</span> →</button>';
  document.body.append(pager);
  const dialog = document.createElement('dialog'); dialog.className = 'forest-dialog'; dialog.setAttribute('aria-label', '本節延伸提問');
  dialog.innerHTML = '<button type="button" class="forest-dialog-close">關閉 ×</button><div class="forest-dialog-content"></div>';
  document.body.append(dialog);
  let current = window.BookController.index, enterEnd = false, rendering = false;
  let zoomed = null;
  function closeNote() { dialog.close(); for (const e of dialog.querySelectorAll('.ai-prompt-card')) { e.open = false; moveToStorage(e); } if (zoomed) { zoomed.host.append(zoomed.node); zoomed = null; } dialog.querySelector('.forest-dialog-content').replaceChildren();dialog.classList.remove('is-media');dialog.setAttribute('aria-label','本節延伸提問'); }
  dialog.querySelector('button').onclick = closeNote;
  dialog.addEventListener('cancel', e => { e.preventDefault(); closeNote(); });
  dialog.addEventListener('click', e => { if (e.target === dialog) closeNote(); });
  function openNote(d) { const host = dialog.querySelector('.forest-dialog-content'); for (const node of d.notes) { node.open = true; host.append(node); } dialog.showModal(); }
  function zoom(node, host) { zoomed={node,host};dialog.classList.add('is-media');dialog.setAttribute('aria-label','放大圖像與操作');const panel=document.createElement('div');panel.className='forest-media';panel.append(node);dialog.querySelector('.forest-dialog-content').append(panel);dialog.showModal(); }
  function header(d, continuation, focusTitle) {
    const h = document.createElement('header'); h.className = 'forest-head';
    const k = document.createElement('p'); k.className = 'forest-kicker'; k.textContent = d.kicker;
    const title = document.createElement('h1'); title.textContent = focusTitle || d.title;
    h.append(k, title);
    if (!continuation && d.intro) { const p = document.createElement('p'); p.className = 'forest-intro'; p.textContent = d.intro; h.append(p); }
    return h;
  }
  function makeSheet(d, recipe, continuation = false) {
    const sheet = document.createElement('section'); sheet.className = 'forest-sheet'; sheet.dataset.recipeType = recipe.type;
    let focusTitle='';if(innerWidth<=600||innerHeight<650){if(recipe.type==='exercise')focusTitle='概念檢核｜第 '+(recipe.question+1)+' 題';else if(recipe.type==='gallery')focusTitle='生活與科技應用';else if(!recipe.text.length&&recipe.media){focusTitle=recipe.media.matches('table')?'觀察結果比較':recipe.media.querySelector('figcaption b')?.textContent.replace(/^圖\s*[\d-]+\s*/, '').replace(/[。．]\s*$/,'')||'';}}
    if(recipe.type==='concept')focusTitle=recipe.node.dataset.conceptItem?'概念檢核｜第 '+recipe.node.dataset.conceptItem+' 題':'課末四題概念檢核';
    sheet.append(header(d, continuation,focusTitle));
    const body = document.createElement('div'); body.className = 'forest-body'; sheet.append(body);
    const text = document.createElement('div'); text.className = 'forest-prose' + (d.index === 9 ? ' is-reference' : '');
    let mediaHost;
    if (recipe.type === 'reading') {
      if (recipe.text.length) {
        const column = document.createElement('div'); column.className = 'forest-column';
        const label = document.createElement('div'); label.className = 'forest-block-label'; label.textContent = d.index === 9 ? '資料來源與授權' : '課文內容'; column.append(label, text); body.append(column);
      }
      if (recipe.media) {
        const column = document.createElement('div'); column.className = 'forest-column';
        const label = document.createElement('div'); label.className = 'forest-block-label'; label.textContent = recipe.media.querySelector('canvas') ? '互動觀察與圖說' : '圖片、圖解與圖說';
        const enlarge = document.createElement('button');enlarge.type='button';enlarge.className='forest-zoom';enlarge.textContent='放大查看';label.append(enlarge);enlarge.onclick=()=>zoom(recipe.media,mediaHost);
        mediaHost = document.createElement('div'); mediaHost.className = 'forest-media'; column.append(label, mediaHost); body.append(column); mediaHost.append(recipe.media);
      }
      if (!recipe.text.length || !recipe.media) body.classList.add('is-wide');
    } else {
      body.classList.add('is-wide');
      mediaHost = document.createElement('div'); mediaHost.className = recipe.type === 'gallery' ? 'forest-gallery' : 'forest-media'; body.append(mediaHost);
      if (recipe.type === 'gallery') for (const photo of recipe.photos) mediaHost.append(photo);
      if(recipe.type==='concept')mediaHost.append(recipe.node);
      if (recipe.type === 'exercise') { recipe.node.classList.add('forest-exercise'); mediaHost.append(recipe.node); recipe.fields.forEach((f, i) => f.hidden = i !== recipe.question); }
    }
    const takeaway = document.createElement('aside'); takeaway.className = 'forest-takeaway';
    takeaway.innerHTML = '<h3>本節重點</h3><p>' + takeaways[d.index] + '</p>';
    if (d.notes.length) { const b = document.createElement('button'); b.type = 'button'; b.className = 'forest-note-button'; b.textContent = '延伸提問'; b.onclick = () => openNote(d); takeaway.append(b); }
    if(!['exercise','concept'].includes(recipe.type))sheet.append(takeaway); d.source.append(sheet);
    const view = { sheet, text, mediaHost, recipe }; d.sheets.push(view); return view;
  }
  function attachMedia(view) {
    const { recipe, mediaHost } = view;
    if (recipe.media) mediaHost.append(recipe.media);
    if (recipe.photos) for (const photo of recipe.photos) mediaHost.append(photo);
    if(recipe.type==='concept')mediaHost.append(recipe.node);
    if (recipe.type === 'exercise') { mediaHost.append(recipe.node); recipe.fields.forEach((f, i) => f.hidden = i !== recipe.question); }
  }
  function fits(view) { return view.text.scrollHeight <= view.text.clientHeight + 1; }
  function build(d) {
    rendering = true;
    for (const recipe of d.recipes) {
      for (const n of recipe.text || []) moveToStorage(n);
      if (recipe.media) moveToStorage(recipe.media);
      if (recipe.node) moveToStorage(recipe.node);
      for (const photo of recipe.photos || []) moveToStorage(photo);
    }
    d.sheets.forEach(v => v.sheet.remove()); d.sheets = [];
    const recipes=d.recipes.flatMap(r=>innerWidth<=600&&r.type==='gallery'?r.photos.map(photo=>({...r,base:r,photos:[photo]})):r.type==='reading'&&r.text.length&&r.media&&innerWidth<=600?[{...r,base:r,media:null},{...r,base:r,text:[]}]:[r]);
    for (const recipe of recipes) {
      let view = makeSheet(d, recipe, d.sheets.length > 0), count = 0;
      if (recipe.type === 'reading') {
        let heading = null;
        for (const node of recipe.text) {
          if(/^H[23]$/.test(node.tagName))heading=node;
          view.text.append(node);
          if (count > 0 && !fits(view) && [...view.text.children].slice(0,-1).some(e => !/^H[23]$/.test(e.tagName))) {
            view.text.removeChild(node);let carry=null;if(!/^H[23]$/.test(node.tagName)&&/^H[23]$/.test(view.text.lastElementChild?.tagName)){carry=view.text.lastElementChild;carry.remove();}view.sheet.hidden = true;
            view = makeSheet(d, recipe, true); count = 0;
            if(carry){view.text.append(carry);count=1;}
            else if (heading && node !== heading) { const h = heading.cloneNode(true); h.removeAttribute('data-book-source-item'); h.querySelectorAll('[data-book-source-item]').forEach(e => e.removeAttribute('data-book-source-item')); view.text.append(h); }
            view.text.append(node);
          }
          count++;
        }
      }
      view.sheet.hidden = true;
    }
    d.built = true; rendering = false;
  }
  function show(sourceIndex = current, viewIndex = 0) {
    current = sourceIndex; const d = data[current];
    if (current) {
      if (!d.built) build(d);
      d.view = Math.max(0, Math.min(d.sheets.length - 1, viewIndex));
      d.sheets.forEach((view, i) => view.sheet.hidden = i !== d.view);
      attachMedia(d.sheets[d.view]);
    } else d.view = 0;
    document.title = (current ? d.title : "都卜勒效應") + "｜高中物理教科書";
    if (window.parent !== window) parent.postMessage({type:"local-course-state",title:current?d.title:"都卜勒效應",page:current},"*");
    const count = current ? d.sheets.length : 1;
    pager.querySelector('b').textContent = `${d.view + 1} / ${count}`;
    pager.querySelector('.forest-page-count>span').textContent = current ? d.kicker : '都卜勒效應';
    pager.querySelector('.forest-prev').disabled = current === 0 && d.view === 0;
    pager.querySelector('.forest-next').disabled = current === sources.length - 1 && d.view === count - 1;
    pager.dataset.source = String(current);
    requestAnimationFrame(() => window.dispatchEvent(new Event('forest-media-resized')));
  }
  function navigate(direction) {
    if (dialog.open) return;
    const d = data[current], count = current ? d.sheets.length : 1;
    if (d.view + direction >= 0 && d.view + direction < count) { show(current, d.view + direction); return; }
    const next = current + direction; if (next < 0 || next >= sources.length) return;
    enterEnd = direction < 0; window.BookController.showPage(next);
  }
  pager.querySelector('.forest-prev').onclick = () => navigate(-1);
  pager.querySelector('.forest-next').onclick = () => navigate(1);
  document.addEventListener('book-source-changed', e => { if(dialog.open)closeNote();const d = data[e.detail.index]; if (e.detail.index && !d.built) build(d); show(e.detail.index, enterEnd ? d.sheets.length - 1 : 0); enterEnd = false; });
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || dialog.open || e.target.closest('input,select,textarea,[contenteditable="true"]') || e.target.closest('button') && !e.target.closest('.forest-pager')) return;
    if (['ArrowRight', 'PageDown'].includes(e.key)) { e.preventDefault(); navigate(1); }
    if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); navigate(-1); }
  });
  const answerKey = 'doppler-textbook:answers:1';
  try { const answers = JSON.parse(localStorage.getItem(answerKey) || '{}'); for (const [name, value] of Object.entries(answers)) for (const input of document.querySelectorAll('input[type="radio"]')) if ((input.form?.id+':'+input.name) === name && input.value === value) input.checked = true; } catch (_) {}
  document.addEventListener('change', e => { if (!e.target.matches('input[type="radio"]')) return; const answers = {}; for (const input of document.querySelectorAll('input[type="radio"]:checked')) answers[input.form?.id+':'+input.name] = input.value; try { localStorage.setItem(answerKey, JSON.stringify(answers)); } catch (_) {} });
  let timer, width = innerWidth, height = innerHeight;
  window.addEventListener('resize', () => { if (width === innerWidth && height === innerHeight) return; width = innerWidth; height = innerHeight; clearTimeout(timer); timer = setTimeout(() => { if (rendering) return; const d = data[current], oldView = d.view, anchor = d.sheets[oldView]?.text.querySelector('[data-book-source-item]'); data.slice(1).forEach(x => x.built = false); if (current) build(d); const same = anchor ? d.sheets.findIndex(v => v.text.contains(anchor)) : -1;show(current, same >= 0 ? same : oldView); }, 180); });
  function integrity() {
    const assigned = data.flatMap(d => [d.header, ...d.notes, ...d.recipes.flatMap(r => [...(r.text || []), r.media, r.node, ...(r.photos || [])])]).filter(Boolean);
    return {originalCount:original.length,disconnected:original.flatMap((e,i)=>e.isConnected?[]:[i]),changed:original.flatMap((e,i)=>normalize(e.textContent)===originalText[i]?[]:[i]),unassigned:original.flatMap((e,i)=>e.closest('.cover-page')||assigned.some(n=>n===e||n.contains(e))?[]:[i]),recipes:data.map(d=>d.recipes.length)};
  }
  window.ForestBookReader = { data, show: (source, view = 0) => { if (current !== source) window.BookController.showPage(source); show(source, view); }, next: () => navigate(1), prev: () => navigate(-1), audit:integrity };
  window.CoursePager = { info: () => ({ index: data[current].view, count: current ? data[current].sheets.length : 1, mode: 'book', source: current }), reveal: el => { for (const d of data.slice(1)) { const recipe = d.recipes.find(r => [...(r.text || []), r.media, r.node, ...(r.photos || [])].filter(Boolean).some(n => n === el || n.contains(el))); if (!recipe) continue; if (current !== d.index) window.BookController.showPage(d.index); if (!d.built) build(d); const index = d.sheets.findIndex(v => (v.recipe === recipe || v.recipe.base === recipe) && (v.text.contains(el) || !recipe.text.length || recipe.media?.contains(el) || recipe.node?.contains(el))); show(d.index, Math.max(0, index)); return; } } };
  show(current);
})();
