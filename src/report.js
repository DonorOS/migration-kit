/**
 * What the kit says in words: a profile for whoever writes the mapping, a
 * summary of a trial run, the decisions as a list to answer, and the
 * reconciliation report for whoever signs off the migration.
 *
 * None of these holds a donor's name, contact detail, or any row of a
 * file. They hold counts, totals, column headers, and the words of lists
 * such as fund names.
 */

import { formatMoney } from './values.js';

/** @typedef {{ manifest: any, manifestSha256?: string, approval?: any, files?: { name: string, file: string, sha256: string }[], preparedOn?: string, kitVersion?: string, draft?: boolean }} ReportContext */

const number = (/** @type {number} */ value) => value.toLocaleString('en-US');

/** A count with its noun: "1 row", "2 rows". */
const count = (/** @type {number} */ value, /** @type {string} */ one, /** @type {string} */ many = `${one}s`) => `${number(value)} ${value === 1 ? one : many}`;

const percent = (/** @type {number} */ part, /** @type {number} */ whole) => (whole === 0 ? '0%' : `${Math.round((part / whole) * 100)}%`);

/**
 * @param {string[]} headers
 * @param {(string | number)[][]} rows
 * @returns {string}
 */
function table(headers, rows) {
    const cell = (/** @type {string | number} */ value) => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');

    return [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`, ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`)].join('\n');
}

/**
 * A profile, for a person or an AI to read.
 *
 * @param {import('./profile.js').Profile} profile
 * @returns {string}
 */
export function profileText(profile) {
    const lines = [
        '# Profile of the files',
        '',
        `What each file looks like, without what is in it. A value is shown as its shape: \`A\` for capital letters, \`a\` for small letters, \`9\` for a digit. The words of a list are shown when a word stands on at least ${profile.shown_from} rows and the column holds nothing personal. Fields are those of DonorOS ${profile.donoros_version}.`,
    ];

    for (const file of profile.files) {
        const likely = file.likely.map((candidate) => `${candidate.kind} (${candidate.matched} columns${candidate.complete ? '' : ', no header for a field it needs'})`).join(', ');
        lines.push('', `## ${file.name}`, '', `${number(file.rows)} rows, ${file.columns.length} columns. Its headers suggest: ${likely || 'no kind of record DonorOS imports'}.`, '');

        lines.push(
            table(
                ['Column', 'Filled', 'Different values', 'Looks like', 'Shapes', 'DonorOS field'],
                file.columns.map((column) => [
                    column.header,
                    column.filled === file.rows || column.filled === 0 ? percent(column.filled, file.rows) : `${number(column.filled)} of ${number(file.rows)}`,
                    column.unique ? 'each row its own' : `${number(column.distinct)}${column.distinct_more ? '+' : ''}${!column.distinct_more && column.filled > column.distinct && column.distinct / column.filled >= 0.9 ? ` on ${number(column.filled)} rows: nearly each its own` : ''}`,
                    looksLike(column),
                    column.shapes
                        .slice(0, 3)
                        .map((shaped) => `\`${shaped.shape}\` ×${number(shaped.rows)}`)
                        .join(', ') + (column.shapes.length > 0 && (column.more_shapes > 0 || column.shapes.length > 3) ? ', …' : ''),
                    // A header suggests a field for every kind of record. Only the kinds this file looks like are worth a reader's time.
                    Object.entries(column.suggests)
                        .filter(([kind]) => file.likely.some((likely) => likely.kind === kind))
                        .map(([kind, field]) => `${kind}: ${field}`)
                        .join('; '),
                ]),
            ),
        );

        for (const column of file.columns) {
            const notes = columnNotes(column, file.rows, profile.shown_from);

            if (notes.length > 0) {
                lines.push('', `**${column.header}**`, '', ...notes.map((note) => `- ${note}`));
            }
        }
    }

    if (profile.links.length > 0) {
        lines.push('', '## Columns that refer to another file', '');
        lines.push(
            table(
                ['Column', 'Refers to', 'Values found there'],
                profile.links.map((link) => [
                    `${link.from.file}: ${link.from.column}`,
                    `${link.to.file}: ${link.to.column}`,
                    `${number(link.values_found)} of ${number(link.values)} (${percent(link.values_found, link.values)})`,
                ]),
            ),
        );
    }

    return `${lines.join('\n')}\n`;
}

