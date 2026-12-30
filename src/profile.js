/**
 * A profile says what a file looks like without saying what is in it: its
 * columns, how full each is, the shape of its values, how many read as an
 * amount or a date, and how its columns line up with DonorOS's fields. It
 * is what a person, or an AI helping them, needs to work out a mapping.
 *
 * What a profile holds of the values themselves:
 *
 * - **Shapes, never text.** "Ada Lovelace" is shown as `Aa Aa`, and
 *   "617-555-0100" as `999-999-9999`.
 * - **Totals, never rows.** An amount column gives its sum and how many
 *   amounts are negative or zero. A date column gives its first and last
 *   year.
 * - **The words of a list, when the header says it is one.** A column such
 *   as Fund or Payment Type is shown as its words with a count of each,
 *   since a mapping cannot be written without them. A word is shown only
 *   when it stands on several rows, and only under a header that names a
 *   list: a type, a method, a status, a fund, a campaign. Any other column
 *   keeps its words to itself, until a person asks for them to be shown,
 *   and the profile says which were.
 *
 * A column that looks like it holds card or bank details is marked, so that
 * it is left behind.
 */

import { likelyKinds, spec, suggest, KINDS } from './spec.js';
import { boolean, currencyBeside, date, dateOrderEvidence, isEmail, key, money } from './values.js';

/** Values a column may have before the profile stops telling them apart. */
const DISTINCT_CAP = 200_000;

/** The most words a column may have and still be shown as a list. */
const LIST_MOST = 60;

const PAYMENT_HEADER = /cardn|ccn|cardlast|last4|lastfour|expir|expdate|cvv|cvc|securitycode|routing|^aba$|iban|swift|^bic$|^bsb$|sortcode|bankacc|bankno|banknum|accountlast|token|vault/;

const GOVERNMENT_HEADER = /^ssn$|socialsecurity|^sin$|^tin$|taxid|nationalid|passport|driverslicen/;

const PERSONAL_HEADER =
    /name|first|last|surname|spouse|partner|salutation|greeting|addressee|email|phone|mobile|cell|fax|address|street|addr|city|town|zip|postal|postcode|birth|dob|employer|contact|donor$|constituent$/;

/** Headers with "name" in them that name a thing and not a person. */
const THING_NAME = /^(fund|campaign|appeal|event|package|segment|project|program|designation|batch|file|list|report)(name|title)?$/;

/**
 * Headers of columns that hold the words of a list and nothing of a
 * person. Only such a column has its words shown without being asked: a
 * column of a few names, such as the staff who entered each gift, looks
 * like a list and is not one to show.
 */
const LIST_HEADER = /type|kind|method|status|fund|campaign|appeal|category|code$|currency|frequency|channel|source|segment|package|designation|restrict|tender|state$|province|country|region|active|archived|anonymous|acknowledg|receipt|deceased|donot|optout/;

/** Headers of columns that hold money, for a column of whole numbers that could as well be IDs. */
const AMOUNT_HEADER = /amount|amt$|total|value|paid|payment$|pledged|fee$|price|cost|balance|donation$|gift$|sum$|net$|gross|deductible|benefit|credit$/;

const FREE_TEXT_HEADER = /note|comment|memo|description|remark|narrative|body|text|message|detail|summary|subject/;

