// "Your sunrise": zero-dependency WebGL2 cast-metal monument on wet mirrored ground at dawn (replaces 2.1 MB Three.js).
const NIGHT = { Z: [0.001, 0.002, 0.008], M: [0.006, 0.01, 0.03], Hs: [0.06, 0.08, 0.14], Ha: [0.02, 0.025, 0.05], sun: [0.7, 0.78, 1.0] };
const DAWN = { Z: [0.004, 0.009, 0.035], M: [0.09, 0.05, 0.11], Hs: [0.75, 0.27, 0.07], Ha: [0.12, 0.06, 0.08], sun: [1.0, 0.62, 0.3] };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const easeIn = (t) => t * t * t;
const back = (t) => { const c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

// ---------------- 2D glyph outline -> triangulated outward-beveled 3D mesh ----------------
function toRings(cmds, segs = 10) {
  const rings = []; let cur = [], x = 0, y = 0;
  const push = (px, py) => { if (!cur.length || Math.hypot(px - cur[cur.length - 1][0], py - cur[cur.length - 1][1]) > 1e-3) cur.push([px, py]); };
  for (const c of cmds) {
    if (c[0] === 'M') { if (cur.length >= 3) rings.push(cur); cur = []; push(x = c[1], y = c[2]); }
    else if (c[0] === 'L') push(x = c[1], y = c[2]);
    else if (c[0] === 'Q') {
      const x0 = x, y0 = y, cx = c[1], cy = c[2], x1 = c[3], y1 = c[4];
      for (let i = 1; i <= segs; i++) { const t = i / segs, u = 1 - t; push(u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1); }
      x = x1; y = y1;
    } else if (c[0] === 'Z') {
      if (cur.length > 1 && Math.hypot(cur[0][0] - cur[cur.length - 1][0], cur[0][1] - cur[cur.length - 1][1]) < 1e-3) cur.pop();
      if (cur.length >= 3) rings.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 3) rings.push(cur);
  return rings;
}
const sArea = (r) => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + (p[0] * q[1] - q[0] * p[1]); }, 0) * 0.5;
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const inTri = (p, a, b, c) => cross(a, b, p) >= -1e-7 && cross(b, c, p) >= -1e-7 && cross(c, a, p) >= -1e-7;

function mergeHoles(outerCCW, holesCW) {
  let poly = outerCCW.slice();
  const sorted = holesCW.slice().sort((h1, h2) => Math.max(...h2.map((p) => p[0])) - Math.max(...h1.map((p) => p[0])));
  for (const hole of sorted) {
    let hi = 0;
    for (let i = 1; i < hole.length; i++) if (hole[i][0] > hole[hi][0]) hi = i;
    const hx = hole[hi][0], hy = hole[hi][1], n = poly.length;
    let bestX = Infinity, bi = 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      if (a[1] === b[1] || hy < Math.min(a[1], b[1]) || hy > Math.max(a[1], b[1])) continue;
      if ((a[1] > hy) === (b[1] > hy) && a[1] !== hy && b[1] !== hy) continue;
      const ix = a[0] + ((hy - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (ix >= hx - 1e-6 && ix < bestX) { bestX = ix; bi = a[0] >= b[0] ? i : (i + 1) % n; }
    }
    const I = [bestX, hy], P = poly[bi]; let minTan = Infinity;
    for (let i = 0; i < n; i++) {
      const v = poly[i], prev = poly[(i - 1 + n) % n], next = poly[(i + 1) % n];
      if (cross(prev, v, next) < 0 && v[0] >= hx && (inTri(v, [hx, hy], I, P) || inTri(v, [hx, hy], P, I))) {
        const t = Math.abs(v[1] - hy) / Math.max(1e-9, v[0] - hx);
        if (t < minTan) { minTan = t; bi = i; }
      }
    }
    const merged = poly.slice(0, bi + 1);
    for (let k = 0; k <= hole.length; k++) merged.push(hole[(hi + k) % hole.length]);
    merged.push(poly[bi], ...poly.slice(bi + 1));
    poly = merged;
  }
  return poly;
}

function earclip(poly) {
  const idx = poly.map((_, i) => i), tris = [];
  let guard = idx.length * idx.length * 2 + 64;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i - 1 + idx.length) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
      const a = poly[i0], b = poly[i1], c = poly[i2];
      if (cross(a, b, c) <= 1e-7) continue;
      let hit = false;
      for (let j = 0; j < idx.length; j++) {
        const ij = idx[j]; if (ij === i0 || ij === i1 || ij === i2) continue;
        const p = poly[ij];
        if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue;
        if (inTri(p, a, b, c)) { hit = true; break; }
      }
      if (!hit) { tris.push(a, b, c); idx.splice(i, 1); cut = true; break; }
    }
    if (!cut) {
      const i0 = idx[idx.length - 1], i1 = idx[0], i2 = idx[1];
      if (cross(poly[i0], poly[i1], poly[i2]) >= -1e-3) tris.push(poly[i0], poly[i1], poly[i2]);
      idx.splice(0, 1);
    }
  }
  if (idx.length === 3) tris.push(poly[idx[0]], poly[idx[1]], poly[idx[2]]);
  return tris;
}

