<?php
/**
 * Monthly incentives (Bike Surgeon, Nov 2026).
 * Attendance + punctuality come from attendance. Vehicles, 5-star ratings and repeat customers come from the
 * billing database when includes/billing-db.php is filled, else the manager types them. Everything else is typed
 * by the manager. Nobody gets an amount without the work behind it. The owner approves the month.
 */
if (!defined('APP_ACCESS')) { die('Direct access not permitted'); }
require_once __DIR__ . '/weekoff.php';

/*
 * KPI fields
 *  src   : attendance | punctuality | billing | manual
 *  input : pct (0-100) | yesno (1/0) | count | amount (Rs) | score (0-100)
 *  rule  : how the amount is worked out, see bs_kpi_amount()
 */
function bs_incentive_schemes(): array {
    $att  = ['key' => 'attendance',  'label' => 'Attendance (25 of 26 days)', 'max' => 500, 'src' => 'attendance', 'rule' => 'auto'];
    $pun  = ['key' => 'punctuality', 'label' => 'Punctuality (100% on time)',  'max' => 500, 'src' => 'punctuality', 'rule' => 'auto'];
    return [
        'pharma_staff' => ['label' => 'Bike Pharma staff', 'kpis' => [
            $att, $pun,
            ['key' => 'sales', 'label' => 'Monthly counter sales (target Rs 2,00,000)', 'max' => 2000, 'src' => 'manual', 'input' => 'amount', 'rule' => 'target', 'target' => 200000,
             'help' => 'Sales of the counter this month in Rs. Target can be changed per staff (KTM counter).'],
            ['key' => 'barcode', 'label' => 'Inventory arranged with barcode (every part)', 'max' => 500, 'src' => 'manual', 'input' => 'yesno', 'rule' => 'yes'],
            ['key' => 'estimation', 'label' => 'Estimation preparing (95%+)', 'max' => 500, 'src' => 'manual', 'input' => 'pct', 'rule' => 'min', 'full' => 95],
            ['key' => 'order_ontime', 'label' => 'On-time order managing (95%+)', 'max' => 2000, 'src' => 'manual', 'input' => 'pct', 'rule' => 'min', 'full' => 95],
            ['key' => 'notification', 'label' => 'Service notification cleared before end time (100%)', 'max' => 1000, 'src' => 'manual', 'input' => 'pct', 'rule' => 'band', 'full' => 100, 'invalid' => 95],
        ]],
        'mechanic' => ['label' => 'Mechanic', 'kpis' => [
            $att, $pun,
            ['key' => 'vehicles', 'label' => 'Vehicles serviced (100+)', 'max' => 1000, 'src' => 'billing', 'input' => 'count', 'rule' => 'min', 'full' => 100],
            ['key' => 'comebacks', 'label' => 'First-time fix: comebacks by mechanic fault (0 = full)', 'max' => 2000, 'src' => 'manual', 'input' => 'count', 'rule' => 'zero',
             'help' => 'Count only the mechanic\'s fault. Customer misuse, part defect, advice declined earlier and a new problem do not count.'],
            ['key' => 'rating', 'label' => '5-star customer rating (share of rated jobs)', 'max' => 1000, 'src' => 'billing', 'input' => 'pct', 'rule' => 'share'],
            ['key' => 'repeat', 'label' => 'Repeat customers (Rs 40 each)', 'max' => 2000, 'src' => 'billing', 'input' => 'count', 'rule' => 'each', 'each' => 40],
        ]],
        'advisor' => ['label' => 'Service advisor', 'kpis' => [
            $att, $pun,
            ['key' => 'vehicles', 'label' => 'Service vehicles (top advisor full, others by share)', 'max' => 2000, 'src' => 'billing', 'input' => 'count', 'rule' => 'top'],
            ['key' => 'rating', 'label' => '5-star customer rating (share of rated jobs)', 'max' => 1000, 'src' => 'billing', 'input' => 'pct', 'rule' => 'share'],
            ['key' => 'repeat', 'label' => 'Repeat customers (Rs 25 each)', 'max' => 1000, 'src' => 'billing', 'input' => 'count', 'rule' => 'each', 'each' => 25],
        ]],
        'pharma_manager' => ['label' => 'Bike Pharma manager', 'kpis' => [
            $att, $pun,
            ['key' => 'branch_target', 'label' => 'Branch sales target achieved % (100% full, below 90% nil)', 'max' => 3000, 'src' => 'manual', 'input' => 'pct', 'rule' => 'band', 'full' => 100, 'invalid' => 90],
            ['key' => 'gross_margin', 'label' => 'Target gross margin maintained', 'max' => 2000, 'src' => 'manual', 'input' => 'yesno', 'rule' => 'yes'],
            ['key' => 'collection', 'label' => 'Dues collected within due date % (95%+ full, below 90% nil)', 'max' => 1500, 'src' => 'manual', 'input' => 'pct', 'rule' => 'band', 'full' => 95, 'invalid' => 90],
            ['key' => 'inv_accuracy', 'label' => 'Inventory accuracy % (98%+ full, below 95% nil)', 'max' => 1500, 'src' => 'manual', 'input' => 'pct', 'rule' => 'band', 'full' => 98, 'invalid' => 95],
            ['key' => 'staff_perf', 'label' => 'Staff performance monitored (score 0-100)', 'max' => 1000, 'src' => 'manual', 'input' => 'score', 'rule' => 'score'],
            ['key' => 'satisfaction', 'label' => 'Customer / mechanic satisfaction (score 0-100)', 'max' => 1000, 'src' => 'manual', 'input' => 'score', 'rule' => 'score'],
            ['key' => 'reporting', 'label' => 'Reporting & discipline (score 0-100)', 'max' => 1000, 'src' => 'manual', 'input' => 'score', 'rule' => 'score'],
        ]],
    ];
}

