<?php
/**
 * Monthly incentives (Bike Surgeon). Rules: Sam's sheets of 17 and 30 Nov 2026 and his rules of 1 Dec (mechanic target 70
 * job cards; a repeat customer goes to the people of the vehicle's earlier job card; the mechanic manager's own scheme on hold).
 * Attendance and punctuality come from attendance. Job cards, feedback calls, the Bike Pharma bills, parts requests, parts list
 * and Daily Order Sheet, and The Moto Lab bills come from the admin panel on this server (its incentives feed: the same numbers
 * as its reports). Sam 2 Dec: all of it by itself, nobody types the counter checks. Only the Bike Pharma manager's margin
 * target, inventory accuracy and reporting score are typed by the owner (the billing has no number for them); the owner may
 * also type a score over a worked-out one, and the mechanic manager the comebacks. Nobody gets an amount without the
 * work behind it. After the month ends the owner approves it; then it is locked.
 * Sam 2 Dec 8:55 IST: the Bike Pharma sales target is ₹5 lakh (his sheet) on the Bike Pharma bills (counter sale and wholesale
 * apart); the owner puts each person in a team (Bike Pharma, Service, The Moto Lab) and a team's manager sees the team;
 * each part pays what it reached (Sam 2 Dec 9:35 IST: no whole-month attendance cut, attendance is its own part; Settings
 * inc_att_gate can still turn a cut on, 0 = off); each month downloads as a PDF per person, team or role (lib/incpdf.php).
 */
if (!defined('APP_ACCESS')) { die('Direct access not permitted'); }
require_once __DIR__ . '/weekoff.php';
require_once __DIR__ . '/incsheet.php';

const BS_MECH_VEHICLES = 70;                 // Sam 1 Dec 18:29 IST: 70 completed job cards (was 100)
const BS_ML_START = 500000;                  // The Moto Lab: the sales incentive starts at the ₹5 lakh target (Settings inc_ml_start)
const BS_ML_STEP = 50000;                    // +1,000 for every full 50,000 more
const BS_ML_MIN = 500000;                    // the minimum target: below it the month shows red
const BS_BACK_DAYS = 15;                     // a vehicle back for a new job card within 15 days = a comeback (billing.js INC_BACK_DAYS)
const BS_COUNTER_TARGET = 200000;            // a Bike Pharma counter's monthly target (the owner can type its own)
const BS_PHARMA_TARGET = 500000;             // Sam's sheet (2 Dec): the Bike Pharma monthly sales target (the owner can type another)
/* The teams (Sam 2 Dec 8:55 IST): the owner picks who is under whom on the Incentives page (Teams); by default a person's team
 * is the one of their incentive type. 'roles' = the attendance admin roles that see the team (its manager's login), 'lead' =
 * the incentive type of its manager. */
const BS_TEAMS = [
    'pharma' => ['label' => 'Bike Pharma', 'roles' => ['bs_pharma_manager', 'bike_pharma_manager'], 'lead' => 'pharma_manager'],
    'service' => ['label' => 'Service', 'roles' => ['mechanic_manager'], 'lead' => 'service_manager'],
    'motolab' => ['label' => 'The Moto Lab', 'roles' => ['motor_lab_manager'], 'lead' => 'motolab_manager'],
];
/* Sam 1 Dec 21:26 IST, the 4 Bike Pharma counters: [counter no. => brands, people]. A counter is its brands (Sam 2 Dec: all
 * automatic, as the billing's Daily Order Sheet is brand-wise): its sales are the parts of its brands sold in the month (counter
 * bills and job card bills), its orders the Daily Order Sheet lines of its brands; its people share them and its one target
 * (₹2 lakh, or the one the owner types on either of them). 'match' = the brand names of the parts list that are this counter's
 * (capitals, see billing.js incBrand). A person is found among the counter staff of attendance by the attendance no., else by
 * the name. */
const BS_COUNTERS = [
    1 => ['brands' => 'Hero / Honda', 'match' => '/\b(HERO|HONDA)\b/', 'people' => [[81, 'Raghu'], [80, 'Anand']]],
    2 => ['brands' => 'Bajaj / TVS', 'match' => '/\b(BAJAJ|TVS)\b/', 'people' => [[17, 'Shoukat Ali'], [52, 'Manjula']]],
    3 => ['brands' => 'Suzuki / Royal Enfield', 'match' => '/\b(SUZUKI|ROYALE?)\b|ENFI/', 'people' => [[56, 'Taslim'], [10, 'Yaseen Khatib']]],
    4 => ['brands' => 'Yamaha / KTM', 'match' => '/\b(YAMAHA|KTM)\b/', 'people' => [[30, 'Nazneen'], [12, 'Nagaraj']]],
];
/** The counter of a brand name of the parts list or of the Daily Order Sheet (0 = none: oil, tyres, other makers). */
function bs_brand_counter(string $brand): int {
    $b = strtoupper(trim(preg_replace('/[^A-Za-z0-9]+/', ' ', $brand)));
    if ($b === '') return 0;
    foreach (BS_COUNTERS as $no => $c) if (preg_match($c['match'], $b)) return $no;
    return 0;
}
/** The month's sales of each counter from the feed: [no => ['counter' => ₹, 'workshop' => ₹, 'sales' => ₹]], 0 = the other brands.
 * Sam 2 Dec 9:52 IST ("सर्विस का आइटम आ गया अलग ... काउंटर सेल अगर 2 लाख रुपए का कर रहे हैं तो ही 2,000"): the counter's sales are its
 * counter bills only; the parts of its brands on job card bills are the workshop's, shown apart, not counted. */
function bs_counter_sales(array $feed): array {
    $out = [];
    foreach (array_merge([0], array_keys(BS_COUNTERS)) as $no) $out[$no] = ['counter' => 0.0, 'workshop' => 0.0, 'sales' => 0.0];
    foreach ($feed['pharma']['brands'] ?? [] as $x) {
        $no = bs_brand_counter((string)($x['b'] ?? ''));
        $out[$no]['counter'] += (float)($x['c'] ?? 0); $out[$no]['workshop'] += (float)($x['w'] ?? 0);
        $out[$no]['sales'] += (float)($x['c'] ?? 0);
    }
    return $out;
}
/** The Daily Order Sheet lines of each counter's brands: [no => [lines, received]]. */
function bs_counter_orders(array $feed): array {
    $out = [];
    foreach (array_merge([0], array_keys(BS_COUNTERS)) as $no) $out[$no] = [0, 0];
    foreach ($feed['work']['orders']['brands'] ?? [] as $x) { $no = bs_brand_counter((string)($x['b'] ?? '')); $out[$no][0] += (int)$x['lines']; $out[$no][1] += (int)$x['received']; }
    return $out;
}
/** A person's counter work: the sums of his billing names in the feed's work list. */
function bs_work_of(array $feed, array $names): array {
    $mine = array_map(function ($n) { return mb_strtolower(trim((string)$n)); }, $names);
    $o = ['req' => 0, 'on_time' => 0, 'parts' => 0, 'marked' => 0, 'added' => 0, 'barcode' => 0, 'orders' => 0, 'received' => 0];
    foreach ($feed['work']['people'] ?? [] as $p) {
        if (!in_array(mb_strtolower(trim((string)$p['name'])), $mine, true)) continue;
        foreach ($o as $k => $v) $o[$k] += (int)($p[$k] ?? 0);
    }
    return $o;
}
/** Month targets the owner types: key => [scheme, input]. A target stays for the next months until a new one is typed. */
function bs_target_keys(): array { return ['branch_target_amt' => ['pharma_manager', 'amount'], 'margin_target' => ['pharma_manager', 'pct'], 'sales_target' => ['pharma_staff', 'amount']]; }

/*
 * KPI fields: src attendance | punctuality | feed (the admin panel) | typed; rule: see bs_kpi_amount();
 * by: who types a typed part (manager = the department's manager or owner/admin/HR; owner = owner or admin);
 * fix: a feed number the manager may correct (comebacks).
 */
