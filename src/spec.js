/**
 * What DonorOS's import reads: the fields of each kind of record, how each
 * value is read, and what a row cannot do without. The fields, headers,
 * limits, and words come from DonorOS itself, in spec-data.js. How each
 * field's value is read is said here, from DonorOS's migration guide.
 */

import data from './spec-data.js';
import { key } from './values.js';

/** @typedef {'funds' | 'campaigns' | 'constituents' | 'gifts' | 'notes'} Kind */

/**
 * How a field's value is read.
 *
 * @typedef {'text' | 'id' | 'amount' | 'date' | 'boolean' | 'email' | 'currency' | 'country' | 'payment_method' | 'soft_credit_type' | 'note_type' | 'household_role' | 'affiliation_role' | 'constituent_type' | 'restriction' | 'in_use'} FieldType
 */

/** @type {Record<Kind, Record<string, FieldType>>} */
const TYPES = {
    funds: { legacy_id: 'id', restriction: 'restriction', archived: 'in_use', active: 'in_use' },
    campaigns: { legacy_id: 'id', parent_legacy_id: 'id', starts_on: 'date', ends_on: 'date', goal: 'amount', archived: 'in_use', active: 'in_use' },
    constituents: {
        legacy_id: 'id',
        type: 'constituent_type',
        household_key: 'id',
        household_role: 'household_role',
        affiliation_legacy_id: 'id',
        affiliation_role: 'affiliation_role',
        email: 'email',
        country: 'country',
        do_not_email: 'boolean',
        do_not_mail: 'boolean',
        do_not_call: 'boolean',
        deceased: 'boolean',
    },
    gifts: {
        constituent_legacy_id: 'id',
        email: 'email',
        legacy_gift_id: 'id',
        amount: 'amount',
        currency: 'currency',
        gift_date: 'date',
        payment_method: 'payment_method',
        fund_legacy_id: 'id',
        campaign_legacy_id: 'id',
        fair_market_value: 'amount',
        tax_deductible: 'amount',
        acknowledged: 'boolean',
        anonymous: 'boolean',
        soft_credit_legacy_id: 'id',
        soft_credit_amount: 'amount',
        soft_credit_type: 'soft_credit_type',
        refund_of_legacy_gift_id: 'id',
    },
    notes: { legacy_id: 'id', constituent_legacy_id: 'id', email: 'email', occurred_on: 'date', type: 'note_type' },
};

/**
 * The fields a row cannot do without: one of each group.
 *
 * @type {Record<Kind, { oneOf: string[], say: string }[]>}
 */
export const REQUIRED = {
    funds: [{ oneOf: ['name'], say: "the fund's name" }],
    campaigns: [{ oneOf: ['name'], say: "the campaign's name" }],
    constituents: [{ oneOf: ['first_name', 'last_name', 'full_name', 'organization_name'], say: 'a name' }],
    gifts: [
        { oneOf: ['amount'], say: 'the gift amount' },
        { oneOf: ['gift_date'], say: 'the gift date' },
        { oneOf: ['constituent_legacy_id', 'email'], say: "who gave: the constituent's legacy ID, or their email address" },
    ],
    notes: [
        { oneOf: ['subject', 'body'], say: 'the note itself, or its subject' },
        { oneOf: ['occurred_on'], say: 'the date of the note' },
        { oneOf: ['constituent_legacy_id', 'email'], say: "whom the note is about: the constituent's legacy ID, or their email address" },
    ],
};

/** The field that holds a record's own identifier, for each kind. */
export const LEGACY_ID = { funds: 'legacy_id', campaigns: 'legacy_id', constituents: 'legacy_id', gifts: 'legacy_gift_id', notes: 'legacy_id' };

/** The field a second column of the same kind goes to. */
const OVERFLOW = { email: 'other_emails', phone: 'other_phones' };

export const spec = data;

/** @type {Kind[]} */
export const KINDS = /** @type {Kind[]} */ (data.kinds);

/**
 * @param {Kind} kind
 * @returns {string[]} The keys of the fields a kind of import reads, in DonorOS's order.
 */
export function fieldKeys(kind) {
    return data.fields[kind].map((field) => field.key);
}

/**
 * @param {Kind} kind
 * @param {string} field
 * @returns {FieldType}
 */