/** Scheme of a user: users.incentive_scheme, else by department. '' = no incentive. */
function bs_user_scheme(array $u): string {
    $s = trim((string)($u['incentive_scheme'] ?? ''));
    if ($s !== '') return $s === 'none' ? '' : $s;
    $byDept = ['mechanic' => 'mechanic', 'service_advisor' => 'advisor', 'bs_pharma_warriors' => 'pharma_staff'];
    return $byDept[$u['department'] ?? ''] ?? '';
}

/** Amount for one KPI. $v = value (null = not entered), $ctx = extra (top advisor vehicles, target). */
function bs_kpi_amount(array $k, $v, array $ctx = []): float {
    if ($v === null || $v === '') return 0.0;
    $v = (float)$v;
    $max = (float)$k['max'];
    switch ($k['rule']) {
        case 'auto':   return $v >= 1 ? $max : 0.0;
        case 'yes':    return $v >= 1 ? $max : 0.0;
        case 'min':    return $v >= $k['full'] ? $max : 0.0;
        case 'zero':   return $v <= 0 ? $max : 0.0;
        case 'band':   return $v >= $k['full'] ? $max : ($v >= $k['invalid'] ? round($max / 2, 2) : 0.0);
        case 'share':
        case 'score':  return round($max * max(0, min(100, $v)) / 100, 2);
        case 'each':   return (float)min($max, $v * $k['each']);
        case 'target': $t = (float)($ctx['target'] ?? $k['target']); return $t > 0 && $v >= $t ? $max : 0.0;
        case 'top':    $top = (float)($ctx['top'] ?? 0); return $top > 0 ? round($max * min(1, $v / $top), 2) : 0.0;
    }
    return 0.0;
}

/** Attendance KPIs from a period summary. */
function bs_attendance_kpis(array $s): array {
    $wd = (int)$s['working_days'];
    $base = min(BS_WORK_DAYS, $wd);
    $need = $base > 0 ? (int)ceil($base * 0.95) : 0;
    $att = $wd > 0 && $s['attended'] >= $need;
    $pun = $s['attended'] > 0 && (int)$s['late'] === 0;
    $got = rtrim(rtrim(number_format($s['attended'], 1), '0'), '.');
    $left = (int)($s['upcoming_days'] ?? 0);
    if ($left > 0 && !$att) $text = $got . ' so far, need ' . $need . ' · ' . ($s['attended'] + $left >= $need ? 'on track' : 'cannot reach now');
    else $text = $got . ' of ' . $wd . ' days (need ' . $need . ')';
    return [
        'attendance'  => ['value' => $att ? 1 : 0, 'text' => $text],
        'punctuality' => ['value' => $pun ? 1 : 0, 'text' => (int)$s['late'] . ' late' . ($left > 0 && $pun ? ' so far' : '')],
    ];
}