function bs_incentive_schemes(): array {
    // need = "What you need" of Sam's sheets (the PDF and the details show it)
    $att = ['key' => 'attendance', 'label' => 'Attendance', 'max' => 500, 'src' => 'attendance', 'rule' => 'auto', 'need' => 'Above 95% (25 of 26 days)',
        'help' => 'Present on at least 95% of the working days (25 of 26). The week offs and the shop\'s holidays (a day nobody marked) are not working days; a working day with no mark is absent, a leave counts as absent, a half day counts half.'];
    $pun = ['key' => 'punctuality', 'label' => 'Punctuality', 'max' => 500, 'src' => 'punctuality', 'rule' => 'auto', 'need' => '100% on time', 'help' => 'No late day in the month (late = after the shift start + the grace minutes).'];
    // Sam 2 Dec 9:41 + 9:50 IST: the Bike Pharma manager works outside in the market most of the time; 10:08 IST: the service
    // manager (Sultan) does not mark attendance either: no attendance needed, the attendance and on-time parts are always paid
    $free = function (array $k, string $why, string $help): array {
        return ['free' => true, 'need' => 'Always paid: ' . $why, 'help' => $help . ': attendance is not needed for this role, so this part is always paid in full.'] + $k;
    };
    $outside = fn (array $k): array => $free($k, 'works outside in the market', 'The Bike Pharma manager works outside in the market most of the time');
    $noMark = fn (array $k): array => $free($k, 'does not mark attendance', 'The service manager does not mark attendance');
    // Sam 2 Dec 9:35-9:51 IST, the service manager (Sultan): the paid service bills of the month against the target; 10:23 IST,
    // the owner's sheet: ₹5,000 at 100% of the target, not valid below 90% (half at 90-99%, as the Bike Pharma manager's), staff
    // performance ₹1,000, customer satisfaction ₹1,000, attendance + on-time ₹1,000: max ₹8,000 (target and amount: Settings)
    $svcAmt = max(0, (int)setting('inc_svc_amount')); $svcTgt = max(0.0, (float)setting('inc_svc_target'));
    // Sam 2 Dec 15:59 IST: the Moto Lab sales WITH GST (the bills' total, as the Sales Report); the incentive from the ₹5 lakh
    // target (Settings inc_ml_start), +₹1,000 for every full ₹50,000 above it
    $mlStart = bs_ml_start();
    $ml = function (int $base, string $label) use ($att, $pun, $mlStart): array {
        $low = $mlStart > BS_ML_MIN;                                   // a minimum target below the start (the 30 Nov rule: ₹5 lakh minimum, from ₹6 lakh)
        return ['label' => $label, 'group' => 'motolab', 'chip' => 'motolab', 'kpis' => [$att, ['label' => 'On-time login'] + $pun,
            ['key' => 'ml_sales', 'label' => 'Sales incentive', 'max' => $base, 'src' => 'feed', 'rule' => 'ml', 'base' => $base, 'start' => $mlStart,
             'need' => bs_inr($mlStart) . ' sales with GST' . ($low ? '' : ' (the target)') . ', +₹1,000 per ₹50,000 more',
             'help' => 'The Moto Lab sales of the month with GST, the paid bills\' total as in the Sales Report: ' . bs_inr($mlStart) . ' = ' . bs_inr($base)
                 . ', then +₹1,000 for every full ₹50,000 more. Below ' . bs_inr($mlStart) . ' ₹0' . ($low ? '; below ₹5 lakh the month is under the minimum target.' : ' (the ₹5 lakh target is not reached).')]]];
    };
    return [
        'service_manager' => ['label' => 'Service manager', 'group' => 'service', 'chip' => 'service_manager', 'kpis' => [$noMark($att), $noMark($pun),
            ['key' => 'svc_sales', 'label' => 'Monthly sales target', 'max' => $svcAmt, 'src' => 'feed', 'rule' => 'svc', 'target' => $svcTgt, 'full' => 100, 'invalid' => 90,
             'need' => $svcTgt > 0 ? '100% of ' . bs_inr($svcTgt) . ' · not valid below 90%' : 'The owner sets the target',
             'help' => 'The paid service (job card) bills of the month, parts and labour, as the Sales Report\'s Bike Surgeon (Service), as % of the monthly target' . ($svcTgt > 0 ? ' (' . bs_inr($svcTgt) . ')' : '') . ': 100% full' . ($svcAmt > 0 ? ' (' . bs_inr($svcAmt) . ')' : '') . ', 90–99% half, below 90% ₹0.'],
            ['key' => 'staff_perf', 'label' => 'Staff performance', 'max' => 1000, 'src' => 'feed', 'fix' => 'owner', 'input' => 'score', 'rule' => 'score', 'need' => 'Staff KPIs monitored',
             'help' => '₹1,000 × the share of their targets the service team (the mechanics and the advisors) reached this month, all of them together. The feedback call ratings are left out until the calls are verified. The owner can set a score instead.'],
            ['key' => 'satisfaction', 'label' => 'Customer satisfaction', 'max' => 1000, 'src' => 'feed', 'fix' => 'owner', 'input' => 'score', 'rule' => 'score', 'feedback' => true, 'need' => 'No repeated complaints',
             'help' => 'No repeated complaints. The basis from the job cards: the vehicles completed in the month, those that came back for a new job card within ' . BS_BACK_DAYS . ' days (a repeated complaint) and the repeat customers. Once the feedback calls are verified: ₹1,000 × the share of answered calls with 5 stars; until then the owner\'s score.'],
        ]],
        'mechanic' => ['label' => 'Service mechanic', 'group' => 'mechanic', 'chip' => 'mechanic', 'kpis' => [$att, $pun,
            ['key' => 'vehicles', 'label' => 'Vehicles serviced', 'max' => 1000, 'src' => 'feed', 'rule' => 'min', 'full' => BS_MECH_VEHICLES, 'need' => BS_MECH_VEHICLES . '+ completed job cards',
             'help' => BS_MECH_VEHICLES . ' or more job cards in the mechanic\'s name, completed in the month.'],
            // Sam 11 Dec 2026 (7:53-8:26 PM IST): no more all-or-nothing and no typed count: the system finds the repeat work by itself
            // (the admin panel's server/comeback.js) and each comeback takes the mechanic's share of its cost off this part
            ['key' => 'comebacks', 'label' => 'First-time fix', 'max' => 2000, 'src' => 'feed', 'rule' => 'cbminus', 'need' => 'No repeat work: each comeback takes its share off',
             'help' => 'A bike back within ' . BS_BACK_DAYS . ' days whose new issues or lines repeat the work of the mechanic\'s job card. The system counts it by itself (nobody marks or changes it) and takes 60% of the repeat work\'s cost off this part (at most ₹2,000 a comeback); a part the counter never gave goes to the counter person instead. A new problem, washing, accessories and accidents do not count. Not a fine.'],
            ['key' => 'rating', 'label' => 'Customer rating', 'max' => 1000, 'src' => 'feed', 'rule' => 'share', 'feedback' => true, 'need' => '5-star feedback calls',
             'help' => '₹1,000 × the share of the mechanic\'s answered feedback calls with 5 stars. Counted once the feedback calls are verified.'],
            ['key' => 'repeat', 'label' => 'Repeat customers', 'max' => 2000, 'src' => 'feed', 'rule' => 'each', 'each' => 40, 'need' => '₹40 each, max ₹2,000',
             'help' => '₹40 for each vehicle that came again this month after the mechanic\'s earlier job (in the 12 months before), at most 50. Each vehicle once a month.'],
        ]],
        'advisor' => ['label' => 'Service advisor', 'group' => 'advisor', 'chip' => 'advisor', 'kpis' => [$att, $pun,
            ['key' => 'vehicles', 'label' => 'Service vehicles', 'max' => 2000, 'src' => 'feed', 'rule' => 'top', 'need' => 'Most service vehicles',
             'help' => 'Completed job cards the advisor made. The advisor with the most gets ₹2,000; the others get their share of the top count.'],
            ['key' => 'rating', 'label' => 'Customer rating', 'max' => 1000, 'src' => 'feed', 'rule' => 'share', 'feedback' => true, 'need' => '5-star feedback calls',
             'help' => '₹1,000 × the share of answered feedback calls on the advisor\'s job cards with 5 stars. Counted once the feedback calls are verified.'],
            ['key' => 'repeat', 'label' => 'Repeat customers', 'max' => 1000, 'src' => 'feed', 'rule' => 'each', 'each' => 25, 'need' => '₹25 each, max ₹1,000',
             'help' => '₹25 for each vehicle that came again this month after a job card the advisor made earlier (in the 12 months before), at most 40. It goes to the advisor of the earlier job card, whoever makes the new one.'],
        ]],
        'pharma_manager' => ['label' => 'Bike Pharma manager', 'group' => 'pharma', 'chip' => 'pharma_manager', 'kpis' => [$outside($att), $outside($pun),
            ['key' => 'branch_target', 'label' => 'Monthly sales target', 'max' => 3000, 'src' => 'feed', 'rule' => 'band', 'full' => 100, 'invalid' => 90, 'target_key' => 'branch_target_amt', 'need' => '100% of the target · not valid below 90%',
             'help' => 'The Bike Pharma sales of the month (the Bike Pharma bills: counter sale to customers and mechanics, and wholesale paid or on dealer credit, as the Sales Report) as % of the monthly target (₹5,00,000, or the target the owner sets). 100% full, 90–99% half, below 90% ₹0. The parts of job card bills are the workshop\'s and are shown apart.'],
            ['key' => 'gross_margin', 'label' => 'Gross margin', 'max' => 2000, 'src' => 'feed', 'rule' => 'min', 'target_key' => 'margin_target', 'need' => 'Target margin maintained',
             'help' => '(Counter sales − purchase cost) ÷ counter sales, at or above the target margin the owner types. A part with no purchase price counts with no profit.'],
            ['key' => 'collection', 'label' => 'Collection / outstanding', 'max' => 1500, 'src' => 'feed', 'rule' => 'band', 'full' => 95, 'invalid' => 90, 'need' => '95%+ dues collected · not valid below 90%',
             'help' => 'Dealer credit bills due in the month: the share paid by the due date. 95%+ full, 90–94% half, below 90% ₹0.'],
            ['key' => 'inv_accuracy', 'label' => 'Inventory accuracy', 'max' => 1500, 'src' => 'typed', 'by' => 'owner', 'input' => 'pct', 'rule' => 'band', 'full' => 98, 'invalid' => 95, 'need' => '98%+ accuracy · not valid below 95%',
             'help' => 'From the monthly stock check: 98%+ full, 95–97% half, below 95% ₹0.'],
            ['key' => 'staff_perf', 'label' => 'Staff performance', 'max' => 1000, 'src' => 'feed', 'fix' => 'owner', 'input' => 'score', 'rule' => 'score', 'need' => 'Staff KPIs monitored',
             'help' => '₹1,000 × the share of their targets the Bike Pharma team reached this month (all of them together). The owner can set a score instead.'],
            ['key' => 'satisfaction', 'label' => 'Customer / mechanic satisfaction', 'max' => 1000, 'src' => 'feed', 'fix' => 'owner', 'input' => 'score', 'rule' => 'score', 'feedback' => true, 'need' => 'No repeated complaints',
             'help' => 'No repeated complaints. Once the feedback calls are verified: ₹1,000 × the share of answered calls with 5 stars; until then the owner\'s score.'],
            ['key' => 'reporting', 'label' => 'Reporting & discipline', 'max' => 1000, 'src' => 'typed', 'by' => 'owner', 'input' => 'score', 'rule' => 'score', 'need' => 'Daily reports 100% done', 'help' => 'The owner\'s score, 0 to 100%.'],
        ]],
        'pharma_staff' => ['label' => 'Bike Pharma counter staff', 'group' => 'pharma', 'chip' => 'pharma_staff', 'kpis' => [$att, $pun,
            ['key' => 'sales', 'label' => 'Monthly target', 'max' => 2000, 'src' => 'feed', 'rule' => 'target', 'target' => BS_COUNTER_TARGET, 'target_key' => 'sales_target', 'need' => 'Counter target met (₹2,00,000)',
             'help' => 'The parts of the counter\'s brands sold in the month on counter bills (walk-in, mechanics, wholesale; paid or on dealer credit) reach ₹2,00,000, or the counter\'s own target (the owner can type it). The parts given to the workshop on job card bills do not count. Both staff of a counter share it. Staff on no counter: the bills of their own billing login.'],
            ['key' => 'barcode', 'label' => 'Inventory with barcode', 'max' => 500, 'src' => 'feed', 'rule' => 'work', 'full' => 95, 'invalid' => 90, 'need' => 'All parts in inventory with barcode',
             'help' => 'The parts added to the parts list in the month (own billing login) with a barcode: 95% or more full, 90–94% half, below 90% ₹0. No part added = nothing missed.'],
            ['key' => 'estimation', 'label' => 'Estimation preparing', 'max' => 500, 'src' => 'feed', 'rule' => 'work', 'full' => 95, 'invalid' => 90, 'need' => 'Above 95%',
             'help' => 'The parts of the workshop parts requests attended (own billing login), answered In stock, Arranging or Arranged in the billing (the part\'s estimate is ready): 95% or more full, 90–94% half, below 90% ₹0. A part left unanswered counts as missed.'],
            ['key' => 'order_ontime', 'label' => 'On-time orders', 'max' => 2000, 'src' => 'feed', 'rule' => 'work', 'full' => 95, 'invalid' => 90, 'need' => 'Above 95%',
             'help' => 'The Daily Order Sheet lines of the counter\'s brands (own lines when on no counter), ordered up to 3 days ago, received in full: 95% or more full, 90–94% half, below 90% ₹0.'],
            ['key' => 'notification', 'label' => 'Service notification', 'max' => 1000, 'src' => 'feed', 'rule' => 'work', 'full' => 100, 'invalid' => 95, 'need' => 'Cleared before end time (100%)',
             'help' => 'The workshop parts requests attended (own billing login): attended within 15 minutes (not marked missed). 100% full, 95–99% half, below 95% ₹0.'],
        ]],
        'motolab_manager' => $ml(5000, 'Moto Lab manager'),
        'motolab_staff' => $ml(4000, 'Moto Lab sales executive'),
    ];
}
const BS_GROUPS = ['service' => 'Service manager', 'mechanic' => 'Service mechanics', 'advisor' => 'Service advisors', 'pharma' => 'Bike Pharma', 'motolab' => 'The Moto Lab'];

/** Scheme of a user: users.incentive_scheme, else by department. '' = no incentive. */
function bs_user_scheme(array $u): string {
    $s = trim((string)($u['incentive_scheme'] ?? ''));
    if ($s !== '') return $s === 'none' ? '' : $s;
    $byDept = ['mechanic' => 'mechanic', 'service_advisor' => 'advisor', 'bs_pharma_warriors' => 'pharma_staff', 'motor_lab' => 'motolab_staff'];
    return $byDept[$u['department'] ?? ''] ?? '';
}

/** [user_id => counter no.] of the counter staff among $users (active users; only the counter staff scheme takes part). */
function bs_counter_of(array $users): array {
    $pool = [];
    foreach ($users as $u) if (bs_user_scheme($u) === 'pharma_staff') $pool[(int)$u['id']] = (string)$u['name'];
    $out = [];
    foreach (BS_COUNTERS as $no => $c) foreach ($c['people'] as $p) {
        $free = array_diff_key($pool, $out);
        $hit = isset($free[$p[0]]) && bs_best_match($p[1], [$p[0] => $free[$p[0]]]) !== null ? $p[0] : bs_best_match($p[1], $free);
        if ($hit !== null) $out[(int)$hit] = $no;
    }
    return $out;
}
/** The user ids of $uid's counter (his too); [$uid] when he is on no counter. */
function bs_counter_mates(PDO $db, int $uid): array {
    $of = bs_counter_of($db->query("SELECT * FROM users WHERE status = 'active'")->fetchAll(PDO::FETCH_ASSOC));
    if (empty($of[$uid])) return [$uid];
    return array_keys(array_filter($of, function ($n) use ($of, $uid) { return $n === $of[$uid]; }));
}

/* ---------------- teams and the attendance gate (Sam 2 Dec 8:55 IST) ---------------- */
/** The team of an incentive type ('' = none). */
function bs_scheme_team(string $scheme): string {
    return ['pharma_manager' => 'pharma', 'pharma_staff' => 'pharma', 'mechanic' => 'service', 'advisor' => 'service', 'service_manager' => 'service',
        'motolab_manager' => 'motolab', 'motolab_staff' => 'motolab'][$scheme] ?? '';
}
/** The teams the owner picked on the Incentives page: [user_id => team key | 'none']. */
function bs_team_overrides(): array {
    $j = json_decode(setting('inc_teams') ?: '{}', true);
    return is_array($j) ? $j : [];
}
/** The team of a staff member: the owner's pick, else the one of the incentive type ('' = no team). */
function bs_user_team(array $u, ?array $ov = null): string {
    $ov = $ov ?? bs_team_overrides();
    $t = (string)($ov[(string)$u['id']] ?? '');
    if ($t === 'none') return '';
    if (isset(BS_TEAMS[$t])) return $t;
    return bs_scheme_team(bs_user_scheme($u));
}
/** Sam 2 Dec 9:46 IST ("कस्टमर फीडबैक तो ले ही नहीं रहे हम लोग ... वो नहीं देना है"): the feedback calls in the billing are not real
 * calls now (logged seconds apart, 1 minute each, all 5 stars), so the parts that rest on them pay only once the owner says
 * they are real (Settings > Incentives). */
function bs_feedback_real(): bool { return setting('inc_feedback_real') === '1'; }
/** The team an admin role looks after (the login of its manager), null = none. */
function bs_role_team(string $role): ?string {
    foreach (BS_TEAMS as $k => $t) if (in_array($role, $t['roles'], true)) return $k;
    return null;
}
/**
 * The whole-month attendance cut of Settings (inc_att_gate %, 0 = off, the default since Sam 2 Dec 9:35 IST): present on fewer
 * than that % of the working days (of 26 at most) = no incentive at all that month. state: off · ok · risk · cut.
 */
function bs_att_gate(array $s, bool $closed): array {
    $pct = max(0.0, min(100.0, (float)setting('inc_att_gate')));
    $wd = (int)$s['working_days']; $got = (float)$s['attended']; $left = (int)$s['upcoming_days'];
    $base = min(BS_WORK_DAYS, $wd);
    $need = $pct > 0 && $base > 0 ? (int)ceil($base * $pct / 100 - 1e-9) : 0;
    $o = ['pct' => $pct, 'need' => $need, 'got' => $got, 'days' => $wd, 'state' => 'off', 'text' => ''];
    if ($pct <= 0 || $wd <= 0) return $o;
    if ($closed || $left <= 0) {
        $o['state'] = $got >= $need ? 'ok' : 'cut';
        if ($o['state'] === 'cut') $o['text'] = 'Present ' . bs_num($got) . ' of ' . $wd . ' working days, below ' . bs_num($pct) . '% (needs ' . $need . '): no incentive this month.';
        return $o;
    }
    if ($got + $left < $need) { $o['state'] = 'cut'; $o['text'] = 'Cannot reach ' . $need . ' of ' . $wd . ' working days present (' . bs_num($pct) . '%) any more: no incentive this month.'; }
    elseif ($got + $left - $need < 1) { $o['state'] = 'risk'; $o['text'] = 'One more absent day and no incentive this month (needs ' . $need . ' of ' . $wd . ' working days present).'; }
    else $o['state'] = 'ok';
    return $o;
}

/** The typed part (or month target) $kpi of a scheme: ['by' => manager|owner, 'input' => ...] or null. */
function bs_typed_def(string $scheme, string $kpi): ?array {
    $tk = bs_target_keys();
    if (isset($tk[$kpi])) return $tk[$kpi][0] === $scheme ? ['by' => 'owner', 'input' => $tk[$kpi][1]] : null;
    foreach (bs_incentive_schemes()[$scheme]['kpis'] ?? [] as $k) {
        if ($k['key'] !== $kpi) continue;
        if ($k['src'] === 'typed') return ['by' => $k['by'], 'input' => $k['input']];
        if (!empty($k['fix'])) return ['by' => $k['fix'], 'input' => $k['input'] ?? 'count'];
    }
    return null;
}

