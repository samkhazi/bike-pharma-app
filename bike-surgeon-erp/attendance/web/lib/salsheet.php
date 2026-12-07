<?php
/**
 * The month's salary sheet and its pay slips (Sam 7 Dec 2026, 9:44 PM IST, with the November salary sheet of all staff:
 * "this is everyone's salary as paid; the pay slip in the attendance must show it properly: present days, the 2 leaves from
 * the company (1 sick leave, 1 casual leave), the absent day that was cut, and the advance taken").
 *
 * The owner uploads the salary Excel in Admin > Salary (read in the browser, like the incentive sheet; the rows come here).
 * The rows are kept for the month and each name is linked to a staff member by itself, or by Link name (a link picked once is
 * remembered for the next months, the incentive sheet's links too). A pay slip of a name on the sheet shows the sheet's
 * figures, because they are what was paid. A month with no sheet keeps the system's own slip.
 */
if (!defined('APP_ACCESS')) { die('Direct access not permitted'); }
require_once __DIR__ . '/incsheet.php';      // names: bs_name_key, bs_sheet_match, bs_sheet_links

const BS_SAL_MAX_ROWS = 300;
const BS_SAL_MAX = 10000000;                  // ₹1 crore: anything above is a wrong column
/** The sheet's columns the page sends (key => the sheet's own heading, for messages). */
const BS_SAL_NUMS = ['salary' => 'Monthly Salary', 'present' => 'Actual Present Day', 'paid' => 'Including 2 Free leaves', 'payout' => 'Total Payouts',
    'inc_main' => 'Insentives', 'net_salary' => 'Net Salary', 'basic' => 'Basic', 'retaining' => 'Retaining Allowance', 'hra' => 'HRA',
    'conveyance' => 'Conveyance', 'medical' => 'Medical Allowance', 'special' => 'Special Allowance', 'other_allow' => 'Other Allowance',
    'esic_emp' => 'Employee ESIC', 'esic_er' => 'Employer ESIC', 'pf_emp' => 'Employee PF', 'pf_er' => 'Employer PF', 'pt' => 'PT',
    'fine' => 'Fine', 'advance' => 'Advance Deduction', 'psb' => 'Pending Service Bills', 'ded_total' => 'Total Deductions',
    'final' => 'Final Net Payable', 'incentive' => 'Insentives (incentive table)', 'incentive_paid' => 'After deduction (incentive table)'];
const BS_SAL_FLAGS = ['esic_on', 'pf_on'];
/** The salary parts, in the sheet's order. */
const BS_SAL_PARTS = ['basic' => 'Basic', 'retaining' => 'Retaining allowance', 'hra' => 'HRA', 'conveyance' => 'Conveyance',
    'medical' => 'Medical allowance', 'special' => 'Special allowance', 'other_allow' => 'Other allowance'];
/** Deductions besides PF and ESIC, in the sheet's order. */
const BS_SAL_CUTS = ['pt' => 'Professional tax', 'fine' => 'Fine', 'advance' => 'Salary advance', 'psb' => 'Pending service bills'];

function bs_sal_table(PDO $db): void {
    static $done = false;
    if ($done) return;
    $sqlite = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $db->exec($sqlite
        ? 'CREATE TABLE IF NOT EXISTS salary_sheets (month TEXT PRIMARY KEY, file_name TEXT, rows_json TEXT NOT NULL, uploaded_by TEXT, uploaded_at TEXT)'
        : 'CREATE TABLE IF NOT EXISTS salary_sheets (month char(7) NOT NULL, file_name varchar(200) DEFAULT NULL, rows_json longtext NOT NULL,'
          . ' uploaded_by varchar(100) DEFAULT NULL, uploaded_at datetime DEFAULT NULL, PRIMARY KEY (month)) DEFAULT CHARSET=utf8mb4');
    $done = true;
}

/** The month's sheet as saved: ['month', 'file', 'by', 'at', 'rows' => [[sl, name, remarks, the numbers, user_id, auto], ...]] or null. */
function bs_sal_get(PDO $db, string $month): ?array {
    try {
        bs_sal_table($db);
        $st = $db->prepare('SELECT * FROM salary_sheets WHERE month = ?');
        $st->execute([$month]);
        $r = $st->fetch(PDO::FETCH_ASSOC);
    } catch (PDOException $e) { error_log('salary sheet: ' . $e->getMessage()); return null; }
    if (!$r) return null;
    $rows = json_decode((string)$r['rows_json'], true);
    if (!is_array($rows)) return null;
    return ['month' => $month, 'file' => (string)$r['file_name'], 'by' => (string)$r['uploaded_by'], 'at' => (string)$r['uploaded_at'], 'rows' => $rows];
}

