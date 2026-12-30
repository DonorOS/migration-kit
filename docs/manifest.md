# Writing a manifest

A manifest is one JSON file, `manifest.json`, that says how the files exported from another system become the files DonorOS imports. It is the whole of the mapping: the kit does what the manifest says and nothing else, the same way every time.

A manifest holds no donor's details. It names columns, lists the words of a list such as payment methods, and records the decisions the mapping rests on. It can be read by anyone asked to review the migration.

```json
{
    "kit": 1,
    "source": { "name": "Our donor database, exported in March" },
    "settings": { "currency": "USD", "date_order": "mdy" },
    "define": {},
    "inputs": {},
    "outputs": [],
    "decisions": []
}
```

`donoros-migrate draft` writes a first manifest from the headers of the files. `donoros-migrate check` tries a manifest and counts every row without writing a file. `donoros-migrate fields` lists the fields of each kind of record.

## The promise a manifest keeps

The kit writes no file to import until both of these hold, and `check` says which does not:

- **Every row is accounted for.** Each row of each input is taken up by at least one output or left out by a rule that gives its reason. A row an output takes up is then written or set aside with the reason.
- **Every column is accounted for.** Each column of each input is read by the mapping or listed under `unused` with the reason it is left behind. A column of card, bank, or government-ID details is never carried, needs no entry, and cannot be read.

Money is counted the same way. For an input that names its `amount` column, the report shows the total of that column beside what was written, set aside, left out, and changed by the mapping, and the difference is zero.

## Settings

| Key | Meaning |
| --- | --- |
| `currency` | The organization's currency in DonorOS, as three letters. `USD` when it is not given. A gift in another currency is set aside. |
| `date_order` | `"mdy"` when the month comes first in the files' dates, `"dmy"` when the day does. Required when a date is mapped. The profile shows what the dates themselves say. |
| `on_file` | Kinds of record that are in DonorOS already, such as `{ "funds": true }`. A row may then name one that no file here holds. Without it, a gift whose donor is not among the constituents written is set aside. |

## Inputs

Each input is a file in the records folder's `exports`, under a short name the outputs use.

```json
"inputs": {
    "gifts": {
        "file": "gifts.csv",
        "amount": "Amount",
        "leave_out": [
            { "when": { "col": "Gift Type", "is": "Pledge" }, "reason": "A pledge is a promise and not a gift. Its payments come over as gifts." }
        ],
        "unused": {
            "Batch": "The old system's batch number. Nobody uses it."
        }
    }
}
```

| Key | Meaning |
| --- | --- |
| `file` | The file's name. |
| `amount` | The column that holds each row's amount, when the file holds money. The report reconciles this column to the cent. |
| `leave_out` | Rules for rows that are not brought over. Each has a condition and a reason a person signing off would understand. The report counts the rows and the money each rule leaves out. |
| `unused` | Columns the mapping does not read, each with the reason. |

## Outputs

An output writes one kind of record from one input. The kinds are `funds`, `campaigns`, `constituents`, `gifts`, and `notes`, and DonorOS imports them in that order. Several outputs may write the same kind: their rows go to the same files.

```json
{
    "kind": "gifts",
    "from": "gifts",
    "name": "gifts and pledge payments",
    "where": { "not": { "col": "Gift Type", "is": "Refund" } },
    "fields": {
        "legacy_gift_id": "Gift ID",
        "constituent_legacy_id": "Constituent ID",
        "amount": "Amount",
        "gift_date": "Gift Date",
        "fund_legacy_id": "Fund Code"
    }
}
```

| Key | Meaning |
| --- | --- |
| `kind` | The kind of record. |
| `from` | The input it reads. |
| `name` | What the report calls it. Optional. |
| `where` | A condition. Only rows that meet it are taken up. Without it, every row is. |
| `fields` | Each DonorOS field with the expression that gives its value. |
| `each` | Variants, for a row that becomes more than one record or a different record by case. See below. |
| `distinct` | The fields that make two rows the same record, such as `["name"]`. Later rows that match one already written are merged into it and counted. |

### One row, several records