/** Amount for one KPI ($v = its value, null = not there). */
function bs_kpi_amount(array $k, $v, array $ctx = []): float {
    if ($v === null || $v === '') return 0.0;
    $v = (float)$v;
    $max = (float)$k['max'];
    switch ($k['rule']) {
        case 'auto':
        case 'yes':    return $v >= 1 ? $max : 0.0;
        case 'min':    $f = (float)($ctx['full'] ?? $k['full'] ?? 0); return $v >= $f ? $max : 0.0;
        case 'zero':   return $v <= 0 ? $max : 0.0;
        case 'band':   return $v >= $k['full'] ? $max : ($v >= $k['invalid'] ? round($max / 2) : 0.0);
        case 'share':
        case 'score':  return round($max * max(0, min(100, $v)) / 100);
        case 'each':   return (float)min($max, floor($v) * $k['each']);
        case 'target': $t = (float)($ctx['target'] ?? $k['target']); return $t > 0 && $v >= $t ? $max : 0.0;
        case 'top':    $top = (float)($ctx['top'] ?? 0); return $top > 0 ? round($max * min(1, $v / $top)) : 0.0;
        case 'ml':     $s = (float)($k['start'] ?? bs_ml_start()); return $v >= $s ? (float)($k['base'] + 1000 * floor(($v - $s) / BS_ML_STEP)) : 0.0;
    }
    return 0.0;
}

/** Where the Moto Lab sales incentive starts: Settings > Incentives (inc_ml_start). The Moto Lab sales are its paid bills of the
 *  month WITH GST, the bills' total as on the printed bills and in the Sales Report. Sam 2 Dec 15:59 IST, with the owner's
 *  November sheet: "motolab target has already reached, u can see it november sales of moto lab" (over ₹5 lakh in the Sales
 *  Report, under it without GST): the ₹5 lakh target reached = the incentive (manager ₹5,000, sales executive ₹4,000) and
 *  +₹1,000 for every full ₹50,000 above it (his 30 Nov text: from ₹6 lakh, without saying with or without GST). */
function bs_ml_start(): float {
    $v = (float)str_replace([',', ' ', '₹'], '', setting('inc_ml_start'));
    return $v >= 100000 ? $v : (float)BS_ML_START;
}

/* ---------------- the admin panel's numbers ---------------- */
function bs_feed_url(): string { return (string)(app_config()['feed_url'] ?? 'http://127.0.0.1:3040/api/feed/incentives'); }
/** The month's numbers from the admin panel (cached for this request): ['ok' => true, ...] or ['ok' => false, 'error' => ...]. */
function bs_feed(string $month): array {
    static $cache = [];
    if (isset($cache[$month])) return $cache[$month];
    $kf = app_private_dir() . '/feed_key';
    $key = is_file($kf) ? trim((string)@file_get_contents($kf)) : '';
    if (strlen($key) < 32) return $cache[$month] = ['ok' => false, 'error' => 'The billing link for incentives is not set up yet: the server update makes it.'];
    $url = bs_feed_url() . '?month=' . rawurlencode($month);
    $body = null; $code = 0; $err = '';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_PROXY => '',
            CURLOPT_HTTPHEADER => ['X-Att-Key: ' . $key, 'Accept: application/json']]);
        $b = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if ($b === false) $err = curl_error($ch); else $body = (string)$b;
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => ['method' => 'GET', 'header' => "X-Att-Key: $key\r\nAccept: application/json\r\n", 'timeout' => 25, 'ignore_errors' => true]]);
        $b = @file_get_contents($url, false, $ctx);
        if ($b === false) $err = 'no answer'; else $body = $b;
        foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $code = (int)$m[1];
    }
    $j = $body !== null ? json_decode($body, true) : null;
    if ($code === 200 && is_array($j) && !empty($j['ok'])) return $cache[$month] = $j;
    $why = is_array($j) && !empty($j['error']) ? (string)$j['error'] : ($err !== '' ? 'the admin panel did not answer' : 'answer ' . $code);
    error_log('incentives feed: ' . $why . ($err !== '' ? ' (' . $err . ')' : ''));
    return $cache[$month] = ['ok' => false, 'error' => 'The billing numbers could not be read just now (' . mb_substr($why, 0, 140) . ').'];
}

/* ---------------- who is who in the billing ---------------- */
function bs_name_words(string $s): array {
    $skip = ['syed', 'mohammed', 'mohammad', 'mohamad', 'mohmad', 'mohamed', 'mohd', 'banu', 'begum'];
    $w = preg_split('/[^a-z]+/', strtolower($s)) ?: [];
    return array_values(array_unique(array_filter($w, function ($x) use ($skip) { return strlen($x) > 2 && !in_array($x, $skip, true); })));
}
/** The one candidate ($key => name) whose name is nearest to $name (same word 2, one letter off 1), else null. */
function bs_best_match(string $name, array $cands) {
    $mine = bs_name_words($name);
    if (!$mine) return null;
    $best = null; $bestScore = 0; $tie = false;
    foreach ($cands as $key => $other) {
        $score = 0;
        $theirs = bs_name_words((string)$other);
        foreach ($mine as $a) {
            $s = 0;
            foreach ($theirs as $b) {
                if ($a === $b) { $s = 2; break; }
                if (strlen($a) >= 5 && strlen($b) >= 5 && levenshtein($a, $b) <= 1) $s = 1;
            }
            $score += $s;
        }
        if ($score > $bestScore) { $best = $key; $bestScore = $score; $tie = false; }
        elseif ($score > 0 && $score === $bestScore) $tie = true;
    }
    return $best !== null && !$tie ? $best : null;
}
/** Counter links set on the Incentives page: [user_id => [billing login names]]. */
function bs_counter_links(): array {
    $j = json_decode(setting('inc_counter_links') ?: '{}', true);
    return is_array($j) ? $j : [];
}
/**
 * The billing person of a staff member: mechanic / advisor by users.billing_ref ('mechanic:3'), else the same phone, else the
 * nearest name; counter staff by the logins set on the Incentives page, else the nearest login name. billing_ref 'none' = not
 * in the billing. Returns ['kind', 'id' | 'names', 'name', 'how' => set|phone|name] or null.
 */
function bs_billing_link(array $u, string $scheme, array $feed, array $counterLinks): ?array {
    $ref = trim((string)($u['billing_ref'] ?? ''));
    if ($ref === 'none') return null;
    if ($scheme === 'mechanic' || $scheme === 'advisor') {
        $kind = $scheme === 'mechanic' ? 'mechanic' : 'adviser';
        $people = [];
        foreach ($feed['people'][$kind] ?? [] as $p) $people[(int)$p['id']] = $p;
        if (preg_match('/^(mechanic|adviser):(\d+)$/', $ref, $m)) {
            if ($m[1] !== $kind) return null;
            return ['kind' => $kind, 'id' => (int)$m[2], 'name' => $people[(int)$m[2]]['name'] ?? ('#' . $m[2]), 'how' => 'set'];
        }
        $ph = bs_phone10($u['mobile'] ?? '');
        $hits = [];
        foreach ($people as $id => $p) if ($ph !== '' && ($p['phone'] ?? '') === $ph) $hits[] = $id;
        if (count($hits) === 1) return ['kind' => $kind, 'id' => $hits[0], 'name' => $people[$hits[0]]['name'], 'how' => 'phone'];
        $names = [];
        foreach ($people as $id => $p) $names[$id] = $p['name'];
        $best = bs_best_match((string)$u['name'], $names);
        return $best !== null ? ['kind' => $kind, 'id' => (int)$best, 'name' => $names[$best], 'how' => 'name'] : null;
    }
    if ($scheme === 'pharma_staff') {
        $set = $counterLinks[(string)$u['id']] ?? null;
        if (is_array($set) && $set) return ['kind' => 'counter', 'names' => array_values($set), 'name' => implode(', ', $set), 'how' => 'set'];
        $names = [];   // every billing login name of the month: bills, workshop requests attended, parts added, orders
        foreach (array_merge($feed['pharma']['names'] ?? [], $feed['pharma']['staff'] ?? [], $feed['work']['people'] ?? []) as $n) $names[strtolower(trim((string)$n['name']))] = trim((string)$n['name']);
        $best = bs_best_match((string)$u['name'], $names);
        return $best !== null ? ['kind' => 'counter', 'names' => [$names[$best]], 'name' => $names[$best], 'how' => 'name'] : null;
    }
    return null;
}

/* ---------------- typed values ---------------- */
/** Stored values: [user_id => [kpi => [value, note, by, at]]]. */
function bs_incentive_values(PDO $db, string $month): array {
    $out = [];
    try {
        $st = $db->prepare('SELECT user_id, kpi, value, note, entered_by, updated_at FROM incentive_values WHERE month = ?');
        $st->execute([$month]);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            if ($r['value'] === null || $r['value'] === '') continue;
            $out[(int)$r['user_id']][$r['kpi']] = ['value' => (float)$r['value'], 'note' => (string)($r['note'] ?? ''), 'by' => (string)($r['entered_by'] ?? ''), 'at' => (string)($r['updated_at'] ?? '')];
        }
    } catch (PDOException $e) { error_log('incentive values: ' . $e->getMessage()); }
    return $out;
}
/** Month targets typed in an earlier month, used until a new one is typed: [user_id => [kpi => [value, month]]]. */
function bs_incentive_carry(PDO $db, string $month): array {
    $out = [];
    try {
        $st = $db->prepare("SELECT user_id, kpi, value, month FROM incentive_values WHERE kpi IN ('branch_target_amt', 'margin_target', 'sales_target') AND month < ? AND value IS NOT NULL ORDER BY month DESC");
        $st->execute([$month]);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $u = (int)$r['user_id'];
            if (!isset($out[$u][$r['kpi']])) $out[$u][$r['kpi']] = ['value' => (float)$r['value'], 'month' => $r['month']];
        }
    } catch (PDOException $e) { error_log('incentive carry: ' . $e->getMessage()); }
    return $out;
}

function bs_month_state(PDO $db, string $month): array {
    try {
        $st = $db->prepare('SELECT * FROM incentive_months WHERE month = ?');
        $st->execute([$month]);
        $r = $st->fetch(PDO::FETCH_ASSOC);
        if ($r) return $r;
    } catch (PDOException $e) { error_log('incentive month: ' . $e->getMessage()); }
    return ['month' => $month, 'status' => 'draft', 'approved_by' => null, 'approved_at' => null, 'snapshot' => null];
}

/* ---------------- words ---------------- */
function bs_inr($v): string {
    $n = (int)round((float)$v);
    $s = (string)abs($n);
    if (strlen($s) > 3) $s = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', substr($s, 0, -3)) . ',' . substr($s, -3);
    return ($n < 0 ? '−' : '') . '₹' . $s;
}
function bs_lakh($v): string { return '₹' . rtrim(rtrim(number_format((float)$v / 100000, 1), '0'), '.') . ' L'; }
function bs_num($v): string { return rtrim(rtrim(number_format((float)$v, 1, '.', ''), '0'), '.'); }
function bs_plural(int $n, string $one, string $many = ''): string { return $n . ' ' . ($n === 1 ? $one : ($many !== '' ? $many : $one . 's')); }

/* ---------------- one part of one person ---------------- */
/**
 * $r: the row (summary, stats, link, typed, target), $c: the month (closed, frac, pace (bool), top, feed_ok, feed).
 * status: done (earned in full) · part (some) · ok (on track) · risk · behind · lost (not this month any more) ·
 * miss (month closed, not earned) · type (waits to be typed) · link (not linked to the billing) · wait (nothing yet) · err.
 */
/**
 * The service manager's sales, as the details show them (Sam 2 Dec 10:14 IST: "how he has reached ... proper details"): the totals,
 * week by week with the total so far, the day the target was reached, and the bills by the advisor and the mechanic of the job
 * card and by the work.
 */