function bs_sal_put(PDO $db, string $month, string $file, array $rows, string $by): void {
    bs_sal_table($db);
    $json = json_encode(array_values($rows), JSON_UNESCAPED_UNICODE);
    $now = date('Y-m-d H:i:s', now_ts());
    $st = $db->prepare('SELECT month FROM salary_sheets WHERE month = ?');
    $st->execute([$month]);
    if ($st->fetchColumn() !== false) $db->prepare('UPDATE salary_sheets SET file_name = ?, rows_json = ?, uploaded_by = ?, uploaded_at = ? WHERE month = ?')->execute([$file, $json, $by, $now, $month]);
    else $db->prepare('INSERT INTO salary_sheets (month, file_name, rows_json, uploaded_by, uploaded_at) VALUES (?,?,?,?,?)')->execute([$month, $file, $json, $by, $now]);
}

/** Only the links of rows (keeps who uploaded the file and when). */
function bs_sal_put_rows(PDO $db, string $month, array $rows): void {
    bs_sal_table($db);
    $db->prepare('UPDATE salary_sheets SET rows_json = ? WHERE month = ?')->execute([json_encode(array_values($rows), JSON_UNESCAPED_UNICODE), $month]);
}

function bs_sal_delete(PDO $db, string $month): void {
    bs_sal_table($db);
    $db->prepare('DELETE FROM salary_sheets WHERE month = ?')->execute([$month]);
}

/** Each row linked to a staff member: the owner's links of the salary sheets first, then of the incentive sheets (the same
 *  people, mostly spelled the same), then the surest name match (lib/incsheet.php). */
function bs_sal_match(PDO $db, string $month, array $rows): array {
    bs_sal_table($db);
    return bs_sheet_match($db, $month, $rows, bs_sheet_links($db, 'salary_sheets') + bs_sheet_links($db, 'incentive_sheets'));
}

/** Clean rows from the browser (the salary Excel as read on the page): sl, name, remarks, the BS_SAL_NUMS numbers, the flags. */
function bs_sal_clean(array $in): array {
    if (!$in) fail('No names were found in the file');
    if (count($in) > BS_SAL_MAX_ROWS) fail('Too many rows (more than ' . BS_SAL_MAX_ROWS . ')');
    $rows = [];
    foreach ($in as $r) {
        if (!is_array($r)) fail('The rows of the file could not be read');
        $name = trim((string)preg_replace('/\s+/u', ' ', (string)($r['name'] ?? '')));
        if ($name === '') continue;
        $who = mb_substr($name, 0, 40);
        $x = ['sl' => mb_substr(trim((string)($r['sl'] ?? '')), 0, 12), 'name' => mb_substr($name, 0, 80),
            'remarks' => mb_substr(trim((string)preg_replace('/\s+/u', ' ', (string)($r['remarks'] ?? ''))), 0, 250)];
        $any = false;
        foreach (BS_SAL_NUMS as $k => $label) {
            $raw = str_replace([',', '₹', ' ', "\u{a0}", 'Rs.', 'Rs', 'rs'], '', trim((string)($r[$k] ?? '')));
            if ($raw === '' || $raw === '-') { $x[$k] = null; continue; }
            if (!is_numeric($raw)) fail($label . ' of ' . $who . ' is not a number: ' . mb_substr($raw, 0, 20));
            $v = round((float)$raw, 2);
            if (abs($v) > BS_SAL_MAX || (($k === 'present' || $k === 'paid') && ($v < 0 || $v > 31))) fail($label . ' of ' . $who . ' looks wrong: ' . mb_substr($raw, 0, 20));
            $x[$k] = $v; $any = true;
        }
        foreach (BS_SAL_FLAGS as $k) {
            $t = strtolower(trim((string)($r[$k] ?? '')));
            $x[$k] = in_array($t, ['yes', 'y', 'true', '1'], true) ? 1 : (in_array($t, ['no', 'n', 'false', '0'], true) ? 0 : null);
        }
        if ($any) $rows[] = $x;              // a heading or an empty line between the names has no numbers
    }
    if (!$rows) fail('No names with salary figures were found in the file');
    return $rows;
}

