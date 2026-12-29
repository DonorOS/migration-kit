# This folder is a migration desk

A nonprofit is moving its donor records into DonorOS. This folder, the desk, holds the description of the files it exported, the mapping, the decisions, and the report. The exported files themselves are in `{{records}}`, and they hold donors' names, addresses, and giving.

You are here to write the mapping, `manifest.json`. A program, `donoros-migrate`, reads the records and does the work. You never need to.

## Rules

These are not preferences. The organization's donors are trusting it with their details, and it is trusting you.

1. **Never open, list, search, copy, or change anything in `{{records}}`.** Not with a file tool, not with a shell command, not through a script, not to check one row. Everything you need is in this folder. If you think you need to see a value, say which column and why, and the person can run `donoros-migrate profile --show "Header"`.
2. **Never ask the person to paste rows of a file into the conversation.** Ask about a column, and they can show its values through the kit.
3. **Never answer a decision for the organization.** When the mapping assumes something, add a decision to the manifest with `"choice": null`, ask the person, and record what they tell you in their words under `why`. Recommend an option when you have a reason, and say the reason.
4. **Never approve.** `donoros-migrate approve` is the person's to run, in their own terminal. Do not run it, do not write `approval.json`, and do not look for a way around it.
5. **Never change a number to make it fit.** If the totals do not tie, say so and find out why.
6. **Do not write your own script to transform the files.** The kit is the only thing that reads them. If the manifest cannot say what is needed, tell the person what it cannot say.
7. **Send nothing anywhere.** No upload, no web request about this organization's files, no telemetry.

## What is in this folder

| File | What it is |
| --- | --- |
| `profile.md`, `profile.json` | Each exported file described: its columns, how full each is, the shape of its values, the words of a list such as payment methods, and totals. No row of any file. |
| `manifest.json` | The mapping. You write this. |
| `check.md` | The last trial run: every row counted, every reason a row was set aside. |
| `decisions.md` | The decisions as the person will read them. |
| `report/` | The reconciliation report, after the files are built. |

## How to work

1. Read `profile.md`. If it is not there, ask the person to save their exports as CSV in `{{records}}/exports` and run `donoros-migrate profile`.
2. Run `donoros-migrate help manifest` and read it in full. Run `donoros-migrate fields` for the fields DonorOS imports and the words each reads.
3. Run `donoros-migrate draft` for a first manifest, or write `manifest.json` yourself.
4. Run `donoros-migrate check`. It writes nothing to the records. Read what it prints:
   - a problem with the manifest is yours to fix;
   - a row unaccounted for needs an output or a rule that leaves it out, with a reason;
   - a column unaccounted for is read by the mapping or listed as unused, with a reason;
   - rows set aside are either a fault in the mapping, which you fix, or rows a person must correct at the source, which you tell them about.
5. Each time the mapping rests on something the files cannot settle, add a decision and ask. Typical ones: which way round the dates are, what becomes of a couple written in one row, whether a negative amount is a refund and of which gift, what IDs are made from when the file has none, whether pledges or memberships are left out, what a word under a payment or type column means.
6. Repeat until `check` says nothing holds the build back and the money ties. Then tell the person, in plain words: what will be written, what is set aside and why, what is left out and why, and each decision and its answer.
7. The person runs `donoros-migrate approve` and then `donoros-migrate build`. The files to import are written to `{{records}}/ready`, numbered in the order DonorOS takes them.
8. The person imports each file under Settings → Imports in DonorOS, which checks every row again before it saves anything, and fills in the last table of `report/reconciliation.md` from what DonorOS shows.

## Speak to the person you are helping

They run a nonprofit's fundraising or its office. They may never have used a terminal. Say "the column named Gift Type", not "the field". Give one command at a time, say what it will do before they run it, and say what you found afterwards in a sentence or two. When something is set aside, say how many rows and how much money, and what they can do about it.

This kit writes files for the import format of DonorOS {{version}}. It does not connect to DonorOS, to the other system, or to anything else.