function bs_svc_detail(array $SV, float $tv, string $month): array {
    $daily = array_map('floatval', (array)($SV['daily'] ?? [])); $dn = array_map('intval', (array)($SV['daily_bills'] ?? []));
    $weeks = []; $run = 0.0; $hit = '';
    foreach ($daily as $i => $v) {
        $run += $v; $w = intdiv($i, 7);
        if (!isset($weeks[$w])) $weeks[$w] = ['from' => $i + 1, 'to' => $i + 1, 'bills' => 0, 'sales' => 0.0, 'total' => 0.0];
        $weeks[$w]['to'] = $i + 1; $weeks[$w]['bills'] += $dn[$i] ?? 0; $weeks[$w]['sales'] += $v; $weeks[$w]['total'] = round($run, 2);
        if ($hit === '' && $tv > 0 && $run >= $tv && preg_match('/^\d{4}-\d{2}$/', $month)) $hit = sprintf('%s-%02d', $month, $i + 1);
    }
    $list = function ($a): array {
        return array_map(function ($x) { return ['name' => (string)($x['name'] ?? ''), 'bills' => (int)($x['bills'] ?? 0), 'sales' => (float)($x['sales'] ?? 0), 'labour' => (float)($x['labour'] ?? 0)]; }, array_values((array)$a));
    };
    return ['sales' => (float)$SV['sales'], 'bills' => (int)$SV['bills'], 'parts' => (float)($SV['parts'] ?? 0), 'labour' => (float)($SV['labour'] ?? 0), 'free' => (int)($SV['free'] ?? 0),
        'month' => $month, 'target' => $tv, 'reached' => $hit, 'weeks' => array_values($weeks), 'adv' => $list($SV['adv'] ?? []), 'mech' => $list($SV['mech'] ?? []), 'work' => $list($SV['work'] ?? [])];
}
function bs_kpi_eval(array $k, array $r, array $c): array {
    $max = (int)$k['max'];
    $o = ['key' => $k['key'], 'label' => $k['label'], 'max' => $max, 'help' => $k['help'] ?? '', 'src' => $k['src'], 'rule' => $k['rule'],
        'input' => $k['input'] ?? null, 'by' => $k['by'] ?? ($k['fix'] ?? null), 'value' => null, 'amount' => 0, 'pace' => null, 'pace_amount' => null,
        'reach' => 0.0, 'status' => '', 'text' => '', 'warn' => '', 'hint' => '', 'typed' => null, 'fixable' => !empty($k['fix'])];
    if (($k['rule'] ?? '') === 'share' && !empty($k['feedback']) && !bs_feedback_real()) $o['off'] = true;   // nobody is paid it now (Sam 2 Dec 9:46 IST)
    $closed = $c['closed']; $frac = $c['frac']; $usePace = $c['pace'];
    $s = $r['summary'];
    $fin = function (bool $full, bool $some = false) use ($closed) { return $full ? 'done' : ($some ? 'part' : ($closed ? 'miss' : 'lost')); };
    if (!empty($k['free']) && ($k['src'] === 'attendance' || $k['src'] === 'punctuality')) {
        $o['amount'] = $max; $o['pace_amount'] = $max; $o['reach'] = 1; $o['status'] = $closed ? 'done' : 'ok';
        $o['value'] = $k['src'] === 'attendance' ? (float)$s['attended'] : (int)$s['late'];
        $o['text'] = (string)$k['need']; $o['free'] = true;
        return $o;
    }
    if ($k['src'] === 'attendance') {
        $wd = (int)$s['working_days']; $need = $wd > 0 ? (int)ceil(min(BS_WORK_DAYS, $wd) * 0.95) : 0;
        $got = (float)$s['attended']; $left = (int)$s['upcoming_days'];
        $o['value'] = $got; $o['reach'] = $need > 0 ? min(1, $got / $need) : 0;
        if ($wd <= 0) { $o['status'] = $closed ? 'miss' : 'wait'; $o['text'] = 'No working day in the month'; }
        elseif ($closed || $left <= 0) {
            $ok = $got >= $need; $o['amount'] = $ok ? $max : 0; $o['status'] = $fin($ok);
            $o['text'] = bs_num($got) . ' of ' . $wd . ' days (needs ' . $need . ')';
            $miss = max(0.0, min(BS_WORK_DAYS, $wd) - $got);
            $o['hint'] = ($miss > 0 ? bs_num($miss) . ' extra day' . ($miss == 1 ? '' : 's') . ' off (beyond the week offs)' . ($got < $need ? ': ₹0, ' . $need . ' days needed.' : ', still within 95%.') : 'No extra day off.')
                . (!empty($s['holiday']) ? ' ' . bs_plural((int)$s['holiday'], 'shop holiday') . ' (nobody marked: ' . implode(', ', array_map(function ($d) { return date('j M', strtotime($d)); }, $s['holiday_days'] ?? [])) . ') not counted.' : '');
        } else {
            $can = $got + $left >= $need;
            $o['amount'] = $can ? $max : 0;
            $o['text'] = bs_num($got) . ' of ' . ($wd - $left) . ' days so far · needs ' . $need . ' of ' . $wd;
            if (!$can) { $o['status'] = 'lost'; $o['warn'] = 'Cannot reach ' . $need . ' days this month any more'; }
            elseif ($got >= $need) $o['status'] = 'done';
            elseif ($got + $left - $need < 1) { $o['status'] = 'risk'; $o['warn'] = 'One more absent day makes it ₹0 (needs ' . $need . ' of ' . $wd . ')'; }
            else { $o['status'] = 'ok'; $o['hint'] = 'Can miss ' . bs_num($got + $left - $need) . ' more working day' . ($got + $left - $need == 1 ? '' : 's') . ' and keep it.'; }
        }
        $o['pace_amount'] = $o['amount'];
        return $o;
    }
    if ($k['src'] === 'punctuality') {
        $late = (int)$s['late']; $got = (float)$s['attended'];
        $o['value'] = $late; $o['reach'] = $late === 0 && $got > 0 ? 1 : 0;
        if ($late > 0) {
            $o['status'] = $closed ? 'miss' : 'lost'; $o['text'] = bs_plural($late, 'late day');
            $L = $s['late_days'] ?? [];
            if ($L) $o['hint'] = 'Came in (minutes after the shift start + grace): ' . implode(', ', array_map(function ($d) { return date('j M', strtotime($d['date'])) . ($d['in'] !== '' ? ' ' . $d['in'] : '') . ($d['min'] > 0 ? ' (+' . $d['min'] . ')' : ''); }, array_slice($L, 0, 10))) . (count($L) > 10 ? ' and ' . (count($L) - 10) . ' more' : '') . '.';
        }
        elseif ($got <= 0) { $o['status'] = $closed ? 'miss' : 'wait'; $o['text'] = $closed ? 'No day present' : 'No entry yet'; }
        else { $o['amount'] = $max; $o['status'] = $closed ? 'done' : 'ok'; $o['text'] = '0 late days' . ($closed ? '' : ' so far'); if (!$closed) $o['hint'] = 'One late day makes it ₹0.'; }
        $o['pace_amount'] = $o['amount'];
        return $o;
    }
    // typed by the manager or the owner
    if ($k['src'] === 'typed') {
        $t = $r['typed'][$k['key']] ?? null;
        $o['typed'] = $t;
        if ($t === null) {
            $o['status'] = 'type'; $o['text'] = $k['by'] === 'owner' ? 'The owner types it' : 'The manager types it'; $o['pace_amount'] = 0;
            $o['result'] = $k['key'] === 'inv_accuracy' ? 'No stock check result recorded this month' : 'No score recorded this month';
            return $o;
        }
        $v = (float)$t['value']; $o['value'] = $v;
        $o['amount'] = (int)bs_kpi_amount($k, $v);
        $o['reach'] = $k['input'] === 'yesno' ? ($v >= 1 ? 1 : 0) : min(1, max(0, $v / (float)($k['full'] ?? 100)));
        $o['text'] = $k['input'] === 'yesno' ? ($v >= 1 ? 'Yes' : 'No') : ($k['input'] === 'score' ? 'Score ' . bs_num($v) . '%' : bs_num($v) . '%');
        $o['status'] = $fin($o['amount'] >= $max, $o['amount'] > 0);
        $o['pace_amount'] = $o['amount'];
        return $o;
    }
    // from the billing
    if (empty($c['feed_ok'])) { $o['status'] = 'err'; $o['text'] = 'Billing not readable now'; $o['pace_amount'] = 0; return $o; }
    $f = $c['feed'];
    $proj = function (float $v) use ($usePace, $frac) { return $usePace && $frac > 0 ? $v / $frac : null; };
    $key = $k['key'];
    if (in_array($key, ['vehicles', 'comebacks', 'rating', 'repeat', 'sales'], true) && !$r['link'] && !($key === 'sales' && !empty($r['counter']))) {
        $o['status'] = 'link'; $o['text'] = 'Not linked to the billing yet'; $o['pace_amount'] = 0; return $o;
    }
    $st = $r['stats'];
    // a score worked out by itself that the owner may type instead (the Bike Pharma manager's staff performance, satisfaction)
    if ($k['rule'] === 'score') {
        $t = $r['typed'][$key] ?? null; $o['typed'] = $t;
        if ($key === 'staff_perf') {
            $tm = (string)($r['team'] ?? ''); $auto = $c['team_avg'][$tm] ?? null;
            $tl = $tm === 'service' ? 'service team (mechanics and advisors)' : (BS_TEAMS[$tm]['label'] ?? 'Bike Pharma') . ' team';
            $what = $auto === null ? 'Nobody else in the ' . $tl : 'The ' . $tl . ' reached ' . bs_num($auto) . '% of its incentive targets';
        }
        else {
            $rt = $f['rating'] ?? ['rated' => 0, 'five' => 0];
            $auto = (int)$rt['rated'] > 0 ? round(100 * (int)$rt['five'] / (int)$rt['rated'], 1) : null;
            $what = $auto === null ? 'No feedback call answered yet' : (int)$rt['five'] . ' of ' . (int)$rt['rated'] . ' answered feedback calls with 5 stars';
            if (in_array('bs.feedback_calls', $f['missing'] ?? [], true)) { $auto = null; $what = 'Feedback calls not readable now'; }
            elseif (!empty($k['feedback']) && !bs_feedback_real()) { $auto = null; $what = $r['scheme'] === 'pharma_manager' ? 'No customer feedback in the system for Bike Pharma yet' : 'The feedback calls are not verified yet'; }
            // Sam 4 Dec 00:38 IST ("कस्टमर सेटिस्फिकेशन कैसे हो गया ... वो डेटा भी आप दिखा दो सिस्टम से"), the service manager's no
            // repeated complaints from the job cards: completed in the month, back for a new job card within BS_BACK_DAYS (a repeated
            // complaint, by the mechanic who did it) and the repeat customers (came again later for a new service)
            if ($r['scheme'] === 'service_manager') {
                $jc = 0; $bk = 0; $rep = 0; $by = []; $nm = [];
                foreach ($f['people']['mechanic'] ?? [] as $p) $nm[(int)$p['id']] = (string)$p['name'];
                foreach ($f['adviser'] ?? [] as $x) { $jc += (int)($x['vehicles'] ?? 0); $rep += (int)($x['repeat'] ?? 0); }
                foreach ($f['mechanic'] ?? [] as $id => $x) {
                    $b = (int)($x['back'] ?? 0); $bk += $b;
                    if ($b > 0) $by[] = ['name' => $nm[(int)$id] ?? ('Mechanic ' . $id), 'back' => $b, 'jobs' => (int)($x['vehicles'] ?? 0)];
                }
                usort($by, function ($a, $b) { return [$b['back'], $a['name']] <=> [$a['back'], $b['name']]; });
                $o['sat'] = ['jobs' => $jc, 'back' => $bk, 'repeat' => $rep, 'days' => BS_BACK_DAYS, 'by_mech' => array_slice($by, 0, 20)];
                $basis = $jc > 0 ? bs_plural($jc, 'job card') . ' completed · ' . bs_plural($bk, 'vehicle') . ' back within ' . BS_BACK_DAYS . ' days (' . bs_num(round(100 * $bk / $jc, 1)) . '%) · '
                        . bs_num(floor(1000 * ($jc - $bk) / $jc) / 10) . '% with no repeated complaint · ' . bs_plural($rep, 'repeat customer')
                    : 'No completed job card' . ($closed ? ' in the month' : ' yet');
                if ($auto === null) $what = $basis; else $o['hint'] = $basis;
            }
        }
        $o['auto'] = $auto;
        $v = $t !== null ? (float)$t['value'] : $auto;
        if ($v === null) { $o['status'] = $closed ? 'miss' : 'wait'; $o['text'] = $what; $o['pace_amount'] = 0; return $o; }
        $o['value'] = (float)$v; $o['amount'] = (int)bs_kpi_amount($k, $v); $o['reach'] = max(0, min(1, $v / 100));
        $o['text'] = $t !== null ? 'Score ' . bs_num($v) . '% · typed by ' . preg_replace('/\s*\(.*\)$/', '', $t['by']) . ($auto !== null ? ' (by itself: ' . bs_num($auto) . '%)' : '') : $what;
        $o['status'] = $closed ? $fin($o['amount'] >= $max, $o['amount'] > 0) : ($o['amount'] >= $max ? 'ok' : ($o['amount'] > 0 ? 'risk' : 'behind'));
        $o['pace_amount'] = $o['amount'];
        return $o;
    }
    // the Bike Pharma counter work (billing.js incWork): his parts requests, parts added and orders (his counter's brands)
    if ($k['rule'] === 'work') {
        $W = $f['work'] ?? [];
        $part = $key === 'barcode' ? 'added' : ($key === 'order_ontime' ? 'orders' : 'req');
        if (empty($W[$part]['ok'])) {
            $o['status'] = 'err'; $o['pace_amount'] = 0;
            $o['text'] = ($part === 'added' ? 'The parts list' : ($part === 'orders' ? 'The Daily Order Sheet' : 'The parts requests')) . ' could not be read now' . (!empty($W[$part]['error']) ? ' (' . mb_substr((string)$W[$part]['error'], 0, 90) . ')' : '');
            return $o;
        }
        $w = $r['work'] ?? bs_work_of($f, []);
        $ctr = $r['counter'] ?? null;
        if (empty($r['link']['names']) && !($key === 'order_ontime' && $ctr)) {     // his own work needs his billing login
            $o['status'] = 'link'; $o['pace_amount'] = 0;
            $o['text'] = 'No billing login found for this person: the owner ticks it once (Billing link)';
            return $o;
        }
        if ($key === 'barcode') { $all = $w['added']; $done = $w['barcode']; $noun = 'parts added with a barcode'; }
        elseif ($key === 'estimation') { $all = $w['parts']; $done = $w['marked']; $noun = 'parts answered on the requests attended'; }
        elseif ($key === 'notification') { $all = $w['req']; $done = $w['on_time']; $noun = 'requests attended within 15 minutes'; }
        elseif ($ctr) { $all = (int)$ctr['orders'][0]; $done = (int)$ctr['orders'][1]; $noun = 'order lines of ' . $ctr['brands'] . ' received in full'; }
        else { $all = $w['orders']; $done = $w['received']; $noun = 'own order lines received in full'; }
        $who = ' (billing login ' . implode(', ', $r['link']['names'] ?? []) . ')';
        if ($all <= 0) {
            if ($key === 'barcode') {
                $o['amount'] = $max; $o['reach'] = 1; $o['status'] = $closed ? 'done' : 'ok'; $o['pace_amount'] = $max;
                $o['text'] = 'No part added' . ($closed ? ' this month' : ' so far') . ': none without a barcode';
                return $o;
            }
            $o['status'] = $closed ? 'miss' : 'wait'; $o['pace_amount'] = 0;
            $o['text'] = ($key === 'order_ontime' ? 'No order line on the Daily Order Sheet' . ($ctr ? ' for ' . $ctr['brands'] : '') . ($closed ? '' : ' yet') . ($ctr ? '' : $who)
                : ($key === 'estimation' ? 'No part of a workshop request answered' : 'No workshop parts request attended') . ($closed ? '' : ' yet') . $who);
            return $o;
        }
        $pc = 100 * $done / $all;
        $o['value'] = round($pc, 1);
        $o['amount'] = (int)($pc >= $k['full'] ? $max : (isset($k['invalid']) && $pc >= $k['invalid'] ? round($max / 2) : 0));
        $o['reach'] = min(1, $pc / $k['full']);
        $o['text'] = $done . ' of ' . $all . ' ' . $noun . ' (' . bs_num(floor($pc * 10) / 10) . '%)';
        if ($o['amount'] < $max) {
            $need = (int)ceil($k['full'] / 100 * $all - 1e-9);
            if ($key === 'notification' && $all - $done > 0) $o['hint'] = ($all - $done) . ' request' . ($all - $done === 1 ? ' was' : 's were') . ' attended after 15 minutes.';
            elseif ($need > $done) $o['hint'] = 'Needs ' . $need . ' of ' . $all . ' for the full amount.';
        }
        $o['status'] = $closed ? $fin($o['amount'] >= $max, $o['amount'] > 0) : ($o['amount'] >= $max ? 'ok' : ($o['amount'] > 0 ? 'risk' : 'behind'));
        $o['pace_amount'] = $o['amount'];
        return $o;
    }
    switch ($k['rule']) {
        case 'min':
            if ($key === 'vehicles') {
                $v = (int)($st['vehicles'] ?? 0); $full = (int)$k['full'];
                $o['value'] = $v; $o['reach'] = min(1, $v / $full); $o['amount'] = $v >= $full ? $max : 0;
                if ($closed) { $o['status'] = $fin($v >= $full); $o['text'] = $v . ' job cards (needs ' . $full . ')'; $o['pace_amount'] = $o['amount']; break; }
                $p = $proj($v); $o['pace'] = $p; $o['pace_amount'] = $p !== null ? ($p >= $full ? $max : 0) : null;
                $o['text'] = $v . ' of ' . $full . ($p !== null ? ' · on pace for ' . (int)round($p) : '');
                $o['status'] = $v >= $full ? 'done' : ($p === null ? 'ok' : ($p >= $full * 1.1 ? 'ok' : ($p >= $full ? 'risk' : 'behind')));
                break;
            }
            // gross margin against the owner's target; Sam 2 Dec 9:41 IST: the parts in stock with a purchase price and a margin (data
            // clean) and those still pending, the Bike Pharma manager's work
            $t = $r['target']['margin_target'] ?? null; $m = $f['pharma']['margin'] ?? null;
            $o['target'] = $t;
            $K = $f['pharma']['stock'] ?? null;
            if ($K && (int)$K['parts'] > 0) {
                $o['stock'] = ['parts' => (int)$K['parts'], 'clean' => (int)$K['clean'], 'no_cost' => (int)$K['no_cost'], 'no_margin' => (int)$K['no_margin'], 'value' => (float)$K['value'], 'pending_value' => (float)$K['pending_value']];
                $o['hint'] = 'Data clean: purchase price and margin set on ' . number_format((int)$K['clean']) . ' of ' . number_format((int)$K['parts']) . ' parts in stock (' . (int)floor(100 * $K['clean'] / $K['parts']) . '%). Pending '
                    . number_format((int)$K['no_cost'] + (int)$K['no_margin']) . ': ' . number_format((int)$K['no_margin']) . ' with no margin (selling price not above the purchase price), ' . number_format((int)$K['no_cost']) . ' with no purchase price, worth ' . bs_inr((float)$K['pending_value']) . ' at the selling price.';
            }
            if ($t === null) {
                $o['status'] = 'type'; $o['by'] = 'owner'; $o['text'] = 'The owner types the target margin %'; $o['pace_amount'] = 0;
                $o['result'] = $m !== null ? 'Gross margin ' . bs_num($m) . '% this month · no target margin set' : 'No counter sale this month';
                if ($m !== null) $o['value'] = (float)$m;
                break;
            }
            $tv = (float)$t['value'];
            if ($m === null) { $o['status'] = $closed ? 'miss' : 'wait'; $o['text'] = 'No counter sale yet · target ' . bs_num($tv) . '%'; $o['pace_amount'] = 0; break; }
            $o['value'] = (float)$m; $o['amount'] = $m >= $tv ? $max : 0; $o['reach'] = $tv > 0 ? max(0, min(1, $m / $tv)) : 1;
            $o['text'] = bs_num($m) . '% · target ' . bs_num($tv) . '%';
            if ((float)($f['pharma']['no_cost'] ?? 0) > 0) $o['hint'] = trim(bs_inr($f['pharma']['no_cost']) . ' of parts sold with no purchase price in the billing count with no profit. ' . $o['hint']);
            $o['status'] = $closed ? $fin($m >= $tv) : ($m >= $tv ? 'ok' : 'behind');
            $o['pace_amount'] = $o['amount'];
            break;
        case 'cbminus':                                                 // First-time fix (Sam 11 Dec 2026)
            // the system finds the repeat work of a bike back within BS_BACK_DAYS by itself (the admin panel's server/comeback.js) and
            // takes the mechanic's share of its cost off this part: not a fine, never below ₹0, nobody types or changes it
            $cb = $c['feed']['comebacks'] ?? null; $veh = (int)($st['vehicles'] ?? 0);
            if (!is_array($cb) || empty($cb['ok'])) { $o['status'] = 'err'; $o['text'] = 'The comebacks are not in the numbers yet (update the admin panel)'; $o['pace_amount'] = 0; break; }
            $m = !empty($r['link']) && $r['link']['kind'] === 'mechanic' ? ($cb['mechanic'][(string)$r['link']['id']] ?? null) : null;
            $n = (int)($m['n'] ?? 0); $minus = (int)($m['minus'] ?? 0); $pct = (int)($cb['shares']['fix'] ?? 60);
            $o['value'] = $n; $o['minus'] = $minus; $o['cb'] = $m['items'] ?? [];
            if ($veh <= 0 && $n <= 0) { $o['status'] = $closed ? 'miss' : 'wait'; $o['text'] = 'No completed job card yet'; $o['pace_amount'] = 0; break; }
            $o['amount'] = max(0, $max - $minus); $o['reach'] = $max > 0 ? $o['amount'] / $max : 0;
            if ($n > 0) {
                $f = $m['items'][0] ?? null;
                $o['text'] = bs_plural($n, 'comeback') . ' · ' . bs_inr(-$minus) . ($f ? ' · ' . $f['vehicle'] . ' back ' . date('j M', strtotime($f['day'])) . ($f['what'] !== '' ? ' (' . $f['what'] . ')' : '') : '');
                $o['hint'] = 'Counted by the system: ' . $pct . '% of the repeat work\'s cost (at most ' . bs_inr((int)($cb['max'] ?? 2000)) . ' a comeback). Not a fine.';
                $o['status'] = $closed ? $fin($o['amount'] >= $max, $o['amount'] > 0) : ($o['amount'] > 0 ? 'behind' : 'lost');
            } else {
                $o['text'] = '0 comebacks' . ($closed ? '' : ' so far') . ' · no repeat work within ' . BS_BACK_DAYS . ' days';
                if (!$closed) $o['hint'] = 'A bike back for the same work takes ' . $pct . '% of its cost off this part (counted by the system).';
                $o['status'] = $closed ? 'done' : 'ok';
            }
            $o['pace_amount'] = $o['amount'];
            break;
        case 'zero':                                                    // comebacks (before 11 Dec 2026)
            // Sam 2 Dec 9:46 IST: the vehicles back within BS_BACK_DAYS (the job cards), and the feedback calls once they are real
            $real = bs_feedback_real(); $back = (int)($st['back'] ?? 0); $calls = $real ? (int)($st['comebacks'] ?? 0) : 0;
            $auto = $back + $calls; $t = $r['typed'][$key] ?? null;
            if (!isset($st['back']) && $t === null) {
                $o['status'] = 'err'; $o['text'] = 'The job cards\' comebacks are not in the numbers yet (update the admin panel)'; $o['pace_amount'] = 0; $o['auto'] = 0; break;
            }
            $v = $t !== null ? (int)$t['value'] : $auto; $veh = (int)($st['vehicles'] ?? 0);
            $o['value'] = $v; $o['auto'] = $auto; $o['typed'] = $t;
            if ($veh <= 0) { $o['status'] = $closed ? 'miss' : 'wait'; $o['text'] = 'No completed job card yet'; }
            elseif ($v > 0) {
                $o['status'] = $closed ? 'miss' : 'lost'; $bk = $st['bk'][0] ?? null;
                $o['text'] = bs_plural($v, 'comeback') . ($bk && $t === null ? ' · ' . $bk['vehicle'] . ' done ' . date('j M', strtotime($bk['done'])) . ', back ' . date('j M', strtotime($bk['again']['day'])) : '');
                if ($t === null) $o['hint'] = 'Vehicles back for a new job card within ' . BS_BACK_DAYS . ' days' . ($real ? ' or a feedback call saying the problem was not solved' : '') . '. Not the mechanic\'s fault (a new problem, a part defect)? The mechanic manager types the right number.';
            } else {
                $o['amount'] = $max; $o['reach'] = 1; $o['status'] = $closed ? 'done' : 'ok';
                $o['text'] = '0 comebacks' . ($closed ? '' : ' so far') . ' · no vehicle back within ' . BS_BACK_DAYS . ' days'; if (!$closed) $o['hint'] = 'One comeback by the mechanic\'s fault makes it ₹0.';
            }
            if ($t !== null) $o['text'] .= ' · set by ' . preg_replace('/\s*\(.*\)$/', '', $t['by']) . ($auto !== $v ? ' (by itself: ' . $auto . ')' : '');
            $o['pace_amount'] = $o['amount'];
            break;
        case 'share':                                                   // 5-star share
            if (!empty($k['feedback']) && !bs_feedback_real()) {    // Sam 2 Dec 9:46 IST: the calls in the billing are not real calls yet
                $o['status'] = 'off'; $o['pace_amount'] = 0; $o['value'] = null;
                $o['text'] = 'Not counted this month: the feedback calls are not verified yet';
                break;
            }
            if (in_array('bs.feedback_calls', $f['missing'] ?? [], true)) { $o['status'] = 'err'; $o['text'] = 'Feedback calls not readable now'; $o['pace_amount'] = 0; break; }
            $rated = (int)($st['rated'] ?? 0); $five = (int)($st['five'] ?? 0);
            if ($rated <= 0) { $o['status'] = $closed ? 'miss' : 'wait'; $o['text'] = 'No feedback call answered yet'; $o['pace_amount'] = 0; break; }
            $sh = $five / $rated;
            $o['value'] = round(100 * $sh, 1); $o['amount'] = (int)round($max * $sh); $o['reach'] = $sh;
            $o['text'] = $five . ' of ' . $rated . ' five-star (' . round(100 * $sh) . '%)';
            $o['status'] = $closed ? $fin($five === $rated, $five > 0) : 'ok';
            $o['pace_amount'] = $o['amount'];
            break;
        case 'each':                                                    // repeat customers
            $n = (int)($st['repeat'] ?? 0); $each = (int)$k['each']; $cap = (int)floor($max / $each);
            $o['value'] = $n; $o['amount'] = (int)min($max, $n * $each); $o['reach'] = min(1, $n / $cap);
            $o['text'] = $n . ' × ₹' . $each . ($n >= $cap ? ' (max reached)' : '');
            if ($closed) { $o['status'] = $fin($n >= $cap, $n > 0); $o['pace_amount'] = $o['amount']; break; }
            $p = $proj($n); $o['pace'] = $p;
            $o['pace_amount'] = $p !== null ? (int)min($max, round($p) * $each) : null;
            if ($p !== null && $n < $cap) $o['text'] .= ' · on pace for ' . min($cap, (int)round($p)) . (round($p) >= $cap ? ' (max)' : '');
            $o['status'] = $n >= $cap ? 'done' : 'ok';
            break;
        case 'top':                                                     // advisor vehicles: share of the top advisor
            $v = (int)($st['vehicles'] ?? 0); $top = (int)$c['top'];
            $o['value'] = $v; $o['amount'] = $top > 0 ? (int)round($max * min(1, $v / $top)) : 0; $o['reach'] = $top > 0 ? $v / $top : 0;
            $o['text'] = $v > 0 && $v === $top ? $v . ' job cards (top)' : $v . ' of top ' . $top . ' job cards';
            $o['status'] = $closed ? $fin($v > 0 && $v === $top, $v > 0) : ($v > 0 ? 'ok' : 'wait');
            $o['pace_amount'] = $o['amount'];
            break;
        case 'band':
            if ($key === 'collection') {
                $cl = $f['pharma']['collection'] ?? ['pct' => null];
                if ($cl['pct'] === null) {
                    $o['amount'] = $max; $o['reach'] = 1; $o['status'] = $closed ? 'done' : 'ok';
                    $o['text'] = 'No dealer bill fell due' . ($closed ? ' in the month' : ' yet');
                } else {
                    $pc = (float)$cl['pct']; $o['value'] = $pc; $o['amount'] = (int)bs_kpi_amount($k, $pc); $o['reach'] = min(1, $pc / 95);
                    $o['text'] = bs_inr($cl['on_time']) . ' of ' . bs_inr($cl['due']) . ' paid by the due date (' . round($pc) . '%) · ' . bs_plural((int)$cl['bills'], 'bill');
                    $o['status'] = $closed ? $fin($pc >= 95, $pc >= 90) : ($pc >= 95 ? 'ok' : 'behind');
                }
                $o['pace_amount'] = $o['amount'];
                break;
            }
            // the monthly sales target (Sam's sheet, 2 Dec 8:55 IST): the Bike Pharma bills of the month (the counter sale to customers
            // and mechanics, and the wholesale paid or on dealer credit, as the Sales Report) as % of the owner's target, else ₹5 lakh
            $P = $f['pharma'] ?? []; $T = $P['types'] ?? null;
            $t = $r['target']['branch_target_amt'] ?? null; $sales = (float)($P['sales'] ?? 0);
            $tv = $t !== null && (float)$t['value'] > 0 ? (float)$t['value'] : (float)BS_PHARMA_TARGET;
            $o['target'] = $t; $o['target_value'] = $tv;
            $pc = 100 * $sales / $tv;
            $o['value'] = round($pc, 1); $o['amount'] = (int)bs_kpi_amount($k, $pc); $o['reach'] = min(1, $pc / 100);
            $o['text'] = bs_inr($sales) . ' of ' . bs_inr($tv) . ' (' . (int)floor($pc) . '%)';
            $ty = function (string $a) use ($T) { return (float)($T[$a]['sales'] ?? 0); };
            if ($T) $o['split'] = ['counter' => $ty('regular') + $ty('mechanic'), 'customers' => $ty('regular'), 'mechanics' => $ty('mechanic'),
                'wholesale' => $ty('wholesale') + $ty('credit'), 'wholesale_paid' => $ty('wholesale'), 'wholesale_credit' => $ty('credit'), 'workshop' => (float)($P['workshop'] ?? 0)];
            $o['hint'] = ($T ? 'Counter sale ' . bs_inr($o['split']['counter']) . ' (customers ' . bs_inr($ty('regular')) . ', mechanics ' . bs_inr($ty('mechanic')) . ') · wholesale '
                    . bs_inr($o['split']['wholesale']) . ' (paid ' . bs_inr($ty('wholesale')) . ', on dealer credit ' . bs_inr($ty('credit')) . ').' : '')
                . (isset($P['workshop']) ? ' Job card parts ' . bs_inr($P['workshop']) . ' are the workshop\'s and do not count.' : '')
                . ($pc < 100 ? ' ' . bs_inr($tv - $sales) . ' more for the full amount' . ($pc < 90 ? ', ' . bs_inr(0.9 * $tv - $sales) . ' more for half.' : '.') : '');
            if ($closed) { $o['status'] = $fin($pc >= 100, $pc >= 90); $o['pace_amount'] = $o['amount']; break; }
            $p = $proj($pc); $o['pace'] = $p; $o['pace_amount'] = $p !== null ? (int)bs_kpi_amount($k, $p) : null;
            if ($p !== null) $o['text'] .= ' · on pace for ' . round($p) . '%';
            $q = $p ?? $pc;
            $o['status'] = $pc >= 100 ? 'done' : ($p === null ? 'ok' : ($q >= 105 ? 'ok' : ($q >= 100 ? 'risk' : 'behind')));
            break;
        case 'target':                                                  // counter sales: his counter's brands, or his own billing login(s)
            $ctr = $r['counter'] ?? null;
            if ($ctr) $sales = (float)$ctr['sales'];
            else {
                $sales = 0.0; $bills = 0;
                $mine = array_map('strtolower', array_map('trim', $r['link']['names'] ?? []));
                foreach ($f['pharma']['staff'] ?? [] as $x) if (in_array(strtolower(trim((string)$x['name'])), $mine, true)) { $sales += (float)$x['sales']; $bills += (int)$x['bills']; }
            }
            $t = $r['target']['sales_target'] ?? null; $tv = $t !== null && (float)$t['value'] > 0 ? (float)$t['value'] : (float)$k['target'];
            $o['target'] = $t; $o['target_value'] = $tv;
            $o['value'] = $sales; $o['amount'] = $sales >= $tv ? $max : 0; $o['reach'] = min(1, $sales / $tv);
            $o['text'] = ($ctr ? 'Counter ' . $ctr['no'] . ' (' . $ctr['brands'] . '): ' : '') . bs_inr($sales) . ' of ' . bs_inr($tv) . ' (' . (int)floor(100 * $sales / $tv) . '%)'
                . ($ctr ? '' : ' · ' . bs_plural($bills, 'bill') . ' (own login)');
            $o['hint'] = ($ctr ? 'Counter bills only. The parts of its brands on job card (service) bills, ' . bs_inr($ctr['workshop']) . ', are the workshop\'s and do not count. ' . implode(' + ', $ctr['people']) . ' share its sales and its target.'
                : 'On no counter: the bills of the own billing login count.') . ($sales < $tv ? ' ' . bs_inr($tv - $sales) . ' more for the incentive.' : '');
            if ($closed) { $o['status'] = $fin($sales >= $tv); $o['pace_amount'] = $o['amount']; break; }
            $p = $proj($sales); $o['pace'] = $p; $o['pace_amount'] = $p !== null ? ($p >= $tv ? $max : 0) : null;
            if ($p !== null && $sales < $tv) $o['text'] .= ' · on pace for ' . bs_lakh($p);
            $o['status'] = $sales >= $tv ? 'done' : ($p === null ? 'ok' : ($p >= $tv * 1.1 ? 'ok' : ($p >= $tv ? 'risk' : 'behind')));
            break;
        case 'svc':                                                     // the service manager: the paid service bills against the owner's target
            $SV = $f['service'] ?? null;
            if ($SV === null) { $o['status'] = 'err'; $o['text'] = 'The service bills are not in the numbers yet (update the admin panel)'; $o['pace_amount'] = 0; break; }
            $sales = (float)$SV['sales']; $tv = (float)$k['target']; $o['value'] = $sales;
            $o['svc'] = bs_svc_detail($SV, $tv, (string)($f['month'] ?? ''));
            $o['hint'] = 'Parts ' . bs_inr($o['svc']['parts']) . ' · labour ' . bs_inr($o['svc']['labour']) . ' · ' . bs_plural($o['svc']['bills'], 'paid service bill') . ($o['svc']['free'] ? ' (' . $o['svc']['free'] . ' free services)' : '') . '.';
            if ($tv <= 0) {
                $o['status'] = 'type'; $o['by'] = 'owner'; $o['pace_amount'] = 0;
                $o['text'] = 'Service sales ' . bs_inr($sales) . ' · the owner types the target and the amount in Settings > Incentives';
                $o['result'] = 'Service sales ' . bs_inr($sales) . ' · no target set';
                break;
            }
            $pc = 100 * $sales / $tv; $band = ['rule' => 'band'] + $k;     // the sheet: 100% full, 90-99% half, below 90% ₹0
            $o['target_value'] = $tv; $o['reach'] = min(1, $pc / 100);
            $o['text'] = bs_inr($sales) . ' of ' . bs_inr($tv) . ' (' . (int)floor($pc) . '%)' . ($o['svc']['reached'] !== '' ? ' · target reached on ' . date('j M', strtotime($o['svc']['reached'])) : '');
            if ($pc < 100) $o['hint'] .= ' ' . bs_inr($tv - $sales) . ' more for the full amount' . ($pc < 90 ? ', ' . bs_inr(0.9 * $tv - $sales) . ' more for half.' : '.');
            if ($max <= 0) {                                            // the target is there, the amount is not typed yet
                $o['status'] = 'type'; $o['by'] = 'owner'; $o['pace_amount'] = 0;
                $o['text'] .= ' · the owner types the amount in Settings > Incentives';
                break;
            }
            $o['amount'] = (int)bs_kpi_amount($band, $pc);
            if ($closed) { $o['status'] = $fin($pc >= 100, $pc >= 90); $o['pace_amount'] = $o['amount']; break; }
            $p = $proj($sales); $o['pace'] = $p; $o['pace_amount'] = $p !== null ? (int)bs_kpi_amount($band, 100 * $p / $tv) : null;
            if ($p !== null && $sales < $tv) $o['text'] .= ' · on pace for ' . bs_lakh($p);
            $o['status'] = $sales >= $tv ? 'done' : ($p === null ? 'ok' : ($p >= $tv * 1.1 ? 'ok' : ($p >= $tv ? 'risk' : 'behind')));
            break;
        case 'ml':                                                      // The Moto Lab sales with GST (Sam 2 Dec 15:59 IST: as the Sales Report)
            $ml = $f['motolab'] ?? ['ok' => false];
            if (empty($ml['ok'])) { $o['status'] = 'err'; $o['text'] = 'The Moto Lab bills are not readable now'; $o['pace_amount'] = 0; break; }
            $st = (float)($k['start'] ?? bs_ml_start()); $low = $st > BS_ML_MIN;
            $net = (float)($ml['sales'] ?? $ml['net']);                 // 'net' = the sales counted (with GST), kept by that name for the page
            $mlo = ['net' => $net, 'pace' => null, 'bills' => (int)$ml['bills'], 'gst' => (float)($ml['gst'] ?? 0), 'gst_in' => true, 'start' => $st, 'min' => BS_ML_MIN];
            if ((int)$ml['bills'] <= 0 && $net <= 0) {
                $o['status'] = $closed ? 'miss' : 'wait'; $o['pace_amount'] = 0; $o['ml'] = ['net' => 0.0, 'bills' => 0, 'gst' => 0.0] + $mlo;
                $o['text'] = 'No paid Moto Lab bill' . ($closed ? ' in the month' : ' yet') . ' · ' . bs_inr($st) . ' (with GST) starts the incentive';
                break;
            }
            $o['value'] = $net; $o['amount'] = (int)bs_kpi_amount($k, $net); $o['reach'] = min(1, $net / $st);
            $p = $closed ? null : $proj($net); $o['pace'] = $p;
            $o['pace_amount'] = $closed ? $o['amount'] : ($p !== null ? (int)bs_kpi_amount($k, $p) : null);
            $o['ml'] = ['pace' => $p] + $mlo;
            $o['text'] = bs_inr($net) . ' of ' . bs_inr($st) . ' with GST (' . (int)floor(100 * $net / $st) . '%)' . ($net >= $st ? ' · target reached' : '')
                . ($p !== null ? ' · on pace for ' . bs_lakh($p) . ' = ' . bs_inr($o['pace_amount']) : '');
            $nextAt = $net < $st ? $st : $st + BS_ML_STEP * (floor(($net - $st) / BS_ML_STEP) + 1);
            $o['hint'] = bs_plural((int)$ml['bills'], 'paid bill') . ' in the month, with GST as on the bills (the Sales Report); ' . bs_inr($mlo['gst']) . ' of it is GST. '
                . ($net < $st ? bs_inr($st - $net) . ' more sales ' . ($closed ? 'were needed for' : 'start') . ' the incentive of ' . bs_inr($k['base']) . '.'
                    : bs_inr($k['base']) . ' at ' . bs_lakh($st) . ($o['amount'] > $k['base'] ? ' + ' . bs_inr($o['amount'] - $k['base']) . ' (' . (int)(($o['amount'] - $k['base']) / 1000) . ' × ₹50,000 above it)' : '') . '.'
                        . ($closed ? '' : ' ' . bs_inr($nextAt - $net) . ' more for the next ₹1,000.'));
            $q = $closed ? $net : ($p ?? $net);
            if ($q < BS_ML_MIN && ($closed || $p !== null)) $o['warn'] = 'Below the ₹5 lakh ' . ($low ? 'minimum ' : '') . 'target' . ($closed ? '' : ' at this pace');
            if ($closed) $o['status'] = $fin($net >= $st);
            else $o['status'] = $net >= $st ? 'ok' : ($p === null ? 'ok' : ($p >= $st * 1.05 ? 'ok' : ($p >= $st ? 'risk' : 'behind')));
            break;
    }
    return $o;
}

