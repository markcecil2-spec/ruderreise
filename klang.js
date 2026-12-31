'use strict';
/* Klang der Ruderfahrt, komplett berechnet (keine Aufnahmen).
   Wasser ist hier das, was es auch in Wirklichkeit ist: viele kleine Luftblasen, die beim Einschluss kurz klingen
   (Tonhöhe aus der Blasengröße, sehr schnelles Abklingen), dazu breites Strömungsrauschen.
   Klang.create(ctx) -> { catch(rate), finish(rate), fish(near, pan, out), speed(v), stop(), out } */
const Klang = (() => {
  const TAU = Math.PI * 2, rnd = (a = 1, b = 0) => b + Math.random() * (a - b), pick = a => a[Math.floor(Math.random() * a.length)];
  const make = (sr, sec, fill, ch = 1) => { const n = Math.round(sr * sec), out = Array.from({ length: ch }, () => new Float32Array(n)); out.forEach((d, c) => fill(d, n, c)); return out; };
  function bubble(d, sr, at, f, amp, rise, wrap) { // eine Luftblase: gedämpfte Schwingung, deren Ton minimal steigt
    const k = .043 * f + .0014 * f ** 1.5, len = Math.min(Math.ceil(sr * 5.5 / k), Math.round(sr * .3)), i0 = Math.round(at * sr), n = d.length, w = TAU * f / sr, r = rise * k / sr, up = Math.min(12, len >> 3);
    for (let i = 0; i < len; i++) { let j = i0 + i; if (j >= n) { if (!wrap) return; j -= n; } d[j] += amp * Math.sin(w * i * (1 + r * i * .5)) * Math.exp(-k * i / sr) * (i < up ? i / up : 1); }
  }
  // Blasengrößen: viele kleine, wenige große. lo/hi in Hertz
  const size = (lo, hi, p = 1.5) => lo * (hi / lo) ** (1 - Math.random() ** p);
  function cloud(d, sr, n, when, lo, hi, amp, rise = .06, wrap = false) { for (let i = 0; i < n; i++) { const f = size(lo, hi, 1.7); bubble(d, sr, when(), f, amp * (lo / f) ** .55 * rnd(1, .15) * (Math.random() < .5 ? -1 : 1), rnd(rise), wrap); } }
  function band(sr, f, q) { // Bandpass
    const w = TAU * Math.min(f, sr * .45) / sr, a = Math.sin(w) / (2 * q), b0 = a / (1 + a), a1 = -2 * Math.cos(w) / (1 + a), a2 = (1 - a) / (1 + a); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => { const y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  }
  // Strömung: mehrere Rauschbänder, von denen jedes für sich unruhig an- und abschwillt
  function rush(d, sr, bands, env, wrap) {
    const n = d.length, x = wrap ? Math.round(sr * .35) : 0;
    for (const [f, q, g, wob] of bands) {
      const F = band(sr, f, q), tmp = new Float32Array(n + x); let m = rnd(1), goal = rnd(1), left = 0;
      for (let i = 0; i < n + x; i++) { if (left-- <= 0) { goal = Math.random() ** 1.6; left = sr / wob * rnd(1.6, .4); } m += (goal - m) * wob * 3 / sr; tmp[i] = F(Math.random() * 2 - 1) * g * (.35 + 1.1 * m); }
      for (let i = 0; i < n; i++) d[i] += (i < x ? tmp[i] * Math.sin(i / x * Math.PI / 2) + tmp[n + i] * Math.cos(i / x * Math.PI / 2) : tmp[i]) * env(i / sr);
    }
  }
  const norm = (chs, peak) => { let m = 0; for (const d of chs) for (const v of d) m = Math.max(m, Math.abs(v)); const k = peak / (m || 1); for (const d of chs) for (let i = 0; i < d.length; i++) d[i] *= k; return chs; };
  const rmsTo = (chs, want) => { let s = 0, n = 0; for (const d of chs) { for (const v of d) s += v * v; n += d.length; } const k = want / Math.sqrt(s / n || 1); for (const d of chs) for (let i = 0; i < d.length; i++) d[i] *= k; return chs; };
  const hit = (a, k, hold = 0) => t => (t < a ? t / a : 1) * Math.exp(-Math.max(0, t - a - hold) * k);

  const SOUNDS = {
    // Rauschen am Rumpf: feines Zischeln und Perlen, Schleife
    hull: sr => rmsTo(make(sr, 9, d => { rush(d, sr, [[300, .8, .34, 2.2], [640, 1, .26, 4], [1400, 1, .13, 7], [3000, .8, .045, 11]], () => 1, true); for (let k = 0; k < 150; k++) { const t0 = rnd(9), w = rnd(.3, .05); cloud(d, sr, 6 + rnd(18), () => (t0 + rnd(w)) % 9, 620, 4200, .3, .05, true); } cloud(d, sr, 900, () => rnd(9), 700, 3800, .2, .04, true); }, 2), .12),
    // ruhiger Fluss: leises Plätschern am Ufer, Schleife
    river: sr => rmsTo(make(sr, 13, d => { rush(d, sr, [[220, .6, .22, .7], [560, .8, .12, 1.1], [1500, .7, .035, 1.6]], () => 1, true); for (let k = 0; k < 26; k++) { const t0 = rnd(13), w = rnd(.5, .15); cloud(d, sr, 22 + rnd(40), () => (t0 + Math.random() ** 1.4 * w) % 13, 520, 3200, .3, .07, true); } }, 2), .1),
    // Blatt setzt ein: weiches, dunkles Eintauchen ohne harten Anschlag
    entry: sr => norm(make(sr, .6, d => { rush(d, sr, [[170, .7, .8, 18], [420, .7, .8, 24], [900, .7, .34, 30], [1900, .7, .07, 36]], hit(.035, 13)); cloud(d, sr, 70, () => .02 + Math.random() ** 1.5 * .3, 420, 2200, .1, .04); }), .8),
    // Durchzug: das Wasser strudelt am Blatt, schwillt an und reißt ab. Länge 1 s, wird passend beschnitten
    pull: sr => norm(make(sr, 1.25, d => { const e = t => Math.sin(Math.min(1, t / .42) * Math.PI / 2) ** 1.5 * (t < .55 ? 1 : Math.exp(-(t - .55) * 3.2)); rush(d, sr, [[210, .8, .8, 9], [480, 1, .7, 14], [1050, 1, .34, 20], [2400, .9, .1, 26]], e); cloud(d, sr, 520, () => .05 + Math.sqrt(Math.random()) * 1.05, 560, 4200, .26, .05); }), .6),
    // Blatt kommt heraus: heller, flacher Wasserabriss
    exit: sr => norm(make(sr, .6, d => { rush(d, sr, [[500, .8, .5, 30], [1500, .8, .8, 40], [3600, .8, .7, 50], [7500, .7, .35, 60]], hit(.018, 15)); cloud(d, sr, 130, () => .01 + Math.random() ** 1.6 * .34, 900, 7000, .15, .05); }), .7),
    // abtropfendes Blatt: einzelne Tropfen, erst dicht, dann seltener
    drip: sr => norm(make(sr, 1.5, d => { let t = .02; while (t < 1.3) { const f = size(1500, 5200, 1), a = rnd(1, .25) * Math.exp(-t * 1.3), i0 = Math.round(t * sr), B = band(sr, rnd(8000, 4500), 1); for (let i = 0; i < sr * .004; i++) if (i0 + i < d.length) d[i0 + i] += B(Math.random() * 2 - 1) * a * .55 * Math.exp(-i / sr * 1100); bubble(d, sr, t + rnd(.006, .002), f, a * .42, rnd(.1)); if (Math.random() < .3) bubble(d, sr, t + rnd(.03, .012), f * rnd(1.5, .8), a * .2, rnd(.1)); t += rnd(.075, .012) * (1 + t * 2.4); } }), .5),
    // Dolle: der Skull schlägt um, dumpfer Kunststoff, kein Klingeln
    lock: sr => norm(make(sr, .12, d => { const M = [[rnd(180, 150), 1, 75], [rnd(330, 280), .45, 120]], B = band(sr, 650, .6); for (let i = 0; i < d.length; i++) { const t = i / sr; let v = B(Math.random() * 2 - 1) * 1.2 * Math.exp(-t * 170); for (const [f, a, k] of M) v += a * Math.sin(TAU * f * t) * Math.exp(-k * t); d[i] = v * Math.min(1, t / .004); } }), .7),
    // Rollsitz: leise laufende Rollen auf der Schiene, Länge 1,6 s
    seat: sr => norm(make(sr, 1.6, d => { const A = band(sr, 310, 1.1), B = band(sr, 780, 1.3), C = band(sr, 1900, 1); let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, v = Math.sin(Math.PI * Math.min(1, t / 1.5)) ** .7; ph += v * 34 / sr; const x = Math.random() * 2 - 1, r = .62 + .38 * Math.abs(Math.sin(ph * Math.PI)) + .14 * Math.sin(ph * 5.1); d[i] = (A(x) * 1.1 + B(x) * .55 + C(x) * .13) * r * v; } }), .5),
    // Fisch springt heraus: nur ein kleines Perlen, kein Schlag
    leap: sr => norm(make(sr, .7, d => { rush(d, sr, [[380, .7, .5, 14], [900, .7, .16, 20]], hit(.06, 12)); cloud(d, sr, 46, () => .02 + Math.random() ** 1.4 * .4, 520, 2400, .16, .06); }), .7),
    // Fisch taucht ein: weiches "Plupp" der Luftblase unter ihm, dann Plätschern und ein paar Tropfen
    fish: sr => norm(make(sr, 1.5, d => { rush(d, sr, [[170, .7, .55, 12], [400, .7, .42, 18], [950, .7, .13, 24]], hit(.045, 8)); const f = rnd(330, 230); bubble(d, sr, .05, f, .42, 1.6); bubble(d, sr, .05 + rnd(.1, .06), f * rnd(1.8, 1.4), .24, 1.2); cloud(d, sr, 120, () => .04 + Math.random() ** 1.5 * .75, 420, 2300, .15, .07); cloud(d, sr, 12, () => .45 + Math.random() * .8, 900, 2600, .1, .08); }), .7),
  };
  // Natur: ferner Vogelruf (weiche, kurze Pfeiftöne), Wind in den Bäumen, Regen auf dem Wasser
  SOUNDS.bird = sr => norm(make(sr, 1.8, d => { const base = rnd(3600, 2300), n = 2 + Math.floor(rnd(5)), step = rnd(.24, .13), bend = rnd(.22, -.22); for (let k = 0; k < n; k++) { const i0 = Math.round((.03 + k * step * rnd(1.1, .9)) * sr), len = Math.round(sr * rnd(.13, .06)), f = base * rnd(1.14, .9); let ph = 0; for (let i = 0; i < len && i0 + i < d.length; i++) { const x = i / len; ph += TAU * f * (1 + bend * x + .03 * Math.sin(x * 19)) / sr; d[i0 + i] += Math.sin(ph) * Math.sin(Math.PI * x) ** 2 * (1 - k / n * .4); } } }), .5);
  SOUNDS.wind = sr => rmsTo(make(sr, 11, d => rush(d, sr, [[260, .5, .3, .35], [700, .6, .16, .5], [1700, .6, .05, .8]], () => 1, true), 2), .1);
  SOUNDS.rain = sr => rmsTo(make(sr, 8, d => { rush(d, sr, [[1200, .5, .16, 1.5], [2800, .5, .12, 2], [5200, .6, .05, 3]], () => 1, true); cloud(d, sr, 1400, () => rnd(8), 1100, 4200, .16, .05, true); }, 2), .1);
  const COUNT = { entry: 5, pull: 4, exit: 5, drip: 6, lock: 5, seat: 3, leap: 3, fish: 4, bird: 9 };

  async function create(ctx) {
    const sr = ctx.sampleRate, B = {}, last = {}, buf = chs => { const b = ctx.createBuffer(chs.length, chs[0].length, sr); chs.forEach((d, c) => b.copyToChannel(d, c)); return b; };
    const wait = () => new Promise(r => setTimeout(r, 0)); for (const k in COUNT) { B[k] = []; while (B[k].length < COUNT[k]) { B[k].push(buf(SOUNDS[k](sr))); await wait(); } } for (const k of ['hull', 'river', 'wind', 'rain']) { B[k] = buf(SOUNDS[k](sr)); await wait(); } // in Häppchen, damit das Bild nicht stockt
    const out = ctx.createGain(), comp = ctx.createDynamicsCompressor(); out.gain.value = .9; comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = .004; comp.release.value = .16; out.connect(comp).connect(ctx.destination);
    const loop = (b, g0) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; s.loop = true; f.type = 'lowpass'; f.frequency.value = 2500; g.gain.value = 0; s.connect(f).connect(g).connect(out); s.start(0, Math.random() * b.duration); g.gain.setTargetAtTime(g0, ctx.currentTime, .8); return { s, f, g }; };
    let hull = null, river = null, v = 0, air = null, sky = null, call = 0;
    const fade = l => { if (l) { l.g.gain.setTargetAtTime(0, ctx.currentTime, .4); l.s.stop(ctx.currentTime + 2.5); } };
    function nature(mood) { if (mood === sky) return; sky = mood; fade(air); air = null; clearTimeout(call); if (!mood) return; air = mood === 'regen' ? loop(B.rain, .17) : loop(B.wind, mood === 'nebel' ? .05 : .09); air.f.frequency.value = mood === 'regen' ? 5200 : 1500; const sing = () => { one('bird', { gain: rnd(.045, .015), pan: rnd(.9, -.9), tone: 4200 }); call = setTimeout(sing, rnd(11000, 2500)); }; if (mood !== 'regen') call = setTimeout(sing, 2500); }
    function one(kind, { gain = 1, pan = 0, at = 0, rate = 1, len = 0, tone = 0 }) {
      let i; do i = Math.floor(Math.random() * B[kind].length); while (i === last[kind] && B[kind].length > 1); last[kind] = i; // nie zweimal dieselbe Fassung hintereinander
      const t = ctx.currentTime + at, s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = B[kind][i]; s.playbackRate.value = rate * rnd(1.05, .95); g.gain.setValueAtTime(gain * rnd(1.12, .85), t); if (len) { g.gain.setValueAtTime(gain, t + len * .8); g.gain.linearRampToValueAtTime(0, t + len + .12); } p.pan.value = pan;
      let n = s; if (tone) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = tone; n = s.connect(f); } n.connect(g).connect(p).connect(out); s.start(t); if (len) s.stop(t + len + .15);
    }
    const both = fn => { const late = rnd(.022, .006), first = Math.random() < .5 ? -1 : 1; fn(first * .55, 0); fn(-first * .55, late); }; // beide Blätter, nie ganz gleichzeitig
    function flow(boost, tc, at = 0) { if (!hull) return; const t = ctx.currentTime + at, k = Math.min(1.25, v / 2.4); hull.g.gain.setTargetAtTime(.5 * k * boost, t, tc); hull.f.frequency.setTargetAtTime(700 + 3600 * k * boost, t, tc); }
    return {
      out, buffers: B,
      start() { hull ??= loop(B.hull, 0); river ??= loop(B.river, .16); if (river) river.f.frequency.value = 3800; },
      nature,
      stop() { nature(null); for (const l of [hull, river]) if (l) { l.g.gain.setTargetAtTime(0, ctx.currentTime, .15); l.s.stop(ctx.currentTime + 1); } hull = river = null; v = 0; },
      speed(x) { if (Math.abs(x - v) < .05) return; v = x; flow(1, .7); },
      // Einsatz bis Ende des Durchzugs
      catch(rate) {
        const T = 60 / Math.max(14, rate), drive = T * .36, hard = Math.min(1.15, .7 + rate / 70);
        both((pan, at) => { one('entry', { gain: .36 * hard, pan, at, tone: 1800 }); one('pull', { gain: .62 * hard, pan, at: at + .04, rate: Math.min(1.4, Math.max(.75, .62 / drive)), len: drive }); });
        one('seat', { gain: .1, at: .05, rate: Math.min(2.2, 1.2 / drive * .9), len: drive * .8 }); flow(1.3, drive * .45);
      },
      // Blätter heraus, abdrehen, abtropfen, vorrollen
      finish(rate) {
        const T = 60 / Math.max(14, rate), rec = T * .64;
        both((pan, at) => { one('exit', { gain: .36, pan, at, tone: 4500 }); one('lock', { gain: .13, pan: pan * .5, at: at + .07 }); one('drip', { gain: .5, pan, at: at + .16, len: rec * .8 }); });
        one('seat', { gain: .15, at: rec * .22, rate: Math.min(1.9, 1.5 / (rec * .72)), len: rec * .66 }); flow(.72, rec * .5, .1);
      },
      fish(near = 1, pan = 0, out = false) { one(out ? 'leap' : 'fish', { gain: (out ? .1 : .3) * near, pan, tone: out ? 2600 : 2300 }); }, // out: springt heraus, sonst taucht er ein
    };
  }
  /* Jubel am Ziel: Klatschen vieler Hände und rufende Stimmen, vom Browser im Hintergrund gerechnet. big: Treppchen */
  function cheer(rate, big) {
    const len = big ? 9 : 8, C = new OfflineAudioContext(2, Math.round(rate * len), rate), out = C.createGain(), lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; out.connect(lp).connect(C.destination);
    out.gain.setValueAtTime(0, 0); out.gain.linearRampToValueAtTime(1, .5); out.gain.setValueAtTime(1, len * .5); out.gain.linearRampToValueAtTime(0, len);
    const [L, R] = make(rate, len, d => { for (let p = 0; p < (big ? 26 : 18); p++) { const every = rnd(.27, .19), f = rnd(1900, 850), k = rnd(190, 110), a = rnd(.5, .12), B = band(rate, f, 1.3); for (let t = rnd(.5); t < len - .1; t += every * rnd(1.1, .9)) { const i0 = Math.round(t * rate), g = a * rnd(1, .6); for (let i = 0; i < rate * .03; i++) if (i0 + i < d.length) d[i0 + i] += B(Math.random() * 2 - 1) * g * Math.min(1, i / 25) * Math.exp(-i / rate * k); } } }, 2), b = C.createBuffer(2, L.length, rate); b.copyToChannel(L, 0); b.copyToChannel(R, 1); const n = C.createBufferSource(), ng = C.createGain(); ng.gain.value = .8; n.buffer = b; n.connect(ng).connect(out); n.start();
    for (let i = 0; i < (big ? 34 : 14); i++) { // eine Stimme: rauer Grundton durch zwei Vokalfilter
      const t = i < 10 ? rnd(.5) : rnd(len * .62), d = rnd(1.7, .6), high = Math.random() < .5, f = high ? rnd(420, 300) : rnd(240, 160), o = C.createOscillator(), g = C.createGain(), p = C.createStereoPanner(), v = C.createOscillator(), vg = C.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * .85, t); o.frequency.linearRampToValueAtTime(f * rnd(1.35, 1.1), t + d * .3); o.frequency.linearRampToValueAtTime(f * rnd(.95, .75), t + d); v.frequency.value = rnd(8, 5); vg.gain.value = f * .025; v.connect(vg).connect(o.frequency);
      const a = rnd(.075, .03); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .12); g.gain.setValueAtTime(a, t + d * .6); g.gain.linearRampToValueAtTime(0, t + d); p.pan.value = rnd(.9, -.9);
      for (const [F, Q, G] of pick([[[780, 5, 1], [1250, 7, .6], [2700, 8, .2]], [[560, 5, 1], [1750, 7, .5], [2600, 8, .2]], [[430, 5, 1], [820, 6, .6], [2500, 8, .1]]])) { const q = C.createBiquadFilter(), h = C.createGain(); q.type = 'bandpass'; q.frequency.value = F * (high ? 1.14 : 1); q.Q.value = Q; h.gain.value = G * 3; o.connect(q).connect(h).connect(g); } g.connect(p).connect(out); o.start(t); o.stop(t + d); v.start(t); v.stop(t + d);
    }
    return C.startRendering().then(b => { let m = 0; for (let c = 0; c < 2; c++) for (const x of b.getChannelData(c)) m = Math.max(m, Math.abs(x)); b.peak = m; return b; });
  }
  return { create, cheer };
})();