/** Billing database (optional). Returns PDO or null. Sam fills includes/billing-db.php himself. */
function bs_billing_db(): ?PDO {
    static $done = false, $pdo = null;
    if ($done) return $pdo;
    $done = true;
    $cfg = app_config()['billing'] ?? null;
    if (!is_array($cfg) || empty($cfg['dsn'])) return null;
    try {
        $pdo = new PDO($cfg['dsn'], $cfg['user'] ?? null, $cfg['pass'] ?? null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 5,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    } catch (Throwable $e) {
        error_log('billing db: ' . $e->getMessage());
        $pdo = null;
    }
    return $pdo;
}

function bs_vehicle_key($v): string { return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)$v)); }

/**
 * Billing numbers of a month: ['mechanic' => [id => [vehicles, rated, five, repeat]], 'adviser' => [...],
 * 'people' => ['mechanic' => [id => [name, phone]], 'adviser' => [...]]]. null when no billing link.
 */
function bs_billing_month(?PDO $b, string $month): ?array {
    if (!$b) return null;
    [$y, $m] = array_map('intval', explode('-', $month));
    $out = ['mechanic' => [], 'adviser' => [], 'people' => ['mechanic' => [], 'adviser' => []]];
    try {
        foreach ($b->query('SELECT id, name, phone FROM mechanic')->fetchAll(PDO::FETCH_ASSOC) as $r)
            $out['people']['mechanic'][(int)$r['id']] = ['name' => $r['name'], 'phone' => bs_phone10($r['phone'])];
        foreach ($b->query('SELECT id, name, phone FROM service_adviser')->fetchAll(PDO::FETCH_ASSOC) as $r)
            $out['people']['adviser'][(int)$r['id']] = ['name' => $r['name'], 'phone' => bs_phone10($r['phone'])];

        $seenV = []; $seenP = []; $jobs = [];
        $st = $b->query('SELECT id, phone, vehicle_number, status, mm, yy, mechanic_id, created_by FROM job_card ORDER BY id');
        while ($r = $st->fetch(PDO::FETCH_ASSOC)) {
            $vk = bs_vehicle_key($r['vehicle_number']);
            $pk = bs_phone10($r['phone']);
            $inMonth = (int)$r['yy'] === $y && (int)$r['mm'] === $m;
            $done = strpos(strtoupper(trim((string)$r['status'])), 'COMPLETED') === 0;
            if ($inMonth && $done) {
                $repeat = ($vk !== '' && isset($seenV[$vk])) || ($pk !== '' && isset($seenP[$pk]));
                $jobs[(int)$r['id']] = ['mech' => (int)$r['mechanic_id'], 'adv' => (int)$r['created_by'], 'repeat' => $repeat, 'veh' => $vk ?: ('P' . $pk)];
            }
            if ($vk !== '') $seenV[$vk] = true;
            if ($pk !== '') $seenP[$pk] = true;
        }
        $rating = [];
        if ($jobs) {
            $ids = array_keys($jobs);
            foreach (array_chunk($ids, 500) as $chunk) {
                $q = $b->prepare('SELECT job_card_id, MAX(overall_rating) r FROM feedback_calls WHERE overall_rating > 0 AND job_card_id IN (' . implode(',', array_fill(0, count($chunk), '?')) . ') GROUP BY job_card_id');
                $q->execute($chunk);
                foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $r) $rating[(int)$r['job_card_id']] = (int)$r['r'];
            }
        }
        $blank = ['vehicles' => 0, 'rated' => 0, 'five' => 0, 'repeat' => 0, 'rep' => []];
        foreach ($jobs as $id => $j) {
            foreach (['mechanic' => $j['mech'], 'adviser' => $j['adv']] as $kind => $pid) {
                if ($pid <= 0) continue;
                $o = &$out[$kind][$pid];
                if ($o === null) $o = $blank;
                $o['vehicles']++;
                if (isset($rating[$id])) { $o['rated']++; if ($rating[$id] >= 5) $o['five']++; }
                if ($j['repeat'] && !isset($o['rep'][$j['veh']])) { $o['rep'][$j['veh']] = true; $o['repeat']++; }
                unset($o);
            }
        }
        foreach (['mechanic', 'adviser'] as $kind) foreach ($out[$kind] as &$o) unset($o['rep']);
        unset($o);
    } catch (Throwable $e) {
        error_log('billing month: ' . $e->getMessage());
        return null;
    }
    return $out;
}

