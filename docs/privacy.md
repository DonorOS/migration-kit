# What leaves your computer

Short answer: nothing, unless you send it. The kit opens no network connection, holds no AI, and asks for no key or login. Whether anything about your donors reaches an AI company depends on which of three ways you choose to work, and this page says plainly what each one shares.

## What the kit itself does

- It reads the files you exported and writes files for DonorOS, on your computer.
- It sends nothing. It has no code that opens a connection and depends on no other package, so there is nothing else in it that could. You can check: disconnect from the network, and every command works the same.
- It never changes an exported file.
- It never carries card numbers, expiry dates, the last digits of a card, bank account or routing numbers, payment tokens, or government ID numbers. A column of them is left behind whatever the mapping says, and the report lists which were.

## Two folders

The kit keeps donors' details and everything else apart.

- **The records folder** holds the files you exported, the files written for DonorOS, and the rows set aside. These hold names, addresses, and giving. On macOS and Linux the kit makes it so that only your own account on the computer can open it.
- **The desk** holds the profile, the mapping, the decisions, the trial run, and the report. None of them holds a row of your files.

## What a profile holds

`donoros-migrate profile` describes your files so that a mapping can be written without anyone, or anything, reading them. For each column it gives:

- the header, how many rows are filled, and how many different values there are;
- the shape of the values, with every letter and digit replaced: a name is shown as `Aa Aa`, a phone number as `999-999-9999`;
- what the values read as: amounts, dates, yes and no, email addresses;
- for amounts, the total and how many are negative or zero, and for dates, the first and last year;
- which columns of one file hold the IDs of another.

For a column whose header names a list, such as a fund, a campaign, a payment method, a type, or a status, it also gives the words themselves with a count of each, because no mapping can be written without them. A word is shown only when it stands on three or more rows.

It does not give a name, an email address, a phone number, a street, a note, or any row.

**Read `profile.md` before you share it.** Three things in it can still say something about a person:

- A list word that is a person's name, such as a fund named for a donor.
- A header that says more than it should.
- A count of one. "1 row with type Board Member" is about one person, even without a name. Words on fewer than three rows are held back for this reason, and `--show-from` raises that number. In a file with a row for each gift, a word on three rows may still be about one donor: raise the number for such a file.

`donoros-migrate profile --show "Header"` shows the words of a column the profile would hide. The profile marks each column shown this way. A word on fewer than three rows is held back there too, and counted: a fund named for one person's need, or a reason that is a note about someone, is such a word. Card, bank, and government-ID columns are never shown.

## Three ways to work

### Without AI

`donoros-migrate draft` writes a first mapping from your headers, and you finish it in a text editor with `donoros-migrate help manifest` beside you. Nothing leaves your computer.

### With an AI in a chat window

You give an AI chat the profile and the manifest reference, it writes `manifest.json`, and you save its answer to the desk and run `donoros-migrate check`. The AI is never on your computer.

What leaves: the text of `profile.md`, and whatever you type. Nothing else can, because you carry it. This is the way to work if your policy is that donor records never reach an AI company.

### With an AI agent working at the desk

An agent, such as a coding assistant run from a terminal, is started in the desk folder. It reads the profile, writes the mapping, runs `donoros-migrate check`, and reads the result, as often as it takes. This is the fastest way, and it suits a person who is comfortable with such a tool.

What leaves: everything the agent reads and everything its commands print goes to the company whose AI it is, under the terms of your plan with them. Check what those terms say about keeping your conversations and training on them, and turn training off if your plan allows.

The desk tells the agent never to open the records folder, and comes with rules that refuse it where the agent's own tool supports them. **These are guardrails, and not a lock.** An agent that can run commands on your computer can do what you can do, and a rule that stops it opening a file does not stop every command that could read one. If an agent reading a donor's details would break a promise you have made, work in a chat window instead.

There is a second, quieter limit. A trial run answers questions about your files with counts: how many rows a rule leaves out, how many a condition matches. That is what makes it useful, and an agent that asked enough such questions could work out a single value from the answers. In a chat window you see every question before you run it.

Approval is kept with the records for the same reason. It is a record that a person read the decisions and the counts and put their name to them. It is not a barrier an agent could not get around, and the kit does not pretend otherwise.

## What the report holds

The reconciliation report holds counts, totals, the mapping's decisions, and the name of the person who approved. It holds no donor's details and can be given to a board, an auditor, or whoever helps you.

A reason a row was set aside may quote the word at fault, such as a payment method DonorOS does not know, when that word stands on three or more rows. The rows themselves are only in the records folder.

## Afterwards

When DonorOS holds your records and the totals have been checked, delete the records folder or keep it as you would any other copy of your donor list. The desk can be kept as the history of the move.