function extrudeGlyph(cmds, xOff, s, depth, bevT, bevS, out) {
  if (!cmds.length) return;
  const raw = toRings(cmds, 10).map((r) => r.map(([x, y]) => [x * s + xOff, y * s]));
  const outer = sArea(raw[0]) < 0 ? raw[0].slice().reverse() : raw[0];
  const holes = raw.slice(1).map((h) => (sArea(h) > 0 ? h.slice().reverse() : h));
  const tris = earclip(mergeHoles(outer, holes));
  const zF = depth * 0.5 + bevT, zB = -zF;
  const pushV = (px, py, pz, nx, ny, nz) => { out.push(px, py, pz, nx, ny, nz); };
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i], b = tris[i + 1], c = tris[i + 2];
    pushV(a[0], a[1], zF, 0, 0, 1); pushV(b[0], b[1], zF, 0, 0, 1); pushV(c[0], c[1], zF, 0, 0, 1);
    pushV(a[0], a[1], zB, 0, 0, -1); pushV(c[0], c[1], zB, 0, 0, -1); pushV(b[0], b[1], zB, 0, 0, -1);
  }
  // Outward bevel + side walls for every contour (outer CCW, holes CW -> right-hand edge normal always points outward from solid)
  const steps = [];
  const N = 4;
  for (let k = 0; k <= N; k++) { const th = (k / N) * (Math.PI * 0.5); steps.push([Math.sin(th), Math.cos(th), depth * 0.5 + bevT * Math.cos(th)]); }
  for (let k = 0; k <= N; k++) { const th = (k / N) * (Math.PI * 0.5); steps.push([Math.cos(th), -Math.sin(th), -depth * 0.5 - bevT * Math.sin(th)]); }

  for (const ring of [outer, ...holes]) {
    const n = ring.length, eNorm = [], vMiter = [];
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      eNorm.push([dy / L, -dx / L]);
    }
    for (let i = 0; i < n; i++) {
      const n0 = eNorm[(i - 1 + n) % n], n1 = eNorm[i];
      let mx = n0[0] + n1[0], my = n0[1] + n1[1], mL = Math.hypot(mx, my);
      if (mL < 1e-4) { mx = n1[0]; my = n1[1]; mL = 1; } else { mx /= mL; my /= mL; }
      const scale = Math.min(1.55, 1 / Math.max(0.35, mx * n1[0] + my * n1[1]));
      vMiter.push([mx, my, scale, n0[0] * n1[0] + n0[1] * n1[1] > 0.6]);
    }
    for (let i = 0; i < n; i++) {
      const i1 = (i + 1) % n, p0 = ring[i], p1 = ring[i1], en = eNorm[i], m0 = vMiter[i], m1 = vMiter[i1];
      const n0x = m0[3] ? m0[0] : en[0], n0y = m0[3] ? m0[1] : en[1];
      const n1x = m1[3] ? m1[0] : en[0], n1y = m1[3] ? m1[1] : en[1];
      for (let sIdx = 0; sIdx < steps.length - 1; sIdx++) {
        const [rA, zNa, zA] = steps[sIdx], [rB, zNb, zB2] = steps[sIdx + 1];
        const ax0 = p0[0] + m0[0] * m0[2] * bevS * rA, ay0 = p0[1] + m0[1] * m0[2] * bevS * rA;
        const ax1 = p1[0] + m1[0] * m1[2] * bevS * rA, ay1 = p1[1] + m1[1] * m1[2] * bevS * rA;
        const bx0 = p0[0] + m0[0] * m0[2] * bevS * rB, by0 = p0[1] + m0[1] * m0[2] * bevS * rB;
        const bx1 = p1[0] + m1[0] * m1[2] * bevS * rB, by1 = p1[1] + m1[1] * m1[2] * bevS * rB;
        pushV(ax0, ay0, zA, n0x * rA, n0y * rA, zNa);
        pushV(bx0, by0, zB2, n0x * rB, n0y * rB, zNb);
        pushV(ax1, ay1, zA, n1x * rA, n1y * rA, zNa);
        pushV(ax1, ay1, zA, n1x * rA, n1y * rA, zNa);
        pushV(bx0, by0, zB2, n0x * rB, n0y * rB, zNb);
        pushV(bx1, by1, zB2, n1x * rB, n1y * rB, zNb);
      }
    }
  }
}

