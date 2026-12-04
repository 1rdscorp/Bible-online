/**
 * "The Lineage of Jesus" (#/explore/lineage): its tree geometry
 * (js/views/explore/lineage.js) and its hand-written content
 * (data/study/explore/lineage.json). The names on the tree must be the names
 * of Matthew 1 and Luke 3, in order, in the King James text and (for
 * Matthew) in the Synodal text; every reference must exist; every link to
 * the commentary library must lead to a chapter the site has; every place
 * must be in the gazetteer; and a plate that has a picture must have the
 * file and a position for each numbered point. Run
 * `node tools/build-study.mjs` after editing the content and
 * `node tools/build-offline.mjs` after adding a picture.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseRef } from '../js/research/refs.js';
import { VIEWS } from '../js/views/explore.js';
import { outsideHref } from '../js/views/explore/feasts.js';
import { boundsOf, linkPath, personOf, plateOf, TREE, treeLayout } from '../js/views/explore/lineage.js';
import { plateSize } from '../js/views/explore/revelation-animals.js';
import { workHref } from '../js/views/templates/rich-html.js';
import en from '../js/locales/en.js';
import ru from '../js/locales/ru.js';

const root = new URL('../', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const page = readJson('data/study/explore/lineage.json');
const kjv = readJson('data/kjv.json');
const rst = readJson('data/rst.json');
const commentary = readJson('data/commentary/index.json');
const gazetteer = readJson('data/geo/places.json').places;
const lengths = new Map(kjv.books.map((book) => [book.id, book.chapters.map((verses) => verses.length)]));
const versesIn = (book, chapter) => lengths.get(book)?.[chapter - 1] ?? 0;
const byId = new Map(page.people.map((person) => [person.id, person]));

/** The words of a passage of a translation, as one string. */
function passage(translation, bookId, chapter, from, to) {
  const verses = translation.books.find((book) => book.id === bookId).chapters[chapter - 1].slice(from - 1, to);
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

test('the page is registered and listed', () => {
  assert.equal(typeof VIEWS.lineage, 'function');
  const entry = readJson('data/study/explore.json').pages.find((item) => item.id === 'lineage');
  assert.equal(entry.file, 'explore/lineage.json');
  assert.equal(page.id, 'lineage');
  assert.ok(entry.chapters.includes('MAT 1') && entry.chapters.includes('LUK 3'));
});

test('the tree holds every name of Matthew 1, in order, as the King James text has them', () => {
  const text = passage(kjv, 'MAT', 1, 2, 16);
  const names = [...text.matchAll(/([A-Z][a-z]+)(?: the king)? begat/g)].map((match) => match[1]).concat('Joseph', 'Jesus');
  const line = page.people.filter((person) => person.matN).sort((a, b) => a.matN - b.matN);
  assert.equal(names.length, 41);
  assert.deepEqual(line.map((person) => person.matN), names.map((_, i) => i + 1));
  assert.deepEqual(line.map((person) => person.mat ?? person.name.en.split(' ')[0]), names);
  for (const person of line) assert.ok(person.line === 'b' || person.line === 'm', `${person.id} is on Matthew's line`);
});

test('the Russian names of Matthew’s line are those of the Synodal text, which also names Jehoiakim', () => {
  const text = passage(rst, 'MAT', 1, 2, 16);
  const names = [...text.matchAll(/([А-Я][а-я]+)(?: царь)? родил /g)].map((match) => match[1]);
  const line = page.people.filter((person) => person.matN && person.id !== 'joseph' && person.id !== 'jesus').sort((a, b) => a.matN - b.matN).map((person) => person.name.ru);
  line.splice(line.indexOf('Иосия') + 1, 0, byId.get('jehoiakim').name.ru);
  assert.deepEqual(line, names);
});

test('the tree holds every name of Luke 3, in order, back to Adam and to God', () => {
  const names = [...passage(kjv, 'LUK', 3, 23, 38).matchAll(/the son of ([A-Z][a-z]+)/g)].map((match) => match[1]);
  const line = page.people.filter((person) => (person.line === 'b' || person.line === 'k') && person.id !== 'jesus').sort((a, b) => b.row - a.row);
  assert.equal(names.length, 76);
  assert.deepEqual(line.map((person) => person.luk ?? person.name.en), names);
  // Luke counts by generations: a person's row is his number from Adam.
  assert.equal(byId.get('adam').row, 1);
  assert.equal(byId.get('david').row, 34);
  assert.equal(byId.get('jesus').row, 76);
});

test('everyone on the tree is connected to someone on it', () => {
  assert.equal(byId.size, page.people.length, 'ids are unique');
  for (const person of page.people) {
    assert.ok(person.name?.en?.trim() && person.name?.ru?.trim(), `${person.id}: name`);
    assert.ok(person.col in TREE.x, `${person.id}: column`);
    const links = [...(person.from ?? []), ...(person.legal ?? []), ...(person.spouseOf ? [person.spouseOf] : [])];
    for (const id of links) assert.ok(byId.has(id), `${person.id}: ${id} is not on the tree`);
    if (person.id !== 'god') assert.ok(links.length > 0, `${person.id} hangs loose`);
    for (const id of person.from ?? []) assert.ok(byId.get(id).row <= person.row, `${person.id} comes after ${id}`);
    for (const ref of person.refs ?? []) assert.ok(refExists(ref), `${person.id}: ${ref} doesn't exist`);
    if (person.plate) assert.ok(page.plates.some((plate) => plate.id === person.plate), `${person.id}: plate ${person.plate}`);
  }
  // The four kings Matthew passes over are drawn, but are on neither list.
  assert.deepEqual(page.people.filter((person) => person.kind === 'omitted').map((person) => person.id), ['ahaziah', 'joash', 'amaziah', 'jehoiakim']);
  // Jesus descends from Mary; Joseph is His father in law only.
  assert.deepEqual(byId.get('jesus').from, ['mary']);
  assert.deepEqual(byId.get('jesus').legal, ['joseph']);
  assert.equal(personOf(page, 'ruth').name.en, 'Ruth');
  assert.equal(personOf(page, 'nobody'), null);
});

test('the drawing: no two names overlap, and every line can be drawn', () => {
  const layout = treeLayout(page);
  const placed = [...layout.nodes.entries()];
  for (const [id, at] of placed) {
    assert.ok(at.x - TREE.node.width / 2 >= 0 && at.x + TREE.node.width / 2 <= TREE.width, `${id} is inside the drawing`);
    assert.ok(at.y > 0 && at.y < layout.height, `${id} is inside the drawing`);
  }
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const [a, b] = [placed[i][1], placed[j][1]];
      assert.ok(Math.abs(a.x - b.x) >= TREE.node.width || Math.abs(a.y - b.y) >= TREE.node.height, `${placed[i][0]} and ${placed[j][0]} overlap`);
    }
  }
  for (const link of layout.links) assert.match(linkPath(link, layout.nodes), /^M[\d.]+ [\d.]+[VH][\d.VH ]*$/, `${link.from} → ${link.to}`);
  assert.equal(layout.eras.length, page.eras.length);
  // The lists part at David and meet at Shealtiel and at Joseph.
  const into = (id) => layout.links.filter((link) => link.to === id && link.kind === 'descent').map((link) => link.line).sort();
  assert.deepEqual(into('solomon'), ['m']);
  assert.deepEqual(into('luke-35'), ['k']);
  assert.deepEqual(into('shealtiel'), ['k', 'm']);
  assert.deepEqual(into('joseph'), ['k', 'm']);
  assert.deepEqual(into('isaac'), ['b']);
});

