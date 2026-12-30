/**
 * Applies a manifest to the files it names. Every row that is read is
 * written, set aside with a reason, or left out by a rule the manifest
 * states, and the result counts each, with the money to the cent.
 *
 * The files are read twice. The first reading finds what the second needs
 * to know of other rows: which IDs exist, and which rows share a gift. The
 * second writes. Nothing is held in memory but IDs, so a long file takes no
 * more than a short one.
 */

import { csvLine } from './csv.js';
import { compile, compileCondition, describe, ManifestError, RowIssue } from './expr.js';
import { neverCarried } from './profile.js';
import { judge, normalize } from './rules.js';
import { Sha256 } from './sha256.js';
import { fieldKeys, fieldLabel, fieldType, KINDS, LEGACY_ID, REQUIRED, spec } from './spec.js';
import { key, money, same as alike } from './values.js';

/** Bytes kept free in a file of the most DonorOS takes, for what a count of characters misses. */
const BYTES_MARGIN = 256 * 1024;

const FILE_ORDER = { funds: 1, campaigns: 2, constituents: 3, gifts: 4, notes: 5 };

/**
 * Several things wrong with a manifest.
 */
export class ManifestProblems extends Error {
    /**
     * @param {ManifestError[]} problems
     */
    constructor(problems) {
        super(problems.map((problem) => problem.message).join('\n'));
        this.problems = problems;
    }
}

/**
 * @typedef {object} Sink Where the files of a build are written.
 * @property {(name: string) => { write(text: string): void, close(): void }} open
 */

/**
 * @typedef {object} BuildOptions
 * @property {Sink} [sink] Without one, everything is worked out and nothing is written.
 * @property {string} [today] YYYY-MM-DD. A date after it is in the future.
 * @property {number} [showFrom] A value at fault is named when it is at fault on at least this many rows.
 * @property {number} [maxRows] For tests: the most rows in a file.
 */

/**
 * @param {any} manifest
 * @param {Record<string, import('./csv.js').Table>} tables The table of each input, by the input's name.
 * @param {BuildOptions} [options]
 */
export function build(manifest, tables, options = {}) {
    const plan = prepare(manifest, tables, options);
    const accounts = accountForRows(plan);
    const found = pass(plan, null, null, options);

    return pass(plan, found, accounts, options).result;
}

/**
 * Reads a manifest against the files it names, and compiles it. Everything
 * wrong with it is reported together.
 *
 * @param {any} manifest
 * @param {Record<string, import('./csv.js').Table>} tables
 * @param {BuildOptions} [options]
 */