/**
 * @param {import('./profile.js').ColumnProfile} column
 * @returns {string}
 */
function looksLike(column) {
    if (column.holds === 'payment') {
        return 'card or bank details: never carried';
    }

    if (column.holds === 'government_id') {
        return 'a government ID: never carried';
    }

    if (column.amounts) {
        return 'amounts';
    }

    if (column.dates) {
        return 'dates';
    }

    if (column.holds === 'free_text') {
        return 'free text';
    }

    if (column.holds === 'personal') {
        return 'personal details';
    }

    return column.filled > 0 && column.reads_as.yes_no === column.filled && column.reads_as.whole_number < column.filled ? 'yes or no' : column.list?.length ? 'a list' : '';
}

/**
 * @param {import('./profile.js').ColumnProfile} column
 * @param {number} rows
 * @param {number} shownFrom A word is shown when it stands on at least this many rows.
 * @returns {string[]}
 */
function columnNotes(column, rows, shownFrom) {
    const notes = [];

    if (column.amounts) {
        notes.push(
            `Total ${formatMoney(BigInt(column.amounts.sum_cents), '').trim()} over ${number(column.filled)} amounts: ${number(column.amounts.negative)} negative, ${number(column.amounts.zero)} zero, ${number(column.amounts.unreadable)} that cannot be read as an amount.${Object.entries(column.amounts.currencies ?? {})
                .map(([code, rows]) => ` ${number(rows)} are written as ${code}.`)
                .join('')}`,
        );
    }

    if (column.dates) {
        const order =
            column.dates.day_must_be_first > 0 && column.dates.month_must_be_first > 0
                ? `The dates disagree on their order: ${number(column.dates.day_must_be_first)} can only have the day first, ${number(column.dates.month_must_be_first)} only the month.`
                : column.dates.day_must_be_first > 0
                  ? `The day comes first (${number(column.dates.day_must_be_first)} dates settle it).`
                  : column.dates.month_must_be_first > 0
                    ? `The month comes first (${number(column.dates.month_must_be_first)} dates settle it).`
                    : 'Nothing here settles whether the day or the month comes first.';
        notes.push(`Dates from ${column.dates.first_year} to ${column.dates.last_year}. ${order} ${number(column.dates.unreadable)} cannot be read as a date.`);
    }

    if (column.list) {
        const others = column.list_others && column.list_others.values > 0 ? `, and ${number(column.list_others.values)} other values on ${number(column.list_others.rows)} rows` : '';
        notes.push(
            column.list.length === 0
                ? `Asked for, and no word of it stands on at least ${shownFrom} rows: ${number(column.list_others?.values ?? 0)} values on ${number(column.list_others?.rows ?? 0)} rows are held back.`
                : `${column.shown_on_request ? 'Shown because it was asked for: ' : ''}${column.list.map((item) => `"${item.value}" ×${number(item.rows)}`).join(', ')}${others}.`,
        );
    }

    if (column.signals.two_people) {
        notes.push(`${number(column.signals.two_people)} of ${number(rows)} rows hold " and " or " & ", as a couple in one record would.`);
    }

    if (column.signals.household_word) {
        notes.push(`${number(column.signals.household_word)} rows hold the word "household" or "family".`);
    }

    if (column.signals.several_values) {
        notes.push(`${number(column.signals.several_values)} rows seem to hold several values in one cell.`);
    }

    return notes;
}