`each` is a list of variants. A row is written once for every variant whose `when` it meets, with the output's `fields` and the variant's own, which win. A variant with no `when` takes every row.

```json
"each": [
    { "fields": { "legacy_id": "Constituent ID", "first_name": "First Name" } },
    {
        "when": { "col": "Spouse First Name", "blank": false },
        "fields": {
            "legacy_id": { "join": ["Constituent ID", { "value": "2" }], "with": "-" },
            "first_name": "Spouse First Name"
        }
    }
]
```

A row that meets no variant is not taken up by the output.

### Records gathered from another kind's rows

A file of gifts often holds the only list of funds or campaigns, and sometimes the only list of donors, each donor's details repeated on every gift. `distinct` gathers them:

```json
{ "kind": "campaigns", "from": "gifts", "distinct": ["name"], "fields": { "name": "Appeal" } }
```

A row whose every mapped value is blank writes nothing. Values are compared as DonorOS compares names: without their case or extra spaces, and with their punctuation, so `GEN_01` and `GEN01` are two. An ID is compared exactly, as DonorOS finds a record by one. When rows gathered into one record disagree, the first row's values are written, and the trial run says how many disagreed and in which fields.

## Expressions

An expression gives a value for a row. A string is the name of a column. Anything else is an object with one of these forms.

| Form | Gives |
| --- | --- |
| `"Header"` or `{ "col": "Header" }` | The cell under that header. |
| `{ "value": "text" }` | The same text on every row. |
| `{ "ref": "name" }` | The expression of that name under `define`. |
| `{ "join": [a, b], "with": " " }` | The values that are not blank, joined. A space when `with` is not given. |
| `{ "first": [a, b] }` | The first value that is not blank. |
| `{ "map": a, "to": { "Visa": "card" }, "else": "keep" }` | The value the list gives for `a`, compared without case. `else` says what becomes of a value not in the list: `"fail"` sets the row aside and is the default, `"keep"` passes the value on, `"blank"` leaves it empty and counts it, and an expression gives its value. A blank stays blank. |
| `{ "split": a, "by": ",", "take": 0 }` | One part of the value split at `by`: `0` the first, `-1` the last. |
| `{ "match": a, "pattern": "^(\\w+)", "group": 1, "flags": "i" }` | What a regular expression finds, or blank. |
| `{ "replace": a, "pattern": "\\s+", "with": " " }` | The value with every match replaced. |
| `{ "name": a, "part": "first" }` | The first or last name of a full name, read as DonorOS reads one. Blank when it cannot be told. |
| `{ "id": [a, b], "prefix": "G-", "same": "numbered" }` | An ID made from the values. See below. |
| `{ "lookup": { "in": "people", "where": { "Name": a }, "take": "ID" } }` | A value from a row of another input. See below. |
| `{ "when": condition, "then": a, "else": b }` | `a` when the condition holds, and `b` otherwise. Each is blank when not given. |
| `{ "amount": a, "sign": "negative" }` | The amount with its sign made `"negative"` or `"positive"`, or with `"flip"`, reversed. |
| `{ "if_valid": "email", "from": a }` | The value when it is an email address, and blank otherwise. Also `"amount"` and `"date"`. The report counts what was left blank. |

### What the kit does to a value without being asked

Each field is written in the one form DonorOS reads without a choice, and a value that cannot be read with certainty sets its row aside:

- An amount becomes a plain decimal with two places, such as `1250.50` or `-40.00`. `$1,250.50`, `(40.00)`, and `USD 12` are read. An amount with a stray sign or bracket is not.
- A date becomes `2024-03-04`, read in the order the settings give.
- Yes and no, a payment method, a soft credit type, a kind of note, a country, and a fund's restriction are read by the same words DonorOS reads.
- An email address is written in lower case.
- A value longer than its field holds sets its row aside.

So an amount, a date, or a payment method needs no expression beyond its column, unless the file uses words DonorOS does not know. `donoros-migrate fields` shows the words each field reads.

### An ID where the file has none

DonorOS tells that a record is already on file by its ID from the old system, and the kit requires one for every constituent, gift, and note. A file with no IDs is given them:

```json
"define": {
    "donor_id": { "id": ["Donor", "Email"], "prefix": "C-" }
}
```

The ID is made from the values, compared without case or extra spaces, so the same donor gets the same ID on every row and on every later run. The values themselves cannot be read back from it.

Two rows with the same values get the same ID. For gifts that is usually wrong, since a donor may give the same amount twice in a day: `"same": "numbered"` gives the second `-2`, the third `-3`, in the order of the file. Such IDs hold only while the file's rows keep their order, and a decision should say so.

### A value from another file

```json
{ "lookup": { "in": "people", "where": { "Name": "Donor" }, "take": "ID", "missing": "fail" } }
```

This finds the row of the input `people` whose `Name` is this row's `Donor`, and takes its `ID`. `missing` says what happens when no row is found: `"blank"`, the default, or `"fail"`, which sets the row aside. A value that two rows match sets the row aside, unless `"several": "first"` says to take the first.

## Conditions

| Form | Holds when |
| --- | --- |
| `{ "col": "Type", "is": "Pledge" }` | The cell is that value, compared without case or extra spaces. Punctuation counts: `A_B` is not `AB`. |
| `{ "col": "Type", "in": ["Pledge", "Grant"] }` | The cell is one of them. |
| `{ "col": "Date", "blank": true }` | The cell is empty. `false` for a cell that is filled. |
| `{ "col": "Donor", "matches": " (&|and) ", "flags": "i" }` | A regular expression finds a match. |
| `{ "col": "Amount", "amount": "negative" }` | The cell is an amount below zero. Also `"positive"`, `"zero"`, and `"unreadable"`. |
| `{ "of": expression, "is": "x" }` | As above, about any expression in place of a column. |
| `{ "all": [c1, c2] }`, `{ "any": [c1, c2] }`, `{ "not": c }` | All hold, any holds, or the one does not. |

## What DonorOS expects of each kind

- **Constituents.** A person has a first and last name, or a full name the kit can split. An organization has `type` set to `organization` and a name. A row that names two people is set aside: give each a row through `each`, with the same `household_key` to keep them together. A row that is a household and names nobody is set aside. A person's row may name the organization they belong to, by `affiliation_legacy_id` or `affiliation`, with an `affiliation_role` and an `affiliation_title`. An organization's name on a person's row is read the same way. The kit writes such people after every other constituent, because DonorOS finds an organization only on file or on a row above its people, and it counts those whose organization is not among the constituents written: DonorOS brings such a person in without it. `household_role` says who a person is in their household: primary, spouse, child, or other.
- **Gifts.** Each has an ID, an amount, a date, and its donor, by `constituent_legacy_id` or by email address. Rows that share an ID are the parts of one gift given to several funds: they agree on the donor, the date, and the payment method, and a problem with one holds every part back.
- **Refunds.** A refund is a gift row with a negative amount, an ID of its own, and the ID of the gift it refunds in `refund_of_legacy_gift_id`. A system that lists refunds as positive amounts with a type needs `{ "amount": "Amount", "sign": "negative" }`. The kit writes refunds after every gift.
- **Soft credits.** One to a row: `soft_credit_legacy_id` with a `soft_credit_type`.
- **Notes.** Each has an ID, the constituent it is about, a date, and its text.
- **Funds and campaigns.** A gift names its fund by `fund_legacy_id` or by `fund`, the name, and its campaign the same way. A name that two campaigns share cannot be used to name one.

DonorOS does not import pledges, recurring plans, event registrations, or memberships. Leave such rows out with a rule that says so, and bring their payments over as gifts.

## Decisions

A decision is a choice the mapping rests on that the files cannot settle: which way round the dates are, what becomes of a couple in one row, whether a negative amount is a refund. Each is asked in plain words, with what the files show and the options, and the mapping must agree with the option chosen.