export function prepare(manifest, tables, options = {}) {
    /** @type {ManifestError[]} */
    const problems = [];
    const attempt = (/** @type {() => void} */ work) => {
        try {
            work();
        } catch (error) {
            if (!(error instanceof ManifestError)) {
                throw error;
            }

            problems.push(error);
        }
    };
    const fail = (/** @type {string} */ path, /** @type {string} */ message) => problems.push(new ManifestError(path, message));

    if (manifest === null || typeof manifest !== 'object' || manifest.kit !== 1) {
        throw new ManifestProblems([new ManifestError('kit', 'A manifest starts with "kit": 1.')]);
    }

    const today = options.today ?? new Date().toISOString().slice(0, 10);
    const given = manifest.settings ?? {};
    /** @type {import('./rules.js').Settings & { onFile: Record<string, boolean> }} */
    const settings = {
        currency: String(given.currency ?? 'USD').toUpperCase(),
        dateOrder: given.date_order,
        today,
        currentYear: Number(today.slice(0, 4)),
        onFile: given.on_file ?? {},
    };

    if (!/^[A-Z]{3}$/.test(settings.currency)) {
        fail('settings.currency', 'Give your organization\'s currency in DonorOS as three letters, such as USD.');
    }

    /** @type {Map<string, number>} */
    const blanked = new Map();
    /** @type {(() => void)[]} */
    const resets = [];
    /** @type {Map<string, unknown>} */
    const cache = new Map();
    /** @type {Map<string, any>} */
    const inputs = new Map();
    const define = manifest.define ?? {};

    for (const [name, input] of Object.entries(manifest.inputs ?? {})) {
        const table = tables[name];

        if (table === undefined) {
            fail(`inputs.${name}`, `The file "${/** @type {any} */ (input).file}" was not found.`);
            continue;
        }

        inputs.set(name, {
            name,
            file: /** @type {any} */ (input).file,
            table,
            used: new Set(),
            columns: new Map(table.headers.map((header, index) => [header, index])),
            unused: /** @type {any} */ (input).unused ?? {},
            leaveOut: [],
            control: null,
        });
    }

    if (inputs.size === 0 && problems.length === 0) {
        fail('inputs', 'Name at least one file to read.');
    }

    /** What the mapping takes to be so, by where in the manifest it does. A person should have been asked each. */
    /** @type {Map<string, string>} */
    const assumed = new Map();
    const scope = (/** @type {string} */ name) => {
        const input = inputs.get(name);

        return {
            input: name,
            columns: input.columns,
            define,
            used: input.used,
            table: (/** @type {string} */ other) => inputs.get(other)?.table ?? null,
            blanked: (/** @type {string} */ what) => blanked.set(`${what}, in ${name}`, (blanked.get(`${what}, in ${name}`) ?? 0) + 1),
            assume: (/** @type {string} */ path, /** @type {string} */ says) => void assumed.set(path, says),
            settings,
            cache,
            resets,
        };
    };

    for (const [name, input] of inputs) {
        const stated = manifest.inputs[name];

        (stated.leave_out ?? []).forEach((/** @type {any} */ rule, /** @type {number} */ index) => {
            const path = `inputs.${name}.leave_out[${index}]`;

            if (typeof rule?.reason !== 'string' || rule.reason.trim() === '') {
                fail(path, 'Give the reason these rows are left out, in words a person signing off would understand.');
            }

            attempt(() => input.leaveOut.push({ test: compileCondition(rule.when, scope(name), `${path}.when`), reason: String(rule.reason) }));
            assumed.set(path, `Leaves rows of ${name} out: ${String(rule?.reason ?? '').trim()}`);
        });

        if (stated.amount !== undefined) {
            attempt(() => {
                input.control = compile(stated.amount, scope(name), `inputs.${name}.amount`);
            });
        }

        for (const header of Object.keys(input.unused)) {
            if (!input.columns.has(header)) {
                fail(`inputs.${name}.unused`, `"${header}" is not a column of ${name}.`);
            }
        }
    }

    /** @type {any[]} */
    const outputs = [];
    const stated = Array.isArray(manifest.outputs) ? manifest.outputs : [];

    if (stated.length === 0) {
        fail('outputs', 'Say what to write: at least one output.');
    }

    stated.forEach((/** @type {any} */ output, /** @type {number} */ index) => {
        const path = `outputs[${index}]`;

        if (!KINDS.includes(output?.kind)) {
            return fail(`${path}.kind`, `Say what kind of record this writes: ${KINDS.join(', ')}.`);
        }

        if (!inputs.has(output.from)) {
            return fail(`${path}.from`, `"${output.from}" is not an input.`);
        }

        /** @type {import('./spec.js').Kind} */
        const kind = output.kind;
        const known = fieldKeys(kind);
        const inScope = scope(output.from);
        const variants = Array.isArray(output.each) && output.each.length > 0 ? output.each : [{}];
        const compiled = { index, kind, name: output.name ?? `${kind} from ${output.from}`, input: output.from, where: null, variants: [], distinct: null, primary: true };

        if (variants.length > 1) {
            assumed.set(`${path}.each`, `Writes more than one record of ${kind} from a row of ${output.from}, as for two people kept in one row.`);
        }

        if (output.where !== undefined) {
            attempt(() => {
                compiled.where = /** @type {any} */ (compileCondition(output.where, inScope, `${path}.where`));
            });
        }

        variants.forEach((/** @type {any} */ variant, /** @type {number} */ number) => {
            const at = Array.isArray(output.each) ? `${path}.each[${number}]` : path;
            const fields = { ...(output.fields ?? {}), ...(variant.fields ?? {}) };
            /** @type {any} */
            const made = { when: null, fields: [] };

            if (variant.when !== undefined) {
                attempt(() => {
                    made.when = compileCondition(variant.when, inScope, `${at}.when`);
                });
            }

            for (const [field, expression] of Object.entries(fields)) {
                if (!known.includes(field)) {
                    fail(`${at}.fields.${field}`, `"${field}" is not a field of ${kind}. Its fields are: ${known.join(', ')}.`);
                    continue;
                }

                if (fieldType(kind, field) === 'date' && settings.dateOrder !== 'mdy' && settings.dateOrder !== 'dmy') {
                    fail('settings.date_order', 'Say which comes first in the dates of these files: "mdy" for the month, or "dmy" for the day.');
                }

                // A field every record of the output shares is one place in the manifest, whichever record reads it.
                const where = `${field in (variant.fields ?? {}) ? at : path}.fields.${field}`;
                attempt(() => made.fields.push([field, compile(expression, inScope, where)]));

                if (field === 'refund_of_legacy_gift_id') {
                    assumed.set(where, `Takes rows of ${output.from} for refunds, each of the gift that ${describe(expression)} names.`);
                }

                const type = fieldType(kind, field);

                if (expression !== null && typeof expression === 'object' && 'value' in expression && String(/** @type {any} */ (expression).value) !== '' && ['date', ...STATED].includes(type)) {
                    assumed.set(where, `Gives every record of ${compiled.name} the same value for "${fieldLabel(kind, field)}": "${String(/** @type {any} */ (expression).value)}".`);
                } else if (STATED.includes(type) && !assumed.has(where) && decidesByRule(expression, manifest.define ?? {})) {
                    assumed.set(where, `Decides "${fieldLabel(kind, field)}" for records of ${compiled.name} by a rule of the mapping, and not from a column alone.`);
                }
            }

            /** @type {any[]} */ (compiled.variants).push(made);
        });

        if (output.distinct !== undefined) {
            if (!Array.isArray(output.distinct) || output.distinct.length === 0 || output.distinct.some((/** @type {string} */ field) => !known.includes(field))) {
                fail(`${path}.distinct`, 'Give the fields that make two rows the same record, such as ["name"].');
            } else {
                compiled.distinct = output.distinct;
                compiled.primary = false;
            }
        }

        outputs.push(compiled);
    });

    // A file DonorOS imports needs certain columns. The outputs of a kind share its files, so together they must give them.
    for (const kind of KINDS) {
        const mapped = new Set(outputs.filter((output) => output.kind === kind).flatMap((output) => output.variants.flatMap((/** @type {any} */ variant) => variant.fields.map((/** @type {[string, unknown]} */ [field]) => field))));

        for (const group of mapped.size === 0 ? [] : REQUIRED[kind]) {
            if (!group.oneOf.some((field) => mapped.has(field))) {
                fail('outputs', `No output of ${kind} maps a column to ${group.say}.`);
            }
        }
    }

    for (const input of inputs.values()) {
        for (const header of input.used) {
            const what = neverCarried(header);

            if (what !== null) {
                fail(`inputs.${input.name}`, `"${header}" looks like ${what === 'payment' ? 'card or bank details' : 'a government ID'}. The kit never reads such a column. Remove it from the mapping.`);
            }
        }
    }

    const decisions = Array.isArray(manifest.decisions) ? manifest.decisions : [];
    const ids = new Set();

    decisions.forEach((/** @type {any} */ decision, /** @type {number} */ index) => {
        const path = `decisions[${index}]`;
        const options = Array.isArray(decision?.options) ? decision.options : [];

        if (typeof decision?.id !== 'string' || ids.has(decision.id)) {
            fail(`${path}.id`, 'Give each decision an ID of its own.');
        }

        ids.add(decision?.id);

        if (typeof decision?.question !== 'string' || decision.question.trim() === '') {
            fail(`${path}.question`, 'Ask the question in plain words.');
        }

        if (options.length < 2 || options.some((/** @type {any} */ option) => typeof option?.key !== 'string' || typeof option?.label !== 'string')) {
            fail(`${path}.options`, 'Give at least two options, each with a "key" and a "label".');
        }

        if (decision?.choice != null && !options.some((/** @type {any} */ option) => option?.key === decision.choice)) {
            fail(`${path}.choice`, 'The choice is not one of the options.');
        }

        if (decision?.covers !== undefined && (!Array.isArray(decision.covers) || decision.covers.some((/** @type {unknown} */ at) => typeof at !== 'string' || at === ''))) {
            fail(`${path}.covers`, 'Give the places in the manifest this decision settles, as a list such as ["inputs.gifts.leave_out[0]"].');
        }
    });

    if (problems.length > 0) {
        throw new ManifestProblems(problems);
    }

    const assumptions = [...assumed].map(([path, says]) => ({
        path,
        says,
        decisions: decisions.filter((/** @type {any} */ decision) => (decision.covers ?? []).some((/** @type {string} */ at) => path === at || path.startsWith(`${at}.`))).map((/** @type {any} */ decision) => decision.id),
    }));

    return { manifest, settings, inputs, outputs, blanked, resets, cache, decisions, assumptions };
}

