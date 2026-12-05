/**
 * "The Life of Jesus" (#/explore/life-of-jesus): its arithmetic
 * (js/views/explore/life-of-jesus.js) and its hand-written content
 * (data/study/explore/life-of-jesus.json). Every story must be complete and
 * stand in its part of His life; every reference must exist; every citation
 * of Ellen G. White must name a page her book has; every place must be in
 * the gazetteer or carry its own coordinates; the table of events must run
 * in order and point at real stories and places; the four lists of the
 * Twelve must be in the order of the King James text; and everything must be
 * in Russian too. Run `node tools/build-study.mjs` after editing the content
 * and `node tools/build-offline.mjs` after adding a picture.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { findEgwCitations } from '../js/research/egw.js';
import { parseRef } from '../js/research/refs.js';
import { VIEWS } from '../js/views/explore.js';
import { outsideHref } from '../js/views/explore/feasts.js';
import { apostleOf, frameOf, MAX_ZOOM, placesOf, refsByGospel, shortRef, storiesOf, storyOf } from '../js/views/explore/life-of-jesus.js';
import { plateSize } from '../js/views/explore/revelation-animals.js';
import en from '../js/locales/en.js';
import ru from '../js/locales/ru.js';

const root = new URL('../', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const page = readJson('data/study/explore/life-of-jesus.json');
const kjv = readJson('data/kjv.json');
const commentary = readJson('data/commentary/index.json');
const gazetteer = readJson('data/geo/places.json').places;
const basemap = readJson('data/geo/basemap.json');
const lengths = new Map(kjv.books.map((book) => [book.id, book.chapters.map((verses) => verses.length)]));
const versesIn = (book, chapter) => lengths.get(book)?.[chapter - 1] ?? 0;
const periods = page.periods.map((period) => period.id);
const places = new Map(page.map.places.map((place) => [place.id, place]));
const stories = new Map(page.plates.map((plate) => [plate.id, plate]));

/** The words of a passage of the King James text, as one string. */
function passage(text) {
  const ref = parseRef(text);
  const verses = kjv.books.find((book) => book.id === ref.book).chapters[ref.chapter - 1].slice(ref.verse - 1, ref.endVerse);
  return verses.map((verse) => (typeof verse === 'string' ? verse : JSON.stringify(verse)).replace(/<[^>]+>/g, '')).join(' ');
}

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

test('the page is registered and listed, and asks for the detailed basemap', () => {
  assert.equal(typeof VIEWS['life-of-jesus'], 'function');
  const entry = readJson('data/study/explore.json').pages.find((item) => item.id === 'life-of-jesus');
  assert.equal(entry.file, 'explore/life-of-jesus.json');
  assert.equal(entry.basemap, 'detail');
  assert.equal(page.id, 'life-of-jesus');
  assert.deepEqual(entry.books, ['MAT', 'MRK', 'LUK', 'JHN']);
  // A chapter links to one study only: none of this page's chapters is already another's.
  const others = readJson('data/study/explore.json').pages.filter((item) => item.id !== 'life-of-jesus').flatMap((item) => item.chapters);
  assert.deepEqual(entry.chapters.filter((chapter) => others.includes(chapter)), []);
});

test('eight parts of His life, and every story stands in one, in order', () => {
  assert.equal(periods.length, 8);
  assert.equal(new Set(periods).size, 8);
  for (const period of page.periods) for (const key of ['title', 'short', 'date', 'text']) assert.ok(period[key]?.en?.trim(), `${period.id}.${key}`);
  const order = page.plates.map((plate) => periods.indexOf(plate.period));
  assert.ok(order.every((n) => n >= 0), 'every story has a part');
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the stories run in the order of the parts');
  for (const period of periods) assert.ok(storiesOf(page, period).length >= 3, `${period} has stories`);
  assert.equal(storiesOf(page).length, page.plates.length);
  assert.equal(storiesOf(page, 'birth')[0].id, 'nativity');
  assert.equal(page.plates.at(-1).id, 'ascension');
});

