/**
 * Pictures with numbered points, and a full-screen view of them.
 *
 * numberPins() puts numbered points on a picture (an <svg> showing it) and
 * keeps them the same size on screen however large the picture is drawn.
 * openPictureViewer() shows a picture full screen, the whole of it, with
 * its points: choosing a number brings up what's behind it in a panel
 * (beside the picture on a wide screen, under it on a narrow one). Used by
 * the statue of Daniel 2, the animals of Revelation, the feasts and the
 * lineage of Jesus.
 *
 * A page with several pictures opens them as a series: Previous / Next
 * picture under the picture (and ↑ / ↓ on the keyboard) go from one to the
 * next, and the page behind follows, so closing the viewer leaves it on
 * the picture last seen.
 *
 * The text beside the picture has its own size, A− / A+ in the viewer's bar
 * (the setting pictureTextScale, on the reader's steps), kept for next time.
 *
 * The viewer is a modal dialog that fills the window, and asks the browser
 * for real full screen where it can (not on iPhone, where filling the
 * window is the most a page can do). Escape, the close button or leaving
 * full screen closes it, and focus returns to where it was (or to the
 * page's full-screen button, drawn afresh after another picture).
 */
import { t } from '../i18n.js';
import { getSettings, stepFontScale, updateSettings } from '../settings.js';
import { el, icon, ICONS } from './dom.js';

const SVG = 'http://www.w3.org/2000/svg';
const PIN_RADIUS = 13; // on screen, in CSS pixels

function svgNode(name, attributes = {}, ...children) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) if (value !== null && value !== undefined) node.setAttribute(key, String(value));
  node.append(...children);
  return node;
}

/**
 * A picture as an <svg>: `image` { src, width, height } (in its own pixels),
 * showing `view` [x, y, width, height] of it (the whole by default).
 */
export function pictureSvg({ image, view = [0, 0, image.width, image.height], className = '', label = null }) {
  const svg = svgNode('svg', { class: className, viewBox: view.join(' '), preserveAspectRatio: 'xMidYMid meet', focusable: 'false' });
  if (label) {
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  svg.append(svgNode('image', { href: image.src, x: 0, y: 0, width: image.width, height: image.height, preserveAspectRatio: 'none' }));
  return svg;
}

/**
 * Numbered points on a picture's <svg>, 1, 2, 3…: buttons at `points`
 * ([{ at: [x, y], title }]) in the picture's units. Returns { pins, select(n),
 * destroy() }. `onChoose(n)` runs when one is clicked or pressed.
 */
export function numberPins(svg, points, { onChoose, labelFor = (n, title) => t('picture.pointLabel', { n, title }) } = {}) {
  const pins = points.map((point, index) => {
    const n = index + 1;
    const mark = svgNode('g', { class: 'pic-pin-mark' }, svgNode('circle', { class: 'pic-pin-hit', r: PIN_RADIUS * 1.7 }), svgNode('circle', { class: 'pic-pin-dot', r: PIN_RADIUS }), svgNode('text', { y: 4.6 }, String(n)));
    const pin = svgNode('g', { class: 'pic-pin', tabindex: '0', role: 'button', 'aria-pressed': 'false', 'aria-label': labelFor(n, point.title) }, mark);
    pin.addEventListener('click', () => onChoose?.(n));
    pin.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      onChoose?.(n);
    });
    svg.append(pin);
    return { pin, at: point.at };
  });

  // Keep the points the same size on screen: scale each by the picture's units per pixel.
  const [, , viewWidth, viewHeight] = svg.getAttribute('viewBox').split(' ').map(Number);
  const place = () => {
    const box = svg.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const perPixel = Math.max(viewWidth / box.width, viewHeight / box.height);
    for (const { pin, at } of pins) pin.setAttribute('transform', `translate(${at[0]} ${at[1]}) scale(${perPixel.toFixed(4)})`);
  };
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
  observer?.observe(svg);
  place();

  return {
    pins: pins.map(({ pin }) => pin),
    select(n) {
      pins.forEach(({ pin }, index) => {
        pin.classList.toggle('is-selected', index + 1 === n);
        pin.setAttribute('aria-pressed', String(index + 1 === n));
      });
    },
    destroy: () => observer?.disconnect(),
  };
}

