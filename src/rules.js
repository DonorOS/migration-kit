/**
 * DonorOS's rules for a row, as far as a row can be judged before DonorOS
 * sees it: each value read as its field is read, and each kind of record
 * checked as the import's own check does. A row that breaks one is set
 * aside with the reason, so that what the kit writes is what DonorOS takes.
 *
 * DonorOS's check stays the judge. It also knows what is on file, which the
 * kit does not.
 */

import { RowIssue } from './expr.js';
import { fieldLabel, fieldLimit, fieldType, spec } from './spec.js';
import { boolean, country, currencyBeside, date, decimal, isEmail, key, money, nameParts, word } from './values.js';

/**
 * @typedef {object} Settings
 * @property {string} currency The organization's currency in DonorOS.
 * @property {'mdy' | 'dmy'} dateOrder
 * @property {string} today YYYY-MM-DD.
 * @property {number} currentYear
 */

/**
 * A value as DonorOS will read it, written in the form that leaves it no
 * choice.
 *
 * @param {import('./spec.js').Kind} kind
 * @param {string} field
 * @param {string} value
 * @param {Settings} settings
 * @returns {string}
 * @throws {RowIssue}
 */
export function normalize(kind, field, value, settings) {
    if (value === '') {
        return '';
    }

    const label = fieldLabel(kind, field);
    const type = fieldType(kind, field);
    const limit = fieldLimit(kind, field);

    if (limit !== null && [...value].length > limit) {
        throw new RowIssue(`${field}.too_long`, `${label} can be at most ${limit} characters.`);
    }

    switch (type) {
        case 'amount': {
            const cents = money(value);

            if (cents === null) {
                throw new RowIssue(`${field}.unreadable`, `${label}: the value is not an amount.`);
            }

            const code = currencyBeside(value);

            if (code !== null && code !== settings.currency) {
                throw new RowIssue('currency.other', `The amount is in another currency than ${settings.currency}. An import converts no amount.`, code);
            }

            return decimal(cents);
        }

        case 'date': {
            const read = date(value, settings.dateOrder, settings.currentYear);

            if (read === null) {
                throw new RowIssue(`${field}.unreadable`, `${label}: the value is not a date that can be read.`);
            }

            return read;
        }

        case 'boolean': {
            const answer = boolean(value, spec.words);

            if (answer === null) {
                throw new RowIssue(`${field}.not_yes_or_no`, `${label}: the value is not yes or no.`, value);
            }

            return answer ? 'yes' : 'no';
        }

        case 'email':
            if (!isEmail(value)) {
                throw new RowIssue(`${field}.not_an_address`, `${label}: the value is not an email address.`);
            }

            return value.toLowerCase();

        case 'currency':
            if (!/^[A-Za-z]{3}$/.test(value)) {
                throw new RowIssue('currency.unreadable', 'The currency is not a three-letter code.', value);
            }

            if (value.toUpperCase() !== settings.currency) {
                throw new RowIssue('currency.other', `The gift is in another currency than ${settings.currency}. An import converts no amount.`, value.toUpperCase());
            }

            return value.toUpperCase();

        case 'country': {
            const code = country(value, spec.words.countries);

            if (code === null) {
                throw new RowIssue('country.unknown', 'The country is not one DonorOS knows. Use a two-letter code, such as US or CA.', value);
            }

            return code;
        }

        case 'payment_method':
            return known(value, word(value, spec.words.payment_methods, spec.values.payment_methods), 'payment_method.unknown', 'The payment method is not one DonorOS knows. Use check, cash, card, ACH, stock, DAF, in kind, or other.');

        case 'soft_credit_type':
            return known(
                value,
                word(value, spec.words.soft_credit_types, spec.values.soft_credit_types),
                'soft_credit_type.unknown',
                'The kind of soft credit is not one DonorOS knows. Use DAF advisor, employer match, household member, peer-to-peer fundraiser, tribute, solicitor, or other.',
            );

        case 'note_type':
            return known(value, word(value, spec.words.note_types), 'type.unknown', 'The kind of contact is not one DonorOS knows. Use call, email, meeting, or note.');

        case 'household_role':
            return known(value, word(value, spec.words.household_roles), 'household_role.unknown', 'The role is not one in a household DonorOS knows. Use primary, spouse, child, or other.');

        case 'affiliation_role':
            return known(value, word(value, spec.words.affiliation_roles), 'affiliation_role.unknown', 'The role is not one at an organization DonorOS knows. Use employee, board member, owner, DAF advisor, contact, or other. A job title belongs in a title column.');

        case 'constituent_type':
            if (![...spec.words.individual, ...spec.words.organization].includes(key(value))) {
                throw new RowIssue('type.unknown', 'The type is not one DonorOS knows. Use individual or organization.', value);
            }

            return value;

        case 'restriction': {
            const compared = key(value);
            const answer = boolean(value, spec.words);

            if (compared.includes('unrestricted') || ['general', 'operating', 'none'].includes(compared) || answer === false) {
                return 'unrestricted';
            }

            if (compared.includes('restricted') || compared.includes('endow') || answer === true) {
                return 'restricted';
            }

            throw new RowIssue('restriction.unknown', 'The value does not say whether the fund is restricted. Use restricted or unrestricted.', value);
        }

        case 'in_use':
            if (![...spec.words.out_of_use, ...spec.words.in_use].includes(key(value)) && boolean(value, spec.words) === null) {
                throw new RowIssue(`${field}.not_yes_or_no`, `${label}: the value is not yes or no.`, value);
            }

            return value;

        default:
            return value;
    }
}

