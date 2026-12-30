import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ManifestProblems, summaryText } from '../src/index.js';
import { giftsManifest, run, table } from './support.js';

const GIFTS = `
ID,Donor,Date,Amount
1,A,1/5/2024,10.00
2,B,1/6/2024,20.00
`;

test('a manifest with several faults is told all of them at once', () => {
    const manifest = giftsManifest({ amount: 'Amont', colour: 'Donor' }, { decisions: [{ id: 'a', question: 'Which?', options: [{ key: 'x', label: 'X' }], choice: 'y' }] });

    assert.throws(
        () => run(manifest, { gifts: table(GIFTS) }),
        (error) => {
            assert.ok(error instanceof ManifestProblems);
            assert.deepEqual(
                error.problems.map((problem) => problem.path),
                ['outputs[0].fields.amount', 'outputs[0].fields.colour', 'outputs', 'decisions[0].options', 'decisions[0].choice'],
            );

            return true;
        },
    );
});

test('a manifest must say which way round its dates are', () => {
    const manifest = giftsManifest();
    delete manifest.settings.date_order;

    assert.throws(() => run(manifest, { gifts: table(GIFTS) }), /settings\.date_order/);
});

test('a column of card or bank details cannot be read by a mapping', () => {
    const tables = { gifts: table('ID,Donor,Date,Amount,Card Number,Routing No\n1,A,1/5/2024,10.00,4242424242424242,021000021') };

    assert.throws(() => run(giftsManifest({ memo: 'Card Number' }), tables), /"Card Number" looks like card or bank details/);
    assert.throws(() => run(giftsManifest({ memo: 'Routing No' }), tables), /"Routing No" looks like card or bank details/);

    const { result, files } = run(giftsManifest(), tables);
    assert.deepEqual(result.inputs[0].columns.never_carried, ['Card Number', 'Routing No']);
    assert.deepEqual(result.holds, []);
    assert.ok(!files['ready/4-gifts-01.csv'].join().includes('4242'));
});

test('a row no output takes up and no rule leaves out holds the build back', () => {
    const manifest = giftsManifest({}, {});
    manifest.outputs[0].where = { col: 'Amount', amount: 'positive' };
    const { result } = run(manifest, { gifts: table(`${GIFTS}3,C,1/7/2024,0\n`) });

    assert.equal(result.inputs[0].unaccounted.rows, 1);
    assert.deepEqual(result.inputs[0].unaccounted.first_lines, [4]);
    assert.match(result.holds[0], /1 rows of gifts are neither written nor left out by a rule \(first at line 4\)/);
});

test('a column that is neither read nor listed as unused holds the build back', () => {
    const tables = { gifts: table('ID,Donor,Date,Amount,Solicitor\n1,A,1/5/2024,10.00,Sam') };

    assert.match(run(giftsManifest(), tables).result.holds[0], /1 columns of gifts are neither read nor listed as unused: "Solicitor"/);

    const manifest = giftsManifest();
    manifest.inputs.gifts.unused = { Solicitor: 'DonorOS keeps no solicitor on a gift.' };
    assert.deepEqual(run(manifest, tables).result.holds, []);
});

test('an open decision holds the build back', () => {
    const manifest = giftsManifest({}, { decisions: [{ id: 'order', question: 'Which?', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], choice: null }] });

    assert.deepEqual(run(manifest, { gifts: table(GIFTS) }).result.holds, ['1 decision is waiting for an answer: order.']);
});

test('amounts and dates are written in the one form DonorOS reads without a choice', () => {
    const tables = { gifts: table('ID,Donor,Date,Amount\n1,A,3/4/2024,"$1,250.5"\n2,B,15-Mar-2024,(40)\n3,B,2024-03-15T10:00:00Z,USD 12') };
    const manifest = giftsManifest({ refund_of_legacy_gift_id: { when: { col: 'ID', is: '2' }, then: { value: '1' } } });
    const { files, result } = run(manifest, tables);

    assert.deepEqual(files['ready/4-gifts-01.csv'].slice(1), ['A,1,1250.50,2024-03-04,', 'B,3,12.00,2024-03-15,', 'B,2,-40.00,2024-03-15,1']);
    assert.equal(result.money.net_cents, '122250');

    manifest.settings.date_order = 'dmy';
    assert.equal(run(manifest, tables).files['ready/4-gifts-01.csv'][1], 'A,1,1250.50,2024-04-03,');
});

