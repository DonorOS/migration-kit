/**
 * The command line. It works in two folders, side by side:
 *
 * - the **desk**, which holds the profile, the manifest, the decisions, and
 *   the report: nothing with a donor's name in it, and the folder an AI may
 *   work in;
 * - the **records**, which hold the files exported from the other system
 *   and the files the kit writes for DonorOS: donors' details, which only
 *   the kit's own commands read.
 *
 * Nothing here sends anything anywhere: the kit opens no network
 * connection.
 */

import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { build, ManifestProblems } from '../build.js';
import { decode, notText, readTable } from '../csv.js';
import { draftManifest } from '../draft.js';
import { profileFiles } from '../profile.js';
import { decisionsText, profileText, reportHtml, reportText, summaryText } from '../report.js';
import { fieldKeys, fieldLabel, fieldLimit, fieldType, KINDS, spec } from '../spec.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

const USAGE = `DonorOS Migration Kit ${VERSION}, for the import format of DonorOS ${spec.donoros_version}

  donoros-migrate init <folder>   Make a desk and a records folder to work in
  donoros-migrate profile         Describe the exported files, without what is in them
  donoros-migrate draft           Write a first manifest from the profile
  donoros-migrate check           Try the manifest: count every row, write nothing
  donoros-migrate decisions       List the decisions the manifest depends on
  donoros-migrate approve         Approve the manifest. A person does this, at a terminal
  donoros-migrate build           Write the files to import, and the report
  donoros-migrate fields [kind]   List the fields DonorOS imports
  donoros-migrate help manifest   How a manifest is written

Run every command but init from the desk. Options:

  profile --show "Header"         Show the values of a column that the profile would hide
  profile --show-from 5           Show a word only when it stands on this many rows (default 3)
  draft --force                   Replace the manifest that is there
`;

/** Something a person can put right, said in words and without a stack trace. */
class Stop extends Error {}

/**
 * @param {string[]} argv
 * @returns {Promise<number>} The exit code.
 */
export async function main(argv) {
    const [command, ...rest] = argv;
    /** @type {Record<string, (args: string[]) => void | Promise<void>>} */
    const commands = { init, profile, draft, check, decisions, approve, build: buildFiles, fields, help };

    try {
        if (command === undefined || command === '--help' || command === '-h') {
            process.stdout.write(USAGE);

            return 0;
        }

        if (command === '--version') {
            process.stdout.write(`${VERSION}\n`);

            return 0;
        }

        if (!Object.hasOwn(commands, command)) {
            throw new Stop(`"${command}" is not a command.\n\n${USAGE}`);
        }

        await commands[command](rest);

        return 0;
    } catch (error) {
        if (error instanceof ManifestProblems) {
            process.stderr.write(`The manifest cannot be used yet:\n${error.problems.map((problem) => `  - ${problem.message}`).join('\n')}\n`);

            return 1;
        }

        if (error instanceof Stop) {
            process.stderr.write(`${error.message}\n`);

            return 1;
        }

        throw error;
    }
}

/**
 * @param {string[]} args
 */
function init(args) {
    const target = args[0];

    if (target === undefined) {
        throw new Stop('Say where: donoros-migrate init my-migration');
    }

    const desk = resolve(target);
    const records = `${desk}-records`;

    if (existsSync(join(desk, 'kit.json'))) {
        throw new Stop(`${desk} is already a desk.`);
    }

    // The records are for the person's own account alone. Windows keeps its own permissions and ignores the mode.
    if (!existsSync(records)) {
        mkdirSync(records, { recursive: true, mode: 0o700 });
    }

    for (const folder of [desk, join(desk, '.claude'), join(records, 'exports'), join(records, 'ready'), join(records, 'set-aside')]) {
        mkdirSync(folder, { recursive: true });
    }

    // The desk names its records with forward slashes on every system, so that a desk made on one is read on another.
    const beside = relative(desk, records).split(sep).join('/');
    const fill = (/** @type {string} */ text) =>
        text.replaceAll('{{records_rule}}', recordsRule(records)).replaceAll('{{records}}', beside).replaceAll('{{version}}', spec.donoros_version);

    writeFileSync(join(desk, 'kit.json'), `${JSON.stringify({ kit: 1, records: beside }, null, 4)}\n`);
    writeFileSync(join(desk, 'AGENTS.md'), fill(readFileSync(join(ROOT, 'agent/AGENTS.md'), 'utf8')));
    writeFileSync(join(desk, 'CLAUDE.md'), '@AGENTS.md\n');
    writeFileSync(join(desk, '.claude/settings.json'), fill(readFileSync(join(ROOT, 'agent/claude-settings.json'), 'utf8')));
    writeFileSync(join(desk, '.gitignore'), '# The desk holds no donor details, but it is one organization\'s work. Keep it out of a public repository.\n*\n');
    writeFileSync(join(records, 'README.txt'), fill(readFileSync(join(ROOT, 'agent/records-README.txt'), 'utf8')));

    process.stdout.write(
        [
            `Made two folders:`,
            ``,
            `  ${desk}`,
            `      The desk. Work here. It will hold the profile, the manifest, and the report,`,
            `      and nothing with a donor's name in it.`,
            `  ${records}`,
            `      The records. Put the files you exported in its exports folder.`,
            `      The files for DonorOS are written here too. Only the kit reads this folder.`,
            ``,
            `Next: save each export as CSV into ${join(records, 'exports')}, then, from the desk:`,
            ``,
            `  donoros-migrate profile`,
            ``,
        ].join('\n'),
    );
}

