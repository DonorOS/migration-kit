/**
 * Reading the values people type into spreadsheets, as DonorOS's import
 * reads them: amounts to whole cents without a float, dates in the order a
 * file was told to be in, yes and no in their many spellings. A value that
 * cannot be read comes back as null. Nothing is guessed.
 *
 * spec/vectors.json holds what DonorOS's own parser makes of a list of
 * values, and the tests hold these functions to it. Where the kit is
 * stricter than DonorOS it returns null, and where it writes a value it
 * writes it in the one form DonorOS reads without a choice: `-1250.00`,
 * `2024-03-15`, `yes`.
 */

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const MAX_WHOLE_DIGITS = 13;

/**
 * A value as it is compared: lower case, letters and digits only.
 *
 * @param {string} value
 * @returns {string}
 */
export function key(value) {
    return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * A name, a code, or a cell as DonorOS compares one with another: in lower
 * case, with one space wherever there were several. Punctuation is kept:
 * "GEN_01" and "GEN01" are two codes. `key` is for reading one of DonorOS's
 * own words, where punctuation does not matter.
 *
 * @param {string} value
 * @returns {string}
 */
export function same(value) {
    return value.trim().replace(/\s+/gu, ' ').toLowerCase();
}

/** The signs of a currency that may stand beside an amount. Each is dropped, as DonorOS drops the dollar sign. */
const CURRENCY_SIGNS = /[$£€¥₹₩₪₱₦₫฿₴₺₽]/gu;

/** The signs that name one currency and no other. A dollar sign names several, and a yen sign two. */
const SIGN_CURRENCY = /** @type {Record<string, string>} */ ({ '£': 'GBP', '€': 'EUR', '₹': 'INR', '₪': 'ILS', '₩': 'KRW', '₱': 'PHP', '₦': 'NGN', '₺': 'TRY' });

/**
 * An amount in cents, as a BigInt. "$1,250.00", "1250", and "USD 50" are
 * read. A leading or trailing minus sign, or accounting parentheses around
 * the whole amount, make it negative.
 *
 * The kit differs from DonorOS in two ways. A minus sign or a bracket
 * anywhere but around the amount, as in "5-3" or "(5", is not an amount:
 * DonorOS drops them and reads what is left. And the sign of another
 * currency than the dollar, as in "£50.00", is dropped as the dollar sign
 * is: DonorOS reads no such amount, and the kit writes it without the sign.
 *
 * @param {string} value
 * @returns {bigint | null}
 */
export function money(value) {
    let text = value.trim().replace(/^[A-Za-z]{3}\s+|\s+[A-Za-z]{3}$/g, '');
    let negative = false;
    const bracketed = /^\((.*)\)$/.exec(text);

    if (bracketed) {
        negative = true;
        text = bracketed[1];
    }

    text = text.replace(/\s/gu, '').replace(CURRENCY_SIGNS, '');

    if (text.startsWith('-') || text.endsWith('-')) {
        if (negative || text.length === 1) {
            return null;
        }

        negative = true;
        text = text.startsWith('-') ? text.slice(1) : text.slice(0, -1);
    }

    const match = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(text);

    if (!match) {
        return null;
    }

    const whole = match[1].replaceAll(',', '').replace(/^0+/, '');

    if (whole.length > MAX_WHOLE_DIGITS) {
        return null;
    }

    const cents = BigInt(whole === '' ? '0' : whole) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));

    return negative ? -cents : cents;
}

/**
 * The currency written beside an amount, as its three-letter code: the code
 * itself, as in "EUR 100.00", or a sign that names one currency, as in
 * "£100.00". Null when there is none, or only a sign several currencies share.
 *
 * @param {string} value
 * @returns {string | null}
 */
export function currencyBeside(value) {
    const match = /^\s*([A-Za-z]{3})\s|\s([A-Za-z]{3})\s*$/.exec(value);

    if (match) {
        return (match[1] ?? match[2]).toUpperCase();
    }

    const sign = /[£€₹₪₩₱₦₺]/u.exec(value);

    return sign ? SIGN_CURRENCY[sign[0]] : null;
}

