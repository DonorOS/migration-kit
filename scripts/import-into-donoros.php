<?php

declare(strict_types=1);

/*
 * Imports files the kit built into a scratch DonorOS, through DonorOS's own
 * import actions, and prints what DonorOS made of each row and what the
 * ledger then holds. Each file is imported twice: the second time, every row
 * should be found on file and nothing recorded again.
 *
 * It is the acceptance check for the kit: run it for each example after a
 * DonorOS release, and compare the ledger it prints with the kit's totals.
 *
 *     node scripts/build-example.js examples/crm-export /tmp/out
 *     php scripts/import-into-donoros.php /path/to/DonorOS /tmp/out/ready /tmp/scratch.sqlite
 *
 * The SQLite file is deleted and made again. Never point it at a database in use.
 */

if ($argc !== 4) {
    fwrite(STDERR, "Usage: php scripts/import-into-donoros.php <DonorOS checkout> <ready folder> <scratch SQLite file>\n");
    exit(1);
}

[$script, $donoros, $ready, $database] = $argv;

if (file_exists($database) && ! str_ends_with($database, '.sqlite')) {
    fwrite(STDERR, "The scratch database must be a file ending in .sqlite.\n");
    exit(1);
}

@unlink($database);
touch($database);

foreach ([
    'APP_ENV' => 'testing', 'APP_KEY' => 'base64:'.base64_encode(str_repeat('k', 32)), 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $database,
    'QUEUE_CONNECTION' => 'sync', 'CACHE_STORE' => 'array', 'SESSION_DRIVER' => 'array', 'MAIL_MAILER' => 'array', 'LOG_CHANNEL' => 'stderr',
    'DONOROS_ENABLED_EXTENSIONS' => '', 'DONOROS_DEMO_MODE' => 'false',
] as $key => $value) {
    putenv("{$key}={$value}");
    $_ENV[$key] = $_SERVER[$key] = $value;
}

require $donoros.'/vendor/autoload.php';
$app = require $donoros.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

Illuminate\Support\Facades\Artisan::call('migrate', ['--force' => true]);

$admin = app(App\Actions\Setup\CompleteSetupAction::class)->handle(new App\Actions\Setup\Data\SetupData(
    name: 'Test Admin', email: 'admin@example.org', password: 'a-long-test-password-1', organizationName: 'Example Nonprofit',
));

$files = glob($ready.'/*.csv');
sort($files);

// Twice: the second time, every row should be found on file and nothing recorded again.
foreach ([...$files, ...$files] as $file) {
    preg_match('/^\d-([a-z]+)-\d+\.csv$/', basename($file), $found);
    $type = App\Enums\ImportType::from($found[1]);

    $run = app(App\Actions\Imports\StartImportAction::class)->handle($type, basename($file), file_get_contents($file), $admin);
    $unmatched = array_values(array_filter($run->headers, fn (string $header, int $index): bool => ($run->mapping[$index] ?? null) !== $header, ARRAY_FILTER_USE_BOTH));
    $run = app(App\Actions\Imports\SaveImportMappingAction::class)
        ->handle($run, $run->mapping, App\Actions\Imports\Data\ImportOptionsData::fromArray($run->options))->refresh();

    printf("%s: %d rows; check: %d new, %d on file, %d issues", basename($file), $run->row_count, $run->new_count, $run->match_count, $run->issue_count);

    if ($unmatched !== []) {
        printf('; HEADERS NOT MATCHED: %s', implode(', ', $unmatched));
    }

    foreach ($run->rows()->where('status', 'issue')->orderBy('row_number')->get() as $row) {
        printf("\n    row %d: %s", $row->row_number, $row->message);
    }

    $run = app(App\Actions\Imports\ConfirmImportAction::class)->handle($run, App\Enums\DuplicatePolicy::Skip)->refresh();
    printf("\n    imported: %d created, %d updated, %d skipped, %d failed (%s)\n", $run->created_count, $run->updated_count, $run->skipped_count, $run->failed_count, $run->status->value);

    foreach ($run->rows()->where('status', 'failed')->orderBy('row_number')->get() as $row) {
        printf("    row %d FAILED: %s\n", $row->row_number, $row->message);
    }
}

$db = Illuminate\Support\Facades\DB::connection();
$one = fn (string $sql) => $db->selectOne($sql);

printf("\nLedger: %d posted entries, net %d cents (%d gifts, %d reversals of %d cents)\n",
    $one("select count(*) c from gifts where status = 'posted'")->c,
    $one("select coalesce(sum(amount_cents), 0) c from gifts where status = 'posted'")->c,
    $one("select count(*) c from gifts where status = 'posted' and amount_cents > 0")->c,
    $one("select count(*) c from gifts where status = 'posted' and amount_cents < 0")->c,
    $one("select coalesce(sum(amount_cents), 0) c from gifts where status = 'posted' and amount_cents < 0")->c,
);

foreach ($db->select("select strftime('%Y', gift_date) y, count(*) n, sum(amount_cents) c from gifts where status = 'posted' group by 1 order by 1") as $year) {
    printf("  %s: %d entries, %d cents\n", $year->y, $year->n, $year->c);
}

foreach ($db->select("select f.name, count(*) n, sum(d.amount_cents) c from gift_designations d join funds f on f.id = d.fund_id join gifts g on g.id = d.gift_id where g.status = 'posted' group by f.name order by f.name") as $fund) {
    printf("  fund %s: %d designations, %d cents\n", $fund->name, $fund->n, $fund->c);
}

printf("Constituents: %d (%d individuals, %d organizations) in %d households. Funds: %d. Campaigns: %d. Soft credits: %d. Notes: %d.\n",
    $one('select count(*) c from constituents')->c,
    $one("select count(*) c from constituents where type = 'individual'")->c,
    $one("select count(*) c from constituents where type = 'organization'")->c,
    $one('select count(*) c from households')->c,
    $one('select count(*) c from funds')->c,
    $one('select count(*) c from campaigns')->c,
    $one('select count(*) c from soft_credits')->c,
    $one('select count(*) c from interactions')->c,
);