test('sixteen plates, each complete', () => {
  assert.equal(page.plates.length, 16);
  assert.equal(new Set(page.plates.map((plate) => plate.id)).size, 16);
  for (const plate of page.plates) {
    for (const key of ['title', 'short', 'chapter', 'summary', 'where', 'picture']) assert.ok(plate[key]?.en?.trim(), `${plate.id}.${key}`);
    assert.ok(plate.level in page.levels, `${plate.id}: level`);
    assert.ok(plate.prompt.length > 80, `${plate.id}: image prompt`);
    assert.equal(plate.columns.length, page.columnTitles.length, `${plate.id}: two Bible columns`);
    assert.ok(plate.white.length >= 1, `${plate.id}: Ellen White's column`);
    assert.ok(refExists(plate.verse), `${plate.id}: key verse`);
    assert.ok(plate.parts.length >= 3, `${plate.id}: numbered points`);
    assert.ok(plate.people.length > 0 && plate.people.every((id) => byId.has(id)), `${plate.id}: people on the tree`);
  }
  assert.equal(plateOf(page, 'ruth').id, 'ruth');
  assert.equal(plateOf(page, 'nothing').id, 'adam-eve');
});

test('the picture at the top exists in both languages, at the same size', () => {
  const { banner } = page;
  assert.ok(existsSync(new URL(banner.src, root)), banner.src);
  assert.ok(existsSync(new URL(banner.srcRu, root)), banner.srcRu);
  assert.notEqual(banner.src, banner.srcRu);
  assert.ok(banner.width > 0 && banner.height > 0 && banner.alt.en.trim() && banner.alt.ru.trim());
});

test('a plate with a picture has the file and a place for every numbered point', () => {
  for (const plate of page.plates) {
    if (!plate.image) continue; // its slot shows the prompt instead
    assert.ok(existsSync(new URL(plate.image.src, root)), `${plate.id}: ${plate.image.src}`);
    if (plate.image.thumb) assert.ok(existsSync(new URL(plate.image.thumb, root)), `${plate.id}: ${plate.image.thumb}`);
    const { width, height } = plateSize(plate);
    for (const part of plate.parts) assert.ok(part.at && part.at[0] > 0 && part.at[0] < width && part.at[1] > 0 && part.at[1] < height, `${plate.id}: a point is off its picture`);
  }
});

