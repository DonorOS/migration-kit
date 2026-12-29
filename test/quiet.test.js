import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const SRC = new URL('../src/', import.meta.url);
const files = (/** @type {URL} */ folder) => readdirSync(folder).filter((name) => name.endsWith('.js'));

/** Ways a program reaches the network. */
const NETWORK = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|node:(http|https|http2|net|tls|dgram|dns|child_process|worker_threads)\b|\bimport\s*\(\s*['"`]https?:/;

test('the kit opens no network connection, and starts no other program', () => {
    for (const folder of [SRC, new URL('node/', SRC), new URL('../bin/', SRC)]) {
        for (const file of files(folder)) {
            assert.doesNotMatch(readFileSync(new URL(file, folder), 'utf8'), NETWORK, `${file} could reach the network`);
        }
    }
});

test('the kit depends on no other package', () => {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', SRC), 'utf8'));

    assert.equal(manifest.dependencies, undefined);
    assert.equal(manifest.optionalDependencies, undefined);
    assert.equal(manifest.peerDependencies, undefined);
});

test('everything but the command line runs in a browser', () => {
    for (const file of files(SRC)) {
        assert.doesNotMatch(readFileSync(new URL(file, SRC), 'utf8'), /from\s+['"]node:|\bprocess\.|\brequire\s*\(|\bBuffer\b/, `${file} needs Node`);
    }
});