test('a gift in another currency is set aside, and says which', () => {
    const tables = { gifts: table('ID,Donor,Date,Amount,Cur\n1,A,1/5/2024,EUR 10.00,\n2,A,1/5/2024,10.00,CAD\n3,A,1/5/2024,10.00,usd\n4,A,1/5/2024,10.00,CAD\n5,A,1/5/2024,10.00,CAD') };
    const { result } = run(giftsManifest({ currency: 'Cur' }), tables);
    const issue = result.kinds[0].outputs[0].issues[0];

    assert.equal(result.kinds[0].rows_written, 1);
    assert.equal(issue.code, 'currency.other');
    assert.equal(issue.rows, 4);
    // A value at fault is named only when several rows share it.
    assert.deepEqual(issue.values, [{ value: 'CAD', rows: 3 }]);
    assert.equal(issue.other_values, 1);
});

test('an amount with the sign of the organization\'s own currency is written without it', () => {
    const tables = { gifts: table('ID,Donor,Date,Amount\n1,A,1/5/2024,"£1,250.50"\n2,A,1/5/2024,€10.00') };
    const manifest = giftsManifest();
    manifest.settings.currency = 'GBP';
    const { result, files } = run(manifest, tables);

    assert.deepEqual(files['ready/4-gifts-01.csv'].slice(1), ['A,1,1250.50,2024-01-05']);
    assert.equal(result.kinds[0].outputs[0].issues[0].code, 'currency.other');
    assert.equal(result.inputs[0].money.total_cents, '126050');
    assert.equal(result.inputs[0].money.unexplained_cents, '0');
});

test('the parts of a split gift stay together, and a problem with one holds every part back', () => {
    const tables = {
        gifts: table(`
ID,Donor,Date,Amount,Fund
7,A,1/5/2024,60.00,General
8,B,1/6/2024,5.00,General
7,A,1/5/2024,40.00,Building
9,C,1/7/2024,30.00,General
9,C,1/7/2024,oops,Building
10,D,1/8/2024,10.00,General
10,E,1/8/2024,10.00,Building
`),
    };
    const { result, files } = run(giftsManifest({ fund: 'Fund' }), tables);
    const output = result.kinds[0].outputs[0];

    assert.deepEqual(files['ready/4-gifts-01.csv'].slice(1), ['B,8,5.00,2024-01-06,General', 'A,7,60.00,2024-01-05,General', 'A,7,40.00,2024-01-05,Building']);
    assert.deepEqual(
        Object.fromEntries(output.issues.map((issue) => [issue.code, issue.rows])),
        { 'gift.parts_disagree': 2, 'amount.unreadable': 1, 'gift.part_held': 1 },
    );
    assert.equal(result.money.gifts, 2);
    assert.equal(result.money.gift_rows, 3);
    assert.equal(result.inputs[0].money.unexplained_cents, '0');
    // The money behind each reason is given with it.
    assert.equal(output.issues.find((issue) => issue.code === 'gift.parts_disagree').cents, '2000');
});

test('a trial run says how many gifts are made of several rows, and when one names a fund twice', () => {
    const tables = {
        gifts: table(`
ID,Donor,Date,Amount,Fund
7,A,1/5/2024,60.00,General
7,A,1/5/2024,40.00,Building
8,B,1/6/2024,25.00,General
8,B,1/6/2024,25.00,general
9,C,1/7/2024,30.00,General
`),
    };
    const { result } = run(giftsManifest({ fund: 'Fund' }), tables);

    // Two rows alike in every way are written as one gift of twice the money, which is also what an entry keyed twice looks like.
    assert.deepEqual([result.money.split_gifts, result.money.split_rows, result.money.split_same_fund], [2, 4, 1]);
    assert.match(summaryText(result), /2 gifts on 4 rows\. 1 names the same fund on two rows, which is also what a gift entered twice looks like\./);
});

