/**
 * The Book of Daniel (#/explore/daniel): its arithmetic
 * (js/views/explore/daniel.js) and its hand-written content
 * (data/study/explore/daniel.json). Every story must be complete, stand in
 * its chapter of the book and have its picture; every reference must exist;
 * every citation of Ellen G. White must name a page her book has; the
 * section on Babylon outside the Bible must say what each record is, what
 * it shows and where to be careful; and everything must be in Russian too.
 * The statue's own section is checked in tests/explore.test.js and
 * tests/study-content.test.js. Run `node tools/build-study.mjs` after
 * editing the content and `node tools/build-offline.mjs` after adding a
 * picture.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { findEgwCitations } from '../js/research/egw.js';
import { parseRef } from '../js/research/refs.js';
import { VIEWS } from '../js/views/explore.js';
import { pageState, storiesOf, storyOf } from '../js/views/explore/daniel.js';
import { outsideHref } from '../js/views/explore/feasts.js';
import { plateSize } from '../js/views/explore/revelation-animals.js';
import en from '../js/locales/en.js';
import ru from '../js/locales/ru.js';

const root = new URL('../', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const page = readJson('data/study/explore/daniel.json');
const kjv = readJson('data/kjv.json');
const commentary = readJson('data/commentary/index.json');
const lengths = new Map(kjv.books.map((book) => [book.id, book.chapters.map((verses) => verses.length)]));
const versesIn = (book, chapter) => lengths.get(book)?.[chapter - 1] ?? 0;
const groups = page.groups.map((group) => group.id);

/** Every string of the content, with where it is. */
function strings(value, path = 'page', out = []) {
  if (typeof value === 'string') out.push([path, value]);
  else if (Array.isArray(value)) value.forEach((item, i) => strings(item, `${path}[${i}]`, out));
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) strings(item, `${path}.${key}`, out);
  return out;
}

function refExists(text) {
  const ref = parseRef(text);
  return Boolean(ref) && ref.verse <= versesIn(ref.book, ref.chapter) && (ref.endVerse ?? 0) <= versesIn(ref.book, ref.endChapter ?? ref.chapter);
}

// The parts of the page this file answers for (the statue's own parts are checked elsewhere).
const NEW = ['title', 'eyebrow', 'summary', 'banner', 'intro', 'about', 'levels', 'columnTitles', 'groups', 'plates', 'statue', 'babylon'];
const added = Object.fromEntries(NEW.map((key) => [key, page[key]]));

test('the page is registered and listed under its new name, and the statue’s old address leads to it', () => {
  assert.equal(typeof VIEWS.daniel, 'function');
  assert.equal(VIEWS['daniel-statue'], undefined);
  const listing = readJson('data/study/explore.json').pages;
  const entry = listing.find((item) => item.id === 'daniel');
  assert.equal(entry.file, 'explore/daniel.json');
  assert.deepEqual(entry.was, ['daniel-statue']);
  assert.equal(entry.title.en, 'Book of Daniel');
  assert.equal(page.title.en, 'Book of Daniel');
  assert.equal(page.id, 'daniel');
  assert.deepEqual(entry.books, ['DAN']);
  // Every chapter of Daniel links to the page, and none of them to another study as well.
  assert.deepEqual(entry.chapters, Array.from({ length: 12 }, (_, i) => `DAN ${i + 1}`));
  const others = listing.filter((item) => item.id !== 'daniel').flatMap((item) => item.chapters);
  assert.deepEqual(entry.chapters.filter((chapter) => others.includes(chapter)), []);
  // No page is listed under an id that another page used to have.
  for (const item of listing) for (const old of item.was ?? []) assert.ok(!listing.some((other) => other.id === old), old);
});

test('ten chapter groups cover Daniel 1 to 12, and every story stands in one, in the book’s order', () => {
  assert.equal(groups.length, 10);
  assert.equal(new Set(groups).size, 10);
  for (const group of page.groups) for (const key of ['title', 'short', 'date', 'text']) assert.ok(group[key]?.en?.trim(), `${group.id}.${key}`);
  assert.deepEqual(page.groups.flatMap((group) => group.read), Array.from({ length: 12 }, (_, i) => `DAN ${i + 1}:1-${versesIn('DAN', i + 1)}`));
  const order = page.plates.map((plate) => groups.indexOf(plate.group));
  assert.ok(order.every((n) => n >= 0), 'every story has a chapter group');
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the stories run in the order of the book');
  for (const group of groups) assert.ok(storiesOf(page, group).length >= 2, `${group} has stories`);
  assert.equal(storiesOf(page).length, page.plates.length);
  // Within the book the key verses never go backwards by chapter.
  const chapters = page.plates.map((plate) => parseRef(plate.verse).chapter);
  assert.deepEqual(chapters, [...chapters].sort((a, b) => a - b));
  assert.equal(storiesOf(page, 'ch1')[0].id, 'captives');
  assert.equal(page.plates.at(-1).id, 'go-thy-way');
});

