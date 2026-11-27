/* ==========================================================================
   LAQUMO - FOURIER SERIES AND FOURIER TRANSFORM
   File: js/sim-fourier.js

   Series view. A periodic wave written as a sum of sines, each drawn as a
   spinning circle (epicycle). The pen height is the partial sum
     square    f = (4/pi)   sum_{k odd} sin(k t) / k
     sawtooth  f = (2/pi)   sum_{k>=1} (-1)^(k+1) sin(k t) / k
     triangle  f = (8/pi^2) sum_{k odd} (-1)^((k-1)/2) sin(k t) / k^2
   The exact target wave is drawn faintly behind the sum for comparison.

   Transform view. A signal built from three sine waves, and its amplitude
   spectrum |S(f)|, computed numerically over a 4 s window with a Hann taper
   and scaled so a wave of amplitude a gives a peak of height a.
   ========================================================================== */

class FourierSimulator {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');

    this.view = 'series';
    this.wave = 'square';
    this.nTerms = 5;
    this.theta = 0;
    this.time = 0;
    this.isRunning = true;
    this.waves = [{ f: 3, a: 1 }, { f: 5, a: 0.6 }, { f: 8, a: 0.4 }];

    // Spectrum settings
    this.TW = 4; this.NS = 1024; this.FMAX = 12; this.NF = 601;
    this.spec = new Float64Array(this.NF);