function buildTextMesh(gl, glyphs, text) {
  const s = 2.2 / 1000, data = [];
  let x = 0;
  for (const ch of text) {
    const g = glyphs.glyphs[ch];
    if (g && g.cmds.length) extrudeGlyph(g.cmds, x, s, 0.45, 0.06, 0.048, data);
    x += ((g ? g.advance : 400) * 2.2) / 1000;
  }
  const half = x * 0.5;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < data.length; i += 6) {
    data[i] -= half;
    if (data[i + 1] < minY) minY = data[i + 1];
    if (data[i + 1] > maxY) maxY = data[i + 1];
  }
  if (!isFinite(minY)) { minY = 0; maxY = 1.5; }
  const arr = new Float32Array(data);
  const vao = gl.createVertexArray(), vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);
  return { text, vao, count: arr.length / 6, width: x, minY, maxY };
}

// ---------------- Minimal matrix helpers ----------------
function perspective(fovRad, aspect, near, far) {
  const f = 1 / Math.tan(fovRad * 0.5), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function lookAt(ex, ey, ez, tx, ty, tz) {
  let zx = ex - tx, zy = ey - ty, zz = ez - tz, zL = Math.hypot(zx, zy, zz) || 1;
  zx /= zL; zy /= zL; zz /= zL;
  let xx = zz, xy = 0, xz = -zx, xL = Math.hypot(xx, xy, xz) || 1;
  xx /= xL; xz /= xL;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * ex + xy * ey + xz * ez), -(yx * ex + yy * ey + yz * ez), -(zx * ex + zy * ey + zz * ez), 1,
  ]);
}
function mul4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}

// ---------------- GLSL shaders ----------------
const SKY_CHUNK = `
uniform vec3 uSun, uZ, uM, uHs, uHa, uSunCol, uFillCol;
uniform float uGlow, uStars;
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 evalSky(vec3 dir, float rough) {
  vec3 d = normalize(dir);
  float below = smoothstep(0.02 + rough * 0.15, -0.02 - rough * 0.15, d.y);
  d.y = abs(d.y);
  vec2 dxz = d.xz / max(1e-4, length(d.xz));
  float facing = max(0.0, dot(normalize(uSun.xz), dxz));
  vec3 H = mix(uHa, uHs, pow(facing, mix(4.0, 1.8, rough)));
  vec3 c = mix(uZ, uM, smoothstep(0.0, 1.0, pow(1.0 - d.y, mix(4.0, 2.2, rough))));
  c = mix(c, H, smoothstep(0.35 - rough * 0.25, 1.0, pow(1.0 - d.y, mix(9.0, 3.0, rough))));
  float s = max(0.0, dot(d, normalize(vec3(uSun.x, abs(uSun.y), uSun.z))));
  float up = step(0.0, uSun.y);
  float sunSpec = rough < 0.05
    ? (pow(s, 5000.0) * 3.2 * up + pow(s, 400.0) * 0.3 * up + pow(s, 24.0) * 0.07)
    : (pow(s, mix(140.0, 10.0, rough)) * mix(0.85, 0.18, rough) * up + pow(s, 12.0) * 0.08);
  c += uSunCol * sunSpec * uGlow;
  if (rough < 0.02) {
    float st = step(0.9982, hash3(floor(d * 900.0))) * smoothstep(0.06, 0.3, d.y) * uStars;
    c += vec3(0.75, 0.82, 1.0) * st * 0.8;
  }
  c *= mix(1.0, 0.5, below);
  return c;
}`;