test('forty-seven stories, each complete', () => {
  assert.equal(page.plates.length, 47);
  assert.equal(stories.size, 47);
  for (const plate of page.plates) {
    for (const key of ['title', 'short', 'chapter', 'summary', 'where', 'picture']) assert.ok(plate[key]?.en?.trim(), `${plate.id}.${key}`);
    assert.ok(plate.level in page.levels, `${plate.id}: level`);
    assert.ok(plate.prompt.length > 120, `${plate.id}: image prompt`);
    assert.ok(!/halo|caption|\btext\b/i.test(plate.prompt), `${plate.id}: the prompt asks for nothing the style line forbids`);
    assert.equal(plate.columns.length, page.columnTitles.length, `${plate.id}: two Bible columns`);
    assert.ok(plate.white.length >= 1 && /class="cite-ref"/.test(plate.white[0].en), `${plate.id}: Ellen White's column cites a page`);
    assert.ok(refExists(plate.verse), `${plate.id}: key verse`);
    assert.ok(plate.parts.length >= 3 && plate.parts.length <= 4, `${plate.id}: numbered points`);
    for (const id of plate.places) assert.ok(places.has(id), `${plate.id}: place ${id} is on the map`);
  }
  assert.ok(page.promptStyle.includes('16:10') && /No text/.test(page.promptStyle));
  assert.ok(page.banner.prompt.length > 200 && page.banner.alt.en.trim() && page.banner.alt.ru.trim());
  assert.equal(storyOf(page, 'calvary').id, 'calvary');
  assert.equal(storyOf(page, 'nothing').id, 'nativity');
});

test('a story with a picture has the file and a place for every numbered point', () => {
  for (const plate of page.plates) {
    if (!plate.image) continue; // its slot shows the prompt instead
    assert.ok(existsSync(new URL(plate.image.src, root)), `${plate.id}: ${plate.image.src}`);
    if (plate.image.thumb) assert.ok(existsSync(new URL(plate.image.thumb, root)), `${plate.id}: ${plate.image.thumb}`);
    const { width, height } = plateSize(plate);
    for (const part of plate.parts) assert.ok(part.at && part.at[0] > 0 && part.at[0] < width && part.at[1] > 0 && part.at[1] < height, `${plate.id}: a point is off its picture`);
  }
  if (page.banner.src) assert.ok(existsSync(new URL(page.banner.src, root)), page.banner.src);
  for (const person of page.apostles.people) if (person.image) assert.ok(existsSync(new URL(person.image.src, root)), `${person.id}: ${person.image.src}`);
});

test('the markup is the allowed subset, every reference exists, and every citation names a page the book has', () => {
  const ALLOWED = /^<\/?(b|i)>$|^<\/(a|span)>$|^<a data-ref="[1-3]?[A-Z]{2,3} \d+:\d+(-(\d+:)?\d+)?">$|^<span class="cite-ref">$/;
  // The printed pages of the books this site carries; Christ's Object Lessons is read in EGW Writings.
  const pagesOf = (id) => {
    const parts = commentary.works.find((work) => work.id === id).parts;
    return [parts[0].pages[0], parts.at(-1).pages[1]];
  };
  const range = { DA: pagesOf('desire-of-ages'), AA: pagesOf('acts-of-the-apostles'), COL: [17, 421] };
  const problems = [];
  let cites = 0;
  for (const [path, text] of strings(page)) {
    if (/\.(prompt|promptStyle|href|id|verse|ref|period|plate|place|level|city)$|\.(refs|stops|places|order|names)\[\d+\]$/.test(path)) continue;
    for (const [tag] of text.matchAll(/<[^>]*>/g)) if (!ALLOWED.test(tag)) problems.push(`${path}: ${tag}`);
    for (const [, ref] of text.matchAll(/data-ref="([^"]+)"/g)) if (!refExists(ref)) problems.push(`${path}: ${ref} doesn't exist`);
    for (const [, label] of text.matchAll(/<span class="cite-ref">([^<]*)<\/span>/g)) {
      const found = findEgwCitations(label, { labels: true });
      if (!found.length || found[0].index !== 0) problems.push(`${path}: “${label}” is not a citation`);
      for (const cite of found) {
        cites += 1;
        const [first, last] = range[cite.abbr] ?? [1, 0];
        if (cite.page < first || (cite.endPage ?? cite.page) > last) problems.push(`${path}: ${cite.abbr} has no page ${cite.page}`);
      }
    }
  }
  assert.deepEqual(problems, []);
  assert.ok(cites > 300, 'the citations were read');
});