/**
 * The shop's holidays of a month so far (Sam 2 Dec 9:35-9:49 IST: "वीक ऑफ भी है, हॉलीडेज भी है", attendance 95% "छुट्टी छोड़ के"):
 * a past day on which nobody marked at all (10 Nov) is not a working day for anyone; on every other day a working day with no
 * mark is absent, before BS_WEEKOFF_START too (the old app's days: counting them as no day at all made 95% too easy).
 */
function bs_shut_days(PDO $db, string $from, string $to, string $today): array {
    $shut = [];
    $last = min($to, date('Y-m-d', strtotime($today . ' -1 day')));
    if ($last < $from) return $shut;
    $st = $db->prepare('SELECT DISTINCT attendance_date FROM attendance WHERE attendance_date BETWEEN ? AND ?');
    $st->execute([$from, $last]);
    $marked = [];
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $d) $marked[substr((string)$d, 0, 10)] = true;
    for ($d = $from; $d <= $last; $d = date('Y-m-d', strtotime($d . ' +1 day'))) if (!isset($marked[$d])) $shut[$d] = true;
    return $shut;
}
/** A person's month for the incentives: the attendance summary without the shop's holidays, each late day with its entry time
 *  and each day off (Sam 2 Dec 9:55 IST: "कब कब लेट हुई है वो भी दिखाना है, टाइमिंग"). */
