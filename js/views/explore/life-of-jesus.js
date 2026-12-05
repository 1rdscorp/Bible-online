/**
 * #/explore/life-of-jesus: the life of Jesus, from Bethlehem to the ascension.
 *
 * Six parts, on one page:
 *
 * 1. Eight parts of His life. Choosing one narrows the stories below to that
 *    part and shows its road on the map; choosing it again shows everything.
 * 2. A map of every place the Gospels say He visited (js/geo/map.js), on the
 *    detailed basemap. A place's card lists the stories that happened there.
 *    "Jerusalem, close up" zooms far in: the places of the last week lie
 *    within a short walk of each other. A few places Scripture names but does
 *    not locate are the page's own (data.map.places[].own), not the
 *    gazetteer's.
 * 3. The key stories, built like "The Lineage of Jesus" (css/revelation.css,
 *    css/lineage.css): a picture, its numbered points, the key verse in the
 *    translation being read, two Bible columns and Ellen G. White's column.
 *    A story whose picture has not been supplied shows a framed slot with
 *    the scene and a ready image prompt; once `image` and each point's `at`
 *    are set in the data, the picture and its points appear with no change
 *    here.
 * 4. Everything in order: a harmony of the four Gospels as a table.
 * 5. The Twelve Apostles: a card for each, and the four lists side by side.
 * 6. What writers outside the Bible said, and what archaeology has found.
 *
 * Content: data/study/explore/life-of-jesus.json, in English and Russian.
 * ?part=<story>&period=<part of His life>&person=<apostle> keep the choices
 * in the URL.
 */
import { getBook } from '../../canon.js';
import { createMapView } from '../../geo/map.js';
import { bookName, chapterTitle, t } from '../../i18n.js';
import { formatRef, parseRef } from '../../research/refs.js';
import { pageHref, PAGES } from '../../router.js';
import { el } from '../../ui/dom.js';
import { fullScreenButton, openPictureViewer } from '../../ui/picture-viewer.js';
import { localize, placeName } from '../maps.js';
import { refHref, richHtml, verseHref } from '../templates/rich-html.js';
import { outsideHref } from './feasts.js';
import { plateSize, roman } from './revelation-animals.js';

const SVG = 'http://www.w3.org/2000/svg';
const GOSPELS = ['MAT', 'MRK', 'LUK', 'JHN'];
/** How far the map may zoom in: Jerusalem's places are a few hundred metres apart. */
export const MAX_ZOOM = 64;
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const refLabel = (ref) => formatRef(ref, chapterTitle);

/* -------- the page's arithmetic (pure: tests/life-of-jesus.test.js checks it) -------- */

/** The story with this id, or the first one. */
export function storyOf(data, id) {
  return data.plates.find((plate) => plate.id === id) ?? data.plates[0];
}

/** The stories of one part of His life, or all of them. */
export function storiesOf(data, period = '') {
  return period ? data.plates.filter((plate) => plate.period === period) : data.plates;
}

/** The apostle with this id, or the first one. */
export function apostleOf(data, id) {
  return data.apostles.people.find((person) => person.id === id) ?? data.apostles.people[0];
}

/**
 * The places to show for one part of His life: the stops of its road, and
 * wherever its stories and events happened. With no part: every place that
 * is not a close-up one (data.map.places[].local: the places inside
 * Jerusalem).
 */
export function placesOf(data, period = '') {
  if (!period) return data.map.places.filter((place) => !place.local).map((place) => place.id);
  const stops = data.map.journeys.find((entry) => entry.id === period)?.stops ?? [];
  const known = new Map(data.map.places.map((place) => [place.id, place]));
  const ids = [...stops, ...storiesOf(data, period).flatMap((plate) => plate.places), ...data.harmony.rows.filter((row) => row.period === period && row.place).map((row) => row.place)];
  // A close-up place is drawn only where the road itself stops at it: at the scale of the country it would sit on Jerusalem's marker.
  // And a road among the close-up places (the last week) leaves the city's own marker out: there it would stand for no one place.
  const close = stops.some((id) => known.get(id)?.local) && stops.every((id) => known.get(id)?.local);
  return [...new Set(ids)].filter((id) => known.has(id) && (!known.get(id).local || stops.includes(id)) && !(close && id === data.map.city));
}