/**
 * What becomes of each row of each input, before anything is written: left
 * out by a rule, taken up by an output, or neither.
 *
 * @param {ReturnType<typeof prepare>} plan
 */
function accountForRows(plan) {
    /** @type {Map<string, any>} */
    const accounts = new Map();

    for (const input of plan.inputs.values()) {
        const mine = plan.outputs.filter((output) => output.input === input.name);
        const primary = mine.some((output) => output.primary) ? mine.filter((output) => output.primary) : mine;
        const gifts = mine.filter((output) => output.kind === 'gifts');
        const account = {
            rows: 0,
            taken: 0,
            leftOut: new Map(input.leaveOut.map((/** @type {any} */ rule) => [rule.reason, { rows: 0, cents: 0n }])),
            unaccounted: 0,
            unaccountedLines: /** @type {number[]} */ ([]),
            control: input.control === null ? null : { total: 0n, unreadable: 0, other: 0n, written: 0n, setAside: 0n, changed: 0n, changedRows: 0 },
        };

        for (const row of input.table.rows) {
            account.rows++;
            const cents = controlCents(input, row, account);
            const rule = input.leaveOut.find((/** @type {any} */ candidate) => candidate.test(row));

            if (rule !== undefined) {
                const tally = /** @type {{ rows: number, cents: bigint }} */ (account.leftOut.get(rule.reason));
                tally.rows++;
                tally.cents += cents;
                continue;
            }

            if (primary.some((output) => output.where === null || output.where(row))) {
                account.taken++;
            } else {
                account.unaccounted++;

                if (account.unaccountedLines.length < 5) {
                    account.unaccountedLines.push(row.line);
                }
            }

            if (account.control !== null && !gifts.some((output) => output.where === null || output.where(row))) {
                account.control.other += cents;
            }
        }

        accounts.set(input.name, account);
    }

    return accounts;
}

/**
 * @param {any} input
 * @param {import('./expr.js').Row} row
 * @param {any} [account] Counts the amount toward the file's total when given.
 * @returns {bigint}
 */
function controlCents(input, row, account) {
    if (input.control === null) {
        return 0n;
    }

    let cents = null;

    try {
        const value = input.control(row);
        cents = value === '' ? 0n : money(value);
    } catch (error) {
        if (!(error instanceof RowIssue)) {
            throw error;
        }
    }

    if (account) {
        account.control.total += cents ?? 0n;
        account.control.unreadable += cents === null ? 1 : 0;
    }

    return cents ?? 0n;
}

/**
 * One reading of every input, kind by kind in the order DonorOS imports
 * them.
 *
 * @param {ReturnType<typeof prepare>} plan
 * @param {any} found What the first reading found, or null on the first.
 * @param {Map<string, any> | null} accounts
 * @param {BuildOptions} options
 */
