/* Hybridmojo virtual joystick: 2 axes (10-bit) + 5 buttons -> HID game controller -> spatial working memory demo.
   Mounts into #vd-joy. */
{
const root = document.getElementById('vd-joy');
if (root) {
  const $ = s => root.querySelector(s);
  const svg = $('.jy-svg'), knob = $('#jy-knob'), shaft = $('#jy-shaft'), area = $('.jy-stickarea');
  const R = 46;                                  // max knob travel in SVG units
  let sx = 0, sy = 0, drag = null, spring = true;
  const btn = [0, 0, 0, 0, 0];

  /* ---------- device ---------- */
  function draw() {
    knob.setAttribute('transform', `translate(${sx * R},${sy * R})`);
    shaft.setAttribute('x2', 200 + sx * R); shaft.setAttribute('y2', 120 + sy * R);
    report();
  }
  function setStick(x, y) { const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } sx = x; sy = y; draw(); }
  function toSvg(e) { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
  area.addEventListener('pointerdown', e => {
    if (e.target.closest('.jy-b')) return;
    e.preventDefault(); area.setPointerCapture(e.pointerId); const q = toSvg(e);
    drag = { id: e.pointerId, ox: q.x - sx * R, oy: q.y - sy * R }; root.classList.add('grab'); cancelAnimationFrame(springT);
  });
  area.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const q = toSvg(e);
    setStick((q.x - drag.ox) / R, (q.y - drag.oy) / R); });
  const end = e => { if (!drag || e.pointerId !== drag.id) return; drag = null; root.classList.remove('grab'); if (spring) recenter(); };
  area.addEventListener('pointerup', end); area.addEventListener('pointercancel', end);
  let springT;
  function recenter() { const step = () => { sx *= .6; sy *= .6; if (Math.hypot(sx, sy) < .01) { sx = sy = 0; draw(); return; } draw(); springT = requestAnimationFrame(step); }; springT = requestAnimationFrame(step); }
  $('#jy-spring').addEventListener('change', e => { spring = e.target.checked; if (spring && !drag) recenter(); });

  root.querySelectorAll('.jy-b').forEach(g => {
    const i = +g.dataset.b;
    const set = v => { btn[i] = v; g.classList.toggle('down', !!v); report(); if (v) onButton(i); };
    g.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { g.setPointerCapture(e.pointerId); } catch (_) {} set(1); });
    g.addEventListener('pointerup', () => set(0)); g.addEventListener('pointercancel', () => set(0));
    g.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); set(1); } });
    g.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') set(0); });
  });

  /* keyboard: arrows / WASD move the stick, Space = shaft button, keys 2–5 = body buttons */
  const keys = new Set();
  const typing = e => /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName) || e.target.closest?.('.jy-b');
  const armed = () => root.matches(':hover, :focus-within') || root.dataset.armed;
  root.addEventListener('pointerdown', () => root.dataset.armed = '1');
  function keyStick() { let x = 0, y = 0;
    if (keys.has('arrowleft') || keys.has('a')) x -= 1; if (keys.has('arrowright') || keys.has('d')) x += 1;
    if (keys.has('arrowup') || keys.has('w')) y -= 1; if (keys.has('arrowdown') || keys.has('s')) y += 1;
    if (x || y) { cancelAnimationFrame(springT); setStick(x * .85, y * .85); } else if (spring) recenter(); }
  const BK = { ' ': 0, '2': 1, '3': 2, '4': 3, '5': 4 };
  window.addEventListener('keydown', e => {
    if (typing(e) || !armed() || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (['arrowleft','arrowright','arrowup','arrowdown','w','a','s','d'].includes(k)) { e.preventDefault(); keys.add(k); keyStick(); }
    else if (k in BK) { e.preventDefault(); if (!e.repeat) root.querySelector(`.jy-b[data-b="${BK[k]}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }
  });
  window.addEventListener('keyup', e => { const k = e.key.toLowerCase();
    if (keys.delete(k)) keyStick();
    if (k in BK) root.querySelector(`.jy-b[data-b="${BK[k]}"]`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); });
  window.addEventListener('blur', () => { keys.clear(); keyStick(); });

  /* ---------- HID report ---------- */
  const xv = $('.jy-x'), yv = $('.jy-y'), xb = $('.jy-xbar i'), yb = $('.jy-ybar i'), lights = root.querySelectorAll('.jy-light');
  function report() {
    const X = Math.round((sx + 1) / 2 * 1023), Y = Math.round((sy + 1) / 2 * 1023);
    xv.textContent = X; yv.textContent = Y;
    xb.style.left = (X / 1023 * 100) + '%'; yb.style.left = (Y / 1023 * 100) + '%';
    lights.forEach((l, i) => l.classList.toggle('on', !!btn[i]));
  }

  /* ---------- spatial working memory demo ---------- */
  const scr = $('.jy-screen'), cur = $('.jy-cur'), tgt = $('.jy-tgt'), ans = $('.jy-ans'), msg = $('.jy-msg'), res = $('.jy-res');
  let phase = 'idle', cx = .5, cy = .5, tx = .5, ty = .5, timers = [], mapping = 'rate', last = performance.now();
  root.querySelectorAll('[name=jy-map]').forEach(r => r.addEventListener('change', () => mapping = r.value));
  const place = (el, x, y) => { el.style.left = x * 100 + '%'; el.style.top = y * 100 + '%'; };
  function clearT() { timers.forEach(clearTimeout); timers = []; }
  function start() {
    document.activeElement?.blur?.(); root.dataset.armed = '1'; clearT(); tx = .15 + Math.random() * .7; ty = .15 + Math.random() * .7; cx = cy = .5;
    ans.hidden = true; cur.hidden = true; tgt.hidden = false; place(tgt, tx, ty); phase = 'show';
    msg.textContent = 'Remember where the dot is…';
    timers.push(setTimeout(() => { tgt.hidden = true; phase = 'delay'; msg.textContent = 'Hold it in memory…'; }, 1000));
    timers.push(setTimeout(() => { phase = 'respond'; cur.hidden = false; place(cur, cx, cy);
      msg.textContent = 'Move the cursor to the remembered spot, then press the shaft button (1).'; }, 3500));
  }
  function onButton(i) {
    if (phase !== 'respond' || i !== 0) return;
    phase = 'done'; const r = scr.getBoundingClientRect();
    const err = Math.hypot((cx - tx) * r.width, (cy - ty) * r.height) / r.width * 100;
    tgt.hidden = false; ans.hidden = false; place(ans, cx, cy);
    msg.textContent = 'Trial complete. Press Start trial to try again.';
    res.textContent = `Error: ${err.toFixed(1)}% of screen width`;
  }
  $('#jy-start').addEventListener('click', start);
  function loop(now) {
    const dt = Math.min(50, now - last) / 1000; last = now;
    if (phase === 'respond') {
      if (mapping === 'rate') { const dz = v => Math.abs(v) < .08 ? 0 : v;
        cx = Math.min(1, Math.max(0, cx + dz(sx) * .55 * dt)); cy = Math.min(1, Math.max(0, cy + dz(sy) * .55 * dt)); }
      else { cx = .5 + sx * .5; cy = .5 + sy * .5; }
      place(cur, cx, cy);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  draw();
}
}