/** Billing person of a user: users.billing_ref ('mechanic:3'), else by phone, else by first name (advisers). */
function bs_billing_match(array $u, string $scheme, array $people): ?array {
    $kind = $scheme === 'mechanic' ? 'mechanic' : ($scheme === 'advisor' ? 'adviser' : null);
    if (!$kind) return null;
    $ref = trim((string)($u['billing_ref'] ?? ''));
    if ($ref !== '' && preg_match('/^(mechanic|adviser):(\d+)$/', $ref, $m)) return [$m[1], (int)$m[2], 'set'];
    $ph = bs_phone10($u['mobile'] ?? '');
    $hits = [];
    foreach ($people[$kind] ?? [] as $id => $p) if ($ph !== '' && $p['phone'] === $ph) $hits[] = $id;
    if (count($hits) === 1) return [$kind, $hits[0], 'phone'];
    $words = fn($s) => array_values(array_filter(preg_split('/[^a-z]+/', strtolower((string)$s)), fn($w) => strlen($w) > 2 && !in_array($w, ['syed', 'mohammed', 'mohammad', 'mohamad', 'mohmad'], true)));
    $mine = $words($u['name'] ?? '');
    $hits = [];
    foreach ($people[$kind] ?? [] as $id => $p) if (array_intersect($mine, $words($p['name']))) $hits[] = $id;
    if (count($hits) === 1) return [$kind, $hits[0], 'name'];
    return null;
}

/** Stored values: [user_id => [kpi => [value, note]]]. */
function bs_incentive_values(PDO $db, string $month): array {
    $out = [];
    try {
        $st = $db->prepare('SELECT user_id, kpi, value, note FROM incentive_values WHERE month = ?');
        $st->execute([$month]);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) $out[(int)$r['user_id']][$r['kpi']] = ['value' => $r['value'], 'note' => $r['note']];
    } catch (PDOException $e) { error_log('incentive values: ' . $e->getMessage()); }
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

/**
 * Full month sheet. $dept limits it to one department (managers). Returns
 * ['month','status','billing' => bool, 'rows' => [...], 'total' => Rs].
 */
