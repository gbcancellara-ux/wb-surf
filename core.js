// Pure forecast logic: no DOM, no network. Tested by test.mjs.
export const FACING = 125;          // direction the beach looks out to (degrees, ESE-SE)
export const OFFSHORE = (FACING + 180) % 360; // wind FROM here is straight offshore
export const HOUR = 3600e3;
const rad = d => d * Math.PI / 180;
export const M2FT = 3.28084;
export const angle = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
export const ok = v => typeof v === 'number' && Number.isFinite(v);
export const median = a => { const s = a.filter(ok).sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null; };
export const compass = d => ok(d) ? ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(d / 22.5) % 16] : '–';
export const meanDir = (dirs, w = []) => {
  let x = 0, y = 0, n = 0;
  dirs.forEach((d, i) => { if (ok(d)) { const k = ok(w[i]) ? Math.max(w[i], .01) : 1; x += k * Math.sin(rad(d)); y += k * Math.cos(rad(d)); n++; } });
  return n ? (Math.atan2(x, y) * 180 / Math.PI + 360) % 360 : null;
};
// How much of a wave from this direction reaches the beach (refraction, simplified).
export const exposure = d => { if (!ok(d)) return .8; const a = angle(d, FACING); return a >= 85 ? .3 : Math.max(.3, Math.sqrt(Math.cos(rad(a)))); };
// Komar & Gaughan breaker height. Offshore height in m, period in s -> breaking height in ft.
export const breaker = (h, t) => .39 * 9.81 ** .2 * (t * h * h) ** .4 * M2FT;

// Models report the average of the biggest third of waves (the sets). All waves together
// average about 0.64 of that. 0.66 also matched other Wrightsville reports on Dec 25-26, 2026.
export const TYPICAL = .66;
export const setSize = ft => ok(ft) ? Math.round(ft / TYPICAL) : null;
export function surfFrom(p) { // p: one model at one hour, metres/seconds/degrees
  const parts = [[p.sh, p.st, p.sd], [p.wh, p.wt, p.wd]].filter(q => ok(q[0]) && ok(q[1]) && q[0] > 0 && q[1] > 0);
  if (!parts.length && ok(p.h) && ok(p.t)) parts.push([p.h, p.t, p.d]);
  if (!parts.length) return null;
  let e = 0, te = 0;
  for (const [h, t, d] of parts) { const k = (h * exposure(d)) ** 2; e += k; te += k * t; }
  return e > 0 ? { ft: TYPICAL * breaker(Math.sqrt(e), te / e), period: te / e } : null;
}
export function windType(speed, dir) {
  if (!ok(speed) || !ok(dir)) return 'unknown';
  if (speed < 4) return 'calm';
  const a = angle(dir, OFFSHORE);
  return a <= 60 ? 'offshore' : a <= 110 ? 'cross-shore' : 'onshore';
}
const ramp = (x, pts) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (x - a) / (c - a); } return pts.at(-1)[1]; };
export function score({ ft, period, wind, windDir, tide }) { // tide: 0 low .. 1 high
  if (!ok(ft)) return null;
  if (ft < 1) return Math.round(ft * 10) / 10;
  let s = ramp(ft, [[1, .8], [2, 2.2], [3, 3.8], [4, 5], [6, 6.3], [8, 5.5], [12, 3]]);
  s += ramp(period ?? 6, [[5, 0], [7, .3], [9, .7], [11, 1.2], [14, 2]]);
  const w = windType(wind, windDir);
  if (w === 'calm') s += .6;
  if (w === 'offshore') s += ramp(wind, [[4, .8], [12, .8], [20, .3], [28, -1.5]]);
  if (w === 'cross-shore') s += ramp(wind, [[4, .3], [8, -.2], [15, -1.2], [25, -3]]);
  if (w === 'onshore') s += ramp(wind, [[4, 0], [7, -1], [12, -2.3], [18, -3.5], [25, -4.5]]);
  if (ok(tide)) s += tide > .85 ? -.3 : tide <= .6 ? .2 : 0; // South End is better from low to mid tide
  return Math.round(Math.min(10, Math.max(0, s)) * 10) / 10;
}
export const rating = (s, ft) => !ok(s) ? 'No data' : ft < 1 ? 'Flat' : s < 2 ? 'Bad' : s < 3.5 ? 'Below average' : s < 5.5 ? 'OK' : s < 7.5 ? 'Good' : 'Very good';
export const sizeText = ft => !ok(ft) ? '–' : ft < .5 ? 'Flat' : ft < 1 ? '<1 ft' : `${Math.floor(ft)}–${Math.floor(ft) + 1} ft`;

