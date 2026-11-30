/**
 * "The Feasts of the Bible" (#/explore/feasts): its calendar arithmetic
 * (js/views/explore/feast-calendar.js) and its hand-written content
 * (data/study/explore/feasts.json). Every reference must exist (verse counts
 * from data/kjv.json), every numbered point must sit on its picture, every
 * picture must be in img/feasts/, and every commentary link must lead to a
 * chapter the site has. Run `node tools/build-study.mjs` after editing the
 * content and `node tools/build-offline.mjs` after changing a picture.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseRef } from '../js/research/refs.js';
import { VIEWS } from '../js/views/explore.js';
import { currentFeastYear, feastYear, formatSpan, isLeapYear, isoDate } from '../js/views/explore/feast-calendar.js';
import { feastOf, outsideHref } from '../js/views/explore/feasts.js';
import { plateSize } from '../js/views/explore/revelation-animals.js';
import { workHref } from '../js/views/templates/rich-html.js';
import en from '../js/locales/en.js';
import ru from '../js/locales/ru.js';

const root = new URL('../', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const page = readJson('data/study/explore/feasts.json');
const kjv = readJson('data/kjv.json');
const commentary = readJson('data/commentary/index.json');
const lengths = new Map(kjv.books.map((book) => [book.id, book.chapters.map((verses) => verses.length)]));
const versesIn = (book, chapter) => lengths.get(book)?.[chapter - 1] ?? 0;

/** Every string of the content, with where it is. */
function strings(value, path = 'page', out = []) {
  if (typeof value === 'string') out.push([path, value]);
  else if (Array.isArray(value)) value.forEach((item, i) => strings(item, `${path}[${i}]`, out));
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) strings(item, `${path}.${key}`, out);
  return out;
}

test('the page is registered and listed', () => {
  assert.equal(typeof VIEWS.feasts, 'function');
  const entry = readJson('data/study/explore.json').pages.find((item) => item.id === 'feasts');
  assert.equal(entry.file, 'explore/feasts.json');
  assert.equal(page.id, 'feasts');
});

test('fifteen feasts, each complete', () => {
  assert.equal(page.feasts.length, 15);
  assert.equal(new Set(page.feasts.map((feast) => feast.id)).size, 15);
  for (const feast of page.feasts) {
    for (const key of ['title', 'short', 'chapter', 'name', 'when', 'where', 'summary', 'picture']) assert.ok(feast[key]?.en?.trim(), `${feast.id}.${key}`);
    assert.ok(feast.level in page.levels, `${feast.id}: level`);
    assert.ok(feast.kind in page.kinds, `${feast.id}: kind`);
    assert.equal(feast.columns.length, 2, `${feast.id}: two Bible columns`);
    assert.ok(feast.white.length >= 1, `${feast.id}: Ellen White's column`);
    assert.ok(parseRef(feast.verse), `${feast.id}: key verse`);
  }
  assert.equal(feastOf(page, 'purim').id, 'purim');
  assert.equal(feastOf(page, 'nothing').id, 'sabbath');
});

test('every numbered point sits on its picture, and every picture exists', () => {
  for (const feast of page.feasts) {
    const { width, height } = plateSize(feast);
    assert.ok(feast.parts.length >= 5, feast.id);
    for (const [i, part] of feast.parts.entries()) {
      const [x, y] = part.at;
      assert.ok(x >= 12 && x <= width - 12 && y >= 12 && y <= height - 12, `${feast.id} point ${i + 1} is off the picture`);
      assert.ok(part.title.en && part.refs.en && part.text.en, `${feast.id} point ${i + 1}`);
    }
    // No two points on top of each other.
    for (const [i, a] of feast.parts.entries()) for (const b of feast.parts.slice(i + 1)) assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) >= 24, `${feast.id}: two points overlap`);
    for (const file of [feast.image.src, feast.image.thumb]) assert.ok(existsSync(new URL(file, root)), `${file} is missing`);
  }
  assert.ok(existsSync(new URL(page.banner.src, root)));
});

test('every verse link exists and every tag is one the page renders', () => {
  const ALLOWED = /^<\/?(b|i|cite)>$|^<\/(a|span)>$|^<a data-ref="[1-3]?[A-Z]{2,3} \d+:\d+(-(\d+:)?\d+)?">$|^<span class="cite-ref">$|^<a class="cite-ref" data-work="[a-z0-9-]+" data-part="\d+">$/;
  const problems = [];
  for (const [path, text] of strings(page)) {
    if (/\.(src|thumb|href|id|verse|kind|level)$/.test(path)) continue;
    for (const tag of text.match(/<[^>]+>/g) ?? []) if (!ALLOWED.test(tag)) problems.push(`${path}: tag ${tag} isn't allowed`);
    for (const [, text2] of text.matchAll(/data-ref="([^"]+)"/g)) {
      const ref = parseRef(text2);
      if (!ref) problems.push(`${path}: can't read ${text2}`);
      else if (ref.verse > versesIn(ref.book, ref.chapter) || (ref.endVerse ?? 0) > versesIn(ref.book, ref.endChapter ?? ref.chapter)) problems.push(`${path}: ${text2} doesn't exist`);
    }
    for (const [, work, part] of text.matchAll(/data-work="([^"]+)" data-part="([^"]+)"/g)) {
      const book = commentary.works.find((entry) => entry.id === work);
      if (!book || !workHref(work, part) || Number(part) > book.parts) problems.push(`${path}: the site has no ${work} ${part}`);
    }
  }
  assert.deepEqual(problems, []);
  for (const feast of page.feasts) assert.ok(parseRef(feast.verse).verse <= versesIn(parseRef(feast.verse).book, parseRef(feast.verse).chapter), feast.id);
});