function pass(plan, found, accounts, options) {
    const writing = found !== null;
    const { settings } = plan;
    const showFrom = options.showFrom ?? 3;
    const most = spec.gift_parts_most;

    plan.resets.forEach((reset) => reset());
    plan.blanked.clear();

    /** What this reading learns of the rows, for the next. */
    const now = {
        ids: Object.fromEntries(KINDS.map((kind) => [kind, new Set()])),
        fundNames: new Set(),
        fundLabels: new Map(),
        campaignNames: new Map(),
        organizationIds: new Set(),
        organizationNames: new Set(),
        groups: /** @type {Map<string, { rows: number, donor: string, date: string, method: string, agree: boolean, bad: boolean, funds: Set<string>, sameFund: boolean }>} */ (new Map()),
    };
    /** Earlier kinds are complete in this reading by the time a later kind asks. Rows of the same kind ask the first reading. */
    const sets = found ?? now;
    const hasOutput = Object.fromEntries(KINDS.map((kind) => [kind, plan.outputs.some((output) => output.kind === kind)]));
    const checksAgainst = (/** @type {string} */ kind) => hasOutput[kind] && settings.onFile[kind] !== true;

    /** @type {any[]} */
    const kinds = [];
    const totals = {
        gifts: new Set(),
        giftRows: 0,
        giftCents: 0n,
        refundRows: 0,
        refundCents: 0n,
        setAsideRows: 0,
        setAsideCents: 0n,
        affiliations: { named: 0, notFound: 0 },
        byYear: /** @type {Map<string, { label: string, rows: number, cents: bigint }>} */ (new Map()),
        byFund: /** @type {Map<string, { label: string, rows: number, cents: bigint }>} */ (new Map()),
    };
    /** @type {Map<string, any>} */
    const rejects = new Map();

    for (const kind of KINDS) {
        const outputs = plan.outputs.filter((output) => output.kind === kind);

        if (outputs.length === 0) {
            continue;
        }

        const mapped = new Set(outputs.flatMap((output) => output.variants.flatMap((/** @type {any} */ variant) => variant.fields.map((/** @type {[string, unknown]} */ [field]) => field))));
        const header = fieldKeys(kind).filter((field) => mapped.has(field));
        const writer = new KindWriter(kind, header, writing ? options.sink : undefined, options.maxRows ?? spec.file.max_rows);
        const seenIds = new Set();
        /** @type {Map<string, string[][]>} */
        const pending = new Map();
        /** @type {string[][]} */
        const refunds = [];
        /** People who name the organization they belong to, written after every other constituent: DonorOS finds an organization on a row above its people. */
        /** @type {string[][]} */
        const affiliated = [];
        const summary = { kind, rows_written: 0, ids: 0, id_fingerprint: '', files: /** @type {any[]} */ ([]), outputs: /** @type {any[]} */ ([]), said: /** @type {any[]} */ ([]) };
        // What the rows written say in each field that takes one of DonorOS's own words, so that a person can see that a rule did what was meant.
        const worded = header.filter((field) => WORDED.includes(fieldType(kind, field)));
        /** @type {Map<string, Map<string, number>>} */
        const said = new Map(worded.map((field) => [field, new Map()]));

        for (const output of outputs) {
            const input = plan.inputs.get(output.input);
            const account = accounts?.get(output.input);
            /** @type {Map<string, string>} */
            const distinct = new Map();
            const tally = { name: output.name, from: output.input, rows_written: 0, set_aside: 0, merged: 0, merged_differing: 0, differing_in: /** @type {string[]} */ ([]), issues: new Map() };

            for (const row of input.table.rows) {
                if (input.leaveOut.some((/** @type {any} */ rule) => rule.test(row)) || (output.where !== null && !output.where(row))) {
                    continue;
                }

                let outCents = 0n;

                for (const variant of output.variants) {
                    if (variant.when !== null && !variant.when(row)) {
                        continue;
                    }

                    const { fields, issues } = evaluate(kind, variant, row, settings);
                    const id = fields[LEGACY_ID[kind]] ?? '';
                    const cents = kind === 'gifts' && (fields.amount ?? '') !== '' ? /** @type {bigint} */ (money(fields.amount)) : 0n;
                    const isRefund = kind === 'gifts' && cents < 0n;

                    /** @type {[string, string] | null} What makes this row the same record as another, and the rest of it. */
                    let record = null;

                    if (output.distinct !== null) {
                        // An ID names a record exactly, as DonorOS finds one. Anything else is compared as DonorOS compares a name.
                        const same = output.distinct.map((/** @type {string} */ field) => (fieldType(kind, field) === 'id' ? (fields[field] ?? '').trim() : alike(fields[field] ?? ''))).join('\u001f');

                        if (same.replaceAll('\u001f', '') === '') {
                            continue;
                        }

                        const rest = header.map((field) => fields[field] ?? '').join('\u001f');
                        const kept = distinct.get(same);

                        if (kept !== undefined) {
                            tally.merged++;

                            if (kept !== rest) {
                                tally.merged_differing++;

                                // Which fields the rows disagree in, so that a person knows where to look.
                                const before = kept.split('\u001f');
                                rest.split('\u001f').forEach((value, at) => {
                                    const label = fieldLabel(kind, header[at]);

                                    if (value !== before[at] && !tally.differing_in.includes(label)) {
                                        tally.differing_in.push(label);
                                    }
                                });
                            }

                            continue;
                        }

                        record = [same, rest];
                    }

                    references(kind, fields, isRefund, sets, checksAgainst, issues);

                    if (kind !== 'gifts' && id !== '' && issues.length === 0) {
                        if (seenIds.has(id)) {
                            issues.push(new RowIssue('id.repeated', 'An earlier row has the same ID. DonorOS would take this row for a copy and pass it over.'));
                        } else {
                            seenIds.add(id);
                        }
                    }

                    if (kind === 'gifts' && !isRefund && id !== '') {
                        const donor = `${fields.constituent_legacy_id ?? ''}\u001f${fields.email ?? ''}`;
                        const group = now.groups.get(id);
                        const fund = alike(`${fields.fund_legacy_id ?? ''}\u001f${fields.fund ?? ''}`);

                        if (group === undefined) {
                            now.groups.set(id, { rows: 1, donor, date: fields.gift_date ?? '', method: fields.payment_method ?? '', agree: true, bad: issues.length > 0, funds: new Set([fund]), sameFund: false });
                        } else {
                            group.rows++;
                            group.sameFund ||= group.funds.has(fund);
                            group.funds.add(fund);
                            group.agree &&= group.donor === donor && group.date === (fields.gift_date ?? '') && group.method === (fields.payment_method ?? '');
                            group.bad ||= issues.length > 0;
                        }
                    }

                    if (writing) {
                        const whole = found.groups.get(id);

                        if (kind === 'gifts' && !isRefund && whole !== undefined && whole.rows > 1 && issues.length === 0) {
                            if (whole.rows > most) {
                                issues.push(new RowIssue('gift.too_many_parts', `A gift is split across at most ${most} rows, and more rows than that share this gift's ID.`));
                            } else if (!whole.agree) {
                                issues.push(new RowIssue('gift.parts_disagree', 'The rows that share this gift\'s ID do not agree on the donor, the date, or the payment method.'));
                            } else if (whole.bad) {
                                issues.push(new RowIssue('gift.part_held', 'Another row of this gift has a problem, which holds the whole gift back.'));
                            }
                        }

                        if (isRefund && issues.length === 0) {
                            const original = found.groups.get(fields.refund_of_legacy_gift_id);

                            if (found.groups.has(id) || seenIds.has(id)) {
                                issues.push(new RowIssue('refund.id_taken', 'The refund has the ID of another gift or refund. It needs one of its own.'));
                            } else if (original === undefined ? checksAgainst('gifts') : original.bad || !original.agree || original.rows > most) {
                                issues.push(new RowIssue('refund.gift_not_written', 'The gift this row refunds is not among the gifts written: it is missing, or was set aside.'));
                            }

                            seenIds.add(id);
                        }
                    }

                    if (kind === 'campaigns' && writing && issues.length === 0 && (fields.parent_legacy_id ?? '') !== '' && checksAgainst('campaigns') && !found.ids.campaigns.has(fields.parent_legacy_id)) {
                        issues.push(new RowIssue('campaign.parent_not_written', 'The campaign this one is part of is not among the campaigns written.'));
                    }

                    outCents += cents;

                    if (record !== null && issues.length === 0) {
                        distinct.set(...record);
                    }

                    if (issues.length > 0) {
                        tally.set_aside++;

                        if (kind === 'gifts') {
                            totals.setAsideRows++;
                            totals.setAsideCents += cents;

                            if (account?.control) {
                                account.control.setAside += cents;
                            }
                        }

                        for (const issue of issues) {
                            const counted = tally.issues.get(issue.code) ?? { code: issue.code, message: issue.message, rows: 0, cents: 0n, values: new Map() };
                            counted.rows++;
                            counted.cents += kind === 'gifts' ? cents : 0n;

                            if (issue.value !== undefined) {
                                counted.values.set(issue.value, (counted.values.get(issue.value) ?? 0) + 1);
                            }

                            tally.issues.set(issue.code, counted);
                        }

                        if (writing && options.sink) {
                            reject(rejects, options.sink, input, output, row, issues);
                        }

                        continue;
                    }

                    if (!writing) {
                        if (id !== '') {
                            now.ids[kind].add(id);
                        }

                        remember(kind, fields, now);
                        continue;
                    }

                    const cells = header.map((field) => fields[field] ?? '');
                    tally.rows_written++;

                    for (const field of worded) {
                        const values = /** @type {Map<string, number>} */ (said.get(field));
                        values.set(fields[field] ?? '', (values.get(fields[field] ?? '') ?? 0) + 1);
                    }

                    if (id !== '') {
                        now.ids[kind].add(id);
                    }

                    if (kind === 'constituents' && namesOrganization(fields)) {
                        const named = (fields.affiliation_legacy_id ?? '') !== '' ? found.organizationIds.has(fields.affiliation_legacy_id) : found.organizationNames.has(alike(fields.affiliation || fields.organization_name));

                        totals.affiliations.named++;
                        totals.affiliations.notFound += named || settings.onFile.constituents === true ? 0 : 1;
                        affiliated.push(cells);
                        continue;
                    }

                    if (kind !== 'gifts') {
                        writer.write([cells]);
                        continue;
                    }

                    if (account?.control) {
                        account.control.written += cents;
                    }

                    count(totals, fields, cents, isRefund, id, sets);

                    if (isRefund) {
                        refunds.push(cells);
                    } else if ((found.groups.get(id)?.rows ?? 1) > 1) {
                        const parts = pending.get(id) ?? [];
                        parts.push(cells);
                        pending.set(id, parts);

                        if (parts.length === found.groups.get(id).rows) {
                            writer.write(parts);
                            pending.delete(id);
                        }
                    } else {
                        writer.write([cells]);
                    }
                }

                if (writing && kind === 'gifts' && account?.control) {
                    const difference = controlCents(input, row) - outCents;
                    account.control.changed += difference;
                    account.control.changedRows += difference === 0n ? 0 : 1;
                }
            }

            summary.outputs.push({
                ...tally,
                issues: [...tally.issues.values()]
                    .sort((a, b) => b.rows - a.rows)
                    .map((issue) => {
                        const values = [...issue.values].filter(([, rows]) => rows >= showFrom).sort((a, b) => b[1] - a[1]);

                        return {
                            code: issue.code,
                            message: issue.message,
                            rows: issue.rows,
                            ...(kind === 'gifts' ? { cents: String(issue.cents) } : {}),
                            values: values.slice(0, 40).map(([value, rows]) => ({ value, rows })),
                            other_values: issue.values.size - Math.min(values.length, 40),
                        };
                    }),
            });
        }

        for (const parts of pending.values()) {
            writer.write(parts);
        }

        refunds.forEach((cells) => writer.write([cells]));
        affiliated.forEach((cells) => writer.write([cells]));
        summary.files = writer.close();
        summary.rows_written = summary.files.reduce((rows, file) => rows + file.rows, 0);
        summary.said = [...said]
            .filter(([, values]) => [...values.keys()].some((value) => value !== ''))
            .map(([field, values]) => ({ field, label: fieldLabel(kind, field), values: [...values].map(([value, rows]) => ({ value, rows })).sort((a, b) => b.rows - a.rows) }));
        summary.ids = now.ids[kind].size;
        summary.id_fingerprint = fingerprint(now.ids[kind]);
        kinds.push(summary);
    }

    for (const writer of rejects.values()) {
        writer.close();
    }

    if (!writing) {
        return { ...now, result: /** @type {any} */ (null) };
    }

    const split = [...sets.groups.values()].filter((group) => group.rows > 1);

    return {
        ...now,
        result: summarize(plan, /** @type {Map<string, any>} */ (accounts), kinds, { ...totals, split: { gifts: split.length, rows: split.reduce((rows, group) => rows + group.rows, 0), sameFund: split.filter((group) => group.sameFund).length } }, [...rejects.keys()]),
    };
}