export function tideAt(hilo, t) { // cosine between official highs and lows
  for (let i = 1; i < hilo.length; i++) if (hilo[i].t >= t && hilo[i - 1].t <= t) {
    const a = hilo[i - 1], b = hilo[i], k = (1 - Math.cos(Math.PI * (t - a.t) / (b.t - a.t))) / 2;
    const frac = b.type === 'H' ? k : 1 - k;
    return { ft: a.ft + (b.ft - a.ft) * k, frac, rising: b.type === 'H', next: b };
  }
  return null;
}
// Buoy check: how far off are the models right now? Fades out over about a day.
export function calibration(waveModels, buoy, now) {
  if (!buoy || !ok(buoy.h) || now - buoy.t > 4 * HOUR) return null;
  const t = Math.round(buoy.t / HOUR) * HOUR, m = median(Object.values(waveModels).map(x => x[t]?.h));
  if (!ok(m) || m < .1) return null;
  const raw = buoy.h / m;
  return { t, raw, ratio: Math.min(1.5, Math.max(.65, raw)), model: m, buoy: buoy.h };
}
export function build({ waves = {}, winds = {}, hilo = [], sun = {}, buoy = null }, now = Date.now()) {
  const cal = calibration(waves, buoy, now);
  const times = [...new Set(Object.values(waves).flatMap(m => Object.keys(m).map(Number)))].sort((a, b) => a - b);
  const hours = [];
  for (const t of times) {
    if (t < now - HOUR) continue;
    const fix = cal ? 1 + (cal.ratio - 1) * Math.exp(-Math.max(0, t - cal.t) / (12 * HOUR)) : 1;
    const byModel = {}, periods = [], ws = Object.values(waves).map(m => m[t]).filter(Boolean);
    for (const [k, m] of Object.entries(waves)) { const s = m[t] && surfFrom(m[t]); if (s) { byModel[k] = s.ft * fix ** .8; periods.push(s.period); } }
    const vals = Object.values(byModel); if (!vals.length) continue;
    const wn = Object.values(winds).map(m => m[t]).filter(x => x && ok(x.s));
    const wind = median(wn.map(x => x.s)), windDir = meanDir(wn.map(x => x.d), wn.map(x => x.s)), gust = median(wn.map(x => x.g));
    const ft = median(vals), td = tideAt(hilo, t), period = median(periods);
    const spread = (Math.max(...vals) - Math.min(...vals)) / Math.max(ft, 1), lead = (t - now) / (24 * HOUR);
    let c = 1 - Math.min(.6, spread * .6) - Math.min(.5, Math.max(0, lead) * .08) - (vals.length < 2 ? .35 : 0) - (wn.length < 2 ? .2 : 0) + (cal && lead < 1 ? .05 : 0);
    hours.push({ t, ft, lo: Math.min(...vals), hi: Math.max(...vals), byModel, period, h: median(ws.map(x => x.h)),
      dir: meanDir(ws.map(x => ok(x.sd) && x.sh > .1 ? x.sd : x.d), ws.map(x => x.h)), wind, windDir, gust, wtype: windType(wind, windDir),
      windModels: wn.length, tide: td, score: score({ ft, period, wind, windDir, tide: td?.frac }), confidence: c > .7 ? 'High' : c > .45 ? 'Medium' : 'Low' });
  }
  return { hours, cal, best: bestWindow(hours, sun, now) };
}
export const isLight = (t, sun) => Object.values(sun).some(([r, s]) => t >= r - HOUR / 2 && t + HOUR <= s + HOUR / 2);
export function bestWindow(hours, sun, now, days = 2) {
  const light = h => isLight(h.t, sun);
  const c = hours.filter(h => h.t > now - HOUR && h.t < now + days * 24 * HOUR && light(h) && ok(h.score));
  let best = null;
  for (let i = 0; i + 1 < c.length; i++) {
    if (c[i + 1].t - c[i].t !== HOUR) continue;
    const s = (c[i].score + c[i + 1].score) / 2;
    if (!best || s > best.score + .05) best = { score: s, i };
  }
  if (!best) return null;
  let a = best.i, b = best.i + 1; const good = i => c[i] && c[i].score >= best.score - .4;
  while (good(a - 1) && c[a].t - c[a - 1].t === HOUR && b - a < 4) a--;
  while (good(b + 1) && c[b + 1].t - c[b].t === HOUR && b - a < 4) b++;
  const mid = c[best.i];
  return { at: mid.t, from: c[a].t, to: c[b].t + HOUR, score: best.score, ft: mid.ft, wtype: mid.wtype, confidence: mid.confidence };
}
// NWS Surf Zone Forecast: only the New Hanover County block, first forecast period.
export function parseSRF(text) {
  const block = (text || '').split('$$').find(b => /New Hanover/i.test(b)); if (!block) return null;
  const rows = {}; let period = null;
  for (const l of block.split('\n')) {
    const p = l.match(/^\.([A-Z][A-Z ]+)\.\.\./); if (p) { if (period) break; period = p[1]; continue; }
    const m = l.match(/^\s*([A-Za-z][A-Za-z ()\/*-]+?)\.{2,}\s*(.+?)\s*$/);
    if (m && !rows[m[1].replace(/\*/g, '').trim()]) rows[m[1].replace(/\*/g, '').trim()] = m[2].replace(/\.$/, '');
  }
  const key = Object.keys(rows).find(k => /rip current/i.test(k));
  return { period, rows, rip: key ? (rows[key].match(/low|moderate|high/i)?.[0] ?? null) : null };
}
// Plain-language wind verdict: is it helping or hurting, and why.
export function windAdvice(speed, dir) {
  const t = windType(speed, dir), from = compass(dir);
  if (t === 'unknown') return { call: 'No wind data', good: null, why: '' };
  if (t === 'calm') return { call: 'Helpful: almost no wind', good: true, why: 'The surface should be smooth.' };
  if (t === 'offshore') return speed <= 20 ? { call: 'Helpful wind', good: true, why: `${from} blows from land to sea. It holds waves up and keeps the faces clean.` }
    : { call: 'Too strong to help', good: false, why: `${from} is offshore, but this strong it makes paddling and catching waves hard.` };
  if (t === 'cross-shore') return speed <= 8 ? { call: 'Neutral wind', good: null, why: `${from} blows along the beach, too light to do much harm.` }
    : { call: 'Bad wind', good: false, why: `${from} blows along the beach. Expect bumpy waves and a drift down the beach.` };
  return speed <= 6 ? { call: 'Slightly bad wind', good: false, why: `${from} blows from sea to land, but it is light. Expect a little texture.` }
    : { call: 'Bad wind', good: false, why: `${from} blows from sea to land. It makes waves choppy and breaks them early.` };
}
// Masonboro Inlet drains and fills beside the South End, so the tide drives the current there.
export function inletNote(tide) {
  if (!tide) return null;
  const mid = tide.frac > .2 && tide.frac < .8;
  return !mid ? ['Current should be weaker now', 'The tide is near its turn. Still keep clear of the rocks and stay out of the inlet.']
    : tide.rising ? ['Tide is filling the inlet', 'The current can pull you toward the jetty. Keep clear of the rocks and stay out of the inlet.']
    : ['Tide is draining the inlet', 'The current can run out to sea by the jetty. Keep clear of the rocks and stay out of the inlet.'];
}
export function wetsuit(f) { // water temperature in °F
  if (!ok(f)) return null;
  f = Math.round(f); // match the number on screen
  return f >= 76 ? ['Swimsuit or boardshorts', 'Add a rash guard for sun.'] : f >= 70 ? ['Spring suit', 'A 2 mm shorty or wetsuit top is enough.']
    : f >= 63 ? ['3/2 mm full suit', 'Booties are optional.'] : f >= 57 ? ['4/3 mm full suit', 'Add 3 mm booties.']
    : f >= 51 ? ['4/3 mm hooded suit', 'Add 5 mm booties and 3 mm gloves.'] : ['5/4 mm hooded suit', 'Add 5 to 7 mm booties and 5 mm gloves.'];
}