/**
 * Cents as a plain decimal, such as `-1250.00`.
 *
 * @param {bigint} cents
 * @returns {string}
 */
export function decimal(cents) {
    const absolute = cents < 0n ? -cents : cents;

    return `${cents < 0n ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

/**
 * Cents for a person to read, such as `$1,250.00` or `-$40.00`.
 *
 * @param {bigint} cents
 * @param {string} [currency]
 * @returns {string}
 */
export function formatMoney(cents, currency = 'USD') {
    const absolute = cents < 0n ? -cents : cents;
    const whole = String(absolute / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const symbol = currency === 'USD' || currency === 'CAD' || currency === 'AUD' || currency === 'NZD' ? '$' : (Object.entries(SIGN_CURRENCY).find(([, code]) => code === currency)?.[0] ?? `${currency} `);

    return `${cents < 0n ? '-' : ''}${symbol}${whole}.${String(absolute % 100n).padStart(2, '0')}`;
}

/**
 * A date as YYYY-MM-DD. Read are 3/15/2024 and 3/15/24 in the order given,
 * 2024-03-15, 20240315, March 15, 2024, 15-Mar-2024, and the day number a
 * spreadsheet shows for a date that lost its format. A time after the date
 * is dropped.
 *
 * @param {string} value
 * @param {'mdy' | 'dmy'} order
 * @param {number} currentYear A two-digit year is in this century up to this year, and in the last century after it.
 * @returns {string | null}
 */
export function date(value, order, currentYear) {
    const text = value
        .trim()
        .replace(/[ T]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*([AaPp]\.?[Mm]\.?)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/, '')
        .trim();
    /** @type {number | null | undefined} */
    let year;
    /** @type {number | null | undefined} */
    let month;
    /** @type {number | undefined} */
    let day;
    let m;

    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text))) {
        [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    } else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(text))) {
        [month, day] = order === 'mdy' ? [Number(m[1]), Number(m[2])] : [Number(m[2]), Number(m[1])];
        year = fullYear(m[3], currentYear);
    } else if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(text))) {
        [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    } else if ((m = /^(\d{1,2})[ -]([A-Za-z]{3,9})\.?,?[ -](\d{2}|\d{4})$/.exec(text))) {
        [day, month, year] = [Number(m[1]), monthNumber(m[2]), fullYear(m[3], currentYear)];
    } else if ((m = /^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{2}|\d{4})$/.exec(text))) {
        [month, day, year] = [monthNumber(m[1]), Number(m[2]), fullYear(m[3], currentYear)];
    } else if (/^\d{5}$/.test(text) && Number(text) >= 20_000 && Number(text) <= 80_000) {
        return new Date(Date.UTC(1899, 11, 30) + Number(text) * 86_400_000).toISOString().slice(0, 10);
    }

    if (year == null || month == null || day == null || year < 1900 || year > 2200 || !isDate(year, month, day)) {
        return null;
    }

    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Which way round a file writes its dates, from the dates themselves: a
 * first number over 12 can only be a day, and a second number over 12 means
 * the month comes first. Null when the dates do not say, or disagree.
 *
 * @param {Iterable<string>} values
 * @returns {'mdy' | 'dmy' | null}
 */
export function dateOrder(values) {
    const seen = dateOrderEvidence(values);

    if (seen.dayFirst > 0 && seen.monthFirst === 0) {
        return 'dmy';
    }

    return seen.monthFirst > 0 && seen.dayFirst === 0 ? 'mdy' : null;
}

/**
 * How many dates can only have the day first, and how many only the month.
 *
 * @param {Iterable<string>} values
 * @returns {{ dayFirst: number, monthFirst: number }}
 */
export function dateOrderEvidence(values) {
    const seen = { dayFirst: 0, monthFirst: 0 };

    for (const value of values) {
        const m = /^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/.exec(value);

        if (m) {
            seen.dayFirst += Number(m[1]) > 12 ? 1 : 0;
            seen.monthFirst += Number(m[2]) > 12 ? 1 : 0;
        }
    }

    return seen;
}

/**
 * Yes or no. Null when the value is neither.
 *
 * @param {string} value
 * @param {{ yes: string[], no: string[] }} words
 * @returns {boolean | null}
 */
export function boolean(value, words) {
    const text = value.trim().toLowerCase();

    if (words.yes.includes(text)) {
        return true;
    }

    return words.no.includes(text) ? false : null;
}

/**
 * The word DonorOS keeps for a value under a list of words it knows, such
 * as `card` for "Visa", or null.
 *
 * @param {string} value
 * @param {Record<string, string>} known What each word comes to, by the word as it is compared.
 * @param {Record<string, string>} [values] The words DonorOS keeps, with the label of each.
 * @returns {string | null}
 */
export function word(value, known, values = {}) {
    const compared = key(value);

    if (Object.hasOwn(known, compared)) {
        return known[compared];
    }

    for (const [kept, label] of Object.entries(values)) {
        if (compared === key(kept) || compared === key(label)) {
            return kept;
        }
    }

    return null;
}

/**
 * A country as its two-letter code, from the code or a common name.
 *
 * @param {string} value
 * @param {Record<string, string>} countries
 * @returns {string | null}
 */
export function country(value, countries) {
    const text = value.replace(/^[ .\t]+|[ .\t]+$/g, '');

    if (/^[A-Za-z]{2}$/.test(text)) {
        return text.toUpperCase();
    }

    return countries[key(text)] ?? null;
}

/**
 * A postal code as typed, except that a United States ZIP code a
 * spreadsheet stripped of its leading zeros gets them back.
 *
 * @param {string} value
 * @param {string} countryCode
 * @returns {string}
 */
export function postalCode(value, countryCode) {
    const text = value.trim();
    let m;

    if (countryCode !== 'US') {
        return text;
    }

    if (/^\d{3,4}$/.test(text)) {
        return text.padStart(5, '0');
    }

    if (/^\d{7,8}$/.test(text)) {
        const padded = text.padStart(9, '0');

        return `${padded.slice(0, 5)}-${padded.slice(5)}`;
    }

    if ((m = /^(\d{3,4})-(\d{4})$/.exec(text))) {
        return `${m[1].padStart(5, '0')}-${m[2]}`;
    }

    return text;
}

/**
 * A person's name in parts, from "Ada Lovelace" or "Lovelace, Ada".
 *
 * @param {string} value
 * @returns {{ first: string | null, last: string | null }}
 */
export function nameParts(value) {
    const text = value.trim();
    const comma = text.indexOf(',');

    if (comma !== -1) {
        const last = text.slice(0, comma).trim();
        const first = text.slice(comma + 1).trim();

        return { first: first === '' ? null : first, last: last === '' ? null : last };
    }

    const space = text.lastIndexOf(' ');

    if (space === -1) {
        return { first: null, last: text === '' ? null : text };
    }

    return { first: text.slice(0, space).trim(), last: text.slice(space + 1).trim() };
}

/**
 * Whether text is an email address, near enough to what DonorOS accepts:
 * one at sign, no spaces, and a dot in the domain.
 *
 * @param {string} value
 * @returns {boolean}
 */
export function isEmail(value) {
    return /^[^\s@"(),:;<>[\]\\]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(value) && !value.includes('..');
}

/**
 * @param {string} name
 * @returns {number | null}
 */
function monthNumber(name) {
    return MONTHS[/** @type {keyof typeof MONTHS} */ (name.slice(0, 3).toLowerCase())] ?? null;
}

/**
 * @param {string} value
 * @param {number} currentYear
 * @returns {number}
 */
function fullYear(value, currentYear) {
    if (value.length === 4) {
        return Number(value);
    }

    const year = Math.floor(currentYear / 100) * 100 + Number(value);

    return year > currentYear ? year - 100 : year;
}

/**
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @returns {boolean}
 */
function isDate(year, month, day) {
    const made = new Date(Date.UTC(year, month - 1, day));

    return month >= 1 && month <= 12 && day >= 1 && made.getUTCMonth() === month - 1 && made.getUTCDate() === day;
}