function bs_inc_summary(array $u, string $from, string $to, array $rows, array $map, string $today, array $shut): array {
    $per = bs_period_summary($u, $from, $to, $rows, $map, $today);
    $sum = $per['summary'];
    $sum['holiday'] = 0; $sum['holiday_days'] = []; $sum['no_mark'] = 0; $sum['late_days'] = []; $sum['off_days'] = [];
    foreach ($per['days'] as $ds => $x) {
        $rec = $x['record'] ?? null;
        if (isset($shut[$ds]) && empty($rec) && ($x['status'] === 'no_record' || $x['status'] === 'absent')) {
            $sum['working_days']--; $sum['holiday']++; $sum['holiday_days'][] = $ds;
            if ($x['status'] === 'absent') { $sum['absent']--; $sum['absent_no_entry']--; }
            continue;
        }
        if ($x['status'] === 'no_record') { $sum['absent']++; $sum['absent_no_entry']++; $sum['no_mark']++; $x['status'] = 'absent'; }
        if ($rec && !empty($rec['is_late'])) {
            $et = (string)($rec['entry_time'] ?? ''); $et = preg_match('/(\d{1,2}):(\d{2})/', substr($et, -8), $m) ? sprintf('%02d:%s', (int)$m[1], $m[2]) : '';
            $sum['late_days'][] = ['date' => $ds, 'in' => $et, 'min' => (int)($rec['minutes_late'] ?? 0)];
        }
        if (in_array($x['status'], ['absent', 'leave', 'half_day'], true)) $sum['off_days'][] = ['date' => $ds, 'kind' => $x['status'] === 'absent' && empty($rec) ? 'no mark' : str_replace('_', ' ', $x['status'])];
    }
    return $sum;
}
/** The attendance numbers a row carries (the page's details and the PDF). */
function bs_att_out(array $s): array {
    $wd = (int)($s['working_days'] ?? 0); $up = (int)($s['upcoming_days'] ?? 0); $got = (float)($s['attended'] ?? 0);
    return ['working_days' => $wd, 'attended' => $got, 'late' => (int)($s['late'] ?? 0), 'absent' => (int)($s['absent'] ?? 0),
        'leaves' => (int)($s['leaves'] ?? 0), 'half_days' => (int)($s['half_days'] ?? 0), 'upcoming' => $up, 'holiday' => (int)($s['holiday'] ?? 0),
        'holiday_days' => $s['holiday_days'] ?? [], 'week_offs' => (int)($s['week_off_days'] ?? 0), 'week_off_worked' => (float)($s['week_off_worked'] ?? 0),
        'extra_off' => max(0.0, min(BS_WORK_DAYS, $wd - $up) - $got),
        'late_days' => $s['late_days'] ?? [], 'off_days' => $s['off_days'] ?? []];
}

