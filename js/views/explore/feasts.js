/**
 * #/explore/feasts: the feasts of the Bible.
 *
 * Fifteen plates, one for each holy day, feast or fast named in Scripture:
 * the Sabbath, the seven yearly feasts of Leviticus 23 with the eighth day,
 * the New Moon, the Sabbath year and the Jubilee, Purim, the Feast of
 * Dedication, the four fasts of Zechariah, and the feasts named in passing.
 *
 * The page is built like "The Animals of Revelation" and shares its styles
 * (css/revelation.css; what differs is in css/feasts.css). Choose a plate in
 * the gallery. The plate carries numbered points; a point and its entry in
 * the list beside it are one selection. Below: the key verse (in the
 * translation being read), then three columns: the Old Testament, the New
 * Testament, and what Ellen G. White wrote, marked by how much she wrote
 * ("level": detail, brief or none). Then the calendar of the year with the
 * dates each feast falls on (feast-calendar.js), a table of all of them, and
 * the sources.
 *
 * Content: data/study/explore/feasts.json, in English and Russian (the
 * Russian quotes the Synodal translation). Pictures: img/feasts/.
 * ?part=<feast> keeps the choice in the URL.
 */
import { chapterTitle, getLanguage, t } from '../../i18n.js';
import { formatRef, parseRef } from '../../research/refs.js';
import { pageHref, PAGES } from '../../router.js';
import { el } from '../../ui/dom.js';
import { fullScreenButton, openPictureViewer } from '../../ui/picture-viewer.js';
import { localize } from '../maps.js';
import { richHtml, verseHref } from '../templates/rich-html.js';
import { currentFeastYear, feastYear, formatSpan, today } from './feast-calendar.js';
import { plateSize, roman } from './revelation-animals.js';

const SVG = 'http://www.w3.org/2000/svg';
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const sideBySide = () => globalThis.matchMedia?.('(min-width: 60rem)').matches;
const refLabel = (ref) => formatRef(ref, chapterTitle);
// The date finder covers the years the fixed calendar can be trusted for.
export const YEARS = Object.freeze([1900, 2200]);

/** The feast with this id, or the first one. */
export function feastOf(data, id) {
  return data.feasts.find((feast) => feast.id === id) ?? data.feasts[0];
}

