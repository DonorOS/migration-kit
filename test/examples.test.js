import assert from 'node:assert/strict';
import { test } from 'node:test';
import { example, run } from './support.js';

test('the gift log comes out as the kit\'s guide says, to the cent', () => {
    const { manifest, tables } = example('gift-log');
    const { result, files } = run(manifest, tables);

    assert.deepEqual(result.holds, []);
    assert.deepEqual(result.inputs[0].left_out, [{ reason: "The spreadsheet's own total row, which is not a gift.", rows: 1, cents: '229500' }]);
    assert.equal(result.inputs[0].unaccounted.rows, 0);

    // The log's own total row says $2,295.00, and so do the files.
    assert.equal(result.money.net_cents, '229500');
    assert.equal(result.money.gifts, 10);
    assert.equal(result.money.refund_rows, 1);
    assert.equal(result.money.refund_cents, '-25000');
    assert.equal(result.money.set_aside_rows, 1);
    assert.equal(result.inputs[0].money.unexplained_cents, '0');
    assert.equal(result.inputs[0].money.unreadable_rows, 1);

    // One fund however its name was capitalized.
    assert.deepEqual(files['ready/1-funds-01.csv'], ['name', 'General', 'Building', 'Youth Programs', 'Scholarship']);
    assert.equal(result.money.by_fund.find((fund) => fund.label === 'Youth Programs').cents, '57500');

    // The couple is two people in one household, and the second has an ID that follows the first's.
    const people = files['ready/3-constituents-01.csv'];
    const sam = people.find((line) => line.includes(',Sam,Rivera,')).split(',');
    const pat = people.find((line) => line.includes(',Pat,Rivera,')).split(',');
    assert.equal(pat[0], `${sam[0]}-2`);
    assert.equal(pat[6], sam[0]);
    assert.equal(sam[6], sam[0]);
    assert.equal(people.length, 9);

    // Two gifts alike on the same day are two gifts, and the returned check reverses the gift with its number.
    const gifts = files['ready/4-gifts-01.csv'];
    const twins = gifts.filter((line) => line.includes(',50.00,2024-02-14,'));
    assert.equal(twins.length, 2);
    assert.equal(twins[1].split(',')[1], `${twins[0].split(',')[1]}-2`);
    const original = gifts.find((line) => line.includes(',250.00,2024-02-02,')).split(',')[1];
    const refund = gifts.at(-1).split(',');
    assert.equal(refund[2], '-250.00');
    assert.equal(refund.at(-1), original);
    assert.equal(refund[1], original.replace(/^G-/, 'R-'));

    // The amount that is words is set aside with its reason, and nothing else is.
    assert.equal(files['set-aside/log.csv'].length, 2);
    assert.match(files['set-aside/log.csv'][1], /^Amount: the value is not an amount\.,gifts,13,/);
    assert.deepEqual(result.blanked, [{ what: '"Email" that could not be read as an email address, in log', values: 1 }]);
});

test('the export of a donor database comes out as the kit\'s guide says, to the cent', () => {
    const { manifest, tables } = example('crm-export');
    const { result, files } = run(manifest, tables);
    const gifts = result.inputs.find((input) => input.name === 'gifts');

    assert.deepEqual(result.holds, []);
    assert.deepEqual(gifts.money, {
        total_cents: '756000',
        unreadable_rows: 0,
        written_cents: '615000',
        set_aside_cents: '21000',
        left_out_cents: '100000',
        not_gifts_cents: '0',
        changed_by_mapping_cents: '20000',
        changed_by_mapping_rows: 1,
        unexplained_cents: '0',
    });
    assert.equal(result.money.gifts, 6);
    assert.equal(result.money.gift_rows, 7);
    assert.deepEqual(result.money.by_year, [
        { label: '2023', rows: 7, cents: '590000' },
        { label: '2024', rows: 1, cents: '25000' },
    ]);

    // Card details are never carried, and a column left behind says why.
    const constituents = result.inputs.find((input) => input.name === 'constituents');
    assert.deepEqual(constituents.columns.never_carried, ['Card Last 4', 'Card Expires']);
    assert.deepEqual(Object.keys(constituents.columns.unused), ['Date Added']);
    assert.ok(Object.values(files).every((lines) => lines[0].startsWith('kit_reason') || !lines.join('\n').includes('4242')));

    // The household with no person in it is set aside, and so is its gift, with the reason.
    const reasons = result.kinds.find((kind) => kind.kind === 'gifts').outputs[0].issues.map((issue) => [issue.code, issue.rows]);
    assert.deepEqual(reasons, [
        ['gift.donor_not_written', 2],
        ['payment_method.unknown', 1],
        ['gift_date.unreadable', 1],
    ]);

    // The parts of a split gift are next to each other, and a refund comes after every gift.
    const lines = files['ready/4-gifts-01.csv'];
    const ids = lines.slice(1).map((line) => line.split(',')[1]);
    assert.equal(ids.indexOf('G-5004') + 1, ids.lastIndexOf('G-5004'));
    assert.equal(ids.at(-1), 'G-5006');
    assert.match(lines.at(-1), /,-100\.00,2023-05-05,.*,G-5001$/);

    // The spouse has a record of her own, in the household of the first.
    assert.ok(files['ready/3-constituents-01.csv'].includes('1002-2,Individual,,Greta,Lindqvist,,1002,,,,,88 Birch Ave,Apt 3,Springfield,MA,01102,US,no,'));
});

test('building twice gives the same files and the same fingerprints', () => {
    const first = run(...Object.values(example('crm-export')));
    const second = run(...Object.values(example('crm-export')));

    assert.deepEqual(first.files, second.files);
    assert.deepEqual(first.result.kinds, second.result.kinds);
});
