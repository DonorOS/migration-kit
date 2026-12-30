import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftManifest, profileFiles, profileText, shape } from '../src/index.js';
import { example, table } from './support.js';

const PEOPLE = `
Donor ID,Name,Email,Phone,Zip,Type,Notes,Card Number,SSN,Solicitor,Pay Type
1,Marisol Okafor,marisol@example.org,413-555-0101,01101,Individual,Prefers a call before noon on weekdays.,4242424242424242,123-45-6789,Dana Whitlock,Check
2,Teodor Lindqvist,teodor@example.org,413-555-0102,01102,Individual,Met at the gala.,,,Dana Whitlock,Check
3,Sam & Pat Rivera,rivera@example.org,413-555-0103,01040,Individual,,,,Dana Whitlock,Check
4,Harbor Hardware,accounts@harbor.example,413-555-0104,01013,Organization,Sponsors the spring league every year.,,,Dana Whitlock,Cash
5,Ines Varga,ines@example.org,413-555-0105,01060,Individual,,,,Lee Abara,Crypto
`;

const profile = () => profileFiles([{ name: 'people.csv', table: table(PEOPLE) }]);
const column = (header, made = profile()) => made.files[0].columns.find((found) => found.header === header);

test('a profile holds no name, contact detail, note, or card number', () => {
    const text = JSON.stringify(profile()) + profileText(profile());

    for (const secret of ['Okafor', 'Marisol', 'Rivera', 'Harbor', 'example.org', '555-01', '01101', '4242', '123-45', 'gala', 'Whitlock', 'Abara']) {
        assert.ok(!text.includes(secret), `the profile holds "${secret}"`);
    }
});

test('a value is shown as its shape', () => {
    assert.equal(shape('Marisol Okafor'), 'Aa Aa');
    assert.equal(shape('marisol@example.org'), 'a@a.a');
    assert.equal(shape('(413) 555-0101'), '(999) 999-9999');
    assert.equal(shape('Zoë Ångström-Müller 3'), 'Aa Aa-Aa 9');
    assert.deepEqual(column('Name').shapes[0], { shape: 'Aa Aa', rows: 4 });
});

test('the words of a list are shown, when its header names a list and each word stands on several rows', () => {
    assert.deepEqual(column('Type').list, [{ value: 'Individual', rows: 4 }]);
    assert.deepEqual(column('Type').list_others, { values: 1, rows: 1 });
    assert.deepEqual(column('Pay Type').list, [{ value: 'Check', rows: 3 }]);
    // A column of a few names looks like a list. Its header does not name one, so its words are kept back.
    assert.equal(column('Solicitor').list, undefined);
    assert.equal(column('Name').list, undefined);
});

test('a column is shown when a person asks for it, and the profile says so', () => {
    const asked = profileFiles([{ name: 'people.csv', table: table(PEOPLE) }], { show: ['solicitor', 'Card Number'] });

    // A word on a row or two is about one person, so it is counted and held back even then.
    assert.deepEqual(column('Solicitor', asked).list.map((item) => item.value), ['Dana Whitlock']);
    assert.deepEqual(column('Solicitor', asked).list_others, { values: 1, rows: 1 });
    assert.equal(column('Solicitor', asked).shown_on_request, true);
    assert.ok(!profileText(asked).includes('Abara'));
    // Card details are never shown, even when asked for.
    assert.equal(column('Card Number', asked).list, undefined);
});

test('what a column holds is told from its header and its values', () => {
    assert.equal(column('Card Number').holds, 'payment');
    assert.equal(column('SSN').holds, 'government_id');
    assert.equal(column('Notes').holds, 'free_text');
    assert.equal(column('Email').holds, 'personal');
    assert.equal(column('Phone').holds, 'personal');
    assert.equal(column('Type').holds, null);
    assert.deepEqual(column('Notes').shapes, []);
    assert.deepEqual(column('Name').signals, { two_people: 1 });
});

test('a column of yes and no is shown whole, even under a header that names a contact detail', () => {
    const made = profileFiles([{ name: 'x.csv', table: table('ID,Email Opt Out,Sort Code,Amount\n1,Y,20-00-01,£5.00\n2,N,20-00-02,£6.00\n3,N,20-00-03,£7.50') }]);
    const [, optOut, sortCode, amount] = made.files[0].columns;

    assert.equal(optOut.holds, null);
    assert.deepEqual(optOut.list, [{ value: 'N', rows: 2 }, { value: 'Y', rows: 1 }]);
    assert.equal(sortCode.holds, 'payment');
    assert.deepEqual(amount.amounts, { sum_cents: '1850', negative: 0, zero: 0, unreadable: 0, currencies: { GBP: 3 } });

    // The amounts name their currency, so a first manifest takes it from them.
    const gifts = profileFiles([{ name: 'gifts.csv', table: table('Gift ID,Donor ID,Gift Date,Amount\n1,A,14/01/2024,£5.00\n2,A,15/01/2024,£6.00') }]);
    assert.deepEqual(draftManifest(gifts, {}).settings, { currency: 'GBP', date_order: 'dmy' });
});