test('what a mapping takes to be so is listed until a decision covers it', () => {
    const tables = {
        gifts: table(`
ID,Donor,Date,Amount,Type,Paid,Reverses
1,A,1/5/2024,10.00,Gift,CHQ,
2,B,1/6/2024,20.00,Pledge,,
3,A,1/7/2024,-10.00,Gift,CHQ,1
`),
    };
    const manifest = giftsManifest(
        { payment_method: { map: 'Paid', to: { CHQ: 'check' } }, acknowledged: { value: 'yes' } },
        { inputs: { gifts: { file: 'gifts.csv', amount: 'Amount', leave_out: [{ when: { col: 'Type', is: 'Pledge' }, reason: 'A pledge is not a gift.' }], unused: { Type: 'Read by a rule only.' } } } },
    );
    manifest.outputs[0].where = { col: 'Reverses', blank: true };
    manifest.outputs.push({ kind: 'gifts', from: 'gifts', where: { col: 'Reverses', blank: false }, fields: { legacy_gift_id: 'ID', constituent_legacy_id: 'Donor', amount: 'Amount', gift_date: 'Date', refund_of_legacy_gift_id: 'Reverses' } });

    const open = run(manifest, tables).result;

    assert.deepEqual(
        open.assumptions.map((assumption) => assumption.path),
        ['inputs.gifts.leave_out[0]', 'outputs[0].fields.payment_method', 'outputs[0].fields.acknowledged', 'outputs[1].fields.refund_of_legacy_gift_id'],
    );
    assert.ok(open.assumptions.every((assumption) => assumption.decisions.length === 0));
    assert.match(summaryText(open), /no decision records that anyone was asked:\n  - Leaves rows of gifts out: A pledge is not a gift\. \(inputs\.gifts\.leave_out\[0\]\)/);
    // It is shown to the person who approves, and does not hold a build back: a person writing their own mapping has decided.
    assert.deepEqual(open.holds, []);

    const options = [{ key: 'yes', label: 'Yes.' }, { key: 'no', label: 'No.' }];
    manifest.decisions = [
        { id: 'pledges', question: 'Leave pledges out?', options, choice: 'yes', covers: ['inputs.gifts'] },
        { id: 'gifts', question: 'Is CHQ a check, and were these thanked?', options, choice: 'yes', covers: ['outputs[0]'] },
        { id: 'refunds', question: 'Is a negative amount a refund?', options, choice: 'yes', covers: ['outputs[1].fields.refund_of_legacy_gift_id'] },
    ];

    const settled = run(manifest, tables).result;

    assert.deepEqual(settled.assumptions.map((assumption) => assumption.decisions), [['pledges'], ['gifts'], ['gifts'], ['refunds']]);
    assert.doesNotMatch(summaryText(settled), /no decision records/);

    manifest.decisions[0].covers = 'inputs.gifts';
    assert.throws(() => run(manifest, tables), /decisions\[0\]\.covers/);
});

test('a gift is split across at most as many rows as DonorOS takes', () => {
    const rows = Array.from({ length: 51 }, (_, index) => `1,A,1/5/2024,1.00,Fund ${index}`).join('\n');
    const { result } = run(giftsManifest({ fund: 'Fund' }), { gifts: table(`ID,Donor,Date,Amount,Fund\n${rows}`) });

    assert.equal(result.kinds[0].rows_written, 0);
    assert.equal(result.kinds[0].outputs[0].issues[0].code, 'gift.too_many_parts');
});

