/* EmberHeart's calendar (the owner, 26 Dec 2026: "a system where we send mail on Holidays automatically instead of manually like we are doing now").
 *
 *   node tools/calendar.mjs            brings emberheart/mail.json up to date with emberheart/calendar.json
 *   node tools/calendar.mjs --look     only says what it would do
 *
 * calendar.json holds what the owner has approved, once: a holiday's letter with its words and gifts, the chest that comes every fourth week, the weeks a
 * guest returns. This works out the days of the years ahead (Easter, Eid, Lunar New Year and others move) and puts each letter into mail.json five weeks
 * before its day, with the day it opens and the day it goes: the game keeps a letter shut until its own calendar says so, on a phone without a network too.
 * Letters written by hand are left as they are; one that ended two weeks ago is taken out. planned.json says what the next twelve months hold.
 *
 * It runs once a day in .github/workflows/calendar.yml. It writes nothing that the game would not take: the limits below are the game's own. */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const RULES = Object.freeze({ title: 40, text: 280, longer: 4 / 3, gifts: Object.freeze({ energy: 20, gold: 5000, embers: 300, tickets: 5, supply: 5, captain: 3, royal: 1 }), tongues: Object.freeze(['id', 'fil', 'pt', 'es']),
  ahead: 35, tidy: 14, list: 30, year: 366, near: 5, beat: 7, eventMost: 60 });
const DAY = 86400000, two = n => String(n).padStart(2, '0'), ms = day => Date.parse(`${day}T00:00:00Z`), dayOf = t => new Date(t).toISOString().slice(0, 10), isDay = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && dayOf(ms(v)) === v;
export const plus = (day, n) => dayOf(ms(day) + n * DAY);

// ---- the days ----------------------------------------------------------------------------------------------------------------------------------
/** Easter Sunday (Gauss, for the Gregorian calendar). */
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433), n = Math.floor((h + l - 7 * m + 90) / 25);
  return `${y}-${two(n)}-${two((h + l - 7 * m + 33 * n + 19) % 32)}`;
}
/** Every day of the year `y` that is day `d` of month `m` in another calendar ('islamic-umalqura', 'persian'). An Islamic one can come twice. */
export function inCalendar(calendar, m, d, y) {
  const f = new Intl.DateTimeFormat(`en-u-ca-${calendar}-nu-latn`, { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' }), out = [];
  for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += DAY) { const p = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, x.value])); if (Number(p.month) === m && Number(p.day) === d) out.push(dayOf(t)); }
  return out;
}
/** The days of a holiday in a year: `when` is { month, day }, { easter: 0 }, { islamic: [10, 1], plus: 1 }, { persian: [1, 1] } or { days: { 2027: '2027-02-06' } }. */
export function daysOf(when, y) {
  const add = Number(when?.plus) || 0; let list = [];
  if (when?.days) list = isDay(when.days[y]) ? [when.days[y]] : []; else if ('easter' in (when || {})) list = [plus(easter(y), Number(when.easter) || 0)];
  else if (when?.islamic) list = inCalendar('islamic-umalqura', when.islamic[0], when.islamic[1], y); else if (when?.persian) list = inCalendar('persian', when.persian[0], when.persian[1], y); else if (when?.month && when?.day) list = [`${y}-${two(when.month)}-${two(when.day)}`].filter(isDay);
  return add ? list.map(d => plus(d, add)) : list;
}

