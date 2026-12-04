/**
 * #/explore/lineage: the lineage of Jesus.
 *
 * Four parts, on one page:
 *
 * 1. The family tree, drawn from the page's data: every name of Matthew 1
 *    and Luke 3 from Adam to Jesus, with the wives, brothers and sisters and
 *    the kings Matthew passes over, as the Old Testament gives them. A name
 *    is a button; choosing it fills the card beside the tree. "Show" dims
 *    whatever is not on Matthew's line or on Luke's. One name at a time can
 *    take the keyboard focus; the arrow keys move between names.
 * 2. Sixteen plates, one for each key ancestor, built like "The Feasts of
 *    the Bible" (css/revelation.css): a picture, its numbered points, the
 *    key verse in the translation being read, two Bible columns and Ellen
 *    G. White's column. A plate whose picture has not been supplied shows a
 *    framed slot with a description of the scene and a ready image prompt;
 *    once `image` and each point's `at` are set in the data, the picture and
 *    its numbered points appear with no change here.
 * 3. A map of the places and the five journeys of the family (js/geo/map.js).
 * 4. "Why two lists?": the lists side by side and how they are reconciled.
 *
 * Content: data/study/explore/lineage.json, in English and Russian.
 * ?part=<plate>&person=<person> keeps the choices in the URL.
 */
import { createMapView } from '../../geo/map.js';
import { chapterTitle, t } from '../../i18n.js';
import { formatRef, parseRef } from '../../research/refs.js';
import { pageHref, PAGES } from '../../router.js';
import { el } from '../../ui/dom.js';
import { fullScreenButton, openPictureViewer } from '../../ui/picture-viewer.js';
import { localize, placeName } from '../maps.js';
import { refHref, richHtml, verseHref } from '../templates/rich-html.js';
import { outsideHref } from './feasts.js';
import { plateSize, roman } from './revelation-animals.js';

const SVG = 'http://www.w3.org/2000/svg';
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const refLabel = (ref) => formatRef(ref, chapterTitle);

/* -------- the tree's geometry (pure: tests/lineage.test.js checks it) -------- */

/** The drawing's measures, in its own units (the SVG scales to its column). */
export const TREE = Object.freeze({
  width: 392,
  node: { width: 104, height: 28 },
  rowHeight: 44,
  eraGap: 46, // room above an era's first row for its heading
  top: 30,
  // Where a column's middle is: t trunk, m Matthew's line, k Luke's line, l brothers and sisters, r wives.
  x: Object.freeze({ t: 196, m: 112, k: 280, l: 64, r: 328 }),
});

/** The plate with this id, or the first one. */
export function plateOf(data, id) {
  return data.plates.find((plate) => plate.id === id) ?? data.plates[0];
}

/** The person with this id, or null. */
export function personOf(data, id) {
  return data.people.find((person) => person.id === id) ?? null;
}

/**
 * Where everything on the tree goes.
 * @returns {{ height: number, nodes: Map<string, {x, y}>, eras: Array<{id, y}>, links: Array<{from, to, kind, line}> }}
 *   links: kind "descent" | "legal" | "marriage"; line "b" (both lists), "m", "k" or "x" (in neither).
 */
export function treeLayout(data) {
  const eras = [...data.eras].sort((a, b) => a.row - b.row);
  const offset = (row) => eras.filter((era) => era.row <= row).length * TREE.eraGap;
  const y = (row) => TREE.top + row * TREE.rowHeight + offset(row);
  const nodes = new Map(data.people.map((person) => [person.id, { x: TREE.x[person.col], y: y(person.row) }]));
  const byId = new Map(data.people.map((person) => [person.id, person]));
  // A link is on a list only if both its ends are.
  const lineOf = (a, b) => (!a.line || !b.line ? 'x' : a.line === b.line ? a.line : a.line === 'b' ? b.line : b.line === 'b' ? a.line : 'x');
  const links = [];
  for (const person of data.people) {
    // Mary is in Matthew's list as a mother, not as a link of the chain: "Mary, of whom was born Jesus".
    for (const id of person.from ?? []) links.push({ from: id, to: person.id, kind: 'descent', line: byId.get(id).woman ? 'm' : lineOf(byId.get(id), person) });
    // Joseph to Jesus: the sonship both lists state, and both qualify.
    for (const id of person.legal ?? []) links.push({ from: id, to: person.id, kind: 'legal', line: lineOf(byId.get(id), person) });
    if (person.spouseOf) links.push({ from: person.spouseOf, to: person.id, kind: 'marriage', line: 'x' });
  }
  const last = Math.max(...data.people.map((person) => person.row));
  return { height: y(last) + TREE.node.height + 16, nodes, eras: eras.map((era) => ({ id: era.id, y: y(era.row) - TREE.node.height / 2 - 22 })), links };
}