```json
{
    "id": "pledges",
    "question": "The gifts file holds pledges beside gifts. DonorOS does not import pledges. What becomes of them?",
    "evidence": "Gift Type is \"Pledge\" on 212 rows and \"Pledge Payment\" on 1,904.",
    "options": [
        { "key": "payments-only", "label": "Leave the pledges out, and bring each payment in as a gift." },
        { "key": "stop", "label": "Stop: we need pledges, and will keep them elsewhere first." }
    ],
    "choice": null,
    "why": "",
    "covers": ["inputs.gifts.leave_out[0]"]
}
```

`choice` is `null` until a person has answered. An open decision holds the build back. Whoever writes the manifest records the question and never answers it for the organization: the answer is the organization's, and `donoros-migrate approve` shows every answer to the person who signs.

Raise a decision whenever the mapping assumes something. An assumption nobody was asked about is the fault this file exists to prevent.

The kit knows the places where a mapping most often takes something to be so:

- a rule that leaves rows out;
- a `map`, which reads a file's words as others;
- an `if_valid`, which leaves a value blank;
- an `each` that writes more than one record from a row;
- an output that takes rows for refunds;
- a date, a yes-or-no, or a role in a household or at an organization given to every row as a fixed value;
- a yes-or-no or a role that a `when` decides: whether someone may be contacted, and who they are to a household, are seldom the mapping's to say.

`covers` names the places a decision settles, each by its path in the manifest: `inputs.gifts.leave_out[0]`, `outputs[2].each`, `outputs[3].fields.payment_method`, `define.method`. A path also covers what follows it after a dot, so `outputs[2]` covers the whole output and `inputs.gifts` every rule of that input. `donoros-migrate check` lists each such place that no decision covers, with its path, and `donoros-migrate approve` shows the same list to the person who signs. The list does not hold the build back: a person who writes their own mapping has already decided. A mapping written for someone else should leave it empty.

## What a trial run tells you

`donoros-migrate check` reads every row and writes no file to import. It prints:

- for each input, the rows read, taken up, and left out by each rule, and for an input with `amount`, what its amounts come to and whether the money ties;
- for each output, the rows written and set aside, with each reason, its rows, and for gifts its money;
- for each kind of record, what the rows written say in a field that takes one of DonorOS's own words, such as `Do not email: "no" on 412, "yes" on 38`: read it to see that a rule marked as many as the person expects;
- how many gifts are made of rows that share an ID, and whether any names one fund twice, which is also what a gift entered twice looks like;
- what the mapping takes to be so that no decision covers;
- what holds the build back.

It also writes the rows it set aside, with the reason beside each, to `set-aside` in the records folder, so that a person can look at them before approving.

It ends with status 0 when the manifest could be read, whatever it found, and with status 1 when the manifest itself is at fault.

Details that are easy to miss:

- A row left out by a rule is left out of every output, a `distinct` one included. So a donor whose every row is left out, in a file with a row for each gift, is not written. A row that two rules would leave out is counted under the first.
- A fixed date, such as `{ "value": "31/12/2024" }`, is read in the order `settings.date_order` gives, as a date in a column is.
- In `each`, a later record starts from the output's `fields`. A field it does not name keeps the output's expression: give it `{ "value": "" }` to leave it blank.
- A refund is checked against the gifts being written: one whose gift is missing or set aside is set aside with it.
- A gift with no `fund` takes the fund the person chooses for the import, or the organization's default fund. One with no `payment_method` takes the method chosen for the import, or "other".
- `acknowledged` left blank means the gift still waits for a receipt in DonorOS. Gifts that were thanked from the old system should say yes.
- `household_key` may be blank: a person with none gets a household of their own, and an organization never has one.
- `household_role` may be blank: DonorOS guesses no role. The person joins the household as another member, the import's page counts the households where nobody was said to be the main member, and a person sets it right there. Say who is `primary` only when the file or the organization says so.
- A gift names its `campaign` by the campaign's name, or by its ID under `campaign_legacy_id`.

## Approval

`donoros-migrate approve` is run by a person at a terminal. It shows the decisions and the counts, and records the person's name against a fingerprint of the manifest and of each exported file. Change the manifest or a file, and the approval no longer holds. `donoros-migrate build` writes nothing without it.