/** A small button over a picture's corner that opens it full screen. */
export function fullScreenButton(onOpen) {
  const button = el('button', { type: 'button', class: 'pic-full-button', 'aria-label': t('picture.fullScreen'), title: t('picture.fullScreen') }, icon(ICONS.expand, { size: 18 }));
  button.addEventListener('click', onOpen);
  return button;
}

let open = null; // the viewer on screen

/**
 * Show a picture full screen with its numbered points, or a series of
 * pictures with Previous / Next picture (and ↑ / ↓) between them.
 *
 * One picture: pass its fields directly. A series: pass `pictures`, each
 * with the same fields, the `index` to start at, and `onPicture(i)`, which
 * runs when another picture is shown (to keep the page in step).
 *
 * @param {object} options
 * @param {string} options.title          the dialog's title (the picture's subject)
 * @param {string} options.label          the picture's description
 * @param {{ src, width, height }} options.image
 * @param {{ at: [number, number], title: string }[]} options.points
 * @param {(n: number) => Node|Node[]} options.info  what's behind number n
 * @param {number} [options.selected]     the number to show first
 * @param {(n: number) => void} [options.onSelect]  a number was chosen (to keep the page in step)
 * @param {object[]} [options.pictures]   a series: { title, label, image, points, info, selected, onSelect } each
 * @param {number} [options.index]        the picture of the series to show first
 * @param {(i: number) => void} [options.onPicture]  picture i of the series is now shown
 * @returns {{ close: () => void }}
 */