/**
 * The decisions of a manifest, as a list for a person to answer.
 *
 * @param {any} manifest
 * @returns {string}
 */
export function decisionsText(manifest) {
    const decisions = manifest.decisions ?? [];
    const lines = ['# Decisions', '', 'Each of these is a choice the mapping depends on. Nothing is written until every one is answered and a person has approved the whole.'];

    lines.push(
        '',
        `The mapping reads every amount as ${manifest.settings?.currency ?? 'USD'}${manifest.settings?.date_order ? `, and every date with the ${manifest.settings.date_order === 'dmy' ? 'day' : 'month'} first` : ''}.`,
    );

    if (decisions.length === 0) {
        lines.push('', 'The manifest records no decisions.');
    }

    decisions.forEach((/** @type {any} */ decision, /** @type {number} */ index) => {
        lines.push('', `## ${index + 1}. ${decision.question}`, '');

        if (decision.evidence) {
            lines.push(`What the files show: ${decision.evidence}`, '');
        }

        for (const option of decision.options ?? []) {
            lines.push(`- [${decision.choice === option.key ? 'x' : ' '}] **${option.key}**: ${option.label}`);
        }

        lines.push('', decision.choice == null ? '_Not answered yet._' : `_Answered: ${decision.choice}.${decision.why ? ` ${decision.why}` : ''}_`);
    });

    return `${lines.join('\n')}\n`;
}

/**
 * What a trial run found, in a few lines.
 *
 * @param {any} result
 * @returns {string}
 */
