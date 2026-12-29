// Builds one of the kit's examples into a folder, as "donoros-migrate build" would, without the approval step.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { build, decode, readTable } from '../src/index.js';

const [example, out] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(join(example, 'manifest.json'), 'utf8'));
const tables = Object.fromEntries(Object.entries(manifest.inputs).map(([name, input]) => [name, readTable(decode(readFileSync(join(example, 'exports', input.file))).text)]));
rmSync(out, { recursive: true, force: true });
const texts = {};
const result = build(manifest, tables, { today: '2026-12-29', sink: { open: (name) => ({ write: (text) => (texts[name] = (texts[name] ?? '') + text), close: () => {} }) } });
for (const [name, text] of Object.entries(texts)) { mkdirSync(dirname(join(out, name)), { recursive: true }); writeFileSync(join(out, name), text); }
console.log(`kit: net ${result.money.net_cents} cents, ${result.money.gifts} gifts on ${result.money.gift_rows} rows, ${result.money.refund_rows} refunds; ` + result.kinds.map((kind) => `${kind.kind} ${kind.rows_written}`).join(', '));