test('everything is in Russian too, with the same links', () => {
  const CYRILLIC = /[А-Яа-яЁё]/;
  const tags = (text) => (text.match(/<[^>]*>/g) ?? []).map((tag) => tag.replace(/>.*/, '>')).join('');
  const cited = (text) => [...text.matchAll(/<span class="cite-ref">([^<]*)<\/span>/g)].map((match) => match[1]).join('|');
  const problems = [];
  (function walk(value, path) {
    if (Array.isArray(value)) value.forEach((item, i) => walk(item, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      if (typeof value.en === 'string') {
        if (!value.en && !value.ru) return; // nothing to say in either language (Judas has no later tradition)
        if (typeof value.ru !== 'string' || !(CYRILLIC.test(value.ru) || !/[A-Za-z]{3}/.test(value.en.replace(/<[^>]+>/g, '')))) problems.push(`${path}.ru is missing or not in Russian`);
        else if (tags(value.ru) !== tags(value.en)) problems.push(`${path}: English and Russian markup differ`);
        else if (cited(value.ru) !== cited(value.en)) problems.push(`${path}: English and Russian cite different pages`);
      } else for (const [key, item] of Object.entries(value)) walk(item, `${path}.${key}`);
    }
  })(page, 'page');
  assert.deepEqual(problems, []);
  const keys = Object.keys(en.strings).filter((key) => key.startsWith('life.'));
  assert.ok(keys.length >= 25);
  for (const key of keys) assert.ok(ru.strings[key], `${key} has no Russian`);
});

test('the map: every place is in the gazetteer or has its own coordinates, and a Russian name', () => {
  assert.ok(page.map.places.length >= 35);
  assert.equal(places.size, page.map.places.length, 'ids are unique');
  const [west, south, east, north] = basemap.bounds;
  for (const place of page.map.places) {
    const at = place.own ?? gazetteer[place.id];
    assert.ok(at, `place ${place.id}`);
    assert.equal(Boolean(place.own), place.id.startsWith('x-'), `${place.id}: the page's own places are the x- ones`);
    assert.ok(at.lon > west && at.lon < east && at.lat > south && at.lat < north, `${place.id} is on the basemap`);
    assert.ok(place.ru || at.ru, `${at.name} has a Russian name`);
    assert.ok(place.note.en.trim() && place.note.ru.trim(), `${at.name}: note`);
    assert.ok(place.refs.length > 0, `${at.name}: references`);
    for (const ref of place.refs) assert.ok(refExists(ref), `${at.name}: ${ref}`);
  }
  // The places inside Jerusalem are the close-up ones, and all lie inside the close-up frame.
  const [w, s, e, n] = page.map.jerusalem;
  for (const place of page.map.places.filter((entry) => entry.local)) {
    const at = place.own ?? gazetteer[place.id];
    assert.ok(at.lon > w && at.lon < e && at.lat > s && at.lat < n, `${place.id} is inside the close-up frame`);
  }
  assert.ok(places.has(page.map.city) && !places.get(page.map.city).local);
  assert.ok(MAX_ZOOM >= (page.map.bounds[2] - page.map.bounds[0]) / (e - w), 'the map can zoom in until the close-up frame is as wide as the whole map was');
});

test('the map: one road for each part of His life, between places of the page', () => {
  assert.deepEqual(page.map.journeys.map((journey) => journey.id), periods);
  for (const journey of page.map.journeys) {
    assert.ok(journey.stops.length >= 5, journey.id);
    for (const id of journey.stops) assert.ok(places.has(id), `${journey.id}: stop ${id}`);
    assert.ok(refExists(journey.ref), `${journey.id}: ${journey.ref}`);
  }
  const names = (id) => page.map.journeys.find((journey) => journey.id === id).stops.map((stop) => (places.get(stop).own ?? gazetteer[stop]).name);
  assert.deepEqual([names('birth')[0], names('birth')[1], names('birth').at(-2), names('birth').at(-1)], ['Nazareth', 'Bethlehem', 'Egypt', 'Nazareth']);
  assert.equal(names('beginning')[0], 'Nazareth');
  assert.equal(names('passion').at(-1), 'Golgotha');
  assert.equal(names('risen').at(-1), 'Bethany');
});

test('which places the map shows: the whole life, one part, the last week', () => {
  const whole = placesOf(page);
  assert.ok(whole.length >= 24);
  assert.ok(whole.every((id) => !places.get(id).local), 'the whole life leaves the close-up places to the close-up');
  assert.ok(whole.includes(page.map.city));
  // A part: its road, and wherever its stories and events happened.
  const north = placesOf(page, 'north').map((id) => gazetteer[id].name);
  for (const name of ['Tyre', 'Sidon', 'Decapolis', 'Caesarea Philippi', 'Mount Hermon']) assert.ok(north.includes(name), name);
  assert.ok(!north.includes('Bethlehem'));
  // The last week is walked inside Jerusalem: only close-up places, and not the city's own marker.
  const last = placesOf(page, 'passion');
  assert.ok(last.length >= 8 && last.every((id) => places.get(id).local));
  assert.ok(!last.includes(page.map.city));
  // Elsewhere a close-up place is shown only if the road stops at it.
  assert.ok(placesOf(page, 'judea').every((id) => !places.get(id).local));
  assert.deepEqual(placesOf(page, 'nowhere'), []);
});

test('the frame around a road', () => {
  const [west, south, east, north] = frameOf([{ lon: 35, lat: 32 }, { lon: 36, lat: 33 }]);
  assert.ok(west < 35 && south < 32 && east > 36 && north > 33);
  assert.ok(Math.abs(35 - west - 0.18) < 1e-9, 'a margin in proportion to the spread');
  // Places a few hundred metres apart still get a frame with some room in it.
  const tight = frameOf([{ lon: 35.2342, lat: 31.7767 }, { lon: 35.2343, lat: 31.7768 }]);
  assert.ok(tight[2] - tight[0] >= 0.008);
});

test('everything in order: the table of events', () => {
  const { rows } = page.harmony;
  assert.ok(rows.length >= 110);
  const order = rows.map((row) => periods.indexOf(row.period));
  assert.ok(order.every((n) => n >= 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the events run in the order of the parts');
  const starts = new Set(commentary.works.find((work) => work.id === 'desire-of-ages').parts.map((part) => part.pages[0]));
  for (const row of rows) {
    const name = row.title.en;
    assert.ok(name.trim() && row.title.ru.trim(), 'title');
    assert.ok(row.refs.length > 0, `${name}: references`);
    for (const ref of row.refs) assert.ok(refExists(ref), `${name}: ${ref}`);
    if (row.place) assert.ok(places.has(row.place), `${name}: place ${row.place}`);
    if (row.plate) {
      assert.ok(stories.has(row.plate), `${name}: story ${row.plate}`);
      assert.equal(stories.get(row.plate).period, row.period, `${name}: its story is in the same part`);
    }
    for (const n of row.white ?? []) assert.ok(starts.has(n), `${name}: DA ${n} opens a chapter`);
  }
  // Every story is reached from the table, and the stories come in the table's order.
  const linked = rows.filter((row) => row.plate).map((row) => row.plate);
  assert.deepEqual([...new Set(linked)], page.plates.map((plate) => plate.id));
  // The one miracle in all four Gospels.
  const fed = refsByGospel(rows.find((row) => row.title.en === 'Five thousand fed').refs);
  assert.deepEqual([fed.MAT.length, fed.MRK.length, fed.LUK.length, fed.JHN.length, fed.other.length], [1, 1, 1, 1, 0]);
  assert.deepEqual(refsByGospel(['ACT 1:1-12', 'LUK 24:50-53']), { MAT: [], MRK: [], LUK: ['LUK 24:50-53'], JHN: [], other: ['ACT 1:1-12'] });
  assert.equal(shortRef('MRK 2:23-3:6'), '2:23–3:6');
  assert.equal(shortRef('1CO 15:6'), '15:6');
});

test('the Twelve: twelve cards, and four lists in the order of the King James text', () => {
  const { people, lists } = page.apostles;
  const ids = people.map((person) => person.id);
  assert.equal(people.length, 12);
  assert.equal(new Set(ids).size, 12);
  for (const person of people) {
    for (const key of ['name', 'also', 'summary', 'later', 'white', 'picture']) assert.ok(person[key]?.en?.trim(), `${person.id}.${key}`);
    assert.ok(person.level in page.levels, `${person.id}: level`);
    assert.equal(person.facts.length, 3, `${person.id}: three things the Gospels say`);
    assert.ok(person.prompt.length > 80, `${person.id}: portrait prompt`);
    // No page is cited where nothing was found.
    assert.equal(/cite-ref/.test(person.white.en), person.level !== 'none', `${person.id}: citation and level agree`);
  }
  assert.deepEqual(lists.map((list) => list.ref), ['MAT 10:2-4', 'MRK 3:16-19', 'LUK 6:14-16', 'ACT 1:13']);
  for (const list of lists) {
    assert.equal(list.order.length, list.names.length, list.ref);
    for (const id of list.order) assert.ok(ids.includes(id), `${list.ref}: ${id}`);
    assert.equal(new Set(list.order).size, list.order.length, `${list.ref}: no one twice`);
    // The names stand in the passage in this order.
    const text = passage(list.ref);
    let at = 0;
    for (const name of list.names) {
      const found = text.indexOf(name, at);
      assert.ok(found >= 0, `${list.ref}: ${name} after position ${at}`);
      at = found + name.length;
    }
    // Peter first; Philip heads the second four, James the son of Alphaeus the third.
    assert.deepEqual([list.order[0], list.order[4], list.order[8]], ['peter', 'philip', 'james-less'], list.ref);
  }
  assert.equal(lists[0].order.at(-1), 'judas');
  assert.ok(!lists[3].order.includes('judas'), 'Acts lists eleven');
  assert.equal(apostleOf(page, 'thomas').name.en, 'Thomas');
  assert.equal(apostleOf(page, 'nobody').id, 'peter');
});

test('outside the Bible: each witness says, shows and links; addresses are https and stand only where links are', () => {
  const items = page.evidence.groups.flatMap((group) => group.items);
  assert.ok(items.length >= 12);
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  for (const item of items) {
    for (const key of ['title', 'when', 'says', 'shows']) assert.ok(item[key].en.trim() && item[key].ru.trim(), `${item.id}.${key}`);
    assert.equal(outsideHref(item.href), item.href, item.href);
    assert.ok(item.link.en.trim(), `${item.id}: link title`);
  }
  // The written witnesses each carry a caution: none is offered for more than it can bear.
  for (const group of page.evidence.groups.slice(0, 2)) for (const item of group.items) assert.ok(item.caution.en.trim(), `${item.id}: caution`);
  const links = page.sources.groups.flatMap((group) => group.links ?? []);
  assert.ok(links.length >= 10);
  for (const link of links) assert.equal(outsideHref(link.href), link.href, link.href);
  for (const [path, text] of strings(page)) if (!path.endsWith('.href')) assert.ok(!/https?:\/\//.test(text), `${path} has an address`);
});
