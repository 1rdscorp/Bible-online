/**
 * The dates of the biblical feasts in a given year, by the fixed Jewish
 * calendar in use today (the calculated one: molad of Tishri plus the four
 * postponement rules). No DOM here: js/views/explore/feasts.js shows the
 * result and tests/feasts.test.js checks it against published dates.
 *
 * Days are whole numbers counted from 1 January 1970 (UTC), so they turn
 * into a Date with `new Date(day * 864e5)`.
 */
const DAY_MS = 864e5;
const EPOCH_OFFSET = 2092590; // days from the calendar's own starting point to 1 January 1970

/** Days to the new year of Jewish year `y`, before the rule that looks at the years on either side. */
function elapsedDays(y) {
  const months = Math.floor((235 * y - 234) / 19);
  const parts = 12084 + 13753 * months;
  const day = 29 * months + Math.floor(parts / 25920);
  // The new year never falls on a Sunday, Wednesday or Friday.
  return (3 * (day + 1)) % 7 < 3 ? day + 1 : day;
}

/** 1 Tishri of Jewish year `y`. */
export function newYear(y) {
  const before = elapsedDays(y - 1);
  const here = elapsedDays(y);
  const after = elapsedDays(y + 1);
  // Keep every year to a lawful length (353–355 or 383–385 days).
  const shift = after - here === 356 ? 2 : here - before === 382 ? 1 : 0;
  return here + shift - EPOCH_OFFSET;
}

/** A year with a thirteenth month (seven in every nineteen). */
export const isLeapYear = (y) => (7 * y + 1) % 19 < 7;

/** A fast that lands on the Sabbath is kept on Sunday. */
const offSabbath = (day) => ((((day + 4) % 7) + 7) % 7 === 6 ? day + 1 : day);

/**
 * The feasts of the biblical year that begins in the spring of Gregorian
 * year `year` (1 Nisan), in order. Each row: the feast's id on the page,
 * a key for its name, its day in the Jewish calendar, and its first and
 * last day. `moons`: the first day of each month.
 */
export function feastYear(year) {
  const jewish = year + 3760; // the Jewish year in which this spring falls
  const tishri = newYear(jewish + 1);
  const nisan = tishri - 177; // Nisan to Elul is always 177 days
  const nextTishri = newYear(jewish + 2);
  const nextNisan = nextTishri - 177;
  const length = nextTishri - tishri;
  const heshvan = length % 10 === 5 ? 30 : 29;
  const kislev = length % 10 === 3 ? 29 : 30;
  const kislev1 = tishri + 30 + heshvan;
  const tevet = kislev1 + kislev;
  const leap = isLeapYear(jewish + 1);
  const moons = [nisan, nisan + 30, nisan + 59, nisan + 89, nisan + 118, nisan + 148, tishri, tishri + 30, kislev1, tevet, tevet + 29, tevet + 59];
  if (leap) moons.push(tevet + 89);
  const row = (id, name, jewishDate, from, to = from) => ({ id, name, jewishDate, from, to });
  return {
    year,
    jewishYears: [jewish, jewish + 1],
    start: nisan,
    end: nextNisan - 1,
    moons,
    rows: [
      row('passover', 'passover', '14 Nisan', nisan + 13),
      row('unleavened-bread', 'unleavened', '15–21 Nisan', nisan + 14, nisan + 20),
      row('firstfruits', 'firstfruits', '16 Nisan', nisan + 15),
      row('weeks', 'weeks', '6 Sivan', nisan + 64),
      row('four-fasts', 'fast4', '17 Tammuz', offSabbath(nisan + 105)),
      row('four-fasts', 'fast5', '9 Av', offSabbath(nisan + 126)),
      row('trumpets', 'trumpets', '1 Tishri', tishri),
      row('four-fasts', 'fast7', '3 Tishri', offSabbath(tishri + 2)),
      row('atonement', 'atonement', '10 Tishri', tishri + 9),
      row('tabernacles', 'tabernacles', '15–21 Tishri', tishri + 14, tishri + 20),
      row('eighth-day', 'eighth', '22 Tishri', tishri + 21),
      row('dedication', 'dedication', '25 Kislev', kislev1 + 24, kislev1 + 31),
      row('four-fasts', 'fast10', '10 Tevet', tevet + 9),
      row('purim', 'purim', leap ? '14–15 Adar II' : '14–15 Adar', nextNisan - 16, nextNisan - 15),
    ],
  };
}

/** A day number as an ISO date, "2027-04-22". */
export const isoDate = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** Today's day number, by the reader's own calendar date. */
export function today(now = new Date()) {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS);
}

/** The spring year to open on: the one that still has a feast ahead. */
export function currentFeastYear(now = new Date()) {
  const year = now.getFullYear();
  return today(now) > feastYear(year - 1).rows.at(-1).to ? year : year - 1;
}

/** "Thu, Apr 22, 2027", or a span, in the given locale. */
export function formatSpan(from, to, locale) {
  const format = (day, withYear) => new Date(day * DAY_MS).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric', year: withYear ? 'numeric' : undefined, timeZone: 'UTC' });
  if (from === to) return format(from, true);
  const sameYear = new Date(from * DAY_MS).getUTCFullYear() === new Date(to * DAY_MS).getUTCFullYear();
  return `${format(from, !sameYear)} – ${format(to, true)}`;
}