/** [west, south, east, north] around these places, with a margin in proportion to their spread. */
export function frameOf(points, share = 0.18, least = 0.004) {
  const lons = points.map((place) => place.lon);
  const lats = points.map((place) => place.lat);
  const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const margin = Math.max(least, (east - west) * share, (north - south) * share);
  return [west - margin, south - margin, east + margin, north + margin];
}

/** A row's references by Gospel: { MAT: [...], MRK: [...], LUK: [...], JHN: [...], other: [...] }. */
export function refsByGospel(refs) {
  const out = { MAT: [], MRK: [], LUK: [], JHN: [], other: [] };
  for (const ref of refs) (out[ref.split(' ')[0]] ?? out.other).push(ref);
  return out;
}

/** "MAT 3:13-17" → "3:13–17": a reference without its book, for a table column that names the book. */
export const shortRef = (ref) => ref.slice(ref.indexOf(' ') + 1).replace(/-/g, '–');

function svgNode(name, attributes = {}, ...children) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) if (value !== null && value !== undefined && value !== false) node.setAttribute(key, String(value));
  node.append(...children.filter(Boolean));
  return node;
}

/**
 * @param {object} options
 * @param {object} options.data      the page's content
 * @param {object} options.places    data/geo/places.json "places"
 * @param {object} options.basemap   the detailed basemap (the page's listing asks for it)
 * @param {string} options.partId    the story to open (?part=…)
 * @param {object} [options.params]  the rest of the query (?period=…&person=…)
 * @param {(state: object) => void} options.onChange  to keep the URL in step
 * @param {(ref) => Promise<{ text, lang, name }|null>} options.passageText
 */