test('a refund is written after every gift, and only when its gift is written', () => {
    const tables = {
        gifts: table(`
ID,Donor,Date,Amount,Refunds
R1,,2/1/2024,-10.00,1
1,A,1/5/2024,10.00,
R2,,2/1/2024,-5.00,404
R3,,2/1/2024,-5.00,
R4,,2/1/2024,-5.00,R4
1,,2/2/2024,-1.00,1
3,A,1/5/2024,7.00,2
`),
    };
    const { result, files } = run(giftsManifest({ refund_of_legacy_gift_id: 'Refunds' }), tables);

    assert.deepEqual(files['ready/4-gifts-01.csv'].slice(1), ['A,1,10.00,2024-01-05,', ',R1,-10.00,2024-02-01,1']);
    assert.deepEqual(
        result.kinds[0].outputs[0].issues.map((issue) => issue.code).sort(),
        ['refund.gift_not_written', 'refund.names_no_gift', 'refund.not_negative', 'refund.same_id'],
    );
    assert.equal(result.kinds[0].outputs[0].set_aside, 5);
});

test('a row that names a record no file holds is set aside, unless that kind is said to be on file', () => {
    const manifest = {
        kit: 1,
        settings: { currency: 'USD', date_order: 'mdy' },
        inputs: { people: { file: 'people.csv' }, gifts: { file: 'gifts.csv', amount: 'Amount' }, notes: { file: 'notes.csv' } },
        outputs: [
            { kind: 'constituents', from: 'people', fields: { legacy_id: 'ID', full_name: 'Name' } },
            { kind: 'gifts', from: 'gifts', fields: { legacy_gift_id: 'ID', constituent_legacy_id: 'Donor', amount: 'Amount', gift_date: 'Date', soft_credit_legacy_id: 'Credit' } },
            { kind: 'notes', from: 'notes', fields: { legacy_id: 'ID', constituent_legacy_id: 'About', occurred_on: 'Date', body: 'Text' } },
        ],
    };
    const tables = {
        people: table('ID,Name\nA,Ada Example\nA,Ada Again\nB,'),
        gifts: table('ID,Donor,Date,Amount,Credit\n1,A,1/5/2024,10.00,\n2,B,1/5/2024,10.00,\n3,A,1/5/2024,10.00,Z'),
        notes: table('ID,About,Date,Text\nN1,A,1/5/2024,Called.\nN2,Q,1/5/2024,Called.\nN3,A,1/5/2099,Will call.'),
    };
    const { result } = run(manifest, tables);
    const codes = (kind) => result.kinds.find((found) => found.kind === kind).outputs[0].issues.map((issue) => issue.code);

    assert.deepEqual(codes('constituents'), ['id.repeated', 'name.missing']);
    assert.deepEqual(codes('gifts'), ['gift.donor_not_written', 'soft_credit.constituent_not_written']);
    assert.deepEqual(codes('notes'), ['note.constituent_not_written', 'occurred_on.future']);

    manifest.settings.on_file = { constituents: true };
    assert.equal(run(manifest, tables).result.kinds.find((found) => found.kind === 'gifts').rows_written, 3);
});

test('a gift that names a campaign two campaigns go by is set aside', () => {
    const manifest = giftsManifest({ campaign: 'Appeal' });
    manifest.settings.on_file = { constituents: true };
    manifest.inputs.campaigns = { file: 'campaigns.csv' };
    manifest.outputs.unshift({ kind: 'campaigns', from: 'campaigns', fields: { legacy_id: 'ID', name: 'Name' } });
    const { result } = run(manifest, {
        campaigns: table('ID,Name\nC1,Gala\nC2,gala\nC3,Spring'),
        gifts: table('ID,Donor,Date,Amount,Appeal\n1,A,1/5/2024,10.00,Gala\n2,A,1/5/2024,10.00,Spring\n3,A,1/5/2024,10.00,Autumn'),
    });

    assert.deepEqual(result.kinds.find((kind) => kind.kind === 'gifts').outputs[0].issues.map((issue) => issue.code), ['gift.campaign_name_shared', 'gift.campaign_not_written']);
});