/** The path of a link between two placed nodes. */
export function linkPath(link, nodes) {
  const a = nodes.get(link.from);
  const b = nodes.get(link.to);
  const half = TREE.node.height / 2;
  if (link.kind === 'marriage') return `M${a.x + TREE.node.width / 2} ${a.y}H${b.x - TREE.node.width / 2}`;
  if (a.x === b.x) return `M${a.x} ${a.y + half}V${b.y - half}`;
  // Down from the parent, across just above the child, down into it.
  const turn = b.y - half - 9;
  return `M${a.x} ${a.y + half}V${turn}H${b.x}V${b.y - half}`;
}

/** Which names a person bears in the lists: "b" both, "m" Matthew only, "k" Luke only, "" neither. */
const onMatthew = (person) => person.line === 'b' || person.line === 'm';
const onLuke = (person) => person.line === 'b' || person.line === 'k';

function svgNode(name, attributes = {}, ...children) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) if (value !== null && value !== undefined && value !== false) node.setAttribute(key, String(value));
  node.append(...children.filter(Boolean));
  return node;
}

/** [west, south, east, north] around these places, with a margin. */
export function boundsOf(points, margin = 0.7) {
  const lons = points.map((place) => place.lon);
  const lats = points.map((place) => place.lat);
  return [Math.min(...lons) - margin, Math.min(...lats) - margin, Math.max(...lons) + margin, Math.max(...lats) + margin];
}

/**
 * @param {object} options
 * @param {object} options.data      the page's content
 * @param {object} options.places    data/geo/places.json "places"
 * @param {object} options.basemap   the wide basemap
 * @param {string} options.partId    the plate to open (?part=…)
 * @param {object} [options.params]  the rest of the query (?person=…)
 * @param {(state: object) => void} options.onChange  to keep the URL in step
 * @param {(ref) => Promise<{ text, lang, name }|null>} options.passageText
 */
