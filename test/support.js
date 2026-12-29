import { readFileSync } from 'node:fs';
import { build, decode, readTable } from '../src/index.js';

/**
 * A table from CSV text written in a test.
 *
 * @param {string} text
 */
export function table(text) {
    return readTable(text.trim());
}

/**
 * Builds a manifest against tables, and gives back the result with the
 * files that were written, each as its lines.
 *
 * @param {any} manifest
 * @param {Record<string, import('../src/csv.js').Table>} tables
 * @param {import('../src/build.js').BuildOptions} [options]
 */
export function run(manifest, tables, options = {}) {
    /** @type {Record<string, string[]>} */
    const files = {};
    const result = build(manifest, tables, {
        today: '2026-12-29',
        sink: {
            open(name) {
                let text = '';

                return {
                    write(more) {
                        text += more;
                    },
                    close() {
                        files[name] = text.trimEnd().split('\r\n');
                    },
                };
            },
        },
        ...options,
    });

    return { result, files };
}

/**
 * One of the examples that come with the kit: its manifest and its tables.
 *
 * @param {string} name
 */
export function example(name) {
    const folder = new URL(`../examples/${name}/`, import.meta.url);
    const manifest = JSON.parse(readFileSync(new URL('manifest.json', folder), 'utf8'));
    /** @type {Record<string, import('../src/csv.js').Table>} */
    const tables = {};

    for (const [input, { file }] of Object.entries(manifest.inputs)) {
        tables[input] = readTable(decode(readFileSync(new URL(`exports/${file}`, folder))).text);
    }

    return { manifest, tables };
}

/**
 * The least a manifest for one file of gifts needs, to change in a test.
 *
 * @param {Record<string, unknown>} [fields]
 * @param {Record<string, unknown>} [more]
 */
export function giftsManifest(fields = {}, more = {}) {
    return {
        kit: 1,
        settings: { currency: 'USD', date_order: 'mdy', on_file: { constituents: true, funds: true, campaigns: true } },
        inputs: { gifts: { file: 'gifts.csv', amount: 'Amount' } },
        outputs: [{ kind: 'gifts', from: 'gifts', fields: { legacy_gift_id: 'ID', constituent_legacy_id: 'Donor', amount: 'Amount', gift_date: 'Date', ...fields } }],
        ...more,
    };
}
