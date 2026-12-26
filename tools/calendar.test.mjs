import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RULES, bring, daysOf, easter, eventsOf, faultOf, lettersOf, plus } from './calendar.mjs';

const say = (title = 'Hello', text = 'Words.', own) => ({ title, text, ...(own ? { own } : {}) });
const cal = (more = {}) => ({ holidays: [{ key: 'new-year', when: { month: 1, day: 1 }, days: 14, ...say('Happy New Year'), gifts: { royal: 1, embers: 100, tickets: 5 } }, { key: 'eid', when: { islamic: [10, 1], plus: 1 }, days: 14, ...say('Eid Mubarak'), gifts: { captain: 1 } }, { key: 'diwali', when: { days: { 2027: '2027-10-29' } }, days: 7, ...say(), gifts: { captain: 1 } }], ...more });
const mail = (letters2 = [], more = {}) => ({ letters: [{ id: 'grand-launch', title: 'x', text: 'y' }], events: [{ id: 'sahur', from: '2026-12-17' }], letters2, ...more }), ids = m => m.letters2.map(l => l.id);

test('the days that move', () => {
  assert.deepEqual([2026, 2027, 2028, 2030].map(easter), ['2026-04-05', '2027-03-28', '2028-04-16', '2030-04-21']);
  assert.deepEqual(daysOf({ islamic: [9, 1], plus: 1 }, 2027), ['2027-02-09']); assert.deepEqual(daysOf({ islamic: [10, 1], plus: 1 }, 2027), ['2027-03-10']); assert.deepEqual(daysOf({ islamic: [12, 10], plus: 1 }, 2027), ['2027-05-17']);
  assert.deepEqual(daysOf({ persian: [1, 1] }, 2027), ['2027-03-21']); assert.equal(daysOf({ islamic: [9, 1] }, 2030).length, 2, 'Ramadan begins twice in 2030'); assert.deepEqual(daysOf({ days: { 2027: '2027-02-06' } }, 2028), []); assert.deepEqual(daysOf({ easter: -2 }, 2027), ['2027-03-26']);
});

test('a letter goes in five weeks before its day, stays, and is taken out two weeks after its end', () => {
  const at = (day, m = mail()) => bring(m, cal(), day).mail; assert.deepEqual(ids(at('2026-11-20')), [], 'too early'); const m = at('2026-12-27'); assert.deepEqual(ids(m), ['new-year-2027']); const l = m.letters2[0];
  assert.deepEqual([l.from, l.until, l.auto, l.gifts], ['2027-01-01', '2027-01-14', true, { embers: 100, tickets: 5, royal: 1 }]); assert.deepEqual(at('2026-12-28', m), m, 'a second look changes nothing');
  assert.deepEqual(ids(at('2027-01-20', m)), ['new-year-2027'], 'a player who comes late still finds nothing broken'); assert.deepEqual(ids(at('2027-01-29', m)), []); assert.deepEqual(ids(at('2027-02-10')), ['eid-2027']);
});

test('letters written by hand keep their place and their words', () => {
  const hand = [{ id: 'christmas-2026', title: 'Merry Christmas', text: 'x', from: '2026-12-25', until: '2027-01-07' }, { id: 'forever', title: 'x', text: 'y' }], m = bring(mail(hand), cal(), '2026-12-27').mail; assert.deepEqual(ids(m), ['christmas-2026', 'forever', 'new-year-2027']); assert.deepEqual(m.letters2.slice(0, 2), hand); assert.deepEqual(m.letters, mail().letters);
  assert.deepEqual(ids(bring(m, cal(), '2027-01-22').mail), ['forever', 'new-year-2027'], 'ended on 7 January');
});

test('a changed word or day is brought into the letter that waits; one taken from the calendar goes unless it is open', () => {
  const m = bring(mail(), cal(), '2027-02-20').mail; assert.equal(m.letters2[0].from, '2027-03-10'); const later = cal(); later.holidays[1].when = { days: { 2027: '2027-03-11' } }; later.holidays[1].text = 'Other words.';
  const n = bring(m, later, '2027-02-21').mail; assert.deepEqual([n.letters2.length, n.letters2[0].from, n.letters2[0].text], [1, '2027-03-11', 'Other words.']); const none = cal(); none.holidays.splice(1, 1); assert.deepEqual(ids(bring(m, none, '2027-02-21').mail), []); assert.deepEqual(ids(bring(m, none, '2027-03-12').mail), ['eid-2027'], 'nobody loses a letter he has seen');
});

