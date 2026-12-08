/* ==========================================================================
   MatryoVid — Streamlined Interactive Website Logic
   Video-style continuous 0.5% -> 10% Token Cutoff Explorer + Table 2 + Chapters
   ========================================================================== */

(function () {
  'use strict';

  const D = window.MATRYO_DATA;
  if (!D) return;

  const IMG_CACHE = {};
  function loadImage(src) {
    if (IMG_CACHE[src]) return IMG_CACHE[src];
    const p = new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
    IMG_CACHE[src] = p;
    return p;
  }

  // =========================================================================
  // 1. Explainer Video Chapter Jumps
  // =========================================================================
  function initVideoChapters() {
    const bar = document.getElementById('chapter-bar');
    const vid = document.getElementById('explainer-video');
    if (!bar || !vid || !D.chapters) return;

    D.chapters.forEach((ch, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chapter-btn' + (idx === 0 ? ' active' : '');
      btn.innerHTML = `<span class="ch-time">${ch.disp}</span><span>${ch.label}</span>`;
      btn.addEventListener('click', () => {
        vid.currentTime = ch.t;
        vid.play().catch(() => {});
        updateActive(ch.t + 0.1);
      });
      bar.appendChild(btn);
    });

    function updateActive(cur) {
      let activeIdx = 0;
      for (let i = 0; i < D.chapters.length; i++) {
        if (cur >= D.chapters[i].t - 0.3) activeIdx = i;
      }
      Array.from(bar.children).forEach((el, i) => el.classList.toggle('active', i === activeIdx));
    }

    vid.addEventListener('timeupdate', () => updateActive(vid.currentTime));
  }

  // =========================================================================
  // 2. Video-Style Continuous 0.5% -> 10% Multi-Example Token Explorer
  // =========================================================================
  const B_KEYS = ['0.5', '1', '2', '5', '10'];
  const B_VALS = [0.5, 1, 2, 5, 10];
  const B_TOTALS = [31, 63, 125, 314, 627];
  const B_SPEED = ['10.7× (17.9 ms)', '10.7× (17.9 ms)', '10.1× (18.9 ms)', '8.6× (22.2 ms)', '6.4× (29.9 ms)'];
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];

  function optText(ex, letter) {
    const i = LETTERS.indexOf(letter);
    return (i >= 0 && ex.options && ex.options[i]) ? ex.options[i] : (letter || '?');
  }

  // Smooth continuous interpolation between real TokGate keep_idx at adjacent budgets!
  // At exact slider ticks (0, 1, 2, 3, 4), returns 100% exact real keep_idx for that budget.
  function cellsAtPos(ex, slot, pos) {
    const clamped = Math.max(0, Math.min(4, pos));
    const i0 = Math.min(3, Math.floor(clamped));
    const fr = clamped - i0;
    const c0 = (ex.budgets[B_KEYS[i0]].cells[slot]) || [];
    if (fr < 0.005) return c0;
    const c1 = (ex.budgets[B_KEYS[i0 + 1]].cells[slot]) || [];
    if (fr > 0.995) return c1;

    const set0 = new Set(c0);
    const set1 = new Set(c1);
    const common = c0.filter((x) => set1.has(x));
    const added = c1.filter((x) => !set0.has(x));
    const dropped = c0.filter((x) => !set1.has(x));

    // Deterministic visual order (center-outward / stable hash) so patches pop smoothly
    const keepAdded = Math.round(added.length * fr);
    const keepDropped = Math.round(dropped.length * (1 - fr));
    return common.concat(dropped.slice(0, keepDropped), added.slice(0, keepAdded));
  }

  function interpPct(pos) {
    const c = Math.max(0, Math.min(4, pos));
    const i0 = Math.min(3, Math.floor(c));
    const fr = c - i0;
    return B_VALS[i0] + (B_VALS[i0 + 1] - B_VALS[i0]) * fr;
  }

  function interpTokens(pos) {
    const c = Math.max(0, Math.min(4, pos));
    const i0 = Math.min(3, Math.floor(c));
    const fr = c - i0;
    return Math.round(B_TOTALS[i0] + (B_TOTALS[i0 + 1] - B_TOTALS[i0]) * fr);
  }

  function drawVideoStyleFrame(canvas, img, ex, slot, pos, opts) {
    if (!canvas) return;
    const targetW = opts.width || 480;
    const aspect = ex.aspect || (16 / 9);
    const targetH = Math.round(targetW / aspect);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const cw = W / 14, ch = H / 14;
    const scaleLw = targetW >= 720 ? 1.35 : 1.0;

    // Background: Video Style (clean warm-white paper grid!) vs Soft Veil (paper figure style)
    if (opts.viewStyle === 'veil' && img) {
      ctx.drawImage(img, 0, 0, W, H);
      ctx.fillStyle = 'rgba(251, 250, 247, 0.78)';
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = '#fdfcf9';
      ctx.fillRect(0, 0, W, H);
    }

    // Crisp 14x14 empty gridlines (just like anim_hand.js drawTopKHand!)
    ctx.strokeStyle = opts.viewStyle === 'veil' ? 'rgba(30, 36, 51, 0.14)' : 'rgba(30, 36, 51, 0.11)';
    ctx.lineWidth = 0.85 * scaleLw;
    for (let g = 1; g < 14; g++) {
      ctx.beginPath(); ctx.moveTo(g * cw, 0); ctx.lineTo(g * cw, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, g * ch); ctx.lineTo(W, g * ch); ctx.stroke();
    }

    const cells = cellsAtPos(ex, slot, pos);
    if (!cells.length || !img) return cells.length;

    const coreSet = new Set([
      ...(ex.budgets['0.5'].cells[slot] || []),
      ...(ex.budgets['1'].cells[slot] || []),
    ]);

    const iw = img.naturalWidth, ih = img.naturalHeight;
    // Draw kept visual token patches crisply in their exact (r, c) slots
    for (const idx of cells) {
      const rr = Math.floor(idx / 14);
      const cc = idx % 14;
      ctx.drawImage(
        img,
        (cc / 14) * iw, (rr / 14) * ih, iw / 14, ih / 14,
        cc * cw, rr * ch, cw, ch
      );
    }

    // Draw borders: blue for added context first, warm gold for core <=1% on top (matches video!)
    const ordered = cells.slice().sort((a, b) => (coreSet.has(a) ? 1 : 0) - (coreSet.has(b) ? 1 : 0));
    for (const idx of ordered) {
      const rr = Math.floor(idx / 14);
      const cc = idx % 14;
      const isCore = coreSet.has(idx);
      ctx.strokeStyle = isCore ? '#d97706' : '#2563eb';
      ctx.lineWidth = (isCore ? 2.1 : 1.65) * scaleLw;
      ctx.strokeRect(cc * cw + 0.6, rr * ch + 0.6, cw - 1.2, ch - 1.2);
    }
    return cells.length;
  }

  function initInteractiveDemo() {
    const examples = D.budgetExamples;
    if (!examples || !examples.length) return;

    // Top tabs (0.5%-10% Sweep vs Paper Fig. 5)
    const tabBtns = document.querySelectorAll('[data-dtab]');
    const paneSweep = document.getElementById('demo-pane-sweep');
    const paneFig5 = document.getElementById('demo-pane-fig5');
    const styleWrap = document.getElementById('demo-style-wrap');
    const styleBtns = document.querySelectorAll('[data-vstyle]');

    const pickerEl = document.getElementById('ex-picker');
    const metaEl = document.getElementById('ex-meta-row');
    const qEl = document.getElementById('ex-question');
    const optsEl = document.getElementById('ex-options');
    const verdictEl = document.getElementById('ex-verdict-card');
    const fullInlineEl = document.getElementById('ex-full-verdict-inline');
    const refSubEl = document.getElementById('ex-ref-sub');
    const refStrip = document.getElementById('ex-ref-strip');
    const topkStrip = document.getElementById('ex-topk-strip');
    const keptHeadline = document.getElementById('ex-kept-headline');
    const cutoffReadout = document.getElementById('ex-cutoff-readout');
    const sliderEl = document.getElementById('ex-cutoff-slider');
    const ticksEl = document.getElementById('ex-cutoff-ticks');
    const sweepBtn = document.getElementById('ex-sweep-btn');
    const speedInline = document.getElementById('ex-speed-inline');
    const insightEl = document.getElementById('ex-insight-box');

    // Zoom modal
    const modalEl = document.getElementById('ex-zoom-modal');
    const zoomTitle = document.getElementById('ex-zoom-title');
    const zoomSub = document.getElementById('ex-zoom-sub');
    const zoomPills = document.getElementById('ex-zoom-pills');
    const zoomClose = document.getElementById('ex-zoom-close');
    const zoomCanvas = document.getElementById('ex-zoom-canvas');
    const zoomVerdict = document.getElementById('ex-zoom-verdict');

    let exIdx = 0;
    let sliderPos = 1.0; // 0=0.5%, 1=1%, 2=2%, 3=5%, 4=10%
    let viewStyle = 'veil'; // 'veil' (default) | 'dropped' (video style)
    let animRaf = null;
    let sweeping = false;
    let zoomSlot = null;
    let curImgs = [];
    let loadSerial = 0;

    function stopAnim() {
      if (animRaf) cancelAnimationFrame(animRaf);
      animRaf = null;
      sweeping = false;
      if (sweepBtn) sweepBtn.textContent = '▶ Sweep 0.5% → 10%';
    }

    function animateTo(targetPos, durationMs = 280) {
      stopAnim();
      const startPos = sliderPos;
      const t0 = performance.now();
      function step(now) {
        const u = Math.min(1, (now - t0) / durationMs);
        const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        sliderPos = startPos + (targetPos - startPos) * ease;
        sliderEl.value = String(Math.round(sliderPos * 100));
        renderBudgetFrameUpdate();
        if (u < 1) {
          animRaf = requestAnimationFrame(step);
        } else {
          sliderPos = targetPos;
          sliderEl.value = String(Math.round(targetPos * 100));
          renderBudgetFrameUpdate();
          animRaf = null;
        }
      }
      animRaf = requestAnimationFrame(step);
    }

    function startContinuousSweep() {
      if (sweeping) {
        stopAnim();
        return;
      }
      stopAnim();
      sweeping = true;
      sweepBtn.textContent = '⏸ Stop Sweep';
      const t0 = performance.now();
      const cycleMs = 5200; // smooth 0.5% -> 10% (3.4s) pause (0.7s) -> 1% (1.1s) just like explainer video!
      function tick(now) {
        if (!sweeping) return;
        const dt = (now - t0) % cycleMs;
        if (dt < 3400) {
          const u = dt / 3400;
          const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          sliderPos = 4 * ease;
        } else if (dt < 4100) {
          sliderPos = 4.0;
        } else {
          const u = (dt - 4100) / 1100;
          const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          sliderPos = 4.0 - 3.0 * ease;
        }
        sliderEl.value = String(Math.round(sliderPos * 100));
        renderBudgetFrameUpdate();
        animRaf = requestAnimationFrame(tick);
      }
      animRaf = requestAnimationFrame(tick);
    }

    function renderPicker() {
      pickerEl.innerHTML = examples.map((ex, i) => `
        <button type="button" class="ex-card ${i === exIdx ? 'active' : ''}" data-ex-idx="${i}" role="tab" aria-selected="${i === exIdx}">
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
        btn.addEventListener('mouseenter', () => examples[idx].frames.forEach((f) => loadImage(f.src)));
        btn.addEventListener('click', () => {
          if (exIdx === idx) return;
          stopAnim();
          exIdx = idx;
          renderPicker();
          loadAndRenderExample();
        });
      });
    }

    function renderTicks(container, ex, nearestIdx) {
      container.innerHTML = B_KEYS.map((bk, idx) => {
        const ok = ex.budgets[bk].correct;
        return `
          <button type="button" class="cutoff-tick-btn ${idx === nearestIdx ? 'active' : ''}" data-tk="${idx}" title="Jump to γ = ${bk}% (${B_TOTALS[idx]} tok)">
            <span>${bk}%</span>
            <span class="${ok ? 'tk-ok' : 'tk-err'}">${ok ? '✓' : '✗'}</span>
          </button>
        `;
      }).join('');
      container.querySelectorAll('[data-tk]').forEach((btn) => {
        btn.addEventListener('click', () => animateTo(Number(btn.dataset.tk)));
      });
    }

    function renderZoomModal() {
      if (zoomSlot === null || !modalEl || modalEl.hidden) return;
      const ex = examples[exIdx];
      const nearIdx = Math.round(sliderPos);
      const bk = B_KEYS[nearIdx];
      const b = ex.budgets[bk];
      const fMeta = ex.frames[zoomSlot];
      const cnt = drawVideoStyleFrame(zoomCanvas, curImgs[zoomSlot], ex, zoomSlot, sliderPos, {
        width: 896,
        viewStyle,
      });
      zoomTitle.textContent = `${ex.title} — ${fMeta.label}${fMeta.time ? ` (${fMeta.time})` : ''}`;
      zoomSub.textContent = `γ = ${interpPct(sliderPos).toFixed(1)}% · Kept in this frame: ${cnt} / 196 tokens · Total kept: ${interpTokens(sliderPos)} / 6,272`;
      renderTicks(zoomPills, ex, nearIdx);
      zoomVerdict.innerHTML = `<strong style="color:${b.correct ? 'var(--emerald)' : 'var(--crimson)'};">${b.correct ? '✓ Correct' : '✗ Wrong'} at ${bk}%: (${b.pred}) ${optText(ex, b.pred)}</strong> <span style="color:var(--ink-muted);">· GT: (${ex.gt}) ${optText(ex, ex.gt)}</span>`;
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

    function renderBudgetFrameUpdate() {
      const ex = examples[exIdx];
      const nearIdx = Math.round(sliderPos);
      const bk = B_KEYS[nearIdx];
      const b = ex.budgets[bk];
      const fullB = ex.budgets['100'];
      const pctDisp = interpPct(sliderPos);
      const kTot = interpTokens(sliderPos);
      const pctStr = pctDisp < 1 ? pctDisp.toFixed(1) : (Math.abs(pctDisp - Math.round(pctDisp)) < 0.08 ? String(Math.round(pctDisp)) : pctDisp.toFixed(1));

      // Options highlight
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

      // Verdict card
      const blindHtml = ex.blind
        ? `<span>· Blind: <strong style="color:${ex.blind.correct ? 'var(--emerald)' : 'var(--crimson)'};">${ex.blind.correct ? '✓' : '✗'} (${ex.blind.pred})</strong></span>`
        : '';
      verdictEl.className = `ex-verdict-right ${b.correct ? 'ok' : 'err'}`;
      verdictEl.innerHTML = `
        <span class="ex-verdict-k">LLaVA-OV-7B @ γ = ${bk}%</span>
        <div class="ex-verdict-main">${b.correct ? '✓' : '✗'} (${b.pred}) ${optText(ex, b.pred)}</div>
        <div class="ex-verdict-cmp">
          <span>GT: <strong>(${ex.gt})</strong></span>
          <span>· Full 100%: <strong style="color:${fullB.correct ? 'var(--emerald)' : 'var(--crimson)'};">${fullB.correct ? '✓' : '✗'} (${fullB.pred})</strong></span>
          ${blindHtml}
        </div>
      `;

      // Headlines & readout (matches explainer video wording!)
      keptHeadline.textContent = `(γ = ${pctStr}% · keep ${kTot} tokens · drop ${(6272 - kTot).toLocaleString()})`;
      cutoffReadout.textContent = `keep top K = ⌊γN⌋ tokens (γ = ${pctStr}%) · drop remaining ${(100 - pctDisp).toFixed(1)}%`;
      speedInline.textContent = `· H100 Prefill: ${B_SPEED[nearIdx]}`;
      renderTicks(ticksEl, ex, nearIdx);

      // Draw all 5 video-style Top-K canvases
      for (let slot = 0; slot < ex.frames.length; slot++) {
        const cvs = document.getElementById(`topk-canvas-${slot}`);
        const badge = document.getElementById(`topk-cnt-${slot}`);
        const cnt = drawVideoStyleFrame(cvs, curImgs[slot], ex, slot, sliderPos, {
          width: 480,
          viewStyle,
        });
        if (badge) {
          badge.textContent = `${cnt} tok`;
          badge.className = 'topk-count-badge' + (cnt === 0 ? ' zero' : '');
        }
      }

      if (zoomSlot !== null && modalEl && !modalEl.hidden) {
        renderZoomModal();
      }
    }

    async function loadAndRenderExample() {
      const serial = ++loadSerial;
      const ex = examples[exIdx];
      const fullB = ex.budgets['100'];

      metaEl.innerHTML = `
        <span class="badge badge-neutral">${ex.bench}</span>
        <span class="badge badge-${ex.badgeTone}">${ex.category}</span>
        <span class="badge badge-neutral">${ex.baseNote}</span>
      `;
      qEl.innerHTML = 'Q: ' + ex.questionHtml;
      fullInlineEl.innerHTML = `<span style="color:${fullB.correct ? 'var(--emerald)' : 'var(--crimson)'};">Full (100%): ${fullB.correct ? '✓' : '✗'} (${fullB.pred}) ${optText(ex, fullB.pred)}</span>`;
      insightEl.innerHTML = `<strong>Paper context:</strong> ${ex.insight}`;

      if (refSubEl) refSubEl.textContent = `(100% · 6,272 visual tokens · ${ex.frames.length} of 32 frames shown)`;
      const isCols4 = ex.frames.length === 4;
      refStrip.classList.toggle('cols-4', isCols4);
      topkStrip.classList.toggle('cols-4', isCols4);

      // Row 1: Compact Full Video Reference
      refStrip.innerHTML = ex.frames.map((f) => `
        <div class="ref-frame-tile">
          <img src="${f.src}" alt="${ex.title} ${f.label}" />
          <span class="frame-tag">${f.label}${f.time ? ` · ${f.time}` : ''}</span>
        </div>
      `).join('');

      // Row 2: Top-K Selection Canvases
      topkStrip.innerHTML = ex.frames.map((f, slot) => `
        <div class="topk-frame-card" data-slot="${slot}" title="Click to zoom ${f.label}">
          <canvas id="topk-canvas-${slot}" width="480" height="270"></canvas>
          <span class="frame-tag">${f.label}</span>
          <span class="topk-count-badge" id="topk-cnt-${slot}"></span>
        </div>
      `).join('');
      topkStrip.querySelectorAll('[data-slot]').forEach((card) => {
        card.addEventListener('click', () => openZoom(Number(card.dataset.slot)));
      });

      const imgs = await Promise.all(ex.frames.map((f) => loadImage(f.src)));
      if (serial !== loadSerial) return;
      curImgs = imgs;
      renderBudgetFrameUpdate();
    }

    // Event bindings
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.dtab;
        tabBtns.forEach((b) => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        paneSweep.hidden = tab !== 'sweep';
        paneFig5.hidden = tab !== 'fig5';
        if (styleWrap) styleWrap.style.display = tab === 'sweep' ? 'inline-flex' : 'none';
        if (tab !== 'sweep') stopAnim();
      });
    });

    styleBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        viewStyle = btn.dataset.vstyle;
        styleBtns.forEach((b) => b.classList.toggle('active', b === btn));
        renderBudgetFrameUpdate();
      });
    });

    sliderEl.addEventListener('input', () => {
      stopAnim();
      sliderPos = Number(sliderEl.value) / 100;
      renderBudgetFrameUpdate();
    });

    sweepBtn.addEventListener('click', startContinuousSweep);

    if (zoomClose) zoomClose.addEventListener('click', closeZoom);
    if (modalEl) {
      modalEl.addEventListener('click', (ev) => { if (ev.target === modalEl) closeZoom(); });
    }
    document.addEventListener('keydown', (ev) => {
      if (!modalEl || modalEl.hidden) return;
      if (ev.key === 'Escape') closeZoom();
      else if (ev.key === 'ArrowRight') {
        zoomSlot = (zoomSlot + 1) % examples[exIdx].frames.length;
        renderZoomModal();
      } else if (ev.key === 'ArrowLeft') {
        const n = examples[exIdx].frames.length;
        zoomSlot = (zoomSlot - 1 + n) % n;
        renderZoomModal();
      }
    });

    renderPicker();
    loadAndRenderExample();
  }

  // =========================================================================
  // 3. Table 2 (Main Results across 4 Video-LLMs)
  // =========================================================================
  function initMainResultsTable() {
    const bbTabs = document.querySelectorAll('[data-bb]');
    const tblWrap = document.getElementById('paper-table-container');
    if (!tblWrap || !D.table2) return;

    let curBB = 'llava-ov';

    function render() {
      const bb = D.table2[curBB];
      const rows = [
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
            ${rows.map((r) => `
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
    }

    bbTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        curBB = btn.dataset.bb;
        bbTabs.forEach((b) => b.classList.toggle('active', b === btn));
        render();
      });
    });

    render();
  }

  // =========================================================================
  // 4. Copy BibTeX & Nav Scroll-Spy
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

  function boot() {
    initVideoChapters();
    initInteractiveDemo();
    initMainResultsTable();
    initUtilities();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
