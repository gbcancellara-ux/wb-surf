import { build, parseSRF, tideAt, compass, windType, rating, sizeText, bestWindow, windAdvice, wetsuit, setSize, isLight, ok, M2FT, HOUR } from './core.js';
import { SOURCES, WAVE, fetchAll } from './sources.js';
const $ = i => document.getElementById(i), KEY = 'wbsurf1', EVERY = 3 * HOUR;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TZ = 'America/New_York', f = o => { const d = new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o }); return t => d.format(t); };
const hm = f({ hour: 'numeric', minute: '2-digit' }), hr = f({ hour: 'numeric' }), day = f({ weekday: 'short' }), dkey = f({ year: 'numeric', month: '2-digit', day: '2-digit' }), h24 = f({ hour: 'numeric', hourCycle: 'h23' }), dnum = f({ day: 'numeric' });
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 1 ? 'just now' : m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };
let raw = {}, picked = null, busy = false;
try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const D = k => raw[k]?.data, last = () => Math.max(0, ...Object.values(raw).map(x => x.at || 0));
const arrow = d => ok(d) ? `<svg class="ar" viewBox="0 0 20 20" aria-hidden="true" style="transform:rotate(${Math.round(d + 180)}deg)"><path d="M10 2l5 8h-3.5v8h-3v-8H5z"/></svg>` : '';