test('a file is never larger than DonorOS takes, and a split gift is never cut in two', () => {
    const tables = { gifts: table('ID,Donor,Date,Amount\n1,A,1/5/2024,1\n2,A,1/5/2024,1\n3,A,1/5/2024,1\n3,A,1/5/2024,1\n4,A,1/5/2024,1\nR,,1/9/2024,-1') };
    const manifest = giftsManifest({ refund_of_legacy_gift_id: { when: { col: 'ID', is: 'R' }, then: { value: '1' } } });
    const { result, files } = run(manifest, tables, { maxRows: 3 });

    assert.deepEqual(result.kinds[0].files.map((file) => [file.name, file.rows]), [['ready/4-gifts-01.csv', 2], ['ready/4-gifts-02.csv', 3], ['ready/4-gifts-03.csv', 1]]);
    assert.deepEqual(files['ready/4-gifts-02.csv'].slice(1).map((line) => line.split(',')[1]), ['3', '3', '4']);
    assert.equal(files['ready/4-gifts-03.csv'][0], files['ready/4-gifts-01.csv'][0]);
    assert.match(result.kinds[0].files[0].sha256, /^[0-9a-f]{64}$/);
});

test('an ID made from a row is the same however the row is written, and numbered when two rows are alike', () => {
    const tables = { gifts: table('Donor,Date,Amount\nAda  Example,1/5/2024,10.00\nADA EXAMPLE,1/5/2024,10.00\nBo Sample,1/5/2024,10.00\n,,') };
    const manifest = giftsManifest({ legacy_gift_id: { id: ['Donor', 'Date', 'Amount'], prefix: 'G-', same: 'numbered' }, constituent_legacy_id: { id: ['Donor'], prefix: 'C-' } });
    const lines = run(manifest, tables).files['ready/4-gifts-01.csv'].slice(1).map((line) => line.split(','));

    assert.equal(lines[0][0], lines[1][0]);
    assert.notEqual(lines[0][0], lines[2][0]);
    assert.match(lines[0][1], /^G-[0-9a-f]{16}$/);
    assert.equal(lines[1][1], `${lines[0][1]}-2`);
});

test('two codes that differ only in their punctuation are two codes, as they are to DonorOS', () => {
    const tables = {
        gifts: table(`
ID,Donor,Date,Amount,Appeal,Appeal Name,How
1,A,1/5/2024,"1,250.00",SPRING_APPEAL,Spring Appeal,C_K
2,A,1/5/2024,"125,000",SPRINGAPPEAL,Spring  appeal,CK
3,A,1/6/2024,10.00,spring_appeal,Spring Appeal,C_K
`),
    };
    const manifest = giftsManifest(
        { campaign_legacy_id: 'Appeal', payment_method: { map: 'How', to: { C_K: 'check', CK: 'cash' } }, memo: { when: { col: 'Appeal', is: 'spring_appeal' }, then: { value: 'underscored' } } },
        { settings: { currency: 'USD', date_order: 'mdy', on_file: { constituents: true, funds: true } } },
    );
    manifest.inputs.gifts.unused = { 'Appeal Name': 'Read by the campaigns.' };
    manifest.outputs.unshift({ kind: 'campaigns', from: 'gifts', distinct: ['legacy_id'], fields: { legacy_id: 'Appeal', name: 'Appeal Name' } });
    const { result, files } = run(manifest, tables);

    // An ID names a record exactly, so each of the three is a campaign, and each gift finds its own.
    assert.deepEqual(files['ready/2-campaigns-01.csv'].slice(1).map((line) => line.split(',')[0]), ['SPRING_APPEAL', 'SPRINGAPPEAL', 'spring_appeal']);
    assert.equal(result.kinds.find((kind) => kind.kind === 'gifts').rows_written, 3);

    // A word of the file is compared without its case, and with its punctuation.
    const gifts = files['ready/4-gifts-01.csv'];
    const at = (field) => gifts[0].split(',').indexOf(field);
    assert.deepEqual(gifts.slice(1).map((line) => line.split(',')[at('payment_method')]), ['check', 'cash', 'check']);
    assert.deepEqual(gifts.slice(1).map((line) => line.split(',')[at('memo')]), ['underscored', '', 'underscored']);

    // Gathered by name, "Spring Appeal" and "Spring  appeal" are one campaign, as DonorOS compares names.
    manifest.outputs[0] = { kind: 'campaigns', from: 'gifts', distinct: ['name'], fields: { name: 'Appeal Name' } };
    manifest.outputs[1].fields.campaign_legacy_id = { value: '' };
    manifest.inputs.gifts.unused.Appeal = 'Not read here.';
    delete manifest.outputs[1].fields.memo;
    assert.equal(run(manifest, tables).files['ready/2-campaigns-01.csv'].length, 2);

    // An ID made from a row tells 1,250.00 from 125,000.
    const made = run(giftsManifest({ legacy_gift_id: { id: ['Donor', 'Amount'], prefix: 'G-' } }, { inputs: { gifts: { file: 'gifts.csv', amount: 'Amount', unused: { ID: '', Appeal: '', 'Appeal Name': '', How: '' } } } }), tables);
    const ids = made.files['ready/4-gifts-01.csv'].slice(1).map((line) => line.split(',')[1]);
    assert.notEqual(ids[0], ids[1]);
});