test('every text has Russian, with the same markup as the English', () => {
  const CYRILLIC = /[А-Яа-яЁё]/;
  const tags = (html) => (html.match(/<[^>]+>/g) ?? []).join('');
  const problems = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) value.forEach((item, i) => walk(item, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      if (typeof value.en === 'string') {
        // A string of references or figures alone may be the same in both languages.
        if (typeof value.ru !== 'string' || !(CYRILLIC.test(value.ru) || !/[A-Za-z]{3}/.test(value.en.replace(/<[^>]+>/g, '')))) problems.push(`${path}.ru is missing or not in Russian`);
        else if (tags(value.ru) !== tags(value.en)) problems.push(`${path}: English and Russian markup differ`);
      } else for (const [key, item] of Object.entries(value)) walk(item, `${path}.${key}`);
    }
  };
  walk(page, 'page');
  assert.deepEqual(problems, []);
});

test('the calendar, the table and the sources point at real feasts and safe addresses', () => {
  const ids = new Set(page.feasts.map((feast) => feast.id));
  assert.equal(page.calendar.months.length, 12);
  for (const month of page.calendar.months) for (const entry of month.feasts) assert.ok(ids.has(entry.id), `month ${month.n}: ${entry.id}`);
  for (const row of page.key.rows) assert.ok(ids.has(row.id), row.id);
  for (const group of page.sources.groups) for (const link of group.links ?? []) assert.ok(outsideHref(link.href), link.href);
  assert.equal(outsideHref('javascript:alert(1)'), null);
  assert.equal(outsideHref('http://example.com'), null);
  // Every book of Ellen White's that is cited is explained under Sources.
  const explained = new Set(page.sources.groups.flatMap((group) => group.items ?? []).flatMap((item) => [...item.en.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => m[1])));
  const cited = new Set(page.feasts.flatMap((feast) => feast.white).flatMap((p) => [...p.en.matchAll(/cite-ref"[^>]*>(101 Questions|[A-Z0-9]+)[ ,]/g)].map((m) => m[1])));
  for (const abbr of cited) assert.ok(explained.has(abbr), `${abbr} is not explained under Sources`);
});

test('the date finder matches published dates', () => {
  const dates = (year) => Object.fromEntries(feastYear(year).rows.map((row) => [row.name, [isoDate(row.from), isoDate(row.to)]]));
  // Evenings before are not counted: each is the first full day. Checked against hebcal.com.
  const y2026 = dates(2026);
  assert.deepEqual(y2026.passover, ['2026-04-01', '2026-04-01']); // 14 Nisan; the first day of the feast is 2 April
  assert.deepEqual(y2026.unleavened, ['2026-04-02', '2026-04-08']);
  assert.deepEqual(y2026.weeks, ['2026-05-22', '2026-05-22']);
  assert.deepEqual(y2026.trumpets, ['2026-09-12', '2026-09-12']);
  assert.deepEqual(y2026.atonement, ['2026-09-21', '2026-09-21']);
  assert.deepEqual(y2026.tabernacles, ['2026-09-26', '2026-10-02']);
  assert.deepEqual(y2026.eighth, ['2026-10-03', '2026-10-03']);
  assert.deepEqual(y2026.dedication, ['2026-12-05', '2026-12-12']);
  assert.deepEqual(y2026.purim, ['2027-03-23', '2027-03-24']);
  const y2027 = dates(2027);
  assert.deepEqual(y2027.unleavened, ['2027-04-22', '2027-04-28']);
  assert.deepEqual(y2027.trumpets, ['2027-10-02', '2027-10-02']);
  assert.deepEqual(y2027.atonement, ['2027-10-11', '2027-10-11']);
  assert.deepEqual(y2027.dedication, ['2027-12-25', '2028-01-01']);
  // A fast that lands on the Sabbath is kept on Sunday, so none is ever shown on a Saturday.
  for (const year of [2024, 2025, 2026, 2027, 2028, 2029, 2030]) for (const row of feastYear(year).rows.filter((r) => r.name.startsWith('fast'))) assert.notEqual(new Date(row.from * 864e5).getUTCDay(), 6, `${year} ${row.name}`);
  assert.equal(feastYear(2026).moons.length, 13); // 5787 has a thirteenth month
  assert.equal(isLeapYear(5787), true);
  assert.equal(isLeapYear(5786), false);
  assert.equal(currentFeastYear(new Date(2026, 10, 30)), 2026);
  assert.equal(currentFeastYear(new Date(2027, 1, 1)), 2026);
  assert.equal(currentFeastYear(new Date(2027, 2, 25)), 2027);
  assert.match(formatSpan(feastYear(2026).rows[0].from, feastYear(2026).rows[0].from, 'en-US'), /Apr 1, 2026/);
});

test('the labels exist in English and Russian', () => {
  const keys = Object.keys(en.strings ?? en).filter((key) => key.startsWith('feasts.'));
  assert.ok(keys.length > 50);
  for (const row of feastYear(2026).rows) assert.ok(keys.includes(`feasts.jewishMonth.${row.jewishDate.match(/[A-Z][a-z]+(?: II)?$/)[0]}`), row.jewishDate);
  for (const row of feastYear(2026).rows) for (const prefix of ['feasts.name.', 'feasts.date.']) assert.ok(keys.includes(prefix + row.name), prefix + row.name);
  const russian = ru.strings ?? ru;
  for (const key of keys) assert.match(russian[key] ?? '', /[А-Яа-яЁё]/, key);
});