/**
 * @param {string} value
 * @param {string | null} read
 * @param {string} code
 * @param {string} message
 * @returns {string}
 */
function known(value, read, code, message) {
    if (read === null) {
        throw new RowIssue(code, message, value);
    }

    return read;
}

/**
 * What is wrong with a row as a whole, once each of its values has been
 * read.
 *
 * @param {import('./spec.js').Kind} kind
 * @param {Record<string, string>} fields The row's value for each field, as `normalize` left it. Blank is an empty string.
 * @param {Settings} settings
 * @returns {RowIssue[]}
 */
export function judge(kind, fields, settings) {
    /** @type {RowIssue[]} */
    const issues = [];
    const has = (/** @type {string} */ field) => (fields[field] ?? '') !== '';
    const say = (/** @type {string} */ code, /** @type {string} */ message) => issues.push(new RowIssue(code, message));

    if (kind === 'funds' || kind === 'campaigns') {
        if (!has('name')) {
            say('name.missing', 'The row has no name.');
        }

        if (kind === 'campaigns' && has('starts_on') && has('ends_on') && fields.ends_on < fields.starts_on) {
            say('campaign.ends_first', 'The campaign ends before it starts.');
        }
    }

    if (kind === 'constituents') {
        judgeConstituent(fields, has, say);
    }

    if (kind === 'gifts') {
        judgeGift(fields, has, say, settings);
    }

    if (kind === 'notes') {
        if (!has('legacy_id')) {
            say('id.missing', 'The note has no ID. Without one it is logged again each time the file is imported.');
        }

        if (!has('subject') && !has('body')) {
            say('note.empty', 'The row has no note: its subject and its text are both blank.');
        }

        if (!has('constituent_legacy_id') && !has('email')) {
            say('note.about_no_one', 'The row does not say whom the note is about: it has no legacy ID and no email address.');
        }

        if (!has('occurred_on')) {
            say('occurred_on.missing', 'The row has no date.');
        } else if (fields.occurred_on > settings.today) {
            say('occurred_on.future', 'The date is in the future.');
        }
    }

    return issues;
}

/**
 * @param {Record<string, string>} fields
 * @param {(field: string) => boolean} has
 * @param {(code: string, message: string) => void} say
 */