/**
 * @typedef {object} ColumnProfile
 * @property {string} header
 * @property {number} index
 * @property {number} filled Rows with a value.
 * @property {number} distinct Different values, up to a cap.
 * @property {boolean} [distinct_more] Whether there are more than the cap.
 * @property {boolean} unique Whether no value is on two rows.
 * @property {'payment' | 'government_id' | 'personal' | 'free_text' | null} holds What the column seems to hold that is not to be shown.
 * @property {{ amount: number, date: number, yes_no: number, email: number, whole_number: number }} reads_as How many of its values read as each.
 * @property {{ shape: string, rows: number }[]} shapes Its most common shapes.
 * @property {number} more_shapes How many other shapes it has.
 * @property {{ shortest: number, longest: number }} length
 * @property {{ sum_cents: string, negative: number, zero: number, unreadable: number, currencies: Record<string, number> }} [amounts] For a column of amounts: the total, and how many name each currency, by its code or a sign only it has.
 * @property {{ first_year: number, last_year: number, day_must_be_first: number, month_must_be_first: number, unreadable: number }} [dates] For a column of dates.
 * @property {{ value: string, rows: number }[]} [list] Its words, for a column that is a list.
 * @property {{ values: number, rows: number }} [list_others] The words not shown, and the rows they stand on.
 * @property {boolean} [shown_on_request] Whether its words are shown because a person asked.
 * @property {{ two_people?: number, household_word?: number, several_values?: number }} signals
 * @property {Partial<Record<import('./spec.js').Kind, string>>} suggests The DonorOS field its header suggests, for each kind of import.
 */

/**
 * @typedef {object} FileProfile
 * @property {string} name
 * @property {number} rows
 * @property {string} [encoding]
 * @property {string} [delimiter]
 * @property {string} [sha256]
 * @property {ColumnProfile[]} columns
 * @property {{ kind: import('./spec.js').Kind, matched: number, complete: boolean }[]} likely The kinds of record its headers suggest.
 */

/**
 * @typedef {object} Link
 * @property {{ file: string, column: string }} from
 * @property {{ file: string, column: string }} to A column whose values are each on one row.
 * @property {number} values_found Of the different values in `from`, how many are in `to`.
 * @property {number} values Different values in `from`.
 */

/**
 * @typedef {object} Profile
 * @property {1} profile
 * @property {string} donoros_version
 * @property {number} shown_from A word is shown when it stands on at least this many rows.
 * @property {FileProfile[]} files
 * @property {Link[]} links Columns of one file whose values are found in a column of another.
 */

/**
 * Reads the files given and profiles them together.
 *
 * @param {{ name: string, table: import('./csv.js').Table, encoding?: string, sha256?: string }[]} files
 * @param {{ showFrom?: number, show?: string[], currentYear?: number }} [options]
 * @returns {Profile}
 */
export function profileFiles(files, options = {}) {
    const showFrom = Math.max(2, options.showFrom ?? 3);
    const show = new Set((options.show ?? []).map(key));
    const currentYear = options.currentYear ?? new Date().getFullYear();
    /** @type {{ file: string, column: string, unique: boolean, values: Set<string> }[]} */
    const candidates = [];

    const profiles = files.map(({ name, table, encoding, sha256 }) => {
        const watchers = table.headers.map((header, index) => new ColumnWatcher(header, index));
        let rows = 0;

        for (const { cells } of table.rows) {
            rows++;

            for (let index = 0; index < watchers.length; index++) {
                watchers[index].see(cells[index] ?? '', currentYear);
            }
        }

        const columns = watchers.map((watcher) => watcher.profile(showFrom, show));

        for (const watcher of watchers) {
            const keyValues = watcher.keyValues();

            if (keyValues !== null) {
                candidates.push({ file: name, column: watcher.header, unique: watcher.isUnique(), values: keyValues });
            }
        }

        /** @type {FileProfile} */
        const file = { name, rows, encoding, delimiter: delimiterName(table.delimiter), sha256, columns, likely: likelyKinds(table.headers) };

        return withSuggestions(file);
    });

    return { profile: 1, donoros_version: spec.donoros_version, shown_from: showFrom, files: profiles, links: links(candidates) };
}

/**
 * Columns of one file whose values are mostly found in a column of another
 * where each value stands once: a gift's donor ID and the donor's own ID.
 *
 * @param {{ file: string, column: string, unique: boolean, values: Set<string> }[]} candidates
 * @returns {Link[]}
 */