// ---- the letters -------------------------------------------------------------------------------------------------------------------------------
const giftsOf = raw => Object.fromEntries(Object.entries(RULES.gifts).map(([k, most]) => [k, Math.min(most, Math.max(0, Math.floor(Number(raw?.[k]) || 0)))]).filter(([, n]) => n > 0));
/** What is wrong with a letter, in words; '' when the game would take it whole. */
export function faultOf(l) {
  if (typeof l?.id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(l.id)) return 'its id'; if (typeof l.title !== 'string' || !l.title.trim() || l.title.length > RULES.title) return `its title (${RULES.title} letters at most)`; if (typeof l.text !== 'string' || !l.text.trim() || l.text.length > RULES.text) return `its words (${RULES.text} letters at most)`;
  if (!isDay(l.from) || !isDay(l.until) || l.until < l.from) return 'its days'; if (JSON.stringify(giftsOf(l.gifts)) !== JSON.stringify(l.gifts)) return 'its gifts';
  for (const [t, w] of Object.entries(l.own || {})) if (!RULES.tongues.includes(t) || !w?.title || !w?.text || w.title.length > RULES.title * RULES.longer || w.text.length > RULES.text * RULES.longer) return `its words in ${t}`;
  return '';
}
const letter = (id, l, from, days) => ({ id, title: l.title, text: l.text, ...(l.own ? { own: l.own } : {}), gifts: giftsOf(l.gifts), from, until: plus(from, Math.max(1, Number(days) || 10) - 1), auto: true });
/** All letters of the approved calendar that begin between two days, and the holidays of those years without a day (`needs`). */
export function lettersOf(calendar, first, last) {
  const out = [], needs = [];
  for (const h of Array.isArray(calendar?.holidays) ? calendar.holidays : []) for (let y = Number(first.slice(0, 4)); y <= Number(last.slice(0, 4)); y++) {
    if (y < (h.since || 0)) continue; const days = daysOf(h.when, y); if (!days.length && `${y}-12-31` <= last) needs.push(`${h.key} ${y}`); days.forEach((d, i) => { if (d >= first && d <= last) out.push(letter(`${h.key}-${y}${i ? '-2' : ''}`, h, d, h.days)); });
  }
  const g = calendar?.delivery; // a chest every so many weeks, but not in the days round a holiday's
  if (g && isDay(g.from) && g.every > 0 && Array.isArray(g.letters) && g.letters.length) for (let n = 0, d = g.from; d <= last; n++, d = plus(g.from, n * g.every)) if (d >= first && !out.some(l => !l.id.startsWith('delivery-') && Math.abs(ms(l.from) - ms(d)) <= RULES.near * DAY)) out.push(letter(`delivery-${d}`, { ...g.letters[n % g.letters.length], gifts: g.gifts }, d, g.days));
  return { letters: out.sort((a, b) => a.from.localeCompare(b.from)), needs };
}
/** The weeks a guest is there: [{ id, from, until }], the ones written by hand (`dates`) and the ones that return every so many days. */
export function eventsOf(calendar, last) {
  const out = [];
  for (const e of Array.isArray(calendar?.events) ? calendar.events : []) {
    for (const w of Array.isArray(e.dates) ? e.dates : []) if (isDay(w.from) && isDay(w.until)) out.push({ id: e.id, from: w.from, until: w.until });
    if (isDay(e.from) && e.every > 0 && e.days > 0) for (let d = e.from; d <= last; d = plus(d, e.every)) out.push({ id: e.id, from: d, until: plus(d, Math.min(RULES.eventMost, e.days) - 1) });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/** mail.json as it should stand today, and what the next twelve months hold. Throws rather than write a letter the game would not take. */
export function bring(mail, calendar, today) {
  if (!Array.isArray(mail?.letters)) throw new Error('mail.json has no letters'); const year = plus(today, RULES.year), { letters, needs } = lettersOf(calendar, plus(today, -60), year), next = structuredClone(mail);
  for (const l of letters) { const f = faultOf(l); if (f) throw new Error(`${l.id}: ${f}`); }
  const due = letters.filter(l => l.from <= plus(today, RULES.ahead) && l.until >= today), mine = new Map(due.map(l => [l.id, l])), old = Array.isArray(mail.letters2) ? mail.letters2 : [], all = new Set(letters.map(l => l.id));
  // One of the calendar's own is brought up to date where it stands, or taken out when the calendar no longer has it; the hand-written ones stay in their order.
  next.letters2 = old.map(l => (l.auto ? mine.get(l.id) || (all.has(l.id) || l.from <= today ? l : null) : l)).filter(Boolean); for (const l of due) if (!next.letters2.some(o => o.id === l.id)) next.letters2.push(l);
  for (const k of ['letters', 'letters2', 'letters3']) if (Array.isArray(next[k])) next[k] = next[k].filter(l => !isDay(l.until) || plus(l.until, RULES.tidy) >= today);
  if (next.letters2.length > RULES.list) throw new Error(`${next.letters2.length} letters: the game reads ${RULES.list}`); const ids = ['letters', 'letters2', 'letters3'].flatMap(k => (next[k] || []).map(l => l.id)); if (new Set(ids).size !== ids.length) throw new Error('two letters of one name');
  // A guest: the game reads one window for each, so the one that runs, or the next when it begins within five weeks. None in the calendar: the line stays as it is.
  const windows = eventsOf(calendar, year), seen = [...new Set(windows.map(w => w.id))], keep = (Array.isArray(mail.events) ? mail.events : []).filter(e => !seen.includes(e.id));
  if (seen.length) next.events = [...keep, ...seen.map(id => windows.find(w => w.id === id && w.until >= today && w.from <= plus(today, RULES.ahead))).filter(Boolean)];
  const planned = [...letters.filter(l => l.until >= today).map(l => ({ id: l.id, from: l.from, until: l.until, title: l.title })), ...windows.filter(w => w.until >= today && w.from <= year).map(w => ({ id: `guest-${w.id}-${w.from}`, from: w.from, until: w.until }))].sort((a, b) => a.from.localeCompare(b.from));
  return { mail: next, planned, needs: needs.filter(n => n.slice(-4) >= today.slice(0, 4)) };
}
const said = v => JSON.stringify(v, null, 2) + '\n';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = name => new URL(`../emberheart/${name}`, import.meta.url), read = name => JSON.parse(readFileSync(at(name), 'utf8')), today = process.env.TODAY || dayOf(Date.now());
  const mail = read('mail.json'), { mail: next, planned, needs } = bring(mail, read('calendar.json'), today); let was = {}; try { was = read('planned.json'); } catch { /* the first time */ }
  const changed = JSON.stringify(next) !== JSON.stringify(mail), told = JSON.stringify([planned, needs]) !== JSON.stringify([was.planned, was.needs]) || !isDay(was.at) || plus(was.at, RULES.beat) <= today;
  const names = m => ['letters', 'letters2', 'letters3'].flatMap(k => (m[k] || []).map(l => l.id)), came = names(next).filter(i => !names(mail).includes(i)), went = names(mail).filter(i => !names(next).includes(i));
  console.log(`${today}: ${changed ? `mail.json changes (in: ${came.join(', ') || 'none'}; out: ${went.join(', ') || 'none'}; events: ${JSON.stringify(next.events || [])})` : 'mail.json stands'}; ${planned.length} things in the next twelve months${needs.length ? `; no day yet for ${needs.join(', ')}` : ''}`);
  if (!process.argv.includes('--look')) { if (changed) writeFileSync(at('mail.json'), said(next)); if (told) writeFileSync(at('planned.json'), said({ at: today, planned, needs })); }
}
