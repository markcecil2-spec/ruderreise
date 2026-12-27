'use strict';
/* Rennruderboot (Einer) mit Ruderer. Braucht three.min.js (THREE) und figur.js (FIGUR), figurin.js (FIGURIN).
   Bug zeigt nach -z, wer rudert, schaut nach +z. Alles in Metern, y = 0 ist die Wasserlinie. */
const Boot = (() => {
  const V3 = THREE.Vector3, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, f) => a + (b - a) * f, smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const v3 = (x, y, z) => new V3(x, y, z);

  /* ---------- Daten auspacken ---------- */
  async function unpack(b64, T) {
    const b = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return new T(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  }
  let ready = null; const RAWS = {};
  const SETS = { frau: FIGURIN, mann: FIGUR }, load = () => ready ??= Promise.all(Object.entries(SETS).flatMap(([who, D]) => { RAWS[who] = {}; return Object.entries(D.mesh).map(e => [who, ...e]); }).map(async ([who, k, m]) => {
    const [p, vi, uv, ix, si, sw, ...mo] = await Promise.all([unpack(m.p, Int16Array), unpack(m.vi, Uint16Array), unpack(m.uv, Uint16Array), unpack(m.ix, Uint16Array), unpack(m.si, Uint8Array), unpack(m.sw, Uint8Array), ...m.m.map(q => unpack(q, Int16Array))]);
    RAWS[who][k] = { p, vi, uv, ix, si, sw, m: mo };
  }));
  const texCache = {};
  function texOf(who, name) {
    const key = who + name; if (texCache[key]) return texCache[key];
    const t = new THREE.Texture(), i = new Image(); i.onload = () => { t.image = i; t.needsUpdate = true; }; i.src = SETS[who].tex[name] ?? FIGUR.tex[name];
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return texCache[key] = t;
  }

  /* ---------- Figur ---------- */
  const LOOK = { figur: 'mann', alter: 1, statur: 0, muskeln: .45, haar: 'h_kurz', haarfarbe: '#4a3222', bart: 1, augen: 'augen_blau', haut: '#ffffff', trikot: '#1f5f86', streifen: '#f3efe4', hose: '#16202a', brille: 0, muetze: 0, muetzenfarbe: '#f3efe4' };

  function figure(look) {
    const who = look.figur === 'frau' ? 'frau' : 'mann', frau = who === 'frau', B = SETS[who].bones, ID = Object.fromEntries(B.map((b, i) => [b.n, i])), RAW = RAWS[who], tex = n => texOf(who, n);
    const L = { ...LOOK, ...look }; if (frau) L.bart = 0; if (L.haar !== 'keine' && !RAW[L.haar]) L.haar = frau ? 'h_zopf' : 'h_kurz'; const W = [Math.max(0, L.statur), Math.max(0, -L.statur), L.muskeln, clamp(L.alter, 0, 1) * .55]; // kräftig, schlank, muskulös, Alter
    const group = new THREE.Group(), at = q => { const o = q[0].map(v => v * .1); W.forEach((w, i) => { for (let k = 0; k < 3; k++) o[k] += q[i + 1][k] * .1 * w; }); return v3(...o); };
    const J = B.map(b => ({ h: at(b.h), t: at(b.t) })); // Grundstellung plus Differenzen je Körperform
    const bones = B.map(() => { const o = new THREE.Bone(); o.matrixAutoUpdate = false; group.add(o); return o; }), skeleton = new THREE.Skeleton(bones, B.map(() => new THREE.Matrix4()));
    const M = bones.map(b => b.matrix);

    function geometry(key, puff = 0, each) {
      const R = RAW[key], n = R.p.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) { let v = R.p[i]; for (let k = 0; k < 4; k++) if (W[k]) v += R.m[k][i] * W[k]; P[i] = v * 1e-4; }
      const a = v3(), b = v3(), c = v3();
      for (let i = 0; i < R.ix.length; i += 3) {
        const [x, y, z] = [R.vi[R.ix[i]], R.vi[R.ix[i + 1]], R.vi[R.ix[i + 2]]];
        a.fromArray(P, x * 3); b.fromArray(P, y * 3).sub(a); c.fromArray(P, z * 3).sub(a); b.cross(c);
        for (const q of [x, y, z]) { N[q * 3] += b.x; N[q * 3 + 1] += b.y; N[q * 3 + 2] += b.z; }
      }
      for (let i = 0; i < n; i++) { a.fromArray(N, i * 3).normalize().toArray(N, i * 3); }
      const armW = frau && each ? i => { let s = 0; for (let k = 0; k < 4; k++) if (/arm|wrist|finger/.test(B[R.si[i * 4 + k]].n)) s += R.sw[i * 4 + k] / 255; return s; } : null;
      const m = R.vi.length, g = new THREE.BufferGeometry(), p = new Float32Array(m * 3), nn = new Float32Array(m * 3), ex = each ? new Float32Array(m * 4) : null;
      for (let i = 0; i < m; i++) {
        const q = R.vi[i] * 3, e = each?.(P[q], P[q + 1], P[q + 2], N[q], N[q + 1], N[q + 2], armW?.(R.vi[i])), u = puff + (e ? e[4] : 0);
        for (let k = 0; k < 3; k++) { p[i * 3 + k] = P[q + k] + N[q + k] * u; nn[i * 3 + k] = N[q + k]; }
        if (e) for (let k = 0; k < 4; k++) ex[i * 4 + k] = e[k];
      }
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(R.uv, 2, true)); g.setIndex(new THREE.BufferAttribute(R.ix, 1));
      const si = new Uint8Array(m * 4), sw = new Uint8Array(m * 4); for (let i = 0; i < m; i++) for (let k = 0; k < 4; k++) { si[i * 4 + k] = R.si[R.vi[i] * 4 + k]; sw[i * 4 + k] = R.sw[R.vi[i] * 4 + k]; }
      // Gewichte sind je Punkt gespeichert, nicht je Texturecke
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
      if (ex) g.setAttribute('zone', new THREE.BufferAttribute(ex, 4));
      return g;
    }
    function skin(geo, mat) { const m = new THREE.SkinnedMesh(geo, mat); m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = true; group.add(m); return m; }

    // Kleidung: Abstand zum Stoffrand in Metern, positiv = unter Stoff; der Rand wird je Bildpunkt scharf gezogen
    const sh = J[ID['upperarm01.L']].h, el = J[ID['upperarm01.L']].t, arm = el.clone().sub(sh).normalize(), neck = J[ID.neck01].h, headTop = J[ID.head].t, hipY = J[ID['upperleg01.L']].h.y, eyeY = J[ID.head].h.y;
    let chinY = 9, chinZ = -9; { const R = RAW.koerper; const g = RAW.augen; let s = 0; for (let i = 1; i < g.p.length; i += 3) s += g.p[i]; chinY = s / (g.p.length / 3) * 1e-4; for (let i = 2; i < g.p.length; i += 3) chinZ = Math.max(chinZ, g.p[i] * 1e-4); }
    const EY = chinY, EZ = chinZ; // Augenhöhe und Augenvorderkante als Bezug fürs Gesicht
    const zone = (x, y, z, nx, ny, nz, aw) => {
      const ax = Math.abs(x), r = v3(ax, y, z).sub(sh), along = r.dot(arm);
      const collar = Math.hypot(x, z - neck.z - .012, (y - neck.y - .015) * 1.15) - .083, sleeve = (frau ? .028 : .15) - along, up = y - (hipY + .055);
      const shirt0 = Math.min(neck.y + .035 - y + (z - neck.z) * -.5, aw !== undefined ? Math.max(sleeve, (.5 - aw) * .1) : ax > sh.x - .03 + clamp(sh.y - y - .06, 0, .3) * .55 ? sleeve : 1, up), shirt = Math.min(collar, shirt0), shorts = Math.min(hipY + .07 - y, y - (hipY - (frau ? .285 : .235)), ax < .3 ? 1 : -1);
      const head = y > EY - .22 && ax < .12;
      // Bart: Kiefer, Kinn, Oberlippe; Mund bleibt frei
      const f = EY - y, mouth = Math.hypot(x / .031, (f - .0725) / .0085) - 1;
      let beard = head ? Math.min(f - (.052 + clamp(.6 - ax * 12, 0, .6) * .0 + smooth((.055 - ax) / .03) * -.0), .135 - f + (z - EZ) * .35, (z - (EZ - .1)) * .7) : -1;
      if (head) beard = Math.min(beard, mouth * .012, ax < .02 && f < .058 ? f - .054 : 1);
      const cloth = Math.max(shirt, shorts);
      return [shirt0, shorts, clamp(beard, -1, 1), Math.abs(x), clamp(cloth * .5, 0, .0045) + (beard > 0 && L.bart > 1.5 ? Math.min(beard * .4, .005) : 0)];
    };
    const bodyMat = new THREE.MeshStandardMaterial({ map: tex(['haut_jung', 'haut_mittel', 'haut_alt'][L.alter < .34 ? 0 : L.alter < 1.5 ? 1 : 2]), color: L.haut, roughness: frau ? .47 : .56 });
    const col = c => new THREE.Color(c);
    bodyMat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { cS: { value: col(L.trikot) }, cT: { value: col(L.streifen) }, cH: { value: col(L.hose) }, cB: { value: col(L.haarfarbe).multiplyScalar(.55) }, bart: { value: L.bart }, nk: { value: v3(neck.y, neck.z, EY) }, fr: { value: frau ? L.haar === 'keine' ? 1 : 2 : 0 }, ez: { value: EZ } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 zone; varying vec4 vZ; varying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ = zone; vR = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vZ; varying vec3 vR; uniform vec3 cS, cT, cH, cB; uniform float bart, fr, ez; uniform vec3 nk; float kCloth;
        float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 zz = vZ; zz.x = min(zz.x, length(vec3(vR.x, vR.z - nk.y - .012, (vR.y - nk.x - .015) * 1.15)) - .083);
        if (fr > .5 && vR.y > nk.z - .2) { // Gesicht: warmer Hautton, Wangenrot, Lippen, weicher Haaransatz
          float X = abs(vR.x), Y = vR.y - nk.z, front = smoothstep(ez - .06, ez - .03, vR.z); diffuseColor.rgb *= vec3(1.0, .955, .915);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.02, .8, .78), front * .5 * exp(-(pow((X - .043) / .017, 2.) + pow((Y + .036) / .013, 2.))));
          float lip = exp(-pow(length(vec2(X / .025, (Y - (-.0555)) / .0105)), 6.)) * front; float red = smoothstep(.06, .16, diffuseColor.r - diffuseColor.g * 1.02); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.92, .62, .64), lip * red);
          diffuseColor.rgb *= 1. - .82 * lip * smoothstep(.02, .013, X) * smoothstep(.013, .02, (ez + .0185) - vR.z);
          if (fr > 1.5) { float ln = Y - (.0535 - 4.2 * X * X), str = n3(vec3(vR.x * 2200., vR.y * 90., vR.z * 2200.)); float hr = smoothstep(-.010, .013, ln + (str - .5) * .016) * smoothstep(.012, .02, Y); diffuseColor.rgb = mix(diffuseColor.rgb, cB * (.95 + .9 * str), hr * .95); } }
        float aa = fwidth(zz.x) + 1e-5, ab = fwidth(zz.y) + 1e-5, kS = smoothstep(-aa, aa, zz.x), kH = smoothstep(-ab, ab, zz.y);
        float bz = smoothstep(-.004, .012, zz.z + (n3(vR * 420.) - .5) * .012);
        if (bart > .5) { float hair = n3(vec3(vR.x * 2600., vR.y * 700., vR.z * 2600.)), d = bart < 1.5 ? .38 + .25 * hair : .82 + .18 * hair; diffuseColor.rgb = mix(diffuseColor.rgb, cB * (.6 + .9 * hair), bz * d); }
        float weave = .93 + .07 * n3(vR * 900.) + .05 * n3(vec3(vR.xz * 26., vR.y * 9.)) ;
        vec3 shirt = cS; float st = smoothstep(.004, .0, abs(vR.y - .405 - .1 * abs(vR.x)) - .022) ; shirt = mix(shirt, cT, st);
        shirt = mix(shirt, cT, smoothstep(.001, 0., abs(zz.x - .006) - .005) * step(.3, vR.y));
        vec3 pants = mix(cH, cT, smoothstep(.001, 0., abs(zz.y - .006) - .003));
        diffuseColor.rgb = mix(diffuseColor.rgb, pants * weave, kH); diffuseColor.rgb = mix(diffuseColor.rgb, shirt * weave, kS);
        float ed = min(abs(zz.x), 9.); diffuseColor.rgb *= 1. - .35 * (1. - kS) * (1. - kH) * smoothstep(.012, 0., min(abs(zz.x), abs(zz.y)));
        kCloth = max(kS, kH);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .82, kCloth);');
    };
    skin(geometry('koerper', 0, zone), bodyMat);
    skin(geometry('schuhe'), new THREE.MeshStandardMaterial({ map: tex('schuhe'), roughness: .7 }));
    skin(geometry('augen'), new THREE.MeshStandardMaterial({ map: tex(L.augen), roughness: .08, transparent: true, alphaTest: .02 }));
    skin(geometry('brauen', .0008), new THREE.MeshStandardMaterial({ map: tex('brauen'), color: col(L.haarfarbe).multiplyScalar(frau ? 2.1 : 1.2), transparent: true, opacity: frau ? .8 : 1, alphaTest: .1, roughness: .9, side: 2 })).castShadow = false;
    skin(geometry('wimpern'), new THREE.MeshStandardMaterial({ map: tex('wimpern'), transparent: true, alphaTest: .2, roughness: .9, side: 2 })).castShadow = false;
    const sway = { value: v3() };
    if (L.haar !== 'keine' && RAW[L.haar]) {
      const hm = new THREE.MeshStandardMaterial({ map: tex(L.haar), color: 0xffffff, alphaTest: .42, roughness: .62, side: 2 }), hc = { value: col(L.haarfarbe) }; // Zopf und Haarspitzen schwingen nach
      hm.onBeforeCompile = s => { s.uniforms.hc = hc; s.uniforms.sw = sway; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 sw;').replace('#include <skinning_vertex>', `#include <skinning_vertex>\n{ float k = clamp((${(eyeY + .05).toFixed(3)} - position.y) * 4.5, 0., 1.) * smoothstep(${(neck.z + .02).toFixed(3)}, ${(neck.z - .07).toFixed(3)}, position.z); transformed += sw * k * k; }`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 hc;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat hl = pow(dot(diffuseColor.rgb, vec3(.3, .5, .2)), .6); diffuseColor.rgb = hc * (.35 + 2.6 * hl);'); };
      skin(geometry(L.haar, L.muetze ? -.011 : 0), hm);
    }
    group.userData.sway = sway;
    // Brille und Kappe hängen starr am Kopf
    const headBone = new THREE.Group(); headBone.matrixAutoUpdate = false; group.add(headBone);
    const std = (c, r = .5, m = 0, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
    if (L.brille) {
      const f = std(L.brille > 1 ? 0x111417 : 0x22262a, .3, .2), lens = L.brille > 1 ? std(0x101820, .08, .3) : std(0xdfeef2, .05, 0, { transparent: true, opacity: .18 });
      for (const s of [-1, 1]) {
        const shape = new THREE.Shape(); shape.absellipse(0, 0, .0235, .0175, 0, 6.3); const q = new THREE.Mesh(new THREE.TorusGeometry(.0225, .0016, 8, 32).scale(1.06, .8, 1), f); q.position.set(s * .0325, EY - .002, EZ + .016); q.rotation.y = s * .14; headBone.add(q);
        const l = new THREE.Mesh(new THREE.ShapeGeometry(shape, 20).scale(1, .98, 1), lens); l.position.copy(q.position); l.rotation.copy(q.rotation); headBone.add(l);
        const a = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(s * .056, EY + .002, EZ + .012), v3(s * .074, EY + .003, EZ - .03), v3(s * .077, EY, EZ - .085), v3(s * .074, EY - .018, EZ - .1)]), 16, .0014, 6), f); headBone.add(a);
      }
      const n = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(-.0095, EY, EZ + .018), v3(0, EY + .004, EZ + .0205), v3(.0095, EY, EZ + .018)]), 8, .0014, 6), f); headBone.add(n);
    }
    if (L.muetze) {
      // Sportkappe: sechs genähte Stoffbahnen, weiche Falten, Bündchen, gebogener Schirm mit Steppnähten
      const cy = EY + .021, cz = EZ - .09, stoff = document.createElement('canvas'); stoff.width = stoff.height = 256; { const c = stoff.getContext('2d'); c.fillStyle = '#e9e9e9'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 256; i += 4) for (let j = 0; j < 256; j += 4) { const v = 205 + ((i + j) / 4 % 3) * 17 + Math.random() * 14; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(i, j, 4, 3); } }
      const tx = new THREE.CanvasTexture(stoff); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(7, 3); tx.colorSpace = THREE.SRGBColorSpace; const cm = new THREE.MeshStandardMaterial({ color: L.muetzenfarbe, map: tx, bumpMap: tx, bumpScale: .4, roughness: .96, side: 2, vertexColors: true });
      const paint = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.fill(f(i), i * 3, i * 3 + 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return g; };
      const nu = 96, nv = 30, g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, shade = [], rand = (a, v) => { const f = Math.cos(a), hoch = .006 * Math.max(0, f) ** 2; return [Math.sin(a) * (.0855 + .0055 * Math.max(0, -f + .4)), v, Math.cos(a) * .1035 * (f > 0 ? .985 : 1.17), hoch]; };
      for (let i = 0; i < p.count; i++) { const a = (p.getX(i) + .5) * Math.PI * 2, v = .5 - p.getY(i), e = Math.min(1, v / .86), r = Math.sin(e * Math.PI / 2) ** .8, seam = Math.abs(((a + Math.PI / 6) / (Math.PI / 3) % 1 + 1) % 1 - .5) < .03 && e < .99 ? 1 : 0, falte = (Math.sin(a * 5 + e * 4) * Math.sin(e * 9 + a * 2) * .0016 + Math.sin(a * 11 + e * 13) * .0006) * Math.sin(e * Math.PI) * (1 - .6 * Math.max(0, Math.cos(a))), q = rand(a, 0), band = v > .86;
        const k = r * (1 + (falte - seam * .0011) / .09), y = band ? -(v - .86) / .14 * .021 : .083 * Math.cos(e * Math.PI / 2) ** .82 + q[3] * Math.sin(e * Math.PI) + falte * .5; p.setXYZ(i, q[0] * (band ? 1 - (v - .86) * .06 : k), y, q[2] * (band ? 1 - (v - .86) * .06 : k)); shade.push(seam ? .72 : v > .84 && v < .885 ? .7 : v > .97 ? .8 : 1 + falte * 45); }
      const cap = new THREE.Mesh(paint(g, i => shade[i]), cm); cap.position.set(0, cy, cz); cap.rotation.x = -.05; headBone.add(cap);
      const brim = (dy, dark) => { const w = new THREE.PlaneGeometry(1, 1, 36, 14), q = w.attributes.position, s = []; for (let i = 0; i < q.count; i++) { const t = q.getX(i) * 2, k = q.getY(i) + .5, a = t * 1.02, reach = .069 * (1 - t ** 4 * .92) ** .5, x0 = Math.sin(a) * .0855, z0 = Math.cos(a) * .1025; q.setXYZ(i, x0 * (1 - .05 * k), -.014 - .012 * k - .024 * t * t * (.45 + .55 * k) + dy * (k > .97 ? .3 : 1), z0 + k * reach); s.push((k * 7 % 1 < .13 ? .82 : 1) * dark * (k > .93 ? .86 : 1)); } return paint(w, i => s[i]); };
      for (const [dy, dark] of [[.0016, 1], [-.0016, .55]]) { const o = new THREE.Mesh(brim(dy, dark), cm); o.position.copy(cap.position); o.rotation.copy(cap.rotation); headBone.add(o); }
      const k = new THREE.Mesh(paint(new THREE.SphereGeometry(.0058, 14, 8).scale(1, .5, 1), () => .9), cm); k.position.set(0, cy + .0835, cz + .004); headBone.add(k);
      headBone.traverse(o => { if (o.isMesh) o.castShadow = true; });
    }

    /* ---------- Skelett bewegen ---------- */
    const q = new THREE.Quaternion(), X = v3(1, 0, 0), tmp = v3(), m1 = new THREE.Matrix4(), bA = new THREE.Matrix4(), bB = new THREE.Matrix4();
    const place = (i, quat, pos) => { M[i].makeRotationFromQuaternion(quat); tmp.copy(J[i].h).applyMatrix4(M[i]); M[i].setPosition(pos.x - tmp.x, pos.y - tmp.y, pos.z - tmp.z); }; // Gelenk i an Stelle pos, gedreht um quat
    const basis = (m, d, n) => { const a = d.clone().normalize(), c = a.clone().cross(n).normalize(), b = c.clone().cross(a); return m.makeBasis(a, b, c); };
    const turn = (d0, n0, d1, n1) => { basis(bA, d0, n0); basis(bB, d1, n1); return new THREE.Quaternion().setFromRotationMatrix(bB.multiply(bA.transpose())); };
    function limb(a, b, up, lo, S, E, pole, n0) { // zwei Knochen von S nach E, Knick Richtung pole
      const l1 = J[up].h.distanceTo(J[lo].h), l2 = b, d = E.clone().sub(S), D = clamp(d.length(), Math.abs(l1 - l2) + .02, (l1 + l2) * .9985); d.normalize();
      const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), c = (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), K = S.clone().addScaledVector(d, l1 * c).addScaledVector(p, l1 * Math.sqrt(Math.max(0, 1 - c * c))), End = S.clone().addScaledVector(d, D);
      const n = d.clone().cross(p).negate(), u = K.clone().sub(S), l = End.clone().sub(K), u0 = J[lo].h.clone().sub(J[up].h), l0 = a.clone().sub(J[lo].h);
      place(up, turn(u0, n0, u, n), S); const Q = turn(l0, n0, l, n); place(lo, Q, K); return { K, End, Q, l };
    }
    const spine = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'].map(n => ID[n]), SIDE = ['L', 'R'].map((s, k) => {
      const id = n => ID[n + '.' + s], w = J[id('wrist')].h, k0 = J[id('finger5-1')].h.clone().sub(J[id('finger2-1')].h), f0 = J[id('finger3-1')].h.clone().sub(w), arm0 = J[id('lowerarm01')].h.clone().sub(J[id('upperarm01')].h), low0 = w.clone().sub(J[id('lowerarm01')].h);
      return { s: k ? -1 : 1, id, w, k0, f0, an: arm0.clone().cross(low0).normalize(), la: J[id('lowerarm01')].h.distanceTo(w), ll: J[id('lowerleg01')].h.distanceTo(J[id('foot')].h), ankle: J[id('foot')].h, fingers: [1, 2, 3, 4, 5].map(f => [1, 2, 3].map(j => id('finger' + f + '-' + j))) };
    });
    const LID = ['L', 'R'].map(s => [ID['orbicularis03.' + s], ID['orbicularis04.' + s]]), face = { l: 0, r: 0, jaw: 0, turn: 0, nod: 0 }; // Lider 0 offen, 1 zu
    const hinge = (i, a) => { if (i === undefined) return; q.setFromAxisAngle(X, a); m1.makeRotationFromQuaternion(q); tmp.copy(J[i].h).applyMatrix4(m1); m1.setPosition(J[i].h.x - tmp.x, J[i].h.y - tmp.y, J[i].h.z - tmp.z); M[i].multiplyMatrices(M[ID.head], m1); };
    const ext = [0, 0]; // Streckung der Arme, 1 = ganz lang
    const carry = (i, by) => M[i].copy(M[by]);
    const tmp2 = new THREE.Vector3();
    function pose(o) { // o: Hüfte (hip), Neigung lean, Rundung curl, Griffe hands[2], Griffrichtung axes[2], Füße feet[2], Fußwinkel foot, Kopf look, Schulter reach
      const root = ID.root, hipMid = J[ID['upperleg01.L']].h.clone().setX(0);
      q.setFromAxisAngle(X, o.lean * .62); M[root].makeRotationFromQuaternion(q); tmp.copy(hipMid).applyMatrix4(M[root]); M[root].setPosition(o.hip.x - tmp.x, o.hip.y - tmp.y, o.hip.z - tmp.z);
      let par = root, ang = o.lean * .62;
      spine.forEach((i, k) => { ang += o.lean * .076 + o.curl * [.24, .26, .22, .16, .12][k]; const p = J[i].h.clone().applyMatrix4(M[par]); place(i, q.setFromAxisAngle(X, ang), p); par = i; });
      const chest = par, nk = ID.neck01, hd = ID.head;
      place(nk, q.setFromAxisAngle(X, mix(ang, o.look, .55)), J[nk].h.clone().applyMatrix4(M[chest])); place(hd, new THREE.Quaternion().setFromEuler(new THREE.Euler(o.look + face.nod, face.turn, 0, 'YXZ')), J[hd].h.clone().applyMatrix4(M[nk]));
      LID.forEach(([a, b], k) => { const c = k ? face.r : face.l; hinge(a, c * UP); hinge(b, -c * LOW); }); hinge(ID.jaw, face.jaw);
      headBone.matrix.copy(M[hd]); headBone.matrixWorldNeedsUpdate = true;
      for (const [k, S] of SIDE.entries()) {
        const { s, id } = S, cl = id('clavicle'), so = id('shoulder01'), ua = id('upperarm01'), lo = id('lowerarm01'), l2 = id('lowerarm02'), wr = id('wrist');
        const cq = new THREE.Quaternion().setFromAxisAngle(X, ang).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -s * o.reach * .42, s * -.06)));
        place(cl, cq, J[cl].h.clone().applyMatrix4(M[chest])); place(so, cq, J[so].h.clone().applyMatrix4(M[cl]));
        const sp = J[ua].h.clone().applyMatrix4(M[so]), ax = o.axes[k], hold = o.hands[k];
        const f = v3(-s * .12, .02 + o.wrist * .5, 1); if (o.raise && !k) f.lerp(tmp2.set(0, 1, .12), o.raise); f.addScaledVector(ax, -f.dot(ax)).normalize(); const back = f.clone().cross(ax).multiplyScalar(s).normalize(); // Handrücken
        const wt = hold.clone().addScaledVector(f, -.078).addScaledVector(back, .03);
        ext[k] = sp.distanceTo(wt) / (J[lo].h.distanceTo(J[ua].h) + S.la);
        const pole = v3(s * o.elbow, -1, -.35), r = limb(S.w, S.la, ua, lo, sp, wt, pole, S.an);
        const hq = turn(S.f0, S.k0, f, ax), hq2 = r.Q.clone().slerp(hq, .5);
        // Unterarm: nur die Drehung um die eigene Achse halb mitnehmen
        const tw = hq.clone().multiply(r.Q.clone().invert()), d = r.l.clone().normalize(), t = 2 * Math.atan2(tw.x * d.x + tw.y * d.y + tw.z * d.z, tw.w); place(l2, new THREE.Quaternion().setFromAxisAngle(d, clamp(Math.atan2(Math.sin(t), Math.cos(t)), -1.6, 1.6) * .5).multiply(r.Q), J[l2].h.clone().applyMatrix4(M[lo]));
        place(wr, hq, r.End);
        const kax = S.k0.clone().addScaledVector(S.f0, -S.k0.dot(S.f0) / S.f0.lengthSq()).normalize().multiplyScalar(s);
        S.fingers.forEach((F, fi) => { let p = wr; F.forEach((i, j) => {
          const a = fi ? [.62, 1.0, .75][j] : [.18, .25, .5][j]; q.setFromAxisAngle(kax, a * o.grip);
          m1.makeRotationFromQuaternion(q); tmp.copy(J[i].h).applyMatrix4(m1); m1.setPosition(J[i].h.x - tmp.x, J[i].h.y - tmp.y, J[i].h.z - tmp.z); M[i].multiplyMatrices(M[p], m1); p = i; }); });
        const ul = id('upperleg01'), ll = id('lowerleg01'), ft = id('foot'), hp = J[ul].h.clone().applyMatrix4(M[root]);
        const g = limb(S.ankle, S.ll, ul, ll, hp, o.feet[k], v3(s * o.knee, 1, .25), v3(1, 0, 0)); place(ft, q.setFromAxisAngle(X, -o.foot), g.End);
      }
    }
    return { group, pose, ext, J, ID, M, face };
  }

  /* ---------- Boot ---------- */
  let plankT = null;
  function plank() { // lackiertes Zedernholz mit Mittelleiste, u quer, v längs
    if (plankT) return plankT; const c = document.createElement('canvas'); c.width = 256; c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#ab7a3c'; g.fillRect(0, 0, 256, 1024);
    for (let i = 0; i < 520; i++) { const x = Math.random() * 256, d = Math.random(), w = .5 + Math.random() * 2.2; g.strokeStyle = d < .6 ? `rgba(92,48,20,${.08 + Math.random() * .2})` : `rgba(226,166,104,${.08 + Math.random() * .2})`; g.lineWidth = w; const p = Math.floor(Math.random() * 3) + 1, a = Math.random() * 5; for (const o of [0, 256, -256]) { g.beginPath(); for (let y = 0; y <= 1024; y += 32) g.lineTo(x + o + Math.sin(y / 1024 * 6.2832 * p + i) * a, y); g.stroke(); } }
    g.fillStyle = '#5b2f17'; g.fillRect(121, 0, 14, 1024); g.fillStyle = '#e6c792'; g.fillRect(118, 0, 3, 1024); g.fillRect(135, 0, 3, 1024); g.fillStyle = '#5b2f17'; g.fillRect(0, 0, 9, 1024); g.fillRect(247, 0, 9, 1024);
    plankT = new THREE.CanvasTexture(c); plankT.wrapT = THREE.RepeatWrapping; plankT.repeat.set(1, .5); plankT.colorSpace = THREE.SRGBColorSpace; plankT.anisotropy = 16; return plankT;
  }
  function shell(colors) {
    const root = new THREE.Group(), std = (c, r = .5, m = 0, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
    const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; root.add(o); return o; };
    const paint = new THREE.MeshPhysicalMaterial({ color: colors.hull, roughness: .22, clearcoat: 1, clearcoatRoughness: .06, side: 2 }), band = std(colors.band, .3), deckM = new THREE.MeshPhysicalMaterial({ map: plank(), roughness: .34, clearcoat: .8, clearcoatRoughness: .12, side: 2 }), carbon = std(0x15181a, .35, .3, { side: 2 }), alu = std(0xc9cfd2, .28, .9), black = std(0x141618, .6), wood = std(0x8a5a30, .5);
    const Lh = 4.1, beam = z => { const t = Math.abs(z) / Lh; return .145 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.15)), .82) + .004; }, sheer = z => .165 - .055 * Math.pow(Math.max(0, -z / Lh), 3) - .085 * Math.pow(Math.max(0, z / Lh), 2.4) + (z > -.85 && z < 1.25 ? -.018 * smooth(Math.min(z + .85, 1.25 - z) / .25) : 0), keel = z => -.115 + .15 * Math.pow(Math.abs(z) / Lh, 5);
    const loft = (n, m, f, z0 = -Lh, z1 = Lh) => { // Flächen aus Querschnitten: f(z, t) mit t 0..1
      const P = [], U = [], I = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const z = mix(z0, z1, i / n), p = f(z, j / m); P.push(p[0], p[1], z); U.push(j / m, z); }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; I.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
    };
    const sec = (z, t, w = 1) => { const a = t * Math.PI, c = Math.cos(a), s = Math.sin(a), b = beam(z) * w, y0 = keel(z), y1 = sheer(z); return [b * Math.sign(c) * Math.pow(Math.abs(c), .62), y1 + (y0 - y1) * Math.pow(s, .8)]; };
    add(loft(90, 28, (z, t) => sec(z, t)), paint);
    add(loft(90, 1, (z, t) => { const y = sheer(z) - .012 - t * .02, k = 1.012; return [beam(z) * k * .995, y]; }), band); add(loft(90, 1, (z, t) => [-beam(z) * 1.007, sheer(z) - .012 - t * .02]), band);
    const crown = (z, t, h) => { const b = beam(z) * .995, x = mix(-b, b, t); return [x, sheer(z) + h * (1 - (x / b) ** 2)]; };
    add(loft(40, 10, (z, t) => crown(z, t, .022 * smooth((-.75 - z) / -.5 * -1 + 1)), -Lh, -.78), deckM); add(loft(34, 10, (z, t) => crown(z, t, .012), 1.2, Lh), deckM);
    add(loft(20, 12, (z, t) => { const a = t * Math.PI, b = beam(z) * .93; return [b * Math.cos(a), .115 - .1 * Math.pow(Math.sin(a), .5) * .75]; }, -.8, 1.22), std(0x4a4e50, .62, 0, { side: 2 })); // Innenraum
    for (const s of [-1, 1]) { // Süllrand
      const c = new THREE.CatmullRomCurve3([v3(0, sheer(-1.05) + .055, -1.08), v3(s * .075, sheer(-.8) + .05, -.86), v3(s * .118, sheer(-.4) + .035, -.45), v3(s * .124, sheer(.3) + .03, .3), v3(s * .1, sheer(1.1) + .026, 1.12), v3(0, sheer(1.2) + .022, 1.22)]); add(new THREE.TubeGeometry(c, 40, .0065, 6), carbon);
      { const P = [], I = [], n = 40; for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n); P.push(p.x, p.y, p.z, s * Math.min(Math.abs(p.x) * 1.05 + .012, beam(p.z) * .99), sheer(p.z) - .004, p.z); if (i < n) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); add(g, std(colors.hull, .3, 0, { side: 2 })); } // Spritzrand
      add(new THREE.BoxGeometry(.014, .012, .86), alu, s * .085, .118, -.06); // Rollschienen
    }
    add(new THREE.SphereGeometry(.024, 16, 12), std(0xffffff, .5), 0, sheer(-Lh) - .012, -Lh - .012); // Bugball
    const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(.12, 0); fin.lineTo(.1, -.12); fin.lineTo(.05, -.12); const fm = add(new THREE.ExtrudeGeometry(fin, { depth: .004, bevelEnabled: false }), black, .002, keel(2.3) + .005, 2.3); fm.rotation.y = -Math.PI / 2;
    { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#' + new THREE.Color(colors.band).getHexString(); g.font = 'italic 700 74px Georgia, serif'; g.textAlign = 'center'; g.fillText(colors.name || 'Neckar', 256, 70); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = std(0xffffff, .3, 0, { map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
      for (const s of [-1, 1]) { const P = [], U = [], I = []; for (let i = 0; i <= 12; i++) { const z = -2.75 + i / 12 * .62; for (const v of [.1, .27]) { const p = sec(z, v / 1); P.push(s * (p[0] * 1.03 + .009), p[1] - .003, z); U.push(s > 0 ? 1 - i / 12 : i / 12, v < .2 ? 1 : 0); } if (i < 12) { const a = i * 2; s > 0 ? I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); q.setIndex(I); q.computeVertexNormals(); m.side = 2; add(q, m).castShadow = false; } }
    // Stemmbrett
    const st = add(new THREE.BoxGeometry(.24, .3, .012), carbon, 0, .135, .655); st.rotation.x = .82;
    add(new THREE.CylinderGeometry(.007, .007, .27, 8).rotateZ(Math.PI / 2), alu, 0, .06, .6);
    // Rollsitz
    const seat = new THREE.Group(); root.add(seat);
    { const g = new THREE.BoxGeometry(.29, .022, .22, 24, 2, 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i); const dip = -.012 * Math.exp(-(((Math.abs(x) - .06) / .04) ** 2 + ((z + .01) / .05) ** 2)); const r = Math.max(0, Math.hypot(x / .145, z / .11) ** 6 - .7); p.setY(i, y + (y > 0 ? dip + .01 * (Math.abs(x) / .145) ** 2 : 0)); p.setX(i, x * (1 - .06 * Math.min(1, r) - .12 * Math.max(0, z / .11) ** 2)); } g.computeVertexNormals(); const m = new THREE.Mesh(g, wood); m.position.y = .163; m.castShadow = true; seat.add(m);
      for (const x of [-1, 1]) for (const z of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .012, 16).rotateZ(Math.PI / 2), black); w.position.set(x * .085, .14, z * .075); seat.add(w); } const a = new THREE.Mesh(new THREE.BoxGeometry(.2, .008, .17), alu); a.position.y = .148; seat.add(a); }
    // Ausleger als Tragflügel, Dollen
    const PIN = [1, -1].map(s => v3(s * .79, .325, .2));
    { const C = new THREE.CatmullRomCurve3([v3(-.79, .285, .2), v3(-.62, .275, .1), v3(-.3, .225, -.02), v3(-.1, .2, -.05), v3(.1, .2, -.05), v3(.3, .225, -.02), v3(.62, .275, .1), v3(.79, .285, .2)]), g = new THREE.TubeGeometry(C, 60, .024, 14), p = g.attributes.position, u = v3(); for (let i = 0; i < p.count; i++) { const c = C.getPointAt(clamp(Math.floor(i / 15) / 60, 0, 1), u); p.setY(i, c.y + (p.getY(i) - c.y) * .38); p.setZ(i, c.z + (p.getZ(i) - c.z) * 1.5); } g.computeVertexNormals(); add(g, carbon);
      for (const s of [-1, 1]) { const c = new THREE.CatmullRomCurve3([v3(s * .78, .29, .22), v3(s * .5, .245, .42), v3(s * .13, .17, .62)]); add(new THREE.TubeGeometry(c, 20, .0095, 8), alu); } }
    const oars = PIN.map((pin, k) => {
      const s = k ? -1 : 1; add(new THREE.CylinderGeometry(.0065, .0065, .13, 12), alu, pin.x, pin.y + .01, pin.z); add(new THREE.CylinderGeometry(.013, .013, .02, 12), black, pin.x, pin.y - .035, pin.z);
      const lock = new THREE.Group(); lock.position.copy(pin); root.add(lock); const lm = std(0x20262b, .45); // Dolle
      for (const [w, h, d, x, y, z] of [[.05, .012, .075, 0, -.03, 0], [.05, .075, .014, 0, .004, -.034], [.05, .062, .012, 0, -.002, .034], [.035, .009, .08, 0, .042, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lm); m.position.set(x + s * .012, y, z); m.castShadow = true; lock.add(m); }
      // Skull: x zeigt nach außen, Drehpunkt an der Dolle
      const oar = new THREE.Group(), roll = new THREE.Group(); root.add(oar); oar.add(roll); oar.position.copy(pin);
      const part = (g, m, x = 0) => { const o = new THREE.Mesh(g, m); o.position.x = x; o.castShadow = true; roll.add(o); return o; }, rod = (a, b, l) => new THREE.CylinderGeometry(a, b, l, 14).rotateZ(-Math.PI / 2);
      part(rod(.0165, .0185, 2.42), carbon, .345); part(rod(.0175, .0175, .15), std(colors.grip, .85), -.795); part(rod(.0225, .0225, .2), std(0x2c3338, .5), -.02); part(rod(.036, .036, .014), std(0x2c3338, .5), -.045);
      const n = 26, mm = 8, P = [], I = [], C = [], c0 = new THREE.Color(colors.blade), c1 = new THREE.Color(colors.tip); // Big Blade, leicht gewölbt
      for (let i = 0; i <= n; i++) for (let j = 0; j <= mm; j++) { const t = i / n, v = j / mm, up = mix(.018, .092, smooth(t * 2.2)) * (t > .93 ? 1 - (t - .93) * 1.6 : 1), dn = mix(.018, .128, smooth(t * 1.7)) * (t > .93 ? 1 - (t - .93) * 1.2 : 1); P.push(1.55 + t * .47, mix(-dn, up, v), .035 * Math.sin(t * 2.4) - .02 * (1 - (2 * v - 1) ** 2) * smooth(t * 2)); const c = t > .62 && t < .74 ? c1 : c0; C.push(c.r, c.g, c.b); }
      for (let i = 0; i < n; i++) for (let j = 0; j < mm; j++) { const a = i * (mm + 1) + j; I.push(a, a + 1, a + mm + 1, a + 1, a + mm + 2, a + mm + 1); }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); bg.setIndex(I); bg.computeVertexNormals(); part(bg, std(0xffffff, .28, 0, { vertexColors: true, side: 2 }));
      return { s, pin, oar, roll, lock, tip: v3(), dir: v3() };
    });
    return { root, seat, oars };
  }

  /* f 0..1: bis DRIVE Durchzug, danach Vorrollen */
  const DRIVE = .36, NYAW = 72, yaws = {};
  const UP = .62, LOW = .12, bump = (t, a, h, b) => t < 0 ? 0 : t < a ? smooth(t / a) : t < a + h ? 1 : 1 - smooth((t - a - h) / b);
  function make(colors, look) {
    const S = shell(colors), F = figure(look); S.root.add(F.group);
    const HIPY = .262, C = { hip: v3(), hands: [v3(), v3()], axes: [v3(), v3()], feet: [v3(.095, .155, .545), v3(-.095, .155, .545)] }, m = new THREE.Matrix4(), up = v3(), z = v3();
    let want = 0, cheer = 0, cheerT = 0;
    let long = null; // Ruderwinkel, bei dem die Arme gerade lang sind, je Phase
    const yawAt = f => { const x = (f % 1 + 1) % 1 * NYAW, i = Math.floor(x); return mix(long[i % NYAW], long[(i + 1) % NYAW], x - i); };
    function pose(f, fixed) {
      const drive = f < DRIVE, t = drive ? f / DRIVE : (f - DRIVE) / (1 - DRIVE);
      let legs, body, arms; // 0 = Auslage, 1 = Endzug
      if (drive) { legs = smooth(t / .72); body = smooth((t - .28) / .6); arms = smooth((t - .56) / .44); }
      else { arms = 1 - smooth(t / .26); body = 1 - smooth((t - .1) / .34); legs = 1 - smooth((t - .34) / .66); }
      const hipZ = mix(.17, -.335, legs), yaw = fixed ?? mix(yawAt(f), -.72, arms);
      const inW = drive ? smooth(t / .07) * (1 - smooth((t - .93) / .07)) : 0, lift = mix(-.055 - (drive ? 0 : .035 * Math.sin(Math.PI * t)), -.212, inW), feather = drive ? 0 : smooth(t / .1) * (1 - smooth((t - .72) / .2));
      for (const [k, o] of S.oars.entries()) {
        const l = lift + (k ? -.012 : .014) * (1 - Math.abs(yaw) * .5); o.dir.set(o.s * Math.cos(yaw) * Math.cos(l), Math.sin(l), -Math.sin(yaw) * Math.cos(l)); // die linke Hand läuft über der rechten
        z.crossVectors(o.dir, up.set(0, 1, 0)).normalize(); up.crossVectors(z, o.dir).normalize(); o.oar.quaternion.setFromRotationMatrix(m.makeBasis(o.dir, up, z)); o.oar.position.copy(o.pin); o.roll.rotation.x = -o.s * feather * 1.5; o.roll.scale.z = o.s;
        o.lock.rotation.y = Math.atan2(-o.dir.z * o.s, o.dir.x * o.s) ; o.tip.copy(o.pin).addScaledVector(o.dir, 1.82);
        C.hands[k].copy(o.pin).addScaledVector(o.dir, -.79); C.axes[k].copy(o.dir);
      }
      S.seat.position.z = hipZ - .02; C.hip.set(0, HIPY, hipZ); const ch = fixed === undefined ? cheer : 0;
      if (ch) { C.hands[0].lerp(z.set(S.oars[0].s * .3, 1.24 + .07 * Math.sin(cheerT * 8), hipZ - .02), ch); C.axes[0].lerp(z.set(S.oars[0].s, 0, 0), ch).normalize(); } // Jubel: eine Faust in die Luft
      F.pose({ ...C, lean: mix(.56, -.42, body), curl: mix(.13, .1, body), look: mix(.06, -.02, body) - .1 * ch, raise: ch, turn: 0, reach: mix(.75, -.5, arms), wrist: drive ? 0 : .5 * feather, elbow: mix(.5, .75, arms), grip: 1, foot: mix(.78, .72, legs), knee: .16 });
      F.group.userData.sway?.value.set(.012 * Math.sin(f * 6.28 * 2 + 1), .01 * Math.cos(f * 6.28) - .16 * Math.max(0, mix(.56, -.42, body)), .035 * Math.sin(f * 6.28 + .9));
      return drive;
    }
    const key = [look.figur, look.statur, look.alter, look.muskeln].join();
    long = yaws[key] ??= Array.from({ length: NYAW }, (_, i) => { let lo = -.8, hi = 1.16; for (let n = 0; n < 11; n++) { const y = (lo + hi) / 2; pose(i / NYAW, y); (F.ext[0] + F.ext[1]) / 2 < .985 ? lo = y : hi = y; } return (lo + hi) / 2; });
    // Gesicht: ruhiges Blinzeln
    let blink = 1 + Math.random() * 3;
    function live(dt) { cheerT += dt; cheer += clamp(want - cheer, -dt * 1.6, dt * 1.6); if ((blink -= dt) < -.3) blink = 2.2 + Math.random() * 3.8; F.face.l = F.face.r = bump(-blink, .07, .04, .13); }
    pose(.6);
    return { live, set cheer(on) { want = on ? 1 : 0; }, root: S.root, yaws: long, pose, oars: S.oars, figure: F, dispose() { S.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } };
  }
  return { load, make, LOOK, DRIVE };
})();
