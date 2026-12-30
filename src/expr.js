/**
 * The small language a manifest is written in. An expression says where a
 * field's value comes from, and a condition says which rows something
 * applies to. Both are plain data, so a manifest can be read, compared, and
 * approved, and both are compiled once and then run for every row.
 *
 * There is no way to run code from a manifest. What it cannot say, the kit
 * cannot do, and a person does by hand.
 */

import { Sha256 } from './sha256.js';
import { date, decimal, isEmail, money, nameParts, same as alike } from './values.js';

/**
 * Why a row cannot be written.
 */
export class RowIssue extends Error {
    /**
     * @param {string} code A short name for the reason, the same for every row it stops.
     * @param {string} message The reason in plain words, with nothing of the row in it.
     * @param {string} [value] The value at fault, where it is a word of a list and not something personal.
     */
    constructor(code, message, value) {
        super(message);
        this.code = code;
        this.value = value;
    }
}

/**
 * Something wrong with the manifest itself, found before any row is read.
 */
export class ManifestError extends Error {
    /**
     * @param {string} path Where in the manifest, such as `outputs[1].fields.amount`.
     * @param {string} message
     */
    constructor(path, message) {
        super(`${path}: ${message}`);
        this.path = path;
        this.reason = message;
    }
}

/**
 * @typedef {object} Row
 * @property {string[]} cells
 * @property {number} line
 */

/**
 * @typedef {object} Scope What an expression is compiled against.
 * @property {string} input The name of the input its columns belong to.
 * @property {Map<string, number>} columns The position of each column, by header.
 * @property {Record<string, unknown>} define Named expressions.
 * @property {Set<string>} used Collects the headers read.
 * @property {(input: string) => { headers: string[], rows: Iterable<Row> } | null} table Another input, for a lookup.
 * @property {(what: string) => void} blanked Counts a value left blank on purpose.
 * @property {{ dateOrder: 'mdy' | 'dmy', currentYear: number }} settings
 * @property {Map<string, unknown>} cache Kept between the passes of a build, for lookups.
 * @property {(() => void)[]} resets Called before each pass, to start counting again.
 * @property {string[]} [defining] The named expressions being compiled, to catch one that names itself.
 * @property {(path: string, says: string) => void} [assume] Notes something the mapping takes to be so, which a person should have been asked.
 */

/** @typedef {(row: Row) => string} Compiled */

/**
 * @param {unknown} expression
 * @param {Scope} scope
 * @param {string} path
 * @returns {Compiled}
 */
