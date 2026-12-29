# DonorOS Migration Kit

The Migration Kit prepares a nonprofit's donor records for [DonorOS](https://github.com/DonorOS/DonorOS). It turns the files exported from another donor system, or a spreadsheet, into the files DonorOS imports, and accounts for every row and every cent on the way.

It works before DonorOS does. The kit writes files and a report. DonorOS's own import then checks every row again and records each gift through the same rules as a gift entered by hand. The kit never connects to DonorOS or to its database.

## What it does

1. **Describes your files without showing them.** A profile gives each column's header, how full it is, the shape of its values, and its totals. It holds no name, address, or row, so it can be read by whoever helps you write the mapping, a person or an AI.
2. **Follows one written mapping.** A manifest, one JSON file, says how each column becomes a DonorOS field. The kit does what it says, the same way every time, with money counted in whole cents.
3. **Makes every assumption a decision.** Which way round the dates are, what becomes of a couple written in one row, whether a negative amount is a refund: each is a question with the evidence beside it, answered by the organization and by nobody else.
4. **Writes nothing until a person approves.** Approval records a name against the exact mapping and the exact files. Change either, and it is asked for again.
5. **Reconciles.** Every row is written, set aside with its reason, or left out by a rule that says why. The report ties the money in your files to the money in the files written, to the cent, and ends with a table to complete from what DonorOS shows after the import.

## What it is not

- It holds no AI and needs none. An AI can help write the mapping, from the profile alone. It never transforms a record.
- It opens no network connection, has no account, and collects nothing.
- It does not read another system's API. It reads files you exported.
- It does not write to DonorOS. You import the files it prepares.
- It never carries card numbers, expiry dates, the last digits of a card, bank details, payment tokens, or government ID numbers.

## Use it

You need Node.js 20 or later.

```sh
npx github:DonorOS/migration-kit init our-move
cd our-move
```

Save each export as CSV in `our-move-records/exports`, then:

```sh
donoros-migrate profile      # describe the files
donoros-migrate draft        # a first mapping, from the headers
donoros-migrate check        # try it: every row counted, no file to import written
donoros-migrate decisions    # the choices that are yours
donoros-migrate approve      # your name against the mapping and the files
donoros-migrate build        # the files for DonorOS, and the report
```

Run the kit as `npx github:DonorOS/migration-kit <command>`, or install it once with `npm install --global github:DonorOS/migration-kit` to have `donoros-migrate`.

[Moving your records, step by step](docs/steps.md) is the full guide. [Writing a manifest](docs/manifest.md) is the reference for the mapping.

## Working with an AI

Writing the mapping is the slow part of a migration, and it is work an AI does well from a description of the files. There are two ways, and [What leaves your computer](docs/privacy.md) says exactly what each shares.

- **In a chat window.** Give an AI the profile and the manifest reference, and save the manifest it writes. The AI is never on your computer, and it sees only what you paste.
- **With an agent at the desk.** Start an AI agent in the desk folder. `AGENTS.md` there tells it how to work: from the profile and the trial runs, never from the records, with every assumption raised as a decision and approval left to you. Its rules about the records folder are guardrails and not a lock, and the privacy page explains the difference.

Use the AI app you already have, signed in as yourself. The kit asks for no key and no login, and nothing passes through anyone else's service.

## Examples

`examples` holds two migrations of invented records, each with its exports and a finished manifest:

- `gift-log`: one spreadsheet with a row for each gift and no IDs, a couple in one row, a returned check, and the sheet's own total row.
- `crm-export`: a file for each kind of record, with split gifts, a refund listed as a positive amount, pledges among the gifts, a spouse in a column of their own, and card details that are left behind.

Every name and address in them is made up.

## In step with DonorOS

The fields, the words each one reads, and the limits of an import file are generated from DonorOS's own code by `scripts/sync-from-donoros.php`, along with the answers DonorOS's parser gives for several hundred values. The kit's tests hold its own reading of amounts, dates, and names to those answers. `spec/donoros-import.json` records the DonorOS release they were taken from.

Where DonorOS reads a value leniently, the kit is stricter: it sets aside what it cannot read with certainty, and writes amounts and dates in the one form that needs no choice.

## Develop

```sh
npm install
npm test
npm run check
php scripts/sync-from-donoros.php /path/to/DonorOS   # after a DonorOS release
```

`scripts/import-into-donoros.php` is the acceptance check: it imports the files built from an example into a scratch DonorOS through DonorOS's own import, twice, and prints what the ledger then holds, to compare with the kit's totals.

The kit has no runtime dependencies. `src` runs unchanged in Node.js and in a browser, apart from `src/node`, which is the command line.

Fixtures and examples are invented. Never add a real organization's export to this repository, in a test, an issue, or a pull request.

## License

MIT. Copyright DonorOS Contributors.
