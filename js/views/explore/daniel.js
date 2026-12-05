/**
 * #/explore/daniel: the Book of Daniel.
 *
 * Arranged as the life of Jesus is. At the top, a picture of Babylon, the
 * title, and a short account of the book and of Ellen G. White's comments
 * on it. Then the book chapter by chapter: ten cards (Daniel 1 to 9, and
 * 10–12), each of which narrows the stories to its own. The key stories
 * follow, thirty-eight of them, each with a picture and its numbered
 * points, a key verse (in the translation being read), what happened, what
 * it shows, and Ellen G. White's comments with their pages; the pictures
 * open full screen (js/ui/picture-viewer.js).
 *
 * Below the stories come the studies the page grew from and around: the
 * statue of Daniel 2 and its kingdoms in two readings, with a map
 * (./daniel-statue.js), a timeline (./statue-timeline.js), what excavation
 * and ancient writers say about Babylon outside the Bible, the evidence
 * that survives about the book (./statue-evidence.js), research notes, the
 * chapters to read, and the sources.
 *
 * Content: data/study/explore/daniel.json; its text is hand-written in
 * English and Russian, and its rich text links every verse and every page
 * of Ellen White it cites. ?story=…&chapter=… keep the story and the
 * chapter chosen in the URL; ?part=…&reading=… the part of the statue and
 * the reading, as the statue's own page did before it became a section of
 * this one (#/explore/daniel-statue still opens here).
 */
import { chapterTitle, t } from '../../i18n.js';
import { formatRef, parseRef } from '../../research/refs.js';
import { pageHref, PAGES } from '../../router.js';
import { el } from '../../ui/dom.js';
import { fullScreenButton, openPictureViewer } from '../../ui/picture-viewer.js';
import { localize } from '../maps.js';
import { richHtml, verseHref } from '../templates/rich-html.js';
import { createStatueStudy } from './daniel-statue.js';
import { outsideHref } from './feasts.js';
import { plateSize, roman } from './revelation-animals.js';

const SVG = 'http://www.w3.org/2000/svg';
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const refLabel = (ref) => formatRef(ref, chapterTitle);

/* -------- the page's arithmetic (pure: tests/daniel.test.js checks it) -------- */

/** The story with this id, or the first. */
export function storyOf(data, id) {
  return data.plates.find((plate) => plate.id === id) ?? data.plates[0];
}

/** The stories of a chapter group (all of them for ''), in the book's order. */
export function storiesOf(data, group = '') {
  return group ? data.plates.filter((plate) => plate.group === group) : data.plates;
}

/**
 * What the URL keeps: the story, the chapter group if one is chosen, and
 * the statue's part and reading when they are not the first (so a link to
 * a story stays short).
 */
export function pageState(data, { story, group, part, reading }) {
  return { story, chapter: group, part: part === data.parts[0].id ? '' : part, reading: reading === data.readings[0].id ? '' : reading };
}

function svgNode(name, attributes = {}, ...children) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) if (value !== null && value !== undefined && value !== false) node.setAttribute(key, String(value));
  node.append(...children.filter(Boolean));
  return node;
}

/**
 * @param {object} options
 * @param {object} options.data       the page's content
 * @param {object} options.places     data/geo/places.json "places"
 * @param {object} options.basemap    the wide basemap
 * @param {string} options.partId     the part of the statue to open (?part=…)
 * @param {string} options.readingId  the reading of the kingdoms (?reading=…)
 * @param {object} [options.params]   the rest of the query (?story=…&chapter=…)
 * @param {boolean} [options.rerender]  the page is being drawn again in place (a change of language or translation)
 * @param {(state: object) => void} options.onChange  to keep the URL in step
 * @param {(ref) => Promise<{ text, lang, name }|null>} options.passageText
 */