/* ---------------- the month ---------------- */
/**
 * The month's sheet: ['month', 'status', 'closed', 'day', 'days', 'feed' => [ok, error, built, missing], 'rows' => [...],
 * 'teams', 'total', 'pace_total', 'max', ...]. $dept / $team limit the rows to one department or team (a manager's page:
 * either one); the top advisor, the comparisons and the team numbers are still worked out over everybody.
 */
function bs_incentive_sheet(PDO $db, string $month, ?string $dept = null, ?string $today = null, ?string $team = null): array {
    $today = $today ?? today();
    $from = $month . '-01';
    $to = date('Y-m-t', strtotime($from));
    $state = bs_month_state($db, $month);
    $mine = function (array $r) use ($dept, $team) {
        if ($dept === null && $team === null) return true;
        return ($dept !== null && $r['department'] === $dept) || ($team !== null && ($r['team'] ?? bs_scheme_team((string)$r['scheme'])) === $team);
    };
    if ($state['status'] === 'approved' && $state['snapshot']) {
        $snap = json_decode($state['snapshot'], true) ?: [];
        foreach ($snap['rows'] ?? [] as $i => $r) if (!isset($r['team'])) $snap['rows'][$i]['team'] = bs_scheme_team((string)$r['scheme']);
        if (!empty($snap['owner']['rows']) && empty($snap['fitted'])) {   // approved with the owner's amounts before 3 Dec: fitted the same way
            $snap['rows'] = bs_sheet_fit($db, $snap['rows'] ?? [], $snap['owner']['rows'],
                ['from' => $from, 'to' => $to, 'today' => $today, 'closed' => true, 'shut' => bs_shut_days($db, $from, $to, $today), 'ov' => bs_team_overrides()]);
            $snap['fitted'] = true;
        }
        $snap['rows'] = array_values(array_filter($snap['rows'] ?? [], $mine));
        if ($dept !== null || $team !== null) $snap['teams'] = bs_teams_of($snap['teams'] ?? [], $snap['rows']);
        $snap = bs_sheet_totals($snap);
        if ($dept !== null || $team !== null) unset($snap['owner']);      // the owner's sheet: the owner's page only
        $snap['status'] = 'approved'; $snap['approved_by'] = $state['approved_by']; $snap['approved_at'] = $state['approved_at'];
        return $snap;
    }
    $schemes = bs_incentive_schemes();
    $dim = (int)date('t', strtotime($from));
    $closed = $today > $to;
    $day = $today < $from ? 0 : ($closed ? $dim : (int)substr($today, 8, 2));
    $feed = $today < $from ? ['ok' => false, 'error' => 'This month has not started yet.'] : bs_feed($month);
    $c = ['closed' => $closed, 'frac' => $dim > 0 ? $day / $dim : 0, 'pace' => !$closed && $day >= 3, 'feed_ok' => !empty($feed['ok']), 'feed' => $feed, 'top' => 0];

    $users = array_values(array_filter($db->query("SELECT * FROM users WHERE status = 'active'")->fetchAll(PDO::FETCH_ASSOC),
        function ($u) use ($schemes) { $s = bs_user_scheme($u); return $s !== '' && isset($schemes[$s]); }));
    $ctrOf = bs_counter_of($users);
    $order = array_flip(array_keys($schemes));
    usort($users, function ($a, $b) use ($order, $ctrOf) {
        return [$order[bs_user_scheme($a)], $ctrOf[(int)$a['id']] ?? 9, strtolower($a['name'])] <=> [$order[bs_user_scheme($b)], $ctrOf[(int)$b['id']] ?? 9, strtolower($b['name'])];
    });
    $ids = array_map(function ($u) { return (int)$u['id']; }, $users);
    $map = bs_weekoff_map($db, $ids);
    $att = bs_attendance_rows($db, $ids, $from, $to);
    $vals = bs_incentive_values($db, $month);
    $carry = bs_incentive_carry($db, $month);
    $links = bs_counter_links();
    $ov = bs_team_overrides();
    $shut = bs_shut_days($db, $from, $to, $today);

    $rows = [];
    foreach ($users as $u) {
        $uid = (int)$u['id'];
        $scheme = bs_user_scheme($u);
        $sum = bs_inc_summary($u, $from, $to, $att[$uid] ?? [], $map, $today, $shut);
        $link = $c['feed_ok'] ? bs_billing_link($u, $scheme, $feed, $links) : null;
        $stats = [];
        if ($link && ($link['kind'] === 'mechanic' || $link['kind'] === 'adviser')) $stats = $feed[$link['kind']][(string)$link['id']] ?? [];
        $target = [];
        foreach (bs_target_keys() as $tk => $def) {
            if ($def[0] !== $scheme) continue;
            if (isset($vals[$uid][$tk])) $target[$tk] = ['value' => $vals[$uid][$tk]['value'], 'month' => $month, 'by' => $vals[$uid][$tk]['by']];
            elseif (isset($carry[$uid][$tk])) $target[$tk] = ['value' => $carry[$uid][$tk]['value'], 'month' => $carry[$uid][$tk]['month'], 'by' => ''];
        }
        $rows[] = ['user_id' => $uid, 'name' => $u['name'], 'department' => $u['department'], 'scheme' => $scheme, 'scheme_label' => $schemes[$scheme]['label'],
            'group' => $schemes[$scheme]['group'], 'chip' => $schemes[$scheme]['chip'], 'team' => bs_user_team($u, $ov), 'link' => $link, 'summary' => $sum, 'stats' => $stats,
            'typed' => $vals[$uid] ?? [], 'target' => $target];
    }
    // the counters (Sam 1 Dec; brand-wise 2 Dec): the parts of a counter's brands sold in the month (counter bills + job card
    // bills), the Daily Order Sheet lines of its brands, and one target for the counter, shared by its people
    $cs = bs_counter_sales($feed); $co = bs_counter_orders($feed);
    $ctr = [];
    foreach ($rows as $i => $r) if ($r['scheme'] === 'pharma_staff' && !empty($ctrOf[$r['user_id']])) $ctr[$ctrOf[$r['user_id']]][] = $i;
    $c['branch'] = ['sales' => 0.0, 'target' => 0.0, 'other' => (float)$cs[0]['sales'], 'by' => []];
    foreach (BS_COUNTERS as $no => $def) {
        $idx = $ctr[$no] ?? []; $names = []; $t = null;
        foreach ($idx as $i) {
            foreach ($rows[$i]['link']['names'] ?? [] as $n) { $l = strtolower(trim((string)$n)); if ($l !== '' && !isset($names[$l])) $names[$l] = trim((string)$n); }
            $uid = $rows[$i]['user_id'];
            // the counter's target: typed this month (the latest), else the latest one typed in a month before
            $cand = isset($vals[$uid]['sales_target']) ? ['value' => $vals[$uid]['sales_target']['value'], 'month' => $month, 'by' => $vals[$uid]['sales_target']['by'], 'at' => $vals[$uid]['sales_target']['at']]
                : (isset($carry[$uid]['sales_target']) ? ['value' => $carry[$uid]['sales_target']['value'], 'month' => $carry[$uid]['sales_target']['month'], 'by' => '', 'at' => ''] : null);
            if ($cand && (!$t || [$cand['month'], $cand['at']] > [$t['month'], $t['at']])) $t = $cand;
        }
        $c['branch']['sales'] += (float)$cs[$no]['sales']; $c['branch']['by'][$no] = (float)$cs[$no]['sales'];
        $c['branch']['target'] += $t && (float)$t['value'] > 0 ? (float)$t['value'] : (float)BS_COUNTER_TARGET;
        if (!$idx) continue;
        $cn = ['no' => $no, 'brands' => $def['brands'], 'people' => array_map(function ($i) use ($rows) { return $rows[$i]['name']; }, $idx),
            'names' => array_values($names), 'sales' => (float)$cs[$no]['sales'], 'counter' => (float)$cs[$no]['counter'], 'workshop' => (float)$cs[$no]['workshop'],
            'orders' => $co[$no]];
        foreach ($idx as $i) {
            $rows[$i]['counter'] = $cn;
            if ($t) $rows[$i]['target']['sales_target'] = ['value' => $t['value'], 'month' => $t['month'], 'by' => $t['by']];
            else unset($rows[$i]['target']['sales_target']);
        }
    }
    foreach ($rows as $i => $r) if ($r['scheme'] === 'pharma_staff') $rows[$i]['work'] = bs_work_of($feed, $r['link']['names'] ?? []);
    foreach ($rows as $r) if ($r['scheme'] === 'advisor' && $r['link']) $c['top'] = max($c['top'], (int)($r['stats']['vehicles'] ?? 0));

    $evalRow = function (array $r) use ($schemes, &$c, $closed): array {
        $kpis = [];
        foreach ($schemes[$r['scheme']]['kpis'] as $k) $kpis[] = bs_kpi_eval($k, $r, $c) + ['need' => $k['need'] ?? ''];
        // attendance is a must: below the gate nothing is paid this month (each part keeps what it would have been in 'cut')
        $gate = bs_att_gate($r['summary'], $closed);
        if ($gate['state'] === 'cut') foreach ($kpis as $i => $k) {
            $kpis[$i]['cut'] = (int)max($k['amount'], (int)($k['pace_amount'] ?? 0));
            $kpis[$i]['amount'] = 0; if ($k['pace_amount'] !== null) $kpis[$i]['pace_amount'] = 0;
        }
        $max = 0; $total = 0; $pace = 0; $type = ['manager' => 0, 'owner' => 0]; $n = ['lost' => 0, 'behind' => 0, 'risk' => 0, 'link' => 0, 'miss' => 0, 'err' => 0];
        foreach ($kpis as $k) {
            $max += $k['max']; $total += $k['amount']; $pace += $k['pace_amount'] ?? $k['amount'];
            if ($k['status'] === 'type') $type[$k['by'] === 'owner' ? 'owner' : 'manager']++;
            if (isset($n[$k['status']])) $n[$k['status']]++;
        }
        if ($gate['state'] === 'risk') $n['risk']++;
        $s = $r['summary'];
        $row = ['user_id' => $r['user_id'], 'name' => $r['name'], 'department' => $r['department'], 'scheme' => $r['scheme'], 'scheme_label' => $r['scheme_label'],
            'group' => $r['group'], 'chip' => $r['chip'], 'team' => $r['team'], 'link' => $r['link'], 'counter' => $r['counter'] ?? null, 'targets' => $r['target'], 'kpis' => $kpis, 'max' => $max, 'total' => $total,
            'pace_total' => $c['pace'] ? $pace : null, 'to_type' => $type, 'counts' => $n, 'gate' => $gate,
            'attendance' => bs_att_out($s),
            // Sam 2 Dec 9:46 IST: the details show the work (each job card), the vehicles back within BS_BACK_DAYS and the repeat
            // customers; the Bike Pharma manager's, the parts in stock still pending (no purchase price or no margin)
            'details' => ['repeat' => $r['stats']['rep'] ?? [], 'comebacks' => bs_feedback_real() ? ($r['stats']['cb'] ?? []) : [], 'vehicles' => (int)($r['stats']['vehicles'] ?? 0),
                'rated' => (int)($r['stats']['rated'] ?? 0), 'five' => (int)($r['stats']['five'] ?? 0), 'jobs' => $r['stats']['jobs'] ?? [], 'back' => $r['stats']['bk'] ?? [],
                'back_days' => BS_BACK_DAYS, 'feedback_real' => bs_feedback_real()]
                + ($r['scheme'] === 'pharma_manager' && !empty($c['feed']['pharma']['stock']) ? ['stock' => $c['feed']['pharma']['stock']] : [])];
        $row['state'] = bs_row_state($row, $closed);
        return $row;
    };
    // the teams first: a manager's staff performance is the share of their incentive the own team earned (the Bike Pharma manager;
    // the service manager, the sheet of 2 Dec 10:23 IST). A part nobody is paid now (the feedback call ratings while the calls are
    // not real calls) is left out of what a person could earn.
    $leads = ['pharma_manager' => 1, 'service_manager' => 1];
    $out = []; $avg = []; $c['team_avg'] = []; $real = bs_feedback_real();
    foreach ($rows as $i => $r) {
        if (isset($leads[$r['scheme']])) continue;
        $out[$i] = $evalRow($r);
        if ((string)$r['team'] === '' || $out[$i]['max'] <= 0) continue;
        $mx = 0;
        foreach ($schemes[$r['scheme']]['kpis'] as $k) if ($real || empty($k['feedback'])) $mx += (int)$k['max'];
        if ($mx > 0) $avg[$r['team']][] = min(1, ($c['pace'] ? $out[$i]['pace_total'] : $out[$i]['total']) / $mx);
    }
    if ($c['feed_ok']) foreach ($avg as $tm => $l) $c['team_avg'][$tm] = round(100 * min(1, array_sum($l) / count($l)), 1);
    $c['staff_avg'] = $c['team_avg']['pharma'] ?? null;
    foreach ($rows as $i => $r) if (isset($leads[$r['scheme']])) $out[$i] = $evalRow($r);
    ksort($out);
    $out = array_values($out);
    // Sam 3 Dec 15:56 IST: a month with the owner's amounts (his Excel) shows them as each person's incentive, part by part
    // (lib/incsheet.php); the owner's own list of the file keeps the system's amounts beside each name
    $own = bs_sheet_get($db, $month); $ownView = null;
    if ($own) {
        if ($dept === null && $team === null) $ownView = bs_sheet_view($db, $month, $out);
        $out = bs_sheet_fit($db, $out, $own['rows'], ['from' => $from, 'to' => $to, 'today' => $today, 'closed' => $closed, 'shut' => $shut, 'ov' => $ov]);
    }
    // Sam 11 Dec 2026: the comebacks' minus of the advisors, the service manager and the counter people (the admin panel's server/comeback.js)
    $out = bs_cb_minus($out, $feed, $closed);
    // comparisons for the details (over everybody)
    $cmp = ['mechanic' => [], 'advisor' => []];
    foreach ($out as $r) if (isset($cmp[$r['scheme']]) && $r['link']) $cmp[$r['scheme']][] = ['name' => $r['name'], 'v' => $r['details']['vehicles']];
    foreach ($cmp as &$l) usort($l, function ($a, $b) { return $b['v'] <=> $a['v']; });
    unset($l);
    $teams = bs_team_numbers($db, $out, $feed, $c);
    $out = array_values(array_filter($out, $mine));
    if ($dept !== null || $team !== null) $teams = bs_teams_of($teams, $out);       // a manager sees only the own team's numbers
    $sheet = ['month' => $month, 'status' => $state['status'], 'closed' => $closed, 'day' => $day, 'days' => $dim, 'pace' => $c['pace'],
        'feed' => ['ok' => $c['feed_ok'], 'error' => $c['feed_ok'] ? '' : (string)($feed['error'] ?? ''), 'built' => (string)($feed['built'] ?? ''), 'missing' => $feed['missing'] ?? []],
        'top_advisor_vehicles' => $c['top'], 'compare' => $cmp, 'staff_avg' => $c['staff_avg'], 'branch' => $c['branch'],
        'gate_pct' => (float)setting('inc_att_gate'), 'ml_start' => bs_ml_start(), 'teams' => $teams, 'made' => date('Y-m-d H:i', now_ts()), 'rows' => $out];
    $sheet = bs_sheet_totals($sheet);
    if ($own) $sheet['fitted'] = true;
    if ($ownView) $sheet['owner'] = $ownView;                           // the owner's own list of the file (the owner's page only)
    return $sheet;
}

