/**
 * The statue of Nebuchadnezzar's dream (Daniel 2): a section of the Book of
 * Daniel page (#/explore/daniel; js/views/explore/daniel.js lays the page
 * out and owns the URL).
 *
 * Two of the book's pictures carry the study: the statue standing (parts 1
 * to 5) and the stone striking its feet (part 6). The parts are numbered on
 * the picture and listed beside it, the way the animals of Revelation are;
 * choosing a number or a part opens its dossier: its verses (in the
 * translation being read), the kingdom it stands for in the chosen reading,
 * facts and figures, the kingdom on the map, the material, where readers
 * differ, and the evidence for it. The pictures open full screen
 * (js/ui/picture-viewer.js). The page puts the timeline, whose bars move
 * with the reading, and the evidence that survives further down.
 *
 * Two readings are offered, because the text names only the first kingdom:
 * the Roman sequence (Babylon, Medo-Persia, Greece, Rome; reading id
 * "traditional") and the Greek sequence (Babylon, Media, Persia, Greece;
 * "scholarly"). Content: data/study/explore/daniel.json (readings, stage,
 * parts, regions, landmarks, timeline, evidence), whose rich text links
 * every verse it cites.
 */
import { chapterTitle, t } from '../../i18n.js';
import { createMapView } from '../../geo/map.js';
import { formatRef, parseRef } from '../../research/refs.js';
import { el } from '../../ui/dom.js';
import { fullScreenButton, numberPins, openPictureViewer, pictureSvg } from '../../ui/picture-viewer.js';
import { localize, placeName } from '../maps.js';
import { refHref, richHtml, verseHref } from '../templates/rich-html.js';
import { createStatueEvidence } from './statue-evidence.js';
import { createStatueTimeline } from './statue-timeline.js';

const WHOLE_MAP = [-10, 18, 76, 50];

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const refLabel = (ref) => formatRef(ref, chapterTitle);

/** The kingdom a part stands for in a reading. */
export function kingdomOf(part, reading) {
  return part.kingdom ?? part.kingdoms?.[reading] ?? null;
}

/** [west, south, east, north] around a kingdom's regions and places, or null. */
export function kingdomBounds(kingdom, regions, points) {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (lon, lat) => {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  };
  for (const id of kingdom.regions) for (const ring of regions[id]?.rings ?? []) for (let i = 0; i < ring.length; i += 2) add(ring[i], ring[i + 1]);
  for (const point of points) add(point.lon, point.lat);
  return Number.isFinite(w) ? [w, s, e, n] : null;
}

/**
 * The metal each shaded region is drawn in: the kingdom's own list (the
 * stone shows all four kingdoms), the feet's two kingdoms in iron and clay,
 * otherwise the part's metal.
 */
export function regionMetals(part, kingdom) {
  return kingdom.regions.map((id, index) => kingdom.regionMetals?.[index] ?? (part.metal === 'mix' ? ['iron', 'clay'][index % 2] : part.metal));
}

/**
 * The picture that shows a part: the one on screen if the part is on it
 * (`keep`, a picture's id), otherwise the first that has it. The statue's
 * parts are on both pictures; the stone only on the second.
 */
export function pictureFor(stage, part, keep = null) {
  return stage.pictures.find((picture) => picture.id === keep && part.at[picture.id]) ?? stage.pictures.find((picture) => part.at[picture.id]) ?? stage.pictures[0];
}

/** "2:32", "2:37–38": a reference without the book's name. */
export function shortRef(ref) {
  const end = ref.endChapter !== ref.chapter ? `–${ref.endChapter}:${ref.endVerse}` : ref.endVerse !== ref.verse ? `–${ref.endVerse}` : '';
  return `${ref.chapter}:${ref.verse}${end}`;
}

/**
 * @param {object} options
 * @param {object} options.data        the page's content
 * @param {object} options.places      data/geo/places.json "places"
 * @param {object} options.basemap     the wide basemap
 * @param {string} options.partId
 * @param {string} options.readingId
 * @param {() => void} options.onChange  a part or a reading was chosen (the page keeps the URL in step from state())
 * @param {(ref) => Promise<{ text, lang, name }|null>} options.passageText
 * @returns {{ study: HTMLElement, timeline: object, evidence: object, state: () => { part, reading }, destroy: () => void }}
 */