export function renderDaniel({ data, places, basemap, partId, readingId, params = {}, rerender = false, onChange, passageText }) {
  const groupIds = data.groups.map((entry) => entry.id);
  let plate = storyOf(data, params.story);
  let group = groupIds.includes(params.chapter) ? params.chapter : '';
  let point = 1;
  let alive = true;
  let pins = [];
  let partItems = [];
  let readout = null;
  let statue = null; // the statue study, once made (it reports its first state while being made)

  const groupOf = (id) => data.groups.find((entry) => entry.id === id);
  const levelPill = (level) => el('span', { class: 'rv-level', 'data-level': level }, localize(data.levels[level]));
  const band = (id, title, intro, ...content) =>
    el('section', { class: 'statue-band rv-band', 'aria-labelledby': id }, el('h2', { id, tabindex: '-1' }, title), intro && el('p', { class: 'statue-intro' }, richHtml(localize(intro))), ...content);
  const bringIntoView = (node) => {
    node?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    node?.focus({ preventScroll: true });
  };
  const report = () => {
    if (statue) onChange(pageState(data, { story: plate.id, group, ...statue.state() }));
  };

  /* -------- the top -------- */

  const mast = el(
    'header',
    { class: 'statue-mast rv-mast' },
    el('img', { class: 'ln-banner', src: data.banner.src, alt: localize(data.banner.alt), width: data.banner.width, height: data.banner.height, decoding: 'async' }),
    el('p', { class: 'statue-eyebrow' }, localize(data.eyebrow)),
    el('h1', { class: 'view-title', id: 'view-title', tabindex: '-1' }, localize(data.title)),
    el('p', { class: 'statue-lede' }, localize(data.summary)),
  );
  const about = el(
    'aside',
    { class: 'rv-about', 'aria-labelledby': 'dn-about-title' },
    el('h2', { id: 'dn-about-title' }, t('daniel.aboutBook')),
    data.intro.map((paragraph) => el('p', {}, richHtml(localize(paragraph)))),
    el('h2', {}, t('revelation.about')),
    data.about.map((paragraph) => el('p', {}, localize(paragraph))),
    el('ul', { class: 'rv-legend', role: 'list', 'aria-label': t('daniel.levelLegend') }, Object.keys(data.levels).map((level) => el('li', {}, levelPill(level)))),
  );

  /* -------- the book, chapter by chapter -------- */

  // The same choice is offered twice (the cards, and above the stories): one state, two sets of buttons.
  const groupButtons = [];
  const groupChips = el(
    'div',
    { class: 'ln-show-group lj-chips', role: 'group', 'aria-label': t('daniel.chapters') },
    ['', ...groupIds].map((id) => {
      const button = el('button', { type: 'button', class: 'ln-show', 'aria-pressed': 'false' }, id ? localize(groupOf(id).short) : t('daniel.allChapters'));
      button.addEventListener('click', () => chooseGroup(id));
      groupButtons.push([id, button]);
      return button;
    }),
  );
  const groupCards = el(
    'ol',
    { class: 'lj-periods dn-chapters', role: 'list' },
    data.groups.map((entry, index) => {
      const button = el(
        'button',
        { type: 'button', class: 'lj-period', 'aria-pressed': 'false' },
        el('span', { class: 'lj-period-no', 'aria-hidden': 'true' }, roman(index + 1)),
        el('span', { class: 'lj-period-title' }, localize(entry.title)),
        el('span', { class: 'lj-period-date' }, `${localize(entry.short)} · ${localize(entry.date)}`),
        el('span', { class: 'lj-period-text' }, localize(entry.text)),
        el('span', { class: 'lj-period-count' }, t('daniel.storyCount', { n: storiesOf(data, entry.id).length })),
      );
      // A second press on the chosen chapter shows the whole book again.
      button.addEventListener('click', () => chooseGroup(group === entry.id ? '' : entry.id, { reveal: true }));
      groupButtons.push([entry.id, button]);
      return el('li', {}, button);
    }),
  );
  const markGroup = () => {
    for (const [key, button] of groupButtons) button.setAttribute('aria-pressed', String(key === group));
  };

  /** @param {{ reveal?: boolean }} [options]  reveal: bring the stories into view */
  function chooseGroup(id, { reveal = false } = {}) {
    group = id;
    markGroup();
    // A story outside the chosen chapter gives way to the chapter's first.
    if (group && plate.group !== group) {
      plate = storiesOf(data, group)[0] ?? plate;
      point = 1;
    }
    renderGallery();
    updatePlate();
    if (reveal && group) bringIntoView(storiesBand.querySelector('h2'));
  }

  /* -------- the stories -------- */

  const thumbs = new Map();
  const gallery = el('ul', { class: 'rv-gallery', role: 'list', 'aria-label': t('daniel.stories') });
  const galleryNote = el('p', { class: 'statue-intro lj-gallery-note', 'aria-live': 'polite' });

  function renderGallery() {
    thumbs.clear();
    const entry = group && groupOf(group);
    galleryNote.textContent = entry ? `${localize(entry.title)} · ${localize(entry.short)} · ${localize(entry.date)}` : '';
    gallery.replaceChildren(
      ...storiesOf(data, group).map((story) => {
        const n = data.plates.indexOf(story) + 1;
        const button = el(
          'button',
          { type: 'button', class: 'rv-thumb', 'aria-pressed': String(story === plate) },
          el('span', { class: 'rv-thumb-frame' }, el('img', { class: 'rv-thumb-img', src: story.image.thumb ?? story.image.src, alt: '', loading: 'lazy', decoding: 'async' })),
          el('span', { class: 'rv-thumb-caption' }, el('span', { class: 'rv-thumb-number', 'aria-hidden': 'true' }, n), localize(story.short)),
        );
        button.addEventListener('click', () => choosePlate(story.id, { reveal: true }));
        thumbs.set(story.id, button);
        return el('li', {}, button);
      }),
    );
  }

  const detail = el('section', { class: 'rv-detail', 'aria-labelledby': 'rv-creature-title' });

  /** The story's picture with its numbered points on top (as on the life of Jesus). */
  function stagePlate() {
    const { width, height } = plateSize(plate);
    const svg = svgNode('svg', { class: 'rv-plate-svg', viewBox: `0 0 ${width} ${height}`, focusable: 'false', role: 'group', 'aria-label': localize(plate.picture) });
    svg.append(svgNode('image', { href: plate.image.src, width, height, preserveAspectRatio: 'xMidYMid slice' }), svgNode('rect', { class: 'rv-plate-edge', x: 1, y: 1, width: width - 2, height: height - 2 }));
    pins = plate.parts.map((part, index) => {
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
    });
    return svg;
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
    const part = plate.parts[n - 1];
    readout?.replaceChildren(
      el('span', { class: 'rv-number', 'aria-hidden': 'true' }, n),
      el('span', { class: 'rv-readout-body' }, el('b', {}, localize(part.title)), ' ', el('span', { class: 'rv-part-refs' }, richHtml(localize(part.refs))), el('span', { class: 'rv-readout-text' }, richHtml(localize(part.text)))),
    );
  }

  /** The pictures full screen, one story after another; the page follows the one last seen. */
  function openFullScreen() {
    openPictureViewer({
      pictures: data.plates.map((story) => {
        const { width, height } = plateSize(story);
        return {
          title: localize(story.title),
          label: localize(story.picture),
          image: { src: story.image.src, width, height },
          points: story.parts.map((part) => ({ at: part.at, title: localize(part.title) })),
          selected: story === plate ? point : 1,
          info: (n) => [el('p', { class: 'pic-refs' }, richHtml(localize(story.parts[n - 1].refs))), el('div', { class: 'pic-text' }, richHtml(localize(story.parts[n - 1].text)))],
          onSelect: (n) => {
            if (story === plate) showPoint(n);
          },
        };
      }),
      index: data.plates.indexOf(plate),
      onPicture: (i) => choosePlate(data.plates[i].id),
    });
  }

  function renderDetail() {
    const index = data.plates.indexOf(plate);
    const prev = data.plates[index - 1];
    const next = data.plates[index + 1];
    const { width, height } = plateSize(plate);
    const frame = el('div', { class: 'rv-plate' }, stagePlate(), fullScreenButton(() => openFullScreen()));
    frame.style.aspectRatio = `${width} / ${height}`;
    readout = el('figcaption', { class: 'rv-readout', 'aria-live': 'polite' });
    partItems = plate.parts.map((part, i) => {
      const n = i + 1;
      const button = el('button', { type: 'button', class: 'rv-part-button', 'aria-pressed': 'false' }, el('span', { class: 'rv-number', 'aria-hidden': 'true' }, n), el('span', { class: 'rv-part-title' }, localize(part.title)));
      const item = el('li', { class: 'rv-part' }, button, el('p', { class: 'rv-part-refs' }, richHtml(localize(part.refs))), el('p', { class: 'rv-part-text' }, richHtml(localize(part.text))));
      button.addEventListener('click', () => showPoint(n));
      return { item, button };
    });

    // The key verse, in the translation being read (the page may have moved on before it arrives).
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
        el('p', { class: 'statue-kicker' }, `${t('daniel.storyOf', { n: index + 1, total: data.plates.length })} · ${localize(groupOf(plate.group).title)} · ${localize(plate.chapter)}`),
        el('h2', { class: 'rv-title', id: 'rv-creature-title', tabindex: '-1' }, localize(plate.title)),
        el('p', { class: 'rv-summary' }, localize(plate.summary)),
        el('p', { class: 'rv-meta' }, el('span', { class: 'rv-where' }, el('b', {}, t('revelation.where')), ' ', richHtml(localize(plate.where)))),
      ),
      el(
        'div',
        { class: 'rv-stage' },
        el('figure', { class: 'rv-figure' }, frame, readout),
        el('div', { class: 'rv-parts-wrap' }, el('h3', { id: 'rv-parts-title' }, t('revelation.inPicture')), el('ol', { class: 'rv-parts', 'aria-labelledby': 'rv-parts-title' }, partItems.map((item) => item.item))),
      ),
      el('blockquote', { class: 'rv-verse' }, verseText, el('footer', {}, el('a', { href: verseHref(plate.verse) }, refLabel(ref)), credit)),
      el(
        'div',
        { class: 'rv-columns fe-columns' },
        plate.columns.map((paragraphs, i) => column(`dn-column-${i}`, i ? 'fe-second' : 'rv-bible', localize(data.columnTitles[i]), paragraphs)),
        column('rv-white-title', 'rv-white', t('revelation.white'), plate.white, el('p', { class: 'fe-level' }, levelPill(plate.level))),
      ),
      el('nav', { class: 'statue-pager', 'aria-label': t('daniel.stories') }, prev ? pagerButton(prev, `← ${localize(prev.short)}`) : el('span'), next ? pagerButton(next, `${localize(next.short)} →`) : el('span')),
    );
    showPoint(Math.min(point, plate.parts.length));
  }

  /** @param {{ reveal?: boolean }} [options]  reveal: bring the story into view and focus its title */
  function choosePlate(id, { reveal = false } = {}) {
    const next = data.plates.find((story) => story.id === id);
    if (!next) return;
    if (next !== plate) {
      plate = next;
      point = 1;
    }
    // A story from another chapter (the pager, the full-screen series) leaves the narrowed view.
    if (group && plate.group !== group) chooseGroup('');
    else updatePlate();
    if (reveal) bringIntoView(detail.querySelector('#rv-creature-title'));
  }

  function updatePlate() {
    report();
    for (const [id, button] of thumbs) button.setAttribute('aria-pressed', String(id === plate.id));
    renderDetail();
  }

  const storiesBand = band('dn-stories', t('daniel.storiesTitle'), null, el('p', { class: 'statue-intro' }, t('daniel.storiesIntro')), groupChips, galleryNote, gallery);

  /* -------- the statue and its kingdoms; the timeline; what survives -------- */

  statue = createStatueStudy({ data, places, basemap, partId, readingId, passageText, onChange: () => report() });
  const statueBand = band('dn-statue', localize(data.statue.title), data.statue.intro, statue.study);

  /* -------- Babylon outside the Bible -------- */

  const { babylon } = data;
  const evidenceItem = (item) => {
    const href = outsideHref(item.href);
    const line = (key) => el('p', { class: `lj-evidence-${key}` }, el('b', {}, `${localize(babylon.labels[key])}.`), ' ', richHtml(localize(item[key])));
    return el(
      'li',
      { class: 'lj-evidence-item' },
      el('h4', {}, localize(item.title)),
      el('p', { class: 'lj-evidence-when' }, localize(item.when)),
      line('says'),
      line('shows'),
      line('caution'),
      // Outside reading: with the sources, the only links on the page that leave the site.
      href && el('p', { class: 'lj-evidence-link' }, el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, localize(item.link))),
    );
  };
  const babylonBand = band(
    'dn-babylon',
    localize(babylon.title),
    babylon.intro,
    babylon.groups.map((entry) => [el('h3', { class: 'ln-subhead' }, localize(entry.title)), el('ul', { class: 'lj-evidence', role: 'list' }, entry.items.map(evidenceItem))]),
    el('h3', { class: 'ln-subhead' }, localize(babylon.agreeTitle)),
    el('ul', { class: 'ln-notice' }, babylon.agree.map((item) => el('li', {}, richHtml(localize(item))))),
    el('h3', { class: 'ln-subhead' }, localize(babylon.limitsTitle)),
    el('ul', { class: 'ln-notice' }, babylon.limits.map((item) => el('li', {}, richHtml(localize(item))))),
  );

  /* -------- research notes, the chapters to read, the sources -------- */

  const notes = el(
    'div',
    { class: 'statue-notes' },
    data.notes.items.map((note, index) =>
      el('details', { open: index === 0 }, el('summary', {}, el('h3', {}, localize(note.title))), el('div', { class: 'statue-note-body' }, richHtml(localize(note.body)))),
    ),
  );
  const readList = el(
    'ul',
    { class: 'statue-read' },
    data.groups.map((entry) => el('li', {}, entry.read.flatMap((text, i) => [i ? ', ' : '', el('a', { href: verseHref(text) }, refLabel(parseRef(text)))]), ' — ', localize(entry.title))),
  );
  const sources = el(
    'div',
    { class: 'statue-sources' },
    data.sources.groups.map((entry) => el('section', {}, el('h3', {}, localize(entry.title)), el('ul', { role: 'list' }, entry.items.map((item) => el('li', {}, richHtml(localize(item))))))),
  );

  /* -------- the page -------- */

  const jumps = [
    ['dn-chapters', t('daniel.jumpChapters')],
    ['dn-stories', t('daniel.jumpStories')],
    ['dn-statue', t('daniel.jumpStatue')],
    ['statue-timeline', t('statue.jumpTimeline')],
    ['dn-babylon', t('daniel.jumpBabylon')],
    ['statue-evidence', t('statue.jumpEvidence')],
    ['statue-research', t('statue.jumpResearch')],
    ['statue-sources', t('statue.jumpSources')],
  ];

  const element = el(
    'article',
    { class: 'page statue-page rv-page fe-page lj-page dn-page', 'aria-labelledby': 'view-title' },
    el(
      'div',
      { class: 'statue-topbar' },
      el('p', { class: 'back' }, el('a', { class: 'back-link', href: pageHref(PAGES.explore) }, el('span', { 'aria-hidden': 'true' }, '←'), t('explore.back'))),
      el('nav', { class: 'statue-jump', 'aria-label': t('page.onThisPage') }, el('ul', { role: 'list' }, jumps.map(([id, label]) => el('li', {}, el('a', { href: `#${id}`, 'data-jump': id }, label))))),
    ),
    el('section', { class: 'rv-hero', id: 'rv-top', tabindex: '-1', 'aria-labelledby': 'view-title' }, el('div', { class: 'rv-hero-top' }, mast, about)),
    band('dn-chapters', t('daniel.chaptersTitle'), null, el('p', { class: 'statue-intro' }, t('daniel.chaptersIntro')), groupCards),
    storiesBand,
    detail,
    statueBand,
    band('statue-timeline', localize(data.timeline.title), data.timeline.intro, statue.timeline.gantt, statue.timeline.tools, statue.timeline.list),
    babylonBand,
    band('statue-evidence', localize(data.evidence.title), data.evidence.intro, statue.evidence.tools, statue.evidence.grid),
    band('statue-research', localize(data.notes.title), data.notes.intro, notes),
    band('statue-read', t('daniel.read'), null, readList),
    band('statue-sources', localize(data.sources.title), data.sources.intro, sources),
    el('footer', { class: 'statue-footer' }, data.footer.map((paragraph) => el('p', {}, richHtml(localize(paragraph)))), el('p', {}, t('statue.mapCredits'))),
  );

  markGroup();
  renderGallery();
  updatePlate();

  // A link to a part of the statue with no story named (the statue's old address) opens at the statue.
  if (!rerender && params.part && !params.story) {
    globalThis.requestAnimationFrame?.(() => {
      if (alive) statueBand.querySelector('h2')?.scrollIntoView({ block: 'start' });
    });
  }

  return {
    element,
    destroy() {
      alive = false;
      statue.destroy();
    },
  };
}