/**
 * A sheet row as its pay slip. The amounts are the sheet's; the slip only shows how they add up:
 *  - days: the days the sheet counts the month on = salary x paid days / payout (say 15,000 x 29 / 14,500 = 30), else
 *    the month's own days. Absent (salary cut) = days - paid days. The free leaves = paid days - present days (the sheet's
 *    "Including 2 Free leaves"): the first is the casual leave, the second the sick leave (Sam: 1 sick + 1 casual a month).
 *  - earnings: each salary part (Basic, HRA, Special ...) at its monthly rate and as earned for the paid days, sharing the
 *    sheet's payout the same way (the paise left go on the last part); one Salary line when the parts do not make the salary.
 *  - deductions: professional tax, fine, advance, pending service bills, and PF / ESIC (employee share) only when the sheet's
 *    total holds them (some staff have PF on the sheet that is not cut); what is left of the total = Other deductions.
 *  - net pay = the sheet's Final Net Payable: less than ₹1 away = Rounded off, more = Other adjustment (and a check).
 * 'checks' = what does not add up, for the owner on the Salary page (never printed on the slip).
 */
function bs_sal_slip(array $r, string $month): array {
    $v = function (string $k) use ($r) { return isset($r[$k]) && $r[$k] !== null && $r[$k] !== '' ? (float)$r[$k] : null; };
    $checks = [];
    $salary = (float)($v('salary') ?? 0);
    if ($salary <= 0) $checks[] = 'No monthly salary in the sheet';
    $present = $v('present'); $paid = $v('paid') ?? $present; $payout = $v('payout');
    $days = (int)date('t', strtotime($month . '-01'));
    if ($salary > 0 && $paid && $payout) { $d = (int)round($salary * $paid / $payout); if ($d >= 26 && $d <= 31) $days = $d; }
    if ($payout === null) $payout = $salary > 0 && $paid !== null ? round($salary * min($paid, $days) / $days, 2) : $salary;
    $leave = $present !== null && $paid !== null ? max(0.0, $paid - $present) : 0.0;
    $casual = min(1.0, $leave); $sick = min(1.0, $leave - $casual); $more = max(0.0, $leave - $casual - $sick);
    $absent = $paid !== null ? max(0.0, $days - $paid) : 0.0;
    if ($present !== null && $paid !== null && $paid + 0.001 < $present) $checks[] = 'Paid days are fewer than the present days';

    // earnings
    $rate = []; $sum = 0.0;
    foreach (BS_SAL_PARTS as $k => $l) { $x = $v($k); if ($x !== null && abs($x) >= 0.005) { $rate[] = [$l, $x]; $sum += $x; } }
    if (!$rate || abs($sum - $salary) >= 1) $rate = [['Salary', $salary]];
    $earn = []; $acc = 0.0; $n = count($rate);
    foreach ($rate as $i => $p) {
        $e = $i === $n - 1 ? round($payout - $acc, 2) : ($salary > 0 ? round($p[1] * $payout / $salary, 2) : 0.0);
        $acc += $e; $earn[] = ['label' => $p[0], 'rate' => $p[1], 'earned' => $e];
    }
    $gross = $payout;
    $inc = $v('inc_main');
    if ($inc !== null && abs($inc) >= 0.005) { $earn[] = ['label' => 'Incentive', 'rate' => null, 'earned' => $inc]; $gross += $inc; }
    $ns = $v('net_salary');
    if ($ns !== null && abs($ns - $gross) >= 1) { $earn[] = ['label' => 'Other earnings', 'rate' => null, 'earned' => round($ns - $gross, 2)]; $gross = $ns; }
    $gross = round($gross, 2);

    // deductions: the sheet's lines its total holds (some staff have PF, PT or even an advance on the sheet that is not cut)
    $items = [];
    foreach (['pf_emp' => 'PF (employee share)', 'esic_emp' => 'ESIC (employee share)'] + BS_SAL_CUTS as $k => $l) {
        $x = $v($k);
        if ($x !== null && abs($x) >= 0.005) $items[] = [$l, $x, $k];
    }
    $total = $v('ded_total');
    $final = $v('final');
    $target = $total !== null ? $total : ($final !== null ? round($gross - $final, 2) : null);
    $n = count($items); $pick = 0; $other = 0.0;
    if ($target === null) {                                  // no total and no net pay: every line, PF / ESIC when applicable
        foreach ($items as $i => $it) if (!(($it[2] === 'pf_emp' && ($r['pf_on'] ?? null) === 0) || ($it[2] === 'esic_emp' && ($r['esic_on'] ?? null) === 0))) $pick |= 1 << $i;
    } else {
        // the lines that make the total: exact (under ₹1, the most lines), else the closest below it (the rest = Other deductions)
        $best = null;
        for ($mask = 0; $mask < (1 << $n); $mask++) {
            $sum = 0.0; $cnt = 0;
            foreach ($items as $i => $it) if ($mask & (1 << $i)) { $sum += $it[1]; $cnt++; }
            $left = round($target - $sum, 2);
            $exact = abs($left) < 1;
            if (!$exact && $left < 0) continue;
            $key = [$exact ? 1 : 0, $exact ? 0 : -$left, $cnt];
            if ($best === null || $key > $best[0]) $best = [$key, $mask, $exact ? 0.0 : $left];
        }
        if ($best) { $pick = $best[1]; $other = $best[2]; } else $other = $target;
    }
    $ded = []; $notCut = [];
    foreach ($items as $i => $it) {
        if ($pick & (1 << $i)) $ded[] = [$it[0], $it[1]];
        elseif (in_array($it[2], ['advance', 'psb', 'fine'], true)) {
            $notCut[] = [$it[0], $it[1]];
            $checks[] = $it[0] . ' ₹' . bs_sal_money($it[1]) . ' is on the sheet but not in its total deductions';
        }
    }
    if (abs($other) >= 0.005) { $ded[] = ['Other deductions', $other]; $checks[] = 'The deduction columns do not make the sheet\'s total: ₹' . bs_sal_money($other) . ' shows as Other deductions'; }
    $dedTotal = round(array_sum(array_map(function ($d) { return $d[1]; }, $ded)), 2);

    // net pay
    $calc = round($gross - $dedTotal, 2);
    $round = 0.0; $adjust = 0.0;
    if ($final === null) {
        $checks[] = 'No Final Net Payable in the sheet: the slip shows earnings minus deductions';
        if ($calc < 0) { $adjust = -$calc; $final = 0.0; } else { $final = round($calc); $round = round($final - $calc, 2); }
    } else {
        $final = round($final);                              // paid in whole rupees, as the sheet shows it (9,999.50 = ₹10,000)
        $d = round($final - $calc, 2);
        if (abs($d) < 1) $round = $d;
        else {
            $adjust = $d;
            $checks[] = $final == 0 ? 'Net pay is ₹0 on the sheet, earnings minus deductions = ₹' . bs_sal_money($calc) . ': salary held?'
                : 'The sheet\'s net pay ₹' . bs_sal_money($final) . ' is not earnings minus deductions (₹' . bs_sal_money($calc) . ')';
        }
    }
    $incS = $v('incentive'); $incP = $v('incentive_paid');
    $incentive = ($incS ?? 0) > 0 || ($incP ?? 0) > 0 ? ['amount' => $incS ?? $incP, 'paid' => $incP ?? $incS] : null;

    return ['days' => $days, 'present' => $present, 'paid' => $paid, 'casual' => $casual, 'sick' => $sick, 'leave_more' => $more, 'absent' => $absent,
        'salary' => $salary, 'per_day' => $days > 0 ? round($salary / $days, 2) : 0.0, 'cut' => round(max(0.0, $salary - $payout), 2),
        'earn' => $earn, 'gross' => $gross, 'ded' => $ded, 'ded_total' => $dedTotal, 'calc' => $calc, 'round' => $round, 'adjust' => $adjust,
        'net' => (float)$final, 'incentive' => $incentive, 'not_cut' => $notCut, 'remarks' => (string)($r['remarks'] ?? ''), 'checks' => $checks];
}