/**
 * A row's value for each field, read as DonorOS reads it, and what is wrong
 * with the row on its own.
 *
 * @param {import('./spec.js').Kind} kind
 * @param {any} variant
 * @param {import('./expr.js').Row} row
 * @param {import('./rules.js').Settings} settings
 */
function evaluate(kind, variant, row, settings) {
    /** @type {Record<string, string>} */
    const fields = {};
    /** @type {RowIssue[]} */
    const issues = [];

    for (const [field, compiled] of variant.fields) {
        try {
            fields[field] = normalize(kind, field, compiled(row), settings);
        } catch (error) {
            if (!(error instanceof RowIssue)) {
                throw error;
            }

            fields[field] = '';
            issues.push(error);
        }
    }

    // A value that could not be read is already an issue: the row is not also judged as if the value were missing.
    if (issues.length === 0) {
        issues.push(...judge(kind, fields, settings));
    }

    return { fields, issues };
}

/**
 * What a written row adds to what later rows may name.
 *
 * @param {import('./spec.js').Kind} kind
 * @param {Record<string, string>} fields
 * @param {any} now
 */
function remember(kind, fields, now) {
    if (kind === 'funds') {
        for (const field of ['name', 'code', 'gl_code']) {
            if ((fields[field] ?? '') !== '') {
                now.fundNames.add(alike(fields[field]));
            }
        }

        if ((fields.legacy_id ?? '') !== '') {
            now.fundLabels.set(fields.legacy_id, fields.name ?? fields.legacy_id);
        }
    }

    if (kind === 'constituents' && (fields.organization_name ?? '') !== '' && !namesOrganization(fields)) {
        now.organizationNames.add(alike(fields.organization_name));

        if ((fields.legacy_id ?? '') !== '') {
            now.organizationIds.add(fields.legacy_id);
        }
    }

    if (kind === 'campaigns') {
        const name = alike(fields.name ?? '');
        now.campaignNames.set(name, (now.campaignNames.get(name) ?? 0) + 1);

        if ((fields.code ?? '') !== '' && alike(fields.code) !== name) {
            now.campaignNames.set(alike(fields.code), (now.campaignNames.get(alike(fields.code)) ?? 0) + 1);
        }
    }
}

