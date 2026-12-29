<?php

declare(strict_types=1);

/*
 * Writes spec/donoros-import.json and spec/vectors.json from a checkout of
 * DonorOS, so that the kit reads a value exactly as DonorOS's import does.
 *
 *     php scripts/sync-from-donoros.php /path/to/DonorOS
 *
 * The first file holds what the import reads: its fields, the headers each
 * is commonly found under, its limits, and the words it knows, and
 * src/spec-data.js is the same as a module. The second holds values and
 * what DonorOS's own parser makes of each, which the kit's tests hold its
 * JavaScript to. Run it at each DonorOS release and commit
 * what changes.
 *
 * It reads code only. The database is pointed at an empty one in memory, so
 * no installation's records are opened.
 */

use App\Enums\ImportDateOrder;
use App\Enums\ImportType;
use App\Enums\PaymentMethod;
use App\Enums\SoftCreditType;
use App\Services\Imports\ConstituentRowInterpreter;
use App\Services\Imports\CsvFileReader;
use App\Services\Imports\GiftRowInterpreter;
use App\Services\Imports\GiftRowParts;
use App\Services\Imports\ImportFieldCatalog;
use App\Services\Imports\ImportValueParser;
use App\Services\Imports\NoteRowInterpreter;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Console\Kernel;

$donoros = $argv[1] ?? null;

if ($donoros === null || ! is_file("{$donoros}/artisan")) {
    fwrite(STDERR, "Give the path to a checkout of DonorOS.\n");
    exit(1);
}

