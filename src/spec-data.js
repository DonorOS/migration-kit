// Written by scripts/sync-from-donoros.php from DonorOS 1.9.0. Do not edit: run the script.
export default {
    "format": "donoros-import",
    "donoros_version": "1.9.0",
    "kinds": [
        "funds",
        "campaigns",
        "constituents",
        "gifts",
        "notes"
    ],
    "fields": {
        "funds": [
            {
                "key": "legacy_id",
                "label": "Legacy ID",
                "aliases": [
                    "id",
                    "legacy id",
                    "fund id",
                    "fund number",
                    "fund no",
                    "record id",
                    "external id",
                    "old id"
                ]
            },
            {
                "key": "name",
                "label": "Name",
                "aliases": [
                    "name",
                    "fund",
                    "fund name",
                    "title"
                ]
            },
            {
                "key": "code",
                "label": "Code",
                "aliases": [
                    "code",
                    "fund code",
                    "short code",
                    "abbreviation"
                ]
            },
            {
                "key": "gl_code",
                "label": "GL code",
                "aliases": [
                    "gl code",
                    "gl",
                    "gl account",
                    "gl number",
                    "general ledger",
                    "account",
                    "account code",
                    "account number"
                ]
            },
            {
                "key": "restriction",
                "label": "Restricted or unrestricted",
                "aliases": [
                    "restriction",
                    "restricted",
                    "restriction type",
                    "fund type",
                    "type"
                ]
            },
            {
                "key": "description",
                "label": "Description",
                "aliases": [
                    "description",
                    "purpose",
                    "notes",
                    "note"
                ]
            },
            {
                "key": "archived",
                "label": "Archived",
                "aliases": [
                    "archived",
                    "is archived",
                    "inactive",
                    "is inactive",
                    "closed",
                    "retired"
                ]
            },
            {
                "key": "active",
                "label": "In use",
                "aliases": [
                    "active",
                    "is active",
                    "in use",
                    "status"
                ]
            }
        ],
        "campaigns": [
            {
                "key": "legacy_id",
                "label": "Legacy ID",
                "aliases": [
                    "id",
                    "legacy id",
                    "campaign id",
                    "campaign number",
                    "campaign no",
                    "appeal id",
                    "appeal number",
                    "record id",
                    "external id",
                    "old id"
                ]
            },
            {
                "key": "name",
                "label": "Name",
                "aliases": [
                    "name",
                    "campaign",
                    "campaign name",
                    "campaign title",
                    "appeal",
                    "appeal name",
                    "title"
                ]
            },
            {
                "key": "code",
                "label": "Code",
                "aliases": [
                    "code",
                    "campaign code",
                    "appeal code",
                    "short code"
                ]
            },
            {
                "key": "parent_legacy_id",
                "label": "Part of: the campaign's legacy ID",
                "aliases": [
                    "parent id",
                    "parent campaign id",
                    "parent legacy id"
                ]
            },
            {
                "key": "parent",
                "label": "Part of: the campaign's name or code",
                "aliases": [
                    "parent",
                    "parent campaign",
                    "parent name",
                    "part of"
                ]
            },
            {
                "key": "starts_on",
                "label": "Starts",
                "aliases": [
                    "start",
                    "start date",
                    "starts",
                    "starts on",
                    "begin date",
                    "begins"
                ]
            },
            {
                "key": "ends_on",
                "label": "Ends",
                "aliases": [
                    "end",
                    "end date",
                    "ends",
                    "ends on",
                    "finish date"
                ]
            },
            {
                "key": "goal",
                "label": "Goal",
                "aliases": [
                    "goal",
                    "goal amount",
                    "target",
                    "target amount"
                ]
            },
            {
                "key": "description",
                "label": "Description",
                "aliases": [
                    "description",
                    "notes",
                    "note"
                ]
            },
            {
                "key": "archived",
                "label": "Archived",
                "aliases": [
                    "archived",
                    "is archived",
                    "inactive",
                    "is inactive",
                    "closed",
                    "retired"
                ]
            },
            {
                "key": "active",
                "label": "In use",
                "aliases": [
                    "active",
                    "is active",
                    "in use",
                    "status"
                ]
            }
        ],
        "constituents": [
            {
                "key": "legacy_id",
                "label": "Legacy ID",
                "aliases": [
                    "id",
                    "legacy id",
                    "constituent id",
                    "constituent number",
                    "constituent no",
                    "donor id",
                    "donor number",
                    "donor no",
                    "contact id",
                    "account id",
                    "account number",
                    "account no",
                    "record id",
                    "customer id",
                    "member id",
                    "external id",
                    "old id"
                ]
            },
            {
                "key": "type",
                "label": "Individual or organization",
                "aliases": [
                    "type",
                    "constituent type",
                    "record type",
                    "donor type",
                    "account type",
                    "contact type"
                ]
            },
            {
                "key": "prefix",
                "label": "Prefix",
                "aliases": [
                    "prefix",
                    "title",
                    "name prefix",
                    "honorific"
                ]
            },
            {
                "key": "first_name",
                "label": "First name",
                "aliases": [
                    "first name",
                    "first",
                    "fname",
                    "given name",
                    "forename",
                    "forenames",
                    "first names",
                    "given names"
                ]
            },
            {
                "key": "middle_name",
                "label": "Middle name",
                "aliases": [
                    "middle name",
                    "middle",
                    "mname",
                    "middle initial",
                    "mi"
                ]
            },
            {
                "key": "last_name",
                "label": "Last name",
                "aliases": [
                    "last name",
                    "last",
                    "lname",
                    "surname",
                    "family name"
                ]
            },
            {
                "key": "suffix",
                "label": "Suffix",
                "aliases": [
                    "suffix",
                    "name suffix"
                ]
            },
            {
                "key": "full_name",
                "label": "Full name",
                "aliases": [
                    "name",
                    "full name",
                    "donor name",
                    "constituent name",
                    "contact name",
                    "display name"
                ]
            },
            {
                "key": "organization_name",
                "label": "Organization name",
                "aliases": [
                    "organization",
                    "organization name",
                    "organisation",
                    "organisation name",
                    "org",
                    "org name",
                    "company",
                    "company name",
                    "business",
                    "business name"
                ]
            },
            {
                "key": "household_key",
                "label": "Household ID",
                "aliases": [
                    "household id",
                    "household number",
                    "household no",
                    "household",
                    "family id",
                    "hh id"
                ]
            },
            {
                "key": "household_role",
                "label": "Role in the household",
                "aliases": [
                    "household role",
                    "role in household",
                    "household member role",
                    "household position",
                    "hh role",
                    "relationship to head of household",
                    "relationship to household",
                    "household relationship"
                ]
            },
            {
                "key": "affiliation_legacy_id",
                "label": "Their organization's legacy ID",
                "aliases": [
                    "affiliation id",
                    "affiliated organization id",
                    "employer id",
                    "employer account id",
                    "parent organization id",
                    "parent account id"
                ]
            },
            {
                "key": "affiliation",
                "label": "Their organization",
                "aliases": [
                    "affiliation",
                    "affiliated organization",
                    "employer",
                    "employer name",
                    "workplace",
                    "place of work",
                    "works for",
                    "works at"
                ]
            },
            {
                "key": "affiliation_role",
                "label": "Role at their organization",
                "aliases": [
                    "affiliation role",
                    "affiliation type",
                    "organization role",
                    "role at organization"
                ]
            },
            {
                "key": "affiliation_title",
                "label": "Title at their organization",
                "aliases": [
                    "affiliation title",
                    "job title",
                    "position",
                    "occupation title",
                    "professional title",
                    "business title"
                ]
            },
            {
                "key": "email",
                "label": "Email",
                "aliases": [
                    "email",
                    "email address",
                    "primary email",
                    "home email",
                    "work email",
                    "email 1",
                    "email1"
                ]
            },
            {
                "key": "phone",
                "label": "Phone",
                "aliases": [
                    "phone",
                    "phone number",
                    "telephone",
                    "primary phone",
                    "main phone",
                    "home phone",
                    "mobile",
                    "mobile phone",
                    "cell",
                    "cell phone",
                    "work phone",
                    "phone 1",
                    "phone1",
                    "tel",
                    "tel no",
                    "tel number",
                    "telephone number",
                    "telephone no"
                ]
            },
            {
                "key": "other_emails",
                "label": "More email addresses (imported only when Email is blank)",
                "aliases": [
                    "email 2",
                    "email2",
                    "second email",
                    "secondary email",
                    "other email",
                    "other emails",
                    "alternate email",
                    "alt email"
                ]
            },
            {
                "key": "other_phones",
                "label": "More phone numbers (imported only when Phone is blank)",
                "aliases": [
                    "phone 2",
                    "phone2",
                    "second phone",
                    "secondary phone",
                    "other phone",
                    "other phones",
                    "alternate phone",
                    "alt phone"
                ]
            },
            {
                "key": "address_line1",
                "label": "Street address",
                "aliases": [
                    "address",
                    "address 1",
                    "address line 1",
                    "street",
                    "street address",
                    "street 1",
                    "mailing address",
                    "mailing street",
                    "home address",
                    "addr",
                    "addr 1"
                ]
            },
            {
                "key": "address_line2",
                "label": "Address line 2",
                "aliases": [
                    "address 2",
                    "address line 2",
                    "street 2",
                    "apt",
                    "apartment",
                    "suite",
                    "unit",
                    "addr 2"
                ]
            },
            {
                "key": "city",
                "label": "City",
                "aliases": [
                    "city",
                    "town",
                    "city town",
                    "mailing city"
                ]
            },
            {
                "key": "region",
                "label": "State or province",
                "aliases": [
                    "state",
                    "province",
                    "state province",
                    "state or province",
                    "state region",
                    "region",
                    "st",
                    "mailing state",
                    "mailing state province"
                ]
            },
            {
                "key": "postal_code",
                "label": "Postal code",
                "aliases": [
                    "zip",
                    "zip code",
                    "postal code",
                    "postcode",
                    "postal",
                    "zip postal code",
                    "zip postal",
                    "postal zip code",
                    "postal zip",
                    "mailing zip",
                    "mailing zip postal code",
                    "mailing postal code"
                ]
            },
            {
                "key": "country",
                "label": "Country",
                "aliases": [
                    "country",
                    "country code",
                    "mailing country"
                ]
            },
            {
                "key": "do_not_email",
                "label": "Do not email",
                "aliases": [
                    "do not email",
                    "no email",
                    "email opt out",
                    "opt out email",
                    "unsubscribed"
                ]
            },
            {
                "key": "do_not_mail",
                "label": "Do not mail",
                "aliases": [
                    "do not mail",
                    "no mail",
                    "mail opt out",
                    "opt out mail"
                ]
            },
            {
                "key": "do_not_call",
                "label": "Do not call",
                "aliases": [
                    "do not call",
                    "no call",
                    "do not phone",
                    "no phone",
                    "phone opt out"
                ]
            },
            {
                "key": "deceased",
                "label": "Deceased",
                "aliases": [
                    "deceased",
                    "is deceased"
                ]
            }
        ],
        "gifts": [
            {
                "key": "constituent_legacy_id",
                "label": "Constituent's legacy ID",
                "aliases": [
                    "constituent id",
                    "constituent number",
                    "constituent no",
                    "donor id",
                    "donor number",
                    "donor no",
                    "contact id",
                    "account id",
                    "account number",
                    "account no",
                    "customer id",
                    "member id",
                    "legacy id"
                ]
            },
            {
                "key": "email",
                "label": "Constituent's email",
                "aliases": [
                    "email",
                    "email address",
                    "donor email",
                    "primary email"
                ]
            },
            {
                "key": "first_name",
                "label": "First name",
                "aliases": [
                    "first name",
                    "first",
                    "fname",
                    "given name"
                ]
            },
            {
                "key": "last_name",
                "label": "Last name",
                "aliases": [
                    "last name",
                    "last",
                    "lname",
                    "surname"
                ]
            },
            {
                "key": "legacy_gift_id",
                "label": "Gift's legacy ID",
                "aliases": [
                    "gift id",
                    "gift number",
                    "gift no",
                    "donation id",
                    "donation number",
                    "transaction id",
                    "transaction number",
                    "record id",
                    "id",
                    "transaction no",
                    "transaction ref",
                    "transaction reference",
                    "txn id",
                    "txn number",
                    "txn no",
                    "txn ref"
                ]
            },
            {
                "key": "amount",
                "label": "Amount",
                "aliases": [
                    "amount",
                    "gift amount",
                    "gift amt",
                    "amt",
                    "donation",
                    "donation amount",
                    "total",
                    "total amount",
                    "gift",
                    "amount received",
                    "received amount",
                    "paid amount"
                ]
            },
            {
                "key": "currency",
                "label": "Currency",
                "aliases": [
                    "currency",
                    "currency code",
                    "gift currency",
                    "transaction currency"
                ]
            },
            {
                "key": "gift_date",
                "label": "Gift date",
                "aliases": [
                    "date",
                    "gift date",
                    "donation date",
                    "contribution date",
                    "date received",
                    "received date",
                    "received",
                    "transaction date",
                    "date of gift",
                    "payment date",
                    "donated at",
                    "close date",
                    "txn date",
                    "trans date"
                ]
            },
            {
                "key": "payment_method",
                "label": "Payment method",
                "aliases": [
                    "payment method",
                    "method",
                    "payment type",
                    "pay method",
                    "tender",
                    "tender type",
                    "gift type",
                    "type",
                    "payment"
                ]
            },
            {
                "key": "check_number",
                "label": "Check or reference number",
                "aliases": [
                    "check number",
                    "check no",
                    "check num",
                    "check",
                    "cheque number",
                    "reference",
                    "reference number",
                    "ref",
                    "ref number",
                    "check reference number",
                    "cheque no",
                    "cheque num",
                    "cheque"
                ]
            },
            {
                "key": "fund",
                "label": "Fund",
                "aliases": [
                    "fund",
                    "fund name",
                    "fund code",
                    "gl code",
                    "gl",
                    "gl account",
                    "general ledger",
                    "designation"
                ]
            },
            {
                "key": "fund_legacy_id",
                "label": "Fund's legacy ID",
                "aliases": [
                    "fund id",
                    "fund number",
                    "fund no",
                    "fund legacy id"
                ]
            },
            {
                "key": "campaign",
                "label": "Campaign",
                "aliases": [
                    "campaign",
                    "campaign name",
                    "campaign title",
                    "campaign code",
                    "appeal",
                    "appeal name",
                    "appeal code"
                ]
            },
            {
                "key": "campaign_legacy_id",
                "label": "Campaign's legacy ID",
                "aliases": [
                    "campaign id",
                    "campaign number",
                    "campaign no",
                    "appeal id",
                    "appeal number",
                    "campaign legacy id"
                ]
            },
            {
                "key": "memo",
                "label": "Memo",
                "aliases": [
                    "memo",
                    "note",
                    "notes",
                    "comment",
                    "comments",
                    "gift note",
                    "gift notes",
                    "internal note"
                ]
            },
            {
                "key": "asset_description",
                "label": "Description of a non-cash gift",
                "aliases": [
                    "description",
                    "gift description",
                    "asset description",
                    "item",
                    "item description",
                    "in kind description"
                ]
            },
            {
                "key": "fair_market_value",
                "label": "Value of benefits received",
                "aliases": [
                    "fmv",
                    "fair market value",
                    "benefit",
                    "benefit value",
                    "benefit amount",
                    "value of benefits",
                    "goods and services",
                    "non deductible amount",
                    "nondeductible amount"
                ]
            },
            {
                "key": "tax_deductible",
                "label": "Tax-deductible amount",
                "aliases": [
                    "deductible",
                    "deductible amount",
                    "tax deductible",
                    "tax deductible amount",
                    "receipt amount",
                    "receiptable amount"
                ]
            },
            {
                "key": "acknowledged",
                "label": "Already acknowledged",
                "aliases": [
                    "acknowledged",
                    "acknowledgement sent",
                    "acknowledgment sent",
                    "acknowledgement",
                    "acknowledgment",
                    "ack",
                    "receipted",
                    "receipt sent",
                    "thanked",
                    "thank you sent",
                    "letter sent"
                ]
            },
            {
                "key": "anonymous",
                "label": "Anonymous",
                "aliases": [
                    "anonymous",
                    "is anonymous",
                    "anonymous gift",
                    "anon",
                    "give anonymously"
                ]
            },
            {
                "key": "soft_credit_legacy_id",
                "label": "Soft credit: the constituent's legacy ID",
                "aliases": [
                    "soft credit id",
                    "soft credit constituent id",
                    "soft credit donor id",
                    "soft credit to",
                    "soft credit legacy id",
                    "credited to id"
                ]
            },
            {
                "key": "soft_credit_amount",
                "label": "Soft credit amount",
                "aliases": [
                    "soft credit",
                    "soft credit amount",
                    "soft credit amt",
                    "credited amount"
                ]
            },
            {
                "key": "soft_credit_type",
                "label": "Kind of soft credit",
                "aliases": [
                    "soft credit type",
                    "soft credit kind",
                    "soft credit reason",
                    "credit type"
                ]
            },
            {
                "key": "refund_of_legacy_gift_id",
                "label": "Refund of: the gift's legacy ID",
                "aliases": [
                    "refund of",
                    "refund of gift",
                    "refund of gift id",
                    "refunded gift id",
                    "reverses gift id"
                ]
            }
        ],
        "notes": [
            {
                "key": "legacy_id",
                "label": "Legacy ID",
                "aliases": [
                    "id",
                    "legacy id",
                    "note id",
                    "interaction id",
                    "activity id",
                    "contact report id",
                    "record id",
                    "external id",
                    "old id"
                ]
            },
            {
                "key": "constituent_legacy_id",
                "label": "Constituent's legacy ID",
                "aliases": [
                    "constituent id",
                    "constituent number",
                    "constituent no",
                    "donor id",
                    "donor number",
                    "donor no",
                    "contact id",
                    "account id",
                    "account number",
                    "account no",
                    "customer id",
                    "member id"
                ]
            },
            {
                "key": "email",
                "label": "Constituent's email",
                "aliases": [
                    "email",
                    "email address",
                    "donor email",
                    "primary email"
                ]
            },
            {
                "key": "first_name",
                "label": "First name",
                "aliases": [
                    "first name",
                    "first",
                    "fname",
                    "given name"
                ]
            },
            {
                "key": "last_name",
                "label": "Last name",
                "aliases": [
                    "last name",
                    "last",
                    "lname",
                    "surname"
                ]
            },
            {
                "key": "occurred_on",
                "label": "Date",
                "aliases": [
                    "date",
                    "note date",
                    "contact date",
                    "interaction date",
                    "activity date",
                    "occurred",
                    "occurred on",
                    "date entered",
                    "created",
                    "created date"
                ]
            },
            {
                "key": "type",
                "label": "Kind of contact",
                "aliases": [
                    "type",
                    "kind",
                    "note type",
                    "interaction type",
                    "activity type",
                    "contact type",
                    "channel",
                    "method",
                    "category"
                ]
            },
            {
                "key": "subject",
                "label": "Subject",
                "aliases": [
                    "subject",
                    "title",
                    "summary",
                    "topic",
                    "headline"
                ]
            },
            {
                "key": "body",
                "label": "Note",
                "aliases": [
                    "note",
                    "notes",
                    "body",
                    "text",
                    "description",
                    "details",
                    "comment",
                    "comments",
                    "content"
                ]
            }
        ]
    },
    "file": {
        "max_bytes": 10485760,
        "max_rows": 50000,
        "max_columns": 500
    },
    "gift_parts_most": 50,
    "words": {
        "yes": [
            "yes",
            "y",
            "true",
            "t",
            "1",
            "x",
            "on",
            "checked",
            "✓",
            "✔"
        ],
        "no": [
            "no",
            "n",
            "false",
            "f",
            "0",
            "off",
            "unchecked"
        ],
        "out_of_use": [
            "archived",
            "inactive",
            "closed",
            "retired",
            "ended",
            "discontinued"
        ],
        "in_use": [
            "active",
            "open",
            "current",
            "inuse"
        ],
        "payment_methods": {
            "check": "check",
            "cheque": "check",
            "ck": "check",
            "chk": "check",
            "personalcheck": "check",
            "businesscheck": "check",
            "moneyorder": "check",
            "cashierscheck": "check",
            "cashiercheck": "check",
            "cashierscheque": "check",
            "cash": "cash",
            "currency": "cash",
            "card": "card",
            "creditcard": "card",
            "credit": "card",
            "cc": "card",
            "debitcard": "card",
            "debit": "card",
            "visa": "card",
            "mastercard": "card",
            "amex": "card",
            "americanexpress": "card",
            "discover": "card",
            "creditdebitcard": "card",
            "creditcardonline": "card",
            "creditcardoffline": "card",
            "applepay": "card",
            "googlepay": "card",
            "digitalwallet": "card",
            "ach": "ach",
            "eft": "ach",
            "echeck": "ach",
            "banktransfer": "ach",
            "bank": "ach",
            "bankaccount": "ach",
            "usbankaccount": "ach",
            "bankdraft": "ach",
            "directdebit": "ach",
            "wire": "ach",
            "wiretransfer": "ach",
            "electronicfundstransfer": "ach",
            "daf": "daf",
            "donoradvisedfund": "daf",
            "dafgrant": "daf",
            "dafpay": "daf",
            "stock": "stock",
            "stocks": "stock",
            "securities": "stock",
            "security": "stock",
            "inkind": "in_kind",
            "giftinkind": "in_kind",
            "gik": "in_kind",
            "noncash": "in_kind",
            "other": "other",
            "unknown": "other",
            "online": "other",
            "paypal": "other",
            "venmo": "other",
            "cashapp": "other",
            "zelle": "other",
            "stripe": "other",
            "square": "other",
            "offline": "other",
            "crypto": "other",
            "cryptocurrency": "other"
        },
        "countries": {
            "unitedstates": "US",
            "unitedstatesofamerica": "US",
            "usa": "US",
            "america": "US",
            "canada": "CA",
            "mexico": "MX",
            "unitedkingdom": "GB",
            "uk": "GB",
            "greatbritain": "GB",
            "england": "GB",
            "scotland": "GB",
            "wales": "GB",
            "ireland": "IE",
            "australia": "AU",
            "newzealand": "NZ",
            "germany": "DE",
            "france": "FR",
            "spain": "ES",
            "italy": "IT",
            "netherlands": "NL",
            "switzerland": "CH",
            "sweden": "SE",
            "norway": "NO",
            "denmark": "DK",
            "japan": "JP",
            "india": "IN",
            "israel": "IL",
            "southafrica": "ZA",
            "brazil": "BR",
            "puertorico": "PR"
        },
        "soft_credit_types": {
            "daf": "daf_advisor",
            "donoradvisor": "daf_advisor",
            "advisor": "daf_advisor",
            "employer": "employer_match",
            "match": "employer_match",
            "matchinggift": "employer_match",
            "household": "household_member",
            "spouse": "household_member",
            "partner": "household_member",
            "family": "household_member",
            "peertopeer": "peer_to_peer",
            "p2p": "peer_to_peer",
            "fundraiser": "peer_to_peer",
            "honoree": "tribute",
            "memorial": "tribute"
        },
        "individual": [
            "individual",
            "person",
            "people",
            "ind",
            "i",
            "household",
            "householdaccount",
            "family"
        ],
        "household": [
            "household",
            "householdaccount",
            "family"
        ],
        "organization": [
            "organization",
            "organisation",
            "org",
            "o",
            "company",
            "business",
            "corporation",
            "corporate",
            "foundation",
            "nonprofit",
            "church",
            "group",
            "government",
            "school"
        ],
        "note_types": {
            "call": "call",
            "phone": "call",
            "phonecall": "call",
            "telephone": "call",
            "email": "email",
            "meeting": "meeting",
            "visit": "meeting",
            "inperson": "meeting",
            "note": "note",
            "notes": "note",
            "memo": "note",
            "comment": "note",
            "general": "note",
            "other": "note"
        },
        "household_roles": {
            "primary": "primary",
            "primarymember": "primary",
            "primarycontact": "primary",
            "head": "primary",
            "headofhousehold": "primary",
            "householdhead": "primary",
            "hoh": "primary",
            "self": "primary",
            "spouse": "spouse",
            "partner": "spouse",
            "spousepartner": "spouse",
            "spouseorpartner": "spouse",
            "domesticpartner": "spouse",
            "lifepartner": "spouse",
            "husband": "spouse",
            "wife": "spouse",
            "secondary": "spouse",
            "secondarymember": "spouse",
            "secondarycontact": "spouse",
            "child": "child",
            "son": "child",
            "daughter": "child",
            "stepchild": "child",
            "stepson": "child",
            "stepdaughter": "child",
            "dependent": "child",
            "dependant": "child",
            "other": "other",
            "member": "other",
            "householdmember": "other",
            "parent": "other",
            "mother": "other",
            "father": "other",
            "sibling": "other",
            "brother": "other",
            "sister": "other",
            "grandparent": "other",
            "grandchild": "other",
            "relative": "other",
            "otherrelative": "other",
            "roommate": "other"
        },
        "affiliation_roles": {
            "employee": "employee",
            "staff": "employee",
            "staffmember": "employee",
            "employer": "employee",
            "employment": "employee",
            "worksat": "employee",
            "worksfor": "employee",
            "boardmember": "board_member",
            "board": "board_member",
            "trustee": "board_member",
            "owner": "owner",
            "coowner": "owner",
            "founder": "owner",
            "dafadvisor": "daf_advisor",
            "donoradvisor": "daf_advisor",
            "fundadvisor": "daf_advisor",
            "contact": "contact",
            "contactperson": "contact",
            "maincontact": "contact",
            "primarycontact": "contact",
            "other": "other"
        }
    },
    "values": {
        "payment_methods": {
            "card": "Card",
            "ach": "ACH",
            "check": "Check",
            "cash": "Cash",
            "daf": "Donor-advised fund",
            "stock": "Stock",
            "in_kind": "In kind",
            "other": "Other"
        },
        "soft_credit_types": {
            "daf_advisor": "DAF advisor",
            "employer_match": "Employer match",
            "household_member": "Household member",
            "peer_to_peer": "Peer-to-peer fundraiser",
            "tribute": "Tribute",
            "solicitor": "Solicitor",
            "other": "Other"
        }
    },
    "limits": {
        "legacy_id": 255,
        "check_number": 32,
        "note_subject": 255,
        "constituents": {
            "prefix": 32,
            "first_name": 100,
            "middle_name": 100,
            "last_name": 100,
            "suffix": 32,
            "organization_name": 255,
            "legacy_id": 255,
            "household_key": 255,
            "email": 255,
            "phone": 32,
            "affiliation_legacy_id": 255,
            "affiliation": 255,
            "affiliation_title": 255
        },
        "address": {
            "line1": 255,
            "line2": 255,
            "city": 120,
            "region": 64,
            "postal_code": 20
        }
    }
};