/** The sheet as the Salary page shows it: each name, its link, the days, earnings, deductions, net pay and what to check. */
function bs_sal_view(PDO $db, string $month): ?array {
    $s = bs_sal_get($db, $month);
    if (!$s) return null;
    $out = []; $linked = 0; $net = 0.0; $checks = 0;
    foreach ($s['rows'] as $i => $r) {
        $uid = (int)($r['user_id'] ?? 0);
        $u = $uid > 0 ? user_row($uid) : null;
        if (!$u) $uid = 0;
        $p = bs_sal_slip($r, $month);
        $nameCheck = $uid > 0 && !empty($r['auto']) && isset($r['sure']) && (float)$r['sure'] < 1;   // only part of the name matched
        $out[] = ['i' => $i, 'sl' => (string)($r['sl'] ?? ''), 'name' => (string)$r['name'], 'remarks' => (string)($r['remarks'] ?? ''),
            'user_id' => $uid, 'user_name' => $u ? (string)$u['name'] : '', 'auto' => !empty($r['auto']), 'check' => $nameCheck,
            'present' => $p['present'], 'paid' => $p['paid'], 'days' => $p['days'], 'absent' => $p['absent'], 'salary' => $p['salary'],
            'gross' => $p['gross'], 'ded' => $p['ded_total'], 'advance' => (float)($r['advance'] ?? 0), 'net' => $p['net'], 'warn' => $p['checks']];
        if ($uid > 0) $linked++;
        $net += $p['net'];
        if ($nameCheck || $p['checks']) $checks++;
    }
    return ['file' => $s['file'], 'by' => $s['by'], 'at' => $s['at'], 'rows' => $out, 'count' => count($out), 'linked' => $linked,
        'unlinked' => count($out) - $linked, 'checks' => $checks, 'net' => round($net, 2)];
}