export function compile(expression, scope, path) {
    if (typeof expression === 'string') {
        return column(expression, scope, path);
    }

    if (expression === null || typeof expression !== 'object' || Array.isArray(expression)) {
        throw new ManifestError(path, 'An expression is a column header in quotes, or an object such as {"value": "text"}.');
    }

    const e = /** @type {Record<string, any>} */ (expression);
    const list = (/** @type {unknown} */ items, /** @type {string} */ name) => {
        if (!Array.isArray(items) || items.length === 0) {
            throw new ManifestError(`${path}.${name}`, 'Give a list of expressions.');
        }

        return items.map((item, index) => compile(item, scope, `${path}.${name}[${index}]`));
    };

    if ('col' in e) {
        return column(e.col, scope, `${path}.col`);
    }

    if ('value' in e) {
        const text = String(e.value);

        return () => text;
    }

    if ('ref' in e) {
        if (!Object.hasOwn(scope.define, e.ref)) {
            throw new ManifestError(`${path}.ref`, `Nothing is defined as "${e.ref}".`);
        }

        if (scope.defining?.includes(e.ref)) {
            throw new ManifestError(`${path}.ref`, `"${e.ref}" is defined by itself.`);
        }

        return compile(scope.define[e.ref], { ...scope, defining: [...(scope.defining ?? []), e.ref] }, `define.${e.ref}`);
    }

    if ('join' in e) {
        const parts = list(e.join, 'join');
        const glue = e.with ?? ' ';

        return (row) =>
            parts
                .map((part) => part(row))
                .filter((part) => part !== '')
                .join(glue);
    }

    if ('first' in e) {
        const parts = list(e.first, 'first');

        return (row) => {
            for (const part of parts) {
                const value = part(row);

                if (value !== '') {
                    return value;
                }
            }

            return '';
        };
    }

    if ('map' in e) {
        return mapped(e, scope, path);
    }

    if ('split' in e) {
        const from = compile(e.split, scope, `${path}.split`);
        const by = e.by;
        const take = e.take ?? 0;

        if (typeof by !== 'string' || by === '' || !Number.isInteger(take)) {
            throw new ManifestError(path, 'A split needs "by", the text to split at, and "take", the number of the part to keep: 0 for the first, -1 for the last.');
        }

        return (row) => {
            const parts = from(row).split(by);

            return (parts.at(take) ?? '').trim();
        };
    }

    if ('match' in e || 'replace' in e) {
        const from = compile(e.match ?? e.replace, scope, `${path}.${'match' in e ? 'match' : 'replace'}`);
        const pattern = regex(e.pattern, e.flags, `${path}.pattern`, 'replace' in e);

        if ('replace' in e) {
            const replacement = String(e.with ?? '');

            return (row) => from(row).replace(pattern, replacement).trim();
        }

        const group = e.group ?? 0;

        return (row) => (pattern.exec(from(row))?.[group] ?? '').trim();
    }

    if ('name' in e) {
        const from = compile(e.name, scope, `${path}.name`);

        if (e.part !== 'first' && e.part !== 'last') {
            throw new ManifestError(`${path}.part`, 'Say which part of the name: "first" or "last".');
        }

        return (row) => nameParts(from(row))[/** @type {'first' | 'last'} */ (e.part)] ?? '';
    }

    if ('id' in e) {
        return derivedId(e, scope, path);
    }

    if ('lookup' in e) {
        return lookup(e, scope, path);
    }

    if ('when' in e) {
        const test = compileCondition(e.when, scope, `${path}.when`);
        const then = compile(e.then ?? { value: '' }, scope, `${path}.then`);
        const otherwise = compile(e.else ?? { value: '' }, scope, `${path}.else`);

        return (row) => (test(row) ? then(row) : otherwise(row));
    }

    if ('amount' in e) {
        const from = compile(e.amount, scope, `${path}.amount`);
        const sign = e.sign;

        if (!['negative', 'positive', 'flip'].includes(sign)) {
            throw new ManifestError(`${path}.sign`, 'Say what becomes of the sign: "negative", "positive", or "flip".');
        }

        return (row) => {
            const value = from(row);

            if (value === '') {
                return '';
            }

            const cents = money(value);

            if (cents === null) {
                throw new RowIssue('amount.unreadable', 'An amount cannot be read.');
            }

            const absolute = cents < 0n ? -cents : cents;

            return decimal(sign === 'flip' ? -cents : sign === 'negative' ? -absolute : absolute);
        };
    }

    if ('if_valid' in e) {
        const from = compile(e.from, scope, `${path}.from`);
        /** @type {Record<string, (value: string) => boolean>} */
        const tests = {
            email: isEmail,
            amount: (value) => money(value) !== null,
            date: (value) => date(value, scope.settings.dateOrder, scope.settings.currentYear) !== null,
        };
        const test = tests[e.if_valid];

        if (test === undefined) {
            throw new ManifestError(`${path}.if_valid`, 'Say what the value must be to be kept: "email", "amount", or "date".');
        }

        const what = `${describe(e.from)} that could not be read as ${e.if_valid === 'date' ? 'a date' : e.if_valid === 'email' ? 'an email address' : 'an amount'}`;
        scope.assume?.(path, `Leaves ${describe(e.from)} blank on a row where it cannot be read as ${e.if_valid === 'date' ? 'a date' : e.if_valid === 'email' ? 'an email address' : 'an amount'}.`);

        return (row) => {
            const value = from(row);

            if (value !== '' && !test(value)) {
                scope.blanked(what);

                return '';
            }

            return value;
        };
    }

    throw new ManifestError(path, `"${Object.keys(e)[0] ?? '{}'}" is not something an expression can do.`);
}

/**
 * @param {unknown} condition
 * @param {Scope} scope
 * @param {string} path
 * @returns {(row: Row) => boolean}
 */