function render() {
  const now = Date.now(), winds = { ...(D('winds') || {}) }; if (D('nwsWind')) winds.nws = D('nwsWind');
  const m = build({ waves: D('waves'), winds, hilo: D('hilo') || [], sun: D('sun') || {}, buoy: D('buoy')?.main }, now);
  const n = m.hours[0], srf = parseSRF(D('srf')?.text), at = last();
  const waveOld = raw.waves?.at && now - raw.waves.at > 6 * HOUR;
  $('stale').hidden = !waveOld; if (waveOld) $('stale').textContent = `Wave data is from ${ago(raw.waves.at)}. Connect and refresh before you trust it.`;
  $('when').textContent = busy ? 'Checking sources…' : at ? `Updated ${ago(at)}` : 'Not loaded yet';
  const al = D('alerts') || [];
  $('alerts').innerHTML = al.map(a => `<p><b>${esc(a.event)}</b> ${esc(a.headline)}</p>`).join('');
  if (n) {
    $('size').textContent = sizeText(n.ft); $('rate').textContent = rating(n.score, n.ft); $('score').textContent = `${n.score.toFixed(1)} of 10`; $('sets').textContent = n.ft >= 1 ? `Bigger sets around ${setSize(n.ft)} ft.` : '';
    $('hero').style.setProperty('--w', Math.min(1, .25 + n.ft / 8));
    const b = m.best; $('best').innerHTML = b ? (b.ft < 1 ? 'Nothing worth paddling out for in the next two days.' : `Best window: <b>${day(b.from)} ${hr(b.from)} to ${hr(b.to)}</b>, ${sizeText(b.ft)}, ${b.wtype === 'calm' ? 'light wind' : b.wtype + ' wind'}. ${b.confidence} confidence.`) : '';
  } else { $('size').textContent = '–'; $('rate').textContent = busy ? 'Loading' : 'No wave data'; $('score').textContent = ''; $('sets').textContent = ''; $('best').textContent = busy ? '' : 'The wave models could not be reached. Check your connection and refresh.'; }
  const pw = D('pierWind'), fresh = pw && now - pw.t < 2 * HOUR, w = fresh ? pw : n ? { s: n.wind, d: n.windDir, g: n.gust } : null, td = tideAt(D('hilo') || [], now), bw = D('buoy')?.main, wt = D('water') && now - D('water').t < 24 * HOUR ? D('water') : ok(bw?.wtmp) && now - bw.t < 24 * HOUR ? { t: bw.t, f: bw.wtmp * 1.8 + 32, at: 'buoy 41110' } : null, adv = windAdvice(w?.s, w?.d), suit = wetsuit(wt?.f);
  const cell = (l, v, s) => `<div><dt>${l}</dt><dd>${v}</dd><small>${s}</small></div>`;
  $('windcall').textContent = adv.call; $('windcall').className = adv.good === true ? 'yes' : adv.good === false ? 'no' : ''; $('windwhy').textContent = adv.why;
  $('suit').textContent = suit ? suit[0] : 'No water temperature'; $('suitwhy').textContent = suit ? `${suit[1]} Go one step warmer if you run cold or it is windy.` : 'Without a reading I cannot suggest a wetsuit.';
  $('now').innerHTML = [
    cell('Wind', w && ok(w.s) ? `${Math.round(w.s)} kt ${arrow(w.d)}` : '–', w && ok(w.s) ? `${compass(w.d)}, ${windType(w.s, w.d)}, ${fresh ? 'measured ' + hm(pw.t) : 'forecast'}` : 'no data'),
    cell('Swell', n ? `${Math.round(n.period)} s ${arrow(n.dir)}` : '–', n ? `from ${compass(n.dir)}, ${(n.h * M2FT).toFixed(1)} ft offshore, models` : 'no data'),
    cell('Tide', td ? `${td.ft.toFixed(1)} ft` : '–', td ? `${td.rising ? 'rising, high' : 'falling, low'} at ${hm(td.next.t)}` : 'no data'),
    cell('Water', wt ? `${Math.round(wt.f)}°F` : '–', wt ? `measured ${wt.at ? `at ${wt.at} ` : ''}${now - wt.t < 20 * HOUR ? hm(wt.t) : ago(wt.t)}` : 'no reading'),
  ].join('');
  // days
  const days = {}; for (const h of m.hours) (days[dkey(h.t)] ||= []).push(h);
  const show = h => { const x = +h24(h.t); return x >= 6 && x <= 20; }, sun = D('sun') || {}, lit = h => isLight(h.t, sun), keys = Object.keys(days).filter(k => days[k].some(lit) || (!Object.keys(sun).length && days[k].filter(show).length > 1));
  if (picked !== '' && !keys.includes(picked)) picked = keys[0];
  const max = Math.max(5, ...m.hours.map(h => h.hi)), tops = Object.fromEntries(keys.map(k => [k, (days[k].some(lit) ? days[k].filter(lit) : days[k].filter(show)).reduce((a, b) => b.score > a.score ? b : a)]));
  const wins = Object.fromEntries(keys.map(k => [k, bestWindow(days[k], sun, now, 99)]));
  for (const k of keys) if (wins[k]) tops[k] = days[k].find(h => h.t === wins[k].at);
  const bestDay = keys.reduce((a, k) => a === null || tops[k].score > tops[a].score ? k : a, null);
  const hour = h => `<li><time>${hr(h.t)}</time><div class="bar" role="img" aria-label="${sizeText(h.ft)}, models range ${h.lo.toFixed(1)} to ${h.hi.toFixed(1)} feet"><i style="width:${h.ft / max * 100}%"></i><u style="left:${h.lo / max * 100}%;width:${(h.hi - h.lo) / max * 100}%"></u></div><b>${sizeText(h.ft)}</b><span class="s">${h.score.toFixed(1)}</span><p>${Math.round(h.period)} s from ${compass(h.dir)} · ${ok(h.wind) ? `${Math.round(h.wind)} kt ${compass(h.windDir)} ${h.wtype}${{ true: ' (helpful)', false: ' (bad)' }[windAdvice(h.wind, h.windDir).good] || ''}` : 'no wind data'} · ${h.confidence.toLowerCase()} confidence</p></li>`;
  const tides = k => (D('hilo') || []).filter(x => dkey(x.t) === k).map(x => `<li><b>${x.type === 'H' ? 'High' : 'Low'} ${hm(x.t)}</b> ${x.ft.toFixed(1)} ft</li>`).join('');
  $('days').innerHTML = keys.slice(0, 10).map(k => { const h = tops[k], open = k === picked;
    return `<li><button type="button" data-k="${k}" aria-expanded="${open}"><b>${day(h.t)} ${dnum(h.t)}</b><strong>${sizeText(h.ft)}</strong><em>${rating(h.score, h.ft)}</em><span class="s">${h.score.toFixed(1)}</span><small>${k === bestDay && h.ft >= 1 ? '<mark>Best day</mark> ' : ''}Best ${wins[k] ? `${hr(wins[k].from)} to ${hr(wins[k].to)}` : `near ${hr(h.t)}`}, ${h.wtype === 'calm' ? 'light' : h.wtype} wind, ${h.confidence.toLowerCase()} confidence</small></button>${open ? `<ol class="rows">${days[k].filter(show).filter((_, i) => i % 2 === 0).map(hour).join('')}</ol><ul class="tides">${tides(k)}</ul>` : ''}</li>`; }).join('');
  // checks
  const bu = D('buoy'), b1 = bu?.main, b2 = bu?.second, c = m.cal, ft = x => (x * M2FT).toFixed(1) + ' ft';
  $('verdict').textContent = c ? (Math.abs(c.raw - 1) < .15 ? 'The buoy agrees with the models.' : `The buoy reads ${Math.round(Math.abs(c.raw - 1) * 100)}% ${c.raw > 1 ? 'bigger' : 'smaller'} than the models.`) : 'No fresh buoy reading to check against.';
  $('verdict2').textContent = c ? 'The forecast is corrected toward the buoy, fading out over the next day.' : 'The forecast below is models only, uncorrected.';
  const bt = c?.t, items = [];
  for (const b of [b1, b2]) if (b) items.push([`Buoy ${b.id}`, b.h, `measured ${ago(b.t)}${ok(b.dpd) ? `, ${Math.round(b.dpd)} s` : ''}${ok(b.dir) ? ' from ' + compass(b.dir) : ''}`, 1]);
  for (const [k, v] of Object.entries(D('waves') || {})) { const p = v[bt || Math.round(now / HOUR) * HOUR]; if (ok(p?.h)) items.push([WAVE[k], p.h, 'model, same hour']); }
  const mx = Math.max(1, ...items.map(i => i[1]));
  $('check').innerHTML = items.map(i => `<li class="${i[3] ? 'real' : ''}"><span>${i[0]}</span><b>${ft(i[1])}</b><div class="bar"><i style="width:${i[1] / mx * 100}%"></i></div><small>${i[2]}</small></li>`).join('');
  $('rip').textContent = srf?.rip ? `${srf.rip[0].toUpperCase() + srf.rip.slice(1).toLowerCase()} rip current risk` : 'No rip current forecast right now';
  $('srf').innerHTML = srf ? Object.entries(srf.rows).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('') : '';
  $('srfw').textContent = D('srf')?.text ? `Issued ${ago(D('srf').t)} by NWS Wilmington${srf?.period ? ', for ' + srf.period.toLowerCase() : ''}.` : 'No surf zone bulletin is available from NWS; it is mainly a beach-season product. Look at the water before you go in.';
  $('src').innerHTML = Object.entries(SOURCES).map(([k, s]) => { const r = raw[k]; return `<li><a href="${esc(s.link)}" target="_blank" rel="noopener">${s.name}</a><span>${s.by}</span><small class="${r?.error ? 'bad' : ''}">${r?.error ? `Failed (${esc(r.error)})${r.at ? ', showing data from ' + ago(r.at) : ''}` : r?.at ? 'Fetched ' + ago(r.at) : 'Not loaded'}</small></li>`; }).join('');
}
async function refresh() {
  if (busy) return; busy = true; $('go').disabled = true; render();
  try { raw = await fetchAll(raw, (a, b) => { $('when').textContent = `Checking source ${a} of ${b}`; }); try { localStorage.setItem(KEY, JSON.stringify(raw)); } catch {} }
  finally { busy = false; $('go').disabled = false; render(); }
}
let tried = 0;
const due = age => { if (Date.now() - Math.max(tried, last()) > age) { tried = Date.now(); refresh(); } else render(); };
$('go').onclick = () => { tried = Date.now(); refresh(); };
$('days').onclick = e => { const b = e.target.closest('button'); if (b) { const k = b.dataset.k; picked = picked === k ? '' : k; render(); $('days').querySelector(`[data-k="${k}"]`)?.focus({ preventScroll: true }); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden) due(HOUR / 2); });
setInterval(() => due(EVERY), 6e4);
render(); due(HOUR / 2);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
