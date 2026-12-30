import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { manifestSha, recordsRule } from '../src/node/cli.js';

const BIN = fileURLToPath(new URL('../bin/donoros-migrate.js', import.meta.url));
const EXAMPLE = fileURLToPath(new URL('../examples/crm-export/', import.meta.url));

/**
 * Runs the command as an AI's shell would: with no terminal attached.
 */
function kit(cwd, ...args) {
    const done = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });

    return { code: done.status, out: done.stdout, err: done.stderr };
}

test('a migration from first file to report, with approval a person\'s to give', (t) => {
    const home = mkdtempSync(join(tmpdir(), 'kit-'));
    t.after(() => rmSync(home, { recursive: true }));

    const desk = join(home, 'move');
    const records = join(home, 'move-records');

    assert.equal(kit(home, 'init', 'move').code, 0);
    assert.ok(existsSync(join(desk, 'AGENTS.md')));

    // The records are for the person's own account. Windows keeps its own permissions.
    if (process.platform !== 'win32') {
        assert.equal(statSync(records).mode & 0o077, 0);
    }
    assert.deepEqual(JSON.parse(readFileSync(join(desk, 'kit.json'), 'utf8')), { kit: 1, records: '../move-records' });
    assert.match(kit(home, 'init', 'move').err, /already a desk/);
    assert.match(kit(desk, 'profile').err, /There are no files/);

    cpSync(join(EXAMPLE, 'exports'), join(records, 'exports'), { recursive: true });

    const profiled = kit(desk, 'profile');
    assert.equal(profiled.code, 0);
    assert.match(profiled.out, /constituents\.csv: 7 rows, 22 columns\. Looks like: constituents\.\n/);
    assert.match(profiled.out, /Never carried \(card, bank, or government-ID details\): "Card Last 4", "Card Expires"/);

    // Nothing the desk holds names a donor.
    const deskText = () => readdirSync(desk, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8')).join('\n');
    for (const secret of ['Okafor', 'Lindqvist', 'marisol@', '555-01', 'Alder St', '4242']) {
        assert.ok(!deskText().includes(secret), `the desk holds "${secret}" after the profile`);
    }

    assert.equal(kit(desk, 'draft').code, 0);
    assert.match(kit(desk, 'draft').err, /There is a manifest already/);
    // The draft leaves open what the files cannot settle, and nothing is checked until a person has answered.
    assert.match(kit(desk, 'check').err, /settings\.date_order: Say which comes first in the dates of these files/);
    assert.match(kit(desk, 'decisions').out, /is 3\/4\/2024 the 4th of March or the 3rd of April\?[^]*Not answered yet/);

    cpSync(join(EXAMPLE, 'manifest.json'), join(desk, 'manifest.json'));

    const checked = kit(desk, 'check');
    assert.equal(checked.code, 0);
    assert.match(checked.out, /net \$6,150\.00/);
    assert.match(checked.out, /Nothing holds the build back/);
    assert.match(checked.out, /its amounts come to \$7,560\.00: .* The money ties: nothing is unexplained\./);
    assert.match(checked.out, /1 row, \$40\.00 \[gift_date\.unreadable\]/);
    // Every assumption the example's mapping makes is settled by one of its decisions.
    assert.doesNotMatch(checked.out, /no decision records that anyone was asked/);
    assert.deepEqual(readdirSync(join(records, 'ready')), []);
    // A person can see which rows a trial set aside before they approve. The rows stay with the records.
    assert.deepEqual(readdirSync(join(records, 'set-aside')), ['constituents.csv', 'gifts.csv']);
    assert.match(readFileSync(join(records, 'set-aside/gifts.csv'), 'utf8'), /not a date that can be read/);

    // No file is written before a person approves, and no command run without a terminal can approve.
    assert.match(kit(desk, 'build').err, /has not been approved/);
    const approving = kit(desk, 'approve');
    assert.equal(approving.code, 1);
    assert.match(approving.err, /Approval is a person's to give/);
    assert.ok(!existsSync(join(records, 'approval.json')));

    const manifest = JSON.parse(readFileSync(join(desk, 'manifest.json'), 'utf8'));
    const approval = {
        approved_by: 'A Person',
        approved_at: '2026-12-29T12:00:00.000Z',
        manifest_sha256: manifestSha(manifest),
        files: Object.fromEntries(JSON.parse(readFileSync(join(desk, 'profile.json'), 'utf8')).files.map((file) => [file.name.replace('.csv', ''), file.sha256])),
    };
    // The approval is kept with the records, where an AI working at the desk is told not to go.
    writeFileSync(join(records, 'approval.json'), JSON.stringify(approval));

    const built = kit(desk, 'build');
    assert.equal(built.code, 0, built.err);
    assert.deepEqual(readdirSync(join(records, 'ready')), ['1-funds-01.csv', '2-campaigns-01.csv', '3-constituents-01.csv', '4-gifts-01.csv']);
    assert.deepEqual(readdirSync(join(records, 'set-aside')), ['constituents.csv', 'gifts.csv']);
    assert.match(readFileSync(join(records, 'ready/4-gifts-01.csv'), 'utf8'), /^constituent_legacy_id,legacy_gift_id,amount,/);

    const report = readFileSync(join(desk, 'report/reconciliation.md'), 'utf8');
    assert.match(report, /Approved by A Person on 2026-12-29/);
    assert.match(report, /\| Net \|  \| \$6,150\.00 \|/);
    assert.match(readFileSync(join(desk, 'report/reconciliation.html'), 'utf8'), /<td class="n">\$6,150\.00<\/td>/);

    for (const secret of ['Okafor', 'Lindqvist', 'marisol@', '555-01', 'Alder St', '4242']) {
        assert.ok(!deskText().includes(secret), `the desk holds "${secret}" after the build`);
    }

    // The approval holds for that mapping and those files, and no other.
    manifest.decisions[0].why = 'Changed after approval.';
    writeFileSync(join(desk, 'manifest.json'), JSON.stringify(manifest));
    assert.match(kit(desk, 'build').err, /have changed since they were approved/);

    cpSync(join(EXAMPLE, 'manifest.json'), join(desk, 'manifest.json'));
    assert.equal(kit(desk, 'build').code, 0);
    writeFileSync(join(records, 'exports/funds.csv'), `${readFileSync(join(records, 'exports/funds.csv'), 'utf8')}NEW,New Fund,4400,No,Active\n`);
    assert.match(kit(desk, 'build').err, /have changed since they were approved/);
});

test('the fields command gives the words each kind of field reads, and the longest value each takes', (t) => {
    const home = mkdtempSync(join(tmpdir(), 'kit-'));
    t.after(() => rmSync(home, { recursive: true }));

    const { out } = kit(home, 'fields');

    assert.match(out, /first_name\s+First name\s+100\n/);
    assert.match(out, /\[boolean\]\s+yes: yes, y, true/);
    assert.match(out, /\[constituent type\]\s+a person: individual.*an organization: organization/);
    assert.match(out, /"ach" is any payment through the bank/);
});

test('the rules an AI is given keep it from approving however the kit is started', (t) => {
    const home = mkdtempSync(join(tmpdir(), 'kit-'));
    t.after(() => rmSync(home, { recursive: true }));
    kit(home, 'init', 'move');

    const denied = JSON.parse(readFileSync(join(home, 'move/.claude/settings.json'), 'utf8')).permissions.deny;
    const matches = (/** @type {string} */ command) =>
        denied.some((/** @type {string} */ rule) => rule.startsWith('Bash(') && new RegExp(`^${rule.slice(5, -1).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`).test(command));

    for (const command of ['donoros-migrate approve', '/home/someone/bin/donoros-migrate approve', 'node /opt/kit/bin/donoros-migrate.js approve', 'npx github:DonorOS/migration-kit approve', 'npx @donoros/migration-kit approve --yes']) {
        assert.ok(matches(command), command);
    }

    assert.ok(!matches('donoros-migrate check'));
});

test('a manifest has the same fingerprint however it is laid out', () => {
    assert.equal(manifestSha({ a: 1, b: [{ c: 2, d: 3 }] }), manifestSha(JSON.parse('{ "b": [ { "d": 3, "c": 2 } ],\n "a": 1 }')));
    assert.notEqual(manifestSha({ a: 1 }), manifestSha({ a: 2 }));
});

test('the command explains itself, and a command run outside a desk says so', (t) => {
    const elsewhere = mkdtempSync(join(tmpdir(), 'kit-'));
    t.after(() => rmSync(elsewhere, { recursive: true }));

    assert.match(kit(elsewhere).out, /donoros-migrate init <folder>/);
    assert.match(kit(elsewhere, 'check').err, /This is not a desk/);
    assert.match(kit(elsewhere, 'fields', 'gifts').out, /refund_of_legacy_gift_id/);
    assert.match(kit(elsewhere, 'help', 'manifest').out, /^# Writing a manifest/);
    assert.equal(kit(elsewhere, 'nonsense').code, 1);
});

test('the rule that keeps an AI out of the records names the folder as each system needs it named', () => {
    assert.equal(recordsRule('/home/ana/move-records'), '//home/ana/move-records');
    assert.equal(recordsRule('C:\\Users\\Ana\\move-records'), '//c/Users/Ana/move-records');
    assert.equal(recordsRule('D:/work/move-records'), '//d/work/move-records');
});

test('a desk that was moved says that the rules no longer name its records', (t) => {
    // The kit names a folder by where it really is, which on macOS is not the name the temporary folder is reached by.
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'kit-')));
    t.after(() => rmSync(home, { recursive: true }));
    kit(home, 'init', 'move');

    const made = JSON.parse(readFileSync(join(home, 'move/.claude/settings.json'), 'utf8')).permissions.deny;
    assert.ok(made.includes(`Read(${recordsRule(join(home, 'move-records'))}/**)`));

    cpSync(join(EXAMPLE, 'exports'), join(home, 'move-records/exports'), { recursive: true });
    cpSync(join(EXAMPLE, 'manifest.json'), join(home, 'move/manifest.json'));
    assert.doesNotMatch(kit(join(home, 'move'), 'check').out, /Take note/);

    // The two folders are copied elsewhere together, as a person does who moves their work to another drive.
    cpSync(home, `${home}-moved`, { recursive: true });
    t.after(() => rmSync(`${home}-moved`, { recursive: true }));

    const moved = kit(join(`${home}-moved`, 'move'), 'check');
    assert.equal(moved.code, 0);
    assert.ok(moved.out.includes(`make the two rules read "Read(${recordsRule(join(`${home}-moved`, 'move-records'))}/**)"`), moved.out);
});

test('a desk made on one system is read on another', (t) => {
    const home = mkdtempSync(join(tmpdir(), 'kit-'));
    t.after(() => rmSync(home, { recursive: true }));
    kit(home, 'init', 'move');
    cpSync(join(EXAMPLE, 'exports'), join(home, 'move-records/exports'), { recursive: true });

    // Whichever system made the desk, it names its records with forward slashes. An older one made on Windows did not.
    assert.equal(JSON.parse(readFileSync(join(home, 'move/kit.json'), 'utf8')).records, '../move-records');
    writeFileSync(join(home, 'move/kit.json'), JSON.stringify({ kit: 1, records: '..\\move-records' }));
    assert.equal(kit(join(home, 'move'), 'profile').code, 0);
});