/* ---------------- the pay slip ---------------- */
function bs_sal_h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

/** Rupees the Indian way (1,23,456.50); $paise = false rounds to whole rupees. */
function bs_sal_money($v, bool $paise = true): string {
    $v = (float)$v; $neg = $v < 0;
    $s = number_format(abs($v), $paise ? 2 : 0, '.', '');
    $p = explode('.', $s, 2); $int = $p[0];
    if (strlen($int) > 3) $int = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', substr($int, 0, -3)) . ',' . substr($int, -3);
    return ($neg ? '−' : '') . $int . (isset($p[1]) ? '.' . $p[1] : '');
}

/** A whole rupee amount in words, the Indian way (crore, lakh, thousand). */
function bs_sal_words(int $n): string {
    $ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen',
        'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    $tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    $two = function (int $x) use ($ones, $tens) { return $x < 20 ? $ones[$x] : $tens[intdiv($x, 10)] . ($x % 10 ? '-' . $ones[$x % 10] : ''); };
    $three = function (int $x) use ($two, $ones) { return ($x >= 100 ? $ones[intdiv($x, 100)] . ' Hundred' . ($x % 100 ? ' ' : '') : '') . ($x % 100 ? $two($x % 100) : ''); };
    if ($n === 0) return 'Zero';
    $w = [];
    foreach ([[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']] as $u) {
        if ($n >= $u[0]) { $q = intdiv($n, $u[0]); $w[] = ($q >= 100 ? bs_sal_words($q) : $two($q)) . ' ' . $u[1]; $n %= $u[0]; }
    }
    if ($n) $w[] = $three($n);
    return implode(' ', $w);
}

/** The slip page's own look (added to the slip page's style). */
function bs_sal_css(): string {
    return '.ps{padding:24px 26px;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
        . '.ps-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:2px solid #111;padding-bottom:10px}'
        . '.ps-co{font-size:22px;font-weight:800;letter-spacing:.4px}.ps-sub{color:#555;font-size:13px;margin-top:2px}'
        . '.ps-tag{background:#111;color:#fc0;font-weight:800;font-size:12px;letter-spacing:1.5px;padding:6px 10px;border-radius:4px;white-space:nowrap}'
        . '.slip .ps-emp td{border:0;padding:4px 6px;text-align:left;font-size:13px}.slip .ps-emp td:nth-child(odd){color:#666;width:17%}'
        . '.ps-h{font-size:11px;letter-spacing:1.2px;color:#666;font-weight:700;margin:16px 0 6px;text-transform:uppercase}'
        . '.ps-days{display:grid;grid-template-columns:repeat(6,1fr);border:1px solid #ddd;border-radius:6px;overflow:hidden}'
        . '.ps-days.c7{grid-template-columns:repeat(7,1fr)}.ps-days div{padding:9px 4px;text-align:center;border-right:1px solid #eee}.ps-days div:last-child{border-right:0}'
        . '.ps-days b{display:block;font-size:19px;font-variant-numeric:tabular-nums}.ps-days span{display:block;font-size:11px;color:#555;line-height:1.25;margin-top:2px}'
        . '.ps-days .lv{background:#f1f8f1}.ps-days .cut b{color:#b91c1c}.ps-days .pd{background:#fff6cc}'
        . '.ps-note{font-size:12px;color:#555;margin-top:6px}'
        . '.ps-cols{display:grid;grid-template-columns:1.3fr 1fr;gap:16px;margin-top:6px}'
        . '.slip .ps-t{margin:0;font-size:13px}.ps-t th{text-align:left;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#666;border-bottom:2px solid #111;padding:6px}'
        . '.slip .ps-t th:not(:first-child),.slip .ps-t td:not(:first-child){text-align:right}.slip .ps-t td{padding:6px;border-bottom:1px solid #eee;font-variant-numeric:tabular-nums}'
        . '.slip .ps-t tfoot td{font-weight:700;border-top:2px solid #111;border-bottom:0}.ps-t .mu{color:#999}'
        . '.ps-net{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:16px;background:#111;color:#fff;padding:12px 14px;border-radius:6px}'
        . '.ps-net span{display:block;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#fc0;font-weight:700}.ps-net small{display:block;color:#ccc;font-size:11px;margin-top:2px}'
        . '.ps-net b{font-size:26px;color:#fc0;white-space:nowrap;font-variant-numeric:tabular-nums}'
        . '.ps-words{font-size:12px;color:#333;margin-top:6px}'
        . '.ps-inc{margin-top:12px;border:1px dashed #c9a400;background:#fffbea;padding:8px 10px;border-radius:6px;font-size:13px}'
        . '.ps-rem{margin-top:10px;font-size:13px}.ps-foot{margin-top:14px;font-size:11px;color:#777;border-top:1px solid #eee;padding-top:8px}'
        . '@media (max-width:560px){.ps{padding:18px 14px}.ps-days,.ps-days.c7{grid-template-columns:repeat(3,1fr)}.ps-days div:nth-child(3){border-right:0}.ps-days div:nth-child(-n+3){border-bottom:1px solid #eee}.ps-cols{grid-template-columns:1fr}}';
}

/** One pay slip from a sheet row ($u = the linked staff member, null = the sheet's name only). */
function bs_sal_slip_html(array $r, ?array $u, string $month): string {
    $p = bs_sal_slip($r, $month);
    $h = 'bs_sal_h';
    $m = function ($x) { return bs_sal_money($x); };
    $d = function ($x) { return $x === null ? '—' : rtrim(rtrim(number_format((float)$x, 1, '.', ''), '0'), '.'); };
    $title = date('F Y', strtotime($month . '-01'));
    $name = $u ? (string)$u['name'] : (string)$r['name'];
    $dept = $u && function_exists('dept_label') ? dept_label($u['department'] ?? null) : '';
    $role = $u && function_exists('staff_role_of') ? trim((string)(staff_role_of((int)$u['id'])['job_role'] ?? '')) : '';

    $o = '<div class="slip ps"><div class="ps-top"><div><div class="ps-co">Bike Surgeon</div><div class="ps-sub">Salary for ' . $h($title) . '</div></div>'
        . '<div class="ps-tag">PAY SLIP</div></div>'
        . '<table class="ps-emp"><tr><td>Name</td><td><b>' . $h($name) . '</b></td><td>Month</td><td><b>' . $h($title) . '</b></td></tr>'
        . '<tr><td>Department</td><td>' . $h($dept !== '' ? $dept : '—') . '</td><td>' . ($role !== '' ? 'Role' : 'Sheet SL') . '</td><td>' . $h($role !== '' ? $role : ((string)($r['sl'] ?? '') ?: '—')) . '</td></tr>'
        . '<tr><td>Paid days</td><td>' . $d($p['paid']) . ' of ' . $p['days'] . '</td><td>Net pay</td><td><b>₹' . bs_sal_money($p['net'], false) . '</b></td></tr></table>';

    // attendance
    $cells = [['', $p['days'], 'Days in month'], ['', $p['present'], 'Present'], ['lv', $p['sick'], 'Sick leave (paid)'], ['lv', $p['casual'], 'Casual leave (paid)']];
    if ($p['leave_more'] > 0) $cells[] = ['lv', $p['leave_more'], 'Other leave (paid)'];
    $cells[] = ['cut', $p['absent'], 'Absent (salary cut)'];
    $cells[] = ['pd', $p['paid'], 'Paid days'];
    $o .= '<div class="ps-h">Attendance</div><div class="ps-days' . (count($cells) > 6 ? ' c7' : '') . '">';
    foreach ($cells as $c) $o .= '<div' . ($c[0] !== '' ? ' class="' . $c[0] . '"' : '') . '><b>' . $d($c[1]) . '</b><span>' . $h($c[2]) . '</span></div>';
    $o .= '</div><div class="ps-note">2 leaves a month are paid by the company: 1 sick leave and 1 casual leave.';
    if ($p['absent'] > 0 && $p['salary'] > 0)
        $o .= ' Absent ' . $d($p['absent']) . ' day' . ($p['absent'] == 1 ? '' : 's') . ': ₹' . $m($p['salary']) . ' ÷ ' . $p['days'] . ' days = ₹' . $m($p['per_day']) . ' a day, ₹' . $m($p['cut']) . ' cut.';
    $o .= '</div>';

    // earnings | deductions
    $o .= '<div class="ps-cols"><div><div class="ps-h">Earnings</div><table class="ps-t"><thead><tr><th>Part</th><th>Monthly</th><th>Earned</th></tr></thead><tbody>';
    foreach ($p['earn'] as $e) $o .= '<tr><td>' . $h($e['label']) . '</td><td>' . ($e['rate'] === null ? '<span class="mu">—</span>' : $m($e['rate'])) . '</td><td>' . $m($e['earned']) . '</td></tr>';
    $o .= '</tbody><tfoot><tr><td>Total earnings</td><td>' . $m($p['salary']) . '</td><td>' . $m($p['gross']) . '</td></tr></tfoot></table></div>'
        . '<div><div class="ps-h">Deductions</div><table class="ps-t"><thead><tr><th>For</th><th>Amount</th></tr></thead><tbody>';
    if (!$p['ded']) $o .= '<tr><td class="mu">No deductions</td><td>' . $m(0) . '</td></tr>';
    foreach ($p['ded'] as $x) $o .= '<tr><td>' . $h($x[0]) . '</td><td>' . $m($x[1]) . '</td></tr>';
    $o .= '</tbody><tfoot><tr><td>Total deductions</td><td>' . $m($p['ded_total']) . '</td></tr></tfoot></table>';
    foreach ($p['not_cut'] as $x) $o .= '<div class="ps-note">' . $h($x[0]) . ' ₹' . $m($x[1]) . ' is on the salary sheet but not cut from this month\'s salary.</div>';
    $o .= '</div></div>';

    // net pay
    $how = '₹' . $m($p['gross']) . ' − ₹' . $m($p['ded_total']) . ' = ' . ($p['calc'] < 0 ? '−₹' . $m(-$p['calc']) : '₹' . $m($p['calc']));
    if (abs($p['adjust']) >= 0.005) $how .= ' · ' . ($p['calc'] < 0 && $p['net'] == 0 ? 'deductions above the earnings, not cut this month'
        : ($p['net'] == 0 ? 'held as per the salary sheet' : 'other adjustment as per the salary sheet')) . ' ' . ($p['adjust'] > 0 ? '+' : '') . $m($p['adjust']);
    if (abs($p['round']) >= 0.005) $how .= ' · rounded off ' . ($p['round'] > 0 ? '+' : '') . $m($p['round']);
    $o .= '<div class="ps-net"><div><span>Net pay</span><small>' . $h($how) . '</small></div><b>₹' . bs_sal_money($p['net'], false) . '</b></div>'
        . '<div class="ps-words">Rupees ' . $h(bs_sal_words((int)round(abs($p['net'])))) . ' only</div>';
    if ($p['incentive']) {
        $i = $p['incentive'];
        $o .= '<div class="ps-inc">Incentive for ' . $h($title) . ': <b>₹' . bs_sal_money($i['paid'], false) . '</b>'
            . ($i['amount'] !== null && abs($i['amount'] - $i['paid']) >= 1 ? ' (₹' . bs_sal_money($i['amount'], false) . ' before deductions)' : '')
            . ' · paid separately, not in the net pay above</div>';
    }
    if ($p['remarks'] !== '') $o .= '<div class="ps-rem"><b>Remarks:</b> ' . $h($p['remarks']) . '</div>';
    $o .= '<div class="ps-foot">As per the salary sheet of ' . $h($title) . '. This is a computer-generated pay slip.</div></div>';
    return $o;
}