export function fieldType(kind, field) {
    return TYPES[kind][field] ?? 'text';
}

/**
 * @param {Kind} kind
 * @param {string} field
 * @returns {string}
 */
export function fieldLabel(kind, field) {
    return data.fields[kind].find((candidate) => candidate.key === field)?.label ?? field;
}

/**
 * The longest a field's value can be, or null where DonorOS sets no limit
 * the import checks.
 *
 * @param {Kind} kind
 * @param {string} field
 * @returns {number | null}
 */
export function fieldLimit(kind, field) {
    const limits = data.limits;

    if (fieldType(kind, field) === 'id') {
        return limits.legacy_id;
    }

    if (kind === 'constituents') {
        const address = { address_line1: 'line1', address_line2: 'line2', city: 'city', region: 'region', postal_code: 'postal_code' };

        return (
            /** @type {Record<string, number>} */ (limits.constituents)[field] ??
            /** @type {Record<string, number>} */ (limits.address)[/** @type {Record<string, string>} */ (address)[field]] ??
            null
        );
    }

    if (kind === 'gifts' && field === 'check_number') {
        return limits.check_number;
    }

    return kind === 'notes' && field === 'subject' ? limits.note_subject : null;
}

/**
 * The field each column most likely holds, by the column's position, as
 * DonorOS's import suggests it. A column no field claims is left out, and
 * no field is given twice. Of two columns that could hold a field, the one
 * whose header names it more plainly is suggested, and a second column of
 * email addresses or phone numbers is suggested as the field of the others.
 *
 * @param {Kind} kind
 * @param {readonly string[]} headers
 * @returns {Record<number, string>}
 */
export function suggest(kind, headers) {
    /** @type {Map<string, string>} */
    const byAlias = new Map();
    const fields = data.fields[kind];
    const known = fields.map((field) => field.key);
    const claim = (/** @type {string} */ name, /** @type {string} */ field) => {
        if (!byAlias.has(key(name))) {
            byAlias.set(key(name), field);
        }
    };

    for (const field of fields) {
        field.aliases.forEach((alias) => claim(alias, field.key));
    }

    for (const field of fields) {
        claim(field.key, field.key);
        claim(field.label, field.key);
    }

    const plainness = new Map([...byAlias.keys()].map((name, index) => [name, index]));
    /** @type {Map<number, { field: string, plainness: number }>} */
    const claims = new Map();

    headers.forEach((header, index) => {
        const name = key(header);
        const field = byAlias.get(name);

        if (field !== undefined) {
            claims.set(index, { field, plainness: /** @type {number} */ (plainness.get(name)) });
        }
    });

    /** @type {Map<string, number>} */
    const imported = new Map();

    for (const [index, made] of claims) {
        const current = imported.get(made.field);

        if (current === undefined || made.plainness < /** @type {{ plainness: number }} */ (claims.get(current)).plainness) {
            imported.set(made.field, index);
        }
    }

    /** @type {Record<number, string>} */
    const mapping = {};

    for (const [index, made] of claims) {
        /** @type {string | null} */
        let field = made.field;

        if (imported.get(field) !== index) {
            const overflow = /** @type {Record<string, string>} */ (OVERFLOW)[field];
            field = overflow !== undefined && known.includes(overflow) ? overflow : null;
        }

        if (field !== null && !Object.values(mapping).includes(field)) {
            mapping[index] = field;
        }
    }

    return mapping;
}

/**
 * The kinds of record a file's headers suggest, most likely first, each
 * with the number of its columns a field claims and whether the fields a
 * row cannot do without are among them.
 *
 * @param {readonly string[]} headers
 * @returns {{ kind: Kind, matched: number, complete: boolean }[]}
 */
export function likelyKinds(headers) {
    return KINDS.map((kind) => {
        const fields = Object.values(suggest(kind, headers));

        return { kind, matched: fields.length, complete: REQUIRED[kind].every((group) => group.oneOf.some((field) => fields.includes(field))) };
    })
        .filter((candidate) => candidate.matched > 0)
        .sort((a, b) => b.matched - a.matched || Number(b.complete) - Number(a.complete))
        // A file of constituents has a name and a code in it too. A kind that fits far fewer columns than the best is not a likely one.
        .filter((candidate, _, all) => candidate.matched * 2 >= all[0].matched);
}
