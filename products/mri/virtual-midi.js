/* Hybridmojo virtual MIDI keyboard.
   Device panel -> MIDI message monitor -> synth + recorder, mirroring the real signal chain.
   Self-contained: mounts into #vd-midi. Pattern (device / monitor / consumers) is meant to be reused
   for other virtual devices (touchpad, dial). */
{
const root = document.getElementById('vd-midi');
if (root) {
  const LOW = 48, HIGH = 84, VEL = 100;            // C3..C6, 37 keys; fixed velocity
  const NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const nn = n => NAMES[n % 12] + (Math.floor(n / 12) - 1);
  const hex = b => b.toString(16).toUpperCase().padStart(2, '0');
  const $ = s => root.querySelector(s);
  const keysEl = $('.vd-keys'), monEl = $('.vd-mon tbody'), recEl = $('.vd-rec tbody');
  const instEl = $('#vd-inst'), volEl = $('#vd-vol'), countEl = $('.vd-count'), octEl = $('.vd-oct');
  const held = new Map();          // note -> source
  const voices = new Map();        // note -> {stop}
  let t0 = null, rows = [], ctx = null, master = null, base = 60;

  /* ---------- keyboard drawing ---------- */
  const isBlack = n => [1,3,6,8,10].includes(n % 12);
  let whiteIdx = 0;
  for (let n = LOW; n <= HIGH; n++) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.n = n; b.setAttribute('aria-label', nn(n));
    if (isBlack(n)) { b.className = 'k blk'; b.style.left = `calc(${whiteIdx} * var(--kw) - var(--kw) * .3)`; }
    else { b.className = 'k wht'; b.style.left = `calc(${whiteIdx} * var(--kw))`; whiteIdx++;
      if (n % 12 === 0) b.innerHTML = `<span>${nn(n)}</span>`; }
    keysEl.appendChild(b);
  }
  keysEl.style.setProperty('--whites', whiteIdx);

  /* ---------- audio ---------- */
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      ctx = new AC(); master = ctx.createGain(); master.gain.value = volEl.value / 100;
      const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const freq = n => 440 * Math.pow(2, (n - 69) / 12);
  function voice(n) {
    const kind = instEl.value; if (kind === 'off' || !audio()) return null;
    const t = ctx.currentTime, f = freq(n), g = ctx.createGain(); g.connect(master);
    const oscs = []; let out = g, rel = .2;
    const add = (type, mult, lvl, dest = g) => { const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = f * mult; og.gain.value = lvl; o.connect(og); og.connect(dest); o.start(t); oscs.push(o); };
    g.gain.setValueAtTime(0, t);
    if (kind === 'piano') { add('triangle',1,.5); add('sine',2,.18); add('sine',3,.06);
      g.gain.linearRampToValueAtTime(.5, t + .005); g.gain.exponentialRampToValueAtTime(.12, t + .6); g.gain.exponentialRampToValueAtTime(.02, t + 2.5); rel = .25; }
    else if (kind === 'organ') { add('sine',1,.35); add('sine',2,.2); add('sine',3,.12); add('sine',4,.06);
      g.gain.linearRampToValueAtTime(.4, t + .02); rel = .06; }
    else if (kind === 'pad') { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(g);
      add('sawtooth',1,.18,lp); add('sawtooth',1.006,.18,lp); g.gain.linearRampToValueAtTime(.4, t + .3); rel = .9; }
    else if (kind === 'chip') { add('square',1,.12); g.gain.linearRampToValueAtTime(.35, t + .003); rel = .04; }
    return { stop() { const s = ctx.currentTime; g.gain.cancelScheduledValues(s); g.gain.setValueAtTime(g.gain.value, s);
      g.gain.exponentialRampToValueAtTime(.0001, s + rel); oscs.forEach(o => o.stop(s + rel + .05)); } };
  }

  /* ---------- message pipeline ---------- */
  function now() { const t = performance.now(); if (t0 === null) t0 = t; return (t - t0) / 1000; }
  function send(on, n) {
    const bytes = on ? [0x90, n, VEL] : [0x80, n, 0];
    const t = now(), label = on ? 'Note On' : 'Note Off';
    // monitor
    const tr = document.createElement('tr'); tr.className = on ? 'on' : 'off';
    tr.innerHTML = `<td class="mono">${bytes.map(hex).join(' ')}</td><td>${label}</td><td>${nn(n)}</td><td class="num">${on ? VEL : 0}</td>`;
    monEl.prepend(tr); while (monEl.children.length > 12) monEl.lastChild.remove();
    root.querySelector('.vd-mon').classList.remove('empty');
    // synth
    if (on) { const v = voice(n); if (v) voices.set(n, v); } else { voices.get(n)?.stop(); voices.delete(n); }
    // recorder
    let hold = '';
    if (!on) { const st = rows.findLast(r => r.n === n && r.on && r.hold === undefined); if (st) { st.hold = Math.round((t - st.t) * 1000); hold = st.hold; } }
    const r = { t, on, n, hold: on ? undefined : hold }; rows.push(r);
    const rr = document.createElement('tr'); rr.className = on ? 'on' : 'off';
    rr.innerHTML = `<td class="num">${t.toFixed(3)}</td><td>${label}</td><td>${nn(n)} <small>(${n})</small></td><td class="num">${on ? '' : hold}</td>`;
    recEl.prepend(rr); while (recEl.children.length > 200) recEl.lastChild.remove();
    countEl.textContent = rows.length + (rows.length === 1 ? ' event' : ' events');
    root.querySelector('.vd-rec').classList.remove('empty');
    // flow pulse
    root.classList.remove('pulse'); void root.offsetWidth; root.classList.add('pulse');
  }
  function press(n, src) { if (n < LOW || n > HIGH || held.has(n)) return; held.set(n, src);
    keysEl.querySelector(`[data-n="${n}"]`)?.classList.add('down'); send(true, n); }
  function release(n) { if (!held.has(n)) return; held.delete(n);
    keysEl.querySelector(`[data-n="${n}"]`)?.classList.remove('down'); send(false, n); }
  const releaseAll = src => [...held].forEach(([n, s]) => (!src || s === src) && release(n));

  /* ---------- pointer input (mouse, touch, glissando) ---------- */
  const ptr = new Map(); // pointerId -> note
  keysEl.addEventListener('pointerdown', e => { const k = e.target.closest('.k'); if (!k) return; e.preventDefault();
    keysEl.setPointerCapture?.(e.pointerId); audio(); const n = +k.dataset.n; ptr.set(e.pointerId, n); press(n, 'p' + e.pointerId); });
  keysEl.addEventListener('pointermove', e => { if (!ptr.has(e.pointerId)) return;
    const k = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.vd-keys .k'); const n = k ? +k.dataset.n : null;
    if (n !== ptr.get(e.pointerId)) { release(ptr.get(e.pointerId)); if (n !== null) { press(n, 'p' + e.pointerId); ptr.set(e.pointerId, n); } else ptr.set(e.pointerId, null); } });
  const up = e => { if (!ptr.has(e.pointerId)) return; const n = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (n !== null) release(n); };
  keysEl.addEventListener('pointerup', up); keysEl.addEventListener('pointercancel', up);

  /* ---------- computer keyboard ---------- */
  const MAP = 'awsedftgyhujkolp;';
  const kbNote = new Map();
  const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  function setOct(d) { base = Math.min(72, Math.max(48, base + d)); octEl.textContent = `${nn(base)}–${nn(base + 16)}`; }
  window.addEventListener('keydown', e => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || !root.matches(':hover, :focus-within') && !root.dataset.armed) return;
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'x') { setOct(k === 'z' ? -12 : 12); e.preventDefault(); return; }
    const i = MAP.indexOf(k); if (i < 0 || e.repeat) { if (i >= 0) e.preventDefault(); return; }
    e.preventDefault(); audio(); const n = base + i; kbNote.set(k, n); press(n, 'kb');
  });
  window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (kbNote.has(k)) { release(kbNote.get(k)); kbNote.delete(k); } });
  root.addEventListener('pointerdown', () => root.dataset.armed = '1');
  window.addEventListener('blur', () => releaseAll());
  setOct(0);

  /* ---------- controls ---------- */
  volEl.addEventListener('input', () => { if (master) master.gain.value = volEl.value / 100; $('.vd-volv').textContent = volEl.value + '%'; });
  instEl.addEventListener('change', () => { audio(); root.classList.toggle('silent', instEl.value === 'off'); });
  $('#vd-clear').addEventListener('click', () => { rows = []; t0 = null; recEl.innerHTML = ''; monEl.innerHTML = '';
    countEl.textContent = '0 events'; root.querySelector('.vd-rec').classList.add('empty'); root.querySelector('.vd-mon').classList.add('empty'); });
  $('#vd-csv').addEventListener('click', () => {
    const csv = 'time_s,event,note,note_number,velocity,held_ms\n' + rows.map(r =>
      `${r.t.toFixed(3)},${r.on ? 'note_on' : 'note_off'},${nn(r.n)},${r.n},${r.on ? VEL : 0},${r.on ? '' : (r.hold ?? '')}`).join('\n');
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'virtual-midi-log.csv'; document.body.appendChild(a); a.click(); a.remove(); }
    catch (err) { /* downloads blocked in some previews */ }
  });
}
}
