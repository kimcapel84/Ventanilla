// Batalla épica: dos hermanos que luchan juntos contra invasores o entre ellos, sobre el avión.
// Personajes dibujados a mano en canvas (no se usan fotos).
export const LOOKS = [
  { hair: '#1d1712', style: 'spiky', skin: '#d9a37c', jacket: '#1b1c20', quilt: '#43464d', hood: '#bccfc1', hoodie: '#bccfc1', pants: '#131418', shoe: '#121212', sole: '#f4f4f4', lace: '#ffffff', tall: 1, spec: 'Tornado eléctrico', aura: '#7fe8ff' },
  { hair: '#1a130f', style: 'messy', skin: '#d6a07a', jacket: '#1c1d21', quilt: '#43464d', hood: '#4e5944', hoodie: '#5a6550', pants: '#15161a', shoe: '#d1231f', sole: '#f2f2f2', lace: '#151515', tall: .86, spec: 'Superbola de energía', aura: '#ffb02e' }];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;

// ---------- drawing ----------
function limb(x, ax, ay, a, len, f) { return [ax + Math.sin(a) * len * f, ay + Math.cos(a) * len]; }
function pose(h, T) {
  const st = h.st, t = h.stT, P = { torso: 0, ba1: .35, ba2: 2.3, fa1: .75, fa2: 2.45, bl1: -.22, bl2: -.32, fl1: .24, fl2: .06, bob: Math.sin(T * 4 + h.id) * 1.4 };
  if (st === 'walk') { const ph = T * 11; P.fl1 = Math.sin(ph) * .55; P.fl2 = P.fl1 - .25 * Math.max(0, Math.cos(ph)); P.bl1 = -Math.sin(ph) * .55; P.bl2 = P.bl1 - .25 * Math.max(0, -Math.cos(ph)); P.bob = Math.abs(Math.sin(ph)) * 2; }
  if (st === 'punch') { const e = t < .1 ? t / .1 : 1 - clamp((t - .1) / .18, 0, 1); P.fa1 = lerp(.75, 1.57, e); P.fa2 = lerp(2.45, 1.57, e); P.torso = .18 * e; P.ba1 = .1; }
  if (st === 'kick') { const e = t < .16 ? t / .16 : 1 - clamp((t - .2) / .22, 0, 1); P.fl1 = lerp(.24, 1.55, e); P.fl2 = lerp(.06, 1.62, e); P.torso = -.28 * e; P.fa1 = lerp(.75, 2.2, e); P.ba1 = lerp(.35, -1.2, e); }
  if (st === 'jump' || (h.y < -2 && st !== 'jkick' && st !== 'hurt' && st !== 'spec')) { P.fl1 = .95; P.fl2 = -.25; P.bl1 = .5; P.bl2 = -.6; P.fa1 = 2.4; P.fa2 = 2.9; P.ba1 = 2.1; P.ba2 = 2.6; }
  if (st === 'jkick') { P.fl1 = 1.25; P.fl2 = 1.35; P.bl1 = .7; P.bl2 = -.5; P.torso = -.2; P.fa1 = 1.9; P.ba1 = -1; }
  if (st === 'hurt') { P.torso = -.38; P.fa1 = 2.6; P.fa2 = 3; P.ba1 = -.8; P.bl1 = -.4; P.fl1 = .4; }
  if (st === 'win') { P.fa1 = 3.0; P.fa2 = 3.1; P.ba1 = -.6; P.ba2 = .9; P.bob = Math.abs(Math.sin(T * 6)) * 6; }
  if (st === 'spec') { if (h.look === 0) { P.fa1 = P.ba1 = 1.57; P.fa2 = P.ba2 = 1.57; } else { const e = clamp(t / .3, 0, 1); P.fa1 = P.ba1 = lerp(1.1, 1.6, e); P.fa2 = P.ba2 = lerp(2.2, 1.55, e); P.torso = .22 * e; } }
  return P;
}
export function drawHero(c, h, x, gy, S, T) {
  const L = LOOKS[h.look], k = S * L.tall * .95, f = h.face, P = pose(h, T);
  c.save(); c.translate(x, gy + h.y);
  if (h.st === 'ko') { c.translate(0, -6 * k); c.rotate(-f * 1.45); }
  if (h.st === 'spec' && h.look === 0) c.scale(Math.cos(h.stT * 26), 1);
  if (h.inv > 0 && Math.floor(h.inv * 14) % 2) c.globalAlpha = .45;
  const hipY = -(46 * k) - P.bob * k * .5, lean = P.torso;
  const shX = Math.sin(lean) * 36 * k * f, shY = hipY - Math.cos(lean) * 36 * k;
  const leg = (a1, a2, front) => { const [kx, ky] = limb(0, 0, hipY, a1, 24 * k, f); const [fx, fy] = limb(0, kx, ky, a2, 23 * k, f);
    c.strokeStyle = L.pants; c.lineWidth = 12.5 * k; c.lineCap = 'round'; c.beginPath(); c.moveTo(front ? 2 * k * f : -2 * k * f, hipY); c.lineTo(kx, ky); c.lineTo(fx, fy); c.stroke();
    c.save(); c.translate(fx, fy); c.rotate(f > 0 ? a2 * .0 : 0); c.fillStyle = L.shoe; c.beginPath(); c.roundRect(-5 * k * (f > 0 ? 1 : 2.2), -5 * k, 15.5 * k, 9 * k, 4 * k); c.fill(); c.fillStyle = L.sole; c.fillRect(-5 * k * (f > 0 ? 1 : 2.2), 2.4 * k, 15.5 * k, 2.6 * k);
    c.strokeStyle = L.lace; c.lineWidth = 1.2 * k; c.beginPath(); for (let i = 0; i < 3; i++) { const lx = (f > 0 ? 1 : -1) * (1 + i * 2.6) * k; c.moveTo(lx, -4.5 * k); c.lineTo(lx + 1.6 * k * f, -1.5 * k); } c.stroke(); c.restore(); };
  const arm = (a1, a2) => { const [ex, ey] = limb(0, shX, shY + 4 * k, a1, 18 * k, f); const [hx, hy] = limb(0, ex, ey, a2, 17 * k, f);
    c.strokeStyle = L.jacket; c.lineWidth = 12 * k; c.lineCap = 'round'; c.beginPath(); c.moveTo(shX, shY + 4 * k); c.lineTo(ex, ey); c.lineTo(hx, hy); c.stroke();
    c.strokeStyle = L.quilt; c.lineWidth = 1.2 * k; c.beginPath(); c.moveTo(lerp(shX, ex, .5) - 4 * k, lerp(shY, ey, .5)); c.lineTo(lerp(shX, ex, .5) + 4 * k, lerp(shY, ey, .5) + 1 * k); c.stroke();
    c.fillStyle = L.hoodie; c.beginPath(); c.arc(hx, hy, 5 * k, 0, 7); c.fill(); c.fillStyle = L.skin; c.beginPath(); c.arc(hx + Math.sin(a2) * 3 * k * f, hy + Math.cos(a2) * 3 * k, 5.6 * k, 0, 7); c.fill(); };
  arm(P.ba1, P.ba2); leg(P.bl1, P.bl2, false);
  // torso: puffer jacket
  c.save(); c.translate(0, hipY); c.rotate(lean * f); c.fillStyle = L.hood; c.beginPath(); c.ellipse(-6 * k * f, -36 * k, 13 * k, 8 * k, 0, 0, 7); c.fill();
  c.fillStyle = L.jacket; c.beginPath(); c.roundRect(-17 * k, -40 * k, 34 * k, 44 * k, 11 * k); c.fill();
  c.strokeStyle = L.quilt; c.lineWidth = 1.6 * k; for (let i = 0; i < 4; i++) { const yy = -32 * k + i * 9 * k; c.beginPath(); for (let xx = -15; xx <= 15; xx += 3) c.lineTo(xx * k, yy + Math.sin(xx * .7 + i) * 1.6 * k); c.stroke(); }
  c.fillStyle = L.hoodie; c.beginPath(); c.moveTo(-7 * k, -40 * k); c.lineTo(7 * k, -40 * k); c.lineTo(3 * k * f, -26 * k); c.lineTo(-1 * k * f, -26 * k); c.closePath(); c.fill();
  c.strokeStyle = '#8a8f99'; c.lineWidth = 1.4 * k; c.beginPath(); c.moveTo(3 * k * f, -26 * k); c.lineTo(3 * k * f, 3 * k); c.stroke();
  c.fillStyle = '#2b2d33'; c.fillRect(-17 * k, 0, 34 * k, 4 * k); c.restore();
  leg(P.fl1, P.fl2, true);
  // head
  const hx = shX + Math.sin(lean) * 6 * k * f, hy = shY - 16 * k; c.fillStyle = L.skin; c.beginPath(); c.arc(hx, hy, 17 * k, 0, 7); c.fill();
  c.beginPath(); c.ellipse(hx - 13 * k * f, hy + 2 * k, 3.5 * k, 5 * k, 0, 0, 7); c.fill();
  c.fillStyle = L.hair; c.beginPath();
  if (L.style === 'spiky') { c.moveTo(hx - 18 * k * f, hy + 2 * k); c.quadraticCurveTo(hx - 19 * k * f, hy - 18 * k, hx - 4 * k * f, hy - 19 * k); for (let i = 0; i < 5; i++) { const sx = hx + (-4 + i * 5) * k * f; c.lineTo(sx + 2 * k * f, hy - (24 - i * 1.2) * k); c.lineTo(sx + 4.5 * k * f, hy - (18 - i) * k); } c.lineTo(hx + 18 * k * f, hy - 8 * k); c.quadraticCurveTo(hx + 6 * k * f, hy - 9 * k, hx - 6 * k * f, hy - 10 * k); c.lineTo(hx - 11 * k * f, hy - 2 * k); }
  else { c.moveTo(hx - 18 * k * f, hy + 3 * k); c.quadraticCurveTo(hx - 21 * k * f, hy - 20 * k, hx, hy - 20 * k); c.quadraticCurveTo(hx + 8 * k * f, hy - 27 * k, hx + 6 * k * f, hy - 19 * k); c.quadraticCurveTo(hx + 21 * k * f, hy - 18 * k, hx + 17 * k * f, hy - 6 * k); c.quadraticCurveTo(hx + 10 * k * f, hy - 11 * k, hx + 3 * k * f, hy - 8 * k); c.quadraticCurveTo(hx - 4 * k * f, hy - 12 * k, hx - 9 * k * f, hy - 6 * k); c.lineTo(hx - 12 * k * f, hy); }
  c.closePath(); c.fill();
  // face
  const ex = hx + 7 * k * f, ey = hy - 1 * k; c.fillStyle = '#1b1310';
  if (h.st === 'ko') { c.strokeStyle = '#1b1310'; c.lineWidth = 1.6 * k; for (const o of [-3.2, 4]) { c.beginPath(); c.moveTo(ex + (o - 1.6) * k * f, ey - 1.6 * k); c.lineTo(ex + (o + 1.6) * k * f, ey + 1.6 * k); c.moveTo(ex + (o + 1.6) * k * f, ey - 1.6 * k); c.lineTo(ex + (o - 1.6) * k * f, ey + 1.6 * k); c.stroke(); } }
  else { for (const o of [-3.2, 4]) { c.beginPath(); c.ellipse(ex + o * k * f, ey, 1.7 * k, 2.3 * k, 0, 0, 7); c.fill(); } c.strokeStyle = '#1b1310'; c.lineWidth = 1.5 * k; c.beginPath(); const angry = h.st === 'punch' || h.st === 'kick' || h.st === 'spec' || h.st === 'jkick'; c.moveTo(ex - 5 * k * f, ey - (angry ? 4.2 : 5) * k); c.lineTo(ex - 1.5 * k * f, ey - (angry ? 3.2 : 5.4) * k); c.moveTo(ex + 2.3 * k * f, ey - (angry ? 3.2 : 5.4) * k); c.lineTo(ex + 6 * k * f, ey - (angry ? 4.2 : 5) * k); c.stroke(); }
  c.strokeStyle = '#7a3b2a'; c.lineWidth = 1.6 * k; c.beginPath(); if (h.st === 'hurt' || h.st === 'ko') c.arc(ex + 1 * k * f, ey + 7.5 * k, 2.2 * k, 0, 7); else if (h.st === 'win' || h.st === 'idle' || h.st === 'walk') c.arc(ex + 1 * k * f, ey + 4.5 * k, 3.6 * k, .25, 2.9); else { c.moveTo(ex - 2 * k * f, ey + 6.5 * k); c.lineTo(ex + 4 * k * f, ey + 6.5 * k); } c.stroke();
  arm(P.fa1, P.fa2);
  // special auras
  if (h.st === 'spec' && h.look === 0) { c.strokeStyle = L.aura; c.lineWidth = 2.5 * S; c.shadowColor = L.aura; c.shadowBlur = 14; for (let i = 0; i < 6; i++) { c.beginPath(); const a0 = T * 18 + i; for (let j = 0; j < 8; j++) { const a = a0 + j * .5, r = (10 + j * 5) * S; c.lineTo(Math.cos(a) * r, -60 * k + Math.sin(a) * r * .5 - j * 6 * S + (Math.random() - .5) * 6 * S); } c.stroke(); } c.shadowBlur = 0; }
  if (h.st === 'spec' && h.look === 1 && h.stT < .32) { const [hx2, hy2] = limb(0, shX, shY + 4 * k, 1.57, 34 * k, f); const g = c.createRadialGradient(hx2, hy2, 1, hx2, hy2, 18 * S * h.stT / .32 + 4); g.addColorStop(0, '#fff'); g.addColorStop(.4, L.aura); g.addColorStop(1, 'rgba(255,120,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(hx2, hy2, 22 * S, 0, 7); c.fill(); }
  c.restore();
}
function drawEnemy(c, e, gy, S, T) {
  c.save(); c.translate(e.x, gy + e.y); const f = e.face; if (e.hitT > 0) c.filter = 'brightness(2.2)';
  if (e.type === 'alien') { const b = Math.abs(Math.sin(T * 9 + e.seed)) * 3 * S; c.translate(0, -b);
    c.strokeStyle = '#2e8a2b'; c.lineWidth = 6 * S; c.lineCap = 'round'; const ph = T * 10 + e.seed; c.beginPath(); c.moveTo(-6 * S, -14 * S); c.lineTo(-6 * S + Math.sin(ph) * 6 * S, b); c.moveTo(6 * S, -14 * S); c.lineTo(6 * S - Math.sin(ph) * 6 * S, b); c.stroke();
    c.fillStyle = '#5fd35a'; c.beginPath(); c.ellipse(0, -30 * S, 15 * S, 20 * S, 0, 0, 7); c.fill(); c.beginPath(); c.arc(0, -60 * S, 19 * S, 0, 7); c.fill();
    c.strokeStyle = '#5fd35a'; c.lineWidth = 2.5 * S; c.beginPath(); c.moveTo(-8 * S, -76 * S); c.lineTo(-14 * S, -92 * S); c.moveTo(8 * S, -76 * S); c.lineTo(14 * S, -92 * S); c.stroke(); c.fillStyle = '#ff4fd8'; for (const s of [-1, 1]) { c.beginPath(); c.arc(14 * S * s, -93 * S, 3.5 * S, 0, 7); c.fill(); }
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(4 * S * f, -62 * S, 10 * S, 11 * S, 0, 0, 7); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(7 * S * f, -62 * S, 4.5 * S, 0, 7); c.fill();
    c.strokeStyle = '#2e8a2b'; c.lineWidth = 2 * S; c.beginPath(); c.arc(2 * S * f, -48 * S, 5 * S, .3, 2.8); c.stroke();
    c.fillStyle = '#9aa3c0'; c.fillRect(f > 0 ? 10 * S : -26 * S, -36 * S, 16 * S, 6 * S); c.fillStyle = '#7ff6ff'; c.fillRect(f > 0 ? 24 * S : -28 * S, -35 * S, 4 * S, 4 * S); }
  else if (e.type === 'bird' || e.type === 'eagle') { const big = e.type === 'eagle', s = S * (big ? 1.6 : 1), fl = e.dive ? .2 : Math.sin(T * (big ? 9 : 16) + e.seed);
    c.fillStyle = big ? '#6b4a2b' : '#3c4048'; c.beginPath(); c.ellipse(0, -10 * s, 16 * s, 7 * s, 0, 0, 7); c.fill();
    c.beginPath(); c.moveTo(-4 * s, -12 * s); c.lineTo(-22 * s * (e.dive ? .4 : 1), -12 * s - fl * 18 * s); c.lineTo(6 * s, -12 * s); c.fill(); c.beginPath(); c.moveTo(-2 * s, -9 * s); c.lineTo(-18 * s * (e.dive ? .4 : 1), -8 * s + fl * 14 * s); c.lineTo(6 * s, -9 * s); c.fill();
    c.fillStyle = big ? '#f2efe6' : '#3c4048'; c.beginPath(); c.arc(14 * s * f, -13 * s, 6.5 * s, 0, 7); c.fill(); c.fillStyle = '#ffb31f'; c.beginPath(); c.moveTo(19 * s * f, -14 * s); c.lineTo(27 * s * f, -12 * s); c.lineTo(19 * s * f, -10 * s); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(16 * s * f, -15 * s, 1.5 * s, 0, 7); c.fill();
    if (f < 0) {} }
  else if (e.type === 'boss') { const s = S * 1.25, b = Math.sin(T * 3) * 3 * s;
    c.fillStyle = '#4b3f7a'; c.strokeStyle = '#2a2350'; c.lineWidth = 3 * s; for (const sx of [-1, 1]) { c.beginPath(); c.roundRect(sx * 22 * s - 10 * s, -50 * s, 20 * s, 50 * s, 6 * s); c.fill(); c.stroke(); }
    c.beginPath(); c.roundRect(-44 * s, -120 * s + b, 88 * s, 76 * s, 18 * s); c.fill(); c.stroke();
    c.fillStyle = '#7ff6ff'; c.globalAlpha = .55; c.beginPath(); c.arc(0, -128 * s + b, 34 * s, Math.PI, 0); c.fill(); c.globalAlpha = 1;
    c.fillStyle = '#5fd35a'; c.beginPath(); c.arc(0, -134 * s + b, 18 * s, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(5 * s * f, -137 * s + b, 7 * s, 0, 7); c.fill(); c.fillStyle = '#c00'; c.beginPath(); c.arc(7 * s * f, -137 * s + b, 3 * s, 0, 7); c.fill();
    c.fillStyle = e.laser > 0 ? '#ff2a2a' : '#ff6a45'; c.shadowColor = '#ff2a2a'; c.shadowBlur = 16; c.fillRect(-30 * s, -100 * s + b, 60 * s, 10 * s); c.shadowBlur = 0;
    c.fillStyle = '#8f86c9'; for (const sx of [-1, 1]) { c.beginPath(); c.roundRect(sx * 50 * s - 9 * s, -112 * s + b, 18 * s, 46 * s, 8 * s); c.fill(); } }
  c.restore();
}
function drawPlaneRoof(c, W, H, gy, S, T) {
  const g = c.createLinearGradient(0, gy - 6, 0, H); g.addColorStop(0, '#fbfcff'); g.addColorStop(.25, '#e4e9f2'); g.addColorStop(1, '#9aa6ba');
  c.fillStyle = g; c.beginPath(); c.moveTo(-20, gy + 10 * S); c.quadraticCurveTo(W / 2, gy - 10 * S, W + 20, gy + 10 * S); c.lineTo(W + 20, H); c.lineTo(-20, H); c.fill();
  c.fillStyle = '#1d3f8a'; c.font = `italic 700 ${Math.round(30 * S)}px 'Barlow Semi Condensed', sans-serif`; c.textAlign = 'center'; c.globalAlpha = .9; c.fillText('Capel Viana', W / 2, gy + 62 * S); c.globalAlpha = 1;
  c.fillStyle = '#2a3340'; const off = (T * 260 * S) % (34 * S); for (let x = -off; x < W + 30; x += 34 * S) { c.beginPath(); c.roundRect(x, gy + 26 * S, 13 * S, 17 * S, 6 * S); c.fill(); }
  c.fillStyle = '#c81e2b'; c.fillRect(0, gy + 80 * S, W, 5 * S); c.fillStyle = '#1d3f8a'; c.fillRect(0, gy + 86 * S, W, 4 * S);
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.5; for (let i = 0; i < 9; i++) { const y = (i * 97 + 30) % (gy - 40) + 20, x = W - ((T * (600 + i * 70) + i * 210) % (W + 300)); c.beginPath(); c.moveTo(x, y); c.lineTo(x + 60 + i * 8, y); c.stroke(); }
}

// ---------- game ----------
export function createFight(api) {
  let G = null;
  const ATK = { punch: { dur: .28, a0: .07, a1: .16, reach: 46, lo: -112, hi: -62, dmg: 6, kb: 70 }, kick: { dur: .42, a0: .14, a1: .27, reach: 62, lo: -80, hi: -12, dmg: 9, kb: 150 }, jkick: { dur: .5, a0: .05, a1: .45, reach: 56, lo: -100, hi: -5, dmg: 11, kb: 170 } };
  function mkHero(look, x, face, ai, ctrl) { return { id: look, look, x, y: 0, vx: 0, vy: 0, face, hp: 100, max: 100, meter: 0, st: 'idle', stT: 0, hitDone: new Set(), ai, ctrl, ko: false, koT: 0, inv: 0, aiT: 0, specTick: 0, name: api.names()[look] }; }
  function start(opts) {
    stop(); const cv = document.createElement('canvas'); cv.id = 'fcv'; document.body.append(cv); const ctl = document.createElement('div'); ctl.id = 'fctl'; document.body.append(ctl);
    G = { opts, cv, c: cv.getContext('2d'), ctl, heroes: [], enemies: [], proj: [], fx: [], pops: [], waves: 0, spawnQ: [], spawnT: 0, score: 0, combo: 0, comboT: 0, shake: 0, T: 0, round: 1, wins: [0, 0], roundT: 0, state: 'intro', introT: 1.6, waveT: 0, keys: {}, input: [{}, {}], over: false };
    const pk = opts.pick ?? 0;
    if (opts.mode === 'coop') G.heroes = [mkHero(pk, .42, 1, false, 0), mkHero(1 - pk, .3, 1, true, -1)];
    else G.heroes = [mkHero(pk, .25, 1, false, 0), mkHero(1 - pk, .75, -1, opts.mode === 'cpu', opts.mode === 'pvp' ? 1 : -1)];
    buildControls(); resize(); addEventListener('resize', resize); addEventListener('keydown', key); addEventListener('keyup', key);
    if (opts.mode === 'coop') { api.banner('¡Hermanos contra los invasores!', 'Defended el avión'); api.say('¡Hermanos, a defender el avión!'); }
    else { api.banner('Ronda 1', '¡A luchar!'); api.say('Ronda uno. ¡A luchar!'); }
  }
  function stop() { if (!G) return; G.cv.remove(); G.ctl.remove(); removeEventListener('resize', resize); removeEventListener('keydown', key); removeEventListener('keyup', key); G = null; }
  function resize() { if (!G) return; const d = Math.min(2, devicePixelRatio || 1); G.W = innerWidth; G.H = innerHeight; G.cv.width = G.W * d; G.cv.height = G.H * d; G.c.setTransform(d, 0, 0, d, 0, 0); G.S = clamp(Math.min(G.W / 390, G.H / 640) * 1.28, .9, 1.9); G.gy = G.H * (G.W > G.H ? .7 : .66); }
  const KEYS = { ArrowLeft: [0, 'l'], ArrowRight: [0, 'r'], ArrowUp: [0, 'u'], z: [0, 'p'], x: [0, 'k'], c: [0, 's'], a: [1, 'l'], d: [1, 'r'], w: [1, 'u'], j: [1, 'p'], k: [1, 'k'], l: [1, 's'] };
  function key(e) { const m = KEYS[e.key] || KEYS[e.key?.toLowerCase?.()]; if (!m || !G) return; let [p, b] = m; if (G.opts.mode !== 'pvp' && p === 1) p = 0; G.input[p][b] = e.type === 'keydown'; e.preventDefault(); }
  function buildControls() {
    const pvp = G.opts.mode === 'pvp', cl = (p, side) => `<div class="fpad ${side}" data-p="${p}"><div class="fmv"><button data-b="l" aria-label="Izquierda">◀</button><button data-b="u" aria-label="Saltar">▲</button><button data-b="r" aria-label="Derecha">▶</button></div><div class="fat"><button data-b="p" class="fp"><i>👊</i><span>Puño</span></button><button data-b="k" class="fk"><i>🦶</i><span>Patada</span></button><button data-b="s" class="fs"><i>⚡</i><span>Truco</span></button></div></div>`;
    G.ctl.className = pvp ? 'pvp' : ''; G.ctl.innerHTML = pvp ? cl(0, 'left') + cl(1, 'right') : cl(0, 'single') + (G.opts.mode === 'coop' ? '<button id="fswap" class="glass">⇄ Cambiar</button>' : '');
    G.ctl.querySelectorAll('button[data-b]').forEach(b => { const p = +b.closest('.fpad').dataset.p, k = b.dataset.b; const on = v => e => { e.preventDefault(); G && (G.input[p][k] = v); b.classList.toggle('on', v); if (v) api.unlock(); };
      b.addEventListener('pointerdown', on(true)); b.addEventListener('pointerup', on(false)); b.addEventListener('pointercancel', on(false)); b.addEventListener('pointerleave', on(false)); });
    const sw = G.ctl.querySelector('#fswap'); if (sw) sw.onclick = () => { const [a, b] = G.heroes; if (b.ko) return; a.ai = true; b.ai = false; G.heroes = [b, a]; api.toast(`Ahora juegas con ${b.name}`); };
  }
  // ----- spawning
  function nextWave() { G.waves++; const n = G.waves, q = []; const boss = n % 4 === 0;
    for (let i = 0; i < (boss ? 2 : 2 + n); i++) q.push('alien'); for (let i = 0; i < Math.min(6, n); i++) q.push('bird'); for (let i = 0; i < Math.floor(n / 2); i++) q.push('eagle'); q.sort(() => Math.random() - .5); if (boss) q.push('boss');
    G.spawnQ = q; G.spawnT = 1; api.banner(boss ? '¡Jefe final!' : `Oleada ${n}`, boss ? 'El robot marciano gigante' : ['Marcianos a la vista', '¡Cuidado con los pájaros!', 'Llegan las águilas'][n % 3]); }
  function spawn(type) { const S = G.S, side = Math.random() < .5 ? -1 : 1, x = side < 0 ? -40 : G.W + 40, hp = { alien: 26, bird: 8, eagle: 20, boss: 260 + G.waves * 15 }[type];
    G.enemies.push({ type, x, y: type === 'bird' ? -(95 + Math.random() * 40) * S : type === 'eagle' ? -230 * S : 0, vx: 0, vy: 0, hp, max: hp, face: -side, t: 0, atk: 1 + Math.random(), seed: Math.random() * 9, hitT: 0, dive: false, laser: 0, w: { alien: 34, bird: 34, eagle: 54, boss: 110 }[type] * S, h: { alien: 96, bird: 22, eagle: 32, boss: 175 }[type] * S }); }
  // ----- combat helpers
  const alive = h => !h.ko;
  function hurtHero(h, dmg, kbDir, kb = 120) { if (h.ko || h.inv > 0 || G.state !== 'fight') return; h.hp = Math.max(0, h.hp - dmg); h.meter = Math.min(100, h.meter + 6); h.vx = kbDir * kb * G.S; h.st = 'hurt'; h.stT = 0; h.inv = .45; G.shake = .25; api.sfx('hurt'); pop(h.x, G.gy - 120 * G.S, '-' + dmg, '#ff6a55');
    if (h.hp <= 0) { h.ko = true; h.st = 'ko'; h.koT = 0; api.sfx('ko'); if (!h.ai) api.buzz(200); } else if (!h.ai) api.buzz(40); }
  function hitEnemy(e, dmg, dir, by) { if (e.hp <= 0) return; e.hp -= dmg; e.hitT = .12; e.x += dir * (e.type === 'boss' ? 4 : 18) * G.S; if (e.type === 'eagle' || e.type === 'bird') { e.vy = -120 * G.S; e.dive = false; } by.meter = Math.min(100, by.meter + 9); G.combo++; G.comboT = 1.6;
    for (let i = 0; i < 8; i++) G.fx.push({ x: e.x, y: G.gy + e.y - e.h * .6, vx: (Math.random() - .5) * 300, vy: (Math.random() - .7) * 300, life: .4, col: '#ffe36b', r: 3 });
    pop(e.x, G.gy + e.y - e.h - 10, ['¡POW!', '¡ZAS!', '¡PUM!', '¡BAM!'][Math.random() * 4 | 0], '#fff');
    if (e.hp <= 0) { const pts = { alien: 100, bird: 50, eagle: 150, boss: 1500 }[e.type] * Math.max(1, Math.floor(G.combo / 5) + 1); G.score += pts; pop(e.x, G.gy + e.y - e.h - 34, '+' + pts, '#ffc94a'); api.sfx(e.type === 'boss' ? 'boom' : 'pop'); if (e.type === 'boss') { G.shake = .8; api.confetti(); api.say('¡Jefe derrotado!'); }
      for (let i = 0; i < 18; i++) G.fx.push({ x: e.x, y: G.gy + e.y - e.h / 2, vx: (Math.random() - .5) * 420, vy: (Math.random() - .8) * 420, life: .7, col: e.type === 'alien' || e.type === 'boss' ? '#5fd35a' : '#c9b79a', r: 4 }); } }
  function pop(x, y, txt, col) { G.pops.push({ x, y, txt, col, life: .9 }); }
  function targetsOf(h) { return G.opts.mode === 'coop' ? G.enemies.filter(e => e.hp > 0) : G.heroes.filter(o => o !== h && !o.ko).map(o => ({ hero: o, x: o.x, y: o.y, w: 34 * G.S, h: 110 * G.S * LOOKS[o.look].tall })); }
  function applyHit(h, tg, dmg, kb) { if (tg.hero) { hurtHero(tg.hero, dmg, h.face, kb); h.meter = Math.min(100, h.meter + 9); } else hitEnemy(tg, dmg, h.face, h); }
  function attack(h, kind) { if (h.ko || h.st === 'hurt' || h.st === 'spec' || ((h.st === 'punch' || h.st === 'kick' || h.st === 'jkick') && h.stT < ATK[h.st].dur * .7)) return; if (kind === 'kick' && h.y < -10) kind = 'jkick'; h.st = kind; h.stT = 0; h.hitDone = new Set(); api.sfx('whoosh'); }
  function special(h) { if (h.ko || h.meter < 100 || h.st === 'spec' || h.st === 'hurt') return; h.meter = 0; h.st = 'spec'; h.stT = 0; h.specTick = 0; h.hitDone = new Set(); api.sfx('special'); api.banner(LOOKS[h.look].spec + '!', h.name); api.say(LOOKS[h.look].spec + '!'); G.shake = .2; }
  // ----- update
  function control(h, inp, dt) { const S = G.S, sp = 210 * S, ground = h.y >= 0;
    if (h.ko) return; const busy = h.st === 'hurt' || (h.st === 'spec' && h.look === 1) || ((h.st === 'punch' || h.st === 'kick') && ground);
    let mv = (inp.r ? 1 : 0) - (inp.l ? 1 : 0); if (!busy && h.st !== 'spec') { h.vx = lerp(h.vx, mv * sp, Math.min(1, dt * 12)); if (mv) h.face = mv; } else if (h.st !== 'spec') h.vx *= Math.pow(.02, dt);
    if (inp.u && ground && !busy) { h.vy = -640 * S; api.sfx('jump'); }
    if (inp.p && !inp._p) attack(h, 'punch'); if (inp.k && !inp._k) attack(h, 'kick'); if (inp.s && !inp._s) special(h); inp._p = inp.p; inp._k = inp.k; inp._s = inp.s;
    if (!busy && ground && h.st !== 'spec' && !['punch', 'kick', 'jkick'].includes(h.st)) h.st = Math.abs(h.vx) > 20 ? 'walk' : 'idle'; }
  function aiThink(h, dt) { const inp = h.aiIn || (h.aiIn = {}); h.aiT -= dt; if (h.ko) return inp; const tg = targetsOf(h).sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0]; Object.assign(inp, { l: false, r: false, u: false, p: false, k: false, s: false });
    if (!tg) { const home = G.W * (h === G.heroes[1] ? .35 : .55); if (Math.abs(home - h.x) > 20) inp[home > h.x ? 'r' : 'l'] = true; return inp; }
    const dx = tg.x - h.x, adx = Math.abs(dx), high = tg.y < -70 * G.S; const reach = (high ? 45 : 55) * G.S; const cpu = G.opts.mode === 'cpu';
    if (adx > reach) inp[dx > 0 ? 'r' : 'l'] = true; else h.face = Math.sign(dx) || h.face;
    if (h.aiT <= 0 && adx < reach * 1.3) { h.aiT = (cpu ? .45 : .3) + Math.random() * (cpu ? .6 : .4); if (high) { inp.u = true; inp.k = Math.random() < .7; inp.p = !inp.k; } else if (Math.random() < .5) inp.p = true; else inp.k = true; }
    if (h.meter >= 100 && adx < 260 * G.S && Math.random() < dt * 2) inp.s = true; if (cpu && h.hp < 30 && Math.random() < dt * .6) inp[dx > 0 ? 'l' : 'r'] = true; return inp; }
  function updHero(h, dt) { const S = G.S; h.stT += dt; h.inv = Math.max(0, h.inv - dt);
    if (h.ko) { h.koT += dt; h.vx *= Math.pow(.05, dt); if (G.opts.mode === 'coop' && h.koT > 8 && G.heroes.some(o => o !== h && !o.ko)) { h.ko = false; h.hp = 35; h.st = 'idle'; h.inv = 1.5; pop(h.x, G.gy - 140 * S, '¡De pie!', '#7dffa8'); api.say(`¡Vamos, ${h.name}!`); } }
    const A = ATK[h.st]; if (A && h.stT >= A.a0 && h.stT <= A.a1) for (const tg of targetsOf(h)) { const key = tg.hero || tg; if (h.hitDone.has(key)) continue; const rx = h.x + h.face * A.reach * S * .5, inX = Math.abs(tg.x - rx) < A.reach * S * .5 + tg.w / 2; const top = G.gy + tg.y - tg.h, bot = G.gy + tg.y, aT = G.gy + h.y + A.lo * S, aB = G.gy + h.y + A.hi * S; if (inX && top < aB && bot > aT) { h.hitDone.add(key); applyHit(h, tg, A.dmg, A.kb); api.sfx(h.st === 'punch' ? 'punch' : 'kick'); } }
    if (A && h.stT > A.dur) h.st = 'idle';
    if (h.st === 'hurt' && h.stT > .32) h.st = 'idle';
    if (h.st === 'spec') { if (h.look === 0) { h.vx = h.face * 330 * S; h.specTick -= dt; if (h.specTick <= 0) { h.specTick = .13; for (const tg of targetsOf(h)) if (Math.abs(tg.x - h.x) < 58 * S && G.gy + tg.y - tg.h < G.gy + h.y && G.gy + tg.y > G.gy + h.y - 180 * S) { applyHit(h, tg, 7, 60); api.sfx('zap'); } } if (h.x < 30 || h.x > G.W - 30) h.face *= -1; if (h.stT > 1.25) h.st = 'idle'; }
      else { if (h.stT > .3 && !h.fired) { h.fired = true; G.proj.push({ x: h.x + h.face * 40 * S, y: h.y - 70 * S * LOOKS[1].tall, vx: h.face * 430 * S, owner: h, r: 22 * S, life: 2.2 }); api.sfx('fire'); } if (h.stT > .6) { h.st = 'idle'; h.fired = false; } } }
    h.vy += 1900 * S * dt; h.y = Math.min(0, h.y + h.vy * dt); if (h.y >= 0) h.vy = 0; if (h.st === 'jkick' && h.y >= 0 && h.stT > .1) h.st = 'idle';
    h.x = clamp(h.x + h.vx * dt, 24 * S, G.W - 24 * S); }
  function updEnemy(e, dt) { const S = G.S, live = G.heroes.filter(alive); e.t += dt; e.hitT = Math.max(0, e.hitT - dt); if (e.hp <= 0) return; const tg = live.sort((a, b) => Math.abs(a.x - e.x) - Math.abs(b.x - e.x))[0]; if (!tg) return; const dx = tg.x - e.x;
    if (e.type === 'alien') { e.face = Math.sign(dx) || 1; if (Math.abs(dx) > 48 * S) e.x += e.face * 70 * S * dt; e.atk -= dt; if (e.atk <= 0 && Math.abs(dx) < 130 * S) { e.atk = 1.4 + Math.random(); e.zap = .18; api.sfx('zap'); if (tg.y > -40 * S) hurtHero(tg, 7, e.face); } if (e.zap > 0) e.zap -= dt; }
    else if (e.type === 'bird') { if (!e.vx) e.vx = e.face * (150 + Math.random() * 60) * S; e.x += e.vx * dt; e.y += Math.sin(e.t * 3 + e.seed) * 40 * S * dt + (e.vy || 0) * dt; e.vy = (e.vy || 0) * Math.pow(.1, dt); e.face = Math.sign(e.vx);
      for (const h of live) if (Math.abs(h.x - e.x) < 26 * S && G.gy + e.y > G.gy + h.y - 115 * S && G.gy + e.y - e.h < G.gy + h.y - 60 * S && !e.hitHero) { e.hitHero = true; hurtHero(h, 5, e.face, 80); } if (e.x < -80 || e.x > G.W + 80) { e.hp = 0; e.gone = true; } }
    else if (e.type === 'eagle') { if (!e.dive) { e.y = lerp(e.y, -230 * S, dt * 2); e.x += Math.sin(e.t * 1.3 + e.seed) * 90 * S * dt + (dx > 0 ? 1 : -1) * 30 * S * dt; e.face = Math.sign(dx) || 1; e.atk -= dt; if (e.atk <= 0) { e.dive = true; e.dvx = dx; e.dvy = -e.y - 70 * S; const l = Math.hypot(e.dvx, e.dvy); e.dvx *= 520 * S / l; e.dvy *= 520 * S / l; e.hitHero = false; api.sfx('screech'); } }
      else { e.x += e.dvx * dt; e.y += e.dvy * dt; for (const h of live) if (!e.hitHero && Math.abs(h.x - e.x) < 34 * S && G.gy + e.y > G.gy + h.y - 115 * S) { e.hitHero = true; hurtHero(h, 10, Math.sign(e.dvx) || 1, 160); } if (e.y > -40 * S || e.hitHero) { e.dive = false; e.atk = 1.6 + Math.random() * 1.5; e.vy = 0; } } e.x = clamp(e.x, 20, G.W - 20); }
    else if (e.type === 'boss') { e.face = Math.sign(dx) || 1; if (e.x < 60 * S || e.x > G.W - 60 * S) e.x += (e.x < G.W / 2 ? 1 : -1) * 60 * S * dt; else if (Math.abs(dx) > 120 * S) e.x += e.face * 40 * S * dt; e.atk -= dt;
      if (e.atk <= 0 && !e.laser && !e.stomp) { e.atk = 2.6; if (Math.random() < .5) { e.laser = 1.0; e.lface = e.face; api.sfx('charge'); } else { e.stomp = .5; } }
      if (e.laser > 0) { e.laser -= dt; if (e.laser < .4 && !e.fired) { e.fired = true; api.sfx('laser'); G.shake = .3; for (const h of live) if ((h.x - e.x) * e.lface > 0 && h.y > -60 * S) hurtHero(h, 14, e.lface, 200); } if (e.laser <= 0) { e.laser = 0; e.fired = false; } }
      if (e.stomp > 0) { e.stomp -= dt; if (e.stomp <= 0) { e.stomp = 0; G.shake = .5; api.sfx('boom'); G.proj.push({ wave: true, x: e.x, dir: 1, life: 1.6 }, { wave: true, x: e.x, dir: -1, life: 1.6 }); } } } }
  function update(dt) { if (!G) return; const S = G.S; G.T += dt; dt = Math.min(dt, .05);
    if (G.state === 'intro') { G.introT -= dt; if (G.introT <= 0) { G.state = 'fight'; if (G.opts.mode === 'coop') nextWave(); } }
    const [p0, p1] = G.heroes; if (G.state === 'fight') { control(p0, p0.ai ? aiThink(p0, dt) : G.input[0], dt); control(p1, p1.ai ? aiThink(p1, dt) : G.input[1], dt); }
    G.heroes.forEach(h => updHero(h, dt));
    if (G.opts.mode !== 'coop') { const [a, b] = G.heroes; if (!a.ko && !b.ko && Math.abs(a.x - b.x) < 30 * S) { const push = (30 * S - Math.abs(a.x - b.x)) / 2 * Math.sign(a.x - b.x || 1); a.x += push; b.x -= push; } }
    if (G.opts.mode === 'coop' && G.state === 'fight') { if (G.spawnQ.length) { G.spawnT -= dt; if (G.spawnT <= 0) { spawn(G.spawnQ.shift()); G.spawnT = Math.max(.5, 1.5 - G.waves * .08); } } else if (!G.enemies.some(e => e.hp > 0)) { G.waveT += dt; if (G.waveT > 1.8) { G.waveT = 0; G.heroes.forEach(h => { if (!h.ko) h.hp = Math.min(h.max, h.hp + 15); }); nextWave(); } } }
    G.enemies.forEach(e => updEnemy(e, dt)); G.enemies = G.enemies.filter(e => e.hp > 0 || (!e.gone && (e.deadT = (e.deadT || 0) + dt) < .01));
    for (const p of G.proj) { p.life -= dt; if (p.wave) { p.x += p.dir * 300 * S * dt; for (const h of G.heroes) if (!h.ko && h.y > -25 * S && Math.abs(h.x - p.x) < 20 * S && !(p.hit ||= new Set()).has(h)) { p.hit.add(h); hurtHero(h, 12, p.dir, 150); } continue; }
      p.x += p.vx * dt; for (const tg of targetsOf(p.owner)) { const top = G.gy + tg.y - tg.h, bot = G.gy + tg.y, py = G.gy + p.y; if (Math.abs(tg.x - p.x) < p.r + tg.w / 2 && py > top - p.r && py < bot + p.r) { applyHit(p.owner, tg, 38, 260); p.life = 0; api.sfx('boom'); G.shake = .45; for (const t2 of targetsOf(p.owner)) if (t2 !== tg && Math.abs(t2.x - p.x) < 80 * S) applyHit(p.owner, t2, 14, 160); for (let i = 0; i < 26; i++) G.fx.push({ x: p.x, y: py, vx: (Math.random() - .5) * 600, vy: (Math.random() - .5) * 600, life: .6, col: i % 2 ? '#ffb02e' : '#fff3c4', r: 5 }); break; } } if (p.x < -50 || p.x > G.W + 50) p.life = 0; }
    G.proj = G.proj.filter(p => p.life > 0);
    G.fx.forEach(f => { f.life -= dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 600 * dt; }); G.fx = G.fx.filter(f => f.life > 0); G.pops.forEach(p => { p.life -= dt; p.y -= 40 * dt; }); G.pops = G.pops.filter(p => p.life > 0);
    G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; G.shake = Math.max(0, G.shake - dt);
    // end conditions
    if (G.state === 'fight') { if (G.opts.mode === 'coop') { if (G.heroes.every(h => h.ko)) { G.state = 'end'; setTimeout(() => api.onEnd({ mode: 'coop', score: G.score, wave: G.waves }), 1800); api.say('¡Oh, no! Nos han derrotado.'); } }
      else { const lost = G.heroes.findIndex(h => h.ko); if (lost >= 0) { const w = 1 - lost; G.wins[w]++; G.state = 'ko'; G.roundT = 0; G.heroes[w].st = 'win'; api.banner('¡K.O.!', `${G.heroes[w].name} gana la ronda`); api.say('¡K.O.!'); api.sfx('boom'); } } }
    if (G.state === 'ko') { G.roundT += dt; G.heroes.forEach(h => { if (!h.ko) h.st = 'win'; }); if (G.roundT > 2.6) { const w = G.wins[0] >= 2 ? 0 : G.wins[1] >= 2 ? 1 : -1; if (w >= 0) { G.state = 'end'; api.confetti(); api.say(`¡${G.heroes[w].name} gana el duelo!`); setTimeout(() => api.onEnd({ mode: G.opts.mode, winner: G.heroes[w].name, wins: G.wins.slice(), names: G.heroes.map(h => h.name) }), 2200); } else { G.round++; G.heroes.forEach((h, i) => Object.assign(h, { hp: 100, ko: false, st: 'idle', x: G.W * (i ? .75 : .25), face: i ? -1 : 1, meter: Math.min(100, h.meter + 20), inv: 0 })); G.state = 'intro'; G.introT = 1.4; api.banner(`Ronda ${G.round}`, '¡A luchar!'); api.say(`Ronda ${G.round === 2 ? 'dos' : 'tres'}. ¡A luchar!`); } } }
    draw(); }
  function bar(c, x, y, w, h, v, col, right) { c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fill(); c.fillStyle = col; const ww = Math.max(0, w * v); c.beginPath(); c.roundRect(right ? x + w - ww : x, y, ww, h, h / 2); c.fill(); }
  function draw() { const { c, W, H, S, gy, T } = G; c.clearRect(0, 0, W, H); c.save(); if (G.shake > 0) c.translate((Math.random() - .5) * 14 * G.shake, (Math.random() - .5) * 14 * G.shake);
    drawPlaneRoof(c, W, H, gy, S, T);
    for (const e of G.enemies) { if (e.type === 'boss' && e.laser > 0) { const y = gy - 104 * S * 1.25; c.strokeStyle = e.fired ? 'rgba(255,60,60,.95)' : 'rgba(255,60,60,.35)'; c.lineWidth = e.fired ? 14 * S : 2 * S; c.shadowColor = '#f33'; c.shadowBlur = e.fired ? 22 : 0; c.beginPath(); c.moveTo(e.x, y); c.lineTo(e.lface > 0 ? W : 0, y); c.stroke(); c.shadowBlur = 0; }
      if (e.zap > 0) { c.strokeStyle = '#7ff6ff'; c.lineWidth = 3 * S; c.shadowColor = '#7ff6ff'; c.shadowBlur = 12; c.beginPath(); c.moveTo(e.x + e.face * 28 * S, gy - 33 * S); c.lineTo(e.x + e.face * 130 * S, gy - 60 * S + (Math.random() - .5) * 20); c.stroke(); c.shadowBlur = 0; } }
    for (const p of G.proj) { if (p.wave) { c.strokeStyle = 'rgba(255,200,120,.85)'; c.lineWidth = 4 * S; c.beginPath(); c.ellipse(p.x, gy, 18 * S, 9 * S, 0, Math.PI, 0); c.stroke(); continue; } const py = gy + p.y; const g = c.createRadialGradient(p.x, py, 2, p.x, py, p.r * 1.6); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ffc94a'); g.addColorStop(.7, '#ff6a1a'); g.addColorStop(1, 'rgba(255,80,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(p.x, py, p.r * 1.6, 0, 7); c.fill(); for (let i = 1; i < 5; i++) { c.globalAlpha = .25 / i; c.beginPath(); c.arc(p.x - Math.sign(p.vx) * i * 14 * S, py, p.r * (1 - i * .12), 0, 7); c.fill(); } c.globalAlpha = 1; }
    const ents = [...G.enemies.map(e => ({ z: e.y > -1 ? 0 : 1, f: () => drawEnemy(c, e, gy, S, T) })), ...G.heroes.map(h => ({ z: h.ai ? -.5 : .5, f: () => drawHero(c, h, h.x, gy, S, T) }))].sort((a, b) => a.z - b.z); ents.forEach(o => o.f());
    for (const e of G.enemies) if (e.type !== 'bird' && e.hp > 0 && e.hp < e.max) bar(c, e.x - 22 * S, gy + e.y - e.h - 12 * S, 44 * S, 5 * S, e.hp / e.max, '#ff5a4a');
    for (const f of G.fx) { c.globalAlpha = clamp(f.life * 2, 0, 1); c.fillStyle = f.col; c.beginPath(); c.arc(f.x, f.y, f.r * S, 0, 7); c.fill(); } c.globalAlpha = 1;
    c.textAlign = 'center'; for (const p of G.pops) { c.globalAlpha = clamp(p.life * 2, 0, 1); c.font = `800 ${Math.round(22 * S)}px 'Barlow Semi Condensed', sans-serif`; c.lineWidth = 5; c.strokeStyle = '#000a'; c.strokeText(p.txt, p.x, p.y); c.fillStyle = p.col; c.fillText(p.txt, p.x, p.y); } c.globalAlpha = 1;
    c.restore();
    // HUD
    const top = 64 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--st')) || 0), bw = Math.min(160, W * .36);
    G.heroes.slice(0, 2).forEach((h, i) => { const right = G.opts.mode !== 'coop' ? i === 1 : i === 1, x = right ? W - 14 - bw : 14; c.font = `700 ${Math.round(15)}px 'Barlow Semi Condensed', sans-serif`; c.textAlign = right ? 'right' : 'left'; c.fillStyle = '#fff'; c.lineWidth = 4; c.strokeStyle = '#000a';
      const label = h.name + (G.opts.mode === 'coop' && !h.ai ? ' (tú)' : ''); c.strokeText(label, right ? x + bw : x, top + 12); c.fillText(label, right ? x + bw : x, top + 12);
      bar(c, x, top + 18, bw, 12, h.hp / h.max, h.hp > 35 ? '#4dff88' : '#ff5a4a', right); bar(c, x, top + 34, bw, 6, h.meter / 100, h.meter >= 100 ? (Math.floor(G.T * 6) % 2 ? '#ffe36b' : '#fff') : '#ffc94a', right);
      if (h.meter >= 100) { c.font = `700 11px Barlow, sans-serif`; c.fillStyle = '#ffe36b'; c.fillText('¡TRUCO LISTO!', right ? x + bw : x, top + 54); }
      if (G.opts.mode !== 'coop') { for (let r = 0; r < 2; r++) { c.fillStyle = r < G.wins[i] ? '#ffc94a' : 'rgba(255,255,255,.25)'; c.beginPath(); c.arc(right ? x + bw - 6 - r * 14 : x + 6 + r * 14, top + 50, 5, 0, 7); c.fill(); } } });
    if (G.opts.mode === 'coop') { c.textAlign = 'center'; c.font = `800 26px 'Barlow Semi Condensed', sans-serif`; c.fillStyle = '#fff'; c.strokeStyle = '#000a'; c.lineWidth = 5; const s = G.score.toLocaleString('es-ES'); c.strokeText(s, W / 2, top + 28); c.fillText(s, W / 2, top + 28); c.font = '600 12px Barlow, sans-serif'; c.fillStyle = '#cfe0ff'; c.fillText(`Oleada ${G.waves}`, W / 2, top + 46); if (G.combo >= 3) { c.fillStyle = '#ffc94a'; c.font = `800 18px 'Barlow Semi Condensed', sans-serif`; c.fillText(`¡Combo ×${G.combo}!`, W / 2, top + 68); } } }
  return { start, stop, update, get active() { return !!G; } };
}
