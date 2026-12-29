import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { spec, suggest } from '../src/spec.js';
import { boolean, country, date, dateOrder, decimal, key, money, nameParts, postalCode, word } from '../src/values.js';

/**
 * What DonorOS's own parser makes of each value, written by
 * scripts/sync-from-donoros.php.
 */
const vectors = JSON.parse(readFileSync(new URL('../spec/vectors.json', import.meta.url), 'utf8'));
const year = Number(vectors.today.slice(0, 4));

/**
 * Amounts the kit reads otherwise than DonorOS does, and why. Everything
 * else it reads the same, or does not read at all.
 */
test('an amount is read as DonorOS reads it', () => {
    for (const [value, cents] of vectors.money) {
        const read = money(value);

        // The kit refuses a few amounts DonorOS reads, such as one with a space inside it. It never reads one differently.
        if (read !== null) {
            assert.equal(read, BigInt(cents), `"${value}"`);
        }
    }
});

test('a minus sign beside a currency sign, and a bracket without its pair, are read as DonorOS reads them', () => {
    const read = new Map(vectors.money);

    assert.equal(read.get('$-5'), -500);
    assert.equal(money('$-5'), -500n);

    for (const value of ['(5', '5)', '--5']) {
        assert.equal(read.get(value), null, value);
        assert.equal(money(value), null, value);
    }
});

test('an amount DonorOS reads plainly is read', () => {
    for (const [value, cents] of vectors.money.filter(([, cents]) => cents !== null)) {
        if (!/\d \d/.test(value)) {
            assert.equal(money(value), BigInt(cents), `"${value}"`);
        }
    }
});

test('a stray minus sign or bracket is not an amount', () => {
    for (const value of ['(5', '5)', '--5', '5-3', '-(5)', '(-5)', '-']) {
        assert.equal(money(value), null, value);
    }
});

test('an amount is written in the form DonorOS reads without a choice', () => {
    assert.equal(decimal(-125000n), '-1250.00');
    assert.equal(decimal(5n), '0.05');
    assert.equal(decimal(0n), '0.00');
    assert.equal(decimal(123456789012345n), '1234567890123.45');
});

test('a date is read as DonorOS reads it', () => {
    for (const [value, read] of vectors.date_month_first) {
        assert.equal(date(value, 'mdy', year), read, `month first: "${value}"`);
    }

    for (const [value, read] of vectors.date_day_first) {
        assert.equal(date(value, 'dmy', year), read, `day first: "${value}"`);
    }
});

test('the order of a file\'s dates is told as DonorOS tells it', () => {
    for (const [values, order] of vectors.date_order) {
        assert.equal(dateOrder(values), order, JSON.stringify(values));
    }
});

test('yes and no, payment methods, countries, postal codes, names, and keys agree with DonorOS', () => {
    for (const [value, read] of vectors.boolean) {
        assert.equal(boolean(value, spec.words), read, `boolean "${value}"`);
    }

    for (const [value, read] of vectors.payment_method) {
        assert.equal(word(value, spec.words.payment_methods, spec.values.payment_methods), read, `payment method "${value}"`);
    }

    for (const [value, read] of vectors.country) {
        assert.equal(country(value, spec.words.countries), read, `country "${value}"`);
    }

    for (const [[value, code], read] of vectors.postal_code) {
        assert.equal(postalCode(value, code), read, `postal code "${value}"`);
    }

    for (const [value, read] of vectors.name) {
        assert.deepEqual(nameParts(value), read, `name "${value}"`);
    }

    for (const [value, read] of vectors.key) {
        assert.equal(key(value), read, `key "${value}"`);
    }
});

test('a column is suggested the field DonorOS suggests for it', () => {
    for (const [kind, headers, mapping] of vectors.suggest) {
        assert.deepEqual(suggest(kind, headers), mapping, `${kind}: ${headers.join(', ')}`);
    }
});

test('the sign of another currency is read as the dollar sign is, and names its currency', async () => {
    const { currencyBeside, formatMoney, money } = await import('../src/values.js');

    assert.equal(money('£1,250.50'), 125050n);
    assert.equal(money('-€40'), -4000n);
    assert.equal(money('(£12.50)'), -1250n);
    assert.equal(money('£-40'), -4000n);
    assert.equal(currencyBeside('£1,250.50'), 'GBP');
    assert.equal(currencyBeside('40 €'), 'EUR');
    assert.equal(currencyBeside('$40'), null);
    assert.equal(currencyBeside('¥40'), null);
    assert.equal(currencyBeside('CAD 40'), 'CAD');
    assert.equal(formatMoney(-125050n, 'GBP'), '-£1,250.50');
    assert.equal(formatMoney(125050n, 'CHF'), 'CHF 1,250.50');
});
