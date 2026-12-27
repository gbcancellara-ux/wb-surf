// Every number comes from here. Each source can fail alone; the app says so when it does.
import { HOUR } from './core.js';
const LAT = 34.1905, LON = -77.8065, BLAT = 34.142, BLON = -77.715; // South End, by Masonboro Inlet; nearshore buoy 41110
export const WAVE = { ncep_gfswave016: 'NOAA GFS-Wave', ecmwf_wam: 'ECMWF WAM', meteofrance_wave: 'Météo-France', dwd_gwam: 'DWD GWAM' };
export const WIND = { gfs_seamless: 'NOAA GFS/HRRR', ecmwf_ifs025: 'ECMWF', icon_seamless: 'DWD ICON' };
async function get(url, tries = 2) {
  for (let i = 0; ; i++) try {
    const r = await fetch(url, { signal: AbortSignal.timeout(25000), cache: 'no-store' });
    if (!r.ok) throw Error('HTTP ' + r.status);
    return await r.json();
  } catch (e) { if (i + 1 >= tries) throw e; await new Promise(r => setTimeout(r, 1200)); }
}
const stamp = d => new Date(d).toISOString().slice(0, 10).replaceAll('-', '');
function split(j, models, vars) {
  const out = {};
  for (const m of Object.keys(models)) {
    const o = {}; let any = false;
    j.hourly.time.forEach((t, i) => { const p = {}; for (const [k, v] of Object.entries(vars)) { const x = j.hourly[`${v}_${m}`]?.[i]; p[k] = x ?? null; }
      if (Object.values(p).some(x => x !== null)) { o[t * 1000] = p; any = true; } });
    if (any) out[m] = o;
  }
  if (!Object.keys(out).length) throw Error('no model data');
  return out;
}
const W = { h: 'wave_height', t: 'wave_period', d: 'wave_direction', sh: 'swell_wave_height', st: 'swell_wave_period', sd: 'swell_wave_direction', wh: 'wind_wave_height', wt: 'wind_wave_period', wd: 'wind_wave_direction' };
const A = { s: 'wind_speed_10m', d: 'wind_direction_10m', g: 'wind_gusts_10m' };
const coops = q => `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?station=8658163&units=english&time_zone=gmt&format=json&application=surf_app&${q}`;
const utc = s => Date.parse(s.replace(' ', 'T') + 'Z');
async function coopsLatest(product) { const j = await get(coops(`product=${product}&date=latest`)); if (!j.data?.length) throw Error(j.error?.message || 'no reading'); return j.data[0]; }
// CoastWatch sends no CORS header but supports JSONP. It runs in a sandboxed frame, so its script cannot reach this page.
const ERD = 'https://coastwatch.pfeg.noaa.gov/erddap/tabledap/cwwcNDBCMet.json?station,time,WVHT,DPD,APD,MWD,WTMP&station=~%2241110%7C41108%22&time%3E=now-12hours&.jsonp=cb';
function jsonp(url, ms = 30000) {
  return new Promise((yes, no) => {
    const f = document.createElement('iframe'); f.hidden = true; f.sandbox = 'allow-scripts';
    const end = (fn, v) => { clearTimeout(t); removeEventListener('message', on); f.remove(); fn(v); };
    const on = e => { if (e.source !== f.contentWindow) return; e.data?.ok ? end(yes, e.data.ok) : end(no, Error('refused')); };
    const t = setTimeout(() => end(no, Error('timed out')), ms);
    addEventListener('message', on);
    f.srcdoc = `<script>function cb(d){parent.postMessage({ok:d},'*')}<\/script><script src="${url.replace(/&/g, '&amp;')}" onerror="parent.postMessage({},'*')"><\/script>`;
    document.body.append(f);
  });
}
async function coastwatch() {
  const j = await jsonp(ERD), c = j.table.columnNames, rows = j.table.rows.map(r => Object.fromEntries(c.map((k, i) => [k, r[i]])));
  const all = rows.filter(r => typeof r.WVHT === 'number').map(r => ({ id: r.station, t: Date.parse(r.time), h: r.WVHT, dpd: r.DPD, dir: r.MWD, wtmp: r.WTMP })).sort((a, b) => b.t - a.t);
  if (!all.length) throw Error('no recent wave reading');
  return { main: all.find(r => r.id === '41110') || null, second: all.find(r => r.id === '41108') || null };
}
export const SOURCES = {
  waves: { name: 'Wave models', by: 'NOAA, ECMWF, Météo-France, DWD via Open-Meteo', link: 'https://open-meteo.com/en/docs/marine-weather-api', run: async () =>
    split(await get(`https://marine-api.open-meteo.com/v1/marine?latitude=${BLAT}&longitude=${BLON}&hourly=${Object.values(W)}&models=${Object.keys(WAVE)}&timeformat=unixtime&timezone=GMT&past_days=1&forecast_days=11&cell_selection=sea`), WAVE, W) },
  winds: { name: 'Wind models', by: 'NOAA, ECMWF, DWD via Open-Meteo', link: 'https://open-meteo.com/en/docs', run: async () =>
    split(await get(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&hourly=${Object.values(A)}&models=${Object.keys(WIND)}&wind_speed_unit=kn&timeformat=unixtime&timezone=GMT&forecast_days=11`), WIND, A) },
  nwsWind: { name: 'Local wind forecast', by: 'NWS Wilmington', link: `https://forecast.weather.gov/MapClick.php?lat=${LAT}&lon=${LON}`, run: async () => {
    const p = await get(`https://api.weather.gov/points/${LAT},${LON}`), j = await get(p.properties.forecastHourly), o = {};
    const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
    for (const x of j.properties.periods) { const s = parseFloat(x.windSpeed), d = dirs.indexOf(x.windDirection); if (!isNaN(s)) o[Date.parse(x.startTime)] = { s: s * .868976, d: d < 0 ? null : d * 22.5, g: null, air: x.temperature }; }
    if (!Object.keys(o).length) throw Error('empty'); return o; } },
  buoy: { name: 'Wave buoys 41110 and 41108', by: 'NOAA National Data Buoy Center', link: 'https://www.ndbc.noaa.gov/station_page.php?station=41110', run: async () => {
    const own = await get('buoy.json', 1).catch(() => null), age = Date.now() - (own?.main?.t || 0);
    if (age < 2.5 * HOUR) return own;
    try { const live = await coastwatch(); return live.main?.t > (own?.main?.t || 0) || !own ? live : own; }
    catch (e) { if (own?.main && age < 12 * HOUR) return own; throw e; } } },
  hilo: { name: 'Tides', by: 'NOAA station 8658163, Wrightsville Beach', link: 'https://tidesandcurrents.noaa.gov/stationhome.html?id=8658163', run: async () => {
    const j = await get(coops(`product=predictions&datum=MLLW&interval=hilo&begin_date=${stamp(Date.now() - 24 * HOUR)}&range=312`));
    if (!j.predictions?.length) throw Error(j.error?.message || 'empty');
    return j.predictions.map(p => ({ t: utc(p.t), ft: +p.v, type: p.type[0] })); } },
  water: { name: 'Water temperature', by: 'NOAA station 8658163, on the pier', link: 'https://tidesandcurrents.noaa.gov/physocean.html?id=8658163', run: async () => { const d = await coopsLatest('water_temperature'); return { t: utc(d.t), f: +d.v }; } },
  pierWind: { name: 'Measured wind', by: 'NOAA station 8658163, on the pier', link: 'https://tidesandcurrents.noaa.gov/met.html?id=8658163', run: async () => { const d = await coopsLatest('wind'); if (d.s === '') throw Error('no reading'); return { t: utc(d.t), s: +d.s, d: +d.d, g: +d.g }; } },
  sun: { name: 'Sunrise and sunset', by: 'Open-Meteo', link: 'https://open-meteo.com', run: async () => {
    const j = await get(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&daily=sunrise,sunset&timeformat=unixtime&timezone=America%2FNew_York&forecast_days=11`);
    return Object.fromEntries(j.daily.sunrise.map((r, i) => [i, [r * 1000, j.daily.sunset[i] * 1000]])); } },
  srf: { name: 'Surf zone forecast', by: 'NWS Wilmington forecasters', link: 'https://forecast.weather.gov/product.php?site=ILM&issuedby=ILM&product=SRF', run: async () => {
    const l = await get('https://api.weather.gov/products/types/SRF/locations/ILM'), id = l['@graph']?.[0]?.id; if (!id) return { none: true };
    const p = await get('https://api.weather.gov/products/' + id); return { t: Date.parse(p.issuanceTime), text: p.productText }; } },
  alerts: { name: 'Weather alerts', by: 'National Weather Service', link: 'https://www.weather.gov/ilm/', run: async () =>
    (await get(`https://api.weather.gov/alerts/active?point=${LAT},${LON}`)).features.map(f => ({ event: f.properties.event, headline: f.properties.headline, ends: f.properties.ends || f.properties.expires })) },
};
// Failed sources keep their previous value, with its own older timestamp.
export async function fetchAll(prev = {}, onDone = () => {}) {
  const out = {};
  await Promise.all(Object.entries(SOURCES).map(async ([k, s]) => {
    try { out[k] = { data: await s.run(), at: Date.now() }; }
    catch (e) { out[k] = { ...(prev[k] || {}), error: String(e.message || e) }; }
    onDone(Object.keys(out).length, Object.keys(SOURCES).length);
  }));
  return out;
}
