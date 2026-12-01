/* ==========================================================================
   MatryoVid — Interactive Labs, Live Canvas Demos, and Paper Charts
   Zero external chart/UI dependencies; works on GitHub Pages, Zipline, & local.
   ========================================================================== */

(function () {
  'use strict';

  const D = window.MATRYO_DATA;
  if (!D) return;

  // Deterministic PRNG for stable token score rankings
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Image cache for frames & cells
  const IMG = {};
  function loadImage(src) {
    if (IMG[src]) return IMG[src];
    const p = new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
    IMG[src] = p;
    return p;
  }

  // Build 14x14 ranked token table for Hair frames anchored on real Q-Evidence cells
  function gridSetFromTokKey(key) {
    const entry = D.tokens[key];
    const s = new Set();
    if (!entry) return s;
    for (const [cx, cy] of entry.cells) {
      const gx = Math.max(0, Math.min(13, Math.floor(cx * 14)));
      const gy = Math.max(0, Math.min(13, Math.floor(cy * 14)));
      s.add(gy * 14 + gx);
    }
    return s;
  }

  const HAIR_RANKED = (() => {
    const r = mulberry32(99);
    const list = [];
    for (let k = 0; k < 4; k++) {
      const kept = gridSetFromTokKey(`matryo_hair${k}`);
      const f = D.hairFocus[k];
      for (let i = 0; i < 196; i++) {
        const gx = i % 14;
        const gy = Math.floor(i / 14);
        const cx = (gx + 0.5) / 14;
        const cy = (gy + 0.5) / 14;
        const dx = Math.max(f[0] - cx, 0, cx - f[2]);
        const dy = Math.max(f[1] - cy, 0, cy - f[3]);
        const d = Math.hypot(dx, dy);
        const score = kept.has(i)
          ? 1.0 + r() * 0.35
          : 0.78 * Math.exp(-d * 6.5) + r() * 0.16;
        list.push({ k, i, gx, gy, score, isCore: kept.has(i) });
      }
    }
    list.sort((a, b) => b.score - a.score);
    list.forEach((o, idx) => { o.rank = idx; });
    const byFrame = [[], [], [], []];
    list.forEach((o) => byFrame[o.k].push(o));
    return { all: list, byFrame, coreCount: list.filter((o) => o.isCore).length };
  })();

  // =========================================================================
  // Shared High-DPI Real Token Patch Canvas Renderer (14x14 SigLIP Grid)
  // =========================================================================
  const EX_BUDGET_KEYS = ['0.5', '1', '2', '5', '10', '100'];
  const EX_BUDGET_META = {
    '0.5': { label: '0.5%', rule: 'Adaptive Quota (r=1)', spd: '10.7×', ms: '17.9 ms' },
    '1':   { label: '1%',   rule: 'Adaptive Quota (r=1)', spd: '10.7×', ms: '17.9 ms' },
    '2':   { label: '2%',   rule: 'Adaptive Merge (r=2)', spd: '10.1×', ms: '18.9 ms' },
    '5':   { label: '5%',   rule: 'Adaptive Merge (r=4)', spd: '8.6×',  ms: '22.2 ms' },
    '10':  { label: '10%',  rule: 'Adaptive Merge (r=8)', spd: '6.4×',  ms: '29.9 ms' },
    '100': { label: '100%', rule: 'Full Uncompressed',    spd: '1.0×',  ms: '191.1 ms' },
  };
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];

  function getOptionText(ex, letter) {
    const idx = LETTERS.indexOf(letter);
    if (idx < 0 || !ex.options || !ex.options[idx]) return letter || '?';
    return ex.options[idx];
  }

  function renderBudgetTokenCanvas(canvas, img, ex, slot, budgetKey, opts = {}) {
    if (!canvas) return;
    const targetW = opts.width || 560;
    const aspect = ex.aspect || (16 / 9);
    const targetH = Math.round(targetW / aspect);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const cw = W / 14, ch = H / 14;
    const showGrid = opts.showGrid !== false;
    const colorTiers = opts.colorTiers !== false;
    const scaleLw = targetW >= 760 ? 1.35 : 1.0;

    ctx.clearRect(0, 0, W, H);
    if (img) {
      ctx.drawImage(img, 0, 0, W, H);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, W, H);
    }

    if (budgetKey === '100') {
      if (showGrid) {
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 0.8 * scaleLw;
        for (let g = 1; g < 14; g++) {
          ctx.beginPath(); ctx.moveTo(g * cw, 0); ctx.lineTo(g * cw, H); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, g * ch); ctx.lineTo(W, g * ch); ctx.stroke();
        }
      }
      return;
    }

    // Dim unselected background
    ctx.fillStyle = 'rgba(11, 17, 30, 0.72)';
    ctx.fillRect(0, 0, W, H);

    if (showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 0.75 * scaleLw;
      for (let g = 1; g < 14; g++) {
        ctx.beginPath(); ctx.moveTo(g * cw, 0); ctx.lineTo(g * cw, H); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, g * ch); ctx.lineTo(W, g * ch); ctx.stroke();
      }
    }

    const bEntry = ex.budgets[budgetKey];
    const cells = (bEntry && bEntry.cells && bEntry.cells[slot]) || [];
    if (!cells.length) return;

    const coreSet = new Set([
      ...((ex.budgets['0.5'] && ex.budgets['0.5'].cells[slot]) || []),
      ...((ex.budgets['1'] && ex.budgets['1'].cells[slot]) || []),
    ]);
    const midSet = new Set([
      ...((ex.budgets['2'] && ex.budgets['2'].cells[slot]) || []),
      ...((ex.budgets['5'] && ex.budgets['5'].cells[slot]) || []),
    ]);

    // First pass: crisp bright pixels for all selected cells
    if (img) {
      const iw = img.naturalWidth, ih = img.naturalHeight;
      for (const cellIdx of cells) {
        const rr = Math.floor(cellIdx / 14);
        const cc = cellIdx % 14;
        ctx.drawImage(
          img,
          (cc / 14) * iw, (rr / 14) * ih, iw / 14, ih / 14,
          cc * cw, rr * ch, cw, ch
        );
      }
    }

    // Second pass: crisp borders (draw broader tiers first, core gold on top!)
    const ordered = cells.slice().sort((a, b) => {
      const ta = coreSet.has(a) ? 2 : (midSet.has(a) ? 1 : 0);
      const tb = coreSet.has(b) ? 2 : (midSet.has(b) ? 1 : 0);
      return ta - tb;
    });

    for (const cellIdx of ordered) {
      const rr = Math.floor(cellIdx / 14);
      const cc = cellIdx % 14;
      const x = cc * cw, y = rr * ch;
      let stroke = '#f59e0b';
      let lw = 2.2 * scaleLw;
      if (colorTiers) {
        if (coreSet.has(cellIdx)) {
          stroke = '#f59e0b';
          lw = 2.4 * scaleLw;
        } else if (midSet.has(cellIdx)) {
          stroke = '#2563eb';
          lw = 1.9 * scaleLw;
        } else {
          stroke = '#38bdf8';
          lw = 1.65 * scaleLw;
        }
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.strokeRect(x + 0.6, y + 0.6, cw - 1.2, ch - 1.2);
    }
  }

  // =========================================================================
  // Flagship Lab 1: Multi-Example Interactive Percentage Explorer (0.5%–100%)
  // =========================================================================
  function initMultiExampleExplorer() {
    const examples = D.budgetExamples;
    if (!examples || !examples.length) return;

    const pickerEl = document.getElementById('ex-picker');
    const metaEl = document.getElementById('ex-meta-row');
    const qEl = document.getElementById('ex-question');
    const optsEl = document.getElementById('ex-options');
    const verdictEl = document.getElementById('ex-verdict-card');
    const pillsEl = document.getElementById('ex-budget-pills');
    const sliderEl = document.getElementById('ex-budget-slider');
    const sweepBtn = document.getElementById('ex-sweep-btn');
    const tierToggle = document.getElementById('ex-tier-toggle');
    const gridToggle = document.getElementById('ex-grid-toggle');
    const framesStrip = document.getElementById('ex-frames-strip');
    const statsEl = document.getElementById('ex-telemetry-stats');
    const legendEl = document.getElementById('ex-tier-legend');
    const insightEl = document.getElementById('ex-insight-box');

    // Zoom modal nodes
    const modalEl = document.getElementById('ex-zoom-modal');
    const zoomTitle = document.getElementById('ex-zoom-title');
    const zoomSub = document.getElementById('ex-zoom-sub');
    const zoomPills = document.getElementById('ex-zoom-pills');
    const zoomClose = document.getElementById('ex-zoom-close');
    const zoomCanvas = document.getElementById('ex-zoom-canvas');
    const zoomVerdict = document.getElementById('ex-zoom-verdict');

    if (!pickerEl || !framesStrip) return;

    let activeExIdx = 0;
    let activeBudIdx = 1; // default: 1%
    let sweeping = false;
    let sweepTimer = null;
    let zoomSlot = null;
    let renderToken = 0;

    function preloadExample(ex) {
      ex.frames.forEach((f) => loadImage(f.src));
    }

    function stopSweep() {
      if (!sweeping) return;
      clearInterval(sweepTimer);
      sweeping = false;
      sweepBtn.textContent = '▶ Animate 0.5% → 100%';
    }

    function renderPicker() {
      pickerEl.innerHTML = examples.map((ex, i) => `
        <button type="button" class="ex-card ${i === activeExIdx ? 'active' : ''}" data-ex-idx="${i}" role="tab" aria-selected="${i === activeExIdx}">
          <div class="ex-card-thumb"><img src="${ex.thumb}" alt="${ex.title}" loading="lazy" /></div>
          <div class="ex-card-body">
            <div class="ex-card-title">${ex.title}</div>
            <div class="ex-card-sub">
              <span class="ex-mini-tag ${ex.badgeTone}">${ex.badge}</span>
              <span>${ex.bench}</span>
            </div>
          </div>
        </button>
      `).join('');

      pickerEl.querySelectorAll('[data-ex-idx]').forEach((btn) => {
        const idx = Number(btn.dataset.exIdx);
        btn.addEventListener('mouseenter', () => preloadExample(examples[idx]));
        btn.addEventListener('click', () => {
          if (activeExIdx === idx) return;
          stopSweep();
          activeExIdx = idx;
          renderPicker();
          renderActiveExample();
        });
      });
    }

    function renderBudgetPills(container, ex) {
      container.innerHTML = EX_BUDGET_KEYS.map((bk, idx) => {
        const b = ex.budgets[bk];
        const isAct = idx === activeBudIdx;
        const lbl = bk === '100' ? '100% Full' : `${bk}%`;
        return `
          <button type="button" class="ex-bpill ${isAct ? 'active' : ''}" data-bidx="${idx}" title="LLaVA-OV-7B at ${lbl}: ${b.correct ? 'Correct' : 'Wrong'} (${b.pred})">
            <span>${lbl}</span>
            <span class="bp-dot ${b.correct ? 'ok' : 'err'}">${b.correct ? '✓' : '✗'}</span>
          </button>
        `;
      }).join('');

      container.querySelectorAll('[data-bidx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          stopSweep();
          activeBudIdx = Number(btn.dataset.bidx);
          sliderEl.value = String(activeBudIdx);
          renderActiveExample();
        });
      });
    }

    async function renderZoomModal() {
      if (zoomSlot === null || !modalEl || modalEl.hidden) return;
      const ex = examples[activeExIdx];
      const bk = EX_BUDGET_KEYS[activeBudIdx];
      const b = ex.budgets[bk];
      const fMeta = ex.frames[zoomSlot];
      const fCount = bk === '100' ? 196 : ((b.cells && b.cells[zoomSlot] && b.cells[zoomSlot].length) || 0);

      zoomTitle.textContent = `${ex.title} — ${fMeta.label}${fMeta.time ? ` (${fMeta.time})` : ''}`;
      zoomSub.textContent = `Budget: ${EX_BUDGET_META[bk].label} · Selected in this frame: ${fCount} / 196 tokens · Total across 32 frames: ${b.total.toLocaleString()} / 6,272`;
      renderBudgetPills(zoomPills, ex);

      const predTxt = getOptionText(ex, b.pred);
      zoomVerdict.innerHTML = `<strong style="color:${b.correct ? 'var(--emerald)' : 'var(--crimson)'};">${b.correct ? '✓ Correct' : '✗ Wrong'} at ${EX_BUDGET_META[bk].label}: (${b.pred}) ${predTxt}</strong> <span style="color:var(--ink-muted);">· GT: (${ex.gt}) ${getOptionText(ex, ex.gt)}</span>`;

      const img = await loadImage(fMeta.src);
      renderBudgetTokenCanvas(zoomCanvas, img, ex, zoomSlot, bk, {
        width: 896,
        showGrid: gridToggle.checked,
        colorTiers: tierToggle.checked,
      });
    }

    function openZoom(slot) {
      zoomSlot = slot;
      modalEl.hidden = false;
      document.body.style.overflow = 'hidden';
      renderZoomModal();
    }

    function closeZoom() {
      zoomSlot = null;
      modalEl.hidden = true;
      document.body.style.overflow = '';
    }

    async function renderActiveExample() {
      const myTok = ++renderToken;
      const ex = examples[activeExIdx];
      const bk = EX_BUDGET_KEYS[activeBudIdx];
      const b = ex.budgets[bk];
      const bMeta = EX_BUDGET_META[bk];
      const fullB = ex.budgets['100'];

      // Meta badges + question + options
      metaEl.innerHTML = `
        <span class="badge badge-neutral">${ex.bench}</span>
        <span class="badge badge-${ex.badgeTone}">${ex.category}</span>
        <span class="badge badge-neutral">${ex.baseNote}</span>
      `;
      qEl.innerHTML = 'Q: ' + ex.questionHtml;

      optsEl.innerHTML = ex.options.map((opt, idx) => {
        const L = LETTERS[idx];
        const isGT = L === ex.gt;
        const isPred = L === b.pred;
        let cls = 'ex-opt-chip';
        if (isPred && b.correct) cls += ' is-pred-ok';
        else if (isPred && !b.correct) cls += ' is-pred-err';
        else if (isGT) cls += ' is-gt';
        return `<span class="${cls}">(${L}) ${opt}${isGT ? ' ✓' : ''}</span>`;
      }).join('');

      // Live LLaVA-OV-7B Verdict Card
      const predTxt = getOptionText(ex, b.pred);
      const gtTxt = getOptionText(ex, ex.gt);
      verdictEl.className = `ex-verdict-right ${b.correct ? 'ok' : 'err'}`;
      verdictEl.innerHTML = `
        <span class="ex-verdict-k">LLaVA-OV-7B @ ${bk === '100' ? 'Full 100%' : `MatryoVid ${bk}%`}</span>
        <div class="ex-verdict-main">${b.correct ? '✓' : '✗'} (${b.pred}) ${predTxt}</div>
        <div class="ex-verdict-cmp">
          <span>GT: <strong>(${ex.gt})</strong></span>
          <span>· Full 100%: <strong style="color:${fullB.correct ? 'var(--emerald)' : 'var(--crimson)'};">${fullB.correct ? '✓' : '✗'} (${fullB.pred})</strong></span>
          <span>· Blind: <strong style="color:${ex.blind.correct ? 'var(--emerald)' : 'var(--crimson)'};">${ex.blind.correct ? '✓' : '✗'} (${ex.blind.pred})</strong></span>
        </div>
      `;

      renderBudgetPills(pillsEl, ex);
      sliderEl.value = String(activeBudIdx);

      // Build 5-frame grid DOM if example changed or empty
      if (framesStrip.dataset.exId !== ex.id) {
        framesStrip.dataset.exId = ex.id;
        framesStrip.innerHTML = ex.frames.map((f, slot) => `
          <div class="ex-frame-card" data-slot="${slot}" title="Click to zoom ${f.label}">
            <canvas id="ex-canvas-${slot}" width="560" height="315"></canvas>
            <span class="frame-tag">${f.label}${f.time ? ` · ${f.time}` : ''}</span>
            <span class="ex-frame-count" id="ex-fcount-${slot}"></span>
            <span class="ex-zoom-hint">Zoom ⤢</span>
          </div>
        `).join('');
        framesStrip.querySelectorAll('[data-slot]').forEach((card) => {
          card.addEventListener('click', () => openZoom(Number(card.dataset.slot)));
        });
      }

      // Telemetry & Insight
      const shownCount = bk === '100'
        ? 5 * 196
        : b.cells.reduce((acc, arr) => acc + arr.length, 0);
      statsEl.innerHTML = `
        <div><span>Kept:</span> ${b.total.toLocaleString()} / 6,272 tok (${bMeta.label})</div>
        <div><span>In 5 shown frames:</span> ${shownCount} tok</div>
        <div><span>Rule:</span> ${bMeta.rule}</div>
        <div><span>H100 Prefill:</span> ${bMeta.spd} (${bMeta.ms})</div>
      `;
      if (legendEl) {
        legendEl.style.opacity = (bk === '100' || !tierToggle.checked) ? '0.45' : '1';
      }
      insightEl.innerHTML = `<strong>What TokGate sees here:</strong> ${ex.insight}`;

      // Load all 5 frame images and draw live
      const imgs = await Promise.all(ex.frames.map((f) => loadImage(f.src)));
      if (myTok !== renderToken) return;

      for (let slot = 0; slot < ex.frames.length; slot++) {
        const cvs = document.getElementById(`ex-canvas-${slot}`);
        const badgeEl = document.getElementById(`ex-fcount-${slot}`);
        const cnt = bk === '100' ? 196 : (b.cells[slot] ? b.cells[slot].length : 0);
        if (badgeEl) {
          badgeEl.textContent = bk === '100' ? 'Full (196)' : `${cnt} tok`;
          badgeEl.className = 'ex-frame-count' + (bk === '100' ? ' full' : (cnt === 0 ? ' zero' : ''));
        }
        renderBudgetTokenCanvas(cvs, imgs[slot], ex, slot, bk, {
          width: 560,
          showGrid: gridToggle.checked,
          colorTiers: tierToggle.checked,
        });
      }

      if (zoomSlot !== null && modalEl && !modalEl.hidden) {
        renderZoomModal();
      }
    }

    sliderEl.addEventListener('input', () => {
      stopSweep();
      activeBudIdx = Number(sliderEl.value);
      renderActiveExample();
    });

    tierToggle.addEventListener('change', renderActiveExample);
    gridToggle.addEventListener('change', renderActiveExample);

    sweepBtn.addEventListener('click', () => {
      if (sweeping) {
        stopSweep();
        return;
      }
      sweeping = true;
      sweepBtn.textContent = '⏸ Stop Sweep';
      activeBudIdx = 0;
      sliderEl.value = '0';
      renderActiveExample();
      sweepTimer = setInterval(() => {
        activeBudIdx = (activeBudIdx + 1) % EX_BUDGET_KEYS.length;
        sliderEl.value = String(activeBudIdx);
        renderActiveExample();
      }, 1150);
    });

    if (zoomClose) zoomClose.addEventListener('click', closeZoom);
    if (modalEl) {
      modalEl.addEventListener('click', (ev) => {
        if (ev.target === modalEl) closeZoom();
      });
    }
    document.addEventListener('keydown', (ev) => {
      if (!modalEl || modalEl.hidden) return;
      if (ev.key === 'Escape') {
        closeZoom();
      } else if (ev.key === 'ArrowRight') {
        zoomSlot = (zoomSlot + 1) % examples[activeExIdx].frames.length;
        renderZoomModal();
      } else if (ev.key === 'ArrowLeft') {
        const n = examples[activeExIdx].frames.length;
        zoomSlot = (zoomSlot - 1 + n) % n;
        renderZoomModal();
      }
    });

    renderPicker();
    renderActiveExample();
    // Gently preload the 2nd example in background for instant first click
    if (examples[1]) setTimeout(() => preloadExample(examples[1]), 600);
  }

  // =========================================================================
  // 0. Video Chapter Bar
  // =========================================================================
  function initVideoChapters() {
    const bar = document.getElementById('chapter-bar');
    const vid = document.getElementById('explainer-video');
    if (!bar || !vid) return;

    D.chapters.forEach((ch, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chapter-btn' + (idx === 0 ? ' active' : '');
      btn.innerHTML = `<span class="ch-time">${ch.disp}</span><span>${ch.label}</span>`;
      btn.addEventListener('click', () => {
        vid.currentTime = ch.t;
        vid.play().catch(() => {});
        updateActiveChapter(ch.t + 0.1);
      });
      bar.appendChild(btn);
    });

    function updateActiveChapter(cur) {
      let activeIdx = 0;
      for (let i = 0; i < D.chapters.length; i++) {
        if (cur >= D.chapters[i].t - 0.3) activeIdx = i;
      }
      Array.from(bar.children).forEach((el, i) => {
        el.classList.toggle('active', i === activeIdx);
      });
    }

    vid.addEventListener('timeupdate', () => updateActiveChapter(vid.currentTime));
  }

  // =========================================================================
  // 1. Lab 1: Q-Evidence Causal Probe Explorer
  // =========================================================================
  function initQEvidenceLab() {
    const tabs = [1, 2, 3].map((n) => document.getElementById(`tab-qe-${n}`));
    const views = [1, 2, 3].map((n) => document.getElementById(`qe-view-${n}`));
    const caption = document.getElementById('qe-hand-caption');
    const slider = document.getElementById('qe-slider');
    const retBadge = document.getElementById('qe-retention-badge');
    const statTok = document.getElementById('qe-stat-tokens');
    const statAcc = document.getElementById('qe-stat-acc');
    const statCost = document.getElementById('qe-stat-cost');
    const removeBtn = document.getElementById('qe-remove-btn');
    const intBar = document.getElementById('qe-intervention-bar');
    const intTitle = document.getElementById('qe-int-title');
    const intDesc = document.getElementById('qe-int-desc');
    const pruneToggle = document.getElementById('qe-prune-toggle');
    const errCard = document.getElementById('qe-err-card');
    const fixCard = document.getElementById('qe-fix-card');

    let removedTop1 = false;
    let focusPruned = true;
    const hairImgs = [0, 1, 2, 3].map((k) => loadImage(`./assets/frames/hair_${k}.jpg`));

    function setTab(n) {
      tabs.forEach((btn, idx) => {
        const isAct = idx + 1 === n;
        btn.className = 'seg-btn';
        if (isAct) {
          btn.classList.add(n === 1 ? 'active-amber' : n === 2 ? 'active-crimson' : 'active');
        }
        btn.setAttribute('aria-selected', String(isAct));
      });
      views.forEach((v, idx) => { v.hidden = idx + 1 !== n; });
      const notes = {
        1: 'Drag the gate slider to keep only ~1% causal tokens!',
        2: 'Toggle Before vs. After on an example error case!',
        3: 'Offline Q-Evidence teaches TokGate directly via KL loss.',
      };
      const cols = { 1: 'var(--amber)', 2: 'var(--crimson)', 3: 'var(--cobalt-deep)' };
      caption.textContent = notes[n];
      caption.style.color = cols[n];
      if (n === 2) drawFinding2Canvases();
    }

    tabs.forEach((btn, idx) => btn.addEventListener('click', () => setTab(idx + 1)));

    async function drawFinding1Frames() {
      const pct = Math.max(1, Number(slider.value));
      const keepTotal = Math.max(HAIR_RANKED.coreCount, Math.round((pct / 100) * 784));
      const imgs = await Promise.all(hairImgs);

      for (let k = 0; k < 4; k++) {
        const cvs = document.getElementById(`qe-canvas-${k}`);
        if (!cvs) continue;
        const ctx = cvs.getContext('2d');
        const W = cvs.width, H = cvs.height;
        const cw = W / 14, ch = H / 14;
        ctx.clearRect(0, 0, W, H);

        if (imgs[k]) {
          ctx.drawImage(imgs[k], 0, 0, W, H);
        }

        if (removedTop1) {
          // Keep 99% bright, physically delete ONLY the top-1% Q-Evidence tokens!
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 0.8;
          for (let g = 1; g < 14; g++) {
            ctx.beginPath(); ctx.moveTo(g * cw, 0); ctx.lineTo(g * cw, H); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, g * ch); ctx.lineTo(W, g * ch); ctx.stroke();
          }
          for (const o of HAIR_RANKED.byFrame[k]) {
            if (!o.isCore) continue;
            const x = o.gx * cw, y = o.gy * ch;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
            ctx.fillRect(x, y, cw, ch);
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
            ctx.beginPath();
            ctx.moveTo(x + 4, y + 4); ctx.lineTo(x + cw - 4, y + ch - 4);
            ctx.moveTo(x + cw - 4, y + 4); ctx.lineTo(x + 4, y + ch - 4);
            ctx.stroke();
          }
        } else {
          // Dim gated-off tokens, keep active tokens crisp
          const dimAlpha = pct >= 99 ? 0 : 0.72;
          ctx.fillStyle = `rgba(12, 18, 32, ${dimAlpha})`;
          ctx.fillRect(0, 0, W, H);

          // Grid lines
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 0.75;
          for (let g = 1; g < 14; g++) {
            ctx.beginPath(); ctx.moveTo(g * cw, 0); ctx.lineTo(g * cw, H); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, g * ch); ctx.lineTo(W, g * ch); ctx.stroke();
          }

          for (const o of HAIR_RANKED.byFrame[k]) {
            const isKept = pct <= 2 ? o.isCore : o.rank < keepTotal;
            if (!isKept) continue;
            const x = o.gx * cw, y = o.gy * ch;
            if (imgs[k]) {
              const sx = (o.gx / 14) * imgs[k].naturalWidth;
              const sy = (o.gy / 14) * imgs[k].naturalHeight;
              const sw = imgs[k].naturalWidth / 14;
              const sh = imgs[k].naturalHeight / 14;
              ctx.drawImage(imgs[k], sx, sy, sw, sh, x, y, cw, ch);
            }
            if (pct < 98) {
              ctx.strokeStyle = o.isCore ? '#f59e0b' : 'rgba(96, 165, 250, 0.85)';
              ctx.lineWidth = o.isCore ? 2.1 : 1.1;
              ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
            }
          }
        }
      }

      if (removedTop1) {
        retBadge.textContent = '99% kept (Top-1% DELETED!)';
        statTok.textContent = '99% kept';
        statTok.style.color = 'var(--crimson)';
        statAcc.textContent = '83.2% (−16.8%p)';
        statAcc.style.color = 'var(--crimson)';
        statCost.textContent = '98.0%';
        intBar.classList.add('danger');
        intTitle.textContent = 'Causal Drop Confirmed (Table 1 & 4):';
        intDesc.innerHTML = 'Deleting only that 1% drops visually-dependent NExT-QA accuracy from <strong>100% → 83.24%</strong> (vs. 99.39% random removal) and flips <strong>8.54%</strong> of Video-MME answers!';
        removeBtn.textContent = '↺ Restore Top-1% Q-Evidence Tokens';
      } else {
        const dispPct = pct <= 1 ? '~1.18%' : `${pct}%`;
        const costPct = Math.max(0.01, (pct * pct) / 100);
        const estAcc = pct <= 1 ? '96.1%' : pct <= 5 ? '97.4%' : pct <= 15 ? '98.8%' : '100% ref';
        retBadge.textContent = `${dispPct} tokens kept`;
        statTok.textContent = dispPct;
        statTok.style.color = pct <= 2 ? 'var(--amber)' : 'var(--cobalt-deep)';
        statAcc.textContent = estAcc;
        statAcc.style.color = 'var(--emerald)';
        statCost.textContent = costPct < 1 ? `${costPct.toFixed(2)}%` : `${Math.round(costPct)}%`;
        intBar.classList.remove('danger');
        intTitle.textContent = 'Causal Necessity Check:';
        intDesc.innerHTML = 'What happens if we keep 99% of the video and delete <em>only</em> those highlighted 1% Q-Evidence tokens?';
        removeBtn.textContent = 'Delete ONLY the Top-1% Tokens';
      }
    }

    async function drawFinding2Canvases() {
      const im = await hairImgs[2];
      const c1 = document.getElementById('qe-clutter-canvas');
      const c2 = document.getElementById('qe-clean-canvas');
      if (!c1 || !c2 || !im) return;

      // Left: Cluttered background
      const ctx1 = c1.getContext('2d');
      ctx1.drawImage(im, 0, 0, c1.width, c1.height);
      const clutter = [[0.06,0.12],[0.18,0.52],[0.30,0.72],[0.72,0.14],[0.80,0.46],[0.66,0.74],[0.46,0.12],[0.12,0.76],[0.82,0.76],[0.54,0.68]];
      ctx1.fillStyle = 'rgba(239, 68, 68, 0.30)';
      ctx1.strokeStyle = '#ef4444';
      ctx1.lineWidth = 2;
      clutter.forEach(([nx, ny]) => {
        ctx1.fillRect(nx * c1.width, ny * c1.height, 28, 22);
        ctx1.strokeRect(nx * c1.width, ny * c1.height, 28, 22);
      });

      // Right: Clean pruned evidence
      const ctx2 = c2.getContext('2d');
      ctx2.drawImage(im, 0, 0, c2.width, c2.height);
      ctx2.fillStyle = 'rgba(12, 18, 32, 0.72)';
      ctx2.fillRect(0, 0, c2.width, c2.height);
      const entry = D.tokens.matryo_hair2;
      if (entry) {
        for (const [cx, cy] of entry.cells) {
          const x = (cx - entry.cw / 2) * c2.width;
          const y = (cy - entry.ch / 2) * c2.height;
          const w = entry.cw * c2.width;
          const h = entry.ch * c2.height;
          ctx2.drawImage(
            im,
            (cx - entry.cw / 2) * im.naturalWidth,
            (cy - entry.ch / 2) * im.naturalHeight,
            entry.cw * im.naturalWidth,
            entry.ch * im.naturalHeight,
            x, y, w, h
          );
          ctx2.strokeStyle = '#f59e0b';
          ctx2.lineWidth = 2.5;
          ctx2.strokeRect(x, y, w, h);
        }
      }
      updatePruneHighlight();
    }

    function updatePruneHighlight() {
      if (!errCard || !fixCard) return;
      errCard.classList.toggle('dimmed', focusPruned);
      fixCard.classList.toggle('dimmed', !focusPruned);
      pruneToggle.textContent = focusPruned
        ? 'Inspect Before (Full 100% Error Case)'
        : 'Toggle: Prune Background Clutter →';
    }

    slider.addEventListener('input', () => {
      removedTop1 = false;
      drawFinding1Frames();
    });
    removeBtn.addEventListener('click', () => {
      removedTop1 = !removedTop1;
      drawFinding1Frames();
    });
    pruneToggle.addEventListener('click', () => {
      focusPruned = !focusPruned;
      updatePruneHighlight();
    });

    drawFinding1Frames();
  }

  // =========================================================================
  // 2. Lab 2: Qualitative Token Inspector
  // =========================================================================
  function initQualitativeLab() {
    const caseBtns = document.querySelectorAll('[data-case]');
    const compareToggle = document.getElementById('qual-compare-toggle');
    const pillsWrap = document.getElementById('method-pills');
    const qEl = document.getElementById('qual-question');
    const optEl = document.getElementById('qual-options');
    const stage = document.getElementById('qual-stage');

    let activeCase = 'hair';
    let activeMethod = 'flexselect';
    const order = ['flashvid', 'rediprune', 'cacovid', 'flexselect', 'matryo'];

    function renderPills() {
      const c = D.cases[activeCase];
      pillsWrap.innerHTML = '';
      order.forEach((m) => {
        const info = c.methods[m];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'method-pill' + (m === 'matryo' ? ' ours' : '') + (m === activeMethod ? ' active' : '');
        const bud = info.tag.includes('10%') ? '10%' : '1%';
        btn.innerHTML = `<span>${info.name}</span><span class="mono" style="font-size:0.74rem; opacity:0.82;">${bud}</span>`;
        btn.addEventListener('click', () => {
          activeMethod = m;
          renderPills();
          renderStage();
        });
        pillsWrap.appendChild(btn);
      });
    }

    function createRowHtml(caseObj, methodKey) {
      const info = caseObj.methods[methodKey];
      const isOurs = methodKey === 'matryo';
      const frames = [0, 1, 2, 3].map((k) => {
        const src = `./assets/cells/${methodKey}_${caseObj.id}${k}.jpg`;
        const boxOverlay = (caseObj.hasZoom && k === 2)
          ? `<div style="position:absolute; left:1%; top:56%; width:78%; height:41%; border:2.5px solid ${isOurs ? '#f59e0b' : '#3b82f6'}; border-radius:4px; pointer-events:none;"></div>`
          : '';
        return `<div class="frame-tile"><img src="${src}" alt="${info.name} selected tokens on frame ${k + 1}" loading="lazy" />${boxOverlay}<span class="frame-tag">t${k + 1}</span></div>`;
      }).join('');

      const zoomBlock = caseObj.hasZoom
        ? `<div class="qual-zoom-box" title="Zoomed table crop from frame t3">
             <canvas data-zoom-src="./assets/cells/${methodKey}_balls2.jpg" width="320" height="240"></canvas>
             <span class="frame-tag" style="background:${isOurs ? 'rgba(37,99,235,0.9)' : 'rgba(15,23,42,0.82)'};">Zoomed Table (t₃)</span>
           </div>`
        : '';

      return `
        <div class="qual-row-card ${isOurs ? 'ours-row' : ''}">
          <div class="qual-row-meta">
            <div class="qual-row-title">
              <span>${info.name}</span>
              <span class="badge ${isOurs ? 'badge-cobalt' : 'badge-neutral'}">${info.tag}</span>
              <span class="badge ${info.qa ? 'badge-teal' : 'badge-neutral'}">${info.qa ? 'Query-Aware' : 'Query-Blind'}</span>
              <span class="badge ${info.trained ? 'badge-amber' : 'badge-neutral'}">${info.trained ? 'Trained' : 'Untrained'}</span>
            </div>
            <span class="badge ${info.correct ? 'badge-emerald' : 'badge-crimson'}">${info.correct ? '✓ ' : '✗ '}${info.pred}</span>
          </div>
          <div class="qual-frames-and-zoom ${caseObj.hasZoom ? 'with-zoom' : ''}">
            ${frames}
            ${zoomBlock}
          </div>
          <div class="qual-note">
            <span>${info.note}</span>
            ${info.zoomSeen ? `<strong style="color:${isOurs ? 'var(--emerald)' : 'var(--crimson)'};">${info.zoomSeen}</strong>` : ''}
          </div>
        </div>
      `;
    }

    async function renderStage() {
      const c = D.cases[activeCase];
      qEl.innerHTML = 'Q: ' + c.questionHtml;
      optEl.textContent = c.options;

      const rowsToShow = [activeMethod];
      if (compareToggle.checked && activeMethod !== 'matryo') {
        rowsToShow.push('matryo');
      }
      stage.innerHTML = rowsToShow.map((m) => createRowHtml(c, m)).join('');

      // Draw zoomed table crops on Case 2
      if (c.hasZoom) {
        const [nx, ny, nw, nh] = c.zoomRect;
        const canvases = stage.querySelectorAll('canvas[data-zoom-src]');
        for (const cvs of canvases) {
          const im = await loadImage(cvs.dataset.zoomSrc);
          if (!im) continue;
          const ctx = cvs.getContext('2d');
          ctx.drawImage(
            im,
            nx * im.naturalWidth, ny * im.naturalHeight,
            nw * im.naturalWidth, nh * im.naturalHeight,
            0, 0, cvs.width, cvs.height
          );
        }
      }
    }

    caseBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCase = btn.dataset.case;
        caseBtns.forEach((b) => b.classList.toggle('active', b === btn));
        renderPills();
        renderStage();
      });
    });

    compareToggle.addEventListener('change', renderStage);

    renderPills();
    renderStage();
  }

  // =========================================================================
  // 4. Lab 4: Animated TokGate Architecture + Real Multi-Example Budget Slider
  // =========================================================================
  function initArchitectureLab() {
    const cvs = document.getElementById('arch-canvas');
    const slider = document.getElementById('arch-budget-slider');
    const badge = document.getElementById('arch-budget-badge');
    const promptEl = document.getElementById('arch-prompt-display');
    const accEl = document.getElementById('arch-acc-val');
    const spdEl = document.getElementById('arch-spd-val');
    const expEl = document.getElementById('arch-explain-val');
    const sweepBtn = document.getElementById('arch-sweep-btn');
    const modeBtns = document.querySelectorAll('[data-mode]');
    const agnBars = document.getElementById('agnostic-bars');
    const exPillsWrap = document.getElementById('arch-example-pills');

    const examples = D.budgetExamples || [];
    const budgetsMeta = [
      { key: '0.5', label: '0.5%', pct: 0.5, r: 1, acc: '52.3%', spd: '10.7×', ms: '17.9 ms', keepMul: 0.65, desc: 'Ultra-extreme 0.5%: prefix s₁ isolates only the single highest-signal core patches (~17.9 ms prefill).' },
      { key: '1',   label: '1%',   pct: 1,   r: 1, acc: '53.9%', spd: '10.7×', ms: '17.9 ms', keepMul: 1.0,  desc: 'At γ = 1%, prefix s₁ locks tightly onto the core causal visual evidence (~17.9 ms prefill vs 191.1 ms Full).' },
      { key: '2',   label: '2%',   pct: 2,   r: 2, acc: '55.0%', spd: '10.1×', ms: '18.9 ms', keepMul: 1.8,  desc: 'At γ = 2%, prefix s₂ (top-2 meta-tokens) matches prior 10% baselines — 5× fewer tokens!' },
      { key: '5',   label: '5%',   pct: 5,   r: 4, acc: '56.1%', spd: '8.6×',  ms: '22.2 ms', keepMul: 3.4,  desc: 'At γ = 5%, prefix s₄ brings in clean surrounding subject & temporal context (98.8% full recovery).' },
      { key: '10',  label: '10%',  pct: 10,  r: 8, acc: '56.6%', spd: '6.4×',  ms: '29.9 ms', keepMul: 5.8,  desc: 'At γ = 10%, all M = 8 meta-tokens (s₈) give broad scene coverage (99.7% of full-token accuracy!).' },
    ];

    let mode = 'aware'; // 'aware' | 'agnostic'
    let bIdx = 1;
    let exIdx = 0;
    let sweeping = false;
    let sweepTimer = null;
    let previewTok = 0;

    function renderExPills() {
      if (!exPillsWrap || !examples.length) return;
      exPillsWrap.innerHTML = examples.map((ex, idx) => `
        <button type="button" class="arch-ex-pill ${idx === exIdx ? 'active' : ''}" data-arch-ex="${idx}">${ex.short}</button>
      `).join('');
      exPillsWrap.querySelectorAll('[data-arch-ex]').forEach((btn) => {
        btn.addEventListener('click', () => {
          exIdx = Number(btn.dataset.archEx);
          renderExPills();
          updateReadouts();
        });
      });
    }

    // Render Query-Agnostic bars
    if (agnBars) {
      agnBars.innerHTML = D.agnosticBars.map((b) => {
        const wPct = Math.max(8, ((b.val - 42) / 17) * 100);
        return `
          <div class="bar-row">
            <span style="font-weight:${b.hi ? 800 : 600}; color:${b.hi ? b.col : 'var(--ink-secondary)'};">${b.name}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${wPct.toFixed(1)}%; background:${b.col};"></div></div>
            <span class="mono" style="text-align:right; font-weight:800; color:${b.hi ? b.col : 'var(--ink-secondary)'};">${b.val.toFixed(1)}%</span>
          </div>
        `;
      }).join('');
    }

    async function drawPreviewFrames() {
      if (!examples.length) return;
      const myTok = ++previewTok;
      const m = budgetsMeta[bIdx];
      const ex = examples[exIdx];
      const imgs = await Promise.all(ex.frames.map((f) => loadImage(f.src)));
      if (myTok !== previewTok) return;

      for (let k = 0; k < 5; k++) {
        const fc = document.getElementById(`arch-frame-${k}`);
        const ftag = document.getElementById(`arch-ftag-${k}`);
        if (ftag && ex.frames[k]) ftag.textContent = ex.frames[k].label;
        if (!fc || !imgs[k]) continue;

        if (mode === 'aware') {
          renderBudgetTokenCanvas(fc, imgs[k], ex, k, m.key, {
            width: 320,
            showGrid: true,
            colorTiers: true,
          });
        } else {
          // Query-Agnostic broad visual coverage visualization on active real frames
          const targetW = 320;
          const targetH = Math.round(targetW / (ex.aspect || (16 / 9)));
          if (fc.width !== targetW || fc.height !== targetH) {
            fc.width = targetW;
            fc.height = targetH;
          }
          const ctx = fc.getContext('2d');
          const W = fc.width, H = fc.height, cw = W / 14, ch = H / 14;
          ctx.drawImage(imgs[k], 0, 0, W, H);
          ctx.fillStyle = 'rgba(248, 250, 252, 0.70)';
          ctx.fillRect(0, 0, W, H);

          const base = D.agnosticCells[k % D.agnosticCells.length];
          const extra = Math.round(m.pct * 1.4);
          const r = mulberry32(400 + exIdx * 31 + k);
          const cells = base.slice();
          while (cells.length < Math.min(48, Math.max(6, Math.round(base.length * m.keepMul * 0.75) + extra))) {
            cells.push([1 + Math.floor(r() * 12), 1 + Math.floor(r() * 11)]);
          }
          for (const [gx, gy] of cells) {
            const x = gx * cw, y = gy * ch;
            ctx.drawImage(
              imgs[k],
              (gx / 14) * imgs[k].naturalWidth, (gy / 14) * imgs[k].naturalHeight,
              imgs[k].naturalWidth / 14, imgs[k].naturalHeight / 14,
              x, y, cw, ch
            );
            ctx.strokeStyle = '#0f766e';
            ctx.lineWidth = 1.8;
            ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
          }
        }
      }
    }

    function updateReadouts() {
      const m = budgetsMeta[bIdx];
      const ex = examples[exIdx];
      badge.textContent = `γ = ${m.label} · Prefix r = ${m.r}`;
      if (mode === 'aware') {
        promptEl.textContent = ex ? `"${ex.question}"` : '"What kind of hairstyle does the person wearing a blue coat have?"';
        accEl.textContent = m.acc;
        accEl.style.color = 'var(--cobalt-deep)';
        spdEl.textContent = m.spd;
        if (ex) {
          const b = ex.budgets[m.key];
          const pTxt = getOptionText(ex, b.pred);
          expEl.innerHTML = `${m.desc} <strong style="color:${b.correct ? 'var(--emerald)' : 'var(--crimson)'};">This clip: ${b.correct ? '✓' : '✗'} (${b.pred}) ${pTxt}</strong>`;
        } else {
          expEl.textContent = m.desc;
        }
      } else {
        promptEl.textContent = '"Describe the video"  (generic prompt · zero retraining!)';
        accEl.textContent = m.pct === 1 ? '52.8%' : m.acc;
        accEl.style.color = 'var(--teal)';
        spdEl.textContent = m.spd;
        expEl.textContent = `Query-Agnostic mode spreads ${m.label} tokens broadly across salient subjects & actions — beating all query-agnostic Pre-LLM baselines at 1%!`;
      }
      drawPreviewFrames();
    }

    // Animated HTML5 Canvas Pipeline (flows smoothly without heavy CPU)
    let animPhase = 0;
    function roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function renderArchCanvas() {
      if (!cvs) return;
      const ctx = cvs.getContext('2d');
      const W = cvs.width, H = cvs.height;
      const m = budgetsMeta[bIdx];
      const accent = mode === 'aware' ? '#2563eb' : '#0f766e';
      const accentSoft = mode === 'aware' ? 'rgba(37, 99, 235, 0.10)' : 'rgba(15, 118, 110, 0.10)';

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#fdfcf9';
      ctx.fillRect(0, 0, W, H);

      // Node helper
      function drawBox(x, y, w, h, title, sub, fill, stroke, lw = 1.8) {
        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        roundRect(ctx, x, y, w, h, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(title, x + w / 2, y + 26);
        if (sub) {
          ctx.fillStyle = '#64748b';
          ctx.font = '600 11.5px "JetBrains Mono", monospace';
          ctx.fillText(sub, x + w / 2, y + 45);
        }
      }

      // Animated connector arrow with flowing dots
      function drawFlowArrow(x1, y1, x2, y2, col) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - 7, y2); ctx.stroke();
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x2, y2); ctx.lineTo(x2 - 9, y2 - 5); ctx.lineTo(x2 - 9, y2 + 5);
        ctx.closePath(); ctx.fill();

        const t = (animPhase % 1);
        const px = x1 + (x2 - 10 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(px, py, 3.6, 0, Math.PI * 2); ctx.fill();
      }

      // 1. Video + Vision Encoder
      drawBox(22, 62, 138, 126, 'Video Frames', 'T frames', '#ffffff', 'rgba(15,23,42,0.18)');
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i === 0 ? '#dbeafe' : i === 1 ? '#bfdbfe' : i === 2 ? '#93c5fd' : '#60a5fa';
        ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
        roundRect(ctx, 48 + i * 10, 124 - i * 6, 56, 40, 5);
        ctx.fill(); ctx.stroke();
      }

      // Query box underneath
      drawBox(22, 212, 138, 80, mode === 'aware' ? 'User Query' : 'Generic Prompt', mode === 'aware' ? 'Query-Aware' : 'Query-Agnostic', accentSoft, accent, 1.8);
      ctx.fillStyle = accent;
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      const shortPrompt = examples[exIdx] ? `"${examples[exIdx].short}?"` : '"Blue coat hair?"';
      ctx.fillText(mode === 'aware' ? shortPrompt : '"Describe video"', 91, 276);

      drawFlowArrow(160, 125, 200, 125, '#475569');

      // 2. Visual Token Grid (N = T x H x W)
      drawBox(202, 62, 136, 126, 'Visual Tokens', 'N = T × H × W', '#ffffff', 'rgba(15,23,42,0.18)');
      const gx0 = 224, gy0 = 114;
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 8; c++) {
          const isHot = (r === 1 && (c === 3 || c === 4)) || (r === 2 && c === 4);
          ctx.fillStyle = isHot ? '#f59e0b' : 'rgba(148,163,184,0.38)';
          ctx.fillRect(gx0 + c * 11.5, gy0 + r * 11.5, 9, 9);
        }
      }

      drawFlowArrow(338, 125, 384, 125, accent);
      // Query arrow into TokGate
      ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(160, 252); ctx.lineTo(410, 252); ctx.lineTo(410, 232); ctx.stroke();
      ctx.setLineDash([]);

      // 3. TokGate Box (Hero centerpiece: 8 x N Similarity Matrix S!)
      ctx.fillStyle = accentSoft;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      roundRect(ctx, 386, 30, 314, 200, 16);
      ctx.fill(); ctx.stroke();

      ctx.fillStyle = accent;
      ctx.font = '800 15px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('TokGate (~5 ms)', 406, 56);
      ctx.fillStyle = '#475569';
      ctx.font = '600 11.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`S ∈ ℝ^(8×N) · prefix r=${m.r}`, 682, 56);

      // Draw 8 rows x 16 cols similarity matrix heatmap
      const mx = 426, my = 72, cellW = 14.5, cellH = 14.5;
      const hotCols = new Set([4, 5, 10, 11]);
      for (let row = 0; row < 8; row++) {
        const activeRow = row < m.r;
        ctx.fillStyle = activeRow ? accent : '#94a3b8';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`m${row + 1}`, mx - 6, my + row * (cellH + 2) + 11);

        for (let col = 0; col < 16; col++) {
          const pulse = 0.5 + 0.5 * Math.sin(animPhase * Math.PI * 2 + col * 0.4);
          let val = hotCols.has(col) ? 0.78 + 0.2 * pulse : (Math.abs(col - 5) <= 2 ? 0.36 : 0.10);
          if (row >= 4 && Math.abs(col - 10) <= 3) val = Math.max(val, 0.52);
          ctx.fillStyle = activeRow
            ? (val > 0.65 ? `rgba(245, 158, 11, ${0.65 + 0.35 * val})` : `rgba(37, 99, 235, ${0.14 + 0.55 * val})`)
            : `rgba(148, 163, 184, ${0.14 + 0.25 * val})`;
          roundRect(ctx, mx + col * (cellW + 1.5), my + row * (cellH + 2), cellW, cellH, 3);
          ctx.fill();
        }
      }
      // Highlight active prefix bracket
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.4;
      roundRect(ctx, mx - 3, my - 3, 16 * (cellW + 1.5) + 4, m.r * (cellH + 2) + 4, 6);
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Matryoshka KL: s₁ (1%) → s₂ (2%) → s₄ (5%) → s₈ (10%)`, 543, 218);

      drawFlowArrow(700, 125, 742, 125, '#d97706');

      // 4. Top-K Selection
      drawBox(744, 62, 126, 126, `Top-K (γ=${m.label})`, `${m.spd} speedup`, '#fffbeb', '#d97706', 2);
      const keepDots = Math.min(20, Math.max(2, Math.round(m.pct * 2.2)));
      for (let i = 0; i < 20; i++) {
        const dx = 763 + (i % 5) * 18;
        const dy = 114 + Math.floor(i / 5) * 16;
        const on = i < keepDots;
        ctx.fillStyle = on ? (i < 4 ? '#f59e0b' : '#3b82f6') : 'rgba(148,163,184,0.22)';
        roundRect(ctx, dx, dy, 13, 11, 3);
        ctx.fill();
      }

      drawFlowArrow(870, 125, 912, 125, '#15803d');

      // 5. Frozen Video-LLM
      drawBox(914, 52, 126, 148, 'Frozen LLM', m.ms, '#f0fdf4', '#15803d', 2);
      for (let li = 0; li < 4; li++) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(21,128,61,0.32)';
        ctx.lineWidth = 1.2;
        roundRect(ctx, 928, 104 + li * 19, 98, 13, 4);
        ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#15803d';
      ctx.font = '800 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`✓ Acc ${m.acc}`, 977, 190);

      // Footer note on canvas
      ctx.fillStyle = '#64748b';
      ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Single parallel pass · Original token order & native RoPE preserved · Zero retraining across budgets', W / 2, 304);

      animPhase += 0.012;
      requestAnimationFrame(renderArchCanvas);
    }

    slider.addEventListener('input', () => {
      bIdx = Number(slider.value);
      updateReadouts();
    });

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        modeBtns.forEach((b) => b.classList.toggle('active', b === btn));
        updateReadouts();
      });
    });

    sweepBtn.addEventListener('click', () => {
      if (sweeping) {
        clearInterval(sweepTimer);
        sweeping = false;
        sweepBtn.textContent = '▶ Animate Budget Sweep (0.5% → 10%)';
        return;
      }
      sweeping = true;
      sweepBtn.textContent = '⏸ Stop Sweep';
      bIdx = 0;
      slider.value = '0';
      updateReadouts();
      sweepTimer = setInterval(() => {
        bIdx = (bIdx + 1) % 5;
        slider.value = String(bIdx);
        updateReadouts();
      }, 1150);
    });

    renderExPills();
    updateReadouts();
    requestAnimationFrame(renderArchCanvas);
  }

  // =========================================================================
  // 4. Lab 4: Dynamic Token Interactive Simulator + Paper Fig. 6 Chart
  // =========================================================================
  function initDynamicLab() {
    const presetBtns = document.querySelectorAll('[data-preset]');
    const queryLabel = document.getElementById('dyn-query-label');
    const marker = document.getElementById('dyn-cutoff-marker');
    const slider = document.getElementById('dyn-slider');
    const ladderWrap = document.getElementById('dyn-ladder');
    const sweetBadge = document.getElementById('dyn-sweet-badge');
    const fwdText = document.getElementById('dyn-fwd-text');
    const bwdText = document.getElementById('dyn-bwd-text');
    const svg = document.getElementById('dyn-chart-svg');
    const tooltip = document.getElementById('dyn-tooltip');

    const cutoffPositions = [8, 16, 24, 42, 58, 78];
    const budgetLabels = ['0.5%', '1%', '2%', '5%', '10%', '15%'];
    let curPreset = 'cluttered';
    let selIdx = 3;

    function renderDynamicState() {
      const p = D.dynamicPresets[curPreset];
      queryLabel.textContent = p.query;
      fwdText.textContent = p.fwd;
      bwdText.textContent = p.bwd;

      const sFirst = budgetLabels[p.sweetIdx[0]];
      const sLast = budgetLabels[p.sweetIdx[p.sweetIdx.length - 1]];
      sweetBadge.textContent = sFirst === sLast
        ? `Safe Sweet Spot: ${sFirst}`
        : `Safe Sweet Spot: ${sFirst}–${sLast} → pick ${sFirst}`;

      marker.style.left = `${cutoffPositions[selIdx]}%`;
      marker.dataset.label = `Cutoff: ${budgetLabels[selIdx]}`;

      ladderWrap.innerHTML = p.ladder.map((item, idx) => {
        const cls = ['ladder-card'];
        if (item.lucky) cls.push('lucky');
        if (item.sweet) cls.push('sweet');
        if (idx === selIdx) cls.push('selected');
        const col = item.lucky ? '#b45309' : (item.ok ? 'var(--emerald)' : 'var(--crimson)');
        return `
          <button type="button" class="${cls.join(' ')}" data-lidx="${idx}">
            <div class="ladder-pct">${item.b}</div>
            <div class="ladder-icon" style="color:${col};">${item.ok ? '✓' : '✗'}</div>
            <div class="ladder-lbl" style="color:${col};">${item.lbl}</div>
            <div class="mini-token-bar">
              ${item.g ? `<span style="width:${item.g}%; background:#f59e0b;"></span>` : ''}
              ${item.bl ? `<span style="width:${item.bl}%; background:#3b82f6;"></span>` : ''}
              ${item.r ? `<span style="width:${item.r}%; background:#ef4444;"></span>` : ''}
            </div>
          </button>
        `;
      }).join('');

      ladderWrap.querySelectorAll('[data-lidx]').forEach((el) => {
        el.addEventListener('click', () => {
          selIdx = Number(el.dataset.lidx);
          slider.value = String(selIdx);
          renderDynamicState();
        });
      });
    }

    function renderDynamicChart() {
      if (!svg) return;
      const padL = 48, padR = 18, padT = 24, padB = 40;
      const W = 460, H = 280;
      const px = (b) => padL + (b / 26.5) * (W - padL - padR);
      const py = (r) => H - padB - ((r - 93.5) / (101.6 - 93.5)) * (H - padT - padB);

      let out = '';
      // Horizontal gridlines
      for (const v of [94, 96, 98, 100]) {
        const y = py(v);
        out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(15,23,42,0.10)" stroke-width="1"/>`;
        out += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b" font-family="JetBrains Mono, monospace">${v}%</text>`;
      }
      // Axes
      out += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#334155" stroke-width="1.6"/>`;
      out += `<line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#334155" stroke-width="1.6"/>`;
      for (const b of [1, 5, 10, 15, 25]) {
        out += `<text x="${px(b)}" y="${H - padB + 16}" text-anchor="middle" font-size="11" fill="#475569" font-family="JetBrains Mono, monospace">${b}%</text>`;
      }
      out += `<text x="${(padL + W - padR) / 2}" y="${H - 6}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#475569">Average Visual Token Budget (%)</text>`;

      // Full 100% dashed line
      const yFull = py(100);
      out += `<line x1="${padL}" y1="${yFull}" x2="${W - padR}" y2="${yFull}" stroke="#0f766e" stroke-width="1.8" stroke-dasharray="6 4"/>`;
      out += `<text x="${padL + 6}" y="${yFull - 6}" font-size="11" font-weight="700" fill="#0f766e">Full (100% tokens · 56.77%)</text>`;

      // Fixed Budget curve
      const pathD = D.dynamicCurve.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${px(pt.bud).toFixed(1)} ${py(pt.rec).toFixed(1)}`).join(' ');
      out += `<path d="${pathD}" fill="none" stroke="#475569" stroke-width="2.4" stroke-dasharray="6 4"/>`;
      D.dynamicCurve.forEach((pt) => {
        out += `<circle cx="${px(pt.bud)}" cy="${py(pt.rec)}" r="4.5" fill="#475569" stroke="#fff" stroke-width="1.5" class="dyn-pt" data-tip="Fixed ${pt.bud}%: ${pt.rec}% recovery (${pt.acc.toFixed(2)}%)"/>`;
      });
      out += `<text x="${px(19)}" y="${py(97.8)}" font-size="11" font-weight="700" fill="#475569">Fixed Budget</text>`;

      // Dynamic Token star!
      const dp = D.dynamicPoint;
      const sx = px(dp.bud), sy = py(dp.rec);
      out += `<line x1="${sx}" y1="${sy + 10}" x2="${sx}" y2="${H - padB}" stroke="rgba(37,99,235,0.45)" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      out += `<circle cx="${sx}" cy="${sy}" r="8.5" fill="#2563eb" stroke="#ffffff" stroke-width="2.5" class="dyn-pt" data-tip="★ Dynamic Token (${dp.bud}% avg): ${dp.rec}% recovery (${dp.acc}% — beats Full!)"/>`;
      out += `<text x="${sx + 6}" y="${sy - 12}" text-anchor="middle" font-size="12" font-weight="800" fill="#1d4ed8">★ Dynamic: 100.6%</text>`;
      out += `<text x="${sx + 6}" y="${H - padB - 8}" font-size="10.5" font-weight="700" fill="#1d4ed8" font-family="JetBrains Mono, monospace">16.3%</text>`;

      svg.innerHTML = out;
      bindSvgTooltips(svg, tooltip);
    }

    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        curPreset = btn.dataset.preset;
        presetBtns.forEach((b) => b.classList.toggle('active', b === btn));
        selIdx = D.dynamicPresets[curPreset].targetIdx;
        slider.value = String(selIdx);
        renderDynamicState();
      });
    });

    slider.addEventListener('input', () => {
      selIdx = Number(slider.value);
      renderDynamicState();
    });

    renderDynamicState();
    renderDynamicChart();
  }

  // =========================================================================
  // 5. Lab 5: Benchmark Results (4 Video-LLMs) + H100 Speedup + Paper Tables
  // =========================================================================
  function bindSvgTooltips(svg, tipEl) {
    if (!svg || !tipEl) return;
    const parent = svg.parentElement;
    svg.querySelectorAll('[data-tip]').forEach((node) => {
      node.style.cursor = 'pointer';
      node.addEventListener('mouseenter', (ev) => {
        tipEl.textContent = node.getAttribute('data-tip');
        tipEl.style.opacity = '1';
        const pr = parent.getBoundingClientRect();
        const nr = ev.target.getBoundingClientRect();
        const x = Math.min(pr.width - 210, Math.max(8, nr.left - pr.left - 40));
        const y = Math.max(8, nr.top - pr.top - 42);
        tipEl.style.left = `${x}px`;
        tipEl.style.top = `${y}px`;
      });
      node.addEventListener('mouseleave', () => {
        tipEl.style.opacity = '0';
      });
    });
  }

  function initResultsLab() {
    const bbTabs = document.querySelectorAll('[data-bb]');
    const stageTabs = document.querySelectorAll('[data-stage]');
    const spdTabs = document.querySelectorAll('[data-sb]');
    const tblTabs = document.querySelectorAll('[data-tbl]');
    const chartTitle = document.getElementById('res-chart-title');
    const isoBadge = document.getElementById('res-iso-badge');
    const svg = document.getElementById('res-chart-svg');
    const tip = document.getElementById('res-tooltip');
    const spdWrap = document.getElementById('speedup-bars');
    const tblWrap = document.getElementById('paper-table-container');

    let curBB = 'llava-ov';
    let curStage = 'pre';
    let curSpdBud = '1%';
    let curTbl = 'main';

    function renderAccuracyChart() {
      const bb = D.table2[curBB];
      const series = bb[curStage];
      chartTitle.textContent = `8-Benchmark Avg. Accuracy (%) · ${bb.name} (${curStage === 'pre' ? 'Pre-LLM' : 'Pre+In-LLM'})`;

      const oursRow = series[series.length - 1];
      const priorRows = series.filter((s) => !s.ours);
      const bestPrior10 = Math.max(...priorRows.map((s) => s.v[4]));
      const bestPrior1 = Math.max(...priorRows.map((s) => s.v[1]));
      const gain1 = (oursRow.v[1] - bestPrior1).toFixed(1);

      if (curBB === 'llava-ov' && curStage === 'pre') {
        isoBadge.textContent = '5× fewer tokens: Ours 2% ≥ Prior 10%';
      } else {
        isoBadge.textContent = `+${gain1}%p over best prior @ 1%`;
      }

      const W = 540, H = 330;
      const padL = 46, padR = 128, padT = 28, padB = 42;
      const minY = Math.floor(Math.min(...series.flatMap((s) => s.v)) / 2) * 2 - 2;
      const maxY = Math.ceil((bb.full + 1.2) / 2) * 2;
      const px = (i) => padL + (i / 4) * (W - padL - padR);
      const py = (v) => H - padB - ((v - minY) / (maxY - minY)) * (H - padT - padB);

      let out = '';
      for (let v = minY; v <= maxY; v += 4) {
        const y = py(v);
        out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(15,23,42,0.09)" stroke-width="1"/>`;
        out += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b" font-family="JetBrains Mono, monospace">${v}</text>`;
      }
      out += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#334155" stroke-width="1.5"/>`;
      out += `<line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#334155" stroke-width="1.5"/>`;

      D.budgets.forEach((b, i) => {
        out += `<text x="${px(i)}" y="${H - padB + 18}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#475569" font-family="JetBrains Mono, monospace">${b}</text>`;
      });
      out += `<text x="${(padL + W - padR) / 2}" y="${H - 6}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#475569">Visual Token Retention Budget (γ)</text>`;

      // Full-token reference line
      const yFull = py(bb.full);
      out += `<line x1="${padL}" y1="${yFull}" x2="${W - padR}" y2="${yFull}" stroke="#0f172a" stroke-width="1.6" stroke-dasharray="6 4"/>`;
      out += `<text x="${padL + 6}" y="${yFull - 6}" font-size="11" font-weight="700" fill="#0f172a">Full (100%): ${bb.full.toFixed(2)}%</text>`;

      // Optional Iso-Accuracy 5x callout on LLaVA-OV Pre-LLM
      if (curBB === 'llava-ov' && curStage === 'pre') {
        const yIso = py(55.04);
        out += `<line x1="${px(4)}" y1="${yIso}" x2="${px(2) + 8}" y2="${yIso}" stroke="#d97706" stroke-width="2.2" stroke-dasharray="5 4"/>`;
        out += `<circle cx="${px(2)}" cy="${yIso}" r="9" fill="none" stroke="#d97706" stroke-width="2.2"/>`;
        out += `<rect x="${(px(2) + px(4)) / 2 - 58}" y="${yIso + 8}" width="118" height="22" rx="6" fill="#fef9c3" stroke="#d97706" stroke-width="1.2"/>`;
        out += `<text x="${(px(2) + px(4)) / 2 + 1}" y="${yIso + 23}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#92400e">5× fewer tokens!</text>`;
      }

      // Draw each curve + legend
      series.forEach((s, si) => {
        const lw = s.ours ? 3.4 : 2;
        const dPath = s.v.map((val, i) => `${i === 0 ? 'M' : 'L'} ${px(i).toFixed(1)} ${py(val).toFixed(1)}`).join(' ');
        out += `<path d="${dPath}" fill="none" stroke="${s.col}" stroke-width="${lw}" stroke-linejoin="round" opacity="${s.ours ? 1 : 0.85}"/>`;
        s.v.forEach((val, i) => {
          out += `<circle cx="${px(i)}" cy="${py(val)}" r="${s.ours ? 4.8 : 3.5}" fill="${s.col}" stroke="#fff" stroke-width="1.3" data-tip="${s.name} @ ${D.budgets[i]}: ${val.toFixed(2)}% (Avg ${s.avg.toFixed(2)}%)"/>`;
        });
        // Right-side legend
        const ly = padT + 14 + si * 24;
        const lx = W - padR + 12;
        out += `<line x1="${lx}" y1="${ly}" x2="${lx + 16}" y2="${ly}" stroke="${s.col}" stroke-width="${s.ours ? 3.5 : 2.4}"/>`;
        out += `<text x="${lx + 22}" y="${ly + 4}" font-size="10.8" font-weight="${s.ours ? 800 : 600}" fill="${s.ours ? s.col : '#334155'}">${s.name.replace(' (Ours)', '')}</text>`;
      });

      svg.innerHTML = out;
      bindSvgTooltips(svg, tip);
    }

    function renderSpeedupBars() {
      const rows = D.speedupByBudget[curSpdBud] || [];
      spdWrap.innerHTML = rows.map((r) => {
        const wPct = Math.max(7, (r.spd / 11.4) * 100);
        return `
          <div style="display:grid; grid-template-columns:148px 1fr 122px; align-items:center; gap:10px; padding:6px 8px; border-radius:8px; margin-bottom:5px; background:${r.ours ? 'rgba(37,99,235,0.07)' : 'transparent'};">
            <span style="font-size:0.82rem; font-weight:${r.ours ? 800 : 600}; color:${r.ours ? 'var(--cobalt-deep)' : 'var(--ink-secondary)'};">${r.name}</span>
            <div class="bar-track" style="height:16px;"><div class="bar-fill" style="width:${wPct.toFixed(1)}%; background:${r.col};"></div></div>
            <div class="mono" style="font-size:0.78rem; text-align:right; font-weight:700; color:${r.ours ? 'var(--cobalt-deep)' : 'var(--ink)'};">
              ${r.spd.toFixed(1)}× <span style="color:var(--ink-muted); font-weight:500;">(${r.acc.toFixed(1)}%)</span>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderPaperTable() {
      if (curTbl === 'main') {
        const bb = D.table2[curBB];
        const allRows = [
          ...bb.pre.map((r) => ({ ...r, stage: 'Pre-LLM' })),
          ...bb.hybrid.map((r) => ({ ...r, stage: 'Pre+In' })),
        ];
        tblWrap.innerHTML = `
          <table class="data-table">
            <thead>
              <tr>
                <th>Method (${bb.name} · Full ${bb.full.toFixed(2)}% / Blind ${bb.blind.toFixed(2)}%)</th>
                <th class="left">Stage</th>
                <th>Q-Aw.</th><th>Train</th>
                <th>0.5%</th><th>1%</th><th>2%</th><th>5%</th><th>10%</th><th>Avg ↑</th>
              </tr>
            </thead>
            <tbody>
              ${allRows.map((r) => `
                <tr class="${r.ours ? 'ours-tr' : ''}">
                  <td>${r.name}</td>
                  <td class="left" style="color:var(--ink-muted);">${r.stage}</td>
                  <td>${r.qa ? '✓' : '×'}</td>
                  <td>${r.tr ? '✓' : '×'}</td>
                  ${r.v.map((x) => `<td>${x.toFixed(2)}</td>`).join('')}
                  <td><strong>${r.avg.toFixed(2)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      } else if (curTbl === 'ablation') {
        tblWrap.innerHTML = `
          <table class="data-table">
            <thead>
              <tr>
                <th>Ablation Variant (LLaVA-OV-7B · 8-Bench Avg %)</th>
                <th>Q-Evid.</th><th>Meta (M=8)</th><th>Matry.</th><th>Multi-Gran.</th>
                <th>0.5%</th><th>1%</th><th>2%</th>
              </tr>
            </thead>
            <tbody>
              ${D.ablation.map((r) => `
                <tr class="${r.ours ? 'ours-tr' : ''}">
                  <td>${r.name}</td>
                  <td>${r.qe ? '✓' : '×'}</td><td>${r.mtok ? '✓' : '×'}</td><td>${r.mat ? '✓' : '×'}</td><td>${r.mgran ? '✓' : '×'}</td>
                  <td>${r.b05.toFixed(2)}</td><td>${r.b1.toFixed(2)}</td><td>${r.b2.toFixed(2)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      } else {
        tblWrap.innerHTML = `
          <table class="data-table">
            <thead>
              <tr>
                <th>Removed Top-1% Selector (Video-MME · 2,700 Qs · 99% tokens kept)</th>
                <th>All Acc ↓</th><th>Orig. Flip ↑</th><th>Vis. Dep. Flip ↑</th>
              </tr>
            </thead>
            <tbody>
              ${D.removalTest.map((r) => `
                <tr class="${r.ours ? 'ours-tr' : ''}">
                  <td>${r.name}</td>
                  <td>${r.acc.toFixed(2)}%</td>
                  <td>${r.origFlip.toFixed(2)}%</td>
                  <td>${r.visFlip.toFixed(2)}%</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      }
    }

    bbTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        curBB = btn.dataset.bb;
        bbTabs.forEach((b) => b.classList.toggle('active', b === btn));
        renderAccuracyChart();
        if (curTbl === 'main') renderPaperTable();
      });
    });

    stageTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        curStage = btn.dataset.stage;
        stageTabs.forEach((b) => b.classList.toggle('active', b === btn));
        renderAccuracyChart();
      });
    });

    spdTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        curSpdBud = btn.dataset.sb;
        spdTabs.forEach((b) => b.classList.toggle('active', b === btn));
        renderSpeedupBars();
      });
    });

    tblTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        curTbl = btn.dataset.tbl;
        tblTabs.forEach((b) => b.classList.toggle('active', b === btn));
        renderPaperTable();
      });
    });

    renderAccuracyChart();
    renderSpeedupBars();
    renderPaperTable();
  }

  // =========================================================================
  // 6. Copy BibTeX + Scroll Reveal + Nav Scroll-Spy
  // =========================================================================
  function initUtilities() {
    const copyBtn = document.getElementById('copy-bib-btn');
    const bibEl = document.getElementById('bibtex-code');
    if (copyBtn && bibEl) {
      copyBtn.addEventListener('click', async () => {
        const text = bibEl.textContent || '';
        try {
          await navigator.clipboard.writeText(text);
        } catch (_) {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch (__) {}
          document.body.removeChild(ta);
        }
        copyBtn.textContent = 'Copied ✓';
        setTimeout(() => { copyBtn.textContent = 'Copy BibTeX'; }, 1600);
      });
    }

    // Scroll reveal (fallback visible immediately if IntersectionObserver unavailable)
    const reveals = document.querySelectorAll('.reveal');
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('visible');
            io.unobserve(e.target);
          }
        });
      }, { threshold: 0.08 });
      reveals.forEach((el) => io.observe(el));
    } else {
      reveals.forEach((el) => el.classList.add('visible'));
    }

    // Active nav highlight
    const navLinks = Array.from(document.querySelectorAll('.nav-links a'));
    const sections = navLinks.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    window.addEventListener('scroll', () => {
      const y = window.scrollY + 120;
      let cur = sections[0];
      for (const s of sections) {
        if (s.offsetTop <= y) cur = s;
      }
      navLinks.forEach((a) => a.classList.toggle('active', cur && a.getAttribute('href') === `#${cur.id}`));
    }, { passive: true });
  }

  // Boot all modules cleanly whether DOM is already ready or still loading
  function bootAll() {
    initVideoChapters();
    initMultiExampleExplorer();
    initQEvidenceLab();
    initQualitativeLab();
    initArchitectureLab();
    initDynamicLab();
    initResultsLab();
    initUtilities();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootAll);
  } else {
    bootAll();
  }
})();
