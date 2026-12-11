/* Hybridmojo virtual rating dial: 1 axis (0–1023) + 2 buttons -> HID game controller -> continuous rating trace.
   Mounts into #vd-dial. */
{
const root = document.getElementById('vd-dial');
if (root) {
  const $ = s => root.querySelector(s);
  const svg = $('.dl-svg'), knob = $('#dl-knob'), arc = $('#dl-arc');
  const MIN = -135, MAX = 135; let ang = 0, drag = null; const btn = [0, 0];
  const val = () => Math.round((ang - MIN) / (MAX - MIN) * 1023);

  function polar(a, r) { const t = (a - 90) * Math.PI / 180; return [150 + r * Math.cos(t), 130 + r * Math.sin(t)]; }
  function draw() {
    knob.setAttribute('transform', `rotate(${ang} 150 130)`);
    const [x0, y0] = polar(MIN, 92), [x1, y1] = polar(ang, 92);
    arc.setAttribute('d', `M${x0} ${y0} A92 92 0 ${ang - MIN > 180 ? 1 : 0} 1 ${x1} ${y1}`);
    $('.dl-v').textContent = val(); $('.dl-bar i').style.left = val() / 1023 * 100 + '%';
    root.querySelectorAll('.dl-light').forEach((l, i) => l.classList.toggle('on', !!btn[i]));
  }
  function setAng(a) { ang = Math.max(MIN, Math.min(MAX, a)); draw(); }
  function ptAng(e) { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse());
    return Math.atan2(q.x - 150, -(q.y - 130)) * 180 / Math.PI; }
  knob.addEventListener('pointerdown', e => { e.preventDefault(); knob.setPointerCapture(e.pointerId); drag = { id: e.pointerId, a0: ptAng(e), s: ang }; root.classList.add('grab'); });
  knob.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return;
    let d = ptAng(e) - drag.a0; if (d > 180) d -= 360; if (d < -180) d += 360; setAng(drag.s + d); });
  const end = e => { if (drag && e.pointerId === drag.id) { drag = null; root.classList.remove('grab'); } };
  knob.addEventListener('pointerup', end); knob.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', e => { e.preventDefault(); setAng(ang + (e.deltaY < 0 ? 5 : -5)); }, { passive: false });
  svg.addEventListener('keydown', e => { const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowUp') { e.preventDefault(); setAng(ang + 5); }
    if (k === 'ArrowLeft' || k === 'ArrowDown') { e.preventDefault(); setAng(ang - 5); } });
  root.querySelectorAll('.dl-b').forEach(g => { const i = +g.dataset.b;
    const set = v => { btn[i] = v; g.classList.toggle('down', !!v); draw(); if (v) marks.push({ t: performance.now(), i }); };
    g.addEventListener('pointerdown', e => { e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch (_) {} set(1); });
    g.addEventListener('pointerup', () => set(0)); g.addEventListener('pointercancel', () => set(0));
    g.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); set(1); } });
    g.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') set(0); }); });

  /* ---------- continuous rating trace (last 20 s) ---------- */
  const cv = $('.dl-trace'), WIN = 20000; const pts = [], marks = [];
  let ctx = null;
  function size() { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; ctx = cv.getContext('2d'); ctx.scale(d, d); }
  new ResizeObserver(() => { ctx = null; }).observe(cv);
  let lastS = 0;
  function frame(now) {
    if (now - lastS > 50) { pts.push({ t: now, v: val() }); lastS = now; }
    while (pts.length && now - pts[0].t > WIN) pts.shift();
    while (marks.length && now - marks[0].t > WIN) marks.shift();
    if (!ctx) size();
    const w = cv.clientWidth, h = cv.clientHeight, X = t => w - (now - t) / WIN * w, Y = v => h - 8 - v / 1023 * (h - 16);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#e3e7ea'; ctx.lineWidth = 1;
    for (const g of [0, 512, 1023]) { ctx.beginPath(); ctx.moveTo(0, Y(g)); ctx.lineTo(w, Y(g)); ctx.stroke(); }
    for (const m of marks) { ctx.strokeStyle = m.i ? '#4f7a3c' : '#e5683f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(m.t), 0); ctx.lineTo(X(m.t), h); ctx.stroke(); }
    ctx.strokeStyle = '#1f2a33'; ctx.lineWidth = 2.5; ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(X(p.t), Y(p.v)) : ctx.moveTo(X(p.t), Y(p.v))); ctx.stroke();
    $('.dl-vas i').style.left = val() / 1023 * 100 + '%';
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setAng(0);
}
}