export function compileCondition(condition, scope, path) {
    if (condition === null || typeof condition !== 'object' || Array.isArray(condition)) {
        throw new ManifestError(path, 'A condition is an object such as {"col": "Type", "is": "Pledge"}.');
    }

    const c = /** @type {Record<string, any>} */ (condition);

    for (const word of ['all', 'any']) {
        if (word in c) {
            if (!Array.isArray(c[word]) || c[word].length === 0) {
                throw new ManifestError(`${path}.${word}`, 'Give a list of conditions.');
            }

            const tests = c[word].map((/** @type {unknown} */ item, /** @type {number} */ index) => compileCondition(item, scope, `${path}.${word}[${index}]`));

            return word === 'all' ? (row) => tests.every((test) => test(row)) : (row) => tests.some((test) => test(row));
        }
    }

    if ('not' in c) {
        const test = compileCondition(c.not, scope, `${path}.not`);

        return (row) => !test(row);
    }

    if (!('col' in c) && !('of' in c)) {
        throw new ManifestError(path, 'Say what the condition looks at: "col" for a column, or "of" for an expression.');
    }

    const subject = 'of' in c ? compile(c.of, scope, `${path}.of`) : column(c.col, scope, `${path}.col`);

    if ('is' in c) {
        const wanted = alike(String(c.is));

        return (row) => alike(subject(row)) === wanted;
    }

    if ('in' in c) {
        if (!Array.isArray(c.in)) {
            throw new ManifestError(`${path}.in`, 'Give a list of values.');
        }

        const wanted = new Set(c.in.map((/** @type {unknown} */ item) => alike(String(item))));

        return (row) => wanted.has(alike(subject(row)));
    }

    if ('blank' in c) {
        return c.blank ? (row) => subject(row) === '' : (row) => subject(row) !== '';
    }

    if ('matches' in c) {
        const pattern = regex(c.matches, c.flags, `${path}.matches`, false);

        return (row) => pattern.test(subject(row));
    }

    if ('amount' in c) {
        /** @type {Record<string, (cents: bigint | null) => boolean>} */
        const tests = {
            negative: (cents) => cents !== null && cents < 0n,
            positive: (cents) => cents !== null && cents > 0n,
            zero: (cents) => cents === 0n,
            unreadable: (cents) => cents === null,
        };
        const test = tests[c.amount];

        if (test === undefined) {
            throw new ManifestError(`${path}.amount`, 'Say what the amount is: "negative", "positive", "zero", or "unreadable".');
        }

        return (row) => {
            const value = subject(row);

            return value === '' ? false : test(money(value));
        };
    }

    throw new ManifestError(path, 'Say what the condition asks: "is", "in", "blank", "matches", or "amount".');
}

/**
 * @param {unknown} header
 * @param {Scope} scope
 * @param {string} path
 * @returns {Compiled}
 */
function column(header, scope, path) {
    if (typeof header !== 'string' || !scope.columns.has(header)) {
        throw new ManifestError(path, `"${header}" is not a column of ${scope.input}. Write a header exactly as the file has it.`);
    }

    const index = /** @type {number} */ (scope.columns.get(header));
    scope.used.add(header);

    return (row) => row.cells[index] ?? '';
}

/**
 * @param {Record<string, any>} e
 * @param {Scope} scope
 * @param {string} path
 * @returns {Compiled}
 */
function mapped(e, scope, path) {
    const from = compile(e.map, scope, `${path}.map`);

    if (e.to === null || typeof e.to !== 'object' || Array.isArray(e.to)) {
        throw new ManifestError(`${path}.to`, 'Give what each value becomes, such as {"Visa": "card"}.');
    }

    /** @type {Map<string, string>} */
    const to = new Map();

    for (const [value, becomes] of Object.entries(e.to)) {
        if (to.has(alike(value))) {
            throw new ManifestError(`${path}.to`, `"${value}" is given twice, once written another way.`);
        }

        to.set(alike(value), String(becomes));
    }

    const otherwise = e.else ?? 'fail';

    if (otherwise !== 'fail' && otherwise !== 'keep' && otherwise !== 'blank' && !(typeof otherwise === 'object' && otherwise !== null)) {
        throw new ManifestError(`${path}.else`, 'Say what becomes of a value that is not listed: "fail", "keep", "blank", or an expression.');
    }

    const fallback = typeof otherwise === 'object' ? compile(otherwise, scope, `${path}.else`) : null;
    const what = `${describe(e.map)} that the mapping's list does not hold`;
    scope.assume?.(path, `Reads the words under ${describe(e.map)} as others: ${Object.entries(e.to).slice(0, 8).map(([from, to]) => `"${from}" as "${to}"`).join(', ')}${Object.keys(e.to).length > 8 ? ', and more' : ''}.`);

    return (row) => {
        const value = from(row);
        const becomes = to.get(alike(value));

        if (becomes !== undefined) {
            return becomes;
        }

        if (value === '' || otherwise === 'keep') {
            return value;
        }

        if (otherwise === 'blank') {
            scope.blanked(what);

            return '';
        }

        if (fallback !== null) {
            return fallback(row);
        }

        throw new RowIssue('map.unlisted', `A value under ${describe(e.map)} is not among those the mapping lists.`, value);
    };
}

/**
 * An ID made from a row's own values, for a file that has none: the same
 * values always make the same ID, however they are capitalized or spaced,
 * so a later run of the same file changes nothing.
 *
 * @param {Record<string, any>} e
 * @param {Scope} scope
 * @param {string} path
 * @returns {Compiled}
 */