/**
 * The kinds of field that state a fact about a person which a file
 * seldom states outright: whether they may be contacted, and who they
 * are in a household or at an organization.
 */
const STATED = ['boolean', 'household_role', 'affiliation_role'];

/**
 * The kinds of field whose value is always one of DonorOS's own words,
 * and so can be counted in a trial run without showing anything a
 * person typed.
 */
const WORDED = ['boolean', 'household_role', 'affiliation_role', 'constituent_type', 'payment_method', 'soft_credit_type', 'note_type'];

/**
 * Whether an expression gives one value on some rows and another on
 * others by a condition the mapping sets.
 *
 * @param {unknown} expression
 * @param {Record<string, unknown>} define
 * @param {Set<string>} [seen]
 * @returns {boolean}
 */
function decidesByRule(expression, define, seen = new Set()) {
    if (expression === null || typeof expression !== 'object') {
        return false;
    }

    if (Array.isArray(expression)) {
        return expression.some((part) => decidesByRule(part, define, seen));
    }

    const e = /** @type {Record<string, unknown>} */ (expression);

    if ('when' in e) {
        return true;
    }

    if (typeof e.ref === 'string') {
        if (seen.has(e.ref)) {
            return false;
        }

        seen.add(e.ref);

        return decidesByRule(define[e.ref], define, seen);
    }

    return Object.values(e).some((part) => decidesByRule(part, define, seen));
}

/**
 * Whether a constituent's row is a person's that names the organization
 * they belong to: in a column of its own, or, as DonorOS reads it, in the
 * column for an organization's name beside the person's own name.
 *
 * @param {Record<string, string>} fields
 * @returns {boolean}
 */
function namesOrganization(fields) {
    const has = (/** @type {string} */ field) => (fields[field] ?? '') !== '';
    const stated = key(fields.type ?? '');
    const isPerson = has('first_name') || has('last_name') || has('full_name');

    if (stated === '' ? !isPerson : spec.words.organization.includes(stated)) {
        return false;
    }

    return has('affiliation_legacy_id') || has('affiliation') || (has('organization_name') && !/\b(household|family)$/i.test(fields.organization_name));
}

/**
 * Whether the records a row names are among those written before it.
 *
 * @param {import('./spec.js').Kind} kind
 * @param {Record<string, string>} fields
 * @param {boolean} isRefund
 * @param {any} sets
 * @param {(kind: string) => boolean} checksAgainst
 * @param {RowIssue[]} issues
 */