function judgeConstituent(fields, has, say) {
    if (!has('legacy_id')) {
        say('id.missing', 'The row has no ID. Without one, a second import could not tell this record from a copy of it.');
    }

    const stated = key(fields.type ?? '');
    const isPerson = has('first_name') || has('last_name') || has('full_name');
    const isOrganization = stated === '' ? !isPerson && has('organization_name') : spec.words.organization.includes(stated);

    if (isOrganization) {
        if (!has('organization_name') && !isPerson) {
            say('name.missing', 'The row has no name.');
        }
    } else {
        let first = fields.first_name ?? '';
        let last = fields.last_name ?? '';

        if (first === '' && last === '' && has('full_name')) {
            const parts = nameParts(fields.full_name);
            [first, last] = [parts.first ?? '', parts.last ?? ''];
        }

        if (first === '' && last === '') {
            say('name.missing', 'The row has no name.');
        } else if (spec.words.household.includes(stated) && !has('first_name') && /\b(household|family)\b/i.test(`${fields.last_name ?? ''} ${fields.full_name ?? ''}`)) {
            say('constituent.household_alone', 'The row is a household, and names no person in it. Give each person a row, with the same household ID to keep them together.');
        } else if (/\s(&|and)\s/i.test(` ${first} `)) {
            say('constituent.two_people', 'The row names two people. Give each person a row of their own, with the same household ID to keep them together.');
        }
    }

    const restOfAddress = has('address_line2') || has('city') || has('region') || has('postal_code');

    if (!has('address_line1') && restOfAddress) {
        say('address.no_street', 'The address has no street address. Add one, or leave the address out.');
    }
}

/**
 * @param {Record<string, string>} fields
 * @param {(field: string) => boolean} has
 * @param {(code: string, message: string) => void} say
 * @param {Settings} settings
 */
function judgeGift(fields, has, say, settings) {
    const cents = has('amount') ? money(fields.amount) : null;

    if (!has('amount')) {
        say('amount.missing', 'The row has no amount.');
    } else if (cents === 0n) {
        say('amount.zero', 'The amount cannot be zero.');
    }

    if (!has('legacy_gift_id')) {
        say('id.missing', 'The row has no gift ID. Without one, a second import could not tell this gift from a copy of it.');
    }

    if (!has('gift_date')) {
        say('gift_date.missing', 'The row has no gift date.');
    } else if (fields.gift_date > settings.today) {
        say('gift_date.future', 'The gift date is in the future.');
    }

    if (cents !== null && cents < 0n) {
        if (!has('refund_of_legacy_gift_id')) {
            say('refund.names_no_gift', 'A negative amount is a refund, and the row does not say which gift it refunds.');
        } else if (fields.refund_of_legacy_gift_id === fields.legacy_gift_id) {
            say('refund.same_id', 'A refund needs an ID of its own, apart from the ID of the gift it refunds.');
        }

        return;
    }

    if (has('refund_of_legacy_gift_id')) {
        say('refund.not_negative', 'The row names a gift it refunds, and its amount is not negative.');
    }

    if (!has('constituent_legacy_id') && !has('email')) {
        say('gift.no_donor', 'The row does not say who gave: it has no constituent ID and no email address.');
    }

    if (['stock', 'in_kind'].includes(fields.payment_method ?? '') && !has('asset_description') && !has('memo')) {
        say('gift.no_description', 'A stock or in-kind gift needs a description of what was given.');
    }

    const benefit = has('fair_market_value') ? money(fields.fair_market_value) : 0n;

    if (cents !== null && benefit !== null && (benefit < 0n || benefit > cents)) {
        say('fair_market_value.out_of_range', 'The value of benefits must be between zero and the amount.');
    } else if (cents !== null && benefit !== null && has('tax_deductible')) {
        const deductible = money(fields.tax_deductible);

        if (deductible !== null && (deductible < 0n || deductible > cents - benefit)) {
            say('tax_deductible.out_of_range', 'The tax-deductible amount must be between zero and the amount less the value of benefits.');
        }
    }

    if (!has('soft_credit_legacy_id')) {
        if (has('soft_credit_amount')) {
            say('soft_credit.credits_no_one', 'The row gives a soft credit amount and does not say whom it credits.');
        }
    } else if (has('soft_credit_amount')) {
        const credit = money(fields.soft_credit_amount);

        if (credit !== null && (credit <= 0n || (cents !== null && credit > cents))) {
            say('soft_credit.out_of_range', 'The soft credit must be more than zero and no more than the amount.');
        }
    }
}