test('the chest of every fourth week keeps away from a holiday\'s', () => {
  const c = cal({ delivery: { from: '2027-01-18', every: 28, days: 10, gifts: { royal: 1 }, letters: [say('One'), say('Two')] } }), l = lettersOf(c, '2027-01-01', '2027-05-01').letters.filter(x => x.id.startsWith('delivery')); assert.deepEqual(l.map(x => [x.from, x.title]), [['2027-01-18', 'One'], ['2027-02-15', 'Two'], ['2027-04-12', 'Two']], 'the one of 15 March lies within five days of Eid');
});

test('a guest: the window that runs, then the next one five weeks before it; without a line in the calendar nothing changes', () => {
  const c = cal({ events: [{ id: 'sahur', dates: [{ from: '2026-12-17', until: '2027-01-06' }], from: '2027-02-26', every: 56, days: 14 }] }), ev = day => bring(mail(), c, day).mail.events; assert.deepEqual(ev('2026-12-27'), [{ id: 'sahur', from: '2026-12-17', until: '2027-01-06' }]); assert.deepEqual(ev('2027-01-10'), []); assert.deepEqual(ev('2027-01-25'), [{ id: 'sahur', from: '2027-02-26', until: '2027-03-11' }]); assert.deepEqual(ev('2027-04-01'), [{ id: 'sahur', from: '2027-04-23', until: '2027-05-06' }]);
  assert.deepEqual(bring(mail(), cal(), '2027-04-01').mail.events, mail().events); assert.equal(eventsOf(c, '2027-06-20').length, 4);
});

test('nothing the game would not take is ever written', () => {
  const broken = f => { const c = cal(); f(c.holidays[0]); return () => bring(mail(), c, '2026-12-27'); }; assert.throws(broken(h => { h.title = 'x'.repeat(41); }), /its title/); assert.throws(broken(h => { h.text = 'x'.repeat(281); }), /its words/); assert.throws(broken(h => { h.own = { de: say() }; }), /its words in de/); assert.throws(broken(h => { h.own = { es: say('x'.repeat(54)) }; }), /its words in es/);
  assert.equal(bring(mail(), (() => { const c = cal(); c.holidays[0].gifts = { embers: 99999, crown: 4 }; return c; })(), '2026-12-27').mail.letters2[0].gifts.embers, 300, 'a gift is held to the game\'s own limit'); assert.throws(() => bring({}, cal(), '2026-12-27'), /no letters/);
  assert.throws(() => bring(mail(Array.from({ length: 30 }, (_, i) => ({ id: 'l' + i, title: 'x', text: 'y' }))), cal(), '2026-12-27'), /31 letters/); assert.throws(() => bring(mail([{ id: 'grand-launch', title: 'x', text: 'y' }]), cal(), '2026-12-27'), /two letters/); assert.equal(faultOf({ id: 'a', title: 'x', text: 'y', from: '2027-02-30', until: '2027-03-01', gifts: {} }), 'its days');
});

test('the next twelve months are told, with the holidays that still need a day', () => {
  const { planned, needs } = bring(mail(), cal(), '2027-01-02'); assert.deepEqual(planned.map(p => p.id), ['new-year-2027', 'eid-2027', 'diwali-2027', 'new-year-2028']); assert.deepEqual(needs, []); assert.deepEqual(bring(mail(), cal(), '2028-01-02').needs, ['diwali 2028']);
});

test('the calendar and the letters that are on the site now', () => {
  const read = n => JSON.parse(readFileSync(new URL(`../emberheart/${n}`, import.meta.url), 'utf8')), today = new Date().toISOString().slice(0, 10), { mail: m } = bring(read('mail.json'), read('calendar.json'), today); for (const l of m.letters2.filter(x => x.auto)) assert.equal(faultOf(l), '');
  for (let i = 0, day = today, now = read('mail.json'); i < 400; i++, day = plus(day, 1)) now = bring(now, read('calendar.json'), day).mail; assert(RULES.list === 30);
});