/**
 * @param {string[]} args
 */
function profile(args) {
    const desk = findDesk();
    const show = optionValues(args, '--show');
    const showFrom = Number(optionValues(args, '--show-from')[0] ?? 3);
    const files = exportedFiles(desk);

    if (files.length === 0) {
        throw new Stop(`There are no files in ${join(desk.records, 'exports')}. Save each export there as CSV, and run this again.`);
    }

    const made = profileFiles(
        files.map((file) => ({ name: file.name, table: file.table, encoding: file.encoding, sha256: file.sha256 })),
        { show, showFrom },
    );

    writeFileSync(join(desk.path, 'profile.json'), `${JSON.stringify(made, null, 2)}\n`);
    writeFileSync(join(desk.path, 'profile.md'), profileText(made));

    for (const file of made.files) {
        const never = file.columns.filter((column) => column.holds === 'payment' || column.holds === 'government_id').map((column) => `"${column.header}"`);
        process.stdout.write(`${file.name}: ${file.rows.toLocaleString('en-US')} rows, ${file.columns.length} columns. Looks like: ${file.likely.map((likely) => likely.kind).join(', ') || 'nothing DonorOS imports as it stands'}.\n`);

        if (never.length > 0) {
            process.stdout.write(`  Never carried (card, bank, or government-ID details): ${never.join(', ')}\n`);
        }
    }

    process.stdout.write(`\nWrote profile.md and profile.json to the desk. They hold shapes, counts, and totals, and no row of any file.\nRead profile.md before you share it: you decide what leaves this computer.\n`);
}

/**
 * @param {string[]} args
 */
function draft(args) {
    const desk = findDesk();
    const path = join(desk.path, 'manifest.json');

    if (existsSync(path) && !args.includes('--force')) {
        throw new Stop('There is a manifest already. Add --force to replace it.');
    }

    const made = draftManifest(readJson(join(desk.path, 'profile.json'), 'Run "donoros-migrate profile" first.'), {});
    writeFileSync(path, `${JSON.stringify(made, null, 4)}\n`);
    process.stdout.write(`Wrote manifest.json: ${made.outputs.length} outputs and ${made.decisions.length} open decisions. It is a first draft from the headers alone.\nNext: donoros-migrate check\n`);
}

/**
 * @param {string[]} _args
 */
function check(_args) {
    const desk = findDesk();
    const { manifest, tables } = trial(desk);
    const folder = join(desk.records, 'set-aside');

    // The rows a trial sets aside are written beside the records, where they already are, so that a person can look at them before approving.
    mkdirSync(folder, { recursive: true });
    readdirSync(folder).filter((file) => file.endsWith('.csv')).forEach((file) => rmSync(join(folder, file)));

    const result = build(manifest, tables, {
        sink: {
            open(name) {
                if (!name.startsWith('set-aside/')) {
                    return { write: () => {}, close: () => {} };
                }

                const handle = openSync(join(desk.records, name), 'w');

                return { write: (text) => void writeSync(handle, text), close: () => closeSync(handle) };
            },
        },
    });

    writeFileSync(join(desk.path, 'check.md'), `# Trial run\n\n\`\`\`\n${summaryText(result)}\`\`\`\n`);
    writeFileSync(join(desk.path, 'decisions.md'), decisionsText(manifest));
    process.stdout.write(summaryText(result));

    const setAside = readdirSync(folder).filter((file) => file.endsWith('.csv'));

    process.stdout.write(
        `\nWrote check.md and decisions.md to the desk. ${
            result.set_aside_rows > 0 ? `The rows set aside are in ${folder}, each with its reason, for a person to look at: ${setAside.join(', ')}. No file to import was written.` : 'Nothing was written to the records.'
        }\n${guardNotice(desk)}`,
    );
}