test('thirty-eight stories, each complete, each with its picture and a place for every numbered point', () => {
  assert.equal(page.plates.length, 38);
  assert.equal(new Set(page.plates.map((plate) => plate.id)).size, 38);
  for (const plate of page.plates) {
    for (const key of ['title', 'short', 'chapter', 'summary', 'where', 'picture']) assert.ok(plate[key]?.en?.trim(), `${plate.id}.${key}`);
    assert.ok(plate.level in page.levels, `${plate.id}: level`);
    assert.ok(plate.prompt.length > 120 && !plate.prompt.includes('Realistic, historically grounded'), `${plate.id}: the scene's prompt, without the shared style`);
    assert.equal(plate.columns.length, page.columnTitles.length, `${plate.id}: two Bible columns`);
    assert.ok(plate.white.length >= 1 && /class="cite-ref"/.test(plate.white[0].en), `${plate.id}: Ellen White's column cites a page`);
    assert.ok(refExists(plate.verse) && plate.verse.startsWith('DAN '), `${plate.id}: key verse`);
    assert.ok(plate.parts.length >= 4 && plate.parts.length <= 5, `${plate.id}: numbered points`);
    assert.ok(existsSync(new URL(plate.image.src, root)), `${plate.id}: ${plate.image.src}`);
    assert.ok(existsSync(new URL(plate.image.thumb, root)), `${plate.id}: ${plate.image.thumb}`);
    const { width, height } = plateSize(plate);
    assert.deepEqual([width, height], [640, 360], `${plate.id}: a 16:9 picture`);
    for (const part of plate.parts) {
      assert.ok(part.title.en.trim() && part.text.en.trim() && /data-ref=/.test(part.refs.en), `${plate.id}: a point has a title, a reference and a line`);
      assert.ok(part.at[0] > 12 && part.at[0] < width - 12 && part.at[1] > 12 && part.at[1] < height - 12, `${plate.id}: a point is off its picture`);
    }
  }
  assert.ok(page.promptStyle.includes('16:9') && /No text/.test(page.promptStyle));
  assert.ok(existsSync(new URL(page.banner.src, root)), page.banner.src);
  assert.ok(page.banner.prompt.length > 200 && page.banner.alt.en.trim() && page.banner.alt.ru.trim());
  assert.equal(storyOf(page, 'lions-den').id, 'lions-den');
  assert.equal(storyOf(page, 'nothing').id, 'captives');
});

test('the old statue picture is gone, and every picture of the page is one of the new ones', () => {
  assert.ok(!existsSync(new URL('img/daniel-statue/statue.webp', root)));
  for (const [path, text] of strings(page)) if (path.endsWith('.src') || path.endsWith('.thumb')) assert.match(text, /^img\/daniel\/[a-z0-9-]+\.webp$/, path);
});

test('pageState keeps a link short: the statue’s part and reading only when they are not the first', () => {
  assert.deepEqual(pageState(page, { story: 'statue', group: '', part: 'head', reading: 'traditional' }), { story: 'statue', chapter: '', part: '', reading: '' });
  assert.deepEqual(pageState(page, { story: 'stone', group: 'ch2', part: 'legs', reading: 'scholarly' }), { story: 'stone', chapter: 'ch2', part: 'legs', reading: 'scholarly' });
});

test('the markup is the allowed subset, every reference exists, and every citation names a page the book has', () => {
  const ALLOWED = /^<\/?(b|i)>$|^<\/(a|span)>$|^<a data-ref="[1-3]?[A-Z]{2,3} \d+:\d+(-(\d+:)?\d+)?">$|^<span class="cite-ref">$/;
  // The printed pages of the books this site carries; the others are read in EGW Writings.
  const pagesOf = (id) => {
    const parts = commentary.works.find((work) => work.id === id).parts;
    return [parts[0].pages[0], parts.at(-1).pages[1]];
  };
  const range = { PK: pagesOf('prophets-and-kings'), DA: pagesOf('desire-of-ages'), AA: pagesOf('acts-of-the-apostles'), GC: [17, 678], '9T': [11, 288], SL: [7, 96] };
  const problems = [];
  let cites = 0;
  for (const [path, text] of strings(added)) {
    if (/\.(prompt|href|id|verse|group|level|src|thumb)$|\.read\[\d+\]$/.test(path)) continue;
    for (const [tag] of text.matchAll(/<[^>]*>/g)) if (!ALLOWED.test(tag)) problems.push(`${path}: ${tag}`);
    for (const [, ref] of text.matchAll(/data-ref="([^"]+)"/g)) if (!refExists(ref)) problems.push(`${path}: ${ref} doesn't exist`);
    for (const [, label] of text.matchAll(/<span class="cite-ref">([^<]*)<\/span>/g)) {
      const found = findEgwCitations(label, { labels: true });
      if (found.length !== 1 || found[0].index !== 0 || found[0].length !== label.length) problems.push(`${path}: “${label}” is not one citation`);
      for (const cite of found) {
        cites += 1;
        const [first, last] = range[cite.abbr] ?? [1, 0];
        if (cite.page < first || (cite.endPage ?? cite.page) > last) problems.push(`${path}: ${cite.abbr} has no page ${cite.page}`);
      }
    }
  }
  assert.deepEqual(problems, []);
  assert.ok(cites > 200, 'the citations were read');
});