export function openPictureViewer({ pictures: series, index = 0, onPicture = () => {}, ...single }) {
  open?.close();
  const pictures = series?.length ? series : [single];
  const returnFocus = document.activeElement;
  let at = 0; // which picture
  let picture = null; // pictures[at]
  let pins = null; // its numbered points
  let current = 1; // the chosen number
  let closed = false;

  const viewerTitle = el('h2', { class: 'pic-viewer-title' });
  const picturePlace = el('div', { class: 'pic-viewer-picture' });
  const panelNumber = el('span', { class: 'pic-number', 'aria-hidden': 'true' });
  const panelTitle = el('h3', { class: 'pic-panel-title', id: 'pic-panel-title' });
  const panelBody = el('div', { class: 'pic-panel-body' });
  const counter = el('span', { class: 'pic-counter' });
  const prev = el('button', { type: 'button', class: 'pic-step', 'aria-label': t('picture.previous') }, '←');
  const next = el('button', { type: 'button', class: 'pic-step', 'aria-label': t('picture.next') }, '→');
  // tabindex -1: a click on the text gives the panel focus, so ↑ / ↓ scroll it there rather than change the picture.
  const panel = el(
    'section',
    { class: 'pic-panel', tabindex: '-1', 'aria-labelledby': 'pic-panel-title', 'aria-live': 'polite' },
    el('header', { class: 'pic-panel-head' }, panelNumber, panelTitle),
    panelBody,
    el('footer', { class: 'pic-panel-foot' }, prev, counter, next),
  );
  const closeButton = el('button', { type: 'button', class: 'pic-close', 'aria-label': t('picture.close') }, icon(ICONS.close, { size: 22 }));

  // The size of the text beside the picture.
  const smaller = el('button', { type: 'button', class: 'pic-size-button', 'aria-label': t('settings.smaller'), title: t('settings.smaller') }, el('span', { class: 'pic-size-a pic-size-a--small', 'aria-hidden': 'true' }, 'A'), '−');
  const larger = el('button', { type: 'button', class: 'pic-size-button', 'aria-label': t('settings.larger'), title: t('settings.larger') }, el('span', { class: 'pic-size-a', 'aria-hidden': 'true' }, 'A'), '+');
  const sizeValue = el('span', { class: 'pic-size-value', 'aria-live': 'polite' });
  const sizeGroup = el('div', { class: 'pic-size', role: 'group', 'aria-label': t('settings.textSize') }, smaller, sizeValue, larger);

  // Previous / Next picture, under the picture: only for a series.
  const galleryStep = (key, arrow, shortcut) => {
    const label = t(key);
    const parts = [el('span', { class: 'pic-gallery-arrow', 'aria-hidden': 'true' }, arrow), el('span', { class: 'pic-gallery-label' }, label)];
    return el('button', { type: 'button', class: 'pic-gallery-step', title: `${label} (${arrow})`, 'aria-keyshortcuts': shortcut }, ...(shortcut === 'ArrowUp' ? parts : parts.reverse()));
  };
  const prevPicture = galleryStep('picture.previousPicture', '↑', 'ArrowUp');
  const nextPicture = galleryStep('picture.nextPicture', '↓', 'ArrowDown');
  const pictureCounter = el('span', { class: 'pic-gallery-counter', 'aria-live': 'polite' });
  const gallery = pictures.length > 1 ? el('nav', { class: 'pic-gallery', 'aria-label': t('picture.pictures') }, prevPicture, pictureCounter, nextPicture) : null;

  // tabindex -1: a click on the picture keeps focus in the viewer, so the keys go on working.
  const dialog = el(
    'div',
    { class: 'pic-viewer', role: 'dialog', 'aria-modal': 'true', tabindex: '-1' },
    el('div', { class: 'pic-viewer-bar' }, viewerTitle, el('div', { class: 'pic-viewer-tools' }, sizeGroup, closeButton)),
    el('div', { class: 'pic-viewer-main' }, el('div', { class: 'pic-viewer-stage' }, picturePlace, gallery), panel),
  );

  /** Show picture i of the series with number n chosen. `follow`: tell the page (not on opening, it's already there). */
  function showPicture(i, { n = pictures[i].selected ?? 1, follow = true } = {}) {
    // A point that had focus goes with its picture: keep focus in the viewer.
    const focusOnPicture = picturePlace.contains(document.activeElement);
    pins?.destroy();
    at = i;
    picture = pictures[i];
    const svg = pictureSvg({ image: picture.image, className: 'pic-viewer-svg', label: picture.label });
    picturePlace.replaceChildren(svg);
    pins = numberPins(svg, picture.points, { onChoose: (k) => show(k) });
    viewerTitle.textContent = picture.title;
    dialog.setAttribute('aria-label', picture.title);
    if (gallery) {
      pictureCounter.textContent = t('picture.pictureCounter', { n: i + 1, total: pictures.length });
      prevPicture.disabled = i === 0;
      nextPicture.disabled = i === pictures.length - 1;
      // At the first or last picture, focus moves to the other button rather than leaving the viewer.
      if (document.activeElement === prevPicture && prevPicture.disabled) nextPicture.focus();
      if (document.activeElement === nextPicture && nextPicture.disabled) prevPicture.focus();
    }
    if (follow) onPicture(i);
    show(Math.min(Math.max(n, 1), picture.points.length));
    if (focusOnPicture) dialog.focus({ preventScroll: true });
  }

  const stepPicture = (step) => {
    const i = at + step;
    if (i >= 0 && i < pictures.length) showPicture(i);
  };

  function show(n) {
    const { points } = picture;
    dialog.classList.toggle('has-panel', points.length > 0);
    if (!points.length) return; // a picture with no numbers: nothing to say beside it
    current = n;
    pins.select(n);
    panelNumber.textContent = String(n);
    panelTitle.textContent = points[n - 1].title;
    const body = picture.info(n);
    panelBody.replaceChildren(...(Array.isArray(body) ? body : [body]).filter(Boolean));
    panel.scrollTop = 0;
    counter.textContent = t('picture.counter', { n, total: points.length });
    prev.disabled = n === 1;
    next.disabled = n === points.length;
    picture.onSelect?.(n);
  }

  function applyTextSize(scale) {
    dialog.style.setProperty('--pic-text-scale', String(scale / 100));
    sizeValue.textContent = `${scale}%`;
    smaller.disabled = stepFontScale(scale, -1) === scale;
    larger.disabled = stepFontScale(scale, 1) === scale;
    // At the smallest or largest size, focus moves to the other button rather than leaving the viewer.
    if (document.activeElement === smaller && smaller.disabled) larger.focus();
    if (document.activeElement === larger && larger.disabled) smaller.focus();
  }
  const changeTextSize = (step) => applyTextSize(updateSettings({ pictureTextScale: stepFontScale(getSettings().pictureTextScale, step) }).pictureTextScale);
  smaller.addEventListener('click', () => changeTextSize(-1));
  larger.addEventListener('click', () => changeTextSize(1));
  applyTextSize(getSettings().pictureTextScale);

  prev.addEventListener('click', () => current > 1 && show(current - 1));
  next.addEventListener('click', () => current < picture.points.length && show(current + 1));
  prevPicture.addEventListener('click', () => stepPicture(-1));
  nextPicture.addEventListener('click', () => stepPicture(1));
  closeButton.addEventListener('click', () => close());

  // Keyboard: Escape closes, ← and → step through the numbers, ↑ and ↓
  // through the pictures, Tab stays inside. In the panel's text the arrows
  // are left alone, to read and scroll it.
  dialog.addEventListener('keydown', (event) => {
    const inText = event.target === panel || event.target.closest?.('.pic-panel-body');
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if ((event.key === 'ArrowRight' || event.key === 'ArrowLeft') && !inText) {
      event.preventDefault();
      const n = current + (event.key === 'ArrowRight' ? 1 : -1);
      if (n >= 1 && n <= picture.points.length) show(n);
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && gallery && !inText) {
      event.preventDefault();
      stepPicture(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Tab') {
      const focusable = [...dialog.querySelectorAll('button:not(:disabled), a[href], [tabindex="0"]')];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  // Leaving the browser's full screen (Escape, a gesture) closes the viewer too.
  const onFullScreenChange = () => {
    if (!document.fullscreenElement) close();
  };

  // Following a link (a verse in the panel) leaves the viewer for the page it opens.
  const onNavigate = () => close({ restoreFocus: false });
  window.addEventListener('hashchange', onNavigate);

  function close({ restoreFocus = true } = {}) {
    if (closed) return;
    closed = true;
    open = null;
    pins.destroy();
    window.removeEventListener('hashchange', onNavigate);
    document.removeEventListener('fullscreenchange', onFullScreenChange);
    if (document.fullscreenElement === dialog) document.exitFullscreen?.().catch(() => {});
    dialog.remove();
    document.documentElement.classList.remove('has-picture-viewer');
    if (!restoreFocus) return;
    // After another picture of a series the page has drawn it afresh: its own full-screen button takes focus.
    const target = returnFocus?.isConnected ? returnFocus : document.querySelector('.pic-full-button');
    target?.focus?.({ preventScroll: true });
  }

  document.body.append(dialog);
  document.documentElement.classList.add('has-picture-viewer');
  showPicture(Math.min(Math.max(index, 0), pictures.length - 1), { follow: false });
  closeButton.focus({ preventScroll: true });
  if (dialog.requestFullscreen && document.fullscreenEnabled) {
    dialog
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => document.addEventListener('fullscreenchange', onFullScreenChange))
      .catch(() => {}); // not allowed here: the dialog still fills the window
  }

  open = { close: () => close() };
  return open;
}