/**
 * @param {string[]} _args
 */
function decisions(_args) {
    const desk = findDesk();
    process.stdout.write(decisionsText(readManifest(desk)));
}

/**
 * @param {string[]} _args
 */
async function approve(_args) {
    const desk = findDesk();

    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw new Stop('Approval is a person\'s to give. Run "donoros-migrate approve" yourself, in a terminal, and read what it shows before you answer.');
    }

    const { manifest, result, files } = trial(desk);

    if (result.holds.length > 0) {
        throw new Stop(`There is nothing to approve yet:\n${result.holds.map((/** @type {string} */ hold) => `  - ${hold}`).join('\n')}`);
    }

    process.stdout.write(`${decisionsText(manifest)}\n${summaryText(result)}\n`);
    process.stdout.write('Approving says: the answers above are right, what the mapping takes to be so is so, and the files may be written as counted.\nThe approval holds for this mapping and these files only. Change either, and it is asked for again.\n\n');

    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    const name = (await terminal.question('Type your full name to approve, or press Enter to stop: ')).trim();
    terminal.close();

    if (name === '') {
        throw new Stop('Not approved.');
    }

    writeFileSync(
        join(desk.records, 'approval.json'),
        `${JSON.stringify(
            {
                approved_by: name,
                approved_at: new Date().toISOString(),
                manifest_sha256: manifestSha(manifest),
                files: Object.fromEntries(files.map((file) => [file.name, file.sha256])),
                decisions: (manifest.decisions ?? []).map((/** @type {any} */ decision) => ({ id: decision.id, choice: decision.choice })),
            },
            null,
            4,
        )}\n`,
    );
    process.stdout.write('\nApproved. Next: donoros-migrate build\n');
}

/**
 * @param {string[]} _args
 */
function buildFiles(_args) {
    const desk = findDesk();
    const { manifest, result: tried, files, tables } = trial(desk);

    if (tried.holds.length > 0) {
        throw new Stop(`The files cannot be written yet:\n${tried.holds.map((/** @type {string} */ hold) => `  - ${hold}`).join('\n')}`);
    }

    const approval = existsSync(join(desk.records, 'approval.json')) ? readJson(join(desk.records, 'approval.json'), '') : null;
    const sha = manifestSha(manifest);
    const sameFiles = approval !== null && files.length === Object.keys(approval.files ?? {}).length && files.every((file) => approval.files[file.name] === file.sha256);

    if (approval === null || approval.manifest_sha256 !== sha || !sameFiles) {
        throw new Stop(
            approval === null
                ? 'The manifest has not been approved. A person runs "donoros-migrate approve" in a terminal, reads what it shows, and types their name.'
                : 'The manifest or the exported files have changed since they were approved. A person runs "donoros-migrate approve" again.',
        );
    }

    for (const folder of ['ready', 'set-aside']) {
        mkdirSync(join(desk.records, folder), { recursive: true });

        for (const file of readdirSync(join(desk.records, folder))) {
            if (file.endsWith('.csv')) {
                rmSync(join(desk.records, folder, file));
            }
        }
    }

    const result = build(manifest, tables, {
        sink: {
            open(name) {
                const handle = openSync(join(desk.records, name), 'w');

                return { write: (text) => void writeSync(handle, text), close: () => closeSync(handle) };
            },
        },
    });
    const context = {
        manifest,
        manifestSha256: sha,
        approval,
        files: files.map((file) => ({ name: file.name, file: file.file, sha256: file.sha256 })),
        kitVersion: VERSION,
        preparedOn: new Date().toISOString().slice(0, 10),
    };

    mkdirSync(join(desk.path, 'report'), { recursive: true });
    writeFileSync(join(desk.path, 'report/reconciliation.md'), reportText(result, context));
    writeFileSync(join(desk.path, 'report/reconciliation.html'), reportHtml(result, context));
    writeFileSync(join(desk.path, 'report/result.json'), `${JSON.stringify({ ...result, manifest_sha256: sha, approval }, null, 2)}\n`);

    process.stdout.write(summaryText(result));
    process.stdout.write(
        [
            '',
            `Wrote the files to import to ${join(desk.records, 'ready')}:`,
            ...result.kinds.flatMap((/** @type {any} */ kind) => kind.files.map((/** @type {any} */ file) => `  ${basename(file.name)}  (${file.rows.toLocaleString('en-US')} rows)`)),
            result.set_aside_rows > 0 ? `Rows that need a person are in ${join(desk.records, 'set-aside')}, each with its reason.` : 'No row was set aside.',
            'The report is in the desk, under report/: reconciliation.html to print, reconciliation.md to read.',
            '',
            'Import the files in DonorOS under Settings, Imports, in the order of their numbers. Their headers are DonorOS\'s own field names,',
            'so the columns need no matching. DonorOS checks every row again and shows what it finds before it saves anything.',
            '',
        ].join('\n'),
    );
}