const VS_QUAD = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
}`;

const FS_SKY = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform vec3 uCamPos, uCamFwd, uCamRight, uCamUp;
uniform float uTanHalfFov, uAspect;
${SKY_CHUNK}
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 dir = normalize(uCamFwd + ndc.x * uAspect * uTanHalfFov * uCamRight + ndc.y * uTanHalfFov * uCamUp);
  fragColor = vec4(evalSky(dir, 0.0), 1.0);
}`;

const VS_METAL = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
uniform mat4 uVP;
uniform vec3 uScale, uOffset;
out vec3 vWorld, vNorm;
void main() {
  vec3 w = aPos * uScale + uOffset;
  vWorld = w;
  vNorm = normalize(aNorm * sign(uScale));
  gl_Position = uVP * vec4(w, 1.0);
}`;

const FS_METAL = `#version 300 es
precision highp float;
in vec3 vWorld, vNorm;
out vec4 fragColor;
uniform vec3 uCamPos;
uniform float uClip, uFade, uKeyInt;
${SKY_CHUNK}
float ggxD(float NoH, float a) { float a2 = a * a, d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / max(1e-5, 3.14159265 * d * d); }
float schlickG(float NoV, float k) { return NoV / (NoV * (1.0 - k) + k); }
vec3 fresnel(float VoH, vec3 F0) { return F0 + (1.0 - F0) * pow(clamp(1.0 - VoH, 0.0, 1.0), 5.0); }
vec3 brdf(vec3 N, vec3 V, vec3 L, vec3 rad, vec3 F0, float rough) {
  float NoL = max(0.0, dot(N, L)), NoV = max(1e-4, dot(N, V));
  if (NoL <= 0.0) return vec3(0.0);
  vec3 H = normalize(V + L);
  float NoH = max(0.0, dot(N, H)), VoH = max(0.0, dot(V, H));
  float a = rough * rough, k = (rough + 1.0) * (rough + 1.0) * 0.125;
  vec3 spec = (ggxD(NoH, a) * schlickG(NoV, k) * schlickG(NoL, k) * fresnel(VoH, F0)) / max(1e-4, 4.0 * NoV * NoL);
  return (spec + 0.3 * (ggxD(NoH, 0.0225) * fresnel(VoH, vec3(0.04)) * 0.25)) * rad * NoL;
}
void main() {
  if (uClip * vWorld.y < -1e-4) discard;
  vec3 N = normalize(gl_FrontFacing ? vNorm : -vNorm);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 R = reflect(-V, N);
  vec3 base = vec3(0.98, 0.58, 0.16);
  float NoV = max(1e-3, dot(N, V));
  vec3 F = fresnel(NoV, base);

  // Environment: procedural sky dome + soft studio fill panel behind camera at (0, 7, 30)
  vec3 env = evalSky(R, 0.30);
  if (R.z > 0.05) {
    float t = (30.0 - vWorld.z) / R.z;
    vec2 hit = vWorld.xy + R.xy * t;
    float bx = 1.0 - smoothstep(26.0, 42.0, abs(hit.x));
    float by = 1.0 - smoothstep(5.5, 13.0, abs(hit.y - 7.0));
    env = mix(env, uFillCol, bx * by * 0.88);
  }
  vec3 col = env * F * 1.08 + evalSky(N, 0.85) * base * 0.12;

  // SpotLight key at (-14, 16, 30) aiming at (0, 2, 0)
  vec3 toKey = vec3(-14.0, 16.0, 30.0) - vWorld;
  float dist = length(toKey);
  vec3 Lk = toKey / dist;
  float att = pow(clamp(1.0 - dist / 160.0, 0.0, 1.0), 1.4) / max(1.0, dist * dist * 0.045);
  float cone = smoothstep(cos(0.6), 1.0, dot(-Lk, normalize(vec3(14.0, -14.0, -30.0))));
  col += brdf(N, V, Lk, vec3(1.0, 0.86, 0.68) * (uKeyInt * 0.035 * att * cone), base, 0.30);

  // Warm rim directional light from (3, 2.5, -8)
  col += brdf(N, V, normalize(vec3(3.0, 2.5, -8.0)), vec3(1.0, 0.62, 0.32) * 2.2, base, 0.30);
  // Subtle clearcoat sky reflection
  col += evalSky(R, 0.10) * (0.3 * fresnel(NoV, vec3(0.04)));

  float alpha = uClip < 0.0 ? 0.7 * pow(smoothstep(-uFade, 0.0, vWorld.y), 1.6) : 1.0;
  fragColor = vec4(col, alpha);
}`;

const VS_WET = `#version 300 es
uniform mat4 uVP;
out vec3 vWorld;
void main() {
  int id = gl_VertexID;
  vec2 p = vec2(id == 1 || id == 2 || id == 4 ? 400.0 : -400.0, id == 2 || id == 4 || id == 5 ? 400.0 : -400.0);
  vWorld = vec3(p.x, 0.0, p.y);
  gl_Position = uVP * vec4(vWorld, 1.0);
}`;

const FS_WET = `#version 300 es
precision highp float;
in vec3 vWorld;
out vec4 fragColor;
uniform vec3 uCamPos, uSun, uSunCol;
uniform float uGlow;
void main() {
  if (dot(vWorld.xz, vWorld.xz) > 160000.0) discard;
  vec3 V = normalize(uCamPos - vWorld);
  float fres = pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 3.0);
  float alpha = mix(0.93, 0.42, fres);
  vec3 base = vec3(0.0024, 0.0018, 0.0015);
  vec3 L = normalize(vec3(uSun.x, max(0.02, uSun.y), uSun.z));
  vec3 H = normalize(V + L);
  float spec = pow(max(0.0, H.y), 90.0) * step(-0.02, uSun.y) * 0.08 * uGlow;
  fragColor = vec4(base + uSunCol * spec, alpha);
}`;

const FS_BLUR = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform float uExtract;
void main() {
  const float w[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 sum = vec3(0.0);
  for (int i = -4; i <= 4; i++) {
    vec3 c = texture(uTex, vUv + uDir * float(i)).rgb;
    if (uExtract > 0.5) {
      float lum = max(c.r, max(c.g, c.b));
      c *= max(0.0, lum - 0.95) / max(1e-4, lum);
    }
    sum += c * w[abs(i)];
  }
  fragColor = vec4(sum, 1.0);
}`;