function links(candidates) {
    /** @type {Link[]} */
    const found = [];

    for (const to of candidates.filter((candidate) => candidate.unique && candidate.values.size >= 3)) {
        for (const from of candidates) {
            if (from.file === to.file || from.values.size < 2) {
                continue;
            }

            let shared = 0;

            for (const value of from.values) {
                shared += to.values.has(value) ? 1 : 0;
            }

            if (shared / from.values.size >= 0.5) {
                found.push({
                    from: { file: from.file, column: from.column },
                    to: { file: to.file, column: to.column },
                    values_found: shared,
                    values: from.values.size,
                });
            }
        }
    }

    return found.sort((a, b) => b.values_found / b.values - a.values_found / a.values);
}

class ColumnWatcher {
    /** @type {Map<string, number>} */
    #counts = new Map();

    /** @type {Map<string, number>} */
    #shapes = new Map();

    #more = false;

    #filled = 0;

    #repeated = false;

    #shortest = Infinity;

    #longest = 0;

    #words = 0;

    #reads = { amount: 0, date: 0, yes_no: 0, email: 0, whole_number: 0 };

    #sum = 0n;

    /** @type {Map<string, number>} */
    #currencies = new Map();

    #negative = 0;

    #zero = 0;

    #firstYear = Infinity;

    #lastYear = -Infinity;

    #order = { dayFirst: 0, monthFirst: 0 };

    #twoPeople = 0;

    #householdWord = 0;

    #several = 0;

    #phones = 0;

    #cards = 0;

    #governmentIds = 0;

    /**
     * @param {string} header
     * @param {number} index
     */
    constructor(header, index) {
        this.header = header;
        this.index = index;
        this.headerKey = key(header);
    }

    /**
     * @param {string} value
     * @param {number} currentYear
     */
    see(value, currentYear) {
        if (value === '') {
            return;
        }

        this.#filled++;
        this.#shortest = Math.min(this.#shortest, value.length);
        this.#longest = Math.max(this.#longest, value.length);
        this.#words += value.split(' ').length;

        const seen = this.#counts.get(value);

        if (seen !== undefined) {
            this.#counts.set(value, seen + 1);
            this.#repeated = true;
        } else if (this.#counts.size < DISTINCT_CAP) {
            this.#counts.set(value, 1);
        } else {
            this.#more = true;
        }

        const shaped = shape(value);
        this.#shapes.set(shaped, (this.#shapes.get(shaped) ?? 0) + 1);

        const cents = money(value);

        if (cents !== null) {
            const currency = currencyBeside(value);

            if (currency !== null) {
                this.#currencies.set(currency, (this.#currencies.get(currency) ?? 0) + 1);
            }

            this.#reads.amount++;
            this.#sum += cents;
            this.#negative += cents < 0n ? 1 : 0;
            this.#zero += cents === 0n ? 1 : 0;
        }

        const day = date(value, 'mdy', currentYear) ?? date(value, 'dmy', currentYear);

        if (day !== null && !/^\d{5}$/.test(value)) {
            this.#reads.date++;
            const year = Number(day.slice(0, 4));
            this.#firstYear = Math.min(this.#firstYear, year);
            this.#lastYear = Math.max(this.#lastYear, year);
            const evidence = dateOrderEvidence([value]);
            this.#order.dayFirst += evidence.dayFirst;
            this.#order.monthFirst += evidence.monthFirst;
        }

        this.#reads.yes_no += boolean(value, spec.words) === null ? 0 : 1;
        this.#reads.email += isEmail(value) ? 1 : 0;
        this.#reads.whole_number += /^\d+$/.test(value) ? 1 : 0;
        this.#twoPeople += /\s(&|and)\s/i.test(` ${value} `) ? 1 : 0;
        this.#householdWord += /\b(household|family)\b/i.test(value) ? 1 : 0;
        this.#several += /[;\n]|,\s*\S+@/.test(value) ? 1 : 0;

        const digits = value.replace(/[\s().+-]/g, '');
        this.#phones += /^\d{10,12}$/.test(digits) && /[\s().-]/.test(value) ? 1 : 0;
        this.#cards += /^\d{13,19}$/.test(digits) && luhn(digits) ? 1 : 0;
        this.#governmentIds += /^\d{3}-\d{2}-\d{4}$/.test(value) ? 1 : 0;
    }

