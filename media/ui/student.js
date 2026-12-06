/* 都卜勒效應 學生操作網頁：解鎖、自動儲存、作圖、核對提示、課末四題與紀錄下載。資料只存在本機瀏覽器。 */
(() => {
  'use strict';
  const KEY = 'doppler-lesson1:v1';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const stages = $$('.lesson-stage');
  const navs = $$('[data-nav]');
  const LAST = stages.length - 1;
  let state = { fields: {}, draw: {}, unlocked: 0, current: 0, quizFirst: null, quizLast: null, warned: {}, started: null, updated: null };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.fields) state = Object.assign(state, s); } catch (_) {}

  // ---------- 儲存 ----------
  const saveState = $('#save-state');
  let saveTimer;
  function save() {
    state.updated = new Date().toISOString();
    if (!state.started) state.started = state.updated;
    try { localStorage.setItem(KEY, JSON.stringify(state)); saveState.classList.add('is-saved'); saveState.lastChild.textContent = '已儲存在本機'; }
    catch (_) { saveState.classList.remove('is-saved'); saveState.lastChild.textContent = '無法儲存（請下載紀錄）'; }
  }
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); };

  // ---------- 欄位 ----------
  const fieldEls = $$('[data-qid]');
  function valueOf(id) { return state.fields[id] || ''; }
  function restoreFields() {
    for (const el of fieldEls) {
      const v = state.fields[el.dataset.qid];
      if (v == null) continue;
      if (el.type === 'radio') el.checked = el.value === v; else el.value = v;
    }
  }
  function onField(e) {
    const el = e.target.closest('[data-qid]'); if (!el) return;
    if (el.type === 'radio') { if (el.checked) state.fields[el.dataset.qid] = el.value; }
    else state.fields[el.dataset.qid] = el.value;
    mirror(); saveSoon();
  }
  document.addEventListener('input', onField);
  document.addEventListener('change', onField);
  function mirror() { $$('[data-mirror]').forEach(p => { p.textContent = valueOf(p.dataset.mirror) || '（尚未填寫）'; }); }

  // ---------- 作圖 ----------
  const pads = $$('canvas[data-draw]');
  function drawAxes(ctx, w, h) {
    ctx.fillStyle = '#fbfcfa'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#99b4ac'; ctx.lineWidth = 2; ctx.font = '22px "Noto Sans TC", sans-serif'; ctx.fillStyle = '#526965';
    const L = 90, R = w - 30, mid = h / 2;
    [[20, mid - 20, '音高'], [mid + 20, h - 40, '音量']].forEach(([top, bottom, name]) => {
      ctx.beginPath(); ctx.moveTo(L, top); ctx.lineTo(L, bottom); ctx.lineTo(R, bottom); ctx.stroke();
      ctx.save(); ctx.translate(40, (top + bottom) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(name, 0, 0); ctx.restore();
    });
    ctx.textAlign = 'center';
    [['A 駛近', 0.2], ['B 經過', 0.5], ['C 駛離', 0.8]].forEach(([t, f]) => {
      const x = L + (R - L) * f;
      ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, h - 40); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillText(t, x, h - 10);
    });
    ctx.textAlign = 'right'; ctx.fillText('時間 →', R, mid - 28);
  }
  function redraw(c) {
    const ctx = c.getContext('2d'), id = c.dataset.draw;
    drawAxes(ctx, c.width, c.height);
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const stroke of state.draw[id] || []) {
      ctx.beginPath(); stroke.forEach(([x, y], i) => i ? ctx.lineTo(x * c.width, y * c.height) : ctx.moveTo(x * c.width, y * c.height)); ctx.stroke();
    }
  }
  for (const c of pads) {
    let drawing = null;
    const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    c.addEventListener('pointerdown', e => { if (c.dataset.locked) return; c.setPointerCapture(e.pointerId); drawing = [pt(e)]; (state.draw[c.dataset.draw] ||= []).push(drawing); });
    c.addEventListener('pointermove', e => { if (!drawing) return; drawing.push(pt(e)); redraw(c); });
    const end = () => { if (drawing) { drawing = null; saveSoon(); } };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.style.touchAction = 'none';
    redraw(c);
  }
  $$('[data-clear]').forEach(b => b.addEventListener('click', () => {
    const c = $(`canvas[data-draw="${b.dataset.clear}"]`); if (c.dataset.locked) return;
    state.draw[b.dataset.clear] = []; redraw(c); saveSoon();
  }));

  // ---------- 鎖定保留的預測 ----------
  const LOCKS = { 1: ['Q1_REASON', 'Q1_ALT', 'Q1_DRAW'], 2: ['Q3_INITIAL'] };
  function applyLocks() {
    for (const [stage, ids] of Object.entries(LOCKS)) {
      if (state.unlocked <= Number(stage)) continue;
      for (const id of ids) {
        $$(`[data-qid="${id}"]`).forEach(el => { el.readOnly = true; el.classList.add('is-locked'); });
        const c = $(`canvas[data-draw="${id}"]`); if (c) { c.dataset.locked = '1'; c.classList.add('is-locked'); }
        const b = $(`[data-clear="${id}"]`); if (b) b.disabled = true;
      }
    }
  }

  // ---------- 階段 ----------
  function showStage(n) {
    n = Math.max(0, Math.min(state.unlocked, n));
    state.current = n;
    stages.forEach((s, i) => { s.hidden = i !== n; s.classList.toggle('is-visible', i === n); });
    navs.forEach((b, i) => { b.disabled = i > state.unlocked; b.classList.toggle('is-current', i === n); });
    $('#progress-fill').style.width = `${(state.unlocked / LAST) * 100}%`;
    document.querySelector('main').scrollTop = 0; window.scrollTo(0, 0);
    if (n === 6 && state.quizLast) showQuiz(state.quizLast, false);
    save();
  }
  navs.forEach(b => b.addEventListener('click', () => showStage(Number(b.dataset.nav))));

  function missing(stage) {
    const root = stages[stage], miss = [];
    for (const el of $$('[data-required]', root)) {
      if (el.type === 'radio') { if (!valueOf(el.dataset.qid)) miss.push(el); }
      else if (!String(el.value || '').trim()) miss.push(el);
    }
    return miss;
  }

  const HINTS = {
    3: () => {
      const m = [];
      if (valueOf('Q4_JIA_GAP') && valueOf('Q4_JIA_GAP') !== '較短') m.push('回看(b)圖：甲在聲源前方，圓心一個一個往甲靠近，相鄰波前的間距比(a)大還是小？');
      if (valueOf('Q4_YI_GAP') && valueOf('Q4_YI_GAP') !== '較長') m.push('回看(b)圖乙處：圓心一個一個離乙遠去，間距比(a)大還是小？');
      if ((valueOf('Q4_JIA_F') && valueOf('Q4_JIA_F') !== '高') || (valueOf('Q4_YI_F') && valueOf('Q4_YI_F') !== '低')) m.push('聲速不變時，用 v＝fλ 想一想：波長較短的地方，頻率較高還是較低？');
      return m;
    },
    4: () => {
      const m = [];
      const rows = [['0', 1.5, '相同'], ['P', 2.1, '較高'], ['M', 0.9, '較低']];
      for (const [k, , f] of rows) {
        const g = parseFloat(valueOf(`Q5C_${k}_GAP`)), n = parseFloat(valueOf(`Q5C_${k}_N`));
        const gEl = $(`[data-qid="Q5C_${k}_GAP"]`), nEl = $(`[data-qid="Q5C_${k}_N"]`);
        const [gl, gh] = gEl.dataset.range.split(',').map(Number), [nl, nh] = nEl.dataset.range.split(',').map(Number);
        if (!isNaN(g) && (g < gl || g > gh)) { m.push('聲源靜止、只有觀察者移動時，看「觀察者附近相鄰波前間距」的讀數：它有沒有改變？'); break; }
        if (!isNaN(n) && (n < nl || n > nh)) { m.push('請確認聲源速度為 0、聲源頻率為每秒 1.5 個，等「觀察者每秒接收」出現數字後再記錄。'); break; }
        if (valueOf(`Q5C_${k}_F`) && valueOf(`Q5C_${k}_F`) !== f) { m.push('把每秒接收的波前數和聲源每秒發出的 1.5 個比較：接收得多，聽到的頻率較高。'); break; }
      }
      return m;
    },
    5: () => {
      const m = [];
      const ok = valueOf('Q7A_JIA_DIR') === '長波長' && valueOf('Q7A_JIA_MOVE') === '遠離' && valueOf('Q7A_YI_DIR') === '短波長' && valueOf('Q7A_YI_MOVE') === '接近';
      if (!ok && valueOf('Q7A_JIA_DIR')) m.push('比較黑色暗線和白色短線的位置：往右是長波長（紅光端），往左是短波長。譜線往長波長移，表示光源遠離。');
      return m;
    },
  };
  function showHints(stage) {
    const box = $(`[data-feedback="${stage}"]`); if (!box || !HINTS[stage]) return [];
    const m = HINTS[stage]();
    box.hidden = !m.length;
    box.innerHTML = m.length ? '<b>回看提示</b>' + m.map(x => `<p>${x}</p>`).join('') : '';
    return m;
  }
  $$('[data-next]').forEach(btn => btn.addEventListener('click', () => {
    const stage = Number(btn.dataset.next), v = $(`[data-validation="${stage}"]`);
    const miss = missing(stage);
    if (miss.length) { v.textContent = `還有 ${miss.length} 個必填欄位未完成。`; miss[0].focus(); return; }
    const hints = showHints(stage);
    if (hints.length && !state.warned[stage]) { state.warned[stage] = true; v.textContent = '請先看上方的回看提示，必要時修改；再按一次即可繼續。'; save(); $(`[data-feedback="${stage}"]`).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    v.textContent = '';
    state.unlocked = Math.max(state.unlocked, stage + 1);
    applyLocks(); showStage(stage + 1); toast('已保留，開啟下一步');
  }));
  for (const k of Object.keys(HINTS)) $$('select,input', stages[k]).forEach(el => el.addEventListener('change', () => { if (!$(`[data-feedback="${k}"]`).hidden) showHints(Number(k)); }));

  // ---------- 課末四題 ----------
  const quiz = $('#quiz');
  function answers() { const a = {}; for (const fs of $$('[data-quiz]', quiz)) a[fs.dataset.quiz] = valueOf('QZ' + fs.dataset.quiz); return a; }
  function showQuiz(ans, announce) {
    let score = 0;
    for (const fs of $$('[data-quiz]', quiz)) {
      const chosen = ans[fs.dataset.quiz], ok = chosen === fs.dataset.answer, p = $('.answer-panel', fs);
      if (ok) score++;
      p.className = 'answer-panel is-visible' + (ok ? '' : ' is-wrong');
      p.innerHTML = `<b>${ok ? '答對了' : '正確答案為 (' + fs.dataset.answer + ')'}</b>　${fs.dataset.explain}`;
    }
    $('#quiz-score').textContent = `首次作答 ${state.quizFirst ? state.quizFirst.score : score} / 4　目前 ${score} / 4`;
    $('#quiz-next').hidden = false;
    if (announce) toast(`本次 ${score} / 4`);
    return score;
  }
  quiz.addEventListener('submit', e => {
    e.preventDefault();
    const a = answers(), v = $('[data-validation="6"]');
    if (Object.values(a).some(x => !x)) { v.textContent = '四題都要作答後才能提交。'; return; }
    v.textContent = '';
    const score = Object.entries(a).filter(([k, x]) => x === $(`[data-quiz="${k}"]`, quiz).dataset.answer).length;
    if (!state.quizFirst) state.quizFirst = { answers: a, score, time: new Date().toISOString() };
    state.quizLast = { answers: a, score, time: new Date().toISOString() };
    showQuiz(a, true); save();
  });
  $('#quiz-next').addEventListener('click', () => { state.unlocked = Math.max(state.unlocked, 7); showStage(7); });

  // ---------- 下載 ----------
  const LABELS = {
    META_CLASS: '班級', META_SEAT: '座號', META_CODE: '學生代碼', META_NAME: '姓名',
    Q1_ALT: 'Q1 文字描述', Q1_REASON: 'Q1 預測理由', Q2_F1: 'Q2 特徵①', Q2_F2: 'Q2 特徵②', Q2_SAME: 'Q2 音量最大與音高下降同時嗎', Q2_COMPARE: 'Q2 與預測比較', Q3_INITIAL: 'Q3 初步解釋（原答）',
    Q4_JIA_GAP: 'Q4 甲 間距', Q4_JIA_F: 'Q4 甲 頻率', Q4_YI_GAP: 'Q4 乙 間距', Q4_YI_F: 'Q4 乙 頻率', Q4_REASON: 'Q4 理由', Q3_REVISED: 'Q3 修正後解釋',
    Q5A_PRED: 'Q5a 預測', Q5A_PLAN: 'Q5a 記錄計畫', Q5C_0_GAP: 'Q5c 靜止 間距', Q5C_0_N: 'Q5c 靜止 每秒接收', Q5C_0_F: 'Q5c 靜止 頻率', Q5C_P_GAP: 'Q5c 朝向 間距', Q5C_P_N: 'Q5c 朝向 每秒接收', Q5C_P_F: 'Q5c 朝向 頻率', Q5C_M_GAP: 'Q5c 背離 間距', Q5C_M_N: 'Q5c 背離 每秒接收', Q5C_M_F: 'Q5c 背離 頻率',
    Q6: 'Q6 結論', Q7A_JIA_DIR: 'Q7a 甲 方向', Q7A_JIA_MOVE: 'Q7a 甲 運動', Q7A_YI_DIR: 'Q7a 乙 方向', Q7A_YI_MOVE: 'Q7a 乙 運動', Q7B_CLAIM: 'Q7b 有問題的說法', Q7B_FIX: 'Q7b 修正', Q7B_EVIDENCE: 'Q7b 依據',
    QZ1: '課末第1題（最後作答）', QZ2: '課末第2題（最後作答）', QZ3: '課末第3題（最後作答）', QZ4: '課末第4題（最後作答）',
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function fileBase() { return `都卜勒效應紀錄_${(valueOf('META_CODE') || '未填代碼').replace(/[^\w一-鿿-]/g, '')}`; }
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function recordHTML() {
    const c = $('canvas[data-draw="Q1_DRAW"]'); redraw(c);
    const rows = Object.entries(LABELS).map(([k, l]) => `<tr><th>${esc(l)}</th><td>${esc(valueOf(k)).replace(/\n/g, '<br>')}</td></tr>`).join('');
    const qf = state.quizFirst ? `首次：${Object.entries(state.quizFirst.answers).map(([k, v]) => k + '(' + v + ')').join('　')}，${state.quizFirst.score}/4` : '尚未提交';
    return `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><title>${fileBase()}</title><style>body{font-family:"Noto Sans TC",sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#16302d}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cad9d4;padding:8px;text-align:left;vertical-align:top}th{width:30%;background:#edf4f1}img{max-width:100%;border:1px solid #cad9d4}</style></head><body><h1>都卜勒效應　學習紀錄</h1><p>下載時間：${new Date().toLocaleString()}</p><h2>Q1 預測圖</h2><img src="${c.toDataURL('image/png')}" alt="Q1 預測圖"><h2>作答</h2><table>${rows}<tr><th>課末四題</th><td>${esc(qf)}</td></tr></table></body></html>`;
  }
  $('#download-html').addEventListener('click', () => download(fileBase() + '.html', new Blob([recordHTML()], { type: 'text/html' })));
  $('#quick-download').addEventListener('click', () => download(fileBase() + '.html', new Blob([recordHTML()], { type: 'text/html' })));
  $('#download-json').addEventListener('click', () => download(fileBase() + '.json', new Blob([JSON.stringify({ format: 'doppler-lesson1/1.0', ...state }, null, 2)], { type: 'application/json' })));
  $('#reset-course').addEventListener('click', () => { if (confirm('確定要清除這台裝置上的所有回答並重新開始嗎？清除後無法復原。')) { try { localStorage.removeItem(KEY); } catch (_) {} location.reload(); } });

  // ---------- 提示 ----------
  const toastEl = $('#toast'); let tt;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('is-visible'); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('is-visible'), 1800); }

  restoreFields(); mirror(); applyLocks();
  if (state.updated) { saveState.classList.add('is-saved'); saveState.lastChild.textContent = '已儲存在本機'; }
  showStage(state.current || 0);
})();
