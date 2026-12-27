import { build, parseSRF, tideAt, compass, windType, rating, sizeText, bestWindow, windAdvice, wetsuit, setSize, isLight, inletNote, ok, M2FT, HOUR } from './core.js';
import { fetchAll } from './sources.js';
const $ = i => document.getElementById(i), KEY = 'wbsurf-south', EVERY = 3 * HOUR;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TZ = 'America/New_York', f = o => { const d = new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o }); return t => d.format(t); };
const hm = f({ hour: 'numeric', minute: '2-digit' }), hr = f({ hour: 'numeric' }), day = f({ weekday: 'short' }), dkey = f({ year: 'numeric', month: '2-digit', day: '2-digit' }), h24 = f({ hour: 'numeric', hourCycle: 'h23' }), dnum = f({ day: 'numeric' });
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 1 ? 'just now' : m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };
try { localStorage.removeItem('wbsurf1'); } catch {}
let raw = {}, picked = null, busy = false;
try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const D = k => raw[k]?.data, last = () => Math.max(0, ...Object.values(raw).map(x => x.at || 0));
const arrow = d => ok(d) ? `<svg class="ar" viewBox="0 0 20 20" aria-hidden="true" style="transform:rotate(${Math.round(d + 180)}deg)"><path d="M10 2l5 8h-3.5v8h-3v-8H5z"/></svg>` : '';