export function createStatueStudy({ data, places, basemap, partId, readingId, onChange, passageText }) {
  let part = data.parts.find((p) => p.id === partId) ?? data.parts[0];
  let reading = data.readings.some((r) => r.id === readingId) ? readingId : data.readings[0].id;
  let shown = pictureFor(data.stage, part); // the picture on the page
  let pins = null;

  // The map's places: the Bible's, plus historical sites from this page.
  const mapPlaces = { ...places };
  for (const [id, landmark] of Object.entries(data.landmarks)) {
    mapPlaces[id] = { name: landmark.name.en, ru: landmark.name.ru, lon: landmark.lon, lat: landmark.lat, type: 'landmark', score: 500, verses: [], note: landmark.note };
  }

  /* -------- the stage: the picture, its numbered parts, the parts beside it -------- */

  // A part keeps its number on both pictures: the stone picture shows all six, the statue the first five.
  const partsOn = (picture) => data.parts.filter((p) => p.at[picture.id]);
  const pointsOn = (picture) => partsOn(picture).map((p) => ({ at: p.at[picture.id], title: localize(p.title) }));
  const frame = el('div', { class: 'dn-statue-picture' });

  function drawPicture() {
    pins?.destroy();
    const svg = pictureSvg({ image: shown.image, className: 'dn-statue-svg', label: localize(shown.label) });
    frame.style.aspectRatio = `${shown.image.width} / ${shown.image.height}`;
    pins = numberPins(svg, pointsOn(shown), { onChoose: (n) => choose(partsOn(shown)[n - 1].id, { keepPicture: true }) });
    frame.replaceChildren(svg, fullScreenButton(openFullScreen));
  }

  const partButtons = new Map();
  const partList = el(
    'ol',
    { class: 'dn-parts', 'aria-label': t('statue.parts') },
    data.parts.map((p, index) => {
      const button = el(
        'button',
        { type: 'button', class: 'dn-part', 'data-metal': p.metal, 'aria-pressed': 'false' },
        el('span', { class: 'dn-part-number', 'aria-hidden': 'true' }, String(index + 1)),
        el('span', { class: 'dn-part-label' }, localize(p.label)),
        el('span', { class: 'dn-part-kingdom' }),
      );
      button.addEventListener('click', () => choose(p.id));
      partButtons.set(p.id, button);
      return el('li', {}, button);
    }),
  );

  /** What's behind a number in full screen: the part's verses, its kingdom, the kingdom in brief. */
  function partInfo(p) {
    const kingdom = kingdomOf(p, reading);
    return [
      el('p', { class: 'pic-refs' }, p.verses.flatMap((text, i) => [i ? ', ' : '', el('a', { href: verseHref(text) }, refLabel(parseRef(text)))])),
      el('p', { class: 'pic-lead' }, el('b', {}, localize(kingdom.name)), ` · ${localize(kingdom.dates)}`),
      el('div', { class: 'pic-text' }, richHtml(localize(kingdom.summary))),
    ];
  }

  /** Both pictures full screen, one after the other; the page follows the picture and the part last seen. */
  function openFullScreen() {
    const { pictures } = data.stage;
    openPictureViewer({
      pictures: pictures.map((picture) => {
        const on = partsOn(picture);
        return {
          title: localize(data.statue.title),
          label: localize(picture.label),
          image: picture.image,
          points: pointsOn(picture),
          selected: on.indexOf(part) + 1 || on.length,
          info: (n) => partInfo(on[n - 1]),
          onSelect: (n) => {
            shown = picture;
            choose(on[n - 1].id, { keepPicture: true });
          },
        };
      }),
      index: pictures.indexOf(shown),
      onPicture: (i) => {
        shown = pictures[i];
        // A part the new picture doesn't show (the stone, on the first) gives way to the last it does.
        choose((part.at[shown.id] ? part : partsOn(shown).at(-1)).id, { keepPicture: true });
      },
    });
  }

  const stage = el(
    'div',
    { class: 'dn-statue-stage' },
    el('figure', { class: 'dn-statue-figure' }, frame, el('figcaption', { class: 'dn-statue-caption' }, richHtml(localize(data.stage.start)))),
    partList,
  );

  /* -------- the title and the reading switch -------- */

  const readingButtons = new Map();
  const readingNote = el('p', { class: 'statue-reading-note' });
  const readingSwitch = el(
    'div',
    { class: 'statue-reading', role: 'group', 'aria-labelledby': 'statue-reading-label' },
    el('span', { class: 'statue-reading-label', id: 'statue-reading-label' }, t('statue.reading')),
    el(
      'div',
      { class: 'statue-segments' },
      data.readings.map((r) => {
        const button = el('button', { type: 'button', 'aria-pressed': 'false' }, localize(r.title));
        button.addEventListener('click', () => {
          reading = r.id;
          update();
        });
        readingButtons.set(r.id, button);
        return button;
      }),
    ),
    readingNote,
  );

  /* -------- the map, kept while the dossier changes around it -------- */

  const placeCard = el('div', { class: 'place-details statue-place', 'aria-live': 'polite' });
  const map = createMapView({
    map: { id: 'daniel', bounds: WHOLE_MAP, places: [], labels: [] },
    basemap,
    places: mapPlaces,
    nameOf: placeName,
    localize,
    label: t('statue.mapLabel'),
    details: placeCard,
    allPlacesOption: false,
    onSelect: (id) => showPlace(id),
  });
  const mapLegend = el('ul', { class: 'statue-legend', role: 'list' });
  const mapNote = el('figcaption', { class: 'statue-map-note' });
  const mapFigure = el('figure', { class: 'statue-map', id: 'statue-map', 'aria-labelledby': 'statue-map-title' }, el('h3', { id: 'statue-map-title' }, t('statue.mapHeading')), mapLegend, map.element, placeCard, mapNote);

  function showPlace(id) {
    map.select(id);
    const place = mapPlaces[id];
    if (!place) {
      placeCard.replaceChildren(el('p', { class: 'place-hint' }, t('maps.pickPlace')));
      return;
    }
    const refs = place.verses.map(parseRef).filter(Boolean);
    const type = place.type === 'landmark' ? t('statue.landmark') : t(`maps.type.${place.type}`) === `maps.type.${place.type}` ? t('maps.type.place') : t(`maps.type.${place.type}`);
    placeCard.replaceChildren(
      el('h4', { class: 'place-name' }, placeName(place)),
      el('p', { class: 'place-meta' }, type),
      place.note ? el('p', {}, localize(place.note)) : null,
      refs.length ? el('p', { class: 'place-count' }, t('maps.namedIn', { n: refs.length })) : null,
      refs.length ? el('ul', { class: 'place-verses', role: 'list' }, refs.slice(0, 8).map((ref) => el('li', {}, el('a', { href: refHref(ref) }, refLabel(ref))))) : null,
    );
  }

  function renderMap(kingdom) {
    const metals = regionMetals(part, kingdom);
    map.setRegions(
      kingdom.regions.map((id, index) => {
        const region = data.regions[id];
        return { id, kind: metals[index], rings: region.rings, label: { text: localize(region.title), lon: region.label[0], lat: region.label[1] } };
      }),
    );
    const ids = [...kingdom.places, ...kingdom.landmarks];
    map.setPlaces(ids);
    map.select(null);
    placeCard.replaceChildren(el('p', { class: 'place-hint' }, t('maps.pickPlace')));
    // The legend: the shaded kingdoms with their dates. The stone's four are
    // drawn largest first, but listed in the statue's order, head first.
    const shaded = kingdom.regions.map((id, index) => ({ id, metal: metals[index] }));
    if (kingdom.regionMetals) shaded.reverse();
    mapLegend.replaceChildren(
      ...shaded.map(({ id, metal }) => el('li', { 'data-metal': metal }, el('i', { 'aria-hidden': 'true' }), `${localize(data.regions[id].title)}, ${localize(data.regions[id].date)}`)),
    );
    mapNote.replaceChildren(kingdom.mapNote ? richHtml(localize(kingdom.mapNote)) : t('statue.mapNote'));
    const bounds = kingdomBounds(kingdom, data.regions, ids.map((id) => mapPlaces[id]).filter(Boolean));
    map.fitBounds(bounds ?? WHOLE_MAP, { padding: 28 });
  }

  /* -------- the dossier of the selected part -------- */

  const evidence = createStatueEvidence(data.evidence);
  const dossier = el('article', { class: 'statue-dossier', 'aria-labelledby': 'statue-part-title' });

  function verseQuote(text) {
    const ref = parseRef(text);
    const body = el('span', { class: 'statue-verse-text' });
    const line = el('p', {}, el('a', { class: 'statue-verse-ref', href: verseHref(text), 'aria-label': refLabel(ref) }, shortRef(ref)), ' ', body);
    return { line, ref, body };
  }

  function renderDossier() {
    const kingdom = kingdomOf(part, reading);
    const index = data.parts.indexOf(part);
    const prev = data.parts[index - 1];
    const next = data.parts[index + 1];
    const readingTitle = localize(data.readings.find((r) => r.id === reading).title);

    const quotes = part.verses.map(verseQuote);
    const credit = el('p', { class: 'statue-verse-credit' });
    const shown = part;
    Promise.all(quotes.map(({ ref }) => passageText(ref).catch(() => null))).then((found) => {
      if (shown !== part) return; // another part was chosen meanwhile
      found.forEach((passage, i) => {
        if (!passage) return;
        quotes[i].body.textContent = passage.text;
        if (passage.lang) quotes[i].body.lang = passage.lang;
      });
      credit.textContent = [...new Set(found.map((passage) => passage?.name).filter(Boolean))].join(' · ');
    });

    const pagerButton = (target, label) => {
      const button = el('button', { type: 'button', class: 'statue-pager-button' }, label);
      button.addEventListener('click', () => choose(target.id, { reveal: true }));
      return button;
    };

    dossier.dataset.metal = part.metal;
    dossier.replaceChildren(
      el('div', { class: 'statue-dossier-bar', 'aria-hidden': 'true' }),
      el('p', { class: 'statue-kicker' }, `${t('statue.partOf', { n: index + 1, total: data.parts.length })} · ${localize(part.refs)}`),
      el('h2', { class: 'statue-part-title', id: 'statue-part-title', tabindex: '-1' }, localize(part.title)),
      el(
        'p',
        { class: 'statue-kingdom' },
        el('span', { class: 'statue-kingdom-name' }, localize(kingdom.name)),
        el('span', { class: 'statue-kingdom-dates' }, localize(kingdom.dates)),
        el('span', { class: `statue-badge${kingdom.agree ? '' : ' is-reading'}` }, kingdom.agree ? t('statue.agree') : readingTitle),
      ),
      el('p', { class: 'statue-full' }, localize(kingdom.full)),
      el('blockquote', { class: 'statue-verses' }, quotes.map((quote) => quote.line)),
      credit,
      el('div', { class: 'statue-summary' }, richHtml(localize(kingdom.summary))),
      el('dl', { class: 'statue-stats' }, kingdom.stats.flatMap(([label, value]) => [el('dt', {}, localize(label)), el('dd', {}, richHtml(localize(value)))])),
      mapFigure,
      el(
        'div',
        { class: 'statue-two' },
        el('section', { 'aria-labelledby': 'statue-material' }, el('h3', { id: 'statue-material' }, t('statue.material')), el('ul', { class: 'statue-facts' }, kingdom.facts.map((fact) => el('li', {}, richHtml(localize(fact)))))),
        el('section', { class: 'statue-differ', 'aria-labelledby': 'statue-differ' }, el('h3', { id: 'statue-differ' }, t('statue.differ')), richHtml(localize(kingdom.differ))),
      ),
      kingdom.evidence.length > 0 &&
        el(
          'section',
          { class: 'statue-see', 'aria-labelledby': 'statue-see' },
          el('h3', { id: 'statue-see' }, t('statue.evidenceFor')),
          el(
            'ul',
            { class: 'statue-chips', role: 'list' },
            kingdom.evidence.map((id) => {
              const item = data.evidence.items.find((candidate) => candidate.id === id);
              if (!item) return null;
              const chip = el('button', { type: 'button', class: 'statue-chip' }, richHtml(localize(item.title)));
              chip.addEventListener('click', () => evidence.show(id));
              return el('li', {}, chip);
            }),
          ),
        ),
      el(
        'nav',
        { class: 'statue-pager', 'aria-label': t('statue.parts') },
        prev ? pagerButton(prev, `← ${localize(prev.short)}`) : el('span'),
        next ? pagerButton(next, `${localize(next.short)} →`) : el('span'),
      ),
    );
    renderMap(kingdom);
  }

  /* -------- the timeline, and the study as the page places it -------- */

  const timeline = createStatueTimeline({ timeline: data.timeline, parts: data.parts, kingdomOf, onSelect: (id) => choose(id, { reveal: true }) });
  const study = el('div', { class: 'dn-statue' }, readingSwitch, stage, dossier);

  /* -------- choosing a part or a reading -------- */

  /**
   * @param {string} id
   * @param {{ reveal?: boolean, keepPicture?: boolean }} [options]  reveal:
   *   bring the dossier into view and focus its title (chosen from the
   *   timeline or the pager); keepPicture: stay on the picture on screen if
   *   the part is on it (chosen by its number there)
   */
  function choose(id, { reveal = false, keepPicture = false } = {}) {
    const next = data.parts.find((p) => p.id === id);
    if (!next) return;
    part = next;
    const picture = pictureFor(data.stage, part, keepPicture ? shown.id : null);
    if (picture !== shown) {
      shown = picture;
      drawPicture();
    }
    update();
    if (reveal) {
      const title = dossier.querySelector('#statue-part-title');
      title?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      title?.focus({ preventScroll: true });
    }
  }

  function update() {
    pins.select(partsOn(shown).indexOf(part) + 1);
    for (const [id, button] of partButtons) {
      button.setAttribute('aria-pressed', String(id === part.id));
      button.querySelector('.dn-part-kingdom').textContent = localize(kingdomOf(data.parts.find((p) => p.id === id), reading).rail);
    }
    for (const [id, button] of readingButtons) button.setAttribute('aria-pressed', String(id === reading));
    readingNote.replaceChildren(richHtml(localize(data.readings.find((r) => r.id === reading).note)));
    renderDossier();
    timeline.update({ reading, part: part.id });
    onChange();
  }

  drawPicture();
  update();

  return {
    study,
    timeline,
    evidence,
    state: () => ({ part: part.id, reading }),
    destroy() {
      pins?.destroy();
      map.destroy();
    },
  };
}
