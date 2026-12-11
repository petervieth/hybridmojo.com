/* Hybridmojo virtual touchpad: touch surface -> controller (HID and, on Pro, serial) -> dummy desktop.
   Mounts into #vd-tp. Pad sizes are approximate active areas; edit SIZES to match the real devices. */
{
const root = document.getElementById('vd-tp');
if (root) {
  const SIZES = {                     // active area, inches (Touchpad brochure, Jan 2023; 15" not in brochure: estimate)
    s6: { w: 6.0, h: 3.6, label: '6.5″' },
    s10: { w: 8.3, h: 6.3, label: '10″' },
    s15: { w: 12.0, h: 9.0, label: '15″', est: true },
    s19: { w: 14.75, h: 11.8, label: '19″' },
  };
  const MON_W_CM = 53.1;              // 24-inch 16:9 monitor width
  const MODES = {
    std: [['hold3', 'Absolute · hold 3 s for right-click'], ['left', 'Absolute · left click only']],
    pro: [['rel', 'Relative · like a laptop touchpad'], ['abs', 'Absolute · left click']],
  };
  const $ = s => root.querySelector(s);
  const pad = $('.tp-pad'), dot = $('.tp-dot'), ring = $('.tp-ring');
  const scr = $('.tp-screen'), cur = $('.tp-cursor'), menu = $('.tp-menu'), ink = $('.tp-ink');
  const hidBody = $('.tp-hid tbody'), serEl = $('.tp-serial pre'), hintEl = $('.tp-hint'), gainEl = $('.tp-gain');
  let size = 's10', ctrl = 'std', mode = 'hold3';
  let cx = .5, cy = .5, L = 0, R = 0, lastHid = 0, last = null, down = null, holdT = null, t0 = performance.now();
  let drag = null, inkOn = true, ictx = null, lastInk = null, sel = null;

  /* ---------- size comparison buttons ---------- */
  const cmp = $('.tp-sizes'), maxW = 14.75;
  cmp.innerHTML = Object.entries(SIZES).map(([k, s]) =>
    `<button type="button" data-size="${k}" aria-pressed="false"><span class="tp-sz" style="width:${s.w / maxW * 100}%;aspect-ratio:${s.w}/${s.h}"></span><b>${s.label}</b></button>`).join('');
  cmp.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setSize(b.dataset.size); });

  function setSize(k) {
    size = k; const s = SIZES[k];
    cmp.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.size === k));
    pad.style.aspectRatio = `${s.w} / ${s.h}`;
    $('.tp-padlabel').textContent = `${s.label} touchpad · active area ${s.est ? 'about ' : ''}${s.w} × ${s.h} in`;
    update();
  }
  function setCtrl(c) {
    ctrl = c; root.querySelectorAll('[name=tp-ctrl]').forEach(r => r.checked = r.value === c);
    const m = $('.tp-modes');
    m.innerHTML = MODES[c].map(([v, t], i) => `<label class="tp-opt"><input type="radio" name="tp-mode" value="${v}" ${i ? '' : 'checked'}> ${t}</label>`).join('');
    mode = MODES[c][0][0]; root.classList.toggle('pro', c === 'pro'); update();
  }
  root.addEventListener('change', e => {
    if (e.target.name === 'tp-ctrl') setCtrl(e.target.value);
    if (e.target.name === 'tp-mode') { mode = e.target.value; update(); }
    if (e.target.id === 'tp-inktoggle') { inkOn = e.target.checked; clearInk(); }
  });
  function update() {
    const s = SIZES[size], rel = mode === 'rel';
    root.classList.toggle('rel', rel);
    $('.tp-link').textContent = ctrl === 'pro' ? 'USB HID + USB serial' : 'USB HID';
    $('.tp-xh').textContent = rel ? 'dX' : 'X (0–4095)'; $('.tp-yh').textContent = rel ? 'dY' : 'Y (0–4095)'; hidBody.innerHTML = ''; root.querySelector('.tp-hid').classList.add('empty');
    $('.tp-hidmode').textContent = rel ? 'relative mouse reports' : 'absolute position reports (12-bit)';
    gainEl.textContent = rel
      ? 'Relative: works like a MacBook trackpad. The cursor moves by how far your finger slides, so you can lift and reposition; slow, careful movements get extra precision, fast sweeps cover more screen, and a quick flick coasts briefly. Tap to click.'
      : `Absolute: each point on the pad is one point on the screen. 1 cm on this pad moves the cursor about ${(MON_W_CM / (s.w * 2.54)).toFixed(1)} cm on a 24″ monitor.`;
    let h = '';
    if (size === 's6' && mode !== 'rel') h = 'Tip: the 6.5″ pad works best with the Pro controller in relative mode, like a large laptop touchpad.';
    else if (size !== 's6' && rel) h = 'Tip: the larger pads usually work best in absolute mode.';
    hintEl.textContent = h; hintEl.hidden = !h;
    clearInk(); releaseAll(); menu.hidden = true; select(null);
  }

  /* ---------- outputs ---------- */
  function hid(force) {
    const t = performance.now(); if (!force && t - lastHid < 8) return; lastHid = t;   // ~125 Hz polling
    const tr = document.createElement('tr');
    const btn = `<td>${L ? '<b class="tp-b">L</b>' : '·'} ${R ? '<b class="tp-b r">R</b>' : '·'}</td>`;
    if (mode === 'rel') tr.innerHTML = `<td class="num">${fmt(rdx)}</td><td class="num">${fmt(rdy)}</td>${btn}`;
    else tr.innerHTML = `<td class="num">${Math.round(cx * 4095)}</td><td class="num">${Math.round(cy * 4095)}</td>${btn}`;
    rdx = rdy = 0; hidBody.prepend(tr); while (hidBody.children.length > 9) hidBody.lastChild.remove();
    root.querySelector('.tp-hid').classList.remove('empty');
  }
  let rdx = 0, rdy = 0;
  const fmt = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
  const serLines = [];
  function serial(nx, ny, p, t) {
    if (ctrl !== 'pro') return;
    const line = `${Math.round((t - t0) * 1000)},${nx.toFixed(4)},${ny.toFixed(4)},${p.toFixed(3)}`;
    serLines.unshift(p === 0 ? `<span class="tp-eot">${line}  <i>← end of touch</i></span>` : line);
    serLines.length = Math.min(serLines.length, 14); serEl.innerHTML = serLines.join('\n');
  }

  /* ---------- desktop ---------- */
  function placeCursor() { cur.style.left = cx * 100 + '%'; cur.style.top = cy * 100 + '%'; }
  function iconAt() { const r = scr.getBoundingClientRect(), x = r.left + cx * r.width, y = r.top + cy * r.height;
    return [...scr.querySelectorAll('.tp-icon')].find(i => { const b = i.getBoundingClientRect(); return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom; }); }
  function select(ic) { scr.querySelectorAll('.tp-icon').forEach(i => i.classList.toggle('sel', i === ic)); sel = ic; }
  function leftDown() { L = 1; hid(true); menu.hidden = true; const ic = iconAt(); select(ic || null);
    if (ic) { const r = scr.getBoundingClientRect(), b = ic.getBoundingClientRect();
      drag = { ic, ox: cx - (b.left - r.left) / r.width, oy: cy - (b.top - r.top) / r.height }; } else lastInk = null;
    flash('Left button down'); }
  function leftUp() { if (!L) return; L = 0; drag = null; lastInk = null; hid(true); flash('Left button up'); }
  function rightClick() { R = 1; hid(true); menu.hidden = false; menu.style.left = Math.min(cx, .72) * 100 + '%'; menu.style.top = Math.min(cy, .62) * 100 + '%'; flash('Right click'); }
  function rightUp() { if (!R) return; R = 0; hid(true); }
  function moved() {
    placeCursor();
    if (L && drag) { drag.ic.style.left = Math.max(0, Math.min(.88, cx - drag.ox)) * 100 + '%'; drag.ic.style.top = Math.max(0, Math.min(.8, cy - drag.oy)) * 100 + '%'; }
    else if (L && inkOn) drawInk();
  }
  function sizeInk() { const r = scr.getBoundingClientRect(), d = devicePixelRatio || 1; ink.width = r.width * d; ink.height = r.height * d;
    ictx = ink.getContext('2d'); ictx.scale(d, d); ictx.lineCap = 'round'; ictx.lineJoin = 'round'; ictx.strokeStyle = '#1f2a33'; ictx.lineWidth = 2.5; }
  function drawInk() { if (!ictx) sizeInk(); const r = scr.getBoundingClientRect(), x = cx * r.width, y = cy * r.height;
    if (lastInk) { ictx.beginPath(); ictx.moveTo(lastInk[0], lastInk[1]); ictx.lineTo(x, y); ictx.stroke(); } lastInk = [x, y]; }
  function clearInk() { if (ictx) ictx.clearRect(0, 0, ink.width, ink.height); lastInk = null; }
  new ResizeObserver(() => { ictx = null; }).observe(scr);
  let flashT; function flash(t) { const f = $('.tp-flash'); f.textContent = t; f.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => f.classList.remove('on'), 700); }
  $('#tp-clear').addEventListener('click', () => { clearInk(); serLines.length = 0; serEl.textContent = ''; hidBody.innerHTML = ''; root.querySelector('.tp-hid').classList.add('empty'); });

  /* ---------- touch surface ---------- */
  function norm(e) { const r = pad.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), r]; }
  function showDot(nx, ny, on) { dot.style.left = nx * 100 + '%'; dot.style.top = ny * 100 + '%'; dot.classList.toggle('on', on); }
  function releaseAll() { stopGlide?.(); clearTimeout(holdT); ring.classList.remove('run'); leftUp(); rightUp(); down = null; dot.classList.remove('on'); }

  let vx = 0, vy = 0, lastT = 0, glide = null, avgV = 0;
  // Speed-dependent gain: slow, careful movement gets finer than 1:1; fast sweeps cover more screen.
  const accel = v => { const t = Math.min(1, Math.max(0, (v - .05) / .9)), e = t * t * (3 - 2 * t); return .35 + (2.1 - .35) * e; };
  function stopGlide() { if (glide) cancelAnimationFrame(glide); glide = null; }
  function startGlide(r) {
    let prev = performance.now();
    const step = now => { const dt = Math.min(40, now - prev); prev = now;
      const k = Math.exp(-dt / 90); vx *= k; vy *= k;
      if (Math.hypot(vx, vy) < .05) { glide = null; return; }
      const dx = vx * dt, dy = vy * dt, gain = .45;
      cx = Math.min(1, Math.max(0, cx + dx / r.width * gain)); cy = Math.min(1, Math.max(0, cy + dy / r.height * gain));
      rdx += Math.round(dx * gain); rdy += Math.round(dy * gain); moved(); hid(false);
      glide = requestAnimationFrame(step); };
    glide = requestAnimationFrame(step);
  }
  pad.addEventListener('pointerdown', e => {
    e.preventDefault(); pad.setPointerCapture(e.pointerId); if (down) return; stopGlide(); vx = vy = 0; avgV = 0; lastT = performance.now();
    const [nx, ny, r] = norm(e); down = { id: e.pointerId, t: performance.now(), x: e.clientX, y: e.clientY, moved: 0 }; last = [e.clientX, e.clientY];
    showDot(nx, ny, true); serial(nx, ny, e.pressure || .5, performance.now());
    if (mode === 'rel') return;
    cx = nx; cy = ny; moved(); leftDown();
    if (mode === 'hold3') { ring.style.left = nx * 100 + '%'; ring.style.top = ny * 100 + '%'; ring.classList.remove('run'); void ring.offsetWidth; ring.classList.add('run');
      holdT = setTimeout(() => { if (down) { leftUp(); rightClick(); } ring.classList.remove('run'); }, 3000); }
  });
  pad.addEventListener('pointermove', e => {
    if (!down || e.pointerId !== down.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) {
      const [nx, ny, r] = norm(ev);
      serial(nx, ny, ev.pressure || .5, ev.timeStamp ? ev.timeStamp : performance.now());
      if (mode === 'rel') {
        const dx = ev.clientX - last[0], dy = ev.clientY - last[1]; last = [ev.clientX, ev.clientY];
        down.moved += Math.hypot(dx, dy);
        const tt = ev.timeStamp || performance.now(), dtm = Math.max(1, tt - lastT); lastT = tt;
        vx = .5 * vx + .5 * (dx / dtm); vy = .5 * vy + .5 * (dy / dtm);
        avgV = .85 * avgV + .15 * Math.hypot(dx / dtm, dy / dtm);          // average speed, px/ms
        const gain = accel(avgV);
        cx = Math.min(1, Math.max(0, cx + dx / r.width * gain)); cy = Math.min(1, Math.max(0, cy + dy / r.height * gain));
        rdx += Math.round(dx * gain); rdy += Math.round(dy * gain);
      } else { cx = nx; cy = ny; }
      showDot(nx, ny, true);
    }
    moved(); hid(false);
  });
  const up = e => {
    if (!down || e.pointerId !== down.id) return;
    const tap = mode === 'rel' && performance.now() - down.t < 250 && down.moved < 8;
    clearTimeout(holdT); ring.classList.remove('run'); down = null; dot.classList.remove('on');
    const [nx, ny] = norm(e); serial(nx, ny, 0, performance.now());
    if (tap) { leftDown(); setTimeout(leftUp, 60); }
    else if (mode === 'rel' && performance.now() - lastT < 80 && Math.hypot(vx, vy) > .5) startGlide(pad.getBoundingClientRect());
    else { leftUp(); rightUp(); }
  };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);

  setCtrl('std'); setSize('s10'); placeCursor();
}
}