/**
 * @param {string[]} args
 */
function fields(args) {
    const kinds = args[0] === undefined ? KINDS : KINDS.filter((kind) => kind === args[0]);

    if (kinds.length === 0) {
        throw new Stop(`"${args[0]}" is not a kind of record. The kinds are: ${KINDS.join(', ')}.`);
    }

    for (const kind of kinds) {
        process.stdout.write(`${kind}\n`);

        for (const field of fieldKeys(kind)) {
            const type = fieldType(kind, field);
            const limit = fieldLimit(kind, field);
            process.stdout.write(`  ${field.padEnd(28)}${fieldLabel(kind, field)}${type === 'text' || type === 'id' ? '' : `  [${type.replaceAll('_', ' ')}]`}${limit === null ? '' : `  ${limit}`}\n`);
        }

        process.stdout.write('\n');
    }

    const words = /** @type {Record<string, any>} */ (spec.words);

    process.stdout.write(
        [
            'The words a field reads. Capitals, spaces, and punctuation do not matter. A word that is not listed sets the row aside, so turn the file\'s own words into these with {"map": …}.',
            `  [boolean]           yes: ${words.yes.join(', ')}. no: ${words.no.join(', ')}. Blank is no.`,
            `  [constituent type]  a person: ${words.individual.join(', ')}. an organization: ${words.organization.join(', ')}.`,
            `  [payment method]    ${Object.entries(spec.values.payment_methods).map(([word, label]) => `${word} (${label})`).join(', ')}. "ach" is any payment through the bank: a transfer, a standing order, a direct debit.`,
            `  [soft credit type]  ${Object.keys(spec.values.soft_credit_types).join(', ')}`,
            `  [note type]         ${[...new Set(Object.values(words.note_types))].join(', ')}`,
            `  [household role]    ${[...new Set(Object.values(words.household_roles))].join(', ')}. Read only with a household ID.`,
            `  [affiliation role]  ${[...new Set(Object.values(words.affiliation_roles))].join(', ')}. Contact when none is given.`,
            `  [in use]            in use: ${words.in_use.join(', ')}. out of use: ${words.out_of_use.join(', ')}. A yes or a no is read too.`,
            '  [restriction]       restricted or unrestricted. A yes or a no is read too, yes as restricted.',
            '  [country]           a two-letter code such as US or GB, or a country\'s common name in English',
            '  [date]              2024-03-31, or with slashes, dots, or a month\'s name, in the order settings.date_order gives',
            '  [amount]            1,250.00 or 1250, with or without a currency sign. A negative amount is a refund.',
            '',
            'A number after a field is the longest value DonorOS takes. A longer one sets its row aside.',
            '',
        ].join('\n'),
    );
}

/**
 * @param {string[]} args
 */
function help(args) {
    const topics = { manifest: 'docs/manifest.md', privacy: 'docs/privacy.md', steps: 'docs/steps.md' };
    const path = /** @type {Record<string, string>} */ (topics)[args[0] ?? ''];

    process.stdout.write(path === undefined ? `${USAGE}\nTopics: ${Object.keys(topics).join(', ')}\n` : readFileSync(join(ROOT, path), 'utf8'));
}

/**
 * A folder as a permission rule names it: by its whole path, which begins
 * with two slashes. A Windows path is written as the rules are matched
 * there, with its drive as a first folder: C:\\Users\\ana is //c/Users/ana.
 *
 * @param {string} folder
 * @returns {string}
 */
export function recordsRule(folder) {
    const path = folder.replaceAll('\\', '/');
    const drive = /^([A-Za-z]):\/(.*)$/.exec(path);

    return drive ? `//${drive[1].toLowerCase()}/${drive[2]}` : `//${path.replace(/^\/+/, '')}`;
}

/**
 * What to tell a person when the rules that keep an AI's tools out of
 * the records name another folder than the one the records are in, as
 * they do once a desk has been moved or copied.
 *
 * @param {{ path: string, records: string }} desk
 * @returns {string}
 */