test('a value is looked up in another file, and a row that matches two is not guessed at', () => {
    const manifest = giftsManifest({ constituent_legacy_id: { lookup: { in: 'people', where: { Name: 'Donor' }, take: 'ID', missing: 'fail' } } });
    manifest.inputs.people = { file: 'people.csv', unused: { ID: 'Read by the gifts.', Name: 'Read by the gifts.' } };
    const { result, files } = run(manifest, {
        people: table('ID,Name\nP1,Ada Example\nP2,Bo Sample\nP3,bo sample'),
        gifts: table('ID,Donor,Date,Amount\n1,ada example,1/5/2024,10.00\n2,Bo Sample,1/5/2024,10.00\n3,Cy Nobody,1/5/2024,10.00'),
    });

    assert.deepEqual(files['ready/4-gifts-01.csv'].slice(1), ['P1,1,10.00,2024-01-05']);
    assert.deepEqual(result.kinds[0].outputs[0].issues.map((issue) => issue.code).sort(), ['lookup.missing', 'lookup.several']);
});

test('a value not in a map sets its row aside, unless the map says what becomes of it', () => {
    const tables = { gifts: table('ID,Donor,Date,Amount,How\n1,A,1/5/2024,10.00,Plate\n2,A,1/5/2024,10.00,Envelope\n3,A,1/5/2024,10.00,') };
    const how = (otherwise) => giftsManifest({ payment_method: { map: 'How', to: { plate: 'cash' }, ...(otherwise ? { else: otherwise } : {}) } });

    assert.deepEqual(run(how(), tables).result.kinds[0].outputs[0].issues.map((issue) => issue.code), ['map.unlisted']);
    assert.deepEqual(run(how('keep'), tables).result.kinds[0].outputs[0].issues.map((issue) => issue.code), ['payment_method.unknown']);
    assert.equal(run(how({ value: 'other' }), tables).result.kinds[0].rows_written, 3);

    const blanked = run(how('blank'), tables).result;
    assert.equal(blanked.kinds[0].rows_written, 3);
    assert.deepEqual(blanked.blanked, [{ what: '"How" that the mapping\'s list does not hold, in gifts', values: 1 }]);
});

test('money that a row no longer carries is counted as changed by the mapping', () => {
    const tables = { gifts: table('ID,Donor,Date,Amount,Fee\n1,A,1/5/2024,100.00,3.00') };
    const manifest = giftsManifest({ amount: 'Fee' });
    const money = run(manifest, tables).result.inputs[0].money;

    assert.equal(money.total_cents, '10000');
    assert.equal(money.written_cents, '300');
    assert.equal(money.changed_by_mapping_cents, '9700');
    assert.equal(money.unexplained_cents, '0');
});