function references(kind, fields, isRefund, sets, checksAgainst, issues) {
    if (issues.length > 0 || isRefund) {
        return;
    }

    const named = (/** @type {string} */ field) => fields[field] ?? '';
    const missing = (/** @type {string} */ field, /** @type {string} */ from) => named(field) !== '' && checksAgainst(from) && !sets.ids[from].has(named(field));

    if (kind === 'gifts') {
        if (missing('constituent_legacy_id', 'constituents')) {
            issues.push(new RowIssue('gift.donor_not_written', 'The donor this gift names is not among the constituents written: the ID is missing there, or its row was set aside.'));
        }

        if (missing('soft_credit_legacy_id', 'constituents')) {
            issues.push(new RowIssue('soft_credit.constituent_not_written', 'The constituent this gift credits is not among the constituents written.'));
        }

        if (missing('fund_legacy_id', 'funds')) {
            issues.push(new RowIssue('gift.fund_not_written', 'The fund this gift names by ID is not among the funds written.'));
        } else if (named('fund_legacy_id') === '' && named('fund') !== '' && checksAgainst('funds') && !sets.fundNames.has(alike(named('fund')))) {
            issues.push(new RowIssue('gift.fund_not_written', 'The fund this gift names is not among the funds written.', named('fund')));
        }

        if (missing('campaign_legacy_id', 'campaigns')) {
            issues.push(new RowIssue('gift.campaign_not_written', 'The campaign this gift names by ID is not among the campaigns written.'));
        } else if (named('campaign_legacy_id') === '' && named('campaign') !== '' && checksAgainst('campaigns')) {
            const count = sets.campaignNames.get(alike(named('campaign'))) ?? 0;

            if (count === 0) {
                issues.push(new RowIssue('gift.campaign_not_written', 'The campaign this gift names is not among the campaigns written.', named('campaign')));
            } else if (count > 1) {
                issues.push(new RowIssue('gift.campaign_name_shared', 'More than one campaign goes by the name this gift gives. Name the campaign by its ID.', named('campaign')));
            }
        }
    }

    if (kind === 'notes' && missing('constituent_legacy_id', 'constituents')) {
        issues.push(new RowIssue('note.constituent_not_written', 'The constituent this note is about is not among the constituents written.'));
    }
}

/**
 * @param {any} totals
 * @param {Record<string, string>} fields
 * @param {bigint} cents
 * @param {boolean} isRefund
 * @param {string} id
 * @param {any} sets
 */
function count(totals, fields, cents, isRefund, id, sets) {
    // A fund is the same however its name is capitalized or spaced, as DonorOS compares it. The first spelling met is the one shown.
    const add = (/** @type {Map<string, { label: string, rows: number, cents: bigint }>} */ map, /** @type {string} */ label) => {
        const tally = map.get(key(label)) ?? { label, rows: 0, cents: 0n };
        tally.rows++;
        tally.cents += cents;
        map.set(key(label), tally);
    };

    if (isRefund) {
        totals.refundRows++;
        totals.refundCents += cents;
    } else {
        totals.giftRows++;
        totals.giftCents += cents;
        totals.gifts.add(id);
    }

    add(totals.byYear, (fields.gift_date ?? '').slice(0, 4));

    if (isRefund) {
        add(totals.byFund, '(refunds, taken from the funds of the gifts they refund)');
    } else if ((fields.fund_legacy_id ?? '') !== '') {
        add(totals.byFund, sets.fundLabels.get(fields.fund_legacy_id) ?? fields.fund_legacy_id);
    } else {
        add(totals.byFund, (fields.fund ?? '') === '' ? '(no fund named: the import\'s default fund)' : fields.fund);
    }
}

/**
 * @param {Map<string, any>} rejects
 * @param {Sink} sink
 * @param {any} input
 * @param {any} output
 * @param {import('./expr.js').Row} row
 * @param {RowIssue[]} issues
 */
function reject(rejects, sink, input, output, row, issues) {
    const name = `set-aside/${input.name}.csv`;
    let writer = rejects.get(name);

    if (writer === undefined) {
        writer = sink.open(name);
        writer.write(`${csvLine(['kit_reason', 'kit_output', 'kit_line', ...input.table.headers])}\r\n`);
        rejects.set(name, writer);
    }

    writer.write(`${csvLine([issues.map((issue) => issue.message).join(' '), output.name, String(row.line), ...row.cells])}\r\n`);
}

/**
 * A fingerprint of a set of IDs, the same whenever the set is the same.
 *
 * @param {Set<string>} ids
 * @returns {string}
 */
function fingerprint(ids) {
    const hash = new Sha256();

    for (const id of [...ids].sort()) {
        hash.update(`${id}\n`);
    }

    return hash.hex().slice(0, 16);
}

/**
 * Writes the rows of one kind of record, in files no larger than DonorOS
 * takes. Rows given together stay in one file.
 */
class KindWriter {
    /** @type {{ name: string, rows: number, bytes: number, sha256: string }[]} */
    #files = [];

    /** @type {{ name: string, rows: number, bytes: number, hash: Sha256, out: { write(text: string): void, close(): void } | null } | null} */
    #file = null;

    #encoder = new TextEncoder();

    /**
     * @param {string} kind
     * @param {string[]} header
     * @param {Sink | undefined} sink
     * @param {number} maxRows
     */
    constructor(kind, header, sink, maxRows) {
        this.kind = kind;
        this.header = `${csvLine(header)}\r\n`;
        this.sink = sink;
        this.maxRows = maxRows;
    }

    /**
     * @param {string[][]} rows
     */
    write(rows) {
        const text = rows.map((cells) => `${csvLine(cells)}\r\n`).join('');
        const bytes = this.#encoder.encode(text);

        if (this.#file !== null && this.#file.rows > 0 && (this.#file.rows + rows.length > this.maxRows || this.#file.bytes + bytes.length > spec.file.max_bytes - BYTES_MARGIN)) {
            this.#finish();
        }

        if (this.#file === null) {
            const name = `ready/${FILE_ORDER[/** @type {keyof typeof FILE_ORDER} */ (this.kind)]}-${this.kind}-${String(this.#files.length + 1).padStart(2, '0')}.csv`;
            this.#file = { name, rows: 0, bytes: 0, hash: new Sha256(), out: this.sink?.open(name) ?? null };
            this.#put(this.#encoder.encode(this.header), this.header);
        }

        this.#put(bytes, text);
        this.#file.rows += rows.length;
    }

    close() {
        this.#finish();

        return this.#files;
    }