export function renderLineage({ data, places, basemap, partId, params = {}, onChange, passageText }) {
  let plate = plateOf(data, partId);
  let person = personOf(data, params.person) ?? personOf(data, 'jesus');
  let show = 'both';
  let point = 1;
  let alive = true;
  let pins = [];
  let partItems = [];
  let readout = null;

  const byId = new Map(data.people.map((entry) => [entry.id, entry]));
  const total = { m: data.people.filter((entry) => entry.matN).length };
  const levelPill = (level) => el('span', { class: 'rv-level', 'data-level': level }, localize(data.levels[level]));
  const band = (id, title, intro, ...content) =>
    el('section', { class: 'statue-band rv-band', 'aria-labelledby': id }, el('h2', { id, tabindex: '-1' }, title), intro && el('p', { class: 'statue-intro' }, localize(intro)), ...content);
  const bringIntoView = (node) => {
    node?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    node?.focus({ preventScroll: true });
  };

  /* -------- the top -------- */

  // The picture above the title. Its words are painted in, so the Russian interface shows a copy with
  // the words repainted in Russian (banner.srcRu); a link opens the picture at full size.
  const bannerSrc = data.banner && localize({ en: data.banner.src, ru: data.banner.srcRu ?? data.banner.src });
  const banner =
    data.banner &&
    el(
      'a',
      { class: 'ln-banner', href: bannerSrc, target: '_blank', rel: 'noopener', 'aria-label': t('lineage.bannerOpen') },
      el('img', { src: bannerSrc, alt: localize(data.banner.alt), width: data.banner.width, height: data.banner.height, decoding: 'async' }),
    );
  const mast = el(
    'header',
    { class: 'statue-mast rv-mast' },
    banner,
    el('p', { class: 'statue-eyebrow' }, localize(data.eyebrow)),
    el('h1', { class: 'view-title', id: 'view-title', tabindex: '-1' }, localize(data.title)),
    el('p', { class: 'statue-lede' }, localize(data.summary)),
  );
  const about = el(
    'aside',
    { class: 'rv-about', 'aria-labelledby': 'ln-list-title' },
    el('h2', { id: 'ln-list-title' }, t('lineage.aboutLists')),
    data.list.map((paragraph) => el('p', {}, richHtml(localize(paragraph)))),
    el('h2', {}, t('revelation.about')),
    data.about.map((paragraph) => el('p', {}, localize(paragraph))),
    el('ul', { class: 'rv-legend', role: 'list', 'aria-label': t('lineage.levelLegend') }, Object.keys(data.levels).map((level) => el('li', {}, levelPill(level)))),
  );

  /* -------- the family tree -------- */

  const layout = treeLayout(data);
  const order = [...data.people].sort((a, b) => a.row - b.row || TREE.x[a.col] - TREE.x[b.col]);
  const nodeOf = new Map();

  const tree = svgNode('svg', { class: 'ln-tree-svg', viewBox: `0 0 ${TREE.width} ${layout.height}`, role: 'group', 'aria-label': t('lineage.treeLabel'), focusable: 'false' });
  tree.dataset.show = show;
  const eraMarks = new Map();
  for (const era of layout.eras) {
    const entry = data.eras.find((item) => item.id === era.id);
    const mark = svgNode('g', { class: 'ln-era', id: `ln-era-${era.id}`, tabindex: '-1' }, svgNode('line', { x1: 8, x2: TREE.width - 8, y1: era.y + 9, y2: era.y + 9 }), svgNode('text', { x: 8, y: era.y }, localize(entry.title)));
    eraMarks.set(era.id, mark);
  }
  // The lines first, then the headings (whose letters clear the line behind them), then the names.
  tree.append(
    svgNode(
      'g',
      { class: 'ln-links', 'aria-hidden': 'true' },
      ...layout.links.map((link) => {
        const path = svgNode('path', { class: `ln-link ln-link--${link.kind}`, d: linkPath(link, layout.nodes), 'data-line': link.line });
        return path;
      }),
    ),
    ...eraMarks.values(),
  );
  for (const entry of order) {
    const at = layout.nodes.get(entry.id);
    const { width, height } = TREE.node;
    const side = entry.col === 'l' || entry.col === 'r';
    const node = svgNode(
      'g',
      {
        class: 'ln-node',
        transform: `translate(${at.x - width / 2} ${at.y - height / 2})`,
        role: 'button',
        tabindex: '-1',
        'aria-pressed': 'false',
        'aria-label': localize(entry.name),
        'data-line': entry.line || 'x',
        'data-kind': entry.kind ?? (side ? 'kin' : 'line'),
        'data-m': onMatthew(entry) || entry.woman ? '' : null, // the women are Matthew's own additions
        'data-k': onLuke(entry) ? '' : null,
        'data-woman': entry.woman ? '' : null,
        'data-doubt': entry.doubt ? '' : null,
      },
      svgNode('rect', { class: 'ln-node-box', width, height, rx: 7 }),
      entry.plate && svgNode('circle', { class: 'ln-node-plate', cx: width - 8, cy: 8, r: 2.6 }),
      svgNode('text', { x: width / 2, y: height / 2 + 4.2 }, localize(entry.name)),
    );
    node.addEventListener('click', () => choosePerson(entry.id));
    node.addEventListener('keydown', (event) => treeKey(event, entry));
    nodeOf.set(entry.id, node);
    tree.append(node);
  }

  /** Arrow keys walk the tree; Enter or Space chooses (the names are not natively buttons). */
  function treeKey(event, entry) {
    const index = order.indexOf(entry);
    const child = () => data.people.find((other) => other.from?.[0] === entry.id && other.col === entry.col) ?? data.people.find((other) => other.from?.includes(entry.id));
    const target = { ArrowLeft: order[index - 1], ArrowRight: order[index + 1], ArrowUp: byId.get(entry.from?.[0] ?? entry.spouseOf), ArrowDown: child(), Home: order[0], End: order[order.length - 1] }[event.key];
    if (target) {
      event.preventDefault();
      choosePerson(target.id, { focus: true });
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choosePerson(entry.id);
    }
  }

  const card = el('div', { class: 'ln-card', 'aria-live': 'polite' });
  const personButton = (id) => {
    const button = el('button', { type: 'button', class: 'fe-link ln-person-link' }, localize(byId.get(id).name));
    button.addEventListener('click', () => choosePerson(id, { focus: true, intoView: true }));
    return button;
  };

  function renderCard() {
    const kicker = person.kicker
      ? localize(person.kicker)
      : person.kind === 'omitted' ? t('lineage.in.omitted') : person.kind === 'origin' ? t('lineage.in.k') : person.line === 'b' ? t('lineage.in.b') : person.line === 'm' ? t('lineage.in.m') : person.line === 'k' ? t('lineage.in.k') : person.woman ? t('lineage.in.woman') : t('lineage.in.kin');
    const parents = [...(person.from ?? []), ...(person.legal ?? [])];
    const spouses = [person.spouseOf, ...data.people.filter((other) => other.spouseOf === person.id).map((other) => other.id)].filter(Boolean);
    const children = data.people.filter((other) => other.from?.includes(person.id) || other.legal?.includes(person.id)).map((other) => other.id);
    const forms = [person.mat && t('lineage.formMatthew', { name: person.mat }), person.luk && t('lineage.formLuke', { name: person.luk })].filter(Boolean);
    const counts = [person.matN && t('lineage.matN', { n: person.matN, total: total.m }), onLuke(person) && person.row >= 1 && t('lineage.lukeN', { n: Math.round(person.row) })].filter(Boolean);
    const fallback = person.line === 'k' ? t('lineage.onlyLuke') : person.line === 'm' ? t('lineage.onlyMatthew') : '';
    const family = (label, ids) => ids.length > 0 && el('p', { class: 'ln-card-family' }, el('b', {}, label), ' ', ids.map((id, i) => [i ? ', ' : '', personButton(id)]));
    const refs = (person.refs ?? []).map(parseRef).filter(Boolean);
    const shown = person.plate && plateOf(data, person.plate);
    const open = shown && el('button', { type: 'button', class: 'statue-pager-button ln-card-plate' }, t('lineage.openPlate', { title: localize(shown.short) }));
    open?.addEventListener('click', () => choosePlate(shown.id, { reveal: true }));
    card.dataset.line = person.line || 'x';
    // replaceChildren would print a missing line as "false": keep only what is there.
    card.replaceChildren(
      ...[
      el('p', { class: 'statue-kicker' }, kicker),
      el('h3', { class: 'ln-card-name' }, localize(person.name)),
      forms.length > 0 && el('p', { class: 'ln-card-forms' }, forms.join(' · ')),
      counts.length > 0 && el('p', { class: 'ln-card-forms' }, counts.join(' · ')),
      el('p', { class: 'ln-card-note' }, person.note ? localize(person.note) : fallback),
      person.years && el('p', { class: 'ln-card-years' }, t('lineage.lived', { n: person.years })),
      family(t('lineage.from'), parents),
      family(t('lineage.spouse'), spouses),
      family(t('lineage.to'), children),
      refs.length > 0 && el('ul', { class: 'place-verses ln-card-refs', role: 'list' }, refs.map((ref) => el('li', {}, el('a', { href: refHref(ref) }, refLabel(ref))))),
      open,
      ].filter(Boolean),
    );
  }

  /** @param {{ focus?: boolean, intoView?: boolean }} [options] */
  function choosePerson(id, { focus = false, intoView = false } = {}) {
    const next = byId.get(id);
    if (!next) return;
    person = next;
    for (const [key, node] of nodeOf) {
      const selected = key === id;
      node.classList.toggle('is-selected', selected);
      node.setAttribute('aria-pressed', String(selected));
      node.setAttribute('tabindex', selected ? '0' : '-1');
    }
    renderCard();
    onChange(state());
    const node = nodeOf.get(id);
    if (intoView) node.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
    else keepClear(node);
    if (focus) node.focus({ preventScroll: true });
  }

  /** On a narrow screen the card lies over the foot of the tree: move a name it would cover up into view. */
  function keepClear(node) {
    const top = card.getBoundingClientRect().top;
    const box = node.getBoundingClientRect();
    const beside = card.getBoundingClientRect().left > box.right;
    const offScreen = box.top > globalThis.innerHeight || box.bottom < 0;
    if (!element.isConnected || beside || offScreen || box.bottom < top - 8) return;
    globalThis.scrollBy({ top: box.bottom - top + 48, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  const showButtons = ['both', 'm', 'k'].map((value) => {
    const button = el('button', { type: 'button', class: 'ln-show', 'data-show': value, 'aria-pressed': String(value === show) }, t(`lineage.show.${value}`));
    button.addEventListener('click', () => {
      show = value;
      tree.dataset.show = value;
      for (const other of showButtons) other.setAttribute('aria-pressed', String(other === button));
    });
    return button;
  });
  const eraNav = el(
    'ol',
    { class: 'ln-eras', role: 'list', 'aria-label': t('lineage.eras') },
    data.eras.map((era) => {
      const button = el('button', { type: 'button', class: 'fe-link' }, localize(era.title));
      button.addEventListener('click', () => bringIntoView(eraMarks.get(era.id)));
      return el('li', {}, button, ' ', el('span', { class: 'rv-part-refs' }, richHtml(localize(era.refs))));
    }),
  );
  const legend = el(
    'ul',
    { class: 'ln-legend', role: 'list', 'aria-label': t('lineage.legend') },
    ['b', 'm', 'k', 'omitted', 'kin', 'plate'].map((key) => el('li', {}, el('i', { class: 'ln-swatch', 'data-key': key, 'aria-hidden': 'true' }), t(`lineage.legend.${key}`))),
  );
  const treeBand = band(
    'ln-tree',
    t('lineage.treeTitle'),
    null,
    el('p', { class: 'statue-intro' }, t('lineage.treeIntro')),
    el('div', { class: 'ln-controls' }, el('div', { class: 'ln-show-group', role: 'group', 'aria-label': t('lineage.showLabel') }, el('span', { class: 'ln-show-label', 'aria-hidden': 'true' }, t('lineage.showLabel')), showButtons), legend),
    eraNav,
    el('div', { class: 'ln-tree-wrap' }, el('div', { class: 'ln-tree' }, tree), el('div', { class: 'ln-card-wrap' }, card)),
  );

  /* -------- the plates -------- */

  const thumbs = new Map();
  const gallery = el(
    'ul',
    { class: 'rv-gallery', role: 'list', 'aria-label': t('revelation.plates') },
    data.plates.map((entry, index) => {
      const frame = entry.image
        ? el('img', { class: 'rv-thumb-img', src: entry.image.thumb ?? entry.image.src, alt: '', loading: 'lazy', decoding: 'async' })
        : el('span', { class: 'ln-thumb-empty', 'aria-hidden': 'true' }, roman(index + 1));
      const button = el(
        'button',
        { type: 'button', class: 'rv-thumb', 'aria-pressed': 'false' },
        el('span', { class: 'rv-thumb-frame' }, frame),
        el('span', { class: 'rv-thumb-caption' }, el('span', { class: 'rv-thumb-number', 'aria-hidden': 'true' }, roman(index + 1)), localize(entry.short)),
      );
      button.addEventListener('click', () => choosePlate(entry.id, { reveal: true }));
      thumbs.set(entry.id, button);
      return el('li', {}, button);
    }),
  );
  const detail = el('section', { class: 'rv-detail', 'aria-labelledby': 'rv-creature-title' });

  /** The supplied picture with its numbered points on top (as on the feasts page). */
  function stagePlate() {
    const { width, height } = plateSize(plate);
    const svg = svgNode('svg', { class: 'rv-plate-svg', viewBox: `0 0 ${width} ${height}`, focusable: 'false', role: 'group', 'aria-label': localize(plate.picture) });
    svg.append(svgNode('image', { href: plate.image.src, width, height, preserveAspectRatio: 'xMidYMid slice' }), svgNode('rect', { class: 'rv-plate-edge', x: 1, y: 1, width: width - 2, height: height - 2 }));
    pins = plate.parts
      .map((part, index) => {
        if (!part.at) return null;
        const n = index + 1;
        const pin = svgNode(
          'g',
          { class: 'rv-pin', transform: `translate(${part.at[0]} ${part.at[1]})`, tabindex: '0', role: 'button', 'aria-pressed': 'false', 'aria-label': t('revelation.pointLabel', { n, title: localize(part.title) }) },
          svgNode('g', { class: 'rv-pin-mark' }, svgNode('circle', { class: 'rv-pin-hit', r: 22 }), svgNode('circle', { class: 'rv-pin-dot', r: 11.5 }), svgNode('text', { y: 4.3 }, String(n))),
        );
        pin.addEventListener('mouseenter', () => showPoint(n));
        pin.addEventListener('focus', () => showPoint(n));
        pin.addEventListener('click', () => showPoint(n));
        pin.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          showPoint(n);
        });
        svg.append(pin);
        return pin;
      })
      .filter(Boolean);
    return svg;
  }

  /** The slot of a picture not yet supplied: the scene, and the prompt to make it from. */
  function stageSlot(index) {
    const prompt = `${plate.prompt} ${data.promptStyle}`;
    const status = el('span', { class: 'ln-prompt-status', role: 'status' });
    const copy = el('button', { type: 'button', class: 'statue-pager-button' }, t('lineage.slot.copy'));
    copy.addEventListener('click', () => {
      // The clipboard can be refused (an insecure page, an old browser): then the text is there to select.
      Promise.resolve()
        .then(() => navigator.clipboard.writeText(prompt))
        .then(
          () => (status.textContent = t('lineage.slot.copied')),
          () => (status.textContent = t('lineage.slot.copyFailed')),
        );
    });
    return [
      el('div', { class: 'ln-slot', role: 'img', 'aria-label': `${t('lineage.slot.label')}: ${localize(plate.picture)}` }, el('p', { class: 'ln-slot-no', 'aria-hidden': 'true' }, roman(index + 1)), el('p', { class: 'ln-slot-label' }, t('lineage.slot.label')), el('p', { class: 'ln-slot-scene' }, localize(plate.picture))),
      el('details', { class: 'ln-prompt' }, el('summary', {}, t('lineage.slot.prompt')), el('p', { class: 'ln-prompt-text', lang: 'en' }, prompt), el('p', { class: 'ln-prompt-actions' }, copy, status)),
    ];
  }

  function showPoint(n) {
    point = n;
    pins.forEach((pin, index) => {
      pin.classList.toggle('is-selected', index + 1 === n);
      pin.setAttribute('aria-pressed', String(index + 1 === n));
    });
    partItems.forEach(({ item, button }, index) => {
      item.classList.toggle('is-selected', index + 1 === n);
      button.setAttribute('aria-pressed', String(index + 1 === n));
    });
    if (!readout) return;
    const part = plate.parts[n - 1];
    readout.replaceChildren(
      el('span', { class: 'rv-number', 'aria-hidden': 'true' }, n),
      el('span', { class: 'rv-readout-body' }, el('b', {}, localize(part.title)), ' ', el('span', { class: 'rv-part-refs' }, richHtml(localize(part.refs))), el('span', { class: 'rv-readout-text' }, richHtml(localize(part.text)))),
    );
  }

  /**
   * The plate full screen (js/ui/picture-viewer.js), with the numbers placed
   * on it; Previous / Next picture (↑ / ↓) go through the plates that have a
   * picture, and the page follows.
   */
  function openFullScreen() {
    const shown = data.plates.filter((entry) => entry.image);
    openPictureViewer({
      pictures: shown.map((entry) => {
        const { width, height } = plateSize(entry);
        const placed = entry.parts.filter((part) => part.at);
        return {
          title: localize(entry.title),
          label: localize(entry.picture),
          image: { src: entry.image.src, width, height },
          points: placed.map((part) => ({ at: part.at, title: localize(part.title) })),
          // The point chosen on the page, if it's one of those on the picture.
          selected: entry === plate ? placed.indexOf(entry.parts[point - 1]) + 1 || 1 : 1,
          info: (n) => [el('p', { class: 'pic-refs' }, richHtml(localize(placed[n - 1].refs))), el('div', { class: 'pic-text' }, richHtml(localize(placed[n - 1].text)))],
          onSelect: (n) => {
            if (entry === plate) showPoint(entry.parts.indexOf(placed[n - 1]) + 1);
          },
        };
      }),
      index: shown.indexOf(plate),
      onPicture: (i) => choosePlate(shown[i].id),
    });
  }

  function renderDetail() {
    const index = data.plates.indexOf(plate);
    const prev = data.plates[index - 1];
    const next = data.plates[index + 1];
    pins = [];
    let figure;
    if (plate.image) {
      const { width, height } = plateSize(plate);
      const frame = el('div', { class: 'rv-plate' }, stagePlate(), fullScreenButton(() => openFullScreen()));
      frame.style.aspectRatio = `${width} / ${height}`;
      readout = el('figcaption', { class: 'rv-readout', 'aria-live': 'polite' });
      figure = el('figure', { class: 'rv-figure' }, frame, readout);
    } else {
      readout = null;
      figure = el('div', { class: 'rv-figure' }, stageSlot(index));
    }
    partItems = plate.parts.map((part, i) => {
      const n = i + 1;
      const button = el('button', { type: 'button', class: 'rv-part-button', 'aria-pressed': 'false' }, el('span', { class: 'rv-number', 'aria-hidden': 'true' }, n), el('span', { class: 'rv-part-title' }, localize(part.title)));
      const item = el('li', { class: 'rv-part' }, button, el('p', { class: 'rv-part-refs' }, richHtml(localize(part.refs))), el('p', { class: 'rv-part-text' }, richHtml(localize(part.text))));
      button.addEventListener('click', () => showPoint(n));
      return { item, button };
    });

    const ref = parseRef(plate.verse);
    const verseText = el('p', { class: 'rv-verse-text' });
    const credit = el('span', { class: 'rv-verse-credit' });
    const shown = plate;
    passageText(ref)
      .then((passage) => {
        if (!alive || shown !== plate || !passage) return;
        verseText.textContent = passage.text;
        if (passage.lang) verseText.lang = passage.lang;
        credit.textContent = passage.name;
      })
      .catch(() => {});

    const pagerButton = (target, label) => {
      const button = el('button', { type: 'button', class: 'statue-pager-button' }, label);
      button.addEventListener('click', () => choosePlate(target.id, { reveal: true }));
      return button;
    };
    const column = (id, className, title, paragraphs, extra = null) =>
      el('section', { class: `rv-column ${className}`, 'aria-labelledby': id }, el('h3', { id }, title), paragraphs.map((paragraph) => el('p', {}, richHtml(localize(paragraph)))), extra);

    detail.dataset.level = plate.level;
    detail.replaceChildren(
      el(
        'header',
        { class: 'rv-head' },
        el('p', { class: 'statue-kicker' }, `${t('revelation.plateOf', { n: roman(index + 1), total: roman(data.plates.length) })} · ${localize(plate.chapter)}`),
        el('h2', { class: 'rv-title', id: 'rv-creature-title', tabindex: '-1' }, localize(plate.title)),
        el('p', { class: 'rv-summary' }, localize(plate.summary)),
        el('p', { class: 'rv-meta' }, el('span', { class: 'rv-where' }, el('b', {}, t('revelation.where')), ' ', richHtml(localize(plate.where)))),
        el('p', { class: 'rv-meta ln-on-tree' }, el('b', {}, t('lineage.onTree')), ' ', plate.people.map((id, i) => [i ? ', ' : '', personButton(id)])),
      ),
      el(
        'div',
        { class: 'rv-stage' },
        figure,
        el('div', { class: 'rv-parts-wrap' }, el('h3', { id: 'rv-parts-title' }, t('revelation.inPicture')), el('ol', { class: 'rv-parts', 'aria-labelledby': 'rv-parts-title' }, partItems.map((entry) => entry.item))),
      ),
      el('blockquote', { class: 'rv-verse' }, verseText, el('footer', {}, el('a', { href: verseHref(plate.verse) }, refLabel(ref)), credit)),
      el(
        'div',
        { class: 'rv-columns fe-columns' },
        plate.columns.map((paragraphs, i) => column(`ln-column-${i}`, i ? 'fe-second' : 'rv-bible', localize(data.columnTitles[i]), paragraphs)),
        column('rv-white-title', 'rv-white', t('revelation.white'), plate.white, el('p', { class: 'fe-level' }, levelPill(plate.level))),
      ),
      el('nav', { class: 'statue-pager', 'aria-label': t('revelation.plates') }, prev ? pagerButton(prev, `← ${localize(prev.short)}`) : el('span'), next ? pagerButton(next, `${localize(next.short)} →`) : el('span')),
    );
    showPoint(Math.min(point, plate.parts.length));
  }

  /** @param {{ reveal?: boolean }} [options]  reveal: bring the plate into view and focus its title */
  function choosePlate(id, { reveal = false } = {}) {
    const next = data.plates.find((entry) => entry.id === id);
    if (!next) return;
    if (next !== plate) {
      plate = next;
      point = 1;
    }
    updatePlate();
    if (reveal) bringIntoView(detail.querySelector('#rv-creature-title'));
  }

  function updatePlate() {
    onChange(state());
    for (const [id, button] of thumbs) button.setAttribute('aria-pressed', String(id === plate.id));
    renderDetail();
  }

  const state = () => ({ part: plate.id, person: person.id === 'jesus' ? '' : person.id });

  /* -------- the map -------- */

  const mapPlaces = { ...places };
  const notes = new Map();
  for (const entry of data.map.places) {
    if (!places[entry.id]) continue;
    // A place the gazetteer has no Russian name for gets the page's own.
    if (entry.ru && !places[entry.id].ru) mapPlaces[entry.id] = { ...places[entry.id], ru: entry.ru };
    notes.set(entry.id, entry);
  }
  const allIds = [...notes.keys()];
  const placeCard = el('div', { class: 'place-details statue-place', 'aria-live': 'polite' });
  const map = createMapView({
    map: { id: 'lineage', bounds: data.map.bounds, places: allIds, labels: [], routes: data.map.journeys.map((journey) => ({ id: journey.id, title: journey.title, ref: journey.ref, stops: journey.stops.filter((id) => mapPlaces[id]) })) },
    basemap,
    places: mapPlaces,
    nameOf: placeName,
    localize,
    label: t('lineage.mapLabel'),
    details: placeCard,
    allPlacesOption: false,
    onSelect: (id) => showPlace(id),
  });

  function showPlace(id) {
    map.select(id);
    const place = mapPlaces[id];
    const entry = notes.get(id);
    if (!place) {
      placeCard.replaceChildren(el('p', { class: 'place-hint' }, t('lineage.pickPlace')));
      return;
    }
    const refs = (entry?.refs ?? []).map(parseRef).filter(Boolean);
    placeCard.replaceChildren(
      ...[
        el('h4', { class: 'place-name' }, placeName(place)),
        entry && el('p', {}, localize(entry.note)),
        refs.length > 0 && el('ul', { class: 'place-verses', role: 'list' }, refs.map((ref) => el('li', {}, el('a', { href: refHref(ref) }, refLabel(ref))))),
      ].filter(Boolean),
    );
  }

  const journeyNote = el('figcaption', { class: 'statue-map-note', 'aria-live': 'polite' });
  const journeyButtons = [null, ...data.map.journeys].map((journey) => {
    const button = el('button', { type: 'button', class: 'ln-show', 'aria-pressed': 'false' }, localize(journey ? journey.title : data.map.all));
    button.addEventListener('click', () => showJourney(journey, button));
    return button;
  });

  function showJourney(journey, button = journeyButtons[0]) {
    for (const other of journeyButtons) other.setAttribute('aria-pressed', String(other === button));
    const stops = journey ? journey.stops.filter((id) => mapPlaces[id]) : [];
    map.setRoutes(journey ? [journey.id] : []);
    // A journey's waypoints are drawn only if the page has something to say about them.
    map.setPlaces(journey ? [...new Set(stops)].filter((id) => notes.has(id)) : allIds);
    map.fitBounds(journey ? boundsOf(stops.map((id) => mapPlaces[id])) : data.map.bounds, { padding: 30 });
    journeyNote.replaceChildren(...(journey ? [el('b', {}, localize(journey.title)), ' ', localize(journey.text), ' ', el('span', { class: 'rv-part-refs' }, richHtml(localize(journey.refs)))] : []));
    showPlace(null);
  }

  const mapBand = band(
    'ln-map',
    localize(data.map.title),
    data.map.intro,
    el('figure', { class: 'statue-map ln-map-figure' }, el('div', { class: 'ln-show-group ln-journeys', role: 'group', 'aria-label': t('lineage.journeys') }, journeyButtons), map.element, placeCard, journeyNote),
  );

  /* -------- why two lists, and the sources -------- */

  const [head, ...rows] = data.compare.table;
  const compareBand = band(
    'ln-compare',
    localize(data.compare.title),
    data.compare.intro,
    el(
      'div',
      { class: 'tscroll' },
      el(
        'table',
        { class: 'ln-table' },
        el('thead', {}, el('tr', {}, head.map((cell, i) => (i ? el('th', { scope: 'col' }, localize(cell)) : el('td', {}))))),
        el('tbody', {}, rows.map((row) => el('tr', {}, row.map((cell, i) => (i ? el('td', {}, richHtml(localize(cell))) : el('th', { scope: 'row' }, localize(cell))))))),
      ),
    ),
    el('h3', { class: 'ln-subhead' }, localize(data.compare.explainTitle)),
    el('ol', { class: 'ln-explain', role: 'list' }, data.compare.explain.map((entry) => el('li', {}, el('h4', {}, localize(entry.title)), el('p', {}, richHtml(localize(entry.text)))))),
    el('p', { class: 'statue-intro' }, richHtml(localize(data.compare.explainNote))),
    el('h3', { class: 'ln-subhead' }, localize(data.compare.noticeTitle)),
    el('ul', { class: 'ln-notice' }, data.compare.notice.map((item) => el('li', {}, richHtml(localize(item))))),
  );

  const sources = el(
    'div',
    { class: 'statue-sources' },
    data.sources.groups.map((group) =>
      el(
        'section',
        {},
        el('h3', {}, localize(group.title)),
        el(
          'ul',
          { role: 'list' },
          (group.items ?? []).map((item) => el('li', {}, richHtml(localize(item)))),
          // Outside reading: the only links on the page that leave the site.
          (group.links ?? []).map((link) => {
            const href = outsideHref(link.href);
            return el('li', {}, href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, localize(link.title)) : localize(link.title));
          }),
        ),
      ),
    ),
  );

  const jumps = [
    ['ln-tree', t('lineage.jumpTree')],
    ['ln-plates', t('lineage.jumpPlates')],
    ['ln-map', t('lineage.jumpMap')],
    ['ln-compare', t('lineage.jumpCompare')],
    ['ln-sources', t('revelation.jumpSources')],
  ];

  const element = el(
    'article',
    { class: 'page statue-page rv-page fe-page ln-page', 'aria-labelledby': 'view-title' },
    el(
      'div',
      { class: 'statue-topbar' },
      el('p', { class: 'back' }, el('a', { class: 'back-link', href: pageHref(PAGES.explore) }, el('span', { 'aria-hidden': 'true' }, '←'), t('explore.back'))),
      el('nav', { class: 'statue-jump', 'aria-label': t('page.onThisPage') }, el('ul', { role: 'list' }, jumps.map(([id, label]) => el('li', {}, el('a', { href: `#${id}`, 'data-jump': id }, label))))),
    ),
    el('section', { class: 'rv-hero', id: 'rv-top', tabindex: '-1', 'aria-labelledby': 'view-title' }, el('div', { class: 'rv-hero-top' }, mast, about)),
    treeBand,
    band('ln-plates', t('lineage.platesTitle'), null, el('p', { class: 'statue-intro' }, t('lineage.platesIntro')), gallery),
    detail,
    mapBand,
    compareBand,
    band('ln-sources', localize(data.sources.title), data.sources.intro, sources),
    el('footer', { class: 'statue-footer' }, data.footer.map((paragraph) => el('p', {}, localize(paragraph)))),
  );

  choosePerson(person.id);
  updatePlate();
  showJourney(null);

  return {
    element,
    destroy() {
      alive = false;
      map.destroy();
    },
  };
}
