# Moving your records, step by step

You need a computer with Node.js 20 or later, and each export from your old system saved as a CSV file. DonorOS does not need to be installed yet: the kit only prepares files.

## 1. Make a place to work

```sh
npx github:DonorOS/migration-kit init our-move
cd our-move
```

This makes two folders side by side: `our-move`, the desk, and `our-move-records`. The commands below call the kit `donoros-migrate`: run it as `npx github:DonorOS/migration-kit`, or install it once with `npm install --global github:DonorOS/migration-kit`.

## 2. Put your exports in

Save each export as CSV into `our-move-records/exports`. Export everything your old system will give you: donors, gifts, funds, campaigns, notes. A workbook is saved as CSV from its File menu, one sheet to a file.

## 3. Describe the files

```sh
donoros-migrate profile
```

This writes `profile.md` to the desk: each column, how full it is, the shape of what it holds, and the totals. Read it. It is the only description of your files that anyone else needs, and it holds no donor's details. `donoros-migrate help privacy` says exactly what it does and does not hold.

Look at an exported file in a spreadsheet program whenever you like, and close it without saving. A spreadsheet program changes what it saves: an ID loses its leading zeros, a long number is rounded, a date is written another way. Once you have approved, a file that has changed in any way takes the approval back.

## 4. Write the mapping

The mapping is one file, `manifest.json`. Choose how to write it:

- **By hand.** `donoros-migrate draft` writes a first version from your headers. Finish it with `donoros-migrate help manifest` beside you.
- **With an AI in a chat window.** Give it `profile.md` and the text of `donoros-migrate help manifest`, and ask it for a `manifest.json` that lists every assumption as a decision with no answer. Save what it writes to the desk.
- **With an AI agent.** Start it in the desk folder. `AGENTS.md` there tells it how to work and what it must not touch.

## 5. Try it

```sh
donoros-migrate check
```

No file to import is written. The kit reads every row and says what would be written, what would be set aside and why, what is left out by a rule, whether the money ties, and what the mapping takes to be so that no decision records. The rows it sets aside are written to `set-aside` in your records folder, with the reason beside each, so that you can look at them before you approve anything. Change the mapping and check again, as often as it takes.

## 6. Answer the decisions

```sh
donoros-migrate decisions
```

Every choice the mapping rests on is listed, with what your files show and the options. Each answer is yours. Nothing is written while one is open.

## 7. Approve, and build

```sh
donoros-migrate approve
donoros-migrate build
```

`approve` shows the decisions and the counts once more and asks for your name. `build` writes the files to `our-move-records/ready`, numbered in the order DonorOS takes them, the rows it set aside to `our-move-records/set-aside`, and the reconciliation report to the desk's `report` folder.

## 8. Import into DonorOS

In DonorOS, open Settings → Imports and upload each file in its numbered order. The headers are DonorOS's own, so there is no matching to do. DonorOS checks every row again and shows what it found before anything is saved.

Import into a trial copy of DonorOS first if you can. Importing the same files twice is safe: a record whose ID is on file is passed over.

## 9. Tie it out

Open `report/reconciliation.html`. Its last table lists what the files should come to. Write what DonorOS shows beside each figure, and explain any difference before anyone relies on the new records. Two people sign it: whoever prepared the move, and someone who reviewed it.

## The rows set aside

Each file in `set-aside` holds the rows the kit would not bring over, with the reason in the first column. Some are faults in the mapping, which you fix and build again. Others need a person: a date that cannot be read, a gift whose donor is not in the file. Correct them in your export, or enter them in DonorOS by hand.