    /**
     * @param {Uint8Array} bytes
     * @param {string} text
     */
    #put(bytes, text) {
        const file = /** @type {{ bytes: number, hash: Sha256, out: { write(text: string): void } | null }} */ (this.#file);
        file.bytes += bytes.length;
        file.hash.update(bytes);
        file.out?.write(text);
    }

    #finish() {
        if (this.#file !== null) {
            this.#file.out?.close();
            this.#files.push({ name: this.#file.name, rows: this.#file.rows, bytes: this.#file.bytes, sha256: this.#file.hash.hex() });
            this.#file = null;
        }
    }
}

/**
 * @param {ReturnType<typeof prepare>} plan
 * @param {Map<string, any>} accounts
 * @param {any[]} kinds
 * @param {any} totals
 * @param {string[]} setAsideFiles
 */
function summarize(plan, accounts, kinds, totals, setAsideFiles) {
    const sorted = (/** @type {Map<string, { label: string, rows: number, cents: bigint }>} */ map) =>
        [...map.values()].sort((a, b) => a.label.localeCompare(b.label)).map((tally) => ({ label: tally.label, rows: tally.rows, cents: String(tally.cents) }));

    const inputs = [...plan.inputs.values()].map((input) => {
        const account = accounts.get(input.name);
        const read = [...input.used];
        const control = /** @type {Record<string, bigint> | null} */ (account.control);
        const unexplained = control === null ? 0n : control.total - control.written - control.setAside - control.changed - control.other - sum([...account.leftOut.values()].map((tally) => tally.cents));

        return {
            name: input.name,
            file: input.file,
            rows: account.rows,
            taken_up: account.taken,
            left_out: [...account.leftOut].map(([reason, tally]) => ({ reason, rows: tally.rows, ...(control === null ? {} : { cents: String(tally.cents) }) })),
            unaccounted: { rows: account.unaccounted, first_lines: account.unaccountedLines },
            columns: {
                read,
                unused: input.unused,
                unaccounted: input.table.headers.filter((/** @type {string} */ header) => !input.used.has(header) && !(header in input.unused) && neverCarried(header) === null),
                never_carried: input.table.headers.filter((/** @type {string} */ header) => neverCarried(header) !== null),
            },
            ...(control === null
                ? {}
                : {
                      money: {
                          total_cents: String(control.total),
                          unreadable_rows: control.unreadable,
                          written_cents: String(control.written),
                          set_aside_cents: String(control.setAside),
                          left_out_cents: String(sum([...account.leftOut.values()].map((tally) => tally.cents))),
                          not_gifts_cents: String(control.other),
                          changed_by_mapping_cents: String(control.changed),
                          changed_by_mapping_rows: control.changedRows,
                          unexplained_cents: String(unexplained),
                      },
                  }),
        };
    });

    const open = plan.decisions.filter((/** @type {any} */ decision) => decision.choice == null).map((/** @type {any} */ decision) => decision.id);
    const gifts = kinds.some((kind) => kind.kind === 'gifts');
    const setAside = kinds.reduce((rows, kind) => rows + kind.outputs.reduce((/** @type {number} */ inner, /** @type {any} */ output) => inner + output.set_aside, 0), 0);
    /** @type {string[]} */
    const holds = [];

    for (const input of inputs) {
        if (input.unaccounted.rows > 0) {
            holds.push(`${input.unaccounted.rows} rows of ${input.name} are neither written nor left out by a rule (first at line ${input.unaccounted.first_lines.join(', ')}).`);
        }

        if (input.columns.unaccounted.length > 0) {
            holds.push(`${input.columns.unaccounted.length} columns of ${input.name} are neither read nor listed as unused: ${input.columns.unaccounted.map((/** @type {string} */ header) => `"${header}"`).join(', ')}.`);
        }

        if (input.money && input.money.unexplained_cents !== '0') {
            holds.push(`The amounts of ${input.name} do not add up: ${input.money.unexplained_cents} cents are in no total. A row may be taken up by two gift outputs.`);
        }
    }

    if (open.length > 0) {
        holds.push(`${open.length === 1 ? '1 decision is' : `${open.length} decisions are`} waiting for an answer: ${open.join(', ')}.`);
    }

    return {
        kit: 1,
        donoros_version: spec.donoros_version,
        settings: { currency: plan.settings.currency, date_order: plan.settings.dateOrder ?? null, today: plan.settings.today, on_file: plan.settings.onFile },
        inputs,
        kinds,
        set_aside_rows: setAside,
        set_aside_files: setAsideFiles,
        ...(gifts
            ? {
                  money: {
                      currency: plan.settings.currency,
                      gifts: totals.gifts.size,
                      gift_rows: totals.giftRows,
                      gift_cents: String(totals.giftCents),
                      refund_rows: totals.refundRows,
                      refund_cents: String(totals.refundCents),
                      net_cents: String(totals.giftCents + totals.refundCents),
                      set_aside_rows: totals.setAsideRows,
                      set_aside_cents: String(totals.setAsideCents),
                      split_gifts: totals.split.gifts,
                      split_rows: totals.split.rows,
                      split_same_fund: totals.split.sameFund,
                      by_year: sorted(totals.byYear),
                      by_fund: sorted(totals.byFund),
                  },
              }
            : {}),
        ...(totals.affiliations.named > 0 ? { affiliations: { named: totals.affiliations.named, not_found: totals.affiliations.notFound } } : {}),
        blanked: [...plan.blanked].map(([what, values]) => ({ what, values })),
        decisions: { total: plan.decisions.length, open },
        assumptions: plan.assumptions,
        holds,
    };
}

/**
 * @param {bigint[]} amounts
 * @returns {bigint}
 */
function sum(amounts) {
    return amounts.reduce((total, amount) => total + amount, 0n);
}