/**
 * Comebacks (Sam 11 Dec 2026, the admin panel's server/comeback.js): the system's share of each repeat work's cost comes off the
 * card total of the advisor who made the last job card, the service manager and the counter person who never gave the part (by
 * name, else everybody of that counter); the mechanic's share is in First-time fix. Not a fine, never below ₹0, nobody types it.
 */
function bs_cb_minus(array $rows, array $feed, bool $closed): array {
    $cb = $feed['comebacks'] ?? null;
    if (!is_array($cb) || empty($cb['ok'])) return $rows;
    $add = [];
    $put = function (int $i, array $m, ?int $share = null) use (&$add) {
        $a = $add[$i] ?? ['total' => 0, 'n' => 0, 'items' => []];
        $whole = max(1, (int)$m['minus']); $a['total'] += $share ?? (int)$m['minus']; $a['n'] += (int)$m['n'];
        foreach ($m['items'] ?? [] as $it) { if ($share !== null) $it['share'] = (int)round((int)$it['share'] * $share / $whole); $a['items'][] = $it; }
        $add[$i] = $a;
    };
    foreach ($rows as $i => $r) {
        if ($r['scheme'] === 'advisor' && !empty($r['link']) && $r['link']['kind'] === 'adviser' && !empty($cb['adviser'][(string)$r['link']['id']])) $put($i, $cb['adviser'][(string)$r['link']['id']]);
        if ($r['scheme'] === 'service_manager' && !empty($cb['manager']['n'])) $put($i, $cb['manager']);
    }
    foreach ($cb['counter'] ?? [] as $c) {
        $who = bs_name_words((string)preg_replace('/\bcounter\s*\d*\b/i', ' ', (string)($c['name'] ?? ''))); $hit = [];
        if ($who) foreach ($rows as $i => $r) {
            if ($r['scheme'] !== 'pharma_staff') continue;
            if (array_intersect($who, bs_name_words($r['name'] . ' ' . implode(' ', $r['link']['names'] ?? [])))) { $hit = [$i]; break; }
        }
        if (!$hit && (int)($c['ctr'] ?? 0) > 0) foreach ($rows as $i => $r) if ($r['scheme'] === 'pharma_staff' && (int)($r['counter']['no'] ?? 0) === (int)$c['ctr']) $hit[] = $i;
        if (!$hit) continue;
        $each = intdiv((int)$c['minus'], count($hit)); $rest = (int)$c['minus'] - $each * count($hit);
        foreach ($hit as $j => $i) $put($i, $c, $each + ($j === 0 ? $rest : 0));
    }
    foreach ($add as $i => $a) {
        if ($a['total'] <= 0) continue;
        $r = $rows[$i];
        $rows[$i]['minus'] = $a + ['max' => (int)($cb['max'] ?? 2000), 'days' => (int)($cb['days'] ?? BS_BACK_DAYS)];
        $rows[$i]['total'] = max(0, $r['total'] - $a['total']);
        if (isset($r['pace_total'])) $rows[$i]['pace_total'] = max(0, $r['pace_total'] - $a['total']);
        if (empty($r['fit'])) $rows[$i]['state'] = bs_row_state($rows[$i], $closed);
    }
    return $rows;
}

/**
 * Each team's numbers for the page and the PDF: label, manager, people, earned, max, and the team's own numbers: Bike Pharma
 * sales (counter sale, wholesale, job card parts) against its target and the counters, the Service job cards, feedback and
 * comebacks, the Moto Lab sales. Key '' = the staff in no team (only when there are some).
 */
function bs_team_numbers(PDO $db, array $rows, array $feed, array $c): array {
    $ok = !empty($feed['ok']); $out = [];
    foreach (array_merge(array_keys(BS_TEAMS), ['']) as $k) {
        $list = array_values(array_filter($rows, function ($r) use ($k) { return ($r['team'] ?? '') === $k; }));
        if ($k === '' && !$list) continue;
        $def = BS_TEAMS[$k] ?? ['label' => 'No team', 'roles' => [], 'lead' => ''];
        $lead = ''; $leadRow = false;
        foreach ($list as $r) if ($r['scheme'] === $def['lead']) { $lead = $r['name']; $leadRow = true; break; }
        if ($lead === '' && $def['roles']) {
            try {
                $st = $db->prepare('SELECT name FROM admin_users WHERE is_active = 1 AND role IN (' . implode(',', array_fill(0, count($def['roles']), '?')) . ') ORDER BY id LIMIT 1');
                $st->execute($def['roles']); $lead = (string)($st->fetchColumn() ?: '');
            } catch (PDOException $e) { $lead = ''; }
        }
        $t = ['key' => $k, 'label' => $def['label'], 'lead' => $lead, 'lead_in' => $leadRow, 'people' => count($list),
            'total' => array_sum(array_column($list, 'total')), 'max' => array_sum(array_column($list, 'max')),
            'pace_total' => $c['pace'] ? array_sum(array_map(function ($r) { return $r['pace_total'] ?? $r['total']; }, $list)) : null,
            'full' => count(array_filter($list, function ($r) { return $r['max'] > 0 && $r['total'] >= $r['max']; })),
            'none' => count(array_filter($list, function ($r) { return $r['total'] <= 0; })),
            'cut' => count(array_filter($list, function ($r) { return ($r['gate']['state'] ?? '') === 'cut'; }))];
        if ($k === 'pharma' && $ok) {
            $P = $feed['pharma'] ?? []; $tv = (float)BS_PHARMA_TARGET; $split = null;
            foreach ($list as $r) if ($r['scheme'] === 'pharma_manager') foreach ($r['kpis'] as $x) if ($x['key'] === 'branch_target') { $tv = (float)($x['target_value'] ?? $tv); $split = $x['split'] ?? null; }
            $ctrs = [];
            foreach ($list as $r) if (!empty($r['counter']) && !isset($ctrs[$r['counter']['no']])) {
                $tt = (float)BS_COUNTER_TARGET;
                foreach ($r['kpis'] as $x) if ($x['key'] === 'sales') $tt = (float)($x['target_value'] ?? $tt);
                $ctrs[$r['counter']['no']] = ['no' => $r['counter']['no'], 'brands' => $r['counter']['brands'], 'people' => $r['counter']['people'], 'sales' => (float)$r['counter']['sales'],
                    'counter' => (float)$r['counter']['counter'], 'workshop' => (float)$r['counter']['workshop'], 'target' => $tt];
            }
            ksort($ctrs);
            $t['sales'] = (float)($P['sales'] ?? 0); $t['bills'] = (int)($P['bills'] ?? 0); $t['target'] = $tv; $t['split'] = $split;
            $t['margin'] = $P['margin'] ?? null; $t['counters'] = array_values($ctrs);
            $t['types'] = $P['types'] ?? null; $t['workshop'] = isset($P['workshop']) ? (float)$P['workshop'] : null;
        }
        if ($k === 'service' && $ok) {
            $jc = 0; $cb = 0; $real = bs_feedback_real();
            foreach ($feed['adviser'] ?? [] as $x) $jc += (int)($x['vehicles'] ?? 0);
            foreach ($feed['mechanic'] ?? [] as $x) $cb += (int)($x['back'] ?? 0) + ($real ? (int)($x['comebacks'] ?? 0) : 0);
            if (!empty($feed['comebacks']['ok'])) $cb = (int)$feed['comebacks']['n'];     // Sam 11 Dec 2026: the repeat work the system found
            $t['job_cards'] = $jc; $t['comebacks'] = $cb; $t['rated'] = (int)($feed['rating']['rated'] ?? 0); $t['five'] = (int)($feed['rating']['five'] ?? 0);
            $t['feedback_real'] = $real; $t['back_days'] = BS_BACK_DAYS;
            if (isset($feed['service'])) $t['svc'] = ['sales' => (float)$feed['service']['sales'], 'bills' => (int)$feed['service']['bills'], 'parts' => (float)($feed['service']['parts'] ?? 0),
                'labour' => (float)($feed['service']['labour'] ?? 0), 'free' => (int)($feed['service']['free'] ?? 0)];
            foreach ($list as $r) if ($r['scheme'] === 'service_manager') foreach ($r['kpis'] as $x) if ($x['key'] === 'svc_sales') {
                $t['svc_target'] = (float)($x['target_value'] ?? 0);
                if (isset($t['svc'])) $t['svc']['reached'] = (string)($x['svc']['reached'] ?? '');
            }
        }
        if ($k === 'motolab' && $ok && !empty($feed['motolab']['ok'])) $t['ml'] = ['net' => (float)($feed['motolab']['sales'] ?? $feed['motolab']['net']), 'gst' => (float)($feed['motolab']['gst'] ?? 0),
            'gst_in' => true, 'bills' => (int)$feed['motolab']['bills'], 'start' => bs_ml_start(), 'min' => BS_ML_MIN];    // with GST, as the Sales Report
        $out[] = $t;
    }
    return $out;
}

/** The team numbers of the teams these rows are in. */
function bs_teams_of(array $teams, array $rows): array {
    $keys = array_values(array_unique(array_map(function ($r) { return (string)($r['team'] ?? ''); }, $rows)));
    return array_values(array_filter($teams, function ($t) use ($keys) { return in_array((string)$t['key'], $keys, true); }));
}

/** The chip of a person: what to look at first. */
function bs_row_state(array $row, bool $closed): array {
    $n = $row['counts'];
    if (($row['gate']['state'] ?? '') === 'cut') return ['text' => 'No incentive: attendance', 'cls' => 'r', 'key' => 'gate'];
    if ($n['err']) return ['text' => 'Billing not read', 'cls' => 'o', 'key' => 'err'];
    if ($n['link']) return ['text' => 'Not linked', 'cls' => 'o', 'key' => 'link'];
    if ($closed) {
        $t = $row['to_type']['manager'] + $row['to_type']['owner'];
        if ($t) return ['text' => $t . ' to type', 'cls' => 'y', 'key' => 'type'];
        if ($row['max'] > 0 && $row['total'] >= $row['max']) return ['text' => 'Full', 'cls' => 'g', 'key' => 'full'];
        if ($row['total'] <= 0) return ['text' => 'Nothing earned', 'cls' => 'r', 'key' => 'none'];
        return ['text' => (int)round(100 * $row['total'] / max(1, $row['max'])) . '% earned', 'cls' => 'b', 'key' => 'part'];
    }
    if ($n['lost']) return ['text' => bs_plural($n['lost'], 'part') . ' lost', 'cls' => 'r', 'key' => 'lost'];
    if ($n['behind']) return ['text' => 'Behind', 'cls' => 'o', 'key' => 'behind'];
    if ($n['risk']) return ['text' => 'At risk', 'cls' => 'y', 'key' => 'risk'];
    return ['text' => 'On track', 'cls' => 'g', 'key' => 'on'];
}

function bs_sheet_totals(array $s): array {
    $rows = $s['rows'] ?? [];
    $s['total'] = array_sum(array_column($rows, 'total'));
    $s['max'] = array_sum(array_column($rows, 'max'));
    $s['pace_total'] = !empty($s['pace']) ? array_sum(array_map(function ($r) { return $r['pace_total'] ?? $r['total']; }, $rows)) : null;
    $s['to_type'] = ['manager' => 0, 'owner' => 0];
    $s['tally'] = []; $s['groups'] = [];
    foreach ($rows as $r) {
        $s['to_type']['manager'] += $r['to_type']['manager'] ?? 0; $s['to_type']['owner'] += $r['to_type']['owner'] ?? 0;
        $k = $r['state']['key'] ?? '';
        if ($k !== '') $s['tally'][$k] = ($s['tally'][$k] ?? 0) + 1;
        $s['groups'][$r['chip']] = ($s['groups'][$r['chip']] ?? 0) + 1;
    }
    return $s;
}

/** Save one typed value (null clears it). */
function bs_incentive_save(PDO $db, int $userId, string $month, string $kpi, $value, string $note, string $by): void {
    $st = $db->prepare('SELECT id FROM incentive_values WHERE user_id = ? AND month = ? AND kpi = ?');
    $st->execute([$userId, $month, $kpi]);
    $id = $st->fetchColumn();
    if ($value === null) {
        if ($id) $db->prepare('DELETE FROM incentive_values WHERE id = ?')->execute([$id]);
        return;
    }
    $now = date('Y-m-d H:i:s', now_ts());
    if ($id) $db->prepare('UPDATE incentive_values SET value = ?, note = ?, entered_by = ?, updated_at = ? WHERE id = ?')->execute([$value, $note, $by, $now, $id]);
    else $db->prepare('INSERT INTO incentive_values (user_id, month, kpi, value, note, entered_by, updated_at) VALUES (?,?,?,?,?,?,?)')->execute([$userId, $month, $kpi, $value, $note, $by, $now]);
}
