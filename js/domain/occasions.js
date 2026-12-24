// Which days fall in Ramadan, by the browser's Islamic (Umm al-Qura) calendar.
import { parse } from '../lib/dates.js';

const fmts = {};
function md(day, cal) {
  const f = fmts[cal] || (fmts[cal] = new Intl.DateTimeFormat(`en-u-ca-${cal}-nu-latn`, { month: 'numeric', day: 'numeric' }));
  const o = Object.fromEntries(f.formatToParts(parse(day)).map(p => [p.type, p.value]));
  return { m: Number(o.month), d: Number(o.day) };
}

// Whether a day falls in Ramadan (Umm al-Qura calendar). False where the calendar isn't supported.
export function isRamadan(day) {
  try { return md(day, 'islamic-umalqura').m === 9; } catch { return false; }
}
