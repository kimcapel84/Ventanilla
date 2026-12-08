import * as THREE from 'three';
import { EffectComposer } from './jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './jsm/postprocessing/OutputPass.js';
import { AIRPORTS, ES, QUIZ } from './data.js';
import { GUIDE, tzOf } from './guide.js';
import { createFight, drawHero, LOOKS } from './fight.js';
{
const $ = id => document.getElementById(id);
const D2R = Math.PI / 180, R2D = 180 / Math.PI, RE = 6371; // km
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const store = { get(k, d) { try { const v = localStorage.getItem('ventanilla.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('ventanilla.' + k, JSON.stringify(v)); } catch {} } };
const fmtN = (v, d = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtDur = s => { s = Math.max(0, Math.round(s / 60)); const h = Math.floor(s / 60), m = s % 60; return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`; };
const fmtClock = ms => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const CARD = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const esName = n => ES[n] || n;

/* ---------- geodesy ---------- */
const toVec = (lat, lon) => { const la = lat * D2R, lo = lon * D2R; return new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)); }; // math frame (y = north pole)
const toLL = v => [Math.asin(clamp(v.y, -1, 1)) * R2D, Math.atan2(v.z, v.x) * R2D];
function slerp(a, b, f) { const om = Math.acos(clamp(a.dot(b), -1, 1)); if (om < 1e-9) return a.clone(); const s = Math.sin(om); return a.clone().multiplyScalar(Math.sin((1 - f) * om) / s).add(b.clone().multiplyScalar(Math.sin(f * om) / s)); }
function bearing(la1, lo1, la2, lo2) { la1 *= D2R; la2 *= D2R; const dl = (lo2 - lo1) * D2R; const y = Math.sin(dl) * Math.cos(la2), x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dl); return (Math.atan2(y, x) * R2D + 360) % 360; }
function gcDist(a, b) { return Math.acos(clamp(a.dot(b), -1, 1)) * RE; }
function globePos(lat, lon, r) { const phi = (90 - lat) * D2R, th = (lon + 180) * D2R; return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th)); }
function sunInfo(ms) { // subsolar point
  const d = new Date(ms); const start = Date.UTC(d.getUTCFullYear(), 0, 0); const doy = (ms - start) / 864e5;
  const decl = -23.44 * Math.cos(2 * Math.PI / 365 * (doy + 10));
  const hrs = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  return { lat: decl, lon: ((-15 * (hrs - 12)) + 540) % 360 - 180 };
}
function isa(altM) { const h = Math.min(altM, 11000); const T = 288.15 - 0.0065 * h; return { T, a: Math.sqrt(1.4 * 287.05 * T) }; }

/* ---------- world (países) ---------- */
let WORLD = [];
function inRing(x, y, r) { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; } return c; }
function countryAt(lat, lon) { for (const c of WORLD) { if (lat < c.b[1] || lat > c.b[3] || lon < c.b[0] || lon > c.b[2]) continue; for (const poly of c.p) { if (inRing(lon, lat, poly[0])) { let hole = false; for (let k = 1; k < poly.length; k++) if (inRing(lon, lat, poly[k])) hole = true; if (!hole) return c.n; } } } return null; }

/* ---------- flight model ---------- */
const AP = Object.fromEntries(AIRPORTS.map(a => [a[0], { code: a[0], city: a[1], country: a[2], lat: a[3], lon: a[4] }]));
let F = null, timeShift = 0; // current flight
function buildFlight(o, d) {
  const A = AP[o], B = AP[d]; const va = toVec(A.lat, A.lon), vb = toVec(B.lat, B.lon);
  const Dkm = gcDist(va, vb), D = Dkm * 1000;
  const mid = toLL(slerp(va, vb, 0.5));
  const brg = bearing(A.lat, A.lon, B.lat, B.lon);
  const wind = 1 + 0.06 * Math.sin(((brg + bearing(mid[0], mid[1], B.lat, B.lon)) / 2) * D2R); // corriente en chorro: hacia el este, más rápido
  let k = 1, segs;
  for (let it = 0; it < 40; it++) {
    const Vc = 236 * (0.58 + 0.42 * k) * wind, Hc = Math.max(3500, 11000 * Math.pow(k, 0.7));
    const tc = Math.max(360, 1500 * k), td = Math.max(480, 1750 * k);
    segs = [
      { id: 'taxi', dur: 360, v0: 0, v1: 0, h: () => 0, taxi: true },
      { id: 'roll', dur: 36, v0: 0, v1: 80, h: () => 0 },
      { id: 'climb', dur: tc, v0: 80, v1: Vc, h: f => Hc * (1 - Math.pow(1 - f, 2.2)) },
      { id: 'cruise', dur: 0, v0: Vc, v1: Vc, h: () => Hc },
      { id: 'descent', dur: td, v0: Vc, v1: 72, h: f => Hc * (1 - Math.pow(f, 1.4)) },
      { id: 'land', dur: 32, v0: 72, v1: 9, h: () => 0 },
      { id: 'taxiin', dur: 300, v0: 0, v1: 0, h: () => 0, taxi: true }];
    const used = segs.reduce((s, g) => s + (g.v0 + g.v1) / 2 * g.dur, 0);
    if (used <= D || k < 0.12) { const rest = D - used; segs[3].dur = Math.max(0, rest / Vc); if (rest < 0) segs.forEach(g => { g.scale = D / used; }); break; }
    k *= 0.9;
  }
  let t = 0, s = 0; for (const g of segs) { g.t0 = t; g.s0 = s; t += g.dur; s += (g.v0 + g.v1) / 2 * g.dur * (g.scale || 1); g.s1 = s; }
  const route = []; for (let i = 0; i <= 128; i++) route.push(slerp(va, vb, i / 128));
  const over = []; if (WORLD.length) for (let i = 0; i <= 160; i++) { const [la, lo] = toLL(slerp(va, vb, i / 160)); const c = countryAt(la, lo); if (c && over[over.length - 1] !== c) over.push(c); }
  const guide = []; for (const g of GUIDE) { if (!g[5]) continue; const gv = toVec(g[1], g[2]); let bd = 1e9, bi = 0; for (let i = 0; i <= 200; i++) { const dd = gcDist(slerp(va, vb, i / 200), gv); if (dd < bd) { bd = dd; bi = i; } }
    const lim = g[3] + ({ c: 55, w: 80, m: 120, a: 60, i: 110, d: 80 })[g[4]]; const sAt = bi / 200 * D; if (bd < lim && sAt > 15000 && (g[4] !== 'c' || sAt < D - 8000 || bd < 30)) guide.push({ g, s: sAt, d: bd }); }
  guide.sort((a, b) => a.s - b.s);
  return { o, d, A, B, va, vb, D, Dkm, segs, T: t, brg, Hc: segs[3].h(), Vc: segs[3].v0, route, over: [...new Set(over)].map(esName), wind, guide };
}
function stateAt(t) {
  const S = F.segs; if (t < 0) return { s: 0, v: 0, h: 0, seg: 'gate', f: 0, vs: 0 };
  let g = S[S.length - 1]; for (const x of S) if (t < x.t0 + x.dur) { g = x; break; }
  const tau = clamp(t - g.t0, 0, g.dur), f = g.dur ? tau / g.dur : 1;
  const v = g.taxi ? (t > F.T ? 0 : 8 + 2 * Math.sin(t * 0.05)) : lerp(g.v0, g.v1, f);
  const s = Math.min(F.D, g.s0 + (g.v0 * tau + (g.v1 - g.v0) * tau * tau / (2 * (g.dur || 1))) * (g.scale || 1));
  let h = g.h(f); let h2 = g.h(Math.min(1, f + 1 / Math.max(1, g.dur)));
  if (g.id === 'descent') { const dT = Math.max(0, S[5].s0 - s); h = Math.min(h, dT * 0.0524); h2 = Math.min(h2, Math.max(0, dT - g.v1) * 0.0524); }
  return { s, v, h, seg: t >= F.T ? 'arrived' : g.id, f, vs: h2 - h };
}
function tForS(s) { // invertir: tiempo en el aire para una distancia
  let lo = F.segs[1].t0, hi = F.segs[5].t0 + F.segs[5].dur; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (stateAt(m).s < s) lo = m; else hi = m; } return (lo + hi) / 2;
}
const flightNo = () => { let h = 0; for (const c of F.o + F.d) h = (h * 31 + c.charCodeAt(0)) % 9000; return 'CV ' + (1000 + h); };
const PHASE = { gate: 'En puerta', taxi: 'Rodaje', roll: 'Carrera de despegue', climb: 'Ascenso', cruise: 'Crucero', descent: 'Descenso', approach: 'Aproximación', land: 'Aterrizaje', taxiin: 'Rodaje a la puerta', arrived: 'Llegada' };

/* clock: simT = anchorSim + (now - anchorReal) * mult */
let clock = { real: Date.now(), sim: 0, mult: 1 };
const simNow = () => clock.sim + (Date.now() - clock.real) / 1000 * clock.mult;
function setSim(t, mult = clock.mult) { clock = { real: Date.now(), sim: t, mult }; saveFlight(); }
function saveFlight() { if (F) store.set('flight', { o: F.o, d: F.d, clock }); }

/* ---------- renderer ---------- */
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(50, 1, 0.3, 400000);
let hiQ = store.get('hiq', true);
const composer = new EffectComposer(renderer); const rPass = new RenderPass(scene, cam); composer.addPass(rPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.38, 0.5, 0.95); composer.addPass(bloom); composer.addPass(new OutputPass());
function cvs(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function rnd(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

/* ---------- airliner model (original, procedural) ---------- */
const ACC = '#ff6a45', NAVY = '#17306e';
function fuselageTex(lit) {
  const [c, x] = cvs(2048, 512); const U = X => (X + 20) / 40 * 2048;
  if (!lit) {
    x.fillStyle = '#f5f7fa'; x.fillRect(0, 0, 2048, 512);
    const g = x.createLinearGradient(0, 160, 0, 352); g.addColorStop(0, '#20408a'); g.addColorStop(.5, NAVY); g.addColorStop(1, '#20408a');
    x.fillStyle = g; x.fillRect(0, 178, 2048, 156);
    x.fillStyle = ACC; x.fillRect(0, 168, 2048, 9); x.fillRect(0, 335, 2048, 9);
    x.fillStyle = '#c9ced8'; x.fillRect(0, 0, U(-19.2), 512);
    x.font = '700 58px Barlow, sans-serif'; x.fillStyle = NAVY; x.textBaseline = 'middle';
    x.font = 'italic 700 64px Barlow, sans-serif'; const NAME = 'Capel Viana', tw = x.measureText(NAME).width * 0.9;
    x.save(); x.translate(U(-1.5), 64); x.scale(0.9, 0.9); x.fillText(NAME, 0, 0); x.restore();
    x.save(); x.translate(U(-1.5) + tw, 512 - 64); x.rotate(Math.PI); x.scale(0.9, 0.9); x.fillText(NAME, 0, 0); x.restore();
    x.font = '600 22px Barlow, sans-serif'; x.fillStyle = '#5a6478'; x.fillText('AIRLINES', U(-1.5) + tw + 14, 70);
    x.save(); x.translate(U(-1.5) - 14, 512 - 70); x.rotate(Math.PI); x.fillText('AIRLINES', 0, 0); x.restore();
    x.font = '600 26px Barlow, sans-serif'; x.fillText('EC-CVA', U(-15.5), 150); x.save(); x.translate(U(-15.5) + 90, 512 - 150); x.rotate(Math.PI); x.fillText('EC-CVA', 0, 0); x.restore();
    x.strokeStyle = 'rgba(60,70,90,.35)'; x.lineWidth = 2;
    for (const X of [13.2, 6, -8.5, -15.5]) for (const y of [96, 512 - 140]) { x.beginPath(); x.roundRect(U(X), y, 22, 44, 6); x.stroke(); }
  } else { x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 512); }
  for (const y of [110, 512 - 124]) for (let X = 12.4; X > -14.5; X -= 0.52) {
    if (Math.abs(X - 6.2) < 0.7 || Math.abs(X + 8.3) < 0.7) continue;
    x.fillStyle = lit ? `rgb(255,${190 + (X * 7 % 40) | 0},120)` : '#22304a'; x.beginPath(); x.roundRect(U(X), y, 11, 14, 4); x.fill();
  }
  x.fillStyle = lit ? '#334' : '#141c2c';
  for (const s of [1, -1]) { const y0 = s > 0 ? 66 : 512 - 66; x.beginPath(); x.moveTo(U(16.6), y0 - 18 * s); x.lineTo(U(18.1), y0 - 6 * s); x.lineTo(U(18.1), y0 + 18 * s); x.lineTo(U(16.7), y0 + 16 * s); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
}
function fuselageGeo() {
  const N = 90, M = 44, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, X = -20 + 40 * u; let r = 2, yc = 0;
    if (X > 13) { const k = (X - 13) / 7; r = 2 * Math.pow(Math.max(0, 1 - k * k), 0.5) * (1 - 0.06 * k); yc = -0.5 * k * k; }
    if (X < -7) { const k = (-7 - X) / 13; r = 2 * (1 - 0.86 * Math.pow(k, 1.5)); yc = 1.35 * Math.pow(k, 1.6); }
    r = Math.max(r, 0.04);
    for (let j = 0; j <= M; j++) { const th = j / M * Math.PI * 2; pos.push(X, yc + Math.cos(th) * r * 1.04, Math.sin(th) * r); uv.push(u, j / M); }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const AF = [[1, 0], [.8, .03], [.55, .055], [.3, .068], [.12, .06], [.03, .04], [0, .012], [.01, -.012], [.06, -.03], [.25, -.04], [.55, -.03], [.8, -.014]];
function loft(secs) { // secs: arrays of Vector3 (closed rings, same length)
  const n = secs[0].length, pos = [], idx = [];
  secs.forEach(s => s.forEach(p => pos.push(p.x, p.y, p.z)));
  for (let k = 0; k < secs.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const cap = (k, flip) => { const ci = pos.length / 3; const ctr = secs[k].reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / n); pos.push(ctr.x, ctr.y, ctr.z); for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; flip ? idx.push(ci, a, b) : idx.push(ci, b, a); } };
  cap(0, false); cap(secs.length - 1, true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const wingSec = (xle, c, y, z, t = 1) => AF.map(([a, b]) => new THREE.Vector3(xle - a * c, y + b * c * t, z));
const finSec = (xle, c, y, t = 1) => AF.map(([a, b]) => new THREE.Vector3(xle - a * c, y, b * c * t));
function mirrorZ(g) { const m = g.clone(); m.scale(1, 1, -1); const ix = m.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } m.computeVertexNormals(); return m; }
function finTex() {
  const [c, x] = cvs(512, 512); const g = x.createLinearGradient(0, 512, 512, 0); g.addColorStop(0, NAVY); g.addColorStop(.55, '#2a57b8'); g.addColorStop(1, ACC);
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  x.fillStyle = '#fff'; x.beginPath(); x.arc(250, 300, 62, 0, 7); x.fill(); x.fillStyle = ACC; x.beginPath(); x.arc(250, 300, 40, 0, 7); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 10; for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(250, 300, 92 + i * 26, -2.4, -0.7); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function planarUV(g) { g.computeBoundingBox(); const b = g.boundingBox, p = g.attributes.position, uv = []; for (let i = 0; i < p.count; i++) uv.push((p.getX(i) - b.min.x) / (b.max.x - b.min.x), (p.getY(i) - b.min.y) / (b.max.y - b.min.y)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
function glowTex(col = '255,255,255') { const [c, x] = cvs(64, 64); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(.25, `rgba(${col},.6)`); g.addColorStop(1, `rgba(${col},0)`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
const GLOW = glowTex();

function buildPlane() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshStandardMaterial({ map: fuselageTex(false), emissiveMap: fuselageTex(true), emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, roughness: .38, metalness: .12 });
  body.add(new THREE.Mesh(fuselageGeo(), paint));
  const wingM = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: .45, metalness: .2, side: THREE.DoubleSide });
  const wingR = loft([wingSec(4.6, 9, -1.05, 1.6, 1.6), wingSec(1.7, 5.4, -0.55, 6.8, 1.35), wingSec(-5.1, 1.8, 0.75, 19, 1.1)]);
  const wlS = (xle, c, y, z) => AF.map(([a, b]) => new THREE.Vector3(xle - a * c, y, z + b * c * 0.9));
  const wlR = loft([wlS(-5.1, 1.8, 0.7, 19), wlS(-5.35, 1.5, 1.25, 19.22), wlS(-5.75, 1.15, 2.1, 19.4)]);
  const stabR = loft([wingSec(-13.7, 4.4, 0.85, 0.5, 1.2), wingSec(-17.9, 1.6, 1.45, 7.6, 1)]);
  for (const g of [wingR, wlR, stabR]) { body.add(new THREE.Mesh(g, wingM)); body.add(new THREE.Mesh(mirrorZ(g), wingM)); }
  const wlTip = new THREE.MeshStandardMaterial({ color: ACC, roughness: .4, side: THREE.DoubleSide });
  const tipR = loft([wlS(-5.75, 1.15, 2.1, 19.4), wlS(-6.2, 0.8, 2.95, 19.55)]); body.add(new THREE.Mesh(tipR, wlTip), new THREE.Mesh(mirrorZ(tipR), wlTip));
  const fin = loft([finSec(-11.4, 7.4, 1.0, 1.25), finSec(-14.6, 4.6, 5.0, 1.2), finSec(-17.7, 2.5, 8.6, 1.1)]); planarUV(fin);
  body.add(new THREE.Mesh(fin, new THREE.MeshStandardMaterial({ map: finTex(), roughness: .4, metalness: .1, side: THREE.DoubleSide })));
  // belly fairing
  const fair = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshStandardMaterial({ color: 0x1b3576, roughness: .5 })); fair.scale.set(7, 0.9, 2.1); fair.position.set(0, -1.55, 0); body.add(fair);
  // engines
  const nac = new THREE.LatheGeometry([[0.7, -2.6], [1.0, -2.1], [1.28, -1.0], [1.36, 0.6], [1.3, 1.6], [1.16, 2.15], [1.02, 2.05], [0.98, 1.6]].map(p => new THREE.Vector2(...p)), 40); nac.rotateZ(-Math.PI / 2);
  const nacM = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: .3, metalness: .25, side: THREE.DoubleSide });
  const lipM = new THREE.MeshStandardMaterial({ color: 0xb8c0cc, roughness: .2, metalness: .9 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x1a1f28, roughness: .6, metalness: .5 });
  const fans = [];
  for (const z of [6.4, -6.4]) {
    const e = new THREE.Group(); e.position.set(2.6, -2.15, z);
    e.add(new THREE.Mesh(nac, nacM));
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.07, 8, 40), lipM); lip.rotation.y = Math.PI / 2; lip.position.x = 2.12; e.add(lip);
    const fan = new THREE.Group(); fan.position.x = 1.55;
    const disk = new THREE.Mesh(new THREE.CircleGeometry(1.0, 32), darkM); disk.rotation.y = Math.PI / 2; disk.position.x = -0.08; fan.add(disk);
    const bladeG = new THREE.BoxGeometry(0.04, 0.9, 0.16); bladeG.translate(0, 0.5, 0);
    for (let i = 0; i < 18; i++) { const b = new THREE.Mesh(bladeG, lipM); b.rotation.x = i / 18 * Math.PI * 2; b.rotation.y = 0.5; fan.add(b); }
    const spin = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 20), new THREE.MeshStandardMaterial({ color: 0xeeeeee, metalness: .6, roughness: .25 })); spin.rotation.z = -Math.PI / 2; spin.position.x = 0.25; fan.add(spin);
    e.add(fan); fans.push(fan);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 20), darkM); cone.rotation.z = Math.PI / 2; cone.position.x = -3.0; e.add(cone);
    const py = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.3, 0.28), wingM); py.position.set(-0.6, 1.25, 0); py.rotation.z = -0.08; e.add(py);
    body.add(e);
  }
  // landing gear
  const gear = new THREE.Group(); const strutM = new THREE.MeshStandardMaterial({ color: 0xc7ccd4, metalness: .7, roughness: .3 }), tyreM = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: .9 });
  const wheel = new THREE.CylinderGeometry(0.55, 0.55, 0.42, 20); wheel.rotateX(Math.PI / 2);
  const leg = (x, z, n2) => { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.2, 10), strutM); s.position.y = -2.3; g.add(s); for (const dz of n2 ? [-0.32, 0.32] : [-0.32, 0.32]) for (const dx of n2 ? [0] : [-0.65, 0.65]) { const w = new THREE.Mesh(wheel, tyreM); w.position.set(dx, -3.4, dz); g.add(w); } g.position.set(x, 0, z); gear.add(g); };
  leg(-1.2, 2.9, false); leg(-1.2, -2.9, false); leg(15.2, 0, true); gear.name = 'gear'; body.add(gear);
  // lights
  const sp = (col, x, y, z, s) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); m.position.set(x, y, z); m.scale.setScalar(s); body.add(m); return m; };
  const nav = [sp(0x33ff77, -5.6, 0.8, 19.15, 1.4), sp(0xff3344, -5.6, 0.8, -19.15, 1.4)];
  const strobes = [sp(0xffffff, -5.8, 0.8, 19.2, 5), sp(0xffffff, -5.8, 0.8, -19.2, 5)];
  const beacons = [sp(0xff2222, 2, 2.15, 0, 1.6), sp(0xff2222, 0, -2.3, 0, 1.6)];
  const landing = [sp(0xfff2d8, 3.2, -1.1, 2.6, 4), sp(0xfff2d8, 3.2, -1.1, -2.6, 4)];
  root.userData = { body, paint, fans, gear, strobes, beacons, landing, nav, exhaust: [new THREE.Vector3(-3.6, -2.15, 6.4), new THREE.Vector3(-3.6, -2.15, -6.4)] };
  return root;
}
const plane = buildPlane(); scene.add(plane);
const PU = plane.userData;
const CLEAR = 3.95;

/* ---------- sky & environment ---------- */
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, .95, .85) }, glow: { value: 1 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(300000, 32, 16), new THREE.ShaderMaterial({ uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 vP;uniform vec3 top,hor,bot,sunDir,sunCol;uniform float glow;
  void main(){vec3 d=normalize(vP);float h=d.y;vec3 c=h>0.?mix(hor,top,pow(h,.45)):mix(hor,bot,smoothstep(0.,-.2,h));
  float s=max(dot(d,sunDir),0.);c+=sunCol*(pow(s,900.)*4.+pow(s,10.)*.28*glow+pow(s,80.)*.4);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }` }));
sky.renderOrder = -2; scene.add(sky);
const starGeo = new THREE.BufferGeometry(); { const p = [], r = rnd(7); for (let i = 0; i < 1600; i++) { const v = new THREE.Vector3(r() * 2 - 1, r() * 1.1 - .1, r() * 2 - 1).normalize().multiplyScalar(250000); p.push(v.x, v.y, v.z); } starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); }
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
scene.add(stars);
scene.fog = new THREE.FogExp2(0x9cc4ea, 0.00004);
// night magic: moon, shooting stars, aurora
const moonTex = (() => { const [c, x] = cvs(256, 256); const g = x.createRadialGradient(128, 128, 30, 128, 128, 128); g.addColorStop(0, 'rgba(220,230,255,.5)'); g.addColorStop(1, 'rgba(220,230,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.fillStyle = '#f4f1e6'; x.beginPath(); x.arc(128, 128, 34, 0, 7); x.fill(); x.fillStyle = 'rgba(160,160,170,.35)'; for (const [a, b, r] of [[118, 120, 8], [140, 135, 6], [124, 145, 5], [138, 112, 4]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, fog: false, depthWrite: false, transparent: true, color: new THREE.Color(2.2, 2.2, 2.2) })); moon.scale.setScalar(26000); moon.renderOrder = -1; scene.add(moon);
const shootTex = (() => { const [c, x] = cvs(256, 8); const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,1)'); x.fillStyle = g; x.fillRect(0, 2, 256, 4); return new THREE.CanvasTexture(c); })();
const shoot = new THREE.Sprite(new THREE.SpriteMaterial({ map: shootTex, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, color: new THREE.Color(3, 3, 3) })); shoot.scale.set(30000, 900, 1); shoot.visible = false; scene.add(shoot); let shootT = 5, shootD = null;
const auroraU = { t: { value: 0 }, k: { value: 0 } };
const aurora = new THREE.Mesh(new THREE.CylinderGeometry(150000, 150000, 42000, 64, 1, true, -1.7, 3.4), new THREE.ShaderMaterial({ uniforms: auroraU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
  vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}',
  fragmentShader: '#include <logdepthbuf_pars_fragment>\nuniform float t,k;varying vec2 vUv;void main(){\n#include <logdepthbuf_fragment>\nfloat x=vUv.x*30.;float w=sin(x+t*.4+sin(x*.37-t*.3)*2.5)*.5+.5;float band=smoothstep(0.,.12,vUv.y)*pow(1.-vUv.y,1.6);float edge=smoothstep(0.,.18,vUv.x)*smoothstep(1.,.82,vUv.x);float ray=.55+.45*sin(vUv.x*520.+sin(vUv.x*70.+t*.2)*4.);float r=pow(w,2.2)*band*edge*ray;vec3 c=mix(vec3(.1,1.,.45),vec3(.6,.25,1.),smoothstep(.25,.9,vUv.y));gl_FragColor=vec4(c*r*k*1.6,1.);}' }));
aurora.renderOrder = -1; scene.add(aurora);
const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x4a5a40, 0.9); scene.add(hemi);
const sunL = new THREE.DirectionalLight(0xffffff, 2.2); scene.add(sunL, sunL.target);

function groundTex(kind) {
  const [c, x] = cvs(512, 512), r = rnd(kind === 'land' ? 11 : 5);
  if (kind === 'land') {
    x.fillStyle = '#6f8a4e'; x.fillRect(0, 0, 512, 512);
    const cols = ['#7d9a55', '#9aa860', '#b9ad6a', '#6a8248', '#8a9a5a', '#a8915c', '#5f7a45', '#c2b47a'];
    for (let i = 0; i < 140; i++) { x.fillStyle = cols[(r() * cols.length) | 0]; const w = 20 + r() * 70, h = 20 + r() * 70; x.save(); x.translate(r() * 512, r() * 512); x.rotate((r() - .5) * .5); x.fillRect(-w / 2, -h / 2, w, h); x.restore(); }
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(40,60,30,${.2 + r() * .3})`; x.beginPath(); x.arc(r() * 512, r() * 512, 1 + r() * 3, 0, 7); x.fill(); }
    x.strokeStyle = 'rgba(210,200,180,.45)'; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(r() * 512, 0); x.bezierCurveTo(r() * 512, 170, r() * 512, 340, r() * 512, 512); x.stroke(); }
  } else if (kind === 'lights') {
    x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 7; k++) { const cx = r() * 512, cy = r() * 512, n = 40 + r() * 160, sp = 8 + r() * 30; for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.pow(r(), 2) * sp; x.fillStyle = `rgba(255,${200 + r() * 55 | 0},150,${.5 + r() * .5})`; x.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.5, 1.5); } }
    for (let i = 0; i < 120; i++) { x.fillStyle = 'rgba(255,220,160,.6)'; x.fillRect(r() * 512, r() * 512, 1, 1); }
  } else {
    const g = x.createLinearGradient(0, 0, 512, 512); g.addColorStop(0, '#1d5378'); g.addColorStop(1, '#174a6c'); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 700; i++) { x.strokeStyle = `rgba(255,255,255,${r() * .08})`; x.lineWidth = 1; const X = r() * 512, Y = r() * 512; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + 6 + r() * 10, Y + r() * 2); x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(150, 150); t.anisotropy = maxAniso; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const groundG = new THREE.PlaneGeometry(300000, 300000, 96, 96); groundG.rotateX(-Math.PI / 2);
const landM = new THREE.MeshLambertMaterial({ transparent: true, map: groundTex('land'), emissiveMap: groundTex('lights'), emissive: new THREE.Color(0xffb35c), emissiveIntensity: 0 }), seaM = new THREE.MeshLambertMaterial({ map: groundTex('sea'), transparent: true, opacity: 0 });
function normalTex() { const N = 256, [c, x] = cvs(N, N), img = x.createImageData(N, N), hgt = new Float32Array(N * N), r = rnd(77); const W = []; for (let k = 0; k < 14; k++) W.push([1 + (r() * 9 | 0), (r() * 9 | 0) - 4, r() * 6.28, .5 / (1 + k * .4)]);
  for (let y = 0; y < N; y++) for (let X = 0; X < N; X++) { let v = 0; for (const [a, b, p, amp] of W) v += Math.sin((a * X + b * y) / N * 6.283 + p) * amp; hgt[y * N + X] = v; }
  for (let y = 0; y < N; y++) for (let X = 0; X < N; X++) { const dx = hgt[y * N + (X + 1) % N] - hgt[y * N + (X + N - 1) % N], dy = hgt[((y + 1) % N) * N + X] - hgt[((y + N - 1) % N) * N + X]; const l = Math.hypot(dx, dy, 1), o = (y * N + X) * 4; img.data[o] = (-dx / l * .5 + .5) * 255; img.data[o + 1] = (-dy / l * .5 + .5) * 255; img.data[o + 2] = (1 / l * .5 + .5) * 255; img.data[o + 3] = 255; }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
const seaU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 }, off: { value: 0 }, op: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sky: { value: new THREE.Color() }, sunC: { value: new THREE.Color(1, 1, 1) }, dim: { value: 1 }, nrm: { value: null } }]);
seaU.nrm.value = normalTex();
const seaSM = new THREE.ShaderMaterial({ uniforms: seaU, transparent: true, fog: true, depthWrite: false,
  vertexShader: `#include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; vec4 mvPosition=viewMatrix*vec4(vW,1.); gl_Position=projectionMatrix*mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
  }`,
  fragmentShader: `#include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  uniform float t,off,op,dim; uniform vec3 sunDir,sky,sunC; uniform sampler2D nrm; varying vec3 vW;
  void main(){
  #include <logdepthbuf_fragment>
  vec2 p=vW.xz+vec2(off,0.); vec3 a=texture2D(nrm,p/210.+vec2(t*.013,t*.007)).xyz*2.-1.; vec3 b=texture2D(nrm,p/67.-vec2(t*.02,-t*.011)).xyz*2.-1.;
  vec3 N=normalize(vec3(a.x+b.x*.6,2.2,a.y+b.y*.6)); vec3 V=normalize(cameraPosition-vW);
  float fr=pow(1.-max(dot(N,V),0.),4.); vec3 deep=vec3(.005,.05,.09), scat=vec3(.02,.14,.2);
  vec3 c=mix(deep,scat,clamp(N.x*2.+.4,0.,1.)*.5); c=mix(c,sky*.9,.12+.78*fr);
  float sp=pow(max(dot(reflect(-sunDir,N),V),0.),220.)*5.+pow(max(dot(reflect(-sunDir,N),V),0.),18.)*.15;
  gl_FragColor=vec4(c*dim+sunC*sp,op);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  }` });
const land = new THREE.Mesh(groundG, landM), sea = new THREE.Mesh(groundG, seaSM); land.renderOrder = -3; sea.renderOrder = -2; scene.add(land, sea);
function stripTex() { const [c, x] = cvs(256, 64); x.fillStyle = '#3a3d42'; x.fillRect(0, 0, 256, 64); for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * .05})`; x.fillRect(Math.random() * 256, Math.random() * 64, 2, 2); } x.fillStyle = '#f2f2f2'; x.fillRect(0, 3, 256, 2); x.fillRect(0, 59, 256, 2); x.fillRect(30, 30, 110, 4); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(100, 1); t.anisotropy = maxAniso; t.colorSpace = THREE.SRGBColorSpace; return t; }
const stripG = new THREE.PlaneGeometry(6000, 46); stripG.rotateX(-Math.PI / 2);
const strip = new THREE.Mesh(stripG, new THREE.MeshLambertMaterial({ map: stripTex(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); strip.position.x = 1500; strip.renderOrder = 2; scene.add(strip);
function grassTex() { const [c, x] = cvs(128, 128), r = rnd(41); x.fillStyle = '#5a7838'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 1600; i++) { const g = 60 + r() * 90 | 0; x.fillStyle = `rgba(${g * .62 | 0},${g},${g * .38 | 0},${.25 + r() * .45})`; x.fillRect(r() * 128, r() * 128, 1 + r() * 3, 1 + r() * 2); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(600, 24); t.anisotropy = maxAniso; t.colorSpace = THREE.SRGBColorSpace; return t; }
const vergeG = new THREE.PlaneGeometry(6000, 240); vergeG.rotateX(-Math.PI / 2);
const verge = new THREE.Mesh(vergeG, new THREE.MeshLambertMaterial({ map: grassTex(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); verge.renderOrder = 1; scene.add(verge);
const signTex = {}; const signT = n => signTex[n] || (signTex[n] = (() => { const [c, x] = cvs(96, 64); x.fillStyle = '#121212'; x.fillRect(0, 0, 96, 64); x.strokeStyle = '#ffd23a'; x.lineWidth = 5; x.strokeRect(3, 3, 90, 58); x.fillStyle = '#fff'; x.font = '700 44px Barlow, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 48, 35); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })());
const signs = []; for (let i = 0; i < 28; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: signT(1) })); sp.scale.set(4.2, 2.8, 1); sp.visible = false; scene.add(sp); signs.push(sp); }
const edgeL = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffe9b0 }), 200); scene.add(edgeL);
// clouds: lit puffs in two layers, cover from a smooth weather field
function cloudTex(seed) { const [c, x] = cvs(256, 256), r = rnd(seed); for (let i = 0; i < 36; i++) { const X = 40 + r() * 176, Y = 100 + r() * 80 - (i < 12 ? 22 : 0), R = 18 + r() * 44; const g = x.createRadialGradient(X, Y - R * .4, R * .1, X, Y, R); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.6, 'rgba(238,242,250,.65)'); g.addColorStop(1, 'rgba(210,220,236,0)'); x.fillStyle = g; x.beginPath(); x.arc(X, Y, R, 0, 7); x.fill(); }
  x.globalCompositeOperation = 'source-atop'; const g2 = x.createLinearGradient(0, 110, 0, 210); g2.addColorStop(0, 'rgba(110,125,160,0)'); g2.addColorStop(1, 'rgba(96,110,148,.6)'); x.fillStyle = g2; x.fillRect(0, 0, 256, 256); x.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const CTS = [cloudTex(3), cloudTex(8), cloudTex(13)], CT = CTS[0];
const cloudMs = CTS.map(t => new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
const clouds = []; { const r = rnd(21); for (let i = 0; i < 150; i++) { const s = new THREE.Sprite(cloudMs[i % 3]); const carpet = i >= 70; const sz = carpet ? 2400 + r() * 2800 : 700 + r() * 1500; s.scale.set(sz * 1.7, sz * (carpet ? .7 : 1), 1); s.userData = { x: (r() - .5) * 44000, z: (r() - .5) * 44000, a: carpet ? 2700 + r() * 600 : 1400 + r() * 1300 + (i % 11 === 0 ? 5200 : 0), w: r() }; scene.add(s); clouds.push(s); } }
function weather(lat, lon) { const v = Math.sin(lat * .21 + lon * .13) * Math.cos(lon * .17 - lat * .07) + Math.sin(lat * .05 - lon * .31) * .6; return clamp(.45 + v * .45, .08, .95); }
// contrails
const TRN = 220; const trailGeo = new THREE.BufferGeometry(); const trailPos = new Float32Array(TRN * 2 * 3), trailAge = new Float32Array(TRN * 2).fill(99);
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setAttribute('age', new THREE.BufferAttribute(trailAge, 1));
const trail = new THREE.Points(trailGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { op: { value: 0 }, map: { value: GLOW } },
  vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute float age;varying float vA;void main(){vA=age;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp((3.+age*5.)*300./-mv.z,1.,90.);gl_Position=projectionMatrix*mv;\n#include <logdepthbuf_vertex>\n}',
  fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform sampler2D map;uniform float op;varying float vA;void main(){\n#include <logdepthbuf_fragment>\nfloat a=texture2D(map,gl_PointCoord).a*op*clamp(1.-vA/3.6,0.,1.)*.55;gl_FragColor=vec4(vec3(1.),a);}' }));
trail.frustumCulled = false; scene.add(trail); let trailI = 0;

/* ---------- real terrain (NASA Blue Marble + night lights, bundled with the page) ---------- */
let EARTH = null, NIGHT = null;
const TER_KM = 640, TER_PX = 1024;
const [terC, terX] = cvs(TER_PX, TER_PX), [terNC, terNX] = cvs(TER_PX, TER_PX);
const terTex = new THREE.CanvasTexture(terC), terNTex = new THREE.CanvasTexture(terNC);
for (const t of [terTex, terNTex]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; }
function detailTex() { const [c, x] = cvs(256, 256), r = rnd(31); x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 260; i++) { const v = 90 + r() * 90 | 0; x.fillStyle = `rgba(${v},${v},${v},.5)`; const w = 8 + r() * 40, hh = 8 + r() * 40; x.fillRect(r() * 256 - w / 2, r() * 256 - hh / 2, w, hh); } for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(0,0,0,${r() * .15})`; x.fillRect(r() * 256, r() * 256, 2, 2); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
const terU = { detail: { value: detailTex() }, dAmt: { value: .45 }, nightMap: { value: terNTex }, nightAmt: { value: 0 }, dim: { value: 1 } };
const terM = new THREE.MeshBasicMaterial({ map: terTex });
terM.onBeforeCompile = sh => { Object.assign(sh.uniforms, terU); sh.fragmentShader = 'uniform sampler2D detail, nightMap; uniform float dAmt, nightAmt, dim;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  vec3 dt = texture2D(detail, vMapUv * 160.0).rgb * 2.0;
  diffuseColor.rgb *= mix(vec3(1.0), dt, dAmt);
  vec3 nl = texture2D(nightMap, vMapUv).rgb;
  diffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.85)) * 1.25 * dim + max(nl - vec3(0.06, 0.1, 0.16), 0.0) * nightAmt * 2.2;`); };
const terGeo = new THREE.PlaneGeometry(TER_KM * 1000, TER_KM * 1000, 64, 64); terGeo.rotateX(-Math.PI / 2);
const terrain = new THREE.Mesh(terGeo, terM); scene.add(terrain);
const baseG = new THREE.PlaneGeometry(6e6, 6e6, 64, 64); baseG.rotateX(-Math.PI / 2);
const base = new THREE.Mesh(baseG, new THREE.MeshBasicMaterial({ color: 0x12304d })); scene.add(base);
let terCenter = null, terHdg = 0;
function drawEarth(ctx, img, lat0, lon0, hdg, bg) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = bg; ctx.fillRect(0, 0, TER_PX, TER_PX); if (!img) return;
  const k = TER_PX / TER_KM, kx = 111.32 * Math.cos(lat0 * D2R), ky = 110.57, dlon = 360 / img.width, dlat = 180 / img.height, sh = Math.sin(hdg * D2R), ch = Math.cos(hdg * D2R);
  for (const m of [-360, 0, 360]) { const lonL = -180 + m; if (Math.abs(lon0 - (lonL + 180)) > 200) continue;
    ctx.setTransform(k * sh * dlon * kx, k * ch * dlon * kx, -k * ch * dlat * ky, k * sh * dlat * ky, TER_PX / 2 + k * (sh * (lonL - lon0) * kx + ch * (90 - lat0) * ky), TER_PX / 2 + k * (ch * (lonL - lon0) * kx - sh * (90 - lat0) * ky));
    ctx.drawImage(img, 0, 0); }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
function renderTerrain() { drawEarth(terX, EARTH, L.lat, L.lon, L.hdg, '#12304d'); drawEarth(terNX, NIGHT, L.lat, L.lon, L.hdg, '#000'); terTex.needsUpdate = terNTex.needsUpdate = true; terCenter = toVec(L.lat, L.lon); terHdg = L.hdg; }
function updateTerrain(gy, hv) {
  const dist = terCenter ? gcDist(terCenter, L.pV) * 1000 : 1e9;
  if (dist > 140000 || Math.abs(((L.hdg - terHdg + 540) % 360) - 180) > 4) renderTerrain();
  const d2 = terCenter ? gcDist(terCenter, L.pV) * 1000 : 0;
  const sk = seaU.op.value * 60; terrain.position.set(-d2, gy - 0.6 - sk, 0); base.position.y = gy - 4 - sk;
  terU.nightAmt.value = L.night; terU.dim.value = 1 - L.night * 0.8; terU.dAmt.value = clamp(0.55 - hv / 30000, 0.15, 0.55);
  base.material.color.set(0x12304d).multiplyScalar(1 - L.night * 0.8);
}

/* ---------- sea life (low altitude, over the sea) ---------- */
const seaLife = new THREE.Group(); scene.add(seaLife);
const lifeItems = [];
const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .6 }, o));
const wakeTex = (() => { const [c, x] = cvs(128, 32); const g = x.createLinearGradient(0, 0, 128, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.85)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 12); x.lineTo(128, 20); x.lineTo(0, 32); x.fill(); return new THREE.CanvasTexture(c); })();
function wake(len, wid) { const g = new THREE.PlaneGeometry(len, wid); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false })); m.position.x = -len / 2; m.renderOrder = -1; return m; }
function makeShip() {
  const g = new THREE.Group(), cargo = Math.random() < .6;
  const hullC = [0x8a1f1f, 0x1d2f5c, 0x24343f, 0xf0f0ea][Math.random() * 4 | 0];
  const hull = new THREE.Mesh(new THREE.BoxGeometry(cargo ? 180 : 110, 14, cargo ? 30 : 20), M(hullC)); hull.position.y = 4; g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(cargo ? 15 : 10, 30, 4), M(hullC)); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.scale.set(1, 1, .7); bow.position.set((cargo ? 90 : 55) + 14, 4, 0); g.add(bow);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(30, 22, cargo ? 26 : 16), M(0xf3f3ee)); deck.position.set(cargo ? -70 : -20, 22, 0); g.add(deck);
  const fun = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 14, 10), M([0xff6a45, 0xffc94a, 0x2a57b8][Math.random() * 3 | 0])); fun.position.set(cargo ? -78 : -26, 38, 0); g.add(fun);
  if (cargo) { const cg = new THREE.BoxGeometry(12, 8, 6), cols = [0xd9472b, 0x2b6cd9, 0x2bb673, 0xe5b52b, 0x7a4fd1, 0xe8e8e8]; const inst = new THREE.InstancedMesh(cg, M(0xffffff), 60); const m4 = new THREE.Matrix4(), col = new THREE.Color(); let i = 0; for (let a = 0; a < 10; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 2 && i < 60; c++, i++) { m4.makeTranslation(-40 + a * 13, 15 + c * 8, -10.5 + b * 7); inst.setMatrixAt(i, m4); inst.setColorAt(i, col.setHex(cols[(Math.random() * cols.length) | 0])); } g.add(inst); }
  else { const top = new THREE.Mesh(new THREE.BoxGeometry(70, 12, 18), M(0xffffff)); top.position.set(0, 16, 0); g.add(top); }
  g.add(wake(cargo ? 420 : 300, cargo ? 70 : 50)); return { g, kind: 'barco', pts: 10, speed: 8 };
}
function makeSail() { const g = new THREE.Group(); const h = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 4), M(0xffffff)); h.position.y = 1.5; g.add(h); const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([0, 3, 0, 0, 22, 0, -8, 3, 0, 0, 3, 0, 0, 20, 0, 6, 3, 0], 3)); sg.computeVertexNormals(); g.add(new THREE.Mesh(sg, M(0xfaf6ea, { side: THREE.DoubleSide }))); g.add(wake(60, 12)); g.scale.setScalar(2.2); return { g, kind: 'velero', pts: 15, speed: 4 }; }
const whaleM = M(0x2c3a4c, { roughness: .4 }), bellyM = M(0xa9b4bf);
function makeWhale() {
  const g = new THREE.Group(), b = new THREE.Group(); g.add(b);
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), whaleM); body.scale.set(14, 3.4, 4); b.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), bellyM); belly.scale.set(10, 2.2, 3.2); belly.position.set(2, -1.4, 0); b.add(belly);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(3, .5, 12), whaleM); tail.position.set(-15, .5, 0); tail.name = 'tail'; b.add(tail);
  for (const s of [1, -1]) { const fin = new THREE.Mesh(new THREE.BoxGeometry(5, .4, 4), whaleM); fin.position.set(4, -1.5, 4 * s); fin.rotation.x = .4 * s; b.add(fin); }
  const spout = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); spout.position.set(8, 6, 0); spout.scale.set(6, 14, 1); g.add(spout);
  g.scale.setScalar(2.4); return { g, b, spout, kind: 'ballena', pts: 50, speed: 3 };
}
function makeDolphins() { const g = new THREE.Group(); const ds = []; for (let i = 0; i < 4; i++) { const d = new THREE.Group(); const body = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), M(0x6f8496, { roughness: .35 })); body.scale.set(2.6, .7, .7); d.add(body); const fin = new THREE.Mesh(new THREE.ConeGeometry(.5, 1.2, 4), M(0x6f8496)); fin.position.set(0, .8, 0); d.add(fin); d.position.set(i * 7, 0, (i - 1.5) * 5); d.userData.ph = i * .7; g.add(d); ds.push(d); } g.scale.setScalar(2.4); return { g, ds, kind: 'delfines', pts: 30, speed: 10 }; }
function spawnLife(it, ahead) { const r = Math.random(); Object.assign(it, r < .3 ? makeShip() : r < .5 ? makeSail() : r < .78 ? makeWhale() : makeDolphins()); it.x = ahead ? 900 + Math.random() * 2600 : (Math.random() - .2) * 3000; it.z = (Math.random() < .5 ? -1 : 1) * (130 + Math.random() * 340); it.ph = Math.random() * 10; it.shot = false; it.g.rotation.y = (it.kind === 'barco' || it.kind === 'velero') ? (Math.random() - .5) * 1.2 : Math.random() * 6; seaLife.add(it.g); }
for (let i = 0; i < 22; i++) { const it = {}; spawnLife(it, false); lifeItems.push(it); }
function updateLife(dt, ds, gy, show) {
  seaLife.visible = show; if (!show) return;
  for (const it of lifeItems) {
    it.ph += dt; const fwd = it.speed * dt; it.x += Math.cos(it.g.rotation.y) * fwd - ds; it.z -= Math.sin(it.g.rotation.y) * fwd;
    let y = gy;
    if (it.kind === 'ballena') { const c = (it.ph % 14) / 14; const up = c < .35 ? Math.sin(c / .35 * Math.PI) : 0; y = gy - 5 + up * 6; it.b.rotation.z = up ? Math.cos(c / .35 * Math.PI) * .25 : 0; it.spout.material.opacity = c > .08 && c < .2 ? 1 - Math.abs(c - .14) / .06 : 0; const tl = it.b.getObjectByName('tail'); tl.rotation.z = Math.sin(it.ph * 2) * .3; if (Math.floor(it.ph / 14) % 4 === 3 && c < .35) { y = gy - 10 + Math.sin(c / .35 * Math.PI) * 30; it.b.rotation.z = Math.cos(c / .35 * Math.PI) * .9; } }
    if (it.kind === 'delfines') for (const d of it.ds) { const c = ((it.ph * .8 + d.userData.ph) % 2.4) / 2.4; d.position.y = c < .5 ? Math.sin(c / .5 * Math.PI) * 3 : -2; d.rotation.z = c < .5 ? Math.cos(c / .5 * Math.PI) * .8 : 0; }
    it.g.position.set(it.x, y, it.z);
    if (it.x < -1200) { seaLife.remove(it.g); spawnLife(it, true); }
  }
}
const ray = new THREE.Raycaster(); let downAt = null;
canvas.addEventListener('pointerdown', e => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
let photoReq = null;
canvas.addEventListener('pointerup', e => {
  if (!game || game.mode !== 'safari' || !downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 12 || performance.now() - downAt.t > 450 || !seaLife.visible) return;
  let best = null, bd = 1e9; for (const it of lifeItems) { if (it.shot) continue; const p = it.g.position.clone().project(cam); if (p.z > 1) continue; const sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight; const d = Math.hypot(sx - e.clientX, sy - e.clientY); if (d < 70 && d < bd) { bd = d; best = it; best.sx = sx; best.sy = sy; } }
  if (!best) { blip(300); return; }
  best.shot = true; const bonus = best.kind === 'ballena' && best.b.position.y > 4 ? 2 : 1; const pts = best.pts * bonus; game.score += pts; game.photos++;
  const name = best.kind === 'delfines' ? 'Delfines' : best.kind === 'ballena' ? (bonus > 1 ? '¡Ballena saltando!' : 'Ballena') : best.kind === 'barco' ? 'Barco' : 'Velero';
  photoReq = { x: best.sx, y: best.sy, name, pts }; flash(); blip(1500); hudGame();
});
function takePhoto() {
  const r = photoReq; photoReq = null; const src = renderer.domElement, k = src.width / innerWidth; const [c, x] = cvs(240, 180); const w = 300 * k, h = 225 * k;
  x.drawImage(src, clamp(r.x * k - w / 2, 0, src.width - w), clamp(r.y * k - h / 2, 0, src.height - h), w, h, 0, 0, 240, 180);
  const url = c.toDataURL('image/jpeg', .72); const list = store.get('polaroids', []); list.unshift({ u: url, n: r.name, t: fmtClock(Date.now()), r: F ? `${F.A.code}→${F.B.code}` : '' }); store.set('polaroids', list.slice(0, 12));
  const pe = $('polaroid'); pe.innerHTML = `<img alt="" src="${url}"><b>${r.name}</b><span>+${r.pts} puntos</span>`; pe.classList.remove('on'); void pe.offsetWidth; pe.classList.add('on');
}
$('albumB').onclick = () => { const list = store.get('polaroids', []); dialog(`<h2>Álbum del viaje</h2><p>Tus mejores fotos del safari marino.</p><div class="album">${list.map(p => `<figure><img alt="" src="${p.u}"><figcaption>${p.n.replace(/[<>&]/g, '')}<br><small>${p.r} · ${p.t}</small></figcaption></figure>`).join('')}</div>`, [['Cerrar', 'pri']]); };
function flash() { const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:.8;pointer-events:none;transition:opacity .5s;z-index:4'; document.body.append(f); requestAnimationFrame(() => requestAnimationFrame(() => { f.style.opacity = 0; })); setTimeout(() => f.remove(), 600); }

/* ---------- globe ---------- */
const gScene = new THREE.Scene(); const gCam = new THREE.PerspectiveCamera(40, 1, 1, 5000);
const GR = 100;
const big = renderer.capabilities.maxTextureSize >= 4096;
const [gc, gx] = cvs(big ? 4096 : 2048, big ? 2048 : 1024); const GW = gc.width, GH = gc.height;
const globeTex = new THREE.CanvasTexture(gc); globeTex.colorSpace = THREE.SRGBColorSpace; globeTex.anisotropy = maxAniso;
function drawGlobe() {
  const g = gx.createLinearGradient(0, 0, 0, GH); g.addColorStop(0, '#0f2f52'); g.addColorStop(.5, '#16507e'); g.addColorStop(1, '#0f2f52');
  gx.fillStyle = g; gx.fillRect(0, 0, GW, GH); if (EARTH) gx.drawImage(EARTH, 0, 0, GW, GH);
  gx.strokeStyle = 'rgba(255,255,255,.07)'; gx.lineWidth = GW / 4096 * 2;
  for (let lo = -180; lo <= 180; lo += 15) { const X = (lo + 180) / 360 * GW; gx.beginPath(); gx.moveTo(X, 0); gx.lineTo(X, GH); gx.stroke(); }
  for (let la = -75; la <= 75; la += 15) { const Y = (90 - la) / 180 * GH; gx.beginPath(); gx.moveTo(0, Y); gx.lineTo(GW, Y); gx.stroke(); }
  const P = (lo, la) => [(lo + 180) / 360 * GW, (90 - la) / 180 * GH];
  for (const c of WORLD) {
    gx.beginPath();
    for (const poly of c.p) for (const ring of poly) { let prev = null, off = 0; for (let i = 0; i < ring.length; i += 2) { let lo = ring[i]; if (prev != null) { if (lo - prev > 180) off -= 360; else if (prev - lo > 180) off += 360; } prev = lo; const [X, Y] = P(lo + off, ring[i + 1]); i ? gx.lineTo(X, Y) : gx.moveTo(X, Y); } gx.closePath(); }
    if (!EARTH) { gx.fillStyle = c.n === 'Antarctica' ? '#e8eef2' : '#e2d6b8'; gx.fill('evenodd'); }
    gx.strokeStyle = EARTH ? 'rgba(255,255,255,.28)' : 'rgba(120,96,60,.45)'; gx.lineWidth = GW / 4096 * 1.6; gx.stroke();
  }
  for (const a of AIRPORTS) { const [X, Y] = P(a[4], a[3]); gx.fillStyle = 'rgba(255,90,60,.9)'; gx.beginPath(); gx.arc(X, Y, GW / 4096 * 3.2, 0, 7); gx.fill(); }
  globeTex.needsUpdate = true;
}
const nightTex = new THREE.Texture(); nightTex.colorSpace = THREE.SRGBColorSpace;
const globeU = { day: { value: globeTex }, night: { value: nightTex }, sunDir: { value: new THREE.Vector3(1, 0, 0) } };
const globe = new THREE.Mesh(new THREE.SphereGeometry(GR, 96, 64), new THREE.ShaderMaterial({ uniforms: globeU,
  vertexShader: 'varying vec2 vUv;varying vec3 vN;void main(){vUv=uv;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D day,night;uniform vec3 sunDir;varying vec2 vUv;varying vec3 vN;
  void main(){float d=dot(normalize(vN),sunDir);vec3 dc=texture2D(day,vUv).rgb;vec3 nc=texture2D(night,vUv).rgb;
  float k=smoothstep(-.12,.18,d);vec3 c=mix(dc*.12+max(nc-vec3(.05,.09,.15),0.)*1.8,dc*(.55+.6*max(d,0.)),k);gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }` }));
gScene.add(globe);
const atmo = new THREE.Mesh(new THREE.SphereGeometry(GR * 1.06, 64, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  vertexShader: 'varying vec3 vN;varying vec3 vV;void main(){vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader: 'varying vec3 vN;varying vec3 vV;void main(){float f=pow(1.-abs(dot(vN,vV)),3.)*1.4;f=pow(clamp(dot(vN,vV)+.55,0.,1.),5.)*1.2;gl_FragColor=vec4(.35,.75,1.,1.)*f;}' }));
gScene.add(atmo);
const gStars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: .8 })); gStars.scale.setScalar(0.01); gScene.add(gStars);
const gSun = new THREE.DirectionalLight(0xfff4e0, 2.6); gScene.add(gSun, new THREE.AmbientLight(0x8fa8d8, 0.55));
let routeRest, routeDone, gPlane, gMarks = [];
function labelSprite(txt) { const [c, x] = cvs(256, 96); x.font = '600 54px "Barlow Semi Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(8,16,34,.75)'; x.beginPath(); x.roundRect(28, 14, 200, 68, 20); x.fill(); x.fillStyle = '#fff'; x.fillText(txt, 128, 50); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(10, 3.75, 1); s.renderOrder = 5; return s; }
function arcPts(f0, f1, n) { const pts = []; const lift = Math.min(1, F.Dkm / 4000); for (let i = 0; i <= n; i++) { const f = lerp(f0, f1, i / n); const [la, lo] = toLL(slerp(F.va, F.vb, f)); pts.push(globePos(la, lo, GR + 0.35 + 2.4 * Math.sin(Math.PI * f) * lift)); } return pts; }
function tube(pts, mat) { return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(8, pts.length * 2), 0.32, 8), mat); }
const doneM = new THREE.MeshBasicMaterial({ color: 0x5fe0ff }), restM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55 });
function setupGlobeRoute() {
  for (const m of [routeRest, routeDone, ...gMarks]) if (m) { gScene.remove(m); m.geometry?.dispose(); }
  gMarks = [];
  routeRest = tube(arcPts(0, 1, 96), restM); gScene.add(routeRest); routeDone = null;
  for (const a of [F.A, F.B]) { const p = globePos(a.lat, a.lon, GR + 0.4); const d = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff6a45, blending: THREE.AdditiveBlending, depthWrite: false })); d.position.copy(p); d.scale.setScalar(4); gScene.add(d); gMarks.push(d); const l = labelSprite(a.code); l.position.copy(globePos(a.lat, a.lon, GR + 5)); gScene.add(l); gMarks.push(l); }
  if (!gPlane) { gPlane = plane.clone(true); gPlane.userData = {}; gPlane.scale.setScalar(0.085); gPlane.traverse(o => { if (o.isSprite) o.visible = false; }); gScene.add(gPlane); const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x5fe0ff, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .6 })); halo.scale.setScalar(70); gPlane.add(halo); }
  gPlane.traverse(o => { if (o.name === 'gear') o.visible = false; });
  lastDoneF = -1;
}
let lastDoneF = -1;
function updateGlobe(frac, lat, lon, hdg) {
  if (Math.abs(frac - lastDoneF) > 0.004 && frac > 0.002) { if (routeDone) { gScene.remove(routeDone); routeDone.geometry.dispose(); } routeDone = tube(arcPts(0, frac, Math.max(4, Math.round(96 * frac))), doneM); gScene.add(routeDone); lastDoneF = frac; }
  const lift = Math.min(1, F.Dkm / 4000), r = GR + 0.9 + 2.4 * Math.sin(Math.PI * frac) * lift;
  const p = globePos(lat, lon, r), up = p.clone().normalize();
  const north = new THREE.Vector3(0, 1, 0).sub(up.clone().multiplyScalar(up.y)).normalize();
  const east = north.clone().cross(up).normalize();
  const fwd = north.clone().multiplyScalar(Math.cos(hdg * D2R)).add(east.clone().multiplyScalar(Math.sin(hdg * D2R))).normalize();
  const right = fwd.clone().cross(up);
  gPlane.position.copy(p); gPlane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fwd, up, right));
  return p;
}

/* ---------- cameras & input ---------- */
let camMode = 'chase', orbit = { yaw: 2.4, pitch: 0.18, dist: 70 }, gOrbit = { lat: 30, lon: 0, dist: 300, follow: true, idle: 0 };
const camPos = new THREE.Vector3(-60, 12, 0), camLook = new THREE.Vector3();
const CINE = [[[38, -2, 14], [30, 1, 26], [0, 0, 0]], [[-14, 28, 22], [8, 24, 26], [0, 0, 0]], [[6, -7, 24], [-2, -6, 30], [-2, 0, 6]], [[-80, 6, -50], [-60, 10, -60], [0, 0, 0]], [[22, 3, -6], [24, 4, 6], [-12, 2, 0]], [[-30, 2, 8], [-38, 6, -8], [0, 2, 0]]];
let cineT = 0;
function setCam(m) { camMode = m; document.querySelectorAll('#rail [data-cam]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cam === m)); $('win').classList.toggle('hide', m !== 'window'); if (m === 'cine') cineT = 0; if (m === 'globe') gOrbit.follow = true; store.set('cam', m); }
document.querySelectorAll('#rail [data-cam]').forEach(b => b.onclick = () => { if (game && b.dataset.cam !== 'chase') endGame(); if (lcStage) landSkip = true; setCam(b.dataset.cam); });
const ptrs = new Map(); let pinch0 = 0, lastTap = 0;
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); } if (camMode === 'cine' || camMode === 'chase' || camMode === 'side') { if (!game && ptrs.size === 1 && camMode !== 'chase') { orbit.yaw = Math.atan2(camPos.z, -camPos.x); setCam('orbit'); } } });
canvas.addEventListener('pointermove', e => { const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) zoom(pinch0 / d); pinch0 = d; return; }
  if (game) { game.tz = clamp(game.tz + dx * 0.12, -30, 30); game.ty = clamp(game.ty - dy * 0.12, -16, 16); return; }
  if (camMode === 'globe') { gOrbit.lon -= dx * 0.25 * gOrbit.dist / 300; gOrbit.lat = clamp(gOrbit.lat + dy * 0.25 * gOrbit.dist / 300, -80, 80); gOrbit.follow = false; gOrbit.idle = 0; }
  else if (camMode === 'orbit' || camMode === 'chase') { if (camMode === 'chase') { orbit.yaw = Math.PI; orbit.pitch = 0.2; orbit.dist = 44; setCam('orbit'); } orbit.yaw -= dx * 0.008; orbit.pitch = clamp(orbit.pitch + dy * 0.006, -0.6, 1.3); } });
const up = e => { ptrs.delete(e.pointerId); pinch0 = 0; };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });
function zoom(k) { if (camMode === 'globe') gOrbit.dist = clamp(gOrbit.dist * k, 130, 700); else { if (camMode !== 'orbit') { orbit.yaw = Math.atan2(camPos.z, -camPos.x); setCam('orbit'); } orbit.dist = clamp(orbit.dist * k, 22, 300); } }

/* ---------- GPS ---------- */
const gps = { on: store.get('gps', true), status: 'idle', fix: null, last: null, speed: 0, watch: null, err: '' };
function startGPS() {
  stopGPS(); if (!gps.on) { gps.status = 'off'; return; }
  if (!('geolocation' in navigator)) { gps.status = 'denied'; gps.err = 'Este navegador no ofrece GPS.'; return; }
  gps.status = 'search';
  try {
    gps.watch = navigator.geolocation.watchPosition(p => {
      const c = p.coords, now = p.timestamp || Date.now(); let v = c.speed;
      if ((v == null || isNaN(v)) && gps.last) { const dt = (now - gps.last.t) / 1000; if (dt > 1.5) v = gcDist(toVec(c.latitude, c.longitude), toVec(gps.last.lat, gps.last.lon)) * 1000 / dt; }
      if (v != null && !isNaN(v)) gps.speed = gps.fix ? lerp(gps.speed, v, 0.5) : v;
      gps.last = { t: now, lat: c.latitude, lon: c.longitude };
      gps.fix = { lat: c.latitude, lon: c.longitude, alt: c.altitude, acc: c.accuracy, hdg: c.heading, t: Date.now() }; gps.status = 'ok';
    }, e => { gps.status = e.code === 1 ? 'denied' : 'search'; gps.err = e.code === 1 ? 'Esta vista no permite leer la ubicación; el vuelo se calcula con la hora.' : 'Sin señal todavía. Prueba junto a la ventanilla.'; }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  } catch { gps.status = 'denied'; gps.err = 'Esta vista no permite leer la ubicación; el vuelo se calcula con la hora.'; }
}
function stopGPS() { if (gps.watch != null) try { navigator.geolocation.clearWatch(gps.watch); } catch {} gps.watch = null; }
const gpsLive = () => gps.status === 'ok' && gps.fix && Date.now() - gps.fix.t < 15000 && gps.fix.acc < 5000;
function alongTrack(lat, lon) { const P = toVec(lat, lon), n = F.va.clone().cross(F.vb).normalize(); const Pp = P.clone().sub(n.clone().multiplyScalar(P.dot(n))).normalize(); const ang = Math.atan2(F.va.clone().cross(Pp).dot(n), F.va.dot(Pp)); return clamp(ang * RE * 1000, 0, F.D); }

/* ---------- audio ---------- */
let AC = null, eng = null, sound = store.get('snd2', true), music = store.get('mus', true), voice = store.get('voz', true), autoLand = store.get('lcam', true);
let master = null, musBus = null, sfxBus = null, rev = null, noiseBuf = null, duck = 0;
function mkNoise(sec, brown) { const len = AC.sampleRate * sec | 0, b = AC.createBuffer(1, len, AC.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; } return b; }
function audioOn() {
  if (AC) { if (AC.state !== 'running') AC.resume?.(); return; } try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = AC.createGain(); master.gain.value = 0.9; const comp = AC.createDynamicsCompressor(); master.connect(comp).connect(AC.destination);
  sfxBus = AC.createGain(); sfxBus.connect(master); musBus = AC.createGain(); musBus.gain.value = 0; musBus.connect(master);
  rev = AC.createDelay(1); rev.delayTime.value = .33; const fb = AC.createGain(); fb.gain.value = .38; const rlp = AC.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 2400; rev.connect(rlp).connect(fb).connect(rev); rlp.connect(musBus);
  noiseBuf = mkNoise(2, false); const brown = mkNoise(3, true);
  const src = b => { const x = AC.createBufferSource(); x.buffer = b; x.loop = true; x.start(); return x; };
  const engG = AC.createGain(); engG.gain.value = 0; engG.connect(master);
  const rumLP = AC.createBiquadFilter(); rumLP.type = 'lowpass'; rumLP.frequency.value = 260; const rumG = AC.createGain(); src(brown).connect(rumLP).connect(rumG).connect(engG);
  const jetBP = AC.createBiquadFilter(); jetBP.type = 'bandpass'; jetBP.frequency.value = 900; jetBP.Q.value = .6; const jetG = AC.createGain(); src(noiseBuf).connect(jetBP).connect(jetG).connect(engG);
  const w1 = AC.createOscillator(), w2 = AC.createOscillator(); w1.type = 'sine'; w2.type = 'triangle'; const wG = AC.createGain(); wG.gain.value = 0; w1.connect(wG); w2.connect(wG); wG.connect(engG); w1.start(); w2.start();
  const wHP = AC.createBiquadFilter(); wHP.type = 'highpass'; wHP.frequency.value = 500; const wLP = AC.createBiquadFilter(); wLP.type = 'lowpass'; wLP.frequency.value = 3000; const windG = AC.createGain(); src(noiseBuf).connect(wHP).connect(wLP).connect(windG).connect(engG);
  const roarLP = AC.createBiquadFilter(); roarLP.type = 'lowpass'; roarLP.frequency.value = 150; const roarG = AC.createGain(); roarG.gain.value = 0; src(brown).connect(roarLP).connect(roarG).connect(engG);
  const crk = AC.createBiquadFilter(); crk.type = 'bandpass'; crk.frequency.value = 420; crk.Q.value = 1.3; const crkG = AC.createGain(); crkG.gain.value = 0; const lfo = AC.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 11; const lfoG = AC.createGain(); lfoG.gain.value = 0; lfo.connect(lfoG).connect(crkG.gain); lfo.start(); src(noiseBuf).connect(crk).connect(crkG).connect(engG);
  const rmb = AC.createBiquadFilter(); rmb.type = 'lowpass'; rmb.frequency.value = 95; const rmbG = AC.createGain(); rmbG.gain.value = 0; src(brown).connect(rmb).connect(rmbG).connect(engG);
  eng = { engG, rumG, rumLP, jetG, jetBP, w1, w2, wG, windG, roarG, crkG, lfoG, lfo, rmbG, thr: 0, boost: 0 };
}
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { if (sound) audioOn(); }, { passive: true }));
function engineThrust() { const p = L.phase; if (game?.mode === 'land') return game.state === 'roll' ? (game.tdT > 1.5 && game.tdT < 10 ? .95 : .15) : game.state === 'fly' ? .42 + clamp(game.ty, -16, 16) * .012 : .1; if (game) return .55; if (!F || F_preview) return .1;
  if (p === 'gate') return .08; if (p === 'taxi' || p === 'taxiin') return .2; if (p === 'roll') return 1; if (p === 'climb') return L.h < 1000 ? .95 : .8; if (p === 'cruise') return .6; if (p === 'descent') return .25; if (p === 'approach') return .42;
  if (p === 'land') { const tl = L.t - F.segs[5].t0; return tl > 2 && tl < 14 ? .95 : .18; } return 0; }
function updateEngine(dt) { if (!eng) return; eng.thr = lerp(eng.thr, engineThrust(), Math.min(1, dt * .6)); const T = eng.thr, k = clamp(L.v / 250, 0, 1), now = AC.currentTime;
  const win = camMode === 'window' ? 1.25 : camMode === 'globe' ? .5 : 1, on = sound && !document.hidden ? 1 : 0;
  eng.engG.gain.setTargetAtTime(on * win * .9, now, .3);
  eng.rumG.gain.setTargetAtTime(.10 + .35 * T, now, .2); eng.rumLP.frequency.setTargetAtTime(180 + 260 * T, now, .2);
  eng.jetG.gain.setTargetAtTime(.02 + .22 * T * T, now, .2); eng.jetBP.frequency.setTargetAtTime(500 + 1300 * T, now, .3);
  eng.w1.frequency.setTargetAtTime(95 + 160 * T, now, .4); eng.w2.frequency.setTargetAtTime(1800 + 1700 * T, now, .4); eng.wG.gain.setTargetAtTime(.004 + .016 * T, now, .3);
  eng.windG.gain.setTargetAtTime(.01 + .07 * k * k, now, .3);
  const lg = game?.mode === 'land', ground = lg ? game.state === 'roll' : (L.h < 2 && ['taxi', 'roll', 'land', 'taxiin', 'gate'].includes(L.phase)), vv = lg ? game.v : L.v;
  const bst = lg ? (game.state === 'roll' && game.tdT < 9 ? 1 : 0) : (!game && (L.phase === 'roll' || (L.phase === 'climb' && L.h < 700) || (L.phase === 'land' && L.t - F.segs[5].t0 < 12))) ? 1 : 0; eng.boost = lerp(eng.boost, bst, Math.min(1, dt * 1.4));
  eng.roarG.gain.setTargetAtTime(1.1 * eng.boost * T, now, .25); eng.crkG.gain.setTargetAtTime(.05 * eng.boost, now, .2); eng.lfoG.gain.setTargetAtTime(.06 * eng.boost, now, .2); eng.lfo.frequency.setTargetAtTime(8 + Math.random() * 9, now, .05);
  eng.rmbG.gain.setTargetAtTime(ground ? .08 + .6 * clamp(vv / 80, 0, 1) : 0, now, .15); }
function thump(vol) { if (!sound || !AC) return; const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(38, t + .1); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .14); o.connect(g).connect(sfxBus); o.start(t); o.stop(t + .16); noiseHit(t, .07, vol * .5, 'lowpass', 260); }
function sayNow(txt, rate = 1.12) { if (!voice || !sound || !hasTTS) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = 'es-ES'; if (esVoice) u.voice = esVoice; u.rate = rate; u.pitch = .9; speechSynthesis.speak(u); } catch {} }
function ding() { if (!sound || !AC) return; [[784, 0], [587, .55]].forEach(([f, t]) => { for (const [m, v] of [[1, .16], [2.01, .05], [3, .02]]) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = f * m; const t0 = AC.currentTime + t; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(v, t0 + .015); g.gain.exponentialRampToValueAtTime(.0005, t0 + 1.6); o.connect(g).connect(sfxBus); o.start(t0); o.stop(t0 + 1.7); } }); }
function blip(f = 1200) { if (!sound || !AC) return; const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(f, AC.currentTime); o.frequency.exponentialRampToValueAtTime(f * 1.6, AC.currentTime + .12); g.gain.setValueAtTime(.15, AC.currentTime); g.gain.exponentialRampToValueAtTime(.001, AC.currentTime + .25); o.connect(g).connect(sfxBus); o.start(); o.stop(AC.currentTime + .3); }
function noiseHit(t0, dur, vol, type, f, q = 1, dest = sfxBus) { const x = AC.createBufferSource(); x.buffer = noiseBuf; const bf = AC.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q; const g = AC.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0005, t0 + dur); x.connect(bf).connect(g).connect(dest); x.start(t0, Math.random() * 1.5); x.stop(t0 + dur + .05); }
function touchdownSnd() { if (!sound || !AC) return; const t = AC.currentTime; [0, .35].forEach((d, i) => { noiseHit(t + d, .55, .45, 'bandpass', 1400 + i * 300, 6); const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(70, t + d); o.frequency.exponentialRampToValueAtTime(35, t + d + .4); g.gain.setValueAtTime(.6, t + d); g.gain.exponentialRampToValueAtTime(.001, t + d + .5); o.connect(g).connect(sfxBus); o.start(t + d); o.stop(t + d + .6); }); }
function applause(sec = 7) { if (!sound || !AC) return; const t = AC.currentTime, n = sec * 60 | 0;
  for (let i = 0; i < n; i++) { const u = i / n, at = t + u * sec + Math.random() * .1, env = Math.min(1, u * 5) * Math.pow(1 - u, 1.3); noiseHit(at, .05 + Math.random() * .05, .1 * env * (.5 + Math.random()), 'bandpass', 900 + Math.random() * 1800, 1.2); }
  const x = AC.createBufferSource(); x.buffer = noiseBuf; x.loop = true; const bf = AC.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1500; bf.Q.value = .5; const g = AC.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.06, t + 1); g.gain.linearRampToValueAtTime(0, t + sec); x.connect(bf).connect(g).connect(sfxBus); x.start(t); x.stop(t + sec + .1);
  const o = AC.createOscillator(), og = AC.createGain(); o.frequency.setValueAtTime(1800, t + 1.2); o.frequency.linearRampToValueAtTime(2600, t + 1.5); o.frequency.linearRampToValueAtTime(1900, t + 1.9); og.gain.setValueAtTime(0, t + 1.2); og.gain.linearRampToValueAtTime(.035, t + 1.3); og.gain.linearRampToValueAtTime(0, t + 1.95); o.connect(og).connect(sfxBus); o.start(t + 1.2); o.stop(t + 2); }
// generative music: calm cabin pads, arcade beat for the adventure, marimba for the safari
const MUS = { mode: null, step: 0, next: 0 };
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function tone(type, m, t, dur, vol, att = .01, send = 0) { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = mtof(m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(.0003, t + dur); o.connect(g).connect(musBus); if (send) { const sg = AC.createGain(); sg.gain.value = send; g.connect(sg).connect(rev); } o.start(t); o.stop(t + dur + .05); }
const PROG = { calm: [[53, 57, 60, 64], [57, 60, 64, 67], [50, 53, 57, 60], [48, 52, 55, 62]], arcade: [[45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50]], safari: [[48, 52, 55], [53, 57, 60], [55, 59, 62], [48, 52, 55]] };
function musicMode() { if (!music || !sound || document.hidden) return null; if (game) return game.mode === 'land' ? null : game.mode === 'safari' ? 'safari' : 'arcade'; return 'calm'; }
function musicTick() {
  if (!AC || AC.state !== 'running') return; const mode = musicMode(), now = AC.currentTime;
  musBus.gain.setTargetAtTime(mode ? (duck > now ? .3 : 1) * (mode === 'calm' ? .5 : .55) : 0, now, .5);
  if (mode !== MUS.mode) { MUS.mode = mode; MUS.step = 0; MUS.next = now + .15; }
  if (!mode) return;
  const spb = mode === 'calm' ? 60 / 70 / 2 : mode === 'arcade' ? 60 / 132 / 4 : 60 / 104 / 2;
  if (MUS.next < now) MUS.next = now + .05;
  while (MUS.next < now + .3) { const t = MUS.next, st = MUS.step, P = PROG[mode];
    if (mode === 'calm') { const ch = P[Math.floor(st / 16) % 4];
      if (st % 16 === 0) { ch.forEach((m, i) => tone('triangle', m, t + i * .05, spb * 16 + 1.5, .03, 1.6, .3)); tone('sine', ch[0] - 12, t, spb * 16, .07, .8); }
      if (st % 2 === 0 && Math.random() < .45) { const pent = [0, 2, 4, 7, 9]; tone('sine', ch[0] + 12 + pent[Math.random() * 5 | 0] + (Math.random() < .3 ? 12 : 0), t, 2.2, .04, .005, .55); }
    } else if (mode === 'arcade') { const ch = P[Math.floor(st / 16) % 4], q = st % 16;
      if (q % 4 === 0) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + .15); g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(.001, t + .2); o.connect(g).connect(musBus); o.start(t); o.stop(t + .22); }
      if (q === 4 || q === 12) noiseHit(t, .14, .16, 'bandpass', 1800, .8, musBus);
      if (q % 2 === 1) noiseHit(t, .04, .05, 'highpass', 7000, 1, musBus);
      if (q % 2 === 0) tone('square', ch[0] - 12 + (q % 8 === 6 ? 12 : 0), t, spb * 1.8, .04, .005);
      tone('triangle', ch[q % 3] + 12 + (q >= 8 ? 12 : 0), t, spb * 1.5, .025, .003, .2);
    } else { const bar = Math.floor(st / 8) % 4, ch = P[bar], q = st % 8, mel = [0, 4, 7, 9, 7, 4, 2, 4];
      if (q % 2 === 0) tone('sine', ch[0] - 12, t, .5, .07, .005);
      if (Math.random() < .7) { const m = ch[0] + 12 + mel[(st + bar) % 8]; tone('sine', m, t, .35, .055, .002, .3); tone('sine', m + 24, t, .12, .012, .002); }
      if (q % 2 === 1) noiseHit(t, .05, .035, 'highpass', 5000, 1, musBus);
    }
    MUS.step++; MUS.next += spb; }
}
setInterval(musicTick, 90);
// captain announcements and route guide cards (with Spanish speech when the phone has a voice)
let esVoice = null; const hasTTS = 'speechSynthesis' in window;
function pickVoice() { const vs = speechSynthesis.getVoices() || []; esVoice = vs.find(v => v.lang === 'es-ES' && /jorge|pablo|alvaro|diego|enrique|male/i.test(v.name)) || vs.find(v => v.lang === 'es-ES') || vs.find(v => (v.lang || '').startsWith('es')) || null; }
if (hasTTS) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
const captQ = []; let captBusy = false, captTO = 0;
function announce(m) { captQ.push(m); if (captQ.length > 3) captQ.splice(0, captQ.length - 3); if (!captBusy) nextCapt(); }
const captain = (text, speak = text) => announce({ kind: 'capt', title: 'Comandante · Capel Viana Airlines', text, speak });
function nextCapt() {
  const m = captQ.shift(), card = $('capt'); if (!m) { captBusy = false; card.classList.remove('on'); return; } captBusy = true;
  card.className = 'glass ' + m.kind; card.querySelector('.ct').textContent = m.title; card.querySelector('.cx').textContent = m.text; card.querySelector('.cg').textContent = m.tag || ''; void card.offsetWidth; card.classList.add('on');
  const done = () => { clearTimeout(captTO); captTO = setTimeout(() => { card.classList.remove('on'); setTimeout(nextCapt, 700); }, 1400); };
  const minMs = Math.max(5500, m.text.length * 60);
  if (m.kind === 'capt') ding(); else blip(900);
  if (voice && sound && hasTTS && m.speak) {
    setTimeout(() => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(m.speak); u.lang = 'es-ES'; if (esVoice) u.voice = esVoice; u.rate = m.kind === 'capt' ? .98 : 1.02; u.pitch = m.kind === 'capt' ? .85 : 1; let ended = false; const fin = () => { if (!ended) { ended = true; done(); } }; u.onend = fin; u.onerror = fin; if (AC) duck = AC.currentTime + Math.max(4, m.speak.length * .075); speechSynthesis.speak(u); captTO = setTimeout(fin, minMs + m.speak.length * 80); } catch { captTO = setTimeout(done, minMs); } }, m.kind === 'capt' ? 1500 : 300);
  } else captTO = setTimeout(done, minMs);
}
$('capt').onclick = () => { if (hasTTS) speechSynthesis.cancel(); clearTimeout(captTO); $('capt').classList.remove('on'); setTimeout(nextCapt, 500); };
function localTime(ap, ms) { const tz = tzOf(ap.code, ap.country); try { return new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: tz || undefined }).format(new Date(ms)); } catch { return fmtClock(ms); } }
const durSay = sec => { const m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60), r = m % 60; return (h ? `${h} ${h === 1 ? 'hora' : 'horas'}` : '') + (h && r ? ' y ' : '') + (r ? `${r} minutos` : ''); };
const greet = () => { const hr = new Date().getHours(); return hr < 13 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches'; };
/* ---------- flight events: captain, route guide, landing ---------- */
let ann = {}, landSkip = false, lcStage = 0, rehearsal = null;
function onPhase(p, prev) {
  if (F_preview) return;
  const m = PHASE_MSG[p]; const msg = typeof m === 'function' ? m() : m;
  if (p === 'cruise' || p === 'descent') landSkip = false;
  if (p === 'taxi') captain('Tripulación de cabina, puertas en automático y comprobación cruzada. Iniciamos el rodaje hacia la pista.');
  else if (p === 'roll') { toast(msg); captain('Tripulación, despegue autorizado. ¡Allá vamos!'); }
  else if (p === 'climb') toast(msg);
  else if (p === 'cruise' && prev === 'climb') captain(`Ya estamos en crucero a ${fmtN(Math.round(L.h / 100) * 100)} metros, a unos ${spdTxt(L.v)}. Fuera hace ${Math.round(15 - 6.5 * Math.min(L.h, 11000) / 1000)} °C. Os avisaré cuando pasemos por sitios interesantes.`, `Señoras y señores, ya estamos en crucero, a ${fmtN(Math.round(L.h / 100) * 100)} metros de altitud. Fuera la temperatura es de ${Math.abs(Math.round(15 - 6.5 * Math.min(L.h, 11000) / 1000))} grados bajo cero. Les iré avisando cuando pasemos por lugares interesantes.`);
  else if (p === 'descent' && (prev === 'cruise' || prev === 'climb')) captain(`Iniciamos el descenso hacia ${F.B.city}. Volved a vuestros asientos y abrochaos el cinturón. En ${F.B.city} son las ${localTime(F.B, Date.now())}.`, `Señoras y señores, iniciamos el descenso hacia ${F.B.city}. Por favor, vuelvan a sus asientos y abróchense el cinturón. La hora local en ${F.B.city} es las ${localTime(F.B, Date.now())}.`);
  else if (p === 'approach' && prev === 'descent') captain('Tripulación de cabina, ocupen sus puestos para el aterrizaje.');
  else if (p === 'land' && prev === 'approach') touchdown();
  else if (p === 'taxiin' && rehearsal) setTimeout(() => rehearsal && dialog('<h2>¡Aterrizaje completado!</h2><p>¿Volvemos a tu vuelo donde lo dejaste?</p>', [['Quedarme aquí', '', () => { rehearsal = null; }], ['Volver a mi vuelo', 'pri', endRehearsal]]), 9000);
}
function touchdown() {
  touchdownSnd(); smokeT = 1.2; if (!game) { setTimeout(() => { applause(7); confetti(); banner(`¡Bienvenidos a ${F.B.city}!`, `Hora local ${localTime(F.B, Date.now())}`); }, 2200); }
  setTimeout(() => captain(`Bienvenidos a ${F.B.city}. Son las ${localTime(F.B, Date.now())}, hora local. Permaneced sentados hasta que el avión se detenga. Gracias por volar con Capel Viana Airlines.`, `Señoras y señores, bienvenidos a ${F.B.city}. Son las ${localTime(F.B, Date.now())}, hora local. Por favor, permanezcan sentados con el cinturón abrochado hasta que el avión se detenga por completo. En nombre de toda la tripulación, gracias por volar con Capel Viana Airlines.`), 10000);
}
function flightEvents() {
  if (F_preview || !F) return;
  if (!ann.c3k && L.phase === 'climb' && L.h > 3000) { ann.c3k = true; const rem = remaining(); captain(`Hemos despegado de ${F.A.city}. Seguimos subiendo hacia los ${fmtN(Math.round(F.Hc / 100) * 100)} metros. Llegada a ${F.B.city} a las ${localTime(F.B, Date.now() + rem * 1000)}, hora local.`, `Señoras y señores, les habla de nuevo el comandante. Hemos despegado de ${F.A.city} y seguimos ascendiendo hasta nuestra altitud de crucero de ${fmtN(Math.round(F.Hc / 100) * 100)} metros. Llegaremos a ${F.B.city} hacia las ${localTime(F.B, Date.now() + rem * 1000)}, hora local.`); }
  if (!ann.half && L.phase === 'cruise' && L.s > F.D / 2 && F.Dkm > 600) { ann.half = true; const km = fmtN(Math.round((F.D - L.s) / 10000) * 10); captain(`¡Ya llevamos la mitad del viaje! Quedan unos ${km} km hasta ${F.B.city}, más o menos ${fmtDur(remaining() - 900)}.`, `Ya hemos recorrido la mitad del camino. Nos quedan unos ${km} kilómetros hasta ${F.B.city}, aproximadamente ${durSay(remaining() - 900)}.`); }
  if (!['climb', 'cruise', 'descent', 'approach'].includes(L.phase)) return;
  for (const it of F.guide) { if (it.done) continue; if (L.s > it.s + 150000) { it.done = true; continue; }
    const lead = it.g[4] === 'c' || it.g[4] === 'w' ? 35000 : 60000; if (L.s >= it.s - lead) { if (game || captQ.length > 1) break; it.done = true; guideCard(it); break; } }
}
const KIND = { c: 'Ciudad', m: 'Montañas', a: 'Agua', i: 'Isla', d: 'Región', w: 'Maravilla' };
function sideOf(g) { const d = gcDist(toVec(L.lat, L.lon), toVec(g[1], g[2])); if (d < Math.max(20, g[3] * .75)) return g[3] > 120 ? 'Sobrevolando' : 'Justo debajo'; const rb = ((bearing(L.lat, L.lon, g[1], g[2]) - L.hdg) % 360 + 540) % 360 - 180; return Math.abs(rb) < 25 ? 'Delante' : Math.abs(rb) > 155 ? 'Detrás' : rb > 0 ? 'A la derecha' : 'A la izquierda'; }
function guideCard(it) { const g = it.g, side = sideOf(g); it.side = side; const where = { 'Sobrevolando': 'Estamos sobrevolando', 'Justo debajo': 'Justo debajo de nosotros', 'Delante': 'Justo delante', 'Detrás': 'Detrás de nosotros', 'A la derecha': 'A la derecha', 'A la izquierda': 'A la izquierda' }[side];
  announce({ kind: 'guide', title: g[0], tag: `${side} · ${KIND[g[4]] || ''}`, text: g[5], speak: `${where}: ${g[0]}. ${g[5]}` }); }
function guideList() {
  if (!F || !F.guide.length) { dialog('<h2>Guía de ruta</h2><p>En esta ruta no tengo lugares destacados guardados. ¡Disfruta de las nubes!</p>', [['Cerrar', 'pri']]); return; }
  const rows = F.guide.map(it => { const g = it.g, past = it.done || L.s > it.s + 20000; let when = ''; if (!past) { const dt = (tForS(Math.min(it.s, F.D - 1)) - L.t); when = dt < 90 ? 'ahora' : `en ${fmtDur(dt)}`; }
    return `<div class="gi${past ? ' past' : ''}"><div><b>${g[0]}</b><span>${KIND[g[4]] || ''}${it.side ? ' · ' + it.side.toLowerCase() : ''}</span></div><em class="num">${past ? 'visto' : when}</em><p>${g[5]}</p></div>`; }).join('');
  dialog(`<h2>Guía de ruta</h2><p>Lo que vas a ver entre ${F.A.city} y ${F.B.city}. Te aviso cuando lleguemos a cada sitio.</p><div class="glist">${rows}</div>`, [['Cerrar', 'pri']]);
}
// landing camera: low chase on final, a fixed spot beside the touchdown zone, then a roll-out chase
let toFix = 0;
function takeoffCam() { const ph = L.phase, gy = land.position.y, V = (x, y, z) => new THREE.Vector3(x, y, z);
  if (ph === 'gate' || ph === 'taxi') { toFix = 0; return null; }
  if (ph === 'roll' && L.v < 50) return { st: 11, t: V(-26, gy + 1.15, 15), l: V(30, gy + 2.2, 1.5), f: 60, lock: true, shake: 1 };
  if ((ph === 'roll' || (ph === 'climb' && toFix && L.s - toFix < 1500)) && (toFix || ph === 'roll')) { if (!toFix) toFix = L.s + 340; return { st: 12, t: V(toFix - L.s, gy + 2.4, 72), l: V(0, 0, 0), f: 30, lock: true, shake: .25 }; }
  return null; }
function landCam() {
  if (!F || game || F_preview || !autoLand || landSkip || camMode === 'window' || camMode === 'globe') { lcStage = 0; $('lcl').classList.remove('on'); return null; }
  const tc = takeoffCam(); if (tc) { tc.snap = tc.st !== lcStage; lcStage = tc.st; $('lcl').classList.add('on'); return tc; }
  const dx = F.segs[5].s0 - L.s, ph = L.phase; let st = 0, r = null; const V = (x, y, z) => new THREE.Vector3(x, y, z);
  if (ph === 'approach' && L.h < 1400 && L.h > 60 && dx > 0) { st = 1; r = { t: V(-62, -1.5, -7), l: V(220, -16, 0), f: 44 }; }
  else if ((ph === 'approach' && L.h <= 60 && dx > 0) || (ph === 'land' && dx > -450)) { st = 2; r = { t: V(dx + 170, land.position.y + 3.2, 58), l: V(0, 0, 0), f: 30, lock: true }; }
  else if (ph === 'land' || (ph === 'taxiin' && L.t - F.segs[6].t0 < 12)) { st = 3; r = { t: V(-30, 3.5, 16), l: V(12, 0, 0), f: 48 }; }
  if (r) { r.snap = st !== lcStage; lcStage = st; $('lcl').classList.toggle('on', true); } else { lcStage = 0; $('lcl').classList.remove('on'); } return r;
}
// approach lights, rabbit strobes, PAPI and runway lights
const ALN = 420, alPos = new Float32Array(ALN * 3), alCol = new Float32Array(ALN * 3); const alG = new THREE.BufferGeometry(); alG.setAttribute('position', new THREE.BufferAttribute(alPos, 3)); alG.setAttribute('color', new THREE.BufferAttribute(alCol, 3));
const alM = new THREE.PointsMaterial({ map: GLOW, size: 9, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const appL = new THREE.Points(alG, alM); appL.frustumCulled = false; appL.visible = false; scene.add(appL);
const rabbit = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: new THREE.Color(3, 3, 3.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); rabbit.scale.setScalar(11); rabbit.visible = false; scene.add(rabbit);
function smokeTex() { const [c, x] = cvs(64, 64); const g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(235,235,235,.9)'); g.addColorStop(1, 'rgba(220,220,220,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
const smokeM = new THREE.SpriteMaterial({ map: smokeTex(), transparent: true, depthWrite: false }); const smokes = []; let smokeT = 0;
let thumpAcc = 0, callV = 0;
function updateTakeoff(dt) {
  const lg = game?.mode === 'land', vv = lg ? game.v : L.v, ground = lg ? game.state === 'roll' : (!game && L.h < 2 && ['taxi', 'roll', 'land', 'taxiin'].includes(L.phase));
  if (ground && vv > 3) { thumpAcc += vv * dt; const gap = 16 + Math.random() * 6; if (thumpAcc > gap) { thumpAcc = 0; const k = clamp(vv / 80, 0, 1); thump(.12 + .38 * k); if (L.phase === 'roll' || lg) buzz(Math.round(10 + 16 * k)); } }
  if (!game) $('speed').classList.toggle('on', L.phase === 'roll' && L.v > 32 || (L.phase === 'climb' && L.h < 60));
  if (!game && !F_preview && L.phase === 'roll') { const calls = [[41, 'Ochenta nudos', '80 nudos'], [66, 'Ve uno', 'V1'], [73, 'Rotación', '¡Rotación!']]; for (const [th, sp, tx] of calls) if (L.v >= th && callV < th) { callV = th; banner(tx, th === 73 ? spdTxt(L.v) : ''); sayNow(sp); } }
  else if (L.phase !== 'roll') callV = 0;
}
function updateLanding(dt, ds) {
  updateTakeoff(dt);
  const lgm = game?.mode === 'land'; const arr = lgm || F && !game && !F_preview && L.s > F.D - 25000 && (L.phase === 'approach' || L.phase === 'land' || L.phase === 'taxiin' || L.phase === 'descent');
  appL.visible = !!arr; if (arr) { const xTh = lgm ? game.x : F.segs[5].s0 - 400 - L.s, gy = land.position.y + 1; let n = 0; const put = (x, z, r, g, b) => { if (n >= ALN) return; alPos.set([x, gy, z], n * 3); alCol.set([r, g, b], n * 3); n++; };
    for (let i = 1; i <= 22; i++) { const x = xTh - i * 30; for (const z of [-4, -2, 0, 2, 4]) put(x, z, 1.6, 1.5, 1.2); if (i === 10) for (let z = -15; z <= 15; z += 2.5) put(x, z, 1.6, 1.5, 1.2); }
    for (let z = -22; z <= 22; z += 4) put(xTh, z, .3, 1.8, .5);
    for (let z = -22; z <= 22; z += 4) put(xTh + 4500, z, 1.8, .2, .15);
    for (let x = 60; x < 4500; x += 60) { put(xTh + x, -23.5, 1.5, 1.4, 1.1); put(xTh + x, 23.5, 1.5, 1.4, 1.1); }
    for (let x = 30; x < 1800; x += 30) put(xTh + x, 0, 1.3, 1.3, 1.3);
    const dev = (lgm ? game.h : L.h) - (xTh + 400) * 0.0524, whites = dev > 25 ? 4 : dev > 8 ? 3 : dev > -8 ? 2 : dev > -25 ? 1 : 0; [0, 1, 2, 3].forEach(i => { const white = i < whites; put(xTh + 300, -32 - i * 9, 1.8, white ? 1.8 : .15, white ? 1.8 : .1); });
    for (; n < ALN; n++) alPos.set([0, -1e6, 0], n * 3);
    alG.attributes.position.needsUpdate = true; alG.attributes.color.needsUpdate = true; alM.size = 4 + L.night * 5; alM.opacity = .55 + L.night * .45;
    const rp = (performance.now() / 1000 * 2) % 1; rabbit.visible = L.phase !== 'taxiin'; rabbit.position.set(xTh - 660 + rp * 630, gy + .5, 0); rabbit.material.opacity = .4 + L.night * .6;
  } else rabbit.visible = false;
  // tyre smoke at touchdown
  if (smokeT > 0) { smokeT -= dt; PU.body.updateMatrixWorld(); for (const z of [2.9, -2.9]) { const s = new THREE.Sprite(smokeM.clone()); s.position.set(-1.2, -3.6, z).applyMatrix4(PU.body.matrixWorld); s.userData = { life: 2.6, g: 0 }; s.scale.setScalar(2); scene.add(s); smokes.push(s); } }
  for (let i = smokes.length - 1; i >= 0; i--) { const s = smokes[i], u = s.userData; u.life -= dt; s.position.x -= ds * .85; s.position.y += dt * .8; const sc = 1.6 + (2.6 - u.life) * 2.6; s.scale.setScalar(sc); s.material.opacity = Math.max(0, u.life / 2.6) * .5; if (u.life <= 0) { scene.remove(s); s.material.dispose(); smokes.splice(i, 1); } }
}
function confetti() { const dpr = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5'; c.width = innerWidth * dpr; c.height = innerHeight * dpr; document.body.append(c); const x = c.getContext('2d');
  const cols = ['#ff6a45', '#ffc94a', '#5fe0ff', '#ffffff', '#7dffa8', '#c08bff']; const P = Array.from({ length: 170 }, () => ({ x: Math.random() * c.width, y: -Math.random() * c.height * .6, vx: (Math.random() - .5) * 2, vy: 2 + Math.random() * 3, r: Math.random() * 6, vr: (Math.random() - .5) * .3, w: 7 + Math.random() * 6, h: 4 + Math.random() * 4, c: cols[Math.random() * 6 | 0] }));
  const t0 = performance.now(); (function step(now) { const el = (now - t0) / 1000; x.clearRect(0, 0, c.width, c.height); x.globalAlpha = clamp(6 - el, 0, 1); for (const q of P) { q.x += q.vx * dpr; q.y += q.vy * dpr; q.vy += .03; q.r += q.vr; x.save(); x.translate(q.x, q.y); x.rotate(q.r); x.fillStyle = q.c; x.fillRect(-q.w * dpr / 2, -q.h * dpr / 2, q.w * dpr, q.h * dpr * Math.abs(Math.cos(q.r * 2))); x.restore(); } if (el < 6.5) requestAnimationFrame(step); else c.remove(); })(t0); }
function rehearse() {
  if (!F || F_preview) return; if (L.src === 'gps') { toast('El ensayo de aterrizaje solo funciona sin GPS: desactívalo un momento en Ajustes.'); return; }
  if (game) endGame(); rehearsal = { ...clock }; landSkip = false; F.guide.forEach(g => { if (g.s > F.D - 40000) g.done = true; }); hideAll(); setSim(tForS(F.segs[5].s0 - 9000), 1); lastPhase = 'approach'; ann.half = ann.c3k = true;
  if (!['chase', 'side', 'orbit', 'cine'].includes(camMode)) setCam('chase'); $('rhb').classList.remove('hide'); toast(`Ensayo de aterrizaje en ${F.B.city}: tomamos tierra en un par de minutos.`, 5000);
}
function endRehearsal() { if (!rehearsal) return; clock = rehearsal; rehearsal = null; store.set('flight', { o: F.o, d: F.d, clock }); $('rhb').classList.add('hide'); hideAll(); lastPhase = null; compute(); lastPhase = L.phase; toast('De vuelta a tu vuelo.'); }


/* ---------- live state ---------- */
const L = { t: 0, s: 0, v: 0, h: 0, lat: 0, lon: 0, hdg: 0, seg: 'gate', phase: 'gate', src: 'sim', vmax: 0, hmax: 0, vrot: 0, country: null, sun: 0, night: 0, vs: 0 };
let units = store.get('units', 'kmh');
const UN = { kmh: [3.6, 'km/h'], kt: [1.94384, 'nudos'], mph: [2.23694, 'mph'], ms: [1, 'm/s'] };
let lastPhase = null, lastCountry = undefined, lastSync = 0, countryT = 0, groundAlt = null;
let forceSim = store.get('forceSim', 0) > Date.now() - 6 * 3600e3;
function compute() {
  const t = simNow(); let st = stateAt(t);
  L.t = t; L.seg = st.seg; L.vs = st.vs;
  let s = st.s, v = st.v, h = st.h, lat, lon, hdg, src = 'sim';
  if (forceSim && gpsLive() && (gps.speed || 0) > 60) { forceSim = false; store.set('forceSim', 0); }
  if (gpsLive() && !forceSim) {
    src = 'gps'; const fx = gps.fix; lat = fx.lat; lon = fx.lon; v = Math.max(0, gps.speed || 0); s = alongTrack(lat, lon);
    if (fx.alt != null) { if (v < 25) groundAlt = groundAlt == null ? fx.alt : Math.min(groundAlt, fx.alt); h = Math.max(0, fx.alt - (groundAlt ?? 0) * (s < F.D / 2 ? 1 : 0)); } else h = v > 60 ? stateAt(tForS(s)).h : 0;
    hdg = fx.hdg != null && !isNaN(fx.hdg) && v > 3 ? fx.hdg : null;
    if (Date.now() - lastSync > 8000) { lastSync = Date.now();
      if (v > 65 && s > 1500 && s < F.D - 1500) setSim(tForS(s));
      else if (v > 25 && v < 95 && s < 8000 && (L.seg === 'taxi' || L.seg === 'gate')) setSim(F.segs[1].t0 + v / 80 * 36);
      else if (v < 20 && s < 5000 && L.seg !== 'taxi' && L.seg !== 'gate' && t < F.segs[2].t0 + 120) setSim(Math.min(t, F.segs[1].t0 - 5));
      st = stateAt(simNow()); L.seg = st.seg; }
  } else {
    const p = slerp(F.va, F.vb, s / F.D); [lat, lon] = toLL(p);
  }
  if (hdg == null) { const f = clamp(s / F.D, 0, 0.999); const [la2, lo2] = toLL(slerp(F.va, F.vb, Math.min(1, f + 0.002))); hdg = s >= F.D ? bearing(...toLL(slerp(F.va, F.vb, 0.998)), F.B.lat, F.B.lon) : bearing(lat, lon, la2, lo2); }
  let phase = L.seg; if (phase === 'descent' && st.f > 0.7) phase = 'approach';
  if (src === 'gps') { if (v < 2.5 && s < 3000) phase = 'gate'; else if (v < 30 && s < 6000) phase = 'taxi'; else if (v < 30 && s > F.D - 8000) phase = 'taxiin'; }
  Object.assign(L, { s, v, h, lat, lon, hdg, src, phase });
  if (phase === 'climb' && !L.vrot && lastPhase === 'roll') L.vrot = L.vmax;
  if (phase !== 'gate' && phase !== 'arrived') { L.vmax = Math.max(L.vmax, v); L.hmax = Math.max(L.hmax, h); }
  const sun = sunInfo(Date.now() + timeShift); const sv = toVec(sun.lat, sun.lon), pv = toVec(lat, lon); L.sun = Math.asin(clamp(sv.dot(pv), -1, 1)) * R2D; L.sunV = sv; L.pV = pv;
  L.night = clamp((2 - L.sun) / 10, 0, 1);
  if (Date.now() - countryT > 2500) { countryT = Date.now(); L.country = countryAt(lat, lon); }
}

/* ---------- scene update ---------- */
const C = (h) => new THREE.Color(h);
const SKY = { day: [C('#2c6cd0'), C('#a8d0f2'), C('#7da0c0')], dusk: [C('#27386f'), C('#ff9b62'), C('#4a3d4a')], night: [C('#061230'), C('#1c2e57'), C('#0a1222')] };
let seaK = 0, flown = 0, strobeT = 0, game = null, prevHdg = null, bank = 0, envT = 0;
const tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
let visAlt = 0;
function updateScene(dt) {
  const v = L.v, hReal = L.h, tgtAlt = game ? (game.mode === 'safari' ? 95 : game.mode === 'land' ? game.h : game.mode === 'fight' ? 2500 : 420) : hReal; const dA = tgtAlt - visAlt; visAlt += clamp(dA, -Math.max(1500, Math.abs(dA) * 1.2) * dt, Math.max(1500, Math.abs(dA) * 1.2) * dt); if (!game && Math.abs(dA) < 2) visAlt = hReal;
  if (game?.mode === 'land' && game.t > 1.2) visAlt = game.h;
  const h = visAlt; const ds = (game ? (game.mode === 'land' ? game.v : Math.min(v, 110)) : v) * dt; flown += ds;
  // sky colours
  const e = L.sun; const hi = clamp(h / 11000, 0, 1);
  let top, hor, bot;
  const mix3 = (a, b, k) => a.map((c, i) => c.clone().lerp(b[i], k));
  if (e > 8) [top, hor, bot] = SKY.day; else if (e > -2) [top, hor, bot] = mix3(SKY.dusk, SKY.day, (e + 2) / 10); else [top, hor, bot] = mix3(SKY.night, SKY.dusk, clamp((e + 9) / 7, 0, 1));
  top = top.clone().lerp(C('#0b2a6e'), hi * 0.45 * (1 - L.night));
  skyU.top.value.copy(top); skyU.hor.value.copy(hor); skyU.bot.value.copy(bot);
  // sun direction in local frame
  const up = L.pV, north = new THREE.Vector3(0, 1, 0).sub(up.clone().multiplyScalar(up.y)).normalize();
  // math frame: toVec -> x=cos lat cos lon, z = cos lat sin lon, so east is +lon direction
  const eastV = new THREE.Vector3(-Math.sin(L.lon * D2R), 0, Math.cos(L.lon * D2R));
  const hr = L.hdg * D2R; const fwd = north.clone().multiplyScalar(Math.cos(hr)).add(eastV.clone().multiplyScalar(Math.sin(hr))), right = eastV.clone().multiplyScalar(Math.cos(hr)).sub(north.clone().multiplyScalar(Math.sin(hr)));
  const sd = new THREE.Vector3(L.sunV.dot(fwd), L.sunV.dot(up), L.sunV.dot(right)).normalize();
  skyU.sunDir.value.copy(sd); skyU.sunCol.value.set(e < 8 ? 0xffb070 : 0xfff2dc).multiplyScalar(e < -4 ? 0 : 1); skyU.glow.value = e < 10 ? 2.2 : 1;
  const dayI = clamp((e + 4) / 12, 0, 1) * 2.4; if (dayI > L.night * 0.7) { sunL.position.copy(sd).multiplyScalar(1000); sunL.intensity = dayI; sunL.color.set(e < 10 ? 0xffc89a : 0xffffff); } else { sunL.position.set(300, 800, 500); sunL.intensity = L.night * 0.7; sunL.color.set(0x9db4ff); }
  hemi.intensity = 0.55 + 0.45 * (1 - L.night); hemi.color.copy(hor).lerp(C('#ffffff'), .4); hemi.groundColor.set(L.night > .5 ? 0x101828 : 0x55604a);
  stars.material.opacity = L.night * (0.6 + 0.4 * hi);
  { const nN = new THREE.Vector3(Math.cos(hr), 0, -Math.sin(hr)), nE = new THREE.Vector3(Math.sin(hr), 0, Math.cos(hr)); const az = 2.3, el = .5; const md = nN.clone().multiplyScalar(Math.cos(az) * Math.cos(el)).add(nE.clone().multiplyScalar(Math.sin(az) * Math.cos(el))); md.y = Math.sin(el);
    moon.visible = L.night > .2; moon.material.opacity = L.night; moon.position.copy(cam.position).addScaledVector(md.normalize(), 200000);
    const pole = L.lat >= 0 ? nN : nN.clone().negate(); const ak = clamp((Math.abs(L.lat) - 47) / 12, 0, 1) * clamp((L.night - .5) * 2, 0, 1); auroraU.k.value = ak; aurora.visible = ak > .01; auroraU.t.value = performance.now() / 1000; aurora.position.copy(cam.position).add(new THREE.Vector3(0, 24000, 0)); aurora.rotation.y = Math.atan2(pole.x, pole.z);
    shootT -= dt; if (L.night > .6 && shootT <= 0) { shootT = 4 + Math.random() * 9; const a = Math.random() * 6.28; shootD = { p: new THREE.Vector3(Math.cos(a), .35 + Math.random() * .4, Math.sin(a)).normalize().multiplyScalar(180000), v: new THREE.Vector3(Math.sin(a), -.25, -Math.cos(a)).multiplyScalar(90000), l: .9 }; }
    if (shootD) { shootD.l -= dt; shootD.p.addScaledVector(shootD.v, dt); shoot.visible = shootD.l > 0; shoot.position.copy(cam.position).add(shootD.p); shoot.material.rotation = -0.25; shoot.material.opacity = Math.min(1, shootD.l * 2); if (shootD.l <= 0) shootD = null; } }
  // fog & ground
  scene.fog.color.copy(hor); scene.fog.density = 1 / (16000 + h * 7) * (game?.mode === 'land' && LLV[game.level - 1].rain ? 3.2 : 1);
  const gy = -(h + CLEAR);
  land.position.y = gy; sea.position.y = gy + 0.25 + h * 0.003; strip.position.y = gy + 0.08; edgeL.position.y = gy + 0.3;
  const isLand = game?.mode === 'safari' ? false : game?.mode === 'land' || L.country != null || L.phase === 'gate' || L.phase === 'taxi' || L.phase === 'roll' || L.phase === 'land' || L.phase === 'taxiin' || L.phase === 'arrived' || h < 300;
  const procVis = 1 - smooth(clamp((h - 1200) / 2600, 0, 1)); seaK = lerp(seaK, isLand ? 0 : 1, Math.min(1, dt * 1.2));
  seaU.op.value = seaK * procVis; landM.opacity = procVis; land.visible = procVis > 0.01; sea.visible = seaU.op.value > 0.01; { const cover = seaU.op.value > 0.985; land.visible = land.visible && !cover; terrain.visible = base.visible = !cover; } seaU.t.value = performance.now() / 1000; seaU.off.value = flown % 100000; seaU.sunDir.value.copy(sd); seaU.sky.value.copy(hor); seaU.sunC.value.set(e < 8 ? 0xffb37a : 0xfff4e0).multiplyScalar(clamp((e + 2) / 6, 0, 1));
  updateTerrain(gy, h); updateLife(dt, ds, gy, h < 2500 && (!isLand || seaK > .5) && sea.visible);
  for (const m of [landM.map, landM.emissiveMap]) m.offset.x = (flown / 2000) % 1;
  const dim = 1 - L.night * 0.72; landM.emissiveIntensity = L.night * 1.1; landM.color.setScalar(dim); seaU.dim.value = 1 - L.night * .75; strip.material.color.setScalar(Math.max(0.35, dim));
  const nearAp = h < 1500 && (game?.mode === 'land' || (!game && (L.s < 20000 || L.s > F.D - 20000)));
  strip.visible = edgeL.visible = verge.visible = nearAp; const lgm = game?.mode === 'land'; const arrRw = nearAp && (lgm || (L.s > F.D / 2 && !game)); const xTh = lgm ? game.x : F.segs[5].s0 - 400 - L.s;
  if (arrRw) { strip.scale.x = 4500 / 6000; strip.position.x = xTh + 2250; strip.material.map.repeat.x = 75; strip.material.map.offset.x = 0; verge.position.x = xTh + 1500; verge.material.map.offset.x = 0; } else { strip.scale.x = 1; strip.position.x = 1500; strip.material.map.repeat.x = 100; strip.material.map.offset.x = (flown / 60) % 1; verge.position.x = 1500; verge.material.map.offset.x = (flown / 10) % 1; }
  verge.position.y = gy + 0.04; verge.material.color.setScalar(Math.max(0.3, 1 - L.night * 0.75));
  { const showS = nearAp && h < 400; const sR0 = arrRw ? xTh : (F.segs[1].s0 - 250 - L.s); let n = 0; if (showS) for (let k = 1; k <= 14; k++) for (const z of [-38, 38]) { const sp = signs[n++]; sp.visible = true; sp.position.set(sR0 + k * 300, gy + 2.2, z); const num = 15 - k; if (sp.userData.n !== num) { sp.userData.n = num; sp.material.map = signT(num); sp.material.needsUpdate = true; } sp.material.color.setScalar(Math.max(.35, 1 - L.night * .5)); } for (; n < signs.length; n++) signs[n].visible = false; }
  if (nearAp) { const m4 = new THREE.Matrix4(); for (let i = 0; i < 200; i++) { const x = arrRw ? xTh + (i >> 1) * 45 : ((i >> 1) * 30 - (flown % 30)) - 900; m4.makeTranslation(x, 0, (i & 1 ? 23 : -23)); edgeL.setMatrixAt(i, m4); } edgeL.instanceMatrix.needsUpdate = true; edgeL.material.color.setScalar(0.4 + L.night * 0.8).multiply(C('#ffe2a0')); }
  // clouds
  const cov = game ? .25 : weather(L.lat, L.lon); tmpC.copy(e > 8 ? C('#ffffff') : e > -3 ? C('#ffc9a6') : C('#4a5878')); if (L.night > .5) tmpC.multiplyScalar(.55);
  cloudMs.forEach(m => { m.color.copy(tmpC); m.opacity = .97 - L.night * .35; });
  for (const c of clouds) { const u = c.userData; u.x -= ds; if (u.x < -22000) { u.x += 44000; u.z = (Math.random() - .5) * 44000; } c.visible = u.w < cov; c.position.set(u.x, u.a - h, u.z); }
  // contrails
  const conOn = h > 7800 ? clamp((h - 7800) / 1500, 0, 1) : 0; trail.material.uniforms.op.value = conOn * (1 - L.night * 0.6);
  for (let i = 0; i < TRN * 2; i++) { trailAge[i] += dt; trailPos[i * 3] -= ds; }
  if (conOn > 0) { plane.updateMatrixWorld(); for (let k = 0; k < 2; k++) { const w = PU.exhaust[k].clone().applyMatrix4(PU.body.matrixWorld); const n = Math.max(1, Math.round(dt * 60)); for (let j = 0; j < n; j++) { const i = (trailI++ % TRN) * 2 + k; trailPos.set([w.x - j * ds / n, w.y, w.z], i * 3); trailAge[i] = 0; } } }
  trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.age.needsUpdate = true;
  // attitude
  let pitch = 0;
  if (L.phase === 'roll') pitch = smooth(clamp((L.v - 70) / 10, 0, 1)) * 0.14;
  else if (h > 0.5) pitch = Math.atan2(L.vs, Math.max(40, v)) + (L.phase === 'climb' ? 0.08 : L.phase === 'approach' ? 0.05 : 0.03);
  if (prevHdg != null) { let dh = ((L.hdg - prevHdg + 540) % 360) - 180; bank = lerp(bank, clamp(-dh / Math.max(dt, 1e-3) * 0.25, -0.4, 0.4), dt * 0.8); } prevHdg = L.hdg;
  let roll = h > 30 ? bank : 0, yaw = 0;
  if (game?.mode === 'land') { roll = clamp(-game.vz * 0.035, -0.45, 0.45); pitch = Math.atan2(game.vs, Math.max(30, game.v)) + (game.state === 'fly' ? 0.06 + game.flare : game.state === 'roll' ? Math.max(0, 0.08 - game.tdT * 0.03) : 0); yaw = clamp(-game.vz * 0.004 - game.wz * 0.006, -.12, .12); plane.position.set(0, 0, game.z); }
  else if (game) { game.vz = (game.tz - game.z) * 3; game.z += game.vz * dt; const vy = (game.ty - game.y) * 3; game.y += vy * dt; roll = clamp(-game.vz * 0.04, -0.7, 0.7); pitch += clamp(vy * 0.02, -.25, .25); yaw = clamp(-game.vz * 0.006, -.2, .2); plane.position.set(0, game.y, game.z); } else plane.position.set(0, 0, 0);
  if (game && game.roll > 0) roll += (1 - game.roll / .7) * Math.PI * 2; if (game && game.inv > 0) PU.body.visible = Math.floor(game.inv * 12) % 2 === 0; else PU.body.visible = true;
  const tb = PU.body; tb.rotation.set(roll + Math.sin(performance.now() / 2300) * 0.006 * (h > 30), yaw, pitch, 'XYZ'); tb.position.y = Math.sin(performance.now() / 1700) * 0.08 * (h > 30);
  // gear
  const gearDown = game?.mode === 'land' || hReal < 600 && (L.phase !== 'climb' || hReal < 250) || L.phase === 'approach' && hReal < 1200;
  const gs = PU.gear.scale.y; PU.gear.scale.y = lerp(gs, gearDown ? 1 : 0.01, dt * 0.7); PU.gear.visible = PU.gear.scale.y > 0.05;
  // engines & lights
  const spin = (L.phase === 'gate' ? 1.5 : 10 + v * 0.18) * dt; PU.fans.forEach(f => f.rotation.x += spin);
  strobeT += dt; const sOn = (strobeT % 1.2) < 0.06 && L.phase !== 'gate'; PU.strobes.forEach(s => s.visible = sOn); PU.beacons.forEach((b, i) => b.visible = ((strobeT + i * .5) % 1) < .12);
  PU.landing.forEach(l => { l.visible = h < 3000 && L.phase !== 'gate' && L.phase !== 'cruise'; l.scale.setScalar(3 + L.night * 3); });
  PU.nav.forEach(n => n.scale.setScalar(1.2 + L.night * 0.8));
  PU.paint.emissiveIntensity = L.night * 1.3;
  // environment map refresh
  envT -= dt; if (envT <= 0) { envT = 15; refreshEnv(); }
  updateEngine(dt);
  updateLanding(dt, ds);
}
const pmrem = new THREE.PMREMGenerator(renderer); const envScene = new THREE.Scene(); const envSky = sky.clone(); envSky.scale.setScalar(0.001); envScene.add(envSky);
let envRT = null; function refreshEnv() { const rt = pmrem.fromScene(envScene, 0.02, 0.1, 1000); if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture; scene.environmentIntensity = 0.55; }

function updateCamera(dt) {
  plane.visible = game?.mode !== 'fight';
  const k = 1 - Math.exp(-dt * 3);
  let target = new THREE.Vector3(), look = new THREE.Vector3(), fov = 50;
  const pp = plane.position;
  const lc = landCam();
  if (lc) { target.copy(lc.t); look.copy(lc.l); fov = lc.f; if (lc.snap) { camPos.copy(target); camLook.copy(look); cam.fov = fov; cam.updateProjectionMatrix(); } }
  else if (game?.mode === 'fight') { target.set(-10, 6, 0); look.set(200, 75, 0); fov = 56; }
  else if (camMode === 'chase' && game?.mode === 'land') { const ks = cam.aspect < 0.8 ? 1.25 : 1; target.set(-50 * ks, 9.5 * ks, game.z * .85); look.set(110, -7, game.z * .4); fov = 52; }
  else if (camMode === 'chase' && game) { const ks = cam.aspect < 0.8 ? 1.3 : 1; target.set(-46 * ks, 15 * ks + pp.y * .8, pp.z * .8); look.set(140, pp.y * .5 + (game.mode === 'safari' ? -38 : 4), pp.z * .6); fov = 58 + (game.boost > 0 ? 14 : 0); }
  else if (camMode === 'chase') { const ks = cam.aspect < 0.8 ? 1.5 : 1; target.set(-44 * ks, 10 * ks, 0).add(new THREE.Vector3(0, pp.y * .7, pp.z * .7)); look.set(0, 2, 0).add(pp); fov = 50 + (L.phase === 'roll' ? 12 * clamp(L.v / 80, 0, 1) : 0); }
  else if (camMode === 'side') { const ks = cam.aspect < 0.8 ? 1.7 : 1; target.set(-6, 3, 52 * ks); look.set(-3, 0, 0); fov = 40; }
  else if (camMode === 'orbit') { const d = orbit.dist; target.set(-Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * d, Math.sin(orbit.pitch) * d + 2, Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * d); const planOpen = !$('plan').classList.contains('hide'); look.set(0, planOpen ? (cam.aspect < 1 ? -16 : -4) : 1, 0); fov = 48; if (ptrs.size === 0 && planOpen) orbit.yaw += dt * 0.08; }
  else if (camMode === 'cine') { cineT += dt; const n = CINE.length, i = Math.floor(cineT / 11) % n, f = (cineT % 11) / 11; const c = CINE[i]; target.fromArray(c[0]).lerp(new THREE.Vector3().fromArray(c[1]), f); look.fromArray(c[2]); fov = 42; if (f < 0.02) { camPos.copy(target); camLook.copy(look); } }
  else if (camMode === 'window') { PU.body.updateMatrixWorld(); target.set(5.5, 0.85, 1.72).applyMatrix4(PU.body.matrixWorld); look.set(-5, -1.6, 14).applyMatrix4(PU.body.matrixWorld); fov = 64; camPos.copy(target); camLook.copy(look); }
  // keep camera above ground
  const gy = land.position.y + 2; if (target.y < gy) target.y = gy;
  if (lc && lc.lock) { camPos.copy(target); camLook.copy(look); } else if (camMode !== 'window' || lc) { camPos.lerp(target, k); camLook.lerp(look, k); }
  cam.position.copy(camPos); cam.lookAt(camLook); if (Math.abs(cam.fov - fov) > .1) { cam.fov = lerp(cam.fov, fov, k); cam.updateProjectionMatrix(); }
  { const onRw = !game && (L.phase === 'roll' || (L.phase === 'land' && L.v > 25)) || (game?.mode === 'land' && game.state === 'roll' && game.v > 20); const amp = (lc?.shake ?? (camMode === 'window' ? 1.2 : camMode === 'chase' ? .5 : .25)) * (onRw ? clamp((game?.mode === 'land' ? game.v : L.v) / 80, 0, 1) : 0); if (amp > 0) { const tt = performance.now() / 1000; cam.position.y += (Math.sin(tt * 47) * .5 + Math.sin(tt * 83) * .3 + (Math.random() - .5) * .4) * .09 * amp; cam.position.z += Math.sin(tt * 31) * .04 * amp; cam.rotateZ((Math.random() - .5) * .004 * amp); } }
  if (game && game.shake > 0) { game.shake -= dt; cam.position.x += (Math.random() - .5) * 2; cam.position.y += (Math.random() - .5) * 2; }
  sky.position.copy(cam.position); stars.position.copy(cam.position);
}
function updateGlobeCam(dt) {
  if (!gPlane) return;
  const p = updateGlobe(clamp(L.s / F.D, 0, 1), L.lat, L.lon, L.hdg);
  gOrbit.idle += dt; if (!gOrbit.follow && gOrbit.idle > 10) gOrbit.follow = true;
  if (gOrbit.follow) { const k = 1 - Math.exp(-dt * 1.5); gOrbit.lat = lerp(gOrbit.lat, clamp(L.lat - 18, -70, 70), k); let dl = ((L.lon - gOrbit.lon + 540) % 360) - 180; gOrbit.lon += dl * k; }
  gCam.position.copy(globePos(gOrbit.lat, gOrbit.lon, gOrbit.dist)); gCam.up.set(0, 1, 0); gCam.lookAt(0, 0, 0);
  const s = sunInfo(Date.now() + timeShift); gSun.position.copy(globePos(s.lat, s.lon, 1000)); globeU.sunDir.value.copy(globePos(s.lat, s.lon, 1));
  for (const m of gMarks) if (m.isSprite && m.material.map !== GLOW) m.scale.set(10 * gOrbit.dist / 300, 3.75 * gOrbit.dist / 300, 1);
  gStars.position.copy(gCam.position);
}

/* ---------- HUD ---------- */
const toastE = $('toast'); let toastTO;
function toast(msg, ms = 4200) { toastE.textContent = msg; toastE.classList.add('on'); clearTimeout(toastTO); toastTO = setTimeout(() => toastE.classList.remove('on'), ms); }
const PHASE_MSG = { taxi: 'Rodando hacia la pista. Cinturones abrochados.', roll: '¡Motores a potencia de despegue!', climb: () => `¡Despegue! Rotación a ${spdTxt(L.vrot || 80)}.`, cruise: () => `Crucero a ${fmtN(Math.round(L.h / 10) * 10)} m. Buen momento para jugar o mirar el mapa.`, descent: 'Iniciamos el descenso.', approach: 'Aproximación final: tren de aterrizaje fuera.', land: '¡Toma de contacto!', taxiin: () => `Bienvenidos a ${F.B.city}.`, arrived: () => `Vuelo completado: ${F.A.code} → ${F.B.code}.` };
const spdTxt = mps => `${fmtN(Math.round(mps * UN[units][0]))} ${UN[units][1]}`;
function remaining() { // segundos hasta llegar
  if (L.src === 'gps' && L.v > 80) { const left = F.D - L.s; return left / L.v + 900; }
  return Math.max(0, F.T - L.t);
}
let lastActs = '';
function hud() {
  const [mul, lab] = UN[units];
  const rtTxt = `${F.A.code}<i>✈</i>${F.B.code}<small style="display:inline;color:var(--dim);font:500 13px Barlow;padding-left:8px">${flightNo()}</small>`; if ($('rt').innerHTML !== rtTxt) { $('rt').innerHTML = rtTxt; $('po').textContent = F.A.code; $('pd').textContent = F.B.code; }
  $('spdv').textContent = fmtN(Math.round(L.v * mul));
  $('unit').textContent = `${lab} · ${L.src === 'gps' ? 'GPS' : 'estimada'}`;
  $('garc').setAttribute('stroke-dasharray', `${(clamp(L.v / 260, 0, 1) * 127).toFixed(1)} 170`);
  $('fa').textContent = `${fmtN(Math.round(L.h / 10) * 10)} m`;
  $('fh').textContent = L.phase === 'gate' ? '—' : `${String(Math.round(L.hdg) % 360).padStart(3, '0')}° ${CARD[Math.round(L.hdg / 22.5) % 16]}`;
  const at = isa(L.h); $('fm').textContent = fmtN(L.v / at.a, 2); $('ft').textContent = `${fmtN(Math.round(at.T - 273.15))} °C`;
  $('fd').textContent = `${fmtN(Math.round(L.s / 1000))} km`;
  const rem = remaining(); $('fr').textContent = L.phase === 'arrived' ? 'Llegado' : fmtDur(rem);
  const fr = clamp(L.s / F.D, 0, 1); $('barf').style.width = fr * 100 + '%'; $('barp').style.left = fr * 100 + '%';
  if (document.activeElement !== $('scrub')) $('scrub').value = Math.round(clamp(L.t / F.T, 0, 1) * 1000);
  $('pmid').textContent = L.phase === 'arrived' ? `${fmtN(Math.round(F.Dkm))} km` : `${fmtN(Math.round((F.D - L.s) / 1000))} km restantes`;
  $('parr').textContent = `llegada ${localTime(F.B, Date.now() + rem * 1000)}`;
  $('phaset').textContent = PHASE[L.phase] + (clock.mult !== 1 && L.src !== 'gps' ? (clock.mult === 0 ? ' · en pausa' : ` · ×${clock.mult}`) : '');
  const where = L.country ? `Sobre ${esName(L.country)}` : (L.h > 50 ? 'Sobre el mar' : `En ${L.s < F.D / 2 ? F.A.city : F.B.city}`);
  $('below').textContent = `${where} · ${fmtN(Math.abs(L.lat), 1)}° ${L.lat >= 0 ? 'N' : 'S'} ${fmtN(Math.abs(L.lon), 1)}° ${L.lon >= 0 ? 'E' : 'O'}`;
  const ch = $('chip'); ch.className = 'glass ' + (gpsLive() ? 'ok' : gps.status === 'denied' ? 'warn' : '');
  $('chipt').textContent = gpsLive() ? `GPS ±${Math.round(gps.fix.acc)} m` : gps.status === 'search' ? 'Buscando GPS' : gps.status === 'denied' ? 'Sin GPS · simulado' : 'Simulado';
  $('gpsinfo').textContent = !gps.on ? 'Desactivado: posición simulada' : gpsLive() ? `Señal buena (±${Math.round(gps.fix.acc)} m)` : gps.status === 'denied' ? gps.err : 'Buscando señal…';
  // phase events
  if (L.phase !== lastPhase) { if (lastPhase) onPhase(L.phase, lastPhase); lastPhase = L.phase; if (L.phase === 'arrived') setTimeout(summary, 1500); }
  flightEvents();
  if (L.h > 1000 && L.country !== lastCountry && L.phase !== 'gate') { if (lastCountry !== undefined && L.country) toast(`Sobrevolando ${esName(L.country)}`); lastCountry = L.country; } else if (L.h <= 1000) lastCountry = L.country;
  const acts = L.phase === 'taxi' || L.phase === 'gate' ? 'to' : L.phase === 'arrived' ? 'sum' : '';
  if (acts !== lastActs) { lastActs = acts; $('acts').innerHTML = acts === 'to' ? '<button class="btn pri" id="aTO">Despegamos ya</button>' : acts === 'sum' ? '<button class="btn pri" id="aSum">Resumen del vuelo</button><button class="btn" id="aNew">Nuevo vuelo</button>' : '';
    $('aTO') && ($('aTO').onclick = () => { forceSim = true; store.set('forceSim', Date.now()); lastSync = Date.now(); setSim(F.segs[1].t0); toast('¡Allá vamos! Mira cómo sube la velocidad.'); });
    $('aSum') && ($('aSum').onclick = summary); $('aNew') && ($('aNew').onclick = openPlan); }
}
$('unit').onclick = () => { const k = Object.keys(UN); units = k[(k.indexOf(units) + 1) % k.length]; store.set('units', units); syncSeg(); hud(); };
$('scrub').oninput = e => { setSim(e.target.value / 1000 * F.T); };

/* ---------- dialogs ---------- */
const sheets = ['plan', 'menu', 'games', 'quiz', 'msg'];
function show(id) { sheets.forEach(s => $(s).classList.toggle('hide', s !== id)); }
function hideAll() { sheets.forEach(s => $(s).classList.add('hide')); }
document.querySelectorAll('.sheet').forEach(s => s.addEventListener('click', e => { if (e.target === s && s.id !== 'plan' && s.id !== 'quiz') hideAll(); if (e.target === s && s.id === 'plan' && F && !F_preview) hideAll(); }));
function dialog(html, btns) { $('msgc').innerHTML = html; $('msgb').innerHTML = ''; btns.forEach(([t, cls, fn]) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = t; b.onclick = () => { hideAll(); fn && fn(); }; $('msgb').append(b); }); show('msg'); }
function summary() {
  dialog(`<h2>${F.A.city} → ${F.B.city}</h2><p>Así ha ido vuestro vuelo.</p><div class="stats">
  <div><span>Distancia</span><b>${fmtN(Math.round(F.Dkm))} km</b></div><div><span>Velocidad máxima</span><b>${spdTxt(L.vmax)}</b></div>
  <div><span>Velocidad de rotación</span><b>${L.vrot ? spdTxt(L.vrot) : '—'}</b></div><div><span>Altitud máxima</span><b>${fmtN(Math.round(L.hmax / 10) * 10)} m</b></div></div>
  <p>Países sobrevolados: ${F.over.length ? F.over.join(', ') : '—'}.</p>`, [['Nuevo vuelo', '', openPlan], ['Cerrar', 'pri']]);
}
$('menuB').onclick = () => { syncSeg(); show('menu'); };
$('chip').onclick = () => { syncSeg(); show('menu'); };
$('closem').onclick = hideAll; $('newf').onclick = openPlan;
function syncSeg() {
  document.querySelectorAll('#units button').forEach(b => b.setAttribute('aria-pressed', b.dataset.u === units));
  document.querySelectorAll('#mults button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.m === clock.mult));
  $('tgps').setAttribute('aria-checked', gps.on); $('tq').setAttribute('aria-checked', hiQ); $('tsnd').setAttribute('aria-checked', sound); $('tmus').setAttribute('aria-checked', music); $('tvoz').setAttribute('aria-checked', voice); $('tlcam').setAttribute('aria-checked', autoLand);
}
document.querySelectorAll('#units button').forEach(b => b.onclick = () => { units = b.dataset.u; store.set('units', units); syncSeg(); hud(); });
document.querySelectorAll('#mults button').forEach(b => b.onclick = () => { setSim(simNow(), +b.dataset.m); syncSeg(); hud(); });
$('tq').onclick = () => { hiQ = !hiQ; store.set('hiq', hiQ); resize(); syncSeg(); };
$('tgps').onclick = () => { gps.on = !gps.on; store.set('gps', gps.on); startGPS(); syncSeg(); };
$('tsnd').onclick = () => { sound = !sound; store.set('snd2', sound); if (sound) audioOn(); else if (hasTTS) speechSynthesis.cancel(); syncSeg(); };
$('tmus').onclick = () => { music = !music; store.set('mus', music); if (music && sound) audioOn(); syncSeg(); };
$('tvoz').onclick = () => { voice = !voice; store.set('voz', voice); if (!voice && hasTTS) speechSynthesis.cancel(); syncSeg(); };
$('tlcam').onclick = () => { autoLand = !autoLand; store.set('lcam', autoLand); syncSeg(); };
$('guideB').onclick = () => { hideAll(); guideList(); }; $('rehB').onclick = () => rehearse(); $('rhb').onclick = () => endRehearsal();

/* plan */
const sel = { o: null, d: null };
function norm(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
function setupField(inp, box, key) {
  let hits = [], on = 0;
  const render = () => { box.innerHTML = hits.map((a, i) => `<button type="button" data-i="${i}" class="${i === on ? 'on' : ''}"><b>${a[0]}</b><span><strong>${a[1]}</strong> · ${a[2]}</span></button>`).join(''); box.classList.toggle('hide', !hits.length); box.querySelectorAll('button').forEach(b => b.onpointerdown = ev => { ev.preventDefault(); pick(hits[+b.dataset.i]); }); };
  const pick = a => { sel[key] = a[0]; inp.value = `${a[1]} (${a[0]})`; hits = []; render(); inp.blur(); planSummary(); };
  inp.oninput = () => { const q = norm(inp.value.trim()); sel[key] = null; planSummary(); if (!q) { hits = []; render(); return; } hits = AIRPORTS.filter(a => a[0].toLowerCase() === q).concat(AIRPORTS.filter(a => a[0].toLowerCase() !== q && (norm(a[1]).includes(q) || norm(a[2]).startsWith(q) || a[0].toLowerCase().startsWith(q)))).slice(0, 6); on = 0; render(); };
  inp.onfocus = () => { inp.select(); };
  inp.onblur = () => setTimeout(() => { hits = []; render(); }, 150);
  inp.onkeydown = e => { if (e.key === 'ArrowDown') { on = Math.min(hits.length - 1, on + 1); render(); e.preventDefault(); } else if (e.key === 'ArrowUp') { on = Math.max(0, on - 1); render(); e.preventDefault(); } else if (e.key === 'Enter' && hits[on]) { pick(hits[on]); e.preventDefault(); } };
  return a => { sel[key] = a ? a[0] : null; inp.value = a ? `${a[1]} (${a[0]})` : ''; };
}
const setO = setupField($('fo'), $('so'), 'o'), setD = setupField($('fdst'), $('sd'), 'd');
const A_ = c => AIRPORTS.find(a => a[0] === c);
$('swap').onclick = () => { const o = sel.o, d = sel.d; setO(d && A_(d)); setD(o && A_(o)); planSummary(); };
let planF = null;
function planSummary() {
  const ok = sel.o && sel.d && sel.o !== sel.d; $('board').disabled = $('inair').disabled = !ok; $('sum').classList.toggle('hide', !ok);
  if (!ok) { planF = null; return; }
  planF = buildFlight(sel.o, sel.d);
  $('sum').innerHTML = `<div class="row"><div class="f"><span>Distancia</span><b class="num">${fmtN(Math.round(planF.Dkm))} km</b></div><div class="f"><span>Duración aprox.</span><b class="num">${fmtDur(planF.T - 660)}</b></div><div class="f"><span>Crucero</span><b class="num">${fmtN(Math.round(planF.Hc / 100) * 100)} m</b></div></div>
  <div class="over">Rumbo inicial <b>${Math.round(planF.brg)}° ${CARD[Math.round(planF.brg / 22.5) % 16]}</b> · ${planF.wind > 1.01 ? 'con viento de cola típico' : planF.wind < 0.99 ? 'con viento de cara típico' : 'sin viento destacable'}${planF.over.length ? `<br>Pasaréis sobre <b>${planF.over.slice(0, 9).join(', ')}${planF.over.length > 9 ? '…' : ''}</b>` : ''}${planF.guide.length ? `<br>Por el camino: <b>${planF.guide.slice(0, 6).map(x => x.g[0]).join(', ')}${planF.guide.length > 6 ? '…' : ''}</b>` : ''}</div>`;
}
function startFlight(inAir) {
  if (!planF) return; F = planF; F_preview = false; ann = {}; landSkip = false; rehearsal = null; F.guide.forEach(g => g.done = false); L.vmax = L.hmax = L.vrot = 0; lastPhase = null; lastCountry = undefined; groundAlt = null; flown = 0; setupGlobeRoute();
  store.set('last', { o: F.o, d: F.d });
  if (inAir) { const total = Math.round((F.segs[5].t0 - F.segs[2].t0) / 60);
    dialog(`<h2>¿Cuánto hace que despegasteis?</h2><p>Coloco el avión en su punto estimado de la ruta. Luego puedes ajustarlo arrastrando la barra de progreso.</p><input id="ago" type="range" min="0" max="${total}" value="${Math.min(30, total)}" style="width:100%;height:44px"><p class="num" id="agov" style="font-size:22px;color:#fff;margin-top:6px"></p>`, [['Colocar el avión', 'pri', () => { setSim(F.segs[2].t0 + (+$('ago').value) * 60, 1); go(); }]]);
    const upd = () => $('agov').textContent = `Hace ${fmtDur(+$('ago').value * 60)}`; $('ago').oninput = upd; upd();
  } else { setSim(0, 1); go(); }
  function go() { hideAll(); $('hud').classList.remove('hide'); setCam(store.get('cam', 'chase') === 'globe' ? 'chase' : store.get('cam', 'chase')); if (sound) audioOn(); compute(); const rem0 = remaining(); ann.welcome = true; if (inAir) F.guide.forEach(g => { if (g.s < L.s + 30000) g.done = true; });
    captain(`Bienvenidos a bordo del vuelo ${flightNo()} de Capel Viana Airlines con destino ${F.B.city}. ${inAir ? 'Nos quedan' : 'Tiempo de vuelo previsto:'} ${fmtDur(inAir ? rem0 : F.T - 660)}. Llegada prevista a las ${localTime(F.B, Date.now() + rem0 * 1000)}, hora local.`, `${greet()}, señoras y señores, les habla el comandante. Bienvenidos a bordo del vuelo ${flightNo()} de Capel Viana Airlines con destino ${F.B.city}. ${inAir ? 'Nos quedan unas' : 'El tiempo de vuelo previsto es de'} ${durSay(inAir ? rem0 : F.T - 660)}, y llegaremos hacia las ${localTime(F.B, Date.now() + rem0 * 1000)}, hora local. Siéntense, relájense, y disfruten del vuelo.`); }
}
$('board').onclick = () => startFlight(false); $('inair').onclick = () => startFlight(true);
function openPlan() { if (game) endGame(); hideAll(); const l = store.get('last', { o: 'MAD', d: 'JFK' }); if (!sel.o) { setO(A_(l.o)); setD(A_(l.d)); } planSummary(); show('plan'); }

/* ---------- games ---------- */
const best = { adv: store.get('best5', 0), quiz: store.get('best2', 0), safari: store.get('best4', 0) };
$('gameB').onclick = () => { $('best1').textContent = best.adv ? `Récord: ${fmtN(best.adv)}` : ''; $('best2').textContent = best.quiz ? `Récord: ${best.quiz}/10` : ''; const n = store.get('polaroids', []).length; $('best4').textContent = (best.safari ? `Récord: ${fmtN(best.safari)}` : '') + (n ? ` · ${n} fotos en el álbum` : ''); $('albumB').classList.toggle('hide', !n); $('best7').textContent = store.get('bestFight', 0) ? `Récord: ${fmtN(store.get('bestFight', 0))}` : ''; const ls = store.get('landStars', [0, 0, 0, 0]), tot = ls.reduce((a, b) => a + b, 0); $('best6').textContent = tot ? `${'★'.repeat(tot)}${'☆'.repeat(12 - tot)}` : '4 niveles'; show('games'); };
$('g5').onclick = () => landLevels(); $('g6').onclick = () => fightMenu();
$('closeg').onclick = hideAll;
const ringG = new THREE.TorusGeometry(6, 0.55, 10, 40); ringG.rotateY(Math.PI / 2);
const ringM = new THREE.MeshBasicMaterial({ color: 0x5fe0ff }), goldM = new THREE.MeshBasicMaterial({ color: 0xffc94a });
const stormM = new THREE.SpriteMaterial({ map: CT, color: 0x39404f, transparent: true, depthWrite: false });
// arcade assets
const laserG = new THREE.BoxGeometry(12, 0.7, 0.7), laserM = new THREE.MeshBasicMaterial({ color: 0x7ff6ff, blending: THREE.AdditiveBlending, transparent: true });
const saucerTop = new THREE.MeshStandardMaterial({ color: 0x9aa3c0, metalness: .8, roughness: .25 }), domeM = new THREE.MeshStandardMaterial({ color: 0x6dffb0, emissive: 0x2fd57a, emissiveIntensity: .9, transparent: true, opacity: .85, roughness: .1 });
const saucerG = new THREE.SphereGeometry(5, 28, 12); saucerG.scale(1, 0.26, 1); const domeG = new THREE.SphereGeometry(2.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
function makeSaucer(boss) {
  const g = new THREE.Group(); g.add(new THREE.Mesh(saucerG, saucerTop)); const d = new THREE.Mesh(domeG, domeM); d.position.y = 0.7; g.add(d);
  for (let i = 0; i < 10; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: i % 2 ? 0xff4fd8 : 0xffe14a, blending: THREE.AdditiveBlending, depthWrite: false })); const a = i / 10 * Math.PI * 2; s.position.set(Math.cos(a) * 4.6, 0, Math.sin(a) * 4.6); s.scale.setScalar(1.6); g.add(s); }
  g.scale.setScalar(boss ? 3.6 : 1.5); return g;
}
const birdBodyM = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: .8 }), birdWingG = new THREE.BufferGeometry();
birdWingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -1.2, 0, 0, -0.5, 0, 3.2, 0, 0, 0, 0.4, 0, 0, -0.5, 0, 3.2], 3)); birdWingG.computeVertexNormals();
const birdWingM = new THREE.MeshStandardMaterial({ color: 0x3a4150, roughness: .8, side: THREE.DoubleSide });
function makeBird() {
  const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 6), birdBodyM); b.scale.set(2.2, 0.8, 0.8); g.add(b);
  const wr = new THREE.Mesh(birdWingG, birdWingM), wl = new THREE.Mesh(birdWingG, birdWingM); wl.scale.z = -1; g.add(wr, wl); g.userData.w = [wr, wl]; g.scale.setScalar(2.6); return g;
}
const starM = new THREE.SpriteMaterial({ map: GLOW, color: 0xffd34a, blending: THREE.AdditiveBlending, depthWrite: false });
const fx = [];
function boom(p, col = 0xff9a3c, n = 14, size = 3) { for (let i = 0; i < n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: i % 3 ? col : 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.position.copy(p); s.scale.setScalar(size); s.userData = { v: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(60), life: .7 }; scene.add(s); fx.push(s); } }
function updateFx(dt) { for (let i = fx.length - 1; i >= 0; i--) { const s = fx[i], u = s.userData; u.life -= dt; s.position.addScaledVector(u.v, dt); s.position.x -= (game ? game.speed : 100) * 0.4 * dt; s.material.opacity = Math.max(0, u.life / .7); s.scale.multiplyScalar(1 + dt * 1.5); if (u.life <= 0) { scene.remove(s); s.material.dispose(); fx.splice(i, 1); } } }
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

const pops = $('pops');
function popup(p, txt, col = '#ffd34a', big) { const v = p.clone().project(cam); if (v.z > 1) return; const d = document.createElement('div'); d.className = 'pop' + (big ? ' big' : ''); d.textContent = txt; d.style.color = col; d.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; d.style.top = ((1 - v.y) / 2 * innerHeight) + 'px'; pops.append(d); setTimeout(() => d.remove(), 900); }
function banner(t, sub = '') { const b = $('banner'); b.innerHTML = `<b>${t}</b>${sub ? `<span>${sub}</span>` : ''}`; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
const starShape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 1.1 : 2.6, a = i / 10 * Math.PI * 2 + Math.PI / 2; i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
const starGeo3 = new THREE.ExtrudeGeometry(starShape, { depth: .5, bevelEnabled: true, bevelThickness: .3, bevelSize: .25, bevelSegments: 1 }); starGeo3.center(); starGeo3.rotateY(Math.PI / 2);
const starMat3 = new THREE.MeshStandardMaterial({ color: 0xffc83a, emissive: 0xffa000, emissiveIntensity: 1.6, metalness: .6, roughness: .25 });
const boostM = new THREE.MeshStandardMaterial({ color: 0x5fe0ff, emissive: 0x2fb8ff, emissiveIntensity: 2.2 });
const POW = { magnet: [0xb46bff, 'Imán'], shield: [0x4dffa0, 'Escudo'], cannon: [0xff5a4a, 'Cañones'], heart: [0xff6fa8, 'Vida extra'] };
const powG = new THREE.IcosahedronGeometry(2.4, 0);
const orbM = new THREE.MeshBasicMaterial({ color: 0xff3cd2 }), orbG = new THREE.SphereGeometry(1.4, 12, 8);
const boltM = new THREE.LineBasicMaterial({ color: 0xd8f0ff });
const PHASES = [['Cielo de estrellas', 'Recoge estrellas seguidas para subir el multiplicador', 28], ['Bandadas', 'Esquiva los pájaros', 26], ['Tormenta eléctrica', 'Cuidado con los rayos', 26], ['¡Invasión!', 'Los cañones se activan solos', 28], ['Nave nodriza', 'Derríbala para pasar de nivel', 999]];
function addItem(it) { scene.add(it.m); game.items.push(it); return it; }
function spawnStars() {
  const kind = Math.random() * 4 | 0, y0 = (Math.random() - .5) * 20, z0 = (Math.random() - .5) * 40, x0 = 760;
  for (let i = 0; i < 10; i++) { let x = x0 + i * 22, y = y0, z = z0;
    if (kind === 1) z = z0 + Math.sin(i * .7) * 14; if (kind === 2) { const a = i / 10 * Math.PI * 2; x = x0 + 30; y = y0 + Math.cos(a) * 9; z = z0 + Math.sin(a) * 9; } if (kind === 3) { const a = i * .65; y = y0 + Math.cos(a) * 8; z = z0 + Math.sin(a) * 8; }
    addItem({ kind: 'star', x, y: clamp(y, -18, 18), z: clamp(z, -30, 30), m: new THREE.Mesh(starGeo3, starMat3) }); }
}
function spawnPow(type) { const g = new THREE.Group(); const col = POW[type][0]; g.add(new THREE.Mesh(powG, new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4, flatShading: true }))); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: col, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(12); g.add(s); addItem({ kind: 'pow', type, x: 760, y: (Math.random() - .5) * 18, z: (Math.random() - .5) * 36, m: g }); }
function spawnStorm() { const g = new THREE.Group(); for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(stormM); s.scale.set(22, 15, 1); s.position.set((Math.random() - .5) * 10, (Math.random() - .5) * 7, (Math.random() - .5) * 14); g.add(s); } addItem({ kind: 'storm', x: 780, y: (Math.random() - .5) * 22, z: (Math.random() - .5) * 44, m: g, zap: 1 + Math.random() * 2 }); }
function spawnFlock() { const y = (Math.random() - .5) * 20, z = (Math.random() - .5) * 40, dir = Math.random() < .5 ? 1 : -1; for (let i = 0; i < 5 + (game.level > 1 ? 3 : 0); i++) addItem({ kind: 'bird', x: 760 + (i % 3) * 14 + i * 6, y: y + (Math.random() - .5) * 8, z: z + (i - 3) * 5, vz: dir * (8 + game.level * 3), ph: Math.random() * 6, m: makeBird() }); }
function spawnSaucer() { addItem({ kind: 'alien', hp: 2, x: 800, y: (Math.random() - .5) * 20, z: (Math.random() - .5) * 44, ph: Math.random() * 6, fire: 1 + Math.random() * 1.5, m: makeSaucer(false) }); }
function spawnBoss() { game.boss = addItem({ kind: 'alien', boss: true, hp: 70 + game.level * 25, max: 70 + game.level * 25, x: 900, y: 0, z: 0, ph: 0, fire: 2, m: makeSaucer(true) }); $('bossbar').classList.remove('hide'); }
function fireOrb(from, spread = 0) { const m = new THREE.Mesh(orbG, orbM); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff3cd2, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(8); m.add(s); m.position.set(from.x - 10, from.y, from.z); const v = new THREE.Vector3(-1, (game.y - from.y) / Math.max(60, from.x), (game.z - from.z) / Math.max(60, from.x) + spread).normalize().multiplyScalar(170); m.userData.v = v; scene.add(m); game.orbs.push(m); }
function bolt(p) { const pts = []; let x = p.x, y = p.y + 40, z = p.z; for (let i = 0; i < 9; i++) { pts.push(new THREE.Vector3(x, y, z)); y -= 9; x += (Math.random() - .5) * 6; z += (Math.random() - .5) * 6; } const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltM); scene.add(l); setTimeout(() => scene.remove(l), 120); }

$('g1').onclick = () => startGame('adv'); $('g4').onclick = () => startGame('safari');
let lastTapT = 0;
function startGame(mode = 'adv', lv = 1) {
  hideAll(); if (game) endGame(); setCam('chase'); if (mode === 'land') return startLand(lv); if (mode === 'fight') return startFight(lv);
  game = { mode, score: 0, lives: 3, z: 0, y: 0, tz: 0, ty: 0, vz: 0, items: [], shots: [], orbs: [], t: 0, phase: -1, phaseT: 0, level: 1, combo: 0, maxCombo: 0, mult: 1, stars: 0, kills: 0, shield: 0, magnet: 0, cannon: 0, boost: 0, roll: 0, inv: 0, speed: 150, sp: { star: 0, haz: 1, pow: 6, ring: 4 }, fire: 0, shake: 0, left: 90, boss: null, photos: 0 };
  $('gamehud').classList.remove('hide'); document.body.classList.add('gaming'); $('panel').classList.add('hide'); $('rail').classList.add('hide'); $('gx')?.remove();
  const x = document.createElement('button'); x.className = 'btn glass'; x.id = 'gx'; x.textContent = 'Salir'; x.onclick = () => endGame(); $('hud').append(x);
  if (mode === 'safari') banner('Safari marino', 'Toca barcos, ballenas y delfines para fotografiarlos'); else nextPhase();
  hudGame();
}
function nextPhase() { game.phase = (game.phase + 1) % PHASES.length; if (game.phase === 0 && game.t > 1) { game.level++; banner(`Nivel ${game.level}`, 'Más rápido, más puntos'); setTimeout(() => game && banner(...PHASES[0]), 1600); } else banner(PHASES[game.phase][0], PHASES[game.phase][1]); game.phaseT = PHASES[game.phase][2]; if (game.phase === 4) spawnBoss(); }
function hudGame() {
  if (!game) return;
  if (game.mode === 'safari') { $('gs').textContent = fmtN(game.score); $('gm').textContent = `${Math.floor(game.left / 60)}:${String(Math.floor(game.left % 60)).padStart(2, '0')}`; $('gl2').textContent = `${game.photos} fotos`; $('gp').textContent = ''; return; }
  $('gs').textContent = fmtN(game.score); $('gm').textContent = '×' + game.mult; $('gm').classList.toggle('hot', game.mult >= 4);
  $('gl2').textContent = '♥'.repeat(Math.max(0, game.lives)) + '♡'.repeat(Math.max(0, 3 - game.lives));
  $('gp').innerHTML = [game.shield > 0 ? '<i style="--c:#4dffa0">Escudo</i>' : '', game.magnet > 0 ? '<i style="--c:#b46bff">Imán</i>' : '', game.cannon > 0 ? '<i style="--c:#ff5a4a">Cañones</i>' : '', game.boost > 0 ? '<i style="--c:#5fe0ff">Turbo</i>' : ''].join('');
}
function endGame(over) {
  if (!game) return; const g = game; g.items.forEach(i => scene.remove(i.m)); g.shots.forEach(s => scene.remove(s)); g.orbs.forEach(s => scene.remove(s)); game = null;
  $('gamehud').classList.add('hide'); $('lgh').classList.add('hide'); stopRain(); if (g.mode === 'fight') { FIGHT.stop(); document.body.classList.remove('fighting'); } if (g.mode === 'land') { timeShift = g.ts0; if (hasTTS) speechSynthesis.cancel(); } document.body.classList.remove('gaming'); $('bossbar').classList.add('hide'); $('panel').classList.remove('hide'); $('rail').classList.remove('hide'); $('gx')?.remove(); $('speed').classList.remove('on');
  if (!over || g.mode === 'land') return;
  const k = g.mode === 'safari' ? 'safari' : 'adv'; const rec = g.score > best[k]; if (rec) { best[k] = g.score; store.set(k === 'safari' ? 'best4' : 'best5', g.score); }
  const stats = g.mode === 'safari' ? `<div><span>Fotos</span><b>${g.photos}</b></div><div><span>Récord</span><b>${fmtN(best[k])}</b></div>` : `<div><span>Nivel</span><b>${g.level}</b></div><div><span>Combo máximo</span><b>${g.maxCombo}</b></div><div><span>Estrellas</span><b>${g.stars}</b></div><div><span>Platillos</span><b>${g.kills}</b></div>`;
  dialog(`<h2>${rec ? '¡Nuevo récord!' : g.mode === 'safari' ? '¡Se acabó el safari!' : 'Fin de la partida'}</h2><p>${fmtN(g.score)} puntos${rec ? '' : ` · récord ${fmtN(best[k])}`}</p><div class="stats">${stats}</div>`, [['Otra vez', 'pri', () => startGame(g.mode)], ['Volver al vuelo', '']]);
}
function hurt(msg) {
  if (game.roll > 0 || game.inv > 0) return false;
  if (game.shield > 0) { game.shield = 0; game.inv = 1; blip(400); popup(plane.position, '¡Escudo!', '#4dffa0', true); hudGame(); return false; }
  game.lives--; game.combo = 0; game.mult = 1; game.inv = 1.6; game.shake = 0.5; blip(180); buzz(150); $('hurt').classList.remove('on'); void $('hurt').offsetWidth; $('hurt').classList.add('on'); toast(msg, 1300); hudGame();
  if (game.lives <= 0) { endGame(true); return true; } return false;
}
function gainStar(it) { game.combo++; game.stars++; game.maxCombo = Math.max(game.maxCombo, game.combo); const m0 = game.mult; game.mult = Math.min(8, 1 + Math.floor(game.combo / 8)); const pts = 10 * game.mult; game.score += pts; popup(it.m.position, '+' + pts); if (game.mult > m0) { popup(plane.position, `¡Combo ×${game.mult}!`, '#5fe0ff', true); blip(1800); } else blip(900 + Math.min(game.combo, 40) * 18); boom(it.m.position, 0xffd34a, 6, 2); hudGame(); }
// double tap = barrel roll
canvas.addEventListener('pointerdown', () => { if (!game || game.mode !== 'adv') return; const n = performance.now(); if (n - lastTapT < 300 && game.roll <= 0) { game.roll = 0.7; blip(600); } lastTapT = n; });


/* ---------- game: Batalla épica ---------- */
const heroNames = () => { const n = store.get('heroNames2', null); return Array.isArray(n) && n.length === 2 ? n.map((x, i) => (x || '').trim() || ['Jan', 'Xavi'][i]) : ['Jan', 'Xavi']; };
function fsfx(n) { if (!sound || !AC) return; const t = AC.currentTime; const tn = (f1, f2, d, v, type = 'square') => { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(sfxBus); o.start(t); o.stop(t + d + .02); };
  ({ whoosh: () => noiseHit(t, .12, .08, 'bandpass', 2400, 1.5), punch: () => { noiseHit(t, .07, .35, 'bandpass', 1500, 1.2); thump(.3); }, kick: () => { noiseHit(t, .1, .4, 'bandpass', 800, 1); thump(.45); }, hurt: () => tn(420, 180, .18, .08, 'sawtooth'), ko: () => tn(600, 80, .7, .12, 'sawtooth'), jump: () => tn(300, 700, .15, .05),
    pop: () => { tn(900, 1500, .1, .07); noiseHit(t, .15, .2, 'lowpass', 900); }, boom: () => { thump(.9); noiseHit(t, .6, .5, 'lowpass', 500); }, special: () => { tn(200, 1600, .5, .1, 'sawtooth'); noiseHit(t, .5, .15, 'bandpass', 3000, .7); }, zap: () => tn(1800, 300, .12, .05), fire: () => tn(150, 900, .3, .12, 'sawtooth'),
    laser: () => tn(900, 200, .45, .12, 'sawtooth'), charge: () => tn(200, 1200, .8, .05, 'sine'), screech: () => tn(2200, 1400, .35, .05, 'sawtooth') })[n]?.(); }
const FIGHT = createFight({ names: heroNames, sfx: fsfx, say: t => sayNow(t, 1.05), banner, confetti, buzz, toast, unlock: () => { if (sound) audioOn(); },
  onEnd: r => { const opts = game?.fopts; endGame(); if (r.mode === 'coop') { const rec = r.score > store.get('bestFight', 0); if (rec) store.set('bestFight', r.score);
      dialog(`<h2>${rec ? '¡Nuevo récord!' : '¡Buena batalla!'}</h2><p>${heroNames().join(' y ')} han llegado a la oleada ${r.wave}.</p><div class="stats"><div><span>Puntos</span><b>${fmtN(r.score)}</b></div><div><span>Récord</span><b>${fmtN(store.get('bestFight', 0))}</b></div></div>`, [['Volver al vuelo', ''], ['Otra vez', 'pri', () => startGame('fight', opts)]]); }
    else dialog(`<h2>¡${r.winner} gana el duelo!</h2><p class="stars" style="font-size:30px">${r.wins[0]} – ${r.wins[1]}</p><p>${r.names[0]} contra ${r.names[1]}</p>`, [['Volver al vuelo', ''], ['Revancha', 'pri', () => startGame('fight', opts)]]); } });
function startFight(opts) {
  game = { mode: 'fight', fopts: opts, score: 0, lives: 1, items: [], shots: [], orbs: [], t: 0, shake: 0, roll: 0, inv: 0, z: 0, y: 0, tz: 0, ty: 0 };
  $('gamehud').classList.add('hide'); document.body.classList.add('gaming', 'fighting'); $('panel').classList.add('hide'); $('rail').classList.add('hide'); $('gx')?.remove();
  const x = document.createElement('button'); x.className = 'btn glass'; x.id = 'gx'; x.textContent = 'Salir'; x.onclick = () => endGame(); $('hud').append(x);
  if (sound) audioOn(); FIGHT.start(opts);
}
function fightMenu() { const N = heroNames();
  const card = i => `<div class="hcard"><canvas id="hp${i}" width="150" height="170"></canvas><input id="hn${i}" maxlength="14" value="${N[i].replace(/"/g, '')}" aria-label="Nombre del personaje ${i + 1}"><span>Truco: ${LOOKS[i].spec}</span></div>`;
  dialog(`<h2>Batalla épica</h2><p>Puñetazos, patadas, saltos y un truco épico para cada uno. Toca un nombre para cambiarlo.</p><div class="hcards">${card(0)}${card(1)}</div>
  <h3>Hermanos contra invasores</h3><p class="note">Lucháis juntos contra marcianos, pájaros, águilas y un robot gigante. Tú llevas a uno y el otro te ayuda.</p><div class="go"><button class="btn pri" data-f="coop" data-k="0">Jugar con ${N[0]}</button><button class="btn pri" data-f="coop" data-k="1">Jugar con ${N[1]}</button></div>
  <h3>Duelo entre hermanos</h3><p class="note">Al mejor de tres rondas.</p><div class="go"><button class="btn" data-f="cpu" data-k="0">${N[0]} vs máquina</button><button class="btn" data-f="cpu" data-k="1">${N[1]} vs máquina</button></div><div class="go"><button class="btn" data-f="pvp" data-k="0">Dos jugadores en este móvil</button></div>`, [['Cerrar', '']]);
  for (const i of [0, 1]) { const cv = $('hp' + i), c = cv.getContext('2d'); let T = 0; const h = { look: i, id: i, face: i ? -1 : 1, st: 'idle', stT: 0, y: 0, inv: 0 }; const anim = () => { if (!document.body.contains(cv)) return; T += 1 / 60; c.clearRect(0, 0, 150, 170); const g = c.createRadialGradient(75, 120, 10, 75, 110, 90); g.addColorStop(0, LOOKS[i].aura + '55'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 150, 170); drawHero(c, h, 75, 160, 1.12, T); requestAnimationFrame(anim); }; anim();
    $('hn' + i).onchange = () => { const n = heroNames(); n[i] = $('hn' + i).value.trim() || ['Jan', 'Xavi'][i]; store.set('heroNames2', n); }; }
  document.querySelectorAll('#msgc [data-f]').forEach(b => b.onclick = () => { const n = heroNames(); for (const i of [0, 1]) n[i] = $('hn' + i).value.trim() || n[i]; store.set('heroNames2', n); hideAll(); startGame('fight', { mode: b.dataset.f, pick: +b.dataset.k }); });
}
/* ---------- game: Aterriza tú ---------- */
const LLV = [{ n: 'Calma de día', sub: 'Mantén dos luces blancas y dos rojas a la izquierda de la pista', wind: 0, gust: .6, night: false, rain: false },
  { n: 'Viento cruzado', sub: 'El viento te empuja de lado: corrige hacia el centro', wind: 5, gust: 3, night: false, rain: false },
  { n: 'Aterrizaje nocturno', sub: 'Guíate por las luces de aproximación y de pista', wind: 2.5, gust: 1.5, night: true, rain: false },
  { n: 'Tormenta', sub: 'Lluvia, rachas y poca visibilidad. ¡Suerte, comandante!', wind: 6, gust: 5, night: false, rain: true }];
function landLevels() { const ls = store.get('landStars', [0, 0, 0, 0]);
  const rows = LLV.map((l, i) => { const lock = i > 0 && !ls[i - 1]; return `<button class="lvl${lock ? ' lock' : ''}" data-l="${i + 1}" ${lock ? 'disabled' : ''}><b>${i + 1}. ${l.n}</b><span>${lock ? 'Aterriza en el nivel anterior para desbloquearlo' : l.sub}</span><em>${lock ? '🔒' : '★'.repeat(ls[i]) + '☆'.repeat(3 - ls[i])}</em></button>`; }).join('');
  dialog(`<h2>Aterriza tú</h2><p>Arrastra arriba o abajo para subir o bajar el morro, y a los lados para alinearte con la pista. Toca tierra con suavidad en la zona de las marcas blancas.</p><div class="lvls">${rows}</div>`, [['Cerrar', '']]);
  document.querySelectorAll('.lvl').forEach(b => b.onclick = () => { hideAll(); startGame('land', +b.dataset.l); }); }
function startLand(lv) {
  const L0 = LLV[lv - 1];
  game = { mode: 'land', level: lv, score: 0, lives: 1, items: [], shots: [], orbs: [], t: 0, x: 4300, h: 245, vs: -3.7, v: 72, z: (Math.random() < .5 ? -1 : 1) * (14 + Math.random() * 12), vz: 0, tz: 0, ty: 0, y: 0, state: 'fly', flare: 0, wz: 0, tdT: 0, seed: Math.random() * 100, ts0: timeShift, calls: {}, warnT: 0, hudT: 0, shake: 0, roll: 0, inv: 0 };
  // light for the level: day or night where the plane is now
  const sunAt = sh => { const su = sunInfo(Date.now() + sh); return Math.asin(clamp(toVec(su.lat, su.lon).dot(toVec(L.lat, L.lon)), -1, 1)) * R2D; };
  if (L0.night ? sunAt(timeShift) > -6 : sunAt(timeShift) < 8) { let best = timeShift, bv = L0.night ? 99 : -99; for (let hh = 0; hh < 24; hh += 1) { const sh = timeShift + hh * 3600000, e = sunAt(sh); if (L0.night ? e < bv : e > bv) { bv = e; best = sh; } } timeShift = best; }
  visAlt = game.h + 200; $('gamehud').classList.add('hide'); $('lgh').classList.remove('hide'); document.body.classList.add('gaming'); $('panel').classList.add('hide'); $('rail').classList.add('hide'); $('gx')?.remove();
  const x = document.createElement('button'); x.className = 'btn glass'; x.id = 'gx'; x.textContent = 'Salir'; x.onclick = () => endGame(); $('hud').append(x);
  if (L0.rain) startRain(); banner(`Nivel ${lv}: ${L0.n}`, L0.sub); $('lghint').classList.add('on'); setTimeout(() => $('lghint').classList.remove('on'), 6500);
  if (sound) audioOn(); setTimeout(() => game?.mode === 'land' && sayNow('Autorizado a aterrizar, pista dos siete', 1.05), 1800);
}
function updateLandGame(dt) {
  const g = game, L0 = LLV[g.level - 1]; g.t += 0;
  const tt = g.t + g.seed, wind = L0.wind * Math.sin(tt * .23) + L0.gust * (Math.sin(tt * 1.7) * .6 + Math.sin(tt * 3.1 + 1) * .4);
  g.wz = wind;
  if (g.state === 'fly') {
    const vsT = -3.75 + g.ty * .32; g.vs += (vsT - g.vs) * Math.min(1, dt * 1.5); g.flare = clamp(g.ty * .01, -.08, .12);
    g.vs += (L0.gust ? Math.sin(tt * 2.3) * L0.gust * .08 : 0) * dt * 10 * .1;
    g.h += g.vs * dt; g.v = 72 - clamp((4300 - g.x) / 4300, 0, 1) * 4; g.x -= g.v * dt;
    g.vz = (g.tz - g.z) * 1.1 + wind * .85; g.z += g.vz * dt;
    // callouts like the real radio altimeter
    for (const c of [100, 50, 30, 20, 10]) if (g.h < c && !g.calls[c]) { g.calls[c] = 1; sayNow(String(c), 1.25); }
    const dev = g.h - (g.x + 400) * 0.0524; g.warnT -= dt; if (dev < -22 && g.h > 15 && g.warnT <= 0) { g.warnT = 1.2; blip(520); $('lgwarn').textContent = '¡Demasiado bajo!'; $('lgwarn').classList.add('on'); } else if (dev > -22) $('lgwarn').classList.remove('on');
    if (g.x < -1300 && g.h > 25) return landResult({ ok: false, why: 'Aproximación frustrada', txt: 'Has pasado la pista demasiado alto. En la vida real tocaría "motor y al aire" y volver a intentarlo.' });
    if (g.h <= 0) touchLand();
  } else if (g.state === 'roll') {
    g.tdT += dt; g.h = 0; g.vs = 0; g.v = Math.max(0, g.v - (g.tdT > 1.5 ? 3.2 : .8) * dt); g.x -= g.v * dt; g.vz = (0 - g.z) * .25; g.z += g.vz * dt;
  } else g.v = Math.max(0, g.v - 25 * dt);
  g.hudT -= dt; if (g.hudT <= 0) { g.hudT = .1; hudLand(); }
}
function touchLand() {
  const g = game, past = -g.x, vs = g.vs, z = Math.abs(g.z); g.h = 0;
  if (g.x > 0) return landCrash('¡Has tocado tierra antes de la pista!', 'Te has quedado corto. Sigue las luces PAPI: dos blancas y dos rojas.');
  if (z > 22) return landCrash('Te has salido de la pista', 'Alinéate antes con el centro: arrastra a los lados durante la aproximación.');
  if (past > 2700) return landCrash('Te has comido la pista', 'Has aterrizado demasiado lejos. Baja antes, siguiendo la senda.');
  if (vs < -4.3) return landCrash('¡Golpe muy fuerte!', 'El tren de aterrizaje no lo ha aguantado. Justo antes de tocar, arrastra un poco hacia arriba para suavizar.');
  const stars = vs > -1.3 ? 3 : vs > -2.4 ? 2 : 1, zone = past > 150 && past < 800, center = z < 4;
  const score = Math.round(600 * (1 + vs / 4.3)) + (zone ? 250 : 0) + (center ? 150 : Math.round(150 * (1 - z / 22)));
  g.state = 'roll'; g.tdT = 0; smokeT = 1.1; touchdownSnd(); buzz(80); g.shake = stars === 1 ? .4 : .15;
  const msg = stars === 3 ? '¡Como una pluma!' : stars === 2 ? '¡Buen aterrizaje!' : 'Un poco duro, pero entero';
  banner(msg, '★'.repeat(stars) + '☆'.repeat(3 - stars)); setTimeout(() => { applause(3 + stars * 2); if (stars === 3) confetti(); }, 900);
  setTimeout(() => landResult({ ok: true, stars, score, vs, past, z, zone, center, msg }), 6500);
}
function landCrash(why, txt) { const g = game; g.state = 'crash'; g.h = 0; g.shake = .8; thump(.9); buzz(300); boom(new THREE.Vector3(0, -3, g.z), 0xffa040, 30, 7); touchdownSnd(); $('hurt').classList.remove('on'); void $('hurt').offsetWidth; $('hurt').classList.add('on'); setTimeout(() => landResult({ ok: false, why, txt }), 1800); }
function landResult(r) { const g = game; if (!g || g.mode !== 'land' || g.done) return; g.done = true; const lv = g.level, ls = store.get('landStars', [0, 0, 0, 0]);
  let rec = false; if (r.ok && r.stars > ls[lv - 1]) { ls[lv - 1] = r.stars; store.set('landStars', ls); rec = true; }
  endGame();
  if (!r.ok) { dialog(`<h2>${r.why}</h2><p>${r.txt}</p>`, [['Volver al vuelo', ''], ['Reintentar', 'pri', () => startGame('land', lv)]]); return; }
  const fpm = Math.round(-r.vs * 196.85);
  dialog(`<h2>${r.msg}</h2><p class="stars">${'★'.repeat(r.stars)}<i>${'☆'.repeat(3 - r.stars)}</i></p><p>${fmtN(r.score)} puntos${rec ? ' · ¡mejor marca del nivel!' : ''}</p><div class="stats">
    <div><span>Velocidad vertical</span><b>${(-r.vs).toFixed(1).replace('.', ',')} m/s</b><span>${fmtN(fpm)} pies/min</span></div><div><span>Distancia al umbral</span><b>${fmtN(Math.round(r.past))} m</b><span>${r.zone ? 'en la zona de toma' : 'fuera de la zona ideal'}</span></div>
    <div><span>Desvío del eje</span><b>${r.z.toFixed(1).replace('.', ',')} m</b><span>${r.center ? '¡clavado!' : 'casi'}</span></div><div><span>Nivel</span><b>${lv} de 4</b><span>${LLV[lv - 1].n}</span></div></div>`,
    lv < 4 ? [['Salir', ''], ['Repetir', '', () => startGame('land', lv)], ['Siguiente', 'pri', () => startGame('land', lv + 1)]] : [['Volver al vuelo', ''], ['Repetir', 'pri', () => startGame('land', lv)]]); }
function hudLand() { const g = game; if (!g) return; const dev = g.h - (Math.max(-400, g.x) + 400) * 0.0524;
  $('lga').textContent = fmtN(Math.max(0, Math.round(g.h))); $('lgv').textContent = (g.vs >= 0 ? '+' : '') + g.vs.toFixed(1).replace('.', ','); $('lgd').textContent = g.x > 0 ? (g.x / 1000).toFixed(1).replace('.', ',') + ' km' : 'pista';
  $('lgv').parentElement.classList.toggle('hot', g.vs < -4.3 && g.h < 40); $('lggs').style.transform = `translateY(${clamp(-dev / 40, -1, 1) * 46}px)`; $('lgloc').style.transform = `translateX(${clamp(g.z / 25, -1, 1) * 56}px)`; }
let rainC = null;
function startRain() { stopRain(); const dpr = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas'); c.id = 'rain'; c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1'; c.width = innerWidth * dpr; c.height = innerHeight * dpr; document.body.append(c); rainC = c; const x = c.getContext('2d');
  const drops = Array.from({ length: 160 }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, l: (10 + Math.random() * 22) * dpr, v: (14 + Math.random() * 10) * dpr }));
  (function step() { if (rainC !== c) return; x.clearRect(0, 0, c.width, c.height); x.strokeStyle = 'rgba(210,225,255,.38)'; x.lineWidth = 1.2 * dpr; x.beginPath(); for (const d of drops) { x.moveTo(d.x, d.y); x.lineTo(d.x - d.l * .35, d.y + d.l); d.y += d.v; d.x -= d.v * .35; if (d.y > c.height) { d.y = -d.l; d.x = Math.random() * c.width * 1.3; } } x.stroke(); if (Math.random() < .004) { x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(0, 0, c.width, c.height); thump(.2); } requestAnimationFrame(step); })(); }