    this.initEvents();
    this.computeSpectrum();
    this.updateLabels();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.lastFrame = null;
    this.animate();
  }

  // ---- Fourier series --------------------------------------------------------
  terms() {
    const out = [];
    for (let j = 0; out.length < this.nTerms; j++) {
      if (this.wave === 'square') { const k = 2 * j + 1; out.push({ k, a: 4 / (Math.PI * k) }); }
      else if (this.wave === 'sawtooth') { const k = j + 1; out.push({ k, a: (2 / Math.PI) * (k % 2 ? 1 : -1) / k }); }
      else { const k = 2 * j + 1; out.push({ k, a: (8 / (Math.PI * Math.PI)) * (j % 2 ? -1 : 1) / (k * k) }); }
    }
    return out;
  }

  partialSum(theta, T) { let s = 0; for (const { k, a } of T) s += a * Math.sin(k * theta); return s; }

  target(theta) {
    const t = ((theta % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);   // 0..2pi
    if (this.wave === 'square') return t < Math.PI ? 1 : -1;
    if (this.wave === 'sawtooth') return (t < Math.PI ? t : t - 2 * Math.PI) / Math.PI;
    return (2 / Math.PI) * Math.asin(Math.sin(theta));
  }

  // How far the sum strays from the target: overshoot at the jump for waves with jumps,
  // largest error for the triangle (which has no jumps)
  errorReadout(T) {
    if (this.wave === 'triangle') {
      let worst = 0;
      for (let i = 0; i < 2000; i++) { const th = 2 * Math.PI * i / 2000; worst = Math.max(worst, Math.abs(this.partialSum(th, T) - this.target(th))); }
      return { label: 'Largest error', value: `${(worst * 100).toFixed(1)}% of the peak` };
    }
    // the jump sits at theta = 0 (square, height 2) or theta = pi (sawtooth, height 2)
    const j0 = this.wave === 'square' ? 0 : Math.PI, side = this.wave === 'square' ? 1 : -1;
    let peak = -Infinity;
    for (let i = 1; i <= 3000; i++) { const th = j0 + side * (Math.PI / 2) * i / 3000; peak = Math.max(peak, this.partialSum(th, T)); }
    const over = Math.max(0, (peak - 1) / 2 * 100);
    return { label: 'Overshoot at the jump', value: `${over.toFixed(1)}%` };
  }

  // ---- Fourier transform ------------------------------------------------------
  signal(t) { return this.waves.reduce((s, w) => s + w.a * Math.sin(2 * Math.PI * w.f * t), 0); }

  computeSpectrum() {
    const { TW, NS, FMAX, NF } = this;
    const samples = new Float64Array(NS);
    for (let n = 0; n < NS; n++) {
      const t = TW * n / NS, w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / NS);
      samples[n] = this.signal(t) * w;
    }
    for (let i = 0; i < NF; i++) {
      const f = FMAX * i / (NF - 1); let re = 0, im = 0;
      for (let n = 0; n < NS; n++) { const ph = 2 * Math.PI * f * TW * n / NS; re += samples[n] * Math.cos(ph); im -= samples[n] * Math.sin(ph); }
      this.spec[i] = Math.hypot(re, im) / (NS / 4);   // Hann window: a wave of amplitude a peaks at a
    }
  }

  // ---- Controls and labels ---------------------------------------------------------
  initEvents() {
    const on = (id, ev, fn) => { const e = document.getElementById(id); if (e) e.addEventListener(ev, fn); };
    on('fr-view', 'change', e => { this.view = e.target.value; this.updateLabels(); });
    on('fr-wave', 'change', e => { this.wave = e.target.value; this.updateLabels(); });
    on('fr-terms', 'input', e => { this.nTerms = parseInt(e.target.value, 10); this.updateLabels(); });
    for (let i = 0; i < 3; i++) {
      on(`fr-f${i}`, 'input', e => { this.waves[i].f = parseFloat(e.target.value); this.computeSpectrum(); this.updateLabels(); });
      on(`fr-a${i}`, 'input', e => { this.waves[i].a = parseFloat(e.target.value); this.computeSpectrum(); this.updateLabels(); });
    }
    on('fr-btn-play', 'click', e => { this.isRunning = !this.isRunning; e.currentTarget.textContent = this.isRunning ? 'Pause' : 'Play'; });
  }

  updateLabels() {
    const set = (id, txt) => { const e = document.getElementById(id); if (e) e.textContent = txt; };
    const show = (id, on) => { const e = document.getElementById(id); if (e) e.style.display = on ? '' : 'none'; };
    const series = this.view === 'series';
    show('fr-series-controls', series); show('fr-transform-controls', !series);
    show('fr-math-series', series); show('fr-math-transform', !series);

    set('val-fr-terms', String(this.nTerms));
    for (let i = 0; i < 3; i++) {
      set(`val-fr-f${i}`, `${this.waves[i].f.toFixed(1)} Hz`);
      set(`val-fr-a${i}`, this.waves[i].a.toFixed(2));
    }
    if (series) {
      const T = this.terms(), r = this.errorReadout(T);
      set('fr-hud-1', `${this.nTerms} ${this.nTerms === 1 ? 'circle' : 'circles'}`);
      set('fr-hud-2', `${r.label} ${r.value}`);
      set('fr-note', this.wave === 'triangle'
        ? 'A triangle wave has corners but no jumps, so its circles shrink fast and the sum settles quickly.'
        : 'Near each jump the sum overshoots. As you add circles the overshoot squeezes closer to the jump and approaches about 9%, but it never goes away. This is the Gibbs phenomenon.');
    } else {
      const live = this.waves.filter(w => w.a >= 0.05).map(w => `${w.f.toFixed(1)}`);
      set('fr-hud-1', 'Signal and its spectrum');
      set('fr-hud-2', live.length ? `Peaks at ${live.join(', ').replace(/, ([^,]*)$/, ' and $1')} Hz` : 'No waves switched on');
      set('fr-note', 'Each wave in the signal becomes one peak. Its position is the frequency, and its height is the amplitude.');
    }
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const p = this.canvas.parentElement, w = p.clientWidth || 600, h = p.clientHeight || 400;
    if (w > 0 && h > 0 && (this.canvas.width !== w || this.canvas.height !== h)) { this.canvas.width = w; this.canvas.height = h; }
  }

  colors() {
    const css = getComputedStyle(document.documentElement);
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      ink: (css.getPropertyValue('--text-primary') || '#2B2823').trim() || '#2B2823',
      soft: (css.getPropertyValue('--text-secondary') || '#57534e').trim() || '#57534e',
      faint: dark ? 'rgba(255,255,255,0.18)' : 'rgba(43,40,35,0.18)',
      ring: dark ? 'rgba(255,255,255,0.22)' : 'rgba(43,40,35,0.22)',
      dark
    };
  }

  // ---- Drawing ----------------------------------------------------------------------
  animate() {
    const now = performance.now();
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 0;
    this.lastFrame = now;
    if (this.isRunning) { this.theta += 2 * Math.PI * 0.2 * dt; this.time += dt; }
    this.draw();
    requestAnimationFrame(() => this.animate());
  }

  draw() {
    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (this.view === 'series') this.drawSeries(ctx, w, h); else this.drawTransform(ctx, w, h);
  }

  drawSeries(ctx, w, h) {
    if (h > w * 1.15) return this.drawSeriesPortrait(ctx, w, h);
    const C = this.colors(), T = this.terms();
    const Rsum = T.reduce((s, t) => s + Math.abs(t.a), 0);
    const U = Math.min(h * 0.3, (w * 0.4 - 20) / (2 * Rsum));         // pixels per unit amplitude
    const cx = 20 + Rsum * U, cy = h / 2 + 10;
    const X0 = Math.min(w * 0.62, cx + Rsum * U + 24), X1 = w - 16, PX = 45;  // trace region, px per radian

    // levels at +1 and -1
    ctx.strokeStyle = C.faint; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(X0, cy); ctx.lineTo(X1, cy); ctx.stroke();
    ctx.setLineDash([4, 5]);
    for (const v of [1, -1]) { ctx.beginPath(); ctx.moveTo(X0, cy - v * U); ctx.lineTo(X1, cy - v * U); ctx.stroke(); }

    // the exact target wave, faint
    ctx.strokeStyle = C.dark ? 'rgba(255,255,255,0.3)' : 'rgba(43,40,35,0.3)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let px = X0; px <= X1; px++) { const y = cy - U * this.target(this.theta - (px - X0) / PX); px === X0 ? ctx.moveTo(px, y) : ctx.lineTo(px, y); }
    ctx.stroke(); ctx.setLineDash([]);

    // epicycles
    let x = cx, y = cy;
    T.forEach(({ k, a }, i) => {
      const r = Math.abs(a) * U, ang = k * this.theta + (a < 0 ? Math.PI : 0);
      ctx.strokeStyle = i === 0 ? C.ring : C.faint; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.stroke();
      const nx = x + r * Math.cos(ang), ny = y - r * Math.sin(ang);
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
      x = nx; y = ny;
    });
    ctx.fillStyle = '#d97706'; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(217,119,6,0.6)'; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(X0, y); ctx.stroke(); ctx.setLineDash([]);

    // the sum, drawn exactly; the newest point sits at X0
    ctx.strokeStyle = '#be123c'; ctx.lineWidth = 2.3; ctx.beginPath();
    for (let px = X0; px <= X1; px++) { const yy = cy - U * this.partialSum(this.theta - (px - X0) / PX, T); px === X0 ? ctx.moveTo(px, yy) : ctx.lineTo(px, yy); }
    ctx.stroke();
  }

  // Phones: circles on top, the wave flowing downward beneath them (the pen's sideways
  // position is the sum), so the circles can use the screen's height
  drawSeriesPortrait(ctx, w, h) {
    const C = this.colors(), T = this.terms();
    const Rsum = T.reduce((s, t) => s + Math.abs(t.a), 0);
    const U = Math.min(w * 0.3, (h * 0.56 - 50) / (2 * Rsum));
    const cx = w / 2, cy = 50 + Rsum * U;
    const Y0 = cy + Rsum * U + 18, Y1 = h - 14, PX = 40;

    ctx.strokeStyle = C.faint; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, Y0); ctx.lineTo(cx, Y1); ctx.stroke();
    ctx.setLineDash([4, 5]);
    for (const v of [1, -1]) { ctx.beginPath(); ctx.moveTo(cx + v * U, Y0); ctx.lineTo(cx + v * U, Y1); ctx.stroke(); }
    ctx.strokeStyle = C.dark ? 'rgba(255,255,255,0.3)' : 'rgba(43,40,35,0.3)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let py = Y0; py <= Y1; py++) { const x = cx + U * this.target(this.theta - (py - Y0) / PX); py === Y0 ? ctx.moveTo(x, py) : ctx.lineTo(x, py); }
    ctx.stroke(); ctx.setLineDash([]);

    let x = cx, y = cy;
    T.forEach(({ k, a }, i) => {
      const r = Math.abs(a) * U, ang = k * this.theta + (a < 0 ? Math.PI : 0);
      ctx.strokeStyle = i === 0 ? C.ring : C.faint; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.stroke();
      const nx = x + r * Math.sin(ang), ny = y + r * Math.cos(ang);
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
      x = nx; y = ny;
    });
    ctx.fillStyle = '#d97706'; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(217,119,6,0.6)'; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, Y0); ctx.stroke(); ctx.setLineDash([]);

    ctx.strokeStyle = '#be123c'; ctx.lineWidth = 2.3; ctx.beginPath();
    for (let py = Y0; py <= Y1; py++) { const xx = cx + U * this.partialSum(this.theta - (py - Y0) / PX, T); py === Y0 ? ctx.moveTo(xx, py) : ctx.lineTo(xx, py); }
    ctx.stroke();
  }

  drawTransform(ctx, w, h) {
    const C = this.colors(), L = 46, R = w - 20;
    ctx.font = '11px "IBM Plex Mono", Consolas, monospace';

    // signal, two seconds across, gently scrolling
    const sy = h * 0.27, SA = h * 0.14;
    const amp = Math.max(1e-6, this.waves.reduce((s, wv) => s + wv.a, 0));
    ctx.fillStyle = C.soft; ctx.fillText('signal', L, sy - SA - 14);
    ctx.strokeStyle = C.faint; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, sy); ctx.lineTo(R, sy); ctx.stroke();
    ctx.strokeStyle = '#be123c'; ctx.lineWidth = 2; ctx.beginPath();
    for (let px = L; px <= R; px++) {
      const t = (px - L) / (R - L) * 2 + 0.15 * this.time;
      const yy = sy - SA * this.signal(t) / amp;
      px === L ? ctx.moveTo(px, yy) : ctx.lineTo(px, yy);
    }
    ctx.stroke();

    // spectrum
    const by = h - 40, BH = h * 0.36;
    const fx = f => L + (f / this.FMAX) * (R - L);
    ctx.fillStyle = C.soft; ctx.fillText('frequencies inside (amplitude)', L, by - BH - 22);
    ctx.strokeStyle = C.ring; ctx.beginPath(); ctx.moveTo(L, by); ctx.lineTo(R, by); ctx.stroke();
    ctx.textAlign = 'center';
    for (let f = 0; f <= this.FMAX; f++) {
      ctx.beginPath(); ctx.moveTo(fx(f), by); ctx.lineTo(fx(f), by + 5); ctx.stroke();
      if (f % 2 === 0) ctx.fillText(`${f}`, fx(f), by + 18);
    }
    ctx.fillText('Hz', R - 4, by + 32);
    // amplitude gridline at 1
    ctx.setLineDash([3, 5]); ctx.strokeStyle = C.faint;
    ctx.beginPath(); ctx.moveTo(L, by - BH); ctx.lineTo(R, by - BH); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = 'right'; ctx.fillText('1.0', L - 6, by - BH + 4); ctx.fillText('0', L - 6, by + 4);

    ctx.beginPath(); ctx.moveTo(fx(0), by);
    for (let i = 0; i < this.NF; i++) ctx.lineTo(fx(this.FMAX * i / (this.NF - 1)), by - BH * Math.min(1.15, this.spec[i]));
    ctx.lineTo(fx(this.FMAX), by); ctx.closePath();
    ctx.fillStyle = 'rgba(245,158,11,0.22)'; ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < this.NF; i++) { const X = fx(this.FMAX * i / (this.NF - 1)), Y = by - BH * Math.min(1.15, this.spec[i]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = 2.2; ctx.stroke();

    // label each wave's peak
    ctx.textAlign = 'center'; ctx.fillStyle = C.ink; ctx.font = 'bold 11px "IBM Plex Mono", Consolas, monospace';
    for (const wv of this.waves) {
      if (wv.a < 0.05) continue;
      const i = Math.round(wv.f / this.FMAX * (this.NF - 1));
      ctx.fillText(`${wv.f.toFixed(1)} Hz`, fx(wv.f), by - BH * Math.min(1.15, this.spec[i]) - 8);
    }
    ctx.textAlign = 'start';
  }
}

window.FourierSimulator = FourierSimulator;
