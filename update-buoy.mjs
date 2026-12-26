// Runs on GitHub every hour: copies the latest NDBC buoy readings into buoy.json.
import { writeFile } from 'node:fs/promises'; import { pathToFileURL } from 'node:url';
export function parse(txt, id) {
  const L = txt.trim().split('\n'), c = L[0].replace('#', '').trim().split(/\s+/);
  const num = v => v === undefined || v === 'MM' ? null : +v;
  for (const l of L.slice(2)) { // newest first
    const r = Object.fromEntries(l.trim().split(/\s+/).map((v, i) => [c[i], v])), h = num(r.WVHT);
    if (h === null) continue;
    return { id, t: Date.UTC(+r.YY, r.MM - 1, +r.DD, +r.hh, +r.mm), h, dpd: num(r.DPD), dir: num(r.MWD), wtmp: num(r.WTMP) };
  }
  return null;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const one = async id => { try { const r = await fetch(`https://www.ndbc.noaa.gov/data/realtime2/${id}.txt`, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error('HTTP ' + r.status); return parse(await r.text(), id); } catch (e) { console.error(id, e.message); return null; } };
  const [main, second] = await Promise.all([one('41110'), one('41108')]);
  if (main || second) { await writeFile('buoy.json', JSON.stringify({ main, second }) + '\n'); console.log(main, second); } else console.error('No readings; keeping the last file.');
}