function stopRain() { rainC?.remove(); rainC = null; }
function updateGame(dt) {
  updateFx(dt);
  if (!game) return; game.t += dt;
  if (game.mode === 'land') { updateLandGame(dt); return; }
  if (game.mode === 'fight') { FIGHT.update(dt); return; }
  if (game.mode === 'safari') { const pl = Math.ceil(game.left); game.left -= dt; if (Math.ceil(game.left) !== pl) hudGame(); if (game.left <= 0) endGame(true); return; }
  const g = game; ['shield', 'magnet', 'cannon', 'boost', 'roll', 'inv'].forEach(k => { const was = g[k] > 0; g[k] = Math.max(0, g[k] - dt); if (was && g[k] === 0 && k !== 'roll' && k !== 'inv') hudGame(); });
  if (g.shield > 0) g.shield += dt; // shield lasts until hit
  $('speed').classList.toggle('on', g.boost > 0);
  g.speed = (150 + g.level * 25 + g.t * 0.4) * (g.boost > 0 ? 1.8 : 1);
  g.phaseT -= dt; if (g.phase !== 4 && g.phaseT <= 0) nextPhase();
  for (const k in g.sp) g.sp[k] -= dt;
  if (g.sp.star <= 0) { g.sp.star = g.phase === 4 ? 3 : 1.6; spawnStars(); }
  if (g.sp.ring <= 0) { g.sp.ring = 9; addItem({ kind: 'ring', x: 800, y: (Math.random() - .5) * 16, z: (Math.random() - .5) * 34, m: new THREE.Mesh(ringG, boostM) }); }
  if (g.sp.pow <= 0) { g.sp.pow = 11; const ks = Object.keys(POW).filter(k => k !== 'heart' || g.lives < 3); spawnPow(ks[Math.random() * ks.length | 0]); }
  if (g.sp.haz <= 0) { const ph = g.phase; g.sp.haz = Math.max(.6, (ph === 1 ? 2 : ph === 2 ? 1.4 : ph === 3 ? 1.5 : 99) - g.level * .15); if (ph === 1) spawnFlock(); else if (ph === 2) spawnStorm(); else if (ph === 3) spawnSaucer(); }
  // shooting
  if (g.cannon > 0 || g.phase >= 3) { g.fire -= dt; if (g.fire <= 0) { g.fire = .14; for (const dz of g.cannon > 0 ? [-4, 0, 4] : [0]) { const s = new THREE.Mesh(laserG, laserM); s.position.set(24, g.y + .3, g.z + dz); s.userData = { life: 1.4 }; scene.add(s); g.shots.push(s); } } }
  for (const s of g.shots) { s.position.x += 700 * dt; s.userData.life -= dt; let tg = null, bd = 1e9; for (const it of g.items) if (it.kind === 'alien' && !it.dead && it.x > s.position.x) { const d = Math.hypot(it.y - s.position.y, it.z - s.position.z); if (d < (it.boss ? 40 : 18) && d < bd) { bd = d; tg = it; } } if (tg) { s.position.y += (tg.y - s.position.y) * Math.min(1, dt * 6); s.position.z += (tg.z - s.position.z) * Math.min(1, dt * 6); } }
  g.shots = g.shots.filter(s => { if (s.userData.life <= 0) { scene.remove(s); return false; } return true; });
  for (const o of g.orbs) { o.position.addScaledVector(o.userData.v, dt); o.position.x -= g.speed * .3 * dt; if (!o.userData.dead && Math.abs(o.position.x) < 4 && Math.hypot(o.position.y - g.y, o.position.z - g.z) < 4) { o.userData.dead = true; if (hurt('¡Te han dado!')) return; } }
  g.orbs = g.orbs.filter(o => { if (o.position.x < -60 || o.userData.dead) { scene.remove(o); return false; } return true; });
  const now = performance.now() / 1000, pp = new THREE.Vector3(0, g.y, g.z);
  for (const it of g.items) {
    const px = it.x; it.x -= g.speed * dt;
    if (it.kind === 'star') { it.m.rotation.x += dt * 3; if (g.magnet > 0 && it.x < 200 && it.x > -5) { it.y += (g.y - it.y) * Math.min(1, dt * 4); it.z += (g.z - it.z) * Math.min(1, dt * 4); } }
    if (it.kind === 'pow') it.m.rotation.set(now, now * 1.3, 0);
    if (it.kind === 'ring') it.m.rotation.x += dt;
    if (it.kind === 'bird') { it.z += it.vz * dt; it.ph += dt * 12; const f = Math.sin(it.ph) * .7; it.m.userData.w[0].rotation.x = -f; it.m.userData.w[1].rotation.x = f; it.m.rotation.y = Math.PI + Math.atan2(it.vz, 60); }
    if (it.kind === 'storm') { it.zap -= dt; if (it.zap <= 0 && it.x < 600) { it.zap = .6 + Math.random() * 1.6; bolt(it.m.position); blip(120); it.m.children.forEach(c => c.material === stormM); } }
    if (it.kind === 'alien') { it.ph += dt * 2; it.m.rotation.y += dt * 2.5;
      if (it.boss) { if (it.x < 300) { it.x = 300; it.z = Math.sin(now * .7) * 26; it.y = Math.sin(now * 1.1) * 10; } it.fire -= dt; if (it.fire <= 0 && it.x <= 300) { it.fire = Math.max(.7, 1.6 - g.level * .2); for (const s of [-.12, 0, .12]) fireOrb(it, s); } $('bossf').style.width = (it.hp / it.max * 100) + '%'; }
      else { it.z += Math.sin(it.ph) * dt * 16; it.y += Math.cos(it.ph * .7) * dt * 7; it.fire -= dt; if (it.fire <= 0 && it.x < 600 && it.x > 150) { it.fire = 2.2; fireOrb(it); } }
      for (const s of g.shots) if (!it.dead && s.userData.life > 0 && Math.abs(s.position.x - it.x) < (it.boss ? 16 : 9) && Math.hypot(s.position.y - it.y, s.position.z - it.z) < (it.boss ? 18 : 8)) { s.userData.life = 0; it.hp--; boom(s.position, 0x7ff6ff, 3, 2);
        if (it.hp <= 0) { it.dead = true; const pts = (it.boss ? 1000 : 100) * g.mult; g.score += pts; g.kills++; popup(it.m.position, '+' + fmtN(pts), '#ff8fe0', it.boss); boom(it.m.position, it.boss ? 0xff4fd8 : 0xff9a3c, it.boss ? 50 : 18, it.boss ? 8 : 4); blip(it.boss ? 300 : 700); buzz(it.boss ? 300 : 40); if (it.boss) { g.boss = null; $('bossbar').classList.add('hide'); g.orbs.forEach(o => o.userData.dead = true); setTimeout(() => game && nextPhase(), 1200); } hudGame(); } }
    }
    it.m.position.set(it.x, it.y, it.z);
    if (!it.dead && px > 3 && it.x <= 3) { const d = Math.hypot(it.y - g.y, it.z - g.z);
      if (it.kind === 'star') { if (d < 6) { it.dead = true; gainStar(it); } else if (g.combo > 0) { g.combo = Math.floor(g.combo * .6); g.mult = Math.min(8, 1 + Math.floor(g.combo / 8)); hudGame(); } }
      else if (it.kind === 'ring' && d < 7) { it.dead = true; g.boost = 3; g.score += 50 * g.mult; popup(it.m.position, '¡Turbo!', '#5fe0ff', true); blip(1400); hudGame(); }
      else if (it.kind === 'pow' && d < 7) { it.dead = true; if (it.type === 'heart') g.lives = Math.min(5, g.lives + 1); else g[it.type] = it.type === 'shield' ? 1 : 9; popup(it.m.position, POW[it.type][1], '#' + POW[it.type][0].toString(16).padStart(6, '0'), true); blip(1600); boom(it.m.position, POW[it.type][0], 12, 3); hudGame(); }
      else if (it.kind === 'storm' && d < 10) { it.dead = true; bolt(pp); if (hurt('¡Rayo!')) return; }
      else if (it.kind === 'bird' && d < 5.5) { it.dead = true; boom(it.m.position, 0xffffff, 8, 2); if (hurt('¡Pájaro!')) return; }
      else if (it.kind === 'alien' && !it.boss && d < 9) { it.dead = true; boom(it.m.position); if (hurt('¡Choque!')) return; } }
    if (it.dead && it.kind !== 'storm') it.m.visible = false;
  }
  g.items = g.items.filter(it => { if (it.x < -80 || (it.dead && it.kind === 'alien')) { scene.remove(it.m); return false; } return true; });
}
// quiz
let Q = null;
$('g2').onclick = () => { const pool = QUIZ.filter(n => WORLD.find(c => c.n === n)); Q = { i: 0, ok: 0, order: pool.sort(() => Math.random() - .5).slice(0, 10), pool }; show('quiz'); quizStep(); };
$('qx').onclick = () => { Q = null; hideAll(); };
function quizStep() {
  if (Q.i >= Q.order.length) { const rec = Q.ok > best.quiz; if (rec) { best.quiz = Q.ok; store.set('best2', Q.ok); } dialog(`<h2>${Q.ok >= 8 ? '¡Eres un geógrafo!' : Q.ok >= 5 ? '¡Bien hecho!' : 'A seguir practicando'}</h2><p>Has acertado <b style="color:#fff">${Q.ok} de 10</b>${rec ? ' · nuevo récord' : ''}.</p>`, [['Jugar otra vez', 'pri', () => $('g2').click()], ['Volver al vuelo', '']]); Q = null; return; }
  const name = Q.order[Q.i]; $('qh').textContent = `Pregunta ${Q.i + 1} de 10`;
  const c = WORLD.find(w => w.n === name), cv = $('qcv'), r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio); cv.width = r.width * dpr; cv.height = r.height * dpr; const x = cv.getContext('2d');
  let rings = c.p.map(p => p[0]); const area = rg => { let a = 0; for (let i = 0; i < rg.length - 2; i += 2) a += rg[i] * rg[i + 3] - rg[i + 2] * rg[i + 1]; return Math.abs(a); }; const amax = Math.max(...rings.map(area)); rings = rings.filter(rg => area(rg) > amax * 0.01);
  if (name === 'Russia' || name === 'Fiji' || name === 'United States of America') rings = rings.map(rg => rg.map((v, i) => i % 2 === 0 && v < 0 ? v + 360 : v)); if (name === 'United States of America') rings = rings.filter(rg => rg[0] < 300 && rg[0] > 230 || rg[0] < 0);
  let mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9; const kx = Math.cos(((c.b[1] + c.b[3]) / 2) * D2R);
  rings.forEach(rg => { for (let i = 0; i < rg.length; i += 2) { mnx = Math.min(mnx, rg[i] * kx); mxx = Math.max(mxx, rg[i] * kx); mny = Math.min(mny, rg[i + 1]); mxy = Math.max(mxy, rg[i + 1]); } });
  const sc = Math.min(cv.width * .86 / (mxx - mnx), cv.height * .82 / (mxy - mny)); const ox = (cv.width - (mxx - mnx) * sc) / 2, oy = (cv.height - (mxy - mny) * sc) / 2;
  x.clearRect(0, 0, cv.width, cv.height); x.beginPath(); rings.forEach(rg => { for (let i = 0; i < rg.length; i += 2) { const X = ox + (rg[i] * kx - mnx) * sc, Y = oy + (mxy - rg[i + 1]) * sc; i ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.closePath(); });
  const g = x.createLinearGradient(0, 0, cv.width, cv.height); g.addColorStop(0, '#5fe0ff'); g.addColorStop(1, '#ff6a45'); x.fillStyle = g; x.fill(); x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 2 * dpr; x.stroke();
  const opts = [name]; while (opts.length < 4) { const o = Q.pool[(Math.random() * Q.pool.length) | 0]; if (!opts.includes(o)) opts.push(o); } opts.sort(() => Math.random() - .5);
  $('qopts').innerHTML = opts.map(o => `<button data-n="${o}">${esName(o)}</button>`).join('');
  $('qopts').querySelectorAll('button').forEach(b => b.onclick = () => { if (Q.done) return; Q.done = true; const good = b.dataset.n === name; if (good) Q.ok++; b.classList.add(good ? 'good' : 'bad'); if (!good) $('qopts').querySelector(`[data-n="${CSS.escape(name)}"]`).classList.add('good'); blip(good ? 1300 : 300); setTimeout(() => { Q.done = false; Q.i++; quizStep(); }, 1100); });
}