test('the markup is the allowed subset, every reference exists, and every commentary link leads somewhere', () => {
  const ALLOWED = /^<\/?(b|i|cite)>$|^<\/(a|span)>$|^<a data-ref="[1-3]?[A-Z]{2,3} \d+:\d+(-(\d+:)?\d+)?">$|^<span class="cite-ref">$|^<a class="cite-ref" data-work="[a-z0-9-]+" data-part="\d+">$/;
  const works = new Map(commentary.works.map((work) => [work.id, new Set(work.parts.map((part) => String(part.id)))]));
  const problems = [];
  for (const [path, text] of strings(page)) {
    if (/\.(prompt|promptStyle|href|id|verse|ref|col|line|kind|plate|mat|luk|spouseOf|level)$|\.(from|legal|refs|stops|people)\[\d+\]$/.test(path)) continue;
    for (const [tag] of text.matchAll(/<[^>]*>/g)) if (!ALLOWED.test(tag)) problems.push(`${path}: ${tag}`);
    for (const [, ref] of text.matchAll(/data-ref="([^"]+)"/g)) if (!refExists(ref)) problems.push(`${path}: ${ref} doesn't exist`);
    for (const [, work, part] of text.matchAll(/data-work="([^"]+)" data-part="([^"]+)"/g)) {
      if (!workHref(work, part) || !works.get(work)?.has(part)) problems.push(`${path}: no chapter ${work}/${part}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('everything is in Russian too, with the same links', () => {
  const CYRILLIC = /[А-Яа-яЁё]/;
  const tags = (text) => (text.match(/<[^>]*>/g) ?? []).map((tag) => tag.replace(/>.*/, '>')).join('');
  const problems = [];
  (function walk(value, path) {
    if (Array.isArray(value)) value.forEach((item, i) => walk(item, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      if (typeof value.en === 'string') {
        if (typeof value.ru !== 'string' || !(CYRILLIC.test(value.ru) || !/[A-Za-z]{3}/.test(value.en.replace(/<[^>]+>/g, '')))) problems.push(`${path}.ru is missing or not in Russian`);
        else if (tags(value.ru) !== tags(value.en)) problems.push(`${path}: English and Russian markup differ`);
      } else for (const [key, item] of Object.entries(value)) walk(item, `${path}.${key}`);
    }
  })(page, 'page');
  assert.deepEqual(problems, []);
  const keys = Object.keys(en.strings).filter((key) => key.startsWith('lineage.'));
  assert.ok(keys.length > 40);
  for (const key of keys) assert.ok(ru.strings[key], `${key} has no Russian`);
});

test('the map: every place and every stop of a journey is in the gazetteer', () => {
  assert.ok(page.map.places.length >= 15);
  for (const place of page.map.places) {
    assert.ok(gazetteer[place.id], `place ${place.id}`);
    assert.ok(gazetteer[place.id].ru || place.ru, `${gazetteer[place.id].name} has a Russian name`);
    for (const ref of place.refs) assert.ok(refExists(ref), `${gazetteer[place.id].name}: ${ref}`);
  }
  assert.equal(page.map.journeys.length, 5);
  for (const journey of page.map.journeys) {
    assert.ok(journey.stops.length >= 2, journey.id);
    for (const id of journey.stops) assert.ok(gazetteer[id], `${journey.id}: stop ${id}`);
    assert.ok(refExists(journey.ref), `${journey.id}: ${journey.ref}`);
    const [west, south, east, north] = boundsOf(journey.stops.map((id) => gazetteer[id]));
    assert.ok(west < east && south < north, `${journey.id}: bounds`);
  }
  // Abraham's road begins at Ur and ends at Hebron; the last journey begins and ends at Nazareth.
  const names = (id) => page.map.journeys.find((journey) => journey.id === id).stops.map((stop) => gazetteer[stop].name);
  assert.equal(names('abraham')[0], 'Ur');
  assert.equal(names('abraham').at(-1), 'Hebron');
  assert.equal(names('nativity')[0], 'Nazareth');
  assert.equal(names('nativity').at(-1), 'Nazareth');
});

test('outside reading: only https addresses, and only under the sources', () => {
  const links = page.sources.groups.flatMap((group) => group.links ?? []);
  assert.ok(links.length >= 3);
  for (const link of links) assert.equal(outsideHref(link.href), link.href, link.href);
  for (const [path, text] of strings(page)) if (!path.endsWith('.href')) assert.ok(!/https?:\/\//.test(text), `${path} has an address`);
});