    isUnique() {
        return this.#filled > 0 && !this.#repeated && !this.#more;
    }

    /**
     * The column's values, for finding the columns of other files that
     * refer to it, or null where it could not be a key: free text, amounts,
     * dates, and columns of a few words.
     *
     * @returns {Set<string> | null}
     */
    keyValues() {
        const holds = this.holds();

        if (this.#more || holds === 'free_text' || holds === 'payment' || holds === 'government_id' || this.#longest > 80 || this.#counts.size < 2) {
            return null;
        }

        if (this.#isMostly('date') || this.#isMostly('yes_no') || (this.#isMostly('amount') && !this.#isMostly('whole_number'))) {
            return null;
        }

        return new Set(this.#counts.keys());
    }

    /**
     * @returns {ColumnProfile['holds']}
     */
    holds() {
        const half = this.#filled / 2;

        if (PAYMENT_HEADER.test(this.headerKey) || (this.#filled > 0 && this.#cards >= half)) {
            return 'payment';
        }

        if (GOVERNMENT_HEADER.test(this.headerKey) || (this.#filled > 0 && this.#governmentIds >= half)) {
            return 'government_id';
        }

        if (this.#filled > 0 && (this.#reads.email >= half || this.#phones >= half)) {
            return 'personal';
        }

        // "Email Opt Out" has a contact detail in its header and none in its cells.
        if (this.#isYesOrNo()) {
            return null;
        }

        if (FREE_TEXT_HEADER.test(this.headerKey) || (this.#filled > 0 && (this.#words / this.#filled >= 4 || this.#longest > 120))) {
            return 'free_text';
        }

        return PERSONAL_HEADER.test(this.headerKey) && !THING_NAME.test(this.headerKey) ? 'personal' : null;
    }

    /**
     * @param {number} showFrom
     * @param {Set<string>} show
     * @returns {ColumnProfile}
     */
    profile(showFrom, show) {
        const holds = this.holds();
        const shapes = [...this.#shapes].sort((a, b) => b[1] - a[1]);
        const shown = holds === 'free_text' ? [] : shapes.slice(0, 6);

        /** @type {ColumnProfile} */
        const column = {
            header: this.header,
            index: this.index,
            filled: this.#filled,
            distinct: this.#counts.size,
            unique: this.isUnique(),
            holds,
            reads_as: { ...this.#reads },
            shapes: shown.map(([shaped, rows]) => ({ shape: shaped, rows })),
            more_shapes: shapes.length - shown.length,
            length: { shortest: this.#filled === 0 ? 0 : this.#shortest, longest: this.#longest },
            signals: {},
            suggests: {},
        };

        if (this.#more) {
            column.distinct_more = true;
        }

        // A column of whole numbers is as likely a column of IDs, as a gift's donor is. It is amounts when its header says so, or when its values carry pennies or a currency.
        if (this.#isMostly('amount') && !this.#isMostly('date') && holds === null && (!this.#isMostly('whole_number') || AMOUNT_HEADER.test(this.headerKey))) {
            column.amounts = { sum_cents: String(this.#sum), negative: this.#negative, zero: this.#zero, unreadable: this.#filled - this.#reads.amount, currencies: Object.fromEntries(this.#currencies) };
        }

        if (this.#isMostly('date')) {
            column.dates = {
                first_year: this.#firstYear,
                last_year: this.#lastYear,
                day_must_be_first: this.#order.dayFirst,
                month_must_be_first: this.#order.monthFirst,
                unreadable: this.#filled - this.#reads.date,
            };
        }

        const asked = show.has(this.headerKey) && holds !== 'payment' && holds !== 'government_id';

        // The words for yes and no say nothing of anyone, so they are shown however few rows hold one.
        const yesOrNo = holds === null && this.#isYesOrNo();

        if (asked || yesOrNo || (holds === null && LIST_HEADER.test(this.headerKey) && !this.#more && this.#counts.size <= LIST_MOST && !column.amounts && !column.dates)) {
            const listed = [...this.#counts]
                // A word on a row or two is about one person, whoever asked for the column: a fund named for someone's need, a reason that is a note about them.
                .filter(([value, rows]) => yesOrNo || (rows >= showFrom && (asked || (!/\d{7,}/.test(value.replace(/[\s().-]/g, '')) && !value.includes('@')))))
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                .slice(0, asked ? 500 : LIST_MOST);
            const rows = listed.reduce((total, [, count]) => total + count, 0);

            if (listed.length > 0 || asked) {
                column.list = listed.map(([value, count]) => ({ value, rows: count }));
                column.list_others = { values: this.#counts.size - listed.length, rows: this.#filled - rows };
            }

            if (asked) {
                column.shown_on_request = true;
            }
        }

        if (this.#twoPeople > 0 && holds === 'personal') {
            column.signals.two_people = this.#twoPeople;
        }

        if (this.#householdWord > 0 && holds === 'personal') {
            column.signals.household_word = this.#householdWord;
        }

        if (this.#several > 0 && holds === 'personal') {
            column.signals.several_values = this.#several;
        }

        return column;
    }

    /**
     * @param {'amount' | 'date' | 'yes_no' | 'email' | 'whole_number'} kind
     */
    #isMostly(kind) {
        return this.#filled > 0 && this.#reads[kind] / this.#filled >= 0.9;
    }

    /**
     * Whether every value is a word for yes or for no, and not a number: a
     * column of ones and zeros may be a count.
     */
    #isYesOrNo() {
        return this.#filled > 0 && this.#reads.yes_no === this.#filled && this.#reads.whole_number < this.#filled && this.#counts.size <= 4;
    }
}

/**
 * Adds to each column the DonorOS field its header suggests, for each kind
 * of import the file could be.
 *
 * @param {FileProfile} file
 * @returns {FileProfile}
 */
function withSuggestions(file) {
    const headers = file.columns.map((column) => column.header);

    for (const kind of KINDS) {
        for (const [index, field] of Object.entries(suggest(kind, headers))) {
            file.columns[Number(index)].suggests[kind] = field;
        }
    }

    return file;
}

/**
 * The shape of a value: a run of capital letters as `A`, a run of small
 * letters as `a`, each digit as `9`, and everything else as it stands.
 *
 * @param {string} value
 * @returns {string}
 */
export function shape(value) {
    return value
        .replace(/\p{Lu}+/gu, 'A')
        .replace(/[\p{Ll}\p{Lo}\p{Lm}\p{M}]+/gu, 'a')
        .replace(/\p{N}/gu, '9')
        .slice(0, 40);
}

/**
 * @param {string} digits
 * @returns {boolean} Whether a run of digits passes the check that card numbers pass.
 */
function luhn(digits) {
    let sum = 0;

    for (let index = 0; index < digits.length; index++) {
        let digit = Number(digits[digits.length - 1 - index]);

        if (index % 2 === 1) {
            digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
        }

        sum += digit;
    }

    return sum % 10 === 0;
}

/**
 * @param {string} delimiter
 * @returns {string}
 */
function delimiterName(delimiter) {
    return { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' }[delimiter] ?? delimiter;
}

/**
 * Whether a header names card, bank, or government-ID details, which the
 * kit never carries into a file it writes.
 *
 * @param {string} header
 * @returns {'payment' | 'government_id' | null}
 */
export function neverCarried(header) {
    const compared = key(header);

    if (PAYMENT_HEADER.test(compared)) {
        return 'payment';
    }

    return GOVERNMENT_HEADER.test(compared) ? 'government_id' : null;
}