function bs_incentive_sheet(PDO $db, string $month, ?string $dept = null, ?PDO $billing = null, ?string $today = null): array {
    $schemes = bs_incentive_schemes();
    $from = $month . '-01';
    $to = date('Y-m-t', strtotime($from));
    $state = bs_month_state($db, $month);
    if ($state['status'] === 'approved' && $state['snapshot']) {
        $snap = json_decode($state['snapshot'], true) ?: [];
        if ($dept !== null) $snap['rows'] = array_values(array_filter($snap['rows'] ?? [], fn($r) => $r['department'] === $dept));
        $snap['total'] = array_sum(array_column($snap['rows'] ?? [], 'total'));
        $snap['status'] = 'approved'; $snap['approved_by'] = $state['approved_by']; $snap['approved_at'] = $state['approved_at'];
        return $snap;
    }

    $sql = "SELECT * FROM users WHERE status = 'active'";
    $users = $db->query($sql)->fetchAll(PDO::FETCH_ASSOC);
    $users = array_values(array_filter($users, fn($u) => bs_user_scheme($u) !== '' && ($dept === null || $u['department'] === $dept)));
    usort($users, fn($a, $b) => [bs_user_scheme($a), strtolower($a['name'])] <=> [bs_user_scheme($b), strtolower($b['name'])]);

    $ids = array_map(fn($u) => (int)$u['id'], $users);
    $map = bs_weekoff_map($db, $ids);
    $att = bs_attendance_rows($db, $ids, $from, $to);
    $vals = bs_incentive_values($db, $month);
    $bm = bs_billing_month($billing, $month);

    $rows = [];
    foreach ($users as $u) {
        $uid = (int)$u['id'];
        $scheme = bs_user_scheme($u);
        if (!isset($schemes[$scheme])) continue;
        $sum = bs_period_summary($u, $from, $to, $att[$uid] ?? [], $map, $today)['summary'];
        $ak = bs_attendance_kpis($sum);
        $match = $bm ? bs_billing_match($u, $scheme, $bm['people']) : null;
        $bill = $match ? ($bm[$match[0]][$match[1]] ?? ['vehicles' => 0, 'rated' => 0, 'five' => 0, 'repeat' => 0]) : null;
        $kpis = [];
        foreach ($schemes[$scheme]['kpis'] as $k) {
            $key = $k['key'];
            $stored = $vals[$uid][$key] ?? null;
            $auto = null; $text = '';
            if ($k['src'] === 'attendance' || $k['src'] === 'punctuality') { $auto = $ak[$key]['value']; $text = $ak[$key]['text']; }
            elseif ($k['src'] === 'billing' && $bill !== null) {
                if ($key === 'vehicles') { $auto = $bill['vehicles']; $text = $bill['vehicles'] . ' completed job cards'; }
                if ($key === 'repeat')   { $auto = $bill['repeat'];   $text = $bill['repeat'] . ' repeat customers'; }
                if ($key === 'rating')   { $auto = $bill['rated'] ? round(100 * $bill['five'] / $bill['rated'], 1) : 0; $text = $bill['five'] . ' five-star of ' . $bill['rated'] . ' rated'; }
            }
            $manual = $stored !== null && $stored['value'] !== null && $stored['value'] !== '' ? (float)$stored['value'] : null;
            $value = $manual ?? $auto;
            $kpis[$key] = ['key' => $key, 'value' => $value, 'auto' => $auto, 'manual' => $manual, 'text' => $text,
                'note' => $stored['note'] ?? '', 'max' => $k['max'], 'amount' => 0.0];
        }
        $target = isset($vals[$uid]['sales_target']['value']) && $vals[$uid]['sales_target']['value'] !== null ? (float)$vals[$uid]['sales_target']['value'] : null;
        $rows[] = ['user_id' => $uid, 'name' => $u['name'], 'department' => $u['department'], 'scheme' => $scheme,
            'scheme_label' => $schemes[$scheme]['label'], 'billing' => $match ? ($match[0] . ':' . $match[1]) : '', 'billing_how' => $match[2] ?? '',
            'billing_name' => $match ? ($bm['people'][$match[0]][$match[1]]['name'] ?? '') : '',
            'sales_target' => $target, 'attendance' => $sum, 'kpis' => $kpis, 'max' => array_sum(array_column($schemes[$scheme]['kpis'], 'max')), 'total' => 0.0];
    }

    // top advisor vehicles
    $top = 0;
    foreach ($rows as $r) if ($r['scheme'] === 'advisor') $top = max($top, (float)($r['kpis']['vehicles']['value'] ?? 0));
    if ($dept === 'service_advisor') {
        // a manager sees only advisors, the top is still across all advisors
        $all = bs_incentive_sheet_top_advisor($db, $month, $billing, $today);
        $top = max($top, $all);
    }
    foreach ($rows as &$r) {
        $def = array_column($schemes[$r['scheme']]['kpis'], null, 'key');
        foreach ($r['kpis'] as $key => &$k) {
            $k['amount'] = bs_kpi_amount($def[$key], $k['value'], ['top' => $top, 'target' => $r['sales_target'] ?? ($def[$key]['target'] ?? null)]);
        }
        unset($k);
        $r['total'] = round(array_sum(array_column($r['kpis'], 'amount')), 2);
    }
    unset($r);
    return ['month' => $month, 'status' => $state['status'], 'billing' => $bm !== null, 'top_advisor_vehicles' => $top,
        'rows' => $rows, 'total' => round(array_sum(array_column($rows, 'total')), 2)];
}

function bs_incentive_sheet_top_advisor(PDO $db, string $month, ?PDO $billing, ?string $today): float {
    $s = bs_incentive_sheet($db, $month, null, $billing, $today);
    return (float)($s['top_advisor_vehicles'] ?? 0);
}

/** Save one typed value (null clears it). */
function bs_incentive_save(PDO $db, int $userId, string $month, string $kpi, $value, string $note, string $by): void {
    $st = $db->prepare('SELECT id FROM incentive_values WHERE user_id = ? AND month = ? AND kpi = ?');
    $st->execute([$userId, $month, $kpi]);
    $id = $st->fetchColumn();
    if ($value === null && $note === '') {
        if ($id) $db->prepare('DELETE FROM incentive_values WHERE id = ?')->execute([$id]);
        return;
    }
    if ($id) $db->prepare('UPDATE incentive_values SET value = ?, note = ?, entered_by = ? WHERE id = ?')->execute([$value, $note, $by, $id]);
    else $db->prepare('INSERT INTO incentive_values (user_id, month, kpi, value, note, entered_by) VALUES (?,?,?,?,?,?)')->execute([$userId, $month, $kpi, $value, $note, $by]);
}