test('a person who names their organization is written after it, and one that is not written is counted', () => {
    const tables = {
        people: table(`
ID,First,Last,Organization,Works At,Role,Household,In Household
1,Ada,Okafor,,Harbor Bakery,Board,H1,Head
2,,,Harbor Bakery,,,,
3,Ben,Okafor,,,,H1,Wife
4,Cy,Lind,Nowhere Ltd,,,,
5,Di,Marsh,,Harbor Bakery,Janitor,,
6,Ed,Marsh,,,,H2,Lodger
`),
    };
    const manifest = {
        kit: 1,
        settings: { currency: 'USD', date_order: 'mdy' },
        inputs: { people: { file: 'people.csv' } },
        outputs: [
            {
                kind: 'constituents',
                from: 'people',
                fields: { legacy_id: 'ID', first_name: 'First', last_name: 'Last', organization_name: 'Organization', affiliation: 'Works At', affiliation_role: 'Role', household_key: 'Household', household_role: 'In Household' },
            },
        ],
    };
    const { result, files } = run(manifest, tables);
    const output = result.kinds[0].outputs[0];

    // The organization and the people who name none come first. A role is written in DonorOS's own word.
    assert.deepEqual(files['ready/3-constituents-01.csv'].slice(1), [
        '2,,,Harbor Bakery,,,,',
        '3,Ben,Okafor,,H1,spouse,,',
        '1,Ada,Okafor,,H1,primary,Harbor Bakery,board_member',
        '4,Cy,Lind,Nowhere Ltd,,,,',
    ]);
    assert.deepEqual(result.affiliations, { named: 2, not_found: 1 });
    assert.match(summaryText(result), /2 people name the organization they belong to, and are written after every other constituent.* 1 of them names one that is not among the constituents written/);
    // A word DonorOS would refuse is caught here first.
    assert.deepEqual(Object.fromEntries(output.issues.map((issue) => [issue.code, issue.rows])), { 'affiliation_role.unknown': 1, 'household_role.unknown': 1 });
});

test('a rule that decides whether someone may be contacted, or who they are in a household, is a thing to ask about', () => {
    const tables = { people: table(`
ID,First,Last,Partner,Opt Out,Notes
1,Ada,Okafor,Ben,Y,
2,Cy,Lind,,,post only
`) };
    const person = { legacy_id: 'ID', first_name: 'First', last_name: 'Last' };
    const manifest = (/** @type {any[]} */ decisions) => ({
        kit: 1,
        settings: { currency: 'USD', date_order: 'mdy' },
        inputs: { people: { file: 'people.csv', unused: { Partner: 'Not brought over in this test.' } } },
        define: { noted: { when: { col: 'Notes', blank: false }, then: { value: 'yes' }, else: 'Opt Out' } },
        outputs: [
            {
                kind: 'constituents',
                from: 'people',
                fields: {
                    ...person,
                    household_key: 'ID',
                    household_role: { when: { col: 'Partner', blank: false }, then: { value: 'primary' } },
                    do_not_email: { ref: 'noted' },
                    do_not_mail: 'Opt Out',
                },
            },
        ],
        decisions,
    });

    const first = run(manifest([]), tables).result;
    const unasked = first.assumptions;

    // A trial run counts what the written rows say, so that a person can see that a rule marked whom it was meant to.
    assert.match(summaryText(first), /Role in the household: "primary" on 1, blank on 1\.\n {2}Do not email: "yes" on 2\.\n {2}Do not mail: "yes" on 1, blank on 1\./);

    // A column read as it stands is the file's own word, and is not listed.
    assert.deepEqual(unasked.map((/** @type {any} */ taken) => taken.path), ['outputs[0].fields.household_role', 'outputs[0].fields.do_not_email']);
    assert.match(unasked[0].says, /Decides "Role in the household" for records of .* by a rule of the mapping/);
    assert.ok(unasked.every((/** @type {any} */ taken) => taken.decisions.length === 0));

    const asked = run(
        manifest([{ id: 'post-only', question: 'Are the people with a note not to be emailed?', options: [{ key: 'yes', label: 'Yes.' }, { key: 'no', label: 'No.' }], choice: 'yes', why: 'They asked for post only.', covers: ['outputs[0].fields'] }]),
        tables,
    ).result.assumptions;

    assert.ok(asked.every((/** @type {any} */ taken) => taken.decisions.includes('post-only')));
});