/* ---------- main loop ---------- */
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, hiQ ? 2 : 1.25)); renderer.setSize(w, h, false); composer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); composer.setSize(w, h); cam.aspect = gCam.aspect = w / h; cam.updateProjectionMatrix(); gCam.fov = w < h ? 55 : 40; gCam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let prevT = performance.now(), hudT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - prevT) / 1000); prevT = now;
  if (F) { compute(); updateGame(dt); updateScene(dt * (clock.mult > 1 && L.src !== 'gps' ? Math.min(clock.mult, 20) : 1)); hudT -= dt; if (hudT <= 0 && !$('hud').classList.contains('hide')) { hudT = 0.25; hud(); } }
  const isG = camMode === 'globe' && F; if (isG) updateGlobeCam(dt); else updateCamera(dt); if (hiQ) { rPass.scene = isG ? gScene : scene; rPass.camera = isG ? gCam : cam; bloom.strength = isG ? .3 : .38; composer.render(dt); } else renderer.render(isG ? gScene : scene, isG ? gCam : cam); if (photoReq) takePhoto();
}
if ('serviceWorker' in navigator && location.protocol === 'https:' && !/claude|anthropic/.test(location.hostname)) addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
async function init() {
  try { const r = await fetch('./world.json'); const raw = await r.json(); WORLD = raw.map(c => { let b = [180, 90, -180, -90]; c.p.forEach(p => { const rg = p[0]; for (let i = 0; i < rg.length; i += 2) { b[0] = Math.min(b[0], rg[i]); b[2] = Math.max(b[2], rg[i]); b[1] = Math.min(b[1], rg[i + 1]); b[3] = Math.max(b[3], rg[i + 1]); } }); return { n: c.n, p: c.p, b }; }); } catch { WORLD = []; }
  try { const ld = async u => createImageBitmap(await (await fetch(u)).blob()); [EARTH, NIGHT] = await Promise.all([ld('./earth.jpg'), ld('./night.jpg')]); { const [nc2, nx2] = cvs(2048, 1024); nx2.drawImage(NIGHT, 0, 0, 2048, 1024); nightTex.image = nc2; nightTex.needsUpdate = true; } terCenter = null; } catch (e) { console.warn('earth', e); }
  drawGlobe();
  try { await document.fonts.ready; } catch {}
  PU.paint.map = fuselageTex(false); PU.paint.needsUpdate = true;
  refreshEnv(); startGPS();
  const saved = store.get('flight', null);
  if (saved && AP[saved.o] && AP[saved.d]) { F = buildFlight(saved.o, saved.d); clock = saved.clock; setupGlobeRoute(); const t = simNow(); if (t > F.T + 3600) { F = null; } }
  if (F) { sel.o = F.o; setO(A_(F.o)); setD(A_(F.d)); planF = F; $('hud').classList.remove('hide'); setCam(store.get('cam', 'chase')); lastPhase = null; compute(); lastPhase = L.phase; }
  else { F = buildFlight('MAD', 'JFK'); setupGlobeRoute(); clock = { real: Date.now(), sim: -10, mult: 1 }; camMode = 'orbit'; orbit = { yaw: 2.2, pitch: 0.12, dist: 62 }; openPlan(); F_preview = true; }
  $('load').remove(); requestAnimationFrame(frame);
}
let F_preview = false;
window.ventanilla = { lg: () => game, sg: (m, l) => startGame(m, l), life: () => lifeItems.filter(it => !it.shot).map(it => { const p = it.g.position.clone().project(cam); return [Math.round((p.x + 1) / 2 * innerWidth), Math.round((1 - p.y) / 2 * innerHeight), p.z, it.kind]; }).filter(a => a[2] < 1 && a[0] > 20 && a[0] < innerWidth - 20 && a[1] > 150 && a[1] < innerHeight - 100), np: () => game && nextPhase(), gm: () => game && ({ ph: game.phase, sc: game.score, n: game.items.length, l: game.lives }), route: (o, d) => { setO(A_(o)); setD(A_(d)); planSummary(); }, ter: () => terC.toDataURL('image/jpeg', .8), hide: (k) => { ({ terrain, base, land, sea, seaLife })[k].visible = false; }, dbg: () => ({ lo: landM.opacity, so: seaU.op.value, lv: land.visible, sv: sea.visible, ly: land.position.y, ty: terrain.position.y, va: visAlt, seaK, lifeV: seaLife.visible, ak: auroraU.k.value, av: aurora.visible, mv: moon.visible, night: L.night, ap: aurora.position.toArray().map(Math.round), cp: cam.position.toArray().map(Math.round), far: cam.far }), shift: h => { timeShift = h * 3600000; }, setSim: t => setSim(t), get F() { return F; }, get L() { return L; } };
init();
}
