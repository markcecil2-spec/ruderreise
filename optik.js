'use strict';
/* Bildaufbau: die Szene wird erst in ein HDR-Bild mit 4-facher Kantenglättung gerechnet, danach kommen
   Umgebungsschatten (aus der Tiefe), sanftes Leuchten, Lichtstrahlen, Farbstimmung und Nachschärfung.
   Optik.create(renderer) -> { target, size(w, h), finish(camera, opts) } */
const Optik = (() => {
  const VS = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  function create(renderer) {
    const HF = { type: THREE.HalfFloatType, depthBuffer: false }, RT = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { ...HF, ...o });
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); target.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const ao = RT({ type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), aoB = RT({ type: THREE.UnsignedByteType }), rays = RT(), B = [0, 1, 2, 3, 4].map(() => RT()), C = [0, 1, 2, 3].map(() => RT());
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(); quad.frustumCulled = false; scene.add(quad);
    const mat = (uniforms, fs) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: 'varying vec2 u;\n' + fs, depthTest: false, depthWrite: false, toneMapped: false });
    const T = () => ({ value: null }), V = () => ({ value: new THREE.Vector2() });
    const LIN = 'uniform sampler2D tZ; uniform vec2 nf; float lin(vec2 p) { float z = texture2D(tZ, p).x; return nf.x * nf.y / (nf.y - z * (nf.y - nf.x)); }\n';
    // Umgebungsschatten: Spirale um jeden Punkt in zwei Weiten, 1/2 Auflösung
    const mAO = mat({ tZ: { value: target.depthTexture }, nf: V(), px: V(), tan2: V() }, LIN + `uniform vec2 px, tan2;
      vec3 at(vec2 p) { float z = lin(p); return vec3((p * 2. - 1.) * tan2 * z, z); }
      void main() { vec3 P = at(u); if (P.z > 420.) { gl_FragColor = vec4(1.); return; }
        vec3 r = at(u + vec2(px.x, 0.)) - P, l = P - at(u - vec2(px.x, 0.)), o = at(u + vec2(0., px.y)) - P, d = P - at(u - vec2(0., px.y)); vec3 X = abs(r.z) < abs(l.z) ? r : l, Y = abs(o.z) < abs(d.z) ? o : d; vec3 N = normalize(cross(Y, X)); if (N.z > 0.) N = -N;
        float ph = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, occ = 0., R = mix(.55, 3.2, smoothstep(6., 90., P.z));
        for (int i = 0; i < 14; i++) { float f = (float(i) + .5) / 14., a = ph + float(i) * 2.39996, s = R * (.12 + f * 1.4); vec2 q = vec2(cos(a), sin(a)) * min(s / P.z / tan2 * .5, vec2(.09)); vec3 v = at(u + q) - P; float D = length(v) + 1e-4; occ += max(0., dot(v / D, N) - .12 - .0012 * P.z / D) * (1. - smoothstep(s * .8, s * 2.4, D)); }
        gl_FragColor = vec4(vec3(clamp(1. - occ / 14. * 2.1, 0., 1.)), 1.); }`);
    const mAB = mat({ tA: { value: ao.texture }, tZ: { value: target.depthTexture }, nf: V(), px: V() }, LIN + `uniform sampler2D tA; uniform vec2 px; void main() { float z = lin(u), s = 0., w = 0.; for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { vec2 p = u + vec2(i, j) * px; float k = exp(-abs(lin(p) - z) / (.03 * z + .05)); s += texture2D(tA, p).r * k; w += k; } gl_FragColor = vec4(vec3(s / max(w, 1e-3)), 1.); }`);
    const mDown = mat({ t: T(), px: V(), first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first; vec3 g(vec2 o) { vec3 c = min(texture2D(t, u + o * px).rgb, vec3(12.)); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.75, 2.2, l) + .08; c /= 1. + l * .08; } return c; }
      void main() { vec3 c = g(vec2(0.)) * .25; c += (g(vec2(1., 1.)) + g(vec2(-1., 1.)) + g(vec2(1., -1.)) + g(vec2(-1., -1.))) * .125; c += (g(vec2(2., 0.)) + g(vec2(-2., 0.)) + g(vec2(0., 2.)) + g(vec2(0., -2.))) * .0625; gl_FragColor = vec4(c, 1.); }`);
    const mUp = mat({ t: T(), t2: T(), px: V() }, 'uniform sampler2D t, t2; uniform vec2 px; vec3 g(float x, float y) { return texture2D(t, u + vec2(x, y) * px).rgb; } void main() { vec3 c = g(0., 0.) * 4. + (g(1., 0.) + g(-1., 0.) + g(0., 1.) + g(0., -1.)) * 2. + g(1., 1.) + g(-1., 1.) + g(1., -1.) + g(-1., -1.); gl_FragColor = vec4(c / 16. * .85 + texture2D(t2, u).rgb, 1.); }');
    // Lichtstrahlen: heller Himmel wird vom Sonnenstand aus nach außen verwischt
    const mRay = mat({ t: { value: target.texture }, tZ: { value: target.depthTexture }, sun: { value: new THREE.Vector3() }, asp: { value: 1 } }, `uniform sampler2D t, tZ; uniform vec3 sun; uniform float asp; void main() { vec2 d = (sun.xy - u) / 30.; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec2 p = u + d * j; vec3 c = vec3(0.); float w = 1.; for (int i = 0; i < 30; i++) { if (p.x > 0. && p.x < 1. && p.y > 0. && p.y < 1.) { float k = step(.99999, texture2D(tZ, p).x); vec2 e = (p - sun.xy) * vec2(asp, 1.); c += min(texture2D(t, p).rgb, vec3(3.)) * k * w * exp(-dot(e, e) * 5.); } w *= .965; p += d; } gl_FragColor = vec4(c / 30., 1.); }`);
    const mEnd = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: target.texture }, tA: { value: aoB.texture }, tB: { value: C[0].texture }, tR: { value: rays.texture }, tZ: { value: target.depthTexture }, nf: V(), px: V(), k: { value: new THREE.Vector4(1, 1, 0, 0) }, tN: T(), cw: { value: new THREE.Matrix4() }, tan2: V(), air: { value: new THREE.Vector4() }, uO: V(), nebel: { value: new THREE.Color() }, wind: { value: 0 }, time: { value: 0 } }, vertexShader: VS,
      fragmentShader: 'varying vec2 u;\n#include <common>\n' + LIN + `uniform sampler2D t, tA, tB, tR, tN; uniform mat4 cw; uniform vec2 tan2, uO; uniform vec4 air; uniform vec3 nebel; uniform float wind; uniform vec2 px; uniform vec4 k; uniform float time; vec3 s(float x, float y) { return texture2D(t, u + vec2(x, y) * px).rgb; } vec3 q(vec3 c) { return c / (1. + max(c.r, max(c.g, c.b))); }
        void main() { vec3 m = s(0., 0.), a = q(s(1., 0.)), b = q(s(-1., 0.)), c = q(s(0., 1.)), d = q(s(0., -1.)), e = q(m), lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d))); vec3 v = clamp(e + (e * 4. - a - b - c - d) * .13, lo, hi); vec3 col = v / max(1. - max(v.r, max(v.g, v.b)), .02);
          float z = lin(u); if (k.x > 0.) { float o = texture2D(tA, u).r; o = mix(1., o, k.x * (1. - smoothstep(140., 400., z))); float l = dot(col, vec3(.3, .59, .11)); o = mix(o, 1., smoothstep(.5, 1.6, l) * .6); col *= mix(vec3(o), vec3(1.), vec3(.10, .07, .02) * (1. - o) * 2.); }
          if (z < 4200. && air.x + air.y > 0.) { vec3 w = (cw * vec4((u * 2. - 1.) * tan2 * z, -z, 1.)).xyz; vec2 p = w.xz + uO; // Wolkenschatten und Dunst über dem Wasser, aus der Tiefe zurückgerechnet
            float cl = texture2D(tN, p / 1024. + wind * vec2(.005, .002)).r * .72 + texture2D(tN, p / 341.3333 + wind * vec2(.012, .005)).g * .28; col *= mix(vec3(1.), vec3(.60, .66, .76), smoothstep(.47, .62, cl) * air.y * 1.6 * smoothstep(0., 30., z));
            float m1 = texture2D(tN, p / 128. + wind * vec2(.006, .003)).r * .6 + texture2D(tN, p / 42.6667 - wind * .008).g * .4; float h = max(w.y - air.z, 0.); col = mix(col, nebel, air.x * smoothstep(.3, .68, m1) * exp(-h / 1.5) * (1. - exp(-max(z - 14., 0.) / 120.))); }
          col += texture2D(tB, u).rgb * .05 * k.y; col += texture2D(tR, u).rgb * k.z;
          float g = dot(col, vec3(.3, .59, .11)); col = mix(vec3(g), col, mix(1., .93, k.w)); col = mix(col, col * mix(vec3(.97, 1., 1.05), vec3(1.025, 1., .985), smoothstep(.02, .6, g)), .8 * k.w); // Schatten kühl, Licht warm
          { float y = dot(col, vec3(.3, .59, .11)), y2 = y * (.80 + .55 * smoothstep(.0, .55, y)); col *= mix(1., y2 / max(y, 1e-4), k.w); col = max(mix(vec3(dot(col, vec3(.3, .59, .11))), col, 1. + .12 * k.w), 0.) * 1.08; } vec2 e2 = u - .5; col *= 1. - dot(e2, e2) * .34; gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + time) * 43758.5453) - .5) / 200.; }` });
    let W = 0, H = 0; const run = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(scene, cam); };
    function size(w, h) { if (W === w && H === h) return; W = w; H = h; target.setSize(w, h); const f = n => [Math.max(1, Math.round(w / n)), Math.max(1, Math.round(h / n))]; ao.setSize(...f(2)); aoB.setSize(...f(2)); rays.setSize(...f(4)); B.forEach((b, i) => b.setSize(...f(2 ** (i + 1)))); C.forEach((b, i) => b.setSize(...f(2 ** (i + 1)))); }
    const S = new THREE.Vector3();
    function finish(camera, { shade = 1, glow = 1, sun = null, ray = .5, tone = 1, t = 0, air = null } = {}) {
      const nf = [camera.near, camera.far], ty = Math.tan(camera.fov * Math.PI / 360); for (const m of [mAO, mAB, mEnd]) m.uniforms.nf.value.set(...nf);
      const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      if (shade > 0) { mAO.uniforms.px.value.set(1 / W, 1 / H); mAO.uniforms.tan2.value.set(ty * camera.aspect, ty); run(mAO, ao); mAB.uniforms.px.value.set(2 / W, 2 / H); run(mAB, aoB); }
      if (glow > 0) { let src = target; B.forEach((b, i) => { mDown.uniforms.t.value = src.texture; mDown.uniforms.px.value.set(1 / src.width, 1 / src.height); mDown.uniforms.first.value = i ? 0 : 1; run(mDown, b); src = b; }); for (let i = 3; i >= 0; i--) { mUp.uniforms.t.value = src.texture; mUp.uniforms.t2.value = B[i].texture; mUp.uniforms.px.value.set(1 / src.width, 1 / src.height); run(mUp, C[i]); src = C[i]; } }
      let kr = 0; if (sun && ray > 0) { S.copy(sun).transformDirection(camera.matrixWorldInverse); if (S.z < -.1) { const x = -S.x / S.z / (ty * camera.aspect), y = -S.y / S.z / ty, out = Math.max(Math.abs(x), Math.abs(y)); kr = ray * Math.min(1, Math.max(0, (1.7 - out) / .6)); if (kr > 0) { mRay.uniforms.sun.value.set(x * .5 + .5, y * .5 + .5, 0); mRay.uniforms.asp.value = camera.aspect; run(mRay, rays); } } }
      mEnd.uniforms.px.value.set(1 / W, 1 / H); mEnd.uniforms.k.value.set(shade, glow, kr, tone); mEnd.uniforms.time.value = t % 7; if (air) { const e = mEnd.uniforms; e.tN.value = air.noise; e.cw.value.copy(camera.matrixWorld); e.tan2.value.set(ty * camera.aspect, ty); e.air.value.set(air.mist, air.cs, air.L, 0); e.uO.value.copy(air.O); e.nebel.value.copy(air.col); e.wind.value = t; } else mEnd.uniforms.air.value.set(0, 0, 0, 0); run(mEnd, null); renderer.shadowMap.autoUpdate = auto;
    }
    return { target, size, finish };
  }
  return { create };
})();