function guardNotice(desk) {
    const path = join(desk.path, '.claude/settings.json');

    if (!existsSync(path)) {
        return '';
    }

    const rule = `${recordsRule(desk.records)}/**`;
    let denied = [];

    try {
        denied = JSON.parse(readFileSync(path, 'utf8')).permissions?.deny ?? [];
    } catch {
        // A file that cannot be read keeps nobody out, which is what the notice says.
    }

    return Array.isArray(denied) && denied.includes(`Read(${rule})`) && denied.includes(`Edit(${rule})`)
        ? ''
        : `\nTake note: the rules in .claude/settings.json that keep an AI's tools out of the records do not name the folder the records are in. The desk or the records were moved or copied. In that file, make the two rules read "Read(${rule})" and "Edit(${rule})".\n`;
}

/**
 * The desk a command is run from: the nearest folder upward with a kit.json.
 *
 * @returns {{ path: string, records: string }}
 */
function findDesk() {
    for (let folder = process.cwd(); ; folder = dirname(folder)) {
        if (existsSync(join(folder, 'kit.json'))) {
            const settings = JSON.parse(readFileSync(join(folder, 'kit.json'), 'utf8'));

            return { path: folder, records: resolve(folder, String(settings.records).replaceAll('\\', '/')) };
        }

        if (dirname(folder) === folder) {
            throw new Stop('This is not a desk. Make one with "donoros-migrate init <folder>", and run the other commands from inside it.');
        }
    }
}

/**
 * The exported files, read and fingerprinted.
 *
 * @param {{ records: string }} desk
 */
function exportedFiles(desk) {
    const folder = join(desk.records, 'exports');

    if (!existsSync(folder)) {
        throw new Stop(`The records folder is missing: ${folder}`);
    }

    return readdirSync(folder)
        .filter((file) => !file.startsWith('.') && statSync(join(folder, file)).isFile())
        .sort()
        .map((file) => {
            const bytes = readFileSync(join(folder, file));
            const why = notText(bytes);

            if (why !== null) {
                throw new Stop(`${file}: ${why}`);
            }

            const { text, encoding } = decode(bytes);

            return { name: file, file, encoding, sha256: createHash('sha256').update(bytes).digest('hex'), table: readTable(text) };
        });
}

/**
 * @param {{ path: string }} desk
 */
function readManifest(desk) {
    return readJson(join(desk.path, 'manifest.json'), 'There is no manifest yet. Write one, or run "donoros-migrate draft" for a first draft.');
}

/**
 * A trial run of the manifest: everything counted, nothing written.
 *
 * @param {{ path: string, records: string }} desk
 */
function trial(desk) {
    const manifest = readManifest(desk);
    const exported = exportedFiles(desk);
    /** @type {Record<string, import('../csv.js').Table>} */
    const tables = {};
    const files = [];

    for (const [name, input] of Object.entries(manifest.inputs ?? {})) {
        const file = exported.find((candidate) => candidate.file === /** @type {any} */ (input).file);

        if (file !== undefined) {
            tables[name] = file.table;
            files.push({ ...file, name });
        }
    }

    return { manifest, tables, files, result: build(manifest, tables) };
}

/**
 * A fingerprint of a manifest that is the same however its keys are
 * ordered or its lines are indented.
 *
 * @param {unknown} manifest
 * @returns {string}
 */
export function manifestSha(manifest) {
    /** @type {(value: unknown) => unknown} */
    const ordered = (value) =>
        Array.isArray(value)
            ? value.map(ordered)
            : value !== null && typeof value === 'object'
              ? Object.fromEntries(
                    Object.keys(value)
                        .sort()
                        .map((name) => [name, ordered(/** @type {Record<string, unknown>} */ (value)[name])]),
                )
              : value;

    return createHash('sha256').update(JSON.stringify(ordered(manifest))).digest('hex');
}

/**
 * @param {string} path
 * @param {string} missing What to say when the file is not there.
 */
function readJson(path, missing) {
    if (!existsSync(path)) {
        throw new Stop(missing);
    }

    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        throw new Stop(`${basename(path)} is not JSON that can be read: ${/** @type {Error} */ (error).message}`);
    }
}

/**
 * @param {string[]} args
 * @param {string} name
 * @returns {string[]} The value after each use of an option.
 */
function optionValues(args, name) {
    return args.flatMap((arg, index) => (arg === name && args[index + 1] !== undefined ? [args[index + 1]] : []));
}