test('Ellen White’s chapters on Daniel 1–6 are cited from her chapters on them', () => {
  // Prophets and Kings chapters 39–44 follow Daniel 1–6; a story of those chapters cites its own chapter of her book.
  const parts = commentary.works.find((work) => work.id === 'prophets-and-kings').parts;
  for (let n = 1; n <= 6; n += 1) {
    const [first, last] = parts.find((part) => part.passages?.includes(`DAN ${n}`)).pages;
    for (const plate of storiesOf(page, `ch${n}`)) {
      const cited = [...plate.white[0].en.matchAll(/cite-ref">PK (\d+)/g)].map((match) => Number(match[1]));
      assert.ok(cited.some((p) => p >= first && p <= last), `${plate.id}: cites Prophets and Kings ${first}–${last}`);
    }
  }
});

test('everything new is in Russian too, with the same links and the same pages', () => {
  const CYRILLIC = /[А-Яа-яЁё]/;
  const tags = (text) => (text.match(/<[^>]*>/g) ?? []).map((tag) => tag.replace(/>.*/, '>')).join('');
  const cited = (text) => [...text.matchAll(/<span class="cite-ref">([^<]*)<\/span>/g)].map((match) => match[1]).join('|');
  const problems = [];
  (function walk(value, path) {
    if (Array.isArray(value)) value.forEach((item, i) => walk(item, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      if (typeof value.en === 'string') {
        if (typeof value.ru !== 'string' || !CYRILLIC.test(value.ru)) problems.push(`${path}.ru is missing or not in Russian`);
        else if (tags(value.ru) !== tags(value.en)) problems.push(`${path}: English and Russian markup differ`);
        else if (cited(value.ru) !== cited(value.en)) problems.push(`${path}: English and Russian cite different pages`);
      } else for (const [key, item] of Object.entries(value)) walk(item, `${path}.${key}`);
    }
  })(added, 'page');
  assert.deepEqual(problems, []);
  const keys = Object.keys(en.strings).filter((key) => key.startsWith('daniel.'));
  assert.ok(keys.length >= 15);
  for (const key of keys) assert.ok(ru.strings[key], `${key} has no Russian`);
});

test('Babylon outside the Bible: each record says what it is, what it shows and where to be careful', () => {
  const { babylon } = page;
  assert.ok(babylon.groups.length >= 4);
  const items = babylon.groups.flatMap((group) => group.items);
  assert.ok(items.length >= 12);
  assert.equal(new Set(items.map((item) => item.id)).size, items.length, 'ids are unique');
  for (const key of ['says', 'shows', 'caution']) assert.ok(babylon.labels[key].en.trim() && babylon.labels[key].ru.trim());
  for (const item of items) {
    for (const key of ['title', 'when', 'says', 'shows', 'caution']) assert.ok(item[key]?.en?.trim() && item[key]?.ru?.trim(), `${item.id}.${key}`);
    assert.ok(/data-ref=/.test(item.shows.en), `${item.id}: says which passage it bears on`);
    // A link out of the site is https, and has words to click.
    if (item.href) {
      assert.equal(outsideHref(item.href), item.href, `${item.id}: ${item.href}`);
      assert.ok(item.link.en.trim() && item.link.ru.trim(), `${item.id}: link text`);
    }
  }
  assert.ok(items.filter((item) => item.href).length >= 10);
  assert.ok(babylon.agree.length >= 3 && babylon.limits.length >= 2);
  // It does not repeat the records already under "What survives".
  const survives = new Set(page.evidence.items.map((item) => item.id));
  assert.deepEqual(items.filter((item) => survives.has(item.id)), []);
});
