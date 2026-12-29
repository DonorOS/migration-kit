/**
 * Reading and writing delimited text. A file is read the way DonorOS's
 * import reads one: UTF-8, UTF-16, or Windows-1252, delimited by commas,
 * semicolons, tabs, or pipes, with blank rows passed over and each cell
 * cleaned of the wrappers a spreadsheet adds.
 */

const DELIMITERS = [',', ';', '\t', '|'];

/**
 * The text of a file, whatever it was saved as.
 *
 * @param {Uint8Array} bytes
 * @returns {{ text: string, encoding: 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252' }}
 */
export function decode(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
        return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le' };
    }

    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
        return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be' };
    }

    try {
        return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
    } catch {
        return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' };
    }
}

/**
 * Why a file is not delimited text, or null when it may be.
 *
 * @param {Uint8Array} bytes
 * @returns {string | null}
 */
export function notText(bytes) {
    const starts = (/** @type {number[]} */ ...signature) => signature.every((byte, index) => bytes[index] === byte);

    if (starts(0x50, 0x4b, 0x03, 0x04) || starts(0xd0, 0xcf, 0x11, 0xe0)) {
        return 'This is a spreadsheet workbook. Save each sheet as CSV from your spreadsheet program, and use those files.';
    }

    if (bytes.length === 0) {
        return 'This file is empty.';
    }

    return null;
}

/**
 * The delimiter a file uses, from its header row: the one found most often
 * outside quotes.
 *
 * @param {string} text
 * @returns {string}
 */
export function sniffDelimiter(text) {
    const header = text.replace(/^[\r\n]+/, '').split(/\r\n|\r|\n/, 1)[0] ?? '';
    const unquoted = header.replace(/"[^"]*"/g, '');
    let best = ',';
    let most = 0;

    for (const delimiter of DELIMITERS) {
        const count = unquoted.split(delimiter).length - 1;

        if (count > most) {
            [best, most] = [delimiter, count];
        }
    }

    return best;
}

/**
 * A cell as it is read: runs of white space made one space, the ends
 * trimmed, and the `="..."` and leading apostrophe a spreadsheet adds to
 * keep a value as text taken off.
 *
 * @param {string} cell
 * @returns {string}
 */
export function cleanCell(cell) {
    let value = cell.replace(/[\s\u00A0\u2007\u202F\u200B\uFEFF]+/g, ' ').trim();
    const wrapped = /^="(.*)"$/.exec(value);

    if (wrapped) {
        value = wrapped[1].trim();
    }

    if (/^'[=+\-@]/.test(value)) {
        value = value.slice(1);
    }

    return value;
}

/**
 * The records of delimited text, one array of cells for each, as they
 * stand: nothing is cleaned and no row is passed over.
 *
 * @param {string} text
 * @param {string} delimiter
 * @returns {Generator<string[]>}
 */
export function* parseRecords(text, delimiter) {
    const length = text.length;
    let position = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    /** @type {string[]} */
    let record = [];

    while (position < length) {
        let cell = '';

        if (text[position] === '"') {
            position++;

            for (;;) {
                const quote = text.indexOf('"', position);

                if (quote === -1) {
                    cell += text.slice(position);
                    position = length;
                    break;
                }

                cell += text.slice(position, quote);
                position = quote + 1;

                if (text[position] !== '"') {
                    break;
                }

                cell += '"';
                position++;
            }
        }

        let end = position;

        while (end < length && text[end] !== delimiter && text[end] !== '\n' && text[end] !== '\r') {
            end++;
        }

        cell += text.slice(position, end);
        record.push(cell);
        position = end;

        if (position >= length) {
            break;
        }

        if (text[position] === delimiter) {
            position++;

            if (position >= length) {
                record.push('');
            }

            continue;
        }

        position += text[position] === '\r' && text[position + 1] === '\n' ? 2 : 1;
        yield record;
        record = [];
    }

    if (record.length > 0) {
        yield record;
    }
}

/**
 * @typedef {object} Table
 * @property {string[]} headers The header of each column. A blank one is named for its letter.
 * @property {string} delimiter
 * @property {Iterable<{ line: number, cells: string[] }>} rows Each row under the header that is not blank, with the number of the record it came from, counting from 1. It can be read more than once.
 */

/**
 * A file's header and rows, cleaned as DonorOS's import cleans them.
 *
 * @param {string} text
 * @param {string} [delimiter]
 * @returns {Table}
 */
export function readTable(text, delimiter = sniffDelimiter(text)) {
    /** The records that are not blank, cleaned, each with its number in the file. */
    const scan = function* () {
        let line = 0;

        for (const record of parseRecords(text, delimiter)) {
            line++;
            const cells = record.map(cleanCell);

            if (cells.join('') !== '') {
                yield { line, cells };
            }
        }
    };

    /** @type {string[]} */
    let headers = [];

    for (const { cells } of scan()) {
        while (cells.length > 0 && cells[cells.length - 1] === '') {
            cells.pop();
        }

        headers = cells.map((header, index) => (header === '' ? `Column ${columnLetter(index)}` : header));
        break;
    }

    const width = headers.length;

    return {
        headers,
        delimiter,
        rows: {
            *[Symbol.iterator]() {
                let isHeader = true;

                for (const row of scan()) {
                    if (isHeader) {
                        isHeader = false;
                        continue;
                    }

                    while (row.cells.length < width) {
                        row.cells.push('');
                    }

                    yield row;
                }
            },
        },
    };
}

/**
 * @param {number} index
 * @returns {string} A, B, ... Z, AA, as a spreadsheet letters its columns.
 */
export function columnLetter(index) {
    let letters = '';

    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
        letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    }

    return letters;
}

/**
 * One record as a line of CSV, without its line ending.
 *
 * @param {readonly string[]} cells
 * @returns {string}
 */
export function csvLine(cells) {
    return cells.map((cell) => (/[",\r\n]/.test(cell) || cell !== cell.trim() ? `"${cell.replaceAll('"', '""')}"` : cell)).join(',');
}