export function summaryText(result) {
    const lines = [];
    const currency = result.settings.currency;

    for (const input of result.inputs) {
        lines.push(`${input.name}: ${count(input.rows, 'row')} read, ${number(input.taken_up)} taken up, ${number(input.left_out.reduce((/** @type {number} */ rows, /** @type {any} */ rule) => rows + rule.rows, 0))} left out by a rule, ${number(input.unaccounted.rows)} unaccounted for.`);

        for (const rule of input.left_out) {
            lines.push(`  left out, ${count(rule.rows, 'row')}${rule.cents === undefined ? '' : ` (${formatMoney(BigInt(rule.cents), currency)})`}: ${rule.reason}`);
        }

        if (input.money) {
            const m = input.money;
            const cash = (/** @type {string} */ cents) => formatMoney(BigInt(cents), currency);
            const parts = [`${cash(m.written_cents)} written`, `${cash(m.set_aside_cents)} set aside`, `${cash(m.left_out_cents)} left out`];

            if (m.not_gifts_cents !== '0') {
                parts.push(`${cash(m.not_gifts_cents)} on rows that are not gifts`);
            }

            if (m.changed_by_mapping_cents !== '0') {
                parts.push(`${cash(m.changed_by_mapping_cents)} changed by the mapping`);
            }

            lines.push(`  its amounts come to ${cash(m.total_cents)}: ${parts.join(', ')}. ${m.unexplained_cents === '0' ? 'The money ties: nothing is unexplained.' : `The money does not tie: ${cash(m.unexplained_cents)} is in no total.`}`);
        }
    }

    for (const kind of result.kinds) {
        lines.push('', `${kind.kind}: ${count(kind.rows_written, 'row')} to write in ${count(kind.files.length, 'file')}.`);

        for (const field of kind.said ?? []) {
            lines.push(`  ${field.label}: ${field.values.map((/** @type {any} */ item) => `${item.value === '' ? 'blank' : `"${item.value}"`} on ${number(item.rows)}`).join(', ')}.`);
        }

        for (const output of kind.outputs) {
            const merged = output.merged > 0 ? `, ${number(output.merged)} merged into a row already written${output.merged_differing > 0 ? ` (${number(output.merged_differing)} of them differ from the row kept, in ${output.differing_in.join(', ')}: the first row's is the one written)` : ''}` : '';
            lines.push(`  ${output.name}: ${number(output.rows_written)} written, ${number(output.set_aside)} set aside${merged}.`);

            for (const issue of output.issues) {
                const values = issue.values.map((/** @type {any} */ item) => `"${item.value}" ×${number(item.rows)}`).join(', ');
                const others = issue.other_values > 0 ? `${values ? ', and ' : ''}${count(issue.other_values, 'other value')}` : '';
                lines.push(`    ${count(issue.rows, 'row')}${issue.cents === undefined ? '' : `, ${formatMoney(BigInt(issue.cents), currency)}`} [${issue.code}]: ${issue.message}${values || others ? ` (${values}${others})` : ''}`);
            }
        }
    }

    if (result.money) {
        const money = result.money;
        lines.push(
            '',
            `Money to be written: ${count(money.gifts, 'gift')} on ${count(money.gift_rows, 'row')}, ${formatMoney(BigInt(money.gift_cents), currency)}; ${count(money.refund_rows, 'refund')}, ${formatMoney(BigInt(money.refund_cents), currency)}; net ${formatMoney(BigInt(money.net_cents), currency)}.`,
            `Set aside: ${count(money.set_aside_rows, 'row')}, ${formatMoney(BigInt(money.set_aside_cents), currency)}.`,
        );

        if (money.split_gifts > 0) {
            lines.push(
                `Rows that share a gift's ID are written as one gift, a part for each fund: ${count(money.split_gifts, 'gift')} on ${count(money.split_rows, 'row')}. ${
                    money.split_same_fund === 0 ? 'None names the same fund on two rows.' : `${count(money.split_same_fund, 'names', 'name')} the same fund on two rows, which is also what a gift entered twice looks like.`
                }`,
            );
        }
    }

    if (result.affiliations) {
        const { named, not_found: notFound } = result.affiliations;

        lines.push(
            `${count(named, 'person names', 'people name')} the organization they belong to, and ${named === 1 ? 'is' : 'are'} written after every other constituent, so that the organization comes first.${
                notFound === 0 ? '' : ` ${count(notFound, 'of them names', 'of them name')} one that is not among the constituents written: DonorOS brings such a person in without it, and says so.`
            }`,
        );
    }

    for (const blank of result.blanked) {
        lines.push(`Left blank on purpose, so that the rest of the row could come over: ${count(blank.values, 'value')} of ${blank.what}.`);
    }

    const unasked = (result.assumptions ?? []).filter((/** @type {any} */ assumption) => assumption.decisions.length === 0);

    if (unasked.length > 0) {
        lines.push('', 'The mapping takes these to be so, and no decision records that anyone was asked:', ...unasked.map((/** @type {any} */ assumption) => `  - ${assumption.says} (${assumption.path})`));
    }

    lines.push('', result.holds.length === 0 ? 'Nothing holds the build back.' : 'Before the files can be written:', ...result.holds.map((/** @type {string} */ hold) => `  - ${hold}`));

    return `${lines.join('\n')}\n`;
}

/**
 * The reconciliation report, as Markdown.
 *
 * @param {any} result
 * @param {ReportContext} context
 * @returns {string}
 */
export function reportText(result, context) {
    const currency = result.settings.currency;
    const cash = (/** @type {string} */ cents) => formatMoney(BigInt(cents), currency);
    const source = context.manifest.source?.name ?? 'another system';
    const sha = (/** @type {string | undefined} */ value) => (value ? `\`${value.slice(0, 16)}\`` : '');
    const files = new Map((context.files ?? []).map((file) => [file.name, file]));
    const lines = [
        `# Migration reconciliation${context.draft ? ' (trial run, not approved)' : ''}`,
        '',
        `From: ${source}. To: DonorOS, in the format of release ${result.donoros_version}. Prepared ${context.preparedOn ?? result.settings.today} with the DonorOS Migration Kit${context.kitVersion ? ` ${context.kitVersion}` : ''}.`,
        '',
        result.holds.length === 0
            ? '**Every row that was read is in a file to import, set aside with its reason, or left out by a rule stated below.**'
            : `**This report is not complete.** ${result.holds.join(' ')}`,
        '',
        '## 1. What was read',
        '',
        table(
            ['File', 'Fingerprint', 'Rows read', 'Taken up', 'Left out by a rule', 'Unaccounted for'],
            result.inputs.map((/** @type {any} */ input) => [
                input.file,
                sha(files.get(input.name)?.sha256),
                number(input.rows),
                number(input.taken_up),
                number(input.left_out.reduce((/** @type {number} */ rows, /** @type {any} */ rule) => rows + rule.rows, 0)),
                number(input.unaccounted.rows),
            ]),
        ),
    ];

    const leftOut = result.inputs.flatMap((/** @type {any} */ input) => input.left_out.filter((/** @type {any} */ rule) => rule.rows > 0).map((/** @type {any} */ rule) => [input.name, rule.reason, number(rule.rows), rule.cents === undefined ? '' : cash(rule.cents)]));

    lines.push('', '## 2. Left out by a rule', '', leftOut.length === 0 ? 'No row was left out.' : table(['File', 'Rule', 'Rows', 'Amount'], leftOut));

    const columns = result.inputs.flatMap((/** @type {any} */ input) => [
        ...Object.entries(input.columns.unused).map(([header, reason]) => [input.name, header, String(reason)]),
        ...input.columns.never_carried.map((/** @type {string} */ header) => [input.name, header, 'Card, bank, or government-ID details, which the kit never carries.']),
    ]);

    lines.push('', '## 3. Columns left behind', '', columns.length === 0 ? 'Every column was read.' : table(['File', 'Column', 'Why'], columns));

    lines.push('', '## 4. What was written', '');
    lines.push(
        table(
            ['Records', 'Output', 'Written', 'Set aside', 'Merged into a row already written'],
            result.kinds.flatMap((/** @type {any} */ kind) => kind.outputs.map((/** @type {any} */ output) => [kind.kind, output.name, number(output.rows_written), number(output.set_aside), number(output.merged)])),
        ),
    );

    const issues = result.kinds.flatMap((/** @type {any} */ kind) => kind.outputs.flatMap((/** @type {any} */ output) => output.issues.map((/** @type {any} */ issue) => [kind.kind, output.name, number(issue.rows), issue.message])));

    lines.push('', '## 5. Set aside for a person', '');

    if (issues.length === 0) {
        lines.push('No row was set aside.');
    } else {
        lines.push(table(['Records', 'Output', 'Rows', 'Reason'], issues), '', `The rows themselves are in ${result.set_aside_files.map((/** @type {string} */ file) => `\`${file}\``).join(', ') || 'the set-aside folder'}, each with its reason. A row with two reasons is counted under each.`);
    }

    if (result.blanked.length > 0) {
        lines.push('', 'Values left blank on purpose, so that the rest of the row could come over:', '', ...result.blanked.map((/** @type {any} */ blank) => `- ${number(blank.values)} values: ${blank.what}`));
    }

    if (result.money) {
        const money = result.money;
        lines.push('', '## 6. The money', '');

        for (const input of result.inputs.filter((/** @type {any} */ candidate) => candidate.money)) {
            const m = input.money;
            lines.push(
                `**${input.file}**`,
                '',
                table(
                    ['', 'Amount'],
                    [
                        ['Total of the amounts in the file', cash(m.total_cents)],
                        ['Written to the files to import', cash(m.written_cents)],
                        ['Set aside for a person', cash(m.set_aside_cents)],
                        ['Left out by a rule', cash(m.left_out_cents)],
                        ['On rows that are not gifts', cash(m.not_gifts_cents)],
                        [`Changed by the mapping, on ${number(m.changed_by_mapping_rows)} rows`, cash(m.changed_by_mapping_cents)],
                        ['In no total', cash(m.unexplained_cents)],
                    ],
                ),
                '',
                m.unreadable_rows > 0 ? `${number(m.unreadable_rows)} rows hold an amount that cannot be read. Each is counted as zero here and is among the rows set aside.\n` : '',
                m.changed_by_mapping_rows > 0
                    ? `On ${number(m.changed_by_mapping_rows)} rows the mapping writes another amount than the file holds, as when a refund listed as a positive amount is written as a negative one. The figure above is the difference that makes.\n`
                    : '',
            );
        }

        lines.push(
            table(
                ['To be imported', 'Count', 'Amount'],
                [
                    [`Gifts (on ${number(money.gift_rows)} rows)`, number(money.gifts), cash(money.gift_cents)],
                    ['Refunds', number(money.refund_rows), cash(money.refund_cents)],
                    ['Net', '', cash(money.net_cents)],
                ],
            ),
            '',
            '**By calendar year**',
            '',
            table(['Year', 'Rows', 'Net amount'], money.by_year.map((/** @type {any} */ row) => [row.label, number(row.rows), cash(row.cents)])),
            '',
            '**By fund**',
            '',
            table(['Fund', 'Rows', 'Net amount'], money.by_fund.map((/** @type {any} */ row) => [row.label, number(row.rows), cash(row.cents)])),
        );
    }

    lines.push('', '## 7. Files to import, in this order', '');
    lines.push(
        table(
            ['File', 'Rows', 'Fingerprint'],
            result.kinds.flatMap((/** @type {any} */ kind) => kind.files.map((/** @type {any} */ file) => [file.name, number(file.rows), sha(file.sha256)])),
        ),
        '',
        table(['Records', 'Different IDs', 'Fingerprint of the IDs'], result.kinds.map((/** @type {any} */ kind) => [kind.kind, number(kind.ids), kind.ids === 0 ? '' : sha(kind.id_fingerprint)])),
        '',
        'A fingerprint is the same whenever the content is the same. Building again from the same files and the same mapping gives the same fingerprints.',
    );

    lines.push('', '## 8. Decisions', '');
    const decisions = context.manifest.decisions ?? [];

    if (decisions.length === 0) {
        lines.push('The mapping records no decisions.');
    } else {
        lines.push(table(['Question', 'Answer'], decisions.map((/** @type {any} */ decision) => [decision.question, answer(decision)])));
    }

    const assumptions = result.assumptions ?? [];

    if (assumptions.length > 0) {
        const asked = new Map(decisions.map((/** @type {any} */ decision) => [decision.id, decision.question]));

        lines.push(
            '',
            'What the mapping takes to be so, and the decision that settles each:',
            '',
            table(
                ['The mapping', 'Settled by'],
                assumptions.map((/** @type {any} */ assumption) => [assumption.says, assumption.decisions.map((/** @type {string} */ id) => asked.get(id) ?? id).join(' ') || 'No decision recorded. The person who approved saw this line.']),
            ),
        );
    }

    lines.push(
        '',
        context.approval
            ? `Approved by ${context.approval.approved_by} on ${String(context.approval.approved_at).slice(0, 10)}. The approval covers the mapping with fingerprint ${sha(context.manifestSha256)} and the files as fingerprinted above, and no other.`
            : '_Not approved. A trial run writes no files to import._',
    );

    lines.push('', '## 9. After the import', '', 'DonorOS checks every row again before it saves anything, and it alone knows what is already on file. When each import has finished, write what DonorOS shows beside what this report expects.', '');
    lines.push(
        table(
            ['Check', 'Expected', 'DonorOS shows'],
            [
                ...result.kinds.map((/** @type {any} */ kind) => [`${kind.kind}: rows imported or already on file`, number(kind.rows_written), '']),
                ...(result.money ? [['Gifts: net amount', cash(result.money.net_cents), ''], ...result.money.by_year.map((/** @type {any} */ row) => [`Gifts in ${row.label}: net amount`, cash(row.cents), ''])] : []),
            ],
        ),
        '',
        'A difference is explained before anyone relies on the new records: by rows DonorOS found already on file, by rows it set aside, or by a fault to correct.',
        '',
        table(['', 'Name', 'Date'], [['Prepared by', '', ''], ['Reviewed by', '', '']]),
    );

    return `${lines.filter((line, index) => !(line === '' && lines[index - 1] === '')).join('\n')}\n`;
}

/**
 * @param {any} decision
 * @returns {string}
 */
function answer(decision) {
    const chosen = (decision.options ?? []).find((/** @type {any} */ option) => option.key === decision.choice);

    return chosen ? `${chosen.label}${decision.why ? ` (${decision.why})` : ''}` : 'Not answered';
}

/**
 * The reconciliation report as one page of HTML, to print or keep.
 *
 * @param {any} result
 * @param {ReportContext} context
 * @returns {string}
 */
export function reportHtml(result, context) {
    const escape = (/** @type {string} */ text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const inline = (/** @type {string} */ text) =>
        escape(text)
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/`(.+?)`/g, '<code>$1</code>')
            .replace(/(^|[\s(])_(.+?)_(?=[\s).,]|$)/g, '$1<em>$2</em>');
    const html = [];
    const lines = reportText(result, context).split('\n');

    for (let index = 0; index < lines.length; index++) {
        const line = lines[index];

        if (line.startsWith('|')) {
            const rows = [];

            for (; index < lines.length && lines[index].startsWith('|'); index++) {
                rows.push(
                    lines[index]
                        .slice(1, -1)
                        .split(/(?<!\\)\|/)
                        .map((cell) => cell.trim().replaceAll('\\|', '|')),
                );
            }

            index--;
            const [head, , ...body] = rows;
            const numeric = (/** @type {string} */ cell) => /^-?[$A-Z ]*[\d,]+(\.\d\d)?$/.test(cell);
            html.push(
                `<table><thead><tr>${head.map((cell) => `<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${body
                    .map((row) => `<tr>${row.map((cell) => `<td${numeric(cell) ? ' class="n"' : ''}>${inline(cell)}</td>`).join('')}</tr>`)
                    .join('')}</tbody></table>`,
            );
        } else if (line.startsWith('# ')) {
            html.push(`<h1>${inline(line.slice(2))}</h1>`);
        } else if (line.startsWith('## ')) {
            html.push(`<h2>${inline(line.slice(3))}</h2>`);
        } else if (line.startsWith('- ')) {
            html.push(`<p class="item">${inline(line.slice(2))}</p>`);
        } else if (line !== '') {
            html.push(`<p>${inline(line)}</p>`);
        }
    }

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Migration reconciliation</title>
<style>
body { font: 14px/1.5 Inter, system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; max-width: 54rem; margin: 2.5rem auto; padding: 0 1.25rem; }
h1 { font-size: 1.6rem; margin: 0 0 .5rem; }
h2 { font-size: 1.05rem; margin: 2rem 0 .5rem; padding-top: .9rem; border-top: 1px solid #dfe3de; }
table { border-collapse: collapse; width: 100%; margin: .5rem 0 1rem; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: .35rem .6rem; border-bottom: 1px solid #dfe3de; vertical-align: top; }
th { font-size: .78rem; text-transform: uppercase; letter-spacing: .03em; color: #4d5750; }
td.n { text-align: right; white-space: nowrap; }
code { font: .85em "JetBrains Mono", ui-monospace, monospace; }
p.item { margin: .2rem 0 .2rem 1rem; }
@media print { body { margin: 0; max-width: none; font-size: 11px; } h2 { break-after: avoid; } table { break-inside: auto; } tr { break-inside: avoid; } }
</style>
</head>
<body>
${html.join('\n')}
</body>
</html>
`;
}
