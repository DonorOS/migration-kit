import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvLine } from '../src/csv.js';
import { decode, notText, readTable, sha256, sniffDelimiter } from '../src/index.js';

const rows = (text, delimiter) => [...readTable(text, delimiter).rows].map((row) => row.cells);

test('a file is read whatever it was saved as', () => {
    const utf8 = new TextEncoder().encode('Name\nZoë');
    const latin = Uint8Array.from([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x5a, 0x6f, 0xeb]);
    const utf16 = Uint8Array.from([0xff, 0xfe, 0x4e, 0, 0x0a, 0, 0x5a, 0, 0x6f, 0, 0xeb, 0]);
    const withMark = Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8]);

    assert.deepEqual([decode(utf8).encoding, rows(decode(utf8).text)], ['utf-8', [['Zoë']]]);
    assert.deepEqual([decode(latin).encoding, rows(decode(latin).text)], ['windows-1252', [['Zoë']]]);
    assert.deepEqual([decode(utf16).encoding, rows(decode(utf16).text)], ['utf-16le', [['Zoë']]]);
    assert.deepEqual(readTable(decode(withMark).text).headers, ['Name']);
});

test('a workbook is told from a CSV file', () => {
    assert.match(notText(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14])), /spreadsheet workbook/);
    assert.equal(notText(new TextEncoder().encode('a,b')), null);
});

test('quotes, line breaks in a cell, and every delimiter are read', () => {
    assert.deepEqual(rows('a,b\r\n"x, ""y""","line one\nline two"\r\n'), [['x, "y"', 'line one line two']]);
    assert.equal(sniffDelimiter('a;b;c\n1;2;3'), ';');
    assert.equal(sniffDelimiter('"a,b"\tc\td'), '\t');
    assert.deepEqual(rows('a|b\n1|2'), [['1', '2']]);
    assert.deepEqual(rows('a,b\n1,'), [['1', '']]);
    assert.deepEqual(rows('a,b,c\n1'), [['1', '', '']]);
});

test('blank rows are passed over, and a row keeps the number it has in the file', () => {
    const table = readTable('\n\nID,Name,,\n1,Ada\n,,\n\n2,Bo\n');

    assert.deepEqual(table.headers, ['ID', 'Name']);
    assert.deepEqual([...table.rows], [{ line: 4, cells: ['1', 'Ada'] }, { line: 7, cells: ['2', 'Bo'] }]);
    // A table is read as often as it is asked for.
    assert.equal([...table.rows].length, 2);
});

test('a cell is cleaned of what a spreadsheet wraps it in', () => {
    assert.deepEqual(rows('a,b,c,d\n="00123",\'=SUM(A1),  two   spaces ,no\u00a0break'), [['00123', '=SUM(A1)', 'two spaces', 'no break']]);
    assert.deepEqual(readTable('ID,,Name').headers, ['ID', 'Column B', 'Name']);
});

test('a line is written so that it reads back as it was', () => {
    const cells = ['plain', 'a, b', 'say "hi"', 'two\nlines', ' padded ', ''];

    assert.equal(csvLine(cells), 'plain,"a, b","say ""hi""","two\nlines"," padded ",');
});

test('SHA-256 is right', () => {
    assert.equal(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(sha256('a'.repeat(1000)), '41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
});