const FS_OUT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uScene, uBloom;
vec3 aces(vec3 x) {
  x *= 0.95;
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec3 hdr = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * 0.42;
  vec3 mapped = pow(aces(hdr), vec3(1.0 / 2.2));
  fragColor = vec4(mapped, 1.0);
}`;

function compile(gl, vsSrc, fsSrc) {
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram(), vs = sh(gl.VERTEX_SHADER, vsSrc), fs = sh(gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.deleteShader(vs); gl.deleteShader(fs);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}

export async function createSunrise(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 unavailable');
  const glyphs = await (await fetch('./data/sim-glyphs.json')).json();
  const hasFloat = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  gl.getExtension('OES_texture_float_linear');
  let internalFmt = hasFloat ? gl.RGBA16F : gl.RGBA8, texType = hasFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

  const skyP = compile(gl, VS_QUAD, FS_SKY);
  const metalP = compile(gl, VS_METAL, FS_METAL);
  const wetP = compile(gl, VS_WET, FS_WET);
  const blurP = compile(gl, VS_QUAD, FS_BLUR);
  const outP = compile(gl, VS_QUAD, FS_OUT);
  const emptyVao = gl.createVertexArray();

  // MSAA scene target + resolved HDR texture + 2 half-res bloom FBOs
  let W = 0, H = 0, msaaFbo = null, msaaCol = null, msaaDep = null, resFbo = null, resTex = null, bFboA = null, bTexA = null, bFboB = null, bTexB = null;
  const makeTex = (w, h) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, texType, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const makeFbo = (tex) => {
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return f;
  };
  function allocTargets(w, h) {
    if (w === W && h === H) return;
    W = w; H = h;
    [msaaFbo, resFbo, bFboA, bFboB].forEach((f) => f && gl.deleteFramebuffer(f));
    [msaaCol, msaaDep].forEach((r) => r && gl.deleteRenderbuffer(r));
    [resTex, bTexA, bTexB].forEach((t) => t && gl.deleteTexture(t));
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 1);
    msaaFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo);
    msaaCol = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, msaaCol);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internalFmt, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaaCol);
    msaaDep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, msaaDep);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaaDep);
    resTex = makeTex(w, h); resFbo = makeFbo(resTex);
    const bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    bTexA = makeTex(bw, bh); bFboA = makeFbo(bTexA);
    bTexB = makeTex(bw, bh); bFboB = makeFbo(bTexB);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  const SC = 2.2, cache = new Map();
  const getMesh = (text) => { if (!cache.has(text)) cache.set(text, buildTextMesh(gl, glyphs, text)); return cache.get(text); };
  getMesh('2036'); // warm initial mesh

  const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let shown = null, leaving = null, tChange = -10, kNow = 0.6, kTarget = 0.6, running = false, last = 0, clock = 0, dirty = true, fitW = 0, fitH = 0;
  let aspect = 16 / 9;

  const skyState = (k) => {
    const m = smooth(0.12, 0.9, k), mix = (n) => NIGHT[n].map((v, i) => v + (DAWN[n][i] - v) * m);
    const sx = 0.16, sy = -0.13 + 0.2 * k, sz = -1, sL = Math.hypot(sx, sy, sz);
    return {
      Z: mix('Z'), M: mix('M'), Hs: mix('Hs'), Ha: mix('Ha'), sunCol: mix('sun'),
      sun: [sx / sL, sy / sL, sz / sL], glow: 0.35 + smooth(0.2, 1, k), stars: 1 - smooth(0.1, 0.55, k),
      fill: [0.34 - 0.14 * k, 0.4 - 0.26 * k, 0.55 - 0.45 * k],
    };
  };
  const setSkyUniforms = (u, sk) => {
    if (u.uZ) gl.uniform3fv(u.uZ, sk.Z);
    if (u.uM) gl.uniform3fv(u.uM, sk.M);
    if (u.uHs) gl.uniform3fv(u.uHs, sk.Hs);
    if (u.uHa) gl.uniform3fv(u.uHa, sk.Ha);
    if (u.uSunCol) gl.uniform3fv(u.uSunCol, sk.sunCol);
    if (u.uSun) gl.uniform3fv(u.uSun, sk.sun);
    if (u.uGlow) gl.uniform1f(u.uGlow, sk.glow);
    if (u.uStars) gl.uniform1f(u.uStars, sk.stars);
    if (u.uFillCol) gl.uniform3fv(u.uFillCol, sk.fill);
  };

  function drawMonument(mesh, rise, mirror, vp, camPos, sk, keyInt) {
    if (!mesh || !mesh.count) return;
    const py = (0.03 - mesh.minY) * SC - (1 - rise) * 3.4 * SC;
    gl.useProgram(metalP.p);
    setSkyUniforms(metalP.u, sk);
    gl.uniformMatrix4fv(metalP.u.uVP, false, vp);
    gl.uniform3fv(metalP.u.uCamPos, camPos);
    gl.uniform3f(metalP.u.uScale, SC, mirror ? -SC : SC, SC);
    gl.uniform3f(metalP.u.uOffset, 0, mirror ? -py : py, 0);
    gl.uniform1f(metalP.u.uClip, mirror ? -1 : 1);
    gl.uniform1f(metalP.u.uFade, 0.95 * SC);
    gl.uniform1f(metalP.u.uKeyInt, keyInt);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  function renderScene(sk, keyInt, camPos, ty, vp, riseLeave, riseShow) {
    if (!(W > 0 && H > 0)) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);

    // 1. Sky dome
    let fx = -camPos[0], fy = ty - camPos[1], fz = -camPos[2], fL = Math.hypot(fx, fy, fz) || 1;
    fx /= fL; fy /= fL; fz /= fL;
    let rx = -fz, ry = 0, rz = fx, rL = Math.hypot(rx, ry, rz) || 1;
    rx /= rL; rz /= rL;
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    const vf = (32 * Math.PI) / 180;
    gl.useProgram(skyP.p);
    setSkyUniforms(skyP.u, sk);
    gl.uniform3fv(skyP.u.uCamPos, camPos);
    gl.uniform3f(skyP.u.uCamFwd, fx, fy, fz);
    gl.uniform3f(skyP.u.uCamRight, rx, ry, rz);
    gl.uniform3f(skyP.u.uCamUp, ux, uy, uz);
    gl.uniform1f(skyP.u.uTanHalfFov, Math.tan(vf * 0.5));
    gl.uniform1f(skyP.u.uAspect, aspect);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Inverted water-mirrored monument (below y = 0)
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (leaving) drawMonument(leaving, riseLeave, true, vp, camPos, sk, keyInt);
    if (shown) drawMonument(shown, riseShow, true, vp, camPos, sk, keyInt);

    // 3. Wet Fresnel ground plane (blends dark wet surface over sky + reflected monument)
    gl.depthMask(false);
    gl.useProgram(wetP.p);
    gl.uniformMatrix4fv(wetP.u.uVP, false, vp);
    gl.uniform3fv(wetP.u.uCamPos, camPos);
    gl.uniform3fv(wetP.u.uSun, sk.sun);
    gl.uniform3fv(wetP.u.uSunCol, sk.sunCol);
    gl.uniform1f(wetP.u.uGlow, sk.glow);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 4. Standing cast-metal monument (above y = 0)
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (leaving) drawMonument(leaving, riseLeave, false, vp, camPos, sk, keyInt);
    if (shown) drawMonument(shown, riseShow, false, vp, camPos, sk, keyInt);

    // 5. Resolve MSAA -> HDR texture, half-res bloom blur, and ACES filmic composite
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaaFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resFbo);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    const bw = Math.max(1, W >> 1), bh = Math.max(1, H >> 1);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(blurP.p);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(blurP.u.uTex, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, bFboA);
    gl.viewport(0, 0, bw, bh);
    gl.bindTexture(gl.TEXTURE_2D, resTex);
    gl.uniform2f(blurP.u.uDir, 1.5 / bw, 0);
    gl.uniform1f(blurP.u.uExtract, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, bFboB);
    gl.bindTexture(gl.TEXTURE_2D, bTexA);
    gl.uniform2f(blurP.u.uDir, 0, 1.5 / bh);
    gl.uniform1f(blurP.u.uExtract, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(outP.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, resTex); gl.uniform1i(outP.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bTexB); gl.uniform1i(outP.u.uBloom, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(ts) {
    if (!running) return;
    const dt = Math.min(0.1, Math.max(0, (ts - last) / 1000) || 0);
    last = ts; clock += dt;
    if (still && leaving) leaving = null;
    kNow = still ? kTarget : kNow + (kTarget - kNow) * (1 - Math.exp(-dt * 3));
    const sk = skyState(kNow), keyInt = 60 + 140 * kNow;
    const a = clock - tChange;
    let riseLeave = 0;
    if (leaving) { const u = Math.min(1, a / 0.3); riseLeave = 1 - easeIn(u); if (u >= 1) leaving = null; }
    const riseShow = still ? 1 : a < 0.25 ? 0 : back(Math.min(1, (a - 0.25) / 0.55));
    const wT = Math.max(shown ? shown.width : 4, 4.4) * SC, hT = shown ? (shown.maxY - shown.minY + 0.03) * SC : 3.6;
    if (!fitW || still) { fitW = wT; fitH = hT; } else { const e = 1 - Math.exp(-dt * 4); fitW += (wT - fitW) * e; fitH += (hT - fitH) * e; }
    const vf = (32 * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
    const d = Math.max((fitW * 1.3) / 2 / Math.tan(hf / 2), (fitH * 2.1) / 2 / Math.tan(vf / 2));
    const az = still ? 0 : Math.sin(clock * 0.08) * 0.08, el = still ? 0.035 : 0.035 + 0.01 * Math.sin(clock * 0.05), ty = 0.45 * fitH;
    const camPos = [Math.sin(az) * d, ty + Math.sin(el) * d, Math.cos(az) * d];
    const vp = mul4(perspective(vf, aspect, 0.1, 3000), lookAt(camPos[0], camPos[1], camPos[2], 0, ty, 0));
    if (!still || dirty) { renderScene(sk, keyInt, camPos, ty, vp, riseLeave, riseShow); dirty = false; }
    requestAnimationFrame(frame);
  }

  return {
    show(freedomYear, yearsAway) {
      const text = freedomYear == null ? 'NOT YET' : String(freedomYear);
      kTarget = freedomYear == null ? 0 : Math.max(0.12, 1 - yearsAway / 24);
      if (shown && shown.text === text) return;
      const first = !shown;
      leaving = shown;
      shown = getMesh(text);
      tChange = first ? -10 : clock;
      dirty = true;
    },
    resize(w, h, dpr) {
      if (!(w > 0 && h > 0)) return;
      const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
      canvas.width = pw; canvas.height = ph;
      aspect = w / h;
      allocTargets(pw, ph);
      dirty = true;
    },
    start() { if (!running) { running = true; dirty = true; last = performance.now(); requestAnimationFrame(frame); } },
    stop() { running = false; },
    get running() { return running; },
  };
}
