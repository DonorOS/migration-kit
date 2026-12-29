#!/usr/bin/env node
import { main } from '../src/node/cli.js';

// Output cut short by the program reading it, as by "| head", is not a fault.
process.stdout.on('error', (/** @type {NodeJS.ErrnoException} */ error) => {
    if (error.code === 'EPIPE') {
        process.exit(0);
    }

    throw error;
});

process.exitCode = await main(process.argv.slice(2));
