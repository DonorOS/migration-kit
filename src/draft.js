/**
 * A first manifest, written from a profile with no AI: each file becomes
 * the kind of record its headers suggest, each column the field DonorOS
 * itself would suggest for it, and each thing the profile cannot settle a
 * decision left open. It is a place to start, and seldom the whole answer.
 */

import { neverCarried } from './profile.js';
import { fieldType, LEGACY_ID } from './spec.js';

/**
 * @param {import('./profile.js').Profile} profile
 * @param {Record<string, string>} paths The path of each file, by the name the profile gives it.
 * @returns {any}
 */
export function draftManifest(profile, paths) {
    /** @type {Record<string, any>} */
    const inputs = {};
    /** @type {any[]} */
    const outputs = [];
    /** @type {any[]} */
    const decisions = [];
    let dayFirst = 0;
    let monthFirst = 0;
    let hasDates = false;
    /** @type {Set<string>} */
    const currencies = new Set();

    for (const file of profile.files) {
        const name = inputName(file.name, inputs);
        const likely = file.likely[0];
        inputs[name] = { file: paths[file.name] ?? file.name };

        if (likely === undefined) {
            continue;
        }

        // Every column of dates says which way round the file writes them, whether or not its header was recognized.
        for (const column of file.columns) {
            dayFirst += column.dates?.day_must_be_first ?? 0;
            monthFirst += column.dates?.month_must_be_first ?? 0;
            hasDates ||= column.dates !== undefined;
        }

        // A file with a row for each gift often carries its donor's details on every row: the donor's ID is then on many rows, and the donors are gathered from them.
        const donorId = file.columns.find((column) => column.suggests.constituents === 'legacy_id');
        const both = ['constituents', 'gifts'].every((kind) => file.likely.some((candidate) => candidate.kind === kind && candidate.complete)) && donorId !== undefined && !donorId.unique && donorId.distinct < file.rows;

        for (const kind of both ? /** @type {const} */ (['constituents', 'gifts']) : [likely.kind]) {
            /** @type {Record<string, string>} */
            const fields = {};

            for (const column of file.columns) {
                const field = column.suggests[kind];

                if (field === undefined || neverCarried(column.header) !== null) {
                    continue;
                }

                // The gifts of such a file name their donor by ID, and need no name to find them by.
                if (both && kind === 'gifts' && ['first_name', 'last_name', 'email'].includes(field)) {
                    continue;
                }

                fields[field] = column.header;

                if (fieldType(kind, field) === 'date' && column.dates) {
                    hasDates = true;
                }

                if (field === 'amount' && column.amounts) {
                    inputs[name].amount = column.header;
                    Object.keys(column.amounts.currencies ?? {}).forEach((code) => currencies.add(code));

                    if (column.amounts.negative > 0 && !file.columns.some((other) => other.suggests.gifts === 'refund_of_legacy_gift_id')) {
                        decisions.push({
                            id: `negative-amounts-${name}`,
                            question: `${column.amounts.negative} rows of ${file.name} have a negative amount, and no header was recognized as naming the gift each one refunds. What are they?`,
                            evidence: `"${column.header}" holds ${column.amounts.negative} negative amounts among ${column.filled}.`,
                            options: [
                                { key: 'refunds', label: 'Refunds. Another column, or the person who kept the file, can say which gift each refunds.' },
                                { key: 'corrections', label: 'Corrections to earlier entries. Leave them out, and bring each gift in at its corrected amount.' },
                                { key: 'leave-out', label: 'Leave them out, and list them for a person to enter by hand.' },
                            ],
                            choice: null,
                        });
                    }
                }

                if ((column.signals.two_people ?? 0) > 0 && (field === 'first_name' || field === 'full_name')) {
                    decisions.push({
                        id: `two-people-${name}`,
                        question: `${column.signals.two_people} rows of ${file.name} seem to name two people in one record, such as a couple. What becomes of them?`,
                        evidence: `"${column.header}" holds " and " or " & " on ${column.signals.two_people} rows. DonorOS keeps one person to a record.`,
                        options: [
                            { key: 'split', label: 'Two people in one household, each with a record. The second has no ID of their own in the file, so one is made for them.' },
                            { key: 'set-aside', label: 'Set them aside, to be split by hand in a spreadsheet.' },
                        ],
                        choice: null,
                    });
                }
            }

            if (!(LEGACY_ID[kind] in fields) && ['constituents', 'gifts', 'notes'].includes(kind)) {
                decisions.push({
                    id: both ? `no-ids-${name}-${kind}` : `no-ids-${name}`,
                    question: `${file.name} has no column of IDs. An ID is what lets an import be run twice without bringing a record in twice. What should each record's ID be made from?`,
                    evidence: 'No header of the file is one DonorOS takes for a legacy ID. A column may still hold one under another name: look for a column where each row has a value of its own.',
                    options: [
                        { key: 'derive', label: 'From the row\'s own values, so that the same values always make the same ID.' },
                        { key: 'add-column', label: 'I will add an ID column to the file and profile it again.' },
                    ],
                    choice: null,
                });
            }

            outputs.push(both && kind === 'constituents' ? { kind, from: name, distinct: ['legacy_id'], fields } : { kind, from: name, fields });
        }
    }

    // The amounts name their currency when they carry its code or a sign only it has. Otherwise it is the dollar until someone says.
    /** @type {any} */
    const settings = { currency: currencies.size === 1 ? [...currencies][0] : 'USD' };

    if (hasDates && dayFirst > 0 !== monthFirst > 0) {
        settings.date_order = dayFirst > 0 ? 'dmy' : 'mdy';
    } else if (hasDates) {
        decisions.unshift({
            id: 'date-order',
            question: 'In these files, is 3/4/2024 the 4th of March or the 3rd of April?',
            evidence:
                dayFirst > 0
                    ? `The dates disagree: ${dayFirst} can only have the day first, and ${monthFirst} only the month.`
                    : 'No date in the files settles it: none has a day after the 12th written with numbers alone.',
            options: [
                { key: 'mdy', label: 'The month comes first: March 4.' },
                { key: 'dmy', label: 'The day comes first: 3 April.' },
            ],
            choice: null,
        });
    }

    return { kit: 1, source: { name: 'The system these files were exported from' }, settings, inputs, outputs, decisions };
}

/**
 * @param {string} file
 * @param {Record<string, unknown>} taken
 * @returns {string}
 */
function inputName(file, taken) {
    const base =
        file
            .replace(/^.*[\\/]/, '')
            .replace(/\.[A-Za-z0-9]+$/, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'file';
    let name = base;

    for (let number = 2; name in taken; number++) {
        name = `${base}_${number}`;
    }

    return name;
}