foreach (['DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => ':memory:', 'DONOROS_ENABLED_EXTENSIONS' => '', 'DONOROS_DEMO_MODE' => 'false'] as $name => $value) {
    putenv("{$name}={$value}");
    $_ENV[$name] = $_SERVER[$name] = $value;
}

$kit = dirname(__DIR__);
chdir($donoros);

require "{$donoros}/vendor/autoload.php";

$app = require "{$donoros}/bootstrap/app.php";
$app->make(Kernel::class)->bootstrap();

$catalog = $app->make(ImportFieldCatalog::class);
$parser = $app->make(ImportValueParser::class);

/** A private constant of a class, with any enum it holds as the enum's value. */
$constant = function (string $class, string $name): mixed {
    $value = (new ReflectionClassConstant($class, $name))->getValue();
    $plain = fn (mixed $item): mixed => $item instanceof BackedEnum ? $item->value : $item;

    return is_array($value) ? array_map(fn (mixed $item): mixed => is_array($item) ? array_map($plain, $item) : $plain($item), $value) : $plain($value);
};

$fields = [];

foreach (ImportType::cases() as $type) {
    $fields[$type->value] = array_map(
        fn ($field): array => ['key' => $field->key, 'label' => $field->label, 'aliases' => $field->aliases],
        $catalog->fields($type),
    );
}

$labels = fn (array $cases): array => array_column(array_map(fn ($case): array => [$case->value, $case->getLabel()], $cases), 1, 0);

$spec = [
    'format' => 'donoros-import',
    'donoros_version' => config('donoros.version'),
    'kinds' => array_map(fn (ImportType $type): string => $type->value, ImportType::cases()),
    'fields' => $fields,
    'file' => [
        'max_bytes' => CsvFileReader::MAX_BYTES,
        'max_rows' => CsvFileReader::MAX_ROWS,
        'max_columns' => CsvFileReader::MAX_COLUMNS,
    ],
    'gift_parts_most' => GiftRowParts::MOST,
    'words' => [
        'yes' => $constant(ImportValueParser::class, 'YES'),
        'no' => $constant(ImportValueParser::class, 'NO'),
        'out_of_use' => $constant(ImportValueParser::class, 'OUT_OF_USE'),
        'in_use' => $constant(ImportValueParser::class, 'IN_USE'),
        'payment_methods' => $constant(ImportValueParser::class, 'PAYMENT_METHODS'),
        'countries' => $constant(ImportValueParser::class, 'COUNTRIES'),
        'soft_credit_types' => $constant(GiftRowInterpreter::class, 'SOFT_CREDIT_TYPES'),
        'individual' => $constant(ConstituentRowInterpreter::class, 'INDIVIDUAL'),
        'household' => $constant(ConstituentRowInterpreter::class, 'HOUSEHOLD'),
        'organization' => $constant(ConstituentRowInterpreter::class, 'ORGANIZATION'),
        'note_types' => $constant(NoteRowInterpreter::class, 'TYPES'),
        'household_roles' => $constant(ConstituentRowInterpreter::class, 'HOUSEHOLD_ROLES'),
        'affiliation_roles' => $constant(ConstituentRowInterpreter::class, 'AFFILIATION_ROLES'),
    ],
    'values' => [
        'payment_methods' => $labels(PaymentMethod::cases()),
        'soft_credit_types' => $labels(SoftCreditType::cases()),
    ],
    'limits' => [
        'legacy_id' => $constant(GiftRowInterpreter::class, 'LEGACY_ID_LIMIT'),
        'check_number' => $constant(GiftRowInterpreter::class, 'CHECK_NUMBER_LIMIT'),
        'note_subject' => $constant(NoteRowInterpreter::class, 'SUBJECT_LIMIT'),
        'constituents' => array_map(fn (array $limit): int => $limit[1], $constant(ConstituentRowInterpreter::class, 'LIMITS')),
        'address' => array_map(fn (array $limit): int => $limit[1], $constant(ConstituentRowInterpreter::class, 'ADDRESS_LIMITS')),
    ],
];

$today = CarbonImmutable::create(2026, 6, 30);

$money = [
    '$1,250.00', '1250', '1,250', '$50', '50.5', '50.555', '1,25', '(40.00)', '-40', '40-', '- $40.00', 'USD 100.00', '100.00 EUR', 'EUR100', '0', '0.00',
    '', ' ', 'abc', '12 34', '1.250,00', '1 250', '$ 1,250', '.50', '5.', '1,250,000.01', '12345678901234', '00012.30', '+5', '($1,250.00)', '-0.01', '1e3',
    "1\u{00A0}250", '50 %', '$-5', '(5', '5)', '--5', 'CAD 12', 'cad 12.5', '12 usd',
];

$dates = [
    '2024-03-15', '3/15/2024', '3/15/24', '15/3/2024', '03-15-2024', '2024/03/15', '20240315', 'March 15, 2024', 'Mar 15 2024', '15-Mar-2024', '15 March 2024',
    'Sept 5, 2023', 'sep 5th, 2023', '45000', '19999', '2024-02-30', '13/13/2024', '2/29/2023', '2/29/2024', '1/2/99', '1/2/30', '1/2/26', '1/2/27',
    '2024-03-15 14:30', '2024-03-15T14:30:00Z', '3/15/2024 2:30 PM', '3/15/2024 12:00:00 AM', '2024-03-15T00:00:00.000+00:00', '', 'yesterday', '2024-3-5',
    '5.3.2024', '1899-01-01', '2201-01-01', 'December 2024', '12/2024', '2024', '3/15', '15 Mar 24', "3/15/2024\n",
];

$words = ['yes', 'Y', 'TRUE', 't', '1', 'x', 'X', 'on', 'checked', '✓', 'no', 'N', 'false', '0', 'off', '', 'maybe', ' Yes ', '2', 'unchecked', 'Yes.'];

$methods = [
    'Check', 'check', 'CHK', 'Personal Check', 'Credit Card', 'credit-card', 'Visa', 'AMEX', 'ACH', 'EFT', 'Bank Transfer', 'Cash', 'DAF', 'Donor Advised Fund',
    'Stock', 'Securities', 'In-Kind', 'in_kind', 'Gift in Kind', 'Other', 'PayPal', 'Venmo', 'Online', 'Wire', 'Money Order', 'Crypto', 'Bitcoin', 'Pledge',
    '', 'card', 'ach', 'In Kind', 'IRA', 'Payroll',
];

$keys = ['First Name', 'first_name', 'FirstName', ' E-mail  Address ', 'Zip/Postal Code', 'Montréal', 'Straße 5', 'ID#', '', '年月日'];

$countries = ['US', 'us', 'USA', 'United States', 'U.S.A.', 'Canada', 'UK', 'England', 'Deutschland', 'Germany', '', 'XX', 'usa.', 'Puerto Rico', 'CAN'];

$postal = [['2134', 'US'], ['02134', 'US'], ['21341234', 'US'], ['2134-1234', 'US'], ['02134-1234', 'US'], ['K1A 0B1', 'CA'], ['123', 'US'], ['12', 'US'], ['1234', 'CA'], [' 90210 ', 'US'], ['902101234', 'US']];

$names = ['Ada Lovelace', 'Lovelace, Ada', 'Ada', '', 'Mary Ann Evans', 'Evans, Mary Ann', ' Ada  Lovelace ', 'de la Cruz, Juan', ','];

$headers = [
    'constituents' => [
        ['Donor ID', 'First Name', 'Last Name', 'Email', 'Work Email', 'Home Phone', 'Mobile', 'Address', 'City', 'State', 'Zip', 'Deceased'],
        ['ID', 'Name', 'Organization', 'Type', 'Email 1', 'Email 2', 'Phone 1', 'Phone 2', 'Street', 'Apt', 'Postal Code', 'Country'],
        ['Constituent Number', 'Title', 'Given Name', 'Surname', 'Spouse', 'Do Not Mail', 'No Email', 'Household ID', 'Notes'],
        ['legacy_id', 'first_name', 'last_name', 'email', 'other_emails', 'postal_code'],
    ],
    'gifts' => [
        ['Gift ID', 'Donor ID', 'Date', 'Amount', 'Fund', 'Campaign', 'Payment Type', 'Gift Type', 'Check Number', 'Notes'],
        ['Transaction ID', 'Account Number', 'Gift Date', 'Gift Amount', 'Appeal', 'Method', 'Reference', 'Soft Credit To', 'Soft Credit Amount', 'Refund Of'],
        ['Email', 'First Name', 'Last Name', 'Donation', 'Donation Date', 'Designation', 'Anonymous', 'Acknowledged', 'FMV', 'Currency'],
        ['Id', 'Total', 'Received', 'Type', 'Fund ID', 'Campaign ID', 'Comment', 'Description', 'Deductible Amount'],
    ],
    'funds' => [['Fund ID', 'Fund', 'Code', 'GL Account', 'Type', 'Status', 'Notes'], ['Name', 'Restricted', 'Inactive', 'Purpose']],
    'campaigns' => [['Appeal ID', 'Appeal', 'Appeal Code', 'Start Date', 'End Date', 'Goal', 'Parent Campaign'], ['Campaign', 'Starts', 'Ends', 'Target', 'Status']],
    'notes' => [['Note ID', 'Donor ID', 'Date', 'Type', 'Subject', 'Note'], ['Email', 'Contact Date', 'Channel', 'Summary', 'Details', 'Created']],
];

$vectors = [
    'today' => $today->toDateString(),
    'money' => array_map(fn (string $value): array => [$value, $parser->money($value)], $money),
    'date_month_first' => array_map(fn (string $value): array => [$value, $parser->date($value, ImportDateOrder::MonthFirst, $today)], $dates),
    'date_day_first' => array_map(fn (string $value): array => [$value, $parser->date($value, ImportDateOrder::DayFirst, $today)], $dates),
    'boolean' => array_map(fn (string $value): array => [$value, $parser->boolean($value)], $words),
    'payment_method' => array_map(fn (string $value): array => [$value, $parser->paymentMethod($value)?->value], $methods),
    'key' => array_map(fn (string $value): array => [$value, $parser->key($value)], $keys),
    'country' => array_map(fn (string $value): array => [$value, $parser->country($value)], $countries),
    'postal_code' => array_map(fn (array $pair): array => [$pair, $parser->postalCode(...$pair)], $postal),
    'name' => array_map(fn (string $value): array => [$value, $parser->name($value)], $names),
    'date_order' => array_map(
        fn (array $values): array => [$values, $parser->dateOrder($values)?->value],
        [['3/15/2024', '4/1/2024'], ['15/3/2024', '1/4/2024'], ['1/2/2024', '3/4/2024'], ['15/3/2024', '3/15/2024'], ['2024-03-15'], []],
    ),
    'suggest' => [],
];

foreach ($headers as $type => $lists) {
    foreach ($lists as $list) {
        $vectors['suggest'][] = [$type, $list, (object) $catalog->suggest(ImportType::from($type), $list)];
    }
}

$write = function (string $path, array $data): void {
    file_put_contents($path, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)."\n");
    fwrite(STDERR, "Wrote {$path}\n");
};

$write("{$kit}/spec/donoros-import.json", $spec);
$write("{$kit}/spec/vectors.json", $vectors);

// The same spec as a module, for a browser and for Node alike.
file_put_contents(
    "{$kit}/src/spec-data.js",
    "// Written by scripts/sync-from-donoros.php from DonorOS {$spec['donoros_version']}. Do not edit: run the script.\n"
    .'export default '.json_encode($spec, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR).";\n",
);
fwrite(STDERR, "Wrote {$kit}/src/spec-data.js\n");