export function renderLifeOfJesus({ data, places, basemap, partId, params = {}, onChange, passageText }) {
  const periodIds = data.periods.map((entry) => entry.id);
  let plate = storyOf(data, partId);
  let period = periodIds.includes(params.period) ? params.period : '';
  let person = apostleOf(data, params.person);
  let closeUp = false;
  let shownIds = new Set(); // the places the map is showing now
  let point = 1;
  let alive = true;
  let pins = [];
  let partItems = [];
  let readout = null;

  const periodOf = (id) => data.periods.find((entry) => entry.id === id);
  const levelPill = (level) => el('span', { class: 'rv-level', 'data-level': level }, localize(data.levels[level]));
  const band = (id, title, intro, ...content) =>
    el('section', { class: 'statue-band rv-band', 'aria-labelledby': id }, el('h2', { id, tabindex: '-1' }, title), intro && el('p', { class: 'statue-intro' }, richHtml(localize(intro))), ...content);
  const bringIntoView = (node) => {
    node?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    node?.focus({ preventScroll: true });
  };
  const refList = (refs) => {
    const parsed = refs.map(parseRef).filter(Boolean);
    return parsed.length > 0 && el('ul', { class: 'place-verses', role: 'list' }, parsed.map((ref) => el('li', {}, el('a', { href: refHref(ref) }, refLabel(ref)))));
  };
  const state = () => ({ part: plate.id, period, person: person.id === data.apostles.people[0].id ? '' : person.id });

  /* -------- the top -------- */

  // The picture above the title: until it is supplied (data.banner.src), its slot and prompt.
  const banner = data.banner.src
    ? el('img', { class: 'ln-banner', src: data.banner.src, alt: localize(data.banner.alt), width: data.banner.width, height: data.banner.height, decoding: 'async' })
    : el('div', { class: 'lj-banner' }, slot('', localize(data.banner.alt), data.banner.prompt, 'lj-banner-slot'));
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
    { class: 'rv-about', 'aria-labelledby': 'lj-about-title' },
    el('h2', { id: 'lj-about-title' }, t('life.aboutGospels')),
    data.intro.map((paragraph) => el('p', {}, richHtml(localize(paragraph)))),
    el('h2', {}, t('revelation.about')),
    data.about.map((paragraph) => el('p', {}, localize(paragraph))),
    el('ul', { class: 'rv-legend', role: 'list', 'aria-label': t('life.levelLegend') }, Object.keys(data.levels).map((level) => el('li', {}, levelPill(level)))),
  );

  /* -------- the parts of His life -------- */

  // The same choice is offered in three places (the cards, above the map, above the stories): one state, three sets of buttons.
  const periodButtons = [];
  const periodChips = (label) =>
    el(
      'div',
      { class: 'ln-show-group lj-chips', role: 'group', 'aria-label': label },
      ['', ...periodIds].map((id) => {
        const button = el('button', { type: 'button', class: 'ln-show', 'aria-pressed': 'false' }, id ? localize(periodOf(id).short) : t('life.allParts'));
        button.addEventListener('click', () => choosePeriod(id));
        periodButtons.push([id, button]);
        return button;
      }),
    );
  const periodCards = el(
    'ol',
    { class: 'lj-periods', role: 'list' },
    data.periods.map((entry, index) => {
      const count = storiesOf(data, entry.id).length;
      const button = el(
        'button',
        { type: 'button', class: 'lj-period', 'aria-pressed': 'false' },
        el('span', { class: 'lj-period-no', 'aria-hidden': 'true' }, roman(index + 1)),
        el('span', { class: 'lj-period-title' }, localize(entry.title)),
        el('span', { class: 'lj-period-date' }, localize(entry.date)),
        el('span', { class: 'lj-period-text' }, richHtml(localize(entry.text))),
        el('span', { class: 'lj-period-count' }, t('life.storyCount', { n: count })),
      );
      // A second press on the chosen part shows the whole life again.
      button.addEventListener('click', () => choosePeriod(period === entry.id ? '' : entry.id, { reveal: true }));
      periodButtons.push([entry.id, button]);
      return el('li', {}, button);
    }),
  );

  const markPeriod = () => {
    for (const [key, button] of periodButtons) button.setAttribute('aria-pressed', String(key === period));
  };

  /** @param {{ reveal?: boolean }} [options]  reveal: bring the map into view */
  function choosePeriod(id, { reveal = false } = {}) {
    period = id;
    closeUp = false;
    markPeriod();
    // A story outside the chosen part gives way to the part's first.
    if (period && plate.period !== period) {
      plate = storiesOf(data, period)[0] ?? plate;
      point = 1;
    }
    renderGallery();
    updatePlate();
    showJourney();
    if (reveal && period) bringIntoView(mapBand.querySelector('h2'));
  }

  /* -------- the map -------- */

  const mapPlaces = { ...places };
  const notes = new Map();
  for (const entry of data.map.places) {
    const base = entry.own ? { ...entry.own, verses: entry.refs, score: 500 } : places[entry.id];
    if (!base) continue;
    // The page's own name for a place, where the gazetteer's would mislead or has no Russian.
    mapPlaces[entry.id] = { ...base, name: entry.name ?? base.name, ru: entry.ru ?? base.ru };
    notes.set(entry.id, entry);
  }
  const nameOf = (id) => placeName(mapPlaces[id]);
  const placeCard = el('div', { class: 'place-details statue-place', 'aria-live': 'polite' });
  const map = createMapView({
    map: {
      id: 'life-of-jesus',
      bounds: data.map.bounds,
      places: placesOf(data),
      labels: data.map.labels,
      maxZoom: MAX_ZOOM,
      routes: data.map.journeys.map((journey) => ({ id: journey.id, title: periodOf(journey.id).title, ref: journey.ref, stops: journey.stops.filter((id) => mapPlaces[id]) })),
    },
    basemap,
    places: mapPlaces,
    nameOf: placeName,
    localize,
    label: t('life.mapLabel'),
    details: placeCard,
    allPlacesOption: false,
    onSelect: (id) => showPlace(id),
  });

  function showPlace(id) {
    map.select(id);
    const entry = notes.get(id);
    if (!entry) {
      placeCard.replaceChildren(el('p', { class: 'place-hint' }, t('life.pickPlace')));
      return;
    }
    const here = data.plates.filter((story) => story.places.includes(id));
    placeCard.replaceChildren(
      ...[
        el('h4', { class: 'place-name' }, nameOf(id)),
        el('p', {}, localize(entry.note)),
        refList(entry.refs),
        here.length > 0 && el('p', { class: 'lj-here' }, el('b', {}, t('life.storiesHere')), ' ', here.map((story, i) => [i ? ' · ' : '', storyButton(story)])),
      ].filter(Boolean),
    );
  }

  const journeyNote = el('figcaption', { class: 'statue-map-note', 'aria-live': 'polite' });
  const closeUpButton = el('button', { type: 'button', class: 'ln-show lj-close-up', 'aria-pressed': 'false' }, localize(data.map.jerusalemLabel));
  closeUpButton.addEventListener('click', () => {
    closeUp = !closeUp;
    showJourney();
  });

  /** The map for the chosen part of His life (or the whole of it), or Jerusalem close up. */
  function showJourney() {
    const journey = data.map.journeys.find((entry) => entry.id === period);
    closeUpButton.setAttribute('aria-pressed', String(closeUp));
    map.setRoutes(journey ? [journey.id] : []);
    if (closeUp) {
      // Every place inside the close-up frame, but for the city's own marker, which would sit on the temple's.
      const [west, south, east, north] = data.map.jerusalem;
      const inside = data.map.places.filter((entry) => {
        const place = mapPlaces[entry.id];
        return place && entry.id !== data.map.city && place.lon >= west && place.lon <= east && place.lat >= south && place.lat <= north;
      });
      shownIds = new Set(inside.map((entry) => entry.id));
      map.setPlaces([...shownIds]);
      map.fitBounds(data.map.jerusalem, { padding: 30 });
    } else {
      shownIds = new Set(placesOf(data, period));
      map.setPlaces([...shownIds]);
      map.fitBounds(journey ? frameOf(journey.stops.map((id) => mapPlaces[id]).filter(Boolean)) : data.map.bounds, { padding: 34 });
    }
    journeyNote.replaceChildren(
      ...(journey ? [el('b', {}, `${localize(periodOf(journey.id).title)}.`), ' ', localize(journey.text), ' ', el('span', { class: 'rv-part-refs' }, richHtml(localize(journey.refs))), ' '] : []),
      el('span', { class: 'lj-map-caveat' }, closeUp || [...shownIds].every((id) => notes.get(id)?.local) ? richHtml(localize(data.map.closeNote)) : localize(data.map.note)),
    );
    showPlace(null);
  }

  /** A place's name as a button that finds it on the map. */
  const placeButton = (id) => {
    const button = el('button', { type: 'button', class: 'fe-link' }, nameOf(id));
    button.addEventListener('click', () => {
      if (!shownIds.has(id)) {
        // A place inside Jerusalem is drawn close up; any other, on the map of the part it belongs to or of the whole life.
        closeUp = Boolean(notes.get(id)?.local);
        if (!closeUp && period && !placesOf(data, period).includes(id)) {
          period = '';
          markPeriod();
          renderGallery();
          onChange(state());
        }
        showJourney();
      }
      showPlace(id);
      bringIntoView(mapBand.querySelector('h2'));
    });
    return button;
  };

  const mapBand = band(
    'lj-map',
    localize(data.map.title),
    data.map.intro,
    el('figure', { class: 'statue-map lj-map-figure' }, el('div', { class: 'lj-map-controls' }, periodChips(t('life.parts')), closeUpButton), map.element, placeCard, journeyNote),
  );

  /* -------- the stories -------- */

  const thumbs = new Map();
  const gallery = el('ul', { class: 'rv-gallery', role: 'list', 'aria-label': t('life.stories') });
  const galleryNote = el('p', { class: 'statue-intro lj-gallery-note', 'aria-live': 'polite' });
  const storyButton = (story) => {
    const button = el('button', { type: 'button', class: 'fe-link' }, localize(story.short));
    button.addEventListener('click', () => choosePlate(story.id, { reveal: true }));
    return button;
  };

  function renderGallery() {
    thumbs.clear();
    const shown = storiesOf(data, period);
    galleryNote.textContent = period ? `${localize(periodOf(period).title)} · ${localize(periodOf(period).date)}` : '';
    gallery.replaceChildren(
      ...shown.map((entry) => {
        const n = data.plates.indexOf(entry) + 1;
        const frame = entry.image
          ? el('img', { class: 'rv-thumb-img', src: entry.image.thumb ?? entry.image.src, alt: '', loading: 'lazy', decoding: 'async' })
          : el('span', { class: 'ln-thumb-empty', 'aria-hidden': 'true' }, n);
        const button = el(
          'button',
          { type: 'button', class: 'rv-thumb', 'aria-pressed': String(entry === plate) },
          el('span', { class: 'rv-thumb-frame' }, frame),
          el('span', { class: 'rv-thumb-caption' }, el('span', { class: 'rv-thumb-number', 'aria-hidden': 'true' }, n), localize(entry.short)),
        );
        button.addEventListener('click', () => choosePlate(entry.id, { reveal: true }));
        thumbs.set(entry.id, button);
        return el('li', {}, button);
      }),
    );
  }

  const detail = el('section', { class: 'rv-detail', 'aria-labelledby': 'rv-creature-title' });

  /** The supplied picture with its numbered points on top (as on the lineage page). */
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
  function slot(number, scene, prompt, className = '') {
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
      el('div', { class: `ln-slot ${className}`, role: 'img', 'aria-label': `${t('lineage.slot.label')}: ${scene}` }, el('p', { class: 'ln-slot-no', 'aria-hidden': 'true' }, number), el('p', { class: 'ln-slot-label' }, t('lineage.slot.label')), el('p', { class: 'ln-slot-scene' }, scene)),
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

  /** The picture full screen (js/ui/picture-viewer.js), going through the stories that have one. */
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
      figure = el('div', { class: 'rv-figure' }, slot(index + 1, localize(plate.picture), `${plate.prompt} ${data.promptStyle}`));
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
    const onMap = plate.places.filter((id) => notes.has(id));
    const entry = periodOf(plate.period);

    detail.dataset.level = plate.level;
    detail.replaceChildren(
      el(
        'header',
        { class: 'rv-head' },
        el('p', { class: 'statue-kicker' }, `${t('life.storyOf', { n: index + 1, total: data.plates.length })} · ${localize(entry.title)} · ${localize(plate.chapter)}`),
        el('h2', { class: 'rv-title', id: 'rv-creature-title', tabindex: '-1' }, localize(plate.title)),
        el('p', { class: 'rv-summary' }, localize(plate.summary)),
        el('p', { class: 'rv-meta' }, el('span', { class: 'rv-where' }, el('b', {}, t('revelation.where')), ' ', richHtml(localize(plate.where)))),
        onMap.length > 0 && el('p', { class: 'rv-meta lj-on-map' }, el('b', {}, t('life.onMap')), ' ', onMap.map((id, i) => [i ? ', ' : '', placeButton(id)])),
      ),
      el(
        'div',
        { class: 'rv-stage' },
        figure,
        el('div', { class: 'rv-parts-wrap' }, el('h3', { id: 'rv-parts-title' }, plate.image ? t('revelation.inPicture') : t('life.keyPoints')), el('ol', { class: 'rv-parts', 'aria-labelledby': 'rv-parts-title' }, partItems.map((item) => item.item))),
      ),
      el('blockquote', { class: 'rv-verse' }, verseText, el('footer', {}, el('a', { href: verseHref(plate.verse) }, refLabel(ref)), credit)),
      el(
        'div',
        { class: 'rv-columns fe-columns' },
        plate.columns.map((paragraphs, i) => column(`lj-column-${i}`, i ? 'fe-second' : 'rv-bible', localize(data.columnTitles[i]), paragraphs)),
        column('rv-white-title', 'rv-white', t('revelation.white'), plate.white, el('p', { class: 'fe-level' }, levelPill(plate.level))),
      ),
      el('nav', { class: 'statue-pager', 'aria-label': t('life.stories') }, prev ? pagerButton(prev, `← ${localize(prev.short)}`) : el('span'), next ? pagerButton(next, `${localize(next.short)} →`) : el('span')),
    );
    showPoint(Math.min(point, plate.parts.length));
  }

  /** @param {{ reveal?: boolean }} [options]  reveal: bring the story into view and focus its title */
  function choosePlate(id, { reveal = false } = {}) {
    const next = data.plates.find((entry) => entry.id === id);
    if (!next) return;
    if (next !== plate) {
      plate = next;
      point = 1;
    }
    // A story from another part of His life (the pager, the table, a place's card) leaves the narrowed view.
    if (period && plate.period !== period) {
      choosePeriod('');
    } else updatePlate();
    if (reveal) bringIntoView(detail.querySelector('#rv-creature-title'));
  }

  function updatePlate() {
    onChange(state());
    for (const [id, button] of thumbs) button.setAttribute('aria-pressed', String(id === plate.id));
    renderDetail();
  }

  /* -------- everything in order -------- */

  function harmonyTable() {
    const head = el(
      'thead',
      {},
      el('tr', {}, el('th', { scope: 'col' }, t('life.col.event')), GOSPELS.map((id) => el('th', { scope: 'col' }, bookName(getBook(id)))), el('th', { scope: 'col' }, t('revelation.where')), el('th', { scope: 'col' }, t('life.col.white'))),
    );
    const cell = (refs) =>
      el(
        'td',
        {},
        refs.map((text, i) => {
          const ref = parseRef(text);
          return [i ? el('br') : null, ref ? el('a', { href: refHref(ref) }, shortRef(text)) : shortRef(text)];
        }),
      );
    let n = 0;
    const bodies = data.periods.map((entry, index) =>
      el(
        'tbody',
        {},
        el('tr', { class: 'lj-order-part' }, el('th', { scope: 'rowgroup', colspan: '7' }, `${roman(index + 1)}. ${localize(entry.title)} · ${localize(entry.date)}`)),
        data.harmony.rows
          .filter((row) => row.period === entry.id)
          .map((row) => {
            n += 1;
            const refs = refsByGospel(row.refs);
            const story = row.plate && data.plates.find((item) => item.id === row.plate);
            const title = localize(row.title);
            let name = title;
            if (story) {
              name = el('button', { type: 'button', class: 'fe-link lj-order-story', title: t('life.openStory', { title: localize(story.short) }) }, title);
              name.addEventListener('click', () => choosePlate(story.id, { reveal: true }));
            }
            const other = refs.other.map(parseRef).filter(Boolean);
            return el(
              'tr',
              {},
              el('th', { scope: 'row' }, el('span', { class: 'lj-order-no', 'aria-hidden': 'true' }, n), name, other.length > 0 && el('span', { class: 'rv-part-refs lj-order-other' }, other.map((ref, i) => [i ? ' · ' : '', el('a', { href: refHref(ref) }, refLabel(ref))]))),
              GOSPELS.map((id) => cell(refs[id])),
              el('td', {}, row.place && notes.has(row.place) ? placeButton(row.place) : ''),
              el('td', { class: 'lj-order-white' }, richHtml((row.white ?? []).map((page) => `<span class="cite-ref">DA ${page}</span>`).join(' '))),
            );
          }),
      ),
    );
    return el('div', { class: 'tscroll' }, el('table', { class: 'ln-table lj-order' }, el('caption', { class: 'visually-hidden' }, localize(data.harmony.title)), head, bodies));
  }

  /* -------- the Twelve -------- */

  const apostles = data.apostles;
  const apostleButtons = new Map();
  const apostleCard = el('div', { class: 'lj-apostle-card', 'aria-live': 'polite' });
  const apostleGrid = el(
    'ol',
    { class: 'lj-apostles', role: 'list' },
    apostles.people.map((entry, index) => {
      const button = el('button', { type: 'button', class: 'lj-apostle', 'aria-pressed': 'false' }, el('span', { class: 'lj-apostle-no', 'aria-hidden': 'true' }, index + 1), el('span', { class: 'lj-apostle-name' }, localize(entry.name)), el('span', { class: 'lj-apostle-also' }, localize(entry.also)));
      button.addEventListener('click', () => chooseApostle(entry.id, { reveal: true }));
      apostleButtons.set(entry.id, button);
      return el('li', {}, button);
    }),
  );

  function renderApostle() {
    const index = apostles.people.indexOf(person);
    const figure = person.image
      ? el('img', { class: 'lj-apostle-img', src: person.image.src, alt: localize(person.picture), width: person.image.width, height: person.image.height, loading: 'lazy', decoding: 'async' })
      : slot(index + 1, localize(person.picture), `${person.prompt} ${apostles.promptStyle}`, 'lj-portrait-slot');
    const part = (label, text) => localize(text) && el('p', { class: 'lj-apostle-part' }, el('b', {}, label), ' ', richHtml(localize(text)));
    apostleCard.replaceChildren(
      el('div', { class: 'lj-apostle-figure' }, figure),
      el(
        'div',
        { class: 'lj-apostle-body' },
        el('p', { class: 'statue-kicker' }, localize(person.also)),
        el('h3', { class: 'ln-card-name', id: 'lj-apostle-name', tabindex: '-1' }, localize(person.name)),
        el('p', { class: 'ln-card-note' }, localize(person.summary)),
        el('h4', { class: 'lj-apostle-head' }, t('life.inGospels')),
        el('ul', { class: 'lj-apostle-facts' }, person.facts.map((fact) => el('li', {}, richHtml(localize(fact.text)), ' ', el('span', { class: 'rv-part-refs' }, richHtml(localize(fact.refs)))))),
        part(t('life.afterwards'), person.later),
        part(t('life.tradition'), person.tradition),
        el('section', { class: 'rv-column rv-white lj-apostle-white', 'aria-labelledby': 'lj-apostle-white' }, el('h4', { id: 'lj-apostle-white' }, t('revelation.white')), el('p', {}, richHtml(localize(person.white))), el('p', { class: 'fe-level' }, levelPill(person.level))),
      ),
    );
  }

  /** @param {{ reveal?: boolean }} [options] */
  function chooseApostle(id, { reveal = false } = {}) {
    person = apostleOf(data, id);
    for (const [key, button] of apostleButtons) button.setAttribute('aria-pressed', String(key === person.id));
    renderApostle();
    onChange(state());
    if (reveal) bringIntoView(apostleCard.querySelector('#lj-apostle-name'));
  }

  const apostleName = (id) => {
    const button = el('button', { type: 'button', class: 'fe-link' }, localize(apostleOf(data, id).name));
    button.addEventListener('click', () => chooseApostle(id, { reveal: true }));
    return button;
  };
  const longest = Math.max(...apostles.lists.map((list) => list.order.length));
  const listsTable = el(
    'div',
    { class: 'tscroll' },
    el(
      'table',
      { class: 'ln-table lj-lists' },
      el('thead', {}, el('tr', {}, el('td', {}), apostles.lists.map((list) => el('th', { scope: 'col' }, el('a', { href: verseHref(list.ref) }, refLabel(parseRef(list.ref))))))),
      el(
        'tbody',
        {},
        Array.from({ length: longest }, (_, row) =>
          el('tr', { class: row % 4 === 0 ? 'lj-lists-four' : null }, el('th', { scope: 'row' }, row + 1), apostles.lists.map((list) => el('td', {}, list.order[row] ? apostleName(list.order[row]) : '—'))),
        ),
      ),
    ),
  );

  /* -------- outside the Bible -------- */

  const evidence = data.evidence;
  const evidenceItem = (item) => {
    const href = outsideHref(item.href);
    const line = (key) => localize(item[key]) && el('p', { class: `lj-evidence-${key}` }, el('b', {}, `${localize(evidence.labels[key])}.`), ' ', richHtml(localize(item[key])));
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
  const evidenceBand = band(
    'lj-evidence',
    localize(evidence.title),
    evidence.intro,
    evidence.groups.map((group) => [el('h3', { class: 'ln-subhead' }, localize(group.title)), el('ul', { class: 'lj-evidence', role: 'list' }, group.items.map(evidenceItem))]),
    el('h3', { class: 'ln-subhead' }, localize(evidence.agreeTitle)),
    el('ul', { class: 'ln-notice' }, evidence.agree.map((item) => el('li', {}, richHtml(localize(item))))),
    el('h3', { class: 'ln-subhead' }, localize(evidence.limitsTitle)),
    el('p', { class: 'statue-intro' }, richHtml(localize(evidence.limits))),
  );

  /* -------- the sources, and the page -------- */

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
          (group.links ?? []).map((link) => {
            const href = outsideHref(link.href);
            return el('li', {}, href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, localize(link.title)) : localize(link.title));
          }),
        ),
      ),
    ),
  );

  const jumps = [
    ['lj-parts', t('life.jumpParts')],
    ['lj-map', t('life.jumpMap')],
    ['lj-stories', t('life.jumpStories')],
    ['lj-order', t('life.jumpOrder')],
    ['lj-apostles', t('life.jumpApostles')],
    ['lj-evidence', t('life.jumpEvidence')],
    ['lj-sources', t('revelation.jumpSources')],
  ];

  const element = el(
    'article',
    { class: 'page statue-page rv-page fe-page lj-page', 'aria-labelledby': 'view-title' },
    el(
      'div',
      { class: 'statue-topbar' },
      el('p', { class: 'back' }, el('a', { class: 'back-link', href: pageHref(PAGES.explore) }, el('span', { 'aria-hidden': 'true' }, '←'), t('explore.back'))),
      el('nav', { class: 'statue-jump', 'aria-label': t('page.onThisPage') }, el('ul', { role: 'list' }, jumps.map(([id, label]) => el('li', {}, el('a', { href: `#${id}`, 'data-jump': id }, label))))),
    ),
    el('section', { class: 'rv-hero', id: 'rv-top', tabindex: '-1', 'aria-labelledby': 'view-title' }, el('div', { class: 'rv-hero-top' }, mast, about)),
    band('lj-parts', t('life.partsTitle'), null, el('p', { class: 'statue-intro' }, t('life.partsIntro')), periodCards),
    mapBand,
    band('lj-stories', t('life.storiesTitle', { n: data.plates.length }), null, el('p', { class: 'statue-intro' }, t('life.storiesIntro')), periodChips(t('life.parts')), galleryNote, gallery),
    detail,
    band('lj-order', localize(data.harmony.title), data.harmony.intro, harmonyTable(), el('p', { class: 'statue-intro lj-order-note' }, localize(data.harmony.note))),
    band(
      'lj-apostles',
      localize(apostles.title),
      apostles.intro,
      apostleGrid,
      apostleCard,
      el('h3', { class: 'ln-subhead' }, localize(apostles.listsTitle)),
      el('p', { class: 'statue-intro' }, localize(apostles.listsIntro)),
      listsTable,
      el('ul', { class: 'ln-notice lj-after' }, apostles.after.map((item) => el('li', {}, richHtml(localize(item))))),
    ),
    evidenceBand,
    band('lj-sources', localize(data.sources.title), data.sources.intro, sources),
    el('footer', { class: 'statue-footer' }, data.footer.map((paragraph) => el('p', {}, localize(paragraph)))),
  );

  markPeriod();
  renderGallery();
  updatePlate();
  chooseApostle(person.id);
  showJourney();

  return {
    element,
    destroy() {
      alive = false;
      map.destroy();
    },
  };
}