function derivedId(e, scope, path) {
    if (!Array.isArray(e.id) || e.id.length === 0) {
        throw new ManifestError(`${path}.id`, 'Give the expressions the ID is made from.');
    }

    const parts = e.id.map((/** @type {unknown} */ item, /** @type {number} */ index) => compile(item, scope, `${path}.id[${index}]`));
    const prefix = String(e.prefix ?? '');
    const same = e.same ?? 'one';

    if (same !== 'one' && same !== 'numbered') {
        throw new ManifestError(`${path}.same`, 'Say what two rows with the same values are: "one" record with one ID, or "numbered", each with an ID of its own.');
    }

    /** @type {Map<string, number>} */
    let seen = new Map();
    scope.resets.push(() => {
        seen = new Map();
    });

    return (row) => {
        const values = parts.map((/** @type {Compiled} */ part) => alike(part(row)));

        if (values.every((/** @type {string} */ value) => value === '')) {
            return '';
        }

        const digest = new Sha256().update(values.join('\u001f')).hex().slice(0, 16);

        if (same === 'one') {
            return prefix + digest;
        }

        const count = (seen.get(digest) ?? 0) + 1;
        seen.set(digest, count);

        return count === 1 ? prefix + digest : `${prefix}${digest}-${count}`;
    };
}

/**
 * A value from the row of another input that matches this one.
 *
 * @param {Record<string, any>} e
 * @param {Scope} scope
 * @param {string} path
 * @returns {Compiled}
 */
function lookup(e, scope, path) {
    const spec = e.lookup;

    if (spec === null || typeof spec !== 'object' || typeof spec.in !== 'string' || typeof spec.take !== 'string' || typeof spec.where !== 'object') {
        throw new ManifestError(`${path}.lookup`, 'A lookup needs "in", the input to look in, "where", its columns and what each must equal, and "take", the column to bring back.');
    }

    const table = scope.table(spec.in);

    if (table === null) {
        throw new ManifestError(`${path}.lookup.in`, `"${spec.in}" is not an input.`);
    }

    const theirs = Object.keys(spec.where);
    const position = (/** @type {string} */ header) => {
        const index = table.headers.indexOf(header);

        if (index === -1) {
            throw new ManifestError(`${path}.lookup`, `"${header}" is not a column of ${spec.in}.`);
        }

        return index;
    };
    const theirPositions = theirs.map(position);
    const takePosition = position(spec.take);
    const ours = theirs.map((header) => compile(spec.where[header], scope, `${path}.lookup.where.${header}`));
    const missing = spec.missing ?? 'blank';
    const several = spec.several ?? 'fail';
    const cacheKey = `lookup:${spec.in}:${theirs.join('\u001f')}:${spec.take}`;
    const SEVERAL = Symbol('several');

    const index = () => {
        let built = /** @type {Map<string, string | symbol> | undefined} */ (scope.cache.get(cacheKey));

        if (built === undefined) {
            built = new Map();

            for (const row of table.rows) {
                const found = theirPositions.map((at) => alike(row.cells[at] ?? '')).join('\u001f');
                const taken = row.cells[takePosition] ?? '';
                const before = built.get(found);

                if (before === undefined) {
                    built.set(found, taken);
                } else if (before !== taken && several !== 'first') {
                    built.set(found, SEVERAL);
                }
            }

            scope.cache.set(cacheKey, built);
        }

        return built;
    };

    return (row) => {
        const wanted = ours.map((part) => alike(part(row)));

        if (wanted.every((value) => value === '')) {
            return '';
        }

        const found = index().get(wanted.join('\u001f'));

        if (found === SEVERAL) {
            throw new RowIssue('lookup.several', `More than one row of ${spec.in} matches, with different values under ${spec.take}.`);
        }

        if (found === undefined) {
            if (missing === 'fail') {
                throw new RowIssue('lookup.missing', `No row of ${spec.in} matches.`);
            }

            return '';
        }

        return /** @type {string} */ (found);
    };
}

/**
 * @param {unknown} pattern
 * @param {unknown} flags
 * @param {string} path
 * @param {boolean} everywhere Whether every match is wanted, and not the first.
 * @returns {RegExp}
 */
function regex(pattern, flags, path, everywhere) {
    if (typeof pattern !== 'string' || pattern.length > 200) {
        throw new ManifestError(path, 'Give a pattern as text of at most 200 characters.');
    }

    try {
        return new RegExp(pattern, `${everywhere ? 'g' : ''}${flags === 'i' ? 'i' : ''}u`);
    } catch {
        throw new ManifestError(path, `"${pattern}" is not a pattern that can be read.`);
    }
}

/**
 * An expression in a few words, for a message.
 *
 * @param {unknown} expression
 * @returns {string}
 */
export function describe(expression) {
    if (typeof expression === 'string') {
        return `"${expression}"`;
    }

    if (expression !== null && typeof expression === 'object' && 'col' in expression) {
        return `"${expression.col}"`;
    }

    return 'a value the mapping works out';
}