function render() {
  const now = Date.now(), winds = { ...(D('winds') || {}) }; if (D('nwsWind')) winds.nws = D('nwsWind');
  const m = build({ waves: D('waves'), winds, hilo: D('hilo') || [], sun: D('sun') || {}, buoy: D('buoy')?.main }, now);
  const n = m.hours[0], srf = parseSRF(D('srf')?.text), at = last();
  const oldest = Math.min(raw.waves?.at || now, raw.winds?.at || now), waveOld = now - oldest > 6 * HOUR;
  $('stale').hidden = !waveOld; if (waveOld) $('stale').textContent = `This forecast is from ${ago(oldest)}. Connect and refresh before you trust it.`;
  $('when').textContent = busy ? 'Updating…' : at ? `Updated ${ago(at)}` : 'Not loaded yet';
  const al = D('alerts') || [];
  $('alerts').innerHTML = al.map(a => `<p><b>${esc(a.event)}</b>${a.ends ? ` until ${day(Date.parse(a.ends))} ${hm(Date.parse(a.ends))}` : ''}</p>`).join('');
  if (n) {
    $('size').textContent = sizeText(n.ft); $('rate').textContent = rating(n.score, n.ft); $('score').textContent = `${n.score.toFixed(1)} of 10`; $('sets').textContent = n.ft >= 1 ? `Bigger sets around ${setSize(n.ft)} ft.` : '';
    $('hero').style.setProperty('--w', Math.min(1, .25 + n.ft / 8));
    const b = m.best; $('best').innerHTML = b ? (b.ft < 1 ? 'Nothing worth paddling out for in the next two days.' : `Best window: <b>${day(b.from)} ${hr(b.from)} to ${hr(b.to)}</b>, ${sizeText(b.ft)}, ${b.wtype === 'calm' ? 'light wind' : b.wtype + ' wind'}. ${b.confidence} confidence.`) : '';
  } else { $('size').textContent = '–'; $('rate').textContent = busy ? 'Loading' : 'No wave data'; $('score').textContent = ''; $('sets').textContent = ''; $('best').textContent = busy ? '' : 'Could not load the forecast. Check your connection and refresh.'; }
  const pw = D('pierWind'), fresh = pw && now - pw.t < 2 * HOUR, w = fresh ? pw : n ? { s: n.wind, d: n.windDir, g: n.gust } : null, td = tideAt(D('hilo') || [], now), bw = D('buoy')?.main, wt = D('water') && now - D('water').t < 24 * HOUR ? D('water') : ok(bw?.wtmp) && now - bw.t < 24 * HOUR ? { t: bw.t, f: bw.wtmp * 1.8 + 32, at: 'buoy 41110' } : null, adv = windAdvice(w?.s, w?.d), suit = wetsuit(wt?.f);
  const cell = (l, v, s) => `<div><dt>${l}</dt><dd>${v}</dd><small>${s}</small></div>`;
  $('windcall').textContent = adv.call; $('windcall').className = adv.good === true ? 'yes' : adv.good === false ? 'no' : ''; $('windwhy').textContent = adv.why;
  $('suit').textContent = suit ? suit[0] : 'No water temperature'; $('suitwhy').textContent = suit ? `${suit[1]} Go one step warmer if you run cold or it is windy.` : 'Without a reading I cannot suggest a wetsuit.';
  const jet = inletNote(td); $('jetty').hidden = !jet; if (jet) { $('jet').textContent = jet[0]; $('jetwhy').textContent = jet[1]; }
  $('now').innerHTML = [
    cell('Wind', w && ok(w.s) ? `${Math.round(w.s)} kt ${arrow(w.d)}` : '–', w && ok(w.s) ? `${compass(w.d)}, ${windType(w.s, w.d)}, ${fresh ? 'at ' + hm(pw.t) : 'forecast'}` : 'no data'),
    cell('Swell', n ? `${Math.round(n.period)} s ${arrow(n.dir)}` : '–', n ? `from ${compass(n.dir)}, ${(n.h * M2FT).toFixed(1)} ft out at sea` : 'no data'),
    cell('Tide', td ? `${td.ft.toFixed(1)} ft` : '–', td ? `${td.rising ? 'rising, high' : 'falling, low'} at ${hm(td.next.t)}` : 'no data'),
    cell('Water', wt ? `${Math.round(wt.f)}°F` : '–', wt ? now - wt.t < 20 * HOUR ? 'at ' + hm(wt.t) : ago(wt.t) : 'no reading'),
  ].join('');
  // days
  const days = {}; for (const h of m.hours) (days[dkey(h.t)] ||= []).push(h);
  const show = h => { const x = +h24(h.t); return x >= 6 && x <= 20; }, sun = D('sun') || {}, lit = h => isLight(h.t, sun), keys = Object.keys(days).filter(k => days[k].some(lit) || (!Object.keys(sun).length && days[k].filter(show).length > 1));
  if (picked !== '' && !keys.includes(picked)) picked = keys[0];
  const max = Math.max(5, ...m.hours.map(h => h.ft)), tops = Object.fromEntries(keys.map(k => [k, (days[k].some(lit) ? days[k].filter(lit) : days[k].filter(show)).reduce((a, b) => b.score > a.score ? b : a)]));
  const wins = Object.fromEntries(keys.map(k => [k, bestWindow(days[k], sun, now, 99)]));
  for (const k of keys) if (wins[k]) tops[k] = days[k].find(h => h.t === wins[k].at);
  const bestDay = keys.reduce((a, k) => a === null || tops[k].score > tops[a].score ? k : a, null);
  const hour = h => `<li><time>${hr(h.t)}</time><div class="bar" role="img" aria-label="${sizeText(h.ft)}"><i style="width:${h.ft / max * 100}%"></i></div><b>${sizeText(h.ft)}</b><span class="s">${h.score.toFixed(1)}</span><p>${Math.round(h.period)} s from ${compass(h.dir)} · ${ok(h.wind) ? `${Math.round(h.wind)} kt ${compass(h.windDir)} ${h.wtype}${{ true: ' (helpful)', false: ' (bad)' }[windAdvice(h.wind, h.windDir).good] || ''}` : 'no wind data'} · ${h.confidence.toLowerCase()} confidence</p></li>`;
  const tides = k => (D('hilo') || []).filter(x => dkey(x.t) === k).map(x => `<li><b>${x.type === 'H' ? 'High' : 'Low'} ${hm(x.t)}</b> ${x.ft.toFixed(1)} ft</li>`).join('');
  $('days').innerHTML = keys.slice(0, 10).map(k => { const h = tops[k], open = k === picked;
    return `<li><button type="button" data-k="${k}" aria-expanded="${open}"><b>${day(h.t)} ${dnum(h.t)}</b><strong>${sizeText(h.ft)}</strong><em>${rating(h.score, h.ft)}</em><span class="s">${h.score.toFixed(1)}</span><small>${k === bestDay && h.ft >= 1 ? '<mark>Best day</mark> ' : ''}Best ${wins[k] ? `${hr(wins[k].from)} to ${hr(wins[k].to)}` : `near ${hr(h.t)}`}, ${h.wtype === 'calm' ? 'light' : h.wtype} wind, ${h.confidence.toLowerCase()} confidence</small></button>${open ? `<ol class="rows">${days[k].filter(show).filter((_, i) => i % 2 === 0).map(hour).join('')}</ol><ul class="tides">${tides(k)}</ul>` : ''}</li>`; }).join('');
  $('ripbox').hidden = !srf?.rip;
  $('rip').textContent = srf?.rip ? `${srf.rip[0].toUpperCase() + srf.rip.slice(1).toLowerCase()} rip current risk` : '';
  $('srf').innerHTML = srf ? Object.entries(srf.rows).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('') : '';
  $('srfw').textContent = D('srf')?.text ? `National Weather Service, ${ago(D('srf').t)}.` : '';
}
async function refresh() {
  if (busy) return; busy = true; $('go').disabled = true; render();
  try { raw = await fetchAll(raw, (a, b) => { $('when').textContent = `Updating ${Math.round(a / b * 100)}%`; }); try { localStorage.setItem(KEY, JSON.stringify(raw)); } catch {} }
  finally { busy = false; $('go').disabled = false; render(); }
}
let tried = 0;
const due = age => { if (Date.now() - Math.max(tried, last()) > age) { tried = Date.now(); refresh(); } else render(); };
$('go').onclick = () => { tried = Date.now(); refresh(); };
$('days').onclick = e => { const b = e.target.closest('button'); if (b) { const k = b.dataset.k; picked = picked === k ? '' : k; render(); $('days').querySelector(`[data-k="${k}"]`)?.focus({ preventScroll: true }); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden) due(HOUR / 2); });
setInterval(() => due(EVERY), 6e4);
render(); due(HOUR / 2);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const had = !!navigator.serviceWorker.controller; let reloading = false; // a first install is not an update
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(r => {
    const check = () => r.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    setInterval(check, HOUR);
  }).catch(() => {});
}