/** Only an https address becomes an outside link (the sources). */
export const outsideHref = (href) => (/^https:\/\/[^\s"'<>]+$/.test(href ?? '') ? href : null);

function svgNode(name, attributes = {}, ...children) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  node.append(...children);
  return node;
}

/**
 * @param {object} options
 * @param {object} options.data      the page's content
 * @param {string} options.partId    the feast to open (?part=…)
 * @param {(state: { part: string }) => void} options.onChange  to keep the URL in step
 * @param {(ref) => Promise<{ text, lang, name }|null>} options.passageText
 */
export function renderFeasts({ data, partId, onChange, passageText }) {
  let feast = feastOf(data, partId);
  let point = 1; // the selected numbered point of the plate on screen
  let alive = true;
  let pins = [];
  let partItems = [];
  let readout = null;

  const levelPill = (level) => el('span', { class: 'rv-level', 'data-level': level }, localize(data.levels[level]));
  const kindPill = (kind) => el('span', { class: 'fe-kind', 'data-kind': kind }, localize(data.kinds[kind]));
  const pilgrimPill = () => el('span', { class: 'fe-kind', 'data-kind': 'pilgrim' }, localize(data.pilgrim));

  /* -------- the top: title, the notes, the overview picture, the gallery -------- */

  const mast = el(
    'header',
    { class: 'statue-mast rv-mast' },
    el('p', { class: 'statue-eyebrow' }, localize(data.eyebrow)),
    el('h1', { class: 'view-title', id: 'view-title', tabindex: '-1' }, localize(data.title)),
    el('p', { class: 'statue-lede' }, localize(data.summary)),
    el('ul', { class: 'rv-legend', role: 'list', 'aria-label': t('feasts.kindLegend') }, Object.keys(data.kinds).map((kind) => el('li', {}, kindPill(kind))), el('li', {}, pilgrimPill())),
  );

  const about = el(
    'aside',
    { class: 'rv-about', 'aria-labelledby': 'fe-list-title' },
    el('h2', { id: 'fe-list-title' }, t('feasts.aboutList')),
    data.list.map((paragraph) => el('p', {}, richHtml(localize(paragraph)))),
    el('h2', {}, t('revelation.about')),
    data.about.map((paragraph) => el('p', {}, localize(paragraph))),
    el('ul', { class: 'rv-legend', role: 'list', 'aria-label': t('feasts.levelLegend') }, Object.keys(data.levels).map((level) => el('li', {}, levelPill(level)))),
  );

  const banner = data.banner && el('img', { class: 'fe-banner', src: data.banner.src, alt: localize(data.banner.alt), width: data.banner.width, height: data.banner.height, decoding: 'async' });

  const thumbs = new Map();
  const gallery = el(
    'ul',
    { class: 'rv-gallery', role: 'list', 'aria-label': t('revelation.plates') },
    data.feasts.map((entry, index) => {
      const button = el(
        'button',
        { type: 'button', class: 'rv-thumb', 'aria-pressed': 'false' },
        el('span', { class: 'rv-thumb-frame' }, el('img', { class: 'rv-thumb-img', src: entry.image.thumb ?? entry.image.src, alt: '', loading: 'lazy', decoding: 'async' })),
        el('span', { class: 'rv-thumb-caption' }, el('span', { class: 'rv-thumb-number', 'aria-hidden': 'true' }, roman(index + 1)), localize(entry.short)),
      );
      button.addEventListener('click', () => choose(entry.id, { reveal: true }));
      thumbs.set(entry.id, button);
      return el('li', {}, button);
    }),
  );

  /* -------- the selected feast: plate, points, verse, the three columns -------- */

  const detail = el('section', { class: 'rv-detail', 'aria-labelledby': 'rv-creature-title' });

  /** The picture with its numbered points on top. */
  function stagePlate() {
    const { width, height } = plateSize(feast);
    const svg = svgNode('svg', { class: 'rv-plate-svg', viewBox: `0 0 ${width} ${height}`, focusable: 'false', role: 'group', 'aria-label': localize(feast.picture) });
    svg.append(svgNode('image', { href: feast.image.src, width, height, preserveAspectRatio: 'xMidYMid slice' }), svgNode('rect', { class: 'rv-plate-edge', x: 1, y: 1, width: width - 2, height: height - 2 }));
    pins = feast.parts.map((part, index) => {
      const n = index + 1;
      const pin = svgNode(
        'g',
        { class: 'rv-pin', transform: `translate(${part.at[0]} ${part.at[1]})`, tabindex: '0', role: 'button', 'aria-pressed': 'false', 'aria-label': t('revelation.pointLabel', { n, title: localize(part.title) }) },
        svgNode('g', { class: 'rv-pin-mark' }, svgNode('circle', { class: 'rv-pin-hit', r: 22 }), svgNode('circle', { class: 'rv-pin-dot', r: 11.5 }), svgNode('text', { y: 4.3 }, String(n))),
      );
      pin.addEventListener('mouseenter', () => showPoint(n));
      pin.addEventListener('focus', () => showPoint(n));
      pin.addEventListener('click', () => showPoint(n, { reveal: true }));
      pin.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        showPoint(n, { reveal: true });
      });
      svg.append(pin);
      return pin;
    });
    return svg;
  }

  /** Select a numbered point: on the plate, in the list, and under the plate. */
  function showPoint(n, { reveal = false } = {}) {
    point = n;
    pins.forEach((pin, index) => {
      pin.classList.toggle('is-selected', index + 1 === n);
      pin.setAttribute('aria-pressed', String(index + 1 === n));
    });
    partItems.forEach(({ item, button }, index) => {
      item.classList.toggle('is-selected', index + 1 === n);
      button.setAttribute('aria-pressed', String(index + 1 === n));
    });
    const part = feast.parts[n - 1];
    readout.replaceChildren(
      el('span', { class: 'rv-number', 'aria-hidden': 'true' }, n),
      el('span', { class: 'rv-readout-body' }, el('b', {}, localize(part.title)), ' ', el('span', { class: 'rv-part-refs' }, richHtml(localize(part.refs))), el('span', { class: 'rv-readout-text' }, richHtml(localize(part.text)))),
    );
    if (reveal && sideBySide()) {
      const box = partItems[n - 1].item.getBoundingClientRect();
      if (box.top < 72 || box.bottom > globalThis.innerHeight - 8) partItems[n - 1].item.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
  }

  /**
   * The plate full screen (js/ui/picture-viewer.js): choosing a number there
   * shows its point; Previous / Next picture (↑ / ↓) go through the feasts,
   * and the page follows.
   */
  function openFullScreen() {
    const shown = data.feasts.filter((entry) => entry.image);
    openPictureViewer({
      pictures: shown.map((entry) => {
        const { width, height } = plateSize(entry);
        return {
          title: localize(entry.title),
          label: localize(entry.picture),
          image: { src: entry.image.src, width, height },
          points: entry.parts.map((part) => ({ at: part.at, title: localize(part.title) })),
          selected: entry === feast ? point : 1,
          info: (n) => {
            const part = entry.parts[n - 1];
            return [el('p', { class: 'pic-refs' }, richHtml(localize(part.refs))), el('div', { class: 'pic-text' }, richHtml(localize(part.text)))];
          },
          onSelect: (n) => {
            if (entry === feast) showPoint(n);
          },
        };
      }),
      index: shown.indexOf(feast),
      onPicture: (i) => choose(shown[i].id),
    });
  }

  function renderDetail() {
    const index = data.feasts.indexOf(feast);
    const prev = data.feasts[index - 1];
    const next = data.feasts[index + 1];
    const total = data.feasts.length;

    const { width, height } = plateSize(feast);
    const plateFrame = el('div', { class: 'rv-plate' }, stagePlate(), fullScreenButton(() => openFullScreen()));
    plateFrame.style.aspectRatio = `${width} / ${height}`;
    readout = el('figcaption', { class: 'rv-readout', 'aria-live': 'polite' });
    partItems = feast.parts.map((part, i) => {
      const n = i + 1;
      // The button holds only the name: the references and the text below it have links of their own.
      const button = el('button', { type: 'button', class: 'rv-part-button', 'aria-pressed': 'false' }, el('span', { class: 'rv-number', 'aria-hidden': 'true' }, n), el('span', { class: 'rv-part-title' }, localize(part.title)));
      const item = el('li', { class: 'rv-part' }, button, el('p', { class: 'rv-part-refs' }, richHtml(localize(part.refs))), el('p', { class: 'rv-part-text' }, richHtml(localize(part.text))));
      button.addEventListener('click', () => showPoint(n));
      button.addEventListener('focus', () => showPoint(n));
      item.addEventListener('mouseenter', () => showPoint(n));
      return { item, button };
    });

    // The key verse, in the translation being read.
    const ref = parseRef(feast.verse);
    const verseText = el('p', { class: 'rv-verse-text' });
    const credit = el('span', { class: 'rv-verse-credit' });
    const shown = feast;
    passageText(ref)
      .then((passage) => {
        if (!alive || shown !== feast || !passage) return;
        verseText.textContent = passage.text;
        if (passage.lang) verseText.lang = passage.lang;
        credit.textContent = passage.name;
      })
      .catch(() => {});

    const pagerButton = (target, label) => {
      const button = el('button', { type: 'button', class: 'statue-pager-button' }, label);
      button.addEventListener('click', () => choose(target.id, { reveal: true }));
      return button;
    };
    const column = (id, className, title, paragraphs, extra = null) =>
      el('section', { class: `rv-column ${className}`, 'aria-labelledby': id }, el('h3', { id }, title), paragraphs.map((paragraph) => el('p', {}, richHtml(localize(paragraph)))), extra);

    detail.dataset.level = feast.level;
    detail.replaceChildren(
      el(
        'header',
        { class: 'rv-head' },
        el('p', { class: 'statue-kicker' }, `${t('revelation.plateOf', { n: roman(index + 1), total: roman(total) })} · ${localize(feast.chapter)}`),
        el('h2', { class: 'rv-title', id: 'rv-creature-title', tabindex: '-1' }, localize(feast.title)),
        el('p', { class: 'fe-name' }, richHtml(localize(feast.name))),
        el('p', { class: 'rv-summary' }, localize(feast.summary)),
        el('p', { class: 'rv-meta' }, el('span', { class: 'rv-where' }, el('b', {}, t('feasts.when')), ' ', localize(feast.when)), kindPill(feast.kind), feast.pilgrim && pilgrimPill()),
        el('p', { class: 'rv-meta' }, el('span', { class: 'rv-where' }, el('b', {}, t('revelation.where')), ' ', richHtml(localize(feast.where)))),
      ),
      el(
        'div',
        { class: 'rv-stage' },
        el('figure', { class: 'rv-figure' }, plateFrame, readout),
        el('div', { class: 'rv-parts-wrap' }, el('h3', { id: 'rv-parts-title' }, t('revelation.inPicture')), el('ol', { class: 'rv-parts', 'aria-labelledby': 'rv-parts-title' }, partItems.map((entry) => entry.item))),
      ),
      el('blockquote', { class: 'rv-verse' }, verseText, el('footer', {}, el('a', { href: verseHref(feast.verse) }, refLabel(ref)), credit)),
      el(
        'div',
        { class: 'rv-columns fe-columns' },
        feast.columns.map((entry, i) => column(`fe-column-${i}`, i ? 'fe-second' : 'rv-bible', localize(entry.title), entry.text)),
        column('rv-white-title', 'rv-white', t('revelation.white'), feast.white, el('p', { class: 'fe-level' }, levelPill(feast.level))),
      ),
      feast.today && el('p', { class: 'rv-context fe-today' }, el('b', {}, t('feasts.today')), ' ', richHtml(localize(feast.today))),
      el('nav', { class: 'statue-pager', 'aria-label': t('revelation.plates') }, prev ? pagerButton(prev, `← ${localize(prev.short)}`) : el('span'), next ? pagerButton(next, `${localize(next.short)} →`) : el('span')),
    );
    showPoint(point);
  }

  /* -------- the sections below: calendar, table, sources -------- */

  const band = (id, title, intro, ...content) =>
    el('section', { class: 'statue-band rv-band', 'aria-labelledby': id }, el('h2', { id, tabindex: '-1' }, title), intro && el('p', { class: 'statue-intro' }, localize(intro)), ...content);

  /** A button that opens a feast's plate. */
  const feastButton = (id, ...content) => {
    const button = el('button', { type: 'button', class: 'fe-link' }, ...content);
    button.addEventListener('click', () => choose(id, { reveal: true }));
    return button;
  };

  const months = el(
    'ol',
    { class: 'fe-months', role: 'list' },
    data.calendar.months.map((month) =>
      el(
        'li',
        { class: 'fe-month' },
        el('p', { class: 'fe-month-n' }, t('feasts.month'), el('span', {}, month.n)),
        el('p', { class: 'fe-month-names' }, month.names.map((name, i) => [i ? ' · ' : '', el('b', {}, name.later ? `${localize(name.name)}*` : localize(name.name)), name.ref && [' ', el('span', { class: 'rv-part-refs' }, richHtml(localize(name.ref)))]])),
        el('p', { class: 'fe-month-modern' }, localize(month.modern)),
        el('p', { class: 'fe-month-season' }, localize(month.season)),
        month.feasts.length ? el('ul', { role: 'list' }, month.feasts.map((entry) => el('li', {}, feastButton(entry.id, el('b', {}, localize(entry.day)), el('span', {}, localize(entry.title)))))) : el('p', { class: 'fe-month-none' }, t('feasts.noFeast')),
      ),
    ),
  );

  // The date finder: the feasts of one year, spring to spring.
  let year = Math.min(Math.max(currentFeastYear(), YEARS[0]), YEARS[1]);
  const locale = () => (getLanguage() === 'ru' ? 'ru-RU' : 'en-US');
  const yearLabel = el('output', { class: 'fe-year', 'aria-live': 'polite' });
  const earlier = el('button', { type: 'button', class: 'statue-pager-button', 'aria-label': t('feasts.earlierLabel') }, `← ${t('feasts.earlier')}`);
  const later = el('button', { type: 'button', class: 'statue-pager-button', 'aria-label': t('feasts.laterLabel') }, `${t('feasts.later')} →`);
  const dateRows = el('tbody');
  const moons = el('p', { class: 'statue-intro fe-moons' });
  // "14 Nisan" with the month's name in the interface language.
  const jewishDate = (text) => text.replace(/[A-Z][a-z]+(?: II)?$/, (month) => t(`feasts.jewishMonth.${month}`));
  function drawYear() {
    const calendar = feastYear(year);
    const now = today();
    let marked = false;
    dateRows.replaceChildren(
      ...calendar.rows.map((row) => {
        // The feast under way, or else the next one, is marked.
        let state = '';
        if (row.to < now) state = 'past';
        else if (!marked) {
          state = row.from <= now ? 'now' : 'next';
          marked = true;
        }
        return el(
          'tr',
          { 'data-state': state },
          el('th', { scope: 'row' }, feastButton(row.id, t(`feasts.name.${row.name}`)), state === 'now' || state === 'next' ? el('span', { class: 'fe-flag' }, t(`feasts.${state}`)) : null),
          el('td', {}, t(`feasts.date.${row.name}`)),
          el('td', {}, jewishDate(row.jewishDate)),
          el('td', {}, formatSpan(row.from, row.to, locale())),
        );
      }),
    );
    yearLabel.textContent = t('feasts.yearSpan', { from: year, to: year + 1 });
    const format = (day) => new Date(day * 864e5).toLocaleDateString(locale(), { month: 'short', day: 'numeric', timeZone: 'UTC' });
    moons.replaceChildren(el('b', {}, t('feasts.newMoons')), ' ', calendar.moons.map(format).join(', '), '. ', t('feasts.jewishYears', { a: calendar.jewishYears[0], b: calendar.jewishYears[1] }));
    earlier.disabled = year <= YEARS[0];
    later.disabled = year >= YEARS[1];
  }
  earlier.addEventListener('click', () => {
    if (year > YEARS[0]) year -= 1;
    drawYear();
  });
  later.addEventListener('click', () => {
    if (year < YEARS[1]) year += 1;
    drawYear();
  });
  drawYear();
  const finder = el(
    'div',
    { class: 'fe-finder' },
    el('div', { class: 'fe-finder-head' }, el('h3', { id: 'fe-finder-title' }, t('feasts.finder')), el('div', { class: 'fe-finder-bar', role: 'group', 'aria-labelledby': 'fe-finder-title' }, earlier, yearLabel, later)),
    el(
      'div',
      { class: 'rv-scroll' },
      el(
        'table',
        { class: 'rv-key fe-dates', 'aria-labelledby': 'fe-finder-title' },
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('feasts.col.feast')), el('th', { scope: 'col' }, t('feasts.col.biblical')), el('th', { scope: 'col' }, t('feasts.col.jewish')), el('th', { scope: 'col' }, t('feasts.col.date')))),
        dateRows,
      ),
    ),
    moons,
    el('p', { class: 'statue-intro' }, localize(data.calendar.finderNote)),
  );

  const keyTable = el(
    'div',
    { class: 'rv-scroll' },
    el(
      'table',
      { class: 'rv-key' },
      el(
        'thead',
        {},
        el('tr', {}, el('th', { scope: 'col' }, t('feasts.col.name')), el('th', { scope: 'col' }, t('feasts.when')), el('th', { scope: 'col' }, t('feasts.col.length')), el('th', { scope: 'col' }, t('feasts.col.work')), el('th', { scope: 'col' }, t('feasts.col.text'))),
      ),
      el(
        'tbody',
        {},
        data.key.rows.map((row) =>
          el('tr', {}, el('th', { scope: 'row' }, feastButton(row.id, localize(row.title))), el('td', {}, localize(row.when)), el('td', {}, localize(row.length)), el('td', {}, localize(row.work)), el('td', { class: 'rv-key-refs' }, richHtml(localize(row.refs)))),
        ),
      ),
    ),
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
    ['rv-top', t('revelation.jumpPlates')],
    ['fe-calendar', t('feasts.jumpCalendar')],
    ['fe-key', t('feasts.jumpKey')],
    ['fe-sources', t('revelation.jumpSources')],
  ];

  const element = el(
    'article',
    { class: 'page statue-page rv-page fe-page', 'aria-labelledby': 'view-title' },
    el(
      'div',
      { class: 'statue-topbar' },
      el('p', { class: 'back' }, el('a', { class: 'back-link', href: pageHref(PAGES.explore) }, el('span', { 'aria-hidden': 'true' }, '←'), t('explore.back'))),
      el('nav', { class: 'statue-jump', 'aria-label': t('page.onThisPage') }, el('ul', { role: 'list' }, jumps.map(([id, label]) => el('li', {}, el('a', { href: `#${id}`, 'data-jump': id }, label))))),
    ),
    el('section', { class: 'rv-hero', id: 'rv-top', tabindex: '-1', 'aria-labelledby': 'view-title' }, el('div', { class: 'rv-hero-top' }, mast, about), banner, gallery),
    detail,
    band('fe-calendar', localize(data.calendar.title), data.calendar.intro, months, el('p', { class: 'statue-intro' }, localize(data.calendar.note)), finder),
    band('fe-key', localize(data.key.title), data.key.intro, keyTable, el('p', { class: 'statue-intro' }, richHtml(localize(data.key.note)))),
    band('fe-sources', localize(data.sources.title), data.sources.intro, sources),
    el('footer', { class: 'statue-footer' }, data.footer.map((paragraph) => el('p', {}, localize(paragraph)))),
  );

  /* -------- choosing a feast -------- */

  /** @param {{ reveal?: boolean }} [options]  reveal: bring the feast into view and focus its title */
  function choose(id, { reveal = false } = {}) {
    const next = data.feasts.find((entry) => entry.id === id);
    if (!next) return;
    if (next !== feast) {
      feast = next;
      point = 1;
    }
    update();
    if (reveal) {
      const title = detail.querySelector('#rv-creature-title');
      title?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      title?.focus({ preventScroll: true });
    }
  }

  function update() {
    onChange({ part: feast.id });
    for (const [id, button] of thumbs) button.setAttribute('aria-pressed', String(id === feast.id));
    renderDetail();
  }

  update();

  return {
    element,
    destroy() {
      alive = false;
    },
  };
}