test('a card number is found under a header that does not name it', () => {
    const made = profileFiles([{ name: 'x.csv', table: table('ID,Ref\n1,4242 4242 4242 4242\n2,5555555555554444') }]);

    assert.equal(made.files[0].columns[1].holds, 'payment');
});

test('amounts are totalled, and dates say which way round they are', () => {
    const made = profileFiles(Object.entries(example('crm-export').tables).map(([name, found]) => ({ name: `${name}.csv`, table: found })));
    const gifts = made.files.find((file) => file.name === 'gifts.csv');
    const amount = gifts.columns.find((found) => found.header === 'Amount');
    const date = gifts.columns.find((found) => found.header === 'Gift Date');

    assert.deepEqual(amount.amounts, { sum_cents: '756000', negative: 0, zero: 0, unreadable: 0, currencies: {} });
    assert.deepEqual(date.dates, { first_year: 2023, last_year: 2024, day_must_be_first: 1, month_must_be_first: 4, unreadable: 0 });
    assert.equal(gifts.likely[0].kind, 'gifts');
    // A donor's number on each gift is whole numbers that repeat. It is not money.
    assert.equal(gifts.columns.find((found) => found.header === 'Constituent ID').amounts, undefined);
    assert.equal(amount.suggests.gifts, 'amount');

    // A gift's donor is found among the constituents, and its fund among the funds.
    assert.deepEqual(
        made.links.map((link) => `${link.from.file}:${link.from.column} -> ${link.to.file}:${link.to.column} ${link.values_found}/${link.values}`),
        ['gifts.csv:Fund Code -> funds.csv:Fund Code 4/4', 'gifts.csv:Constituent ID -> constituents.csv:Constituent ID 7/8'],
    );
});

test('a first manifest is drafted from a profile, with what it cannot settle left open', () => {
    const tables = example('crm-export').tables;
    const made = profileFiles(Object.entries(tables).map(([name, found]) => ({ name: `${name}.csv`, table: found })));
    const draft = draftManifest(made, {});

    assert.deepEqual(draft.outputs.map((output) => [output.kind, output.from]), [['funds', 'funds'], ['constituents', 'constituents'], ['gifts', 'gifts']]);
    assert.equal(draft.outputs[2].fields.amount, 'Amount');
    assert.equal(draft.outputs[2].fields.constituent_legacy_id, 'Constituent ID');
    assert.equal(draft.inputs.gifts.amount, 'Amount');
    // Card columns are in no mapping, and the dates of this file disagree, so their order is asked.
    assert.ok(!JSON.stringify(draft.outputs).includes('Card'));
    assert.equal(draft.settings.date_order, undefined);
    assert.deepEqual(draft.decisions.map((decision) => [decision.id, decision.choice]), [['date-order', null]]);
});

test('a file with a row for each gift and its donor on every row is drafted as donors and gifts', () => {
    const made = profileFiles([
        {
            name: 'giving.csv',
            table: table(`
Donor ID,First Name,Last Name,Email,Gift ID,Amount,Gift Date
D1,Marisol,Okafor,marisol@example.org,G1,25.00,01/15/2024
D1,Marisol,Okafor,marisol@example.org,G2,25.00,02/15/2024
D2,Teodor,Lindqvist,teodor@example.org,G3,100.00,02/20/2024
`),
        },
    ]);
    const draft = draftManifest(made, {});

    // The donors are gathered by their ID, and a gift names its donor by that ID and needs no name.
    assert.deepEqual(draft.outputs.map((output) => [output.kind, output.distinct]), [['constituents', ['legacy_id']], ['gifts', undefined]]);
    assert.deepEqual(draft.outputs[1].fields, { constituent_legacy_id: 'Donor ID', legacy_gift_id: 'Gift ID', amount: 'Amount', gift_date: 'Gift Date' });
    assert.equal(draft.inputs.giving.amount, 'Amount');

    // A file of donors, each on one row, stays a file of donors, whatever it says of their giving.
    const donors = profileFiles([{ name: 'donors.csv', table: table('Donor ID,First Name,Last Name,Last Gift Amount,Last Gift Date\nD1,Marisol,Okafor,25.00,02/15/2024\nD2,Teodor,Lindqvist,100.00,02/20/2024\n') }]);

    assert.deepEqual(draftManifest(donors, {}).outputs.map((output) => output.kind), ['constituents']);
});

test('a draft takes the order of the dates from every column of dates, whatever its header', () => {
    const profile = profileFiles([
        {
            name: 'transactions.csv',
            table: table(`
Gift ID,Donor ID,Amount,Banked On
1,A,10.00,31/01/2024
2,B,20.00,28/02/2024
3,C,30.00,15/03/2024
`),
        },
    ]);
    const drafted = draftManifest(profile, {});

    // "Banked On" is not a header DonorOS knows, and its dates still settle which way round the file writes them.
    assert.equal(drafted.outputs[0].fields.gift_date, undefined);
    assert.equal(drafted.settings.date_order, 'dmy');
    assert.ok(!drafted.decisions.some((decision) => decision.id === 'date-order'));
});
