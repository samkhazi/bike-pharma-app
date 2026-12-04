<?php
/**
 * Attendance rules: shift, late + fine, location, face, salary.
 * Fine rules are the old ones, made relative to each shift start (for a 10:00 shift they are the same times as before):
 *   on time till start + grace (15 min);
 *   late before start + 75 min (11:15 for 10:00): 1st and 2nd late of the month free, 3rd 10%, 4th 20%, 5th 30%, 6th 50%, 7th 60%, 8th 70%, 9th 80%, 10th+ 100% of one day's pay;
 *   from start + 75 min to start + 195 min (11:15-1:15 for 10:00): flat 50% of day pay;
 *   after start + 195 min: half day.
 * The fine is kept as a % and turned into rupees on the salary page, so a missing salary never makes the fine 0.
 */
require_once __DIR__ . '/boot.php';

const DAY_SECONDS = 86400;

function hm(string $t): int { $p = explode(':', $t); return (int)$p[0] * 60 + (int)($p[1] ?? 0); }
function hm_str(int $min): string { $min = max(0, $min); return sprintf('%02d:%02d', intdiv($min, 60) % 24, $min % 60); }
function time12(?string $t): string { return $t ? date('g:i A', strtotime('2000-01-01 ' . substr($t, 0, 8))) : '—'; }

/** Shift of a user: ['start' => 'HH:MM', 'end' => 'HH:MM', 'lunch' => minutes, 'name' => ..., 'set' => bool]. */
function user_shift(array $u): array {
    static $shifts = null, $slots = null, $exits = null;
    if ($shifts === null) {
        $shifts = []; foreach (qall('SELECT * FROM shifts') as $s) $shifts[(int)$s['id']] = $s;
        $slots = []; foreach (qall('SELECT * FROM entry_slots') as $s) $slots[(int)$s['id']] = $s;
        $exits = []; try { foreach (qall('SELECT * FROM exit_slots') as $s) $exits[(int)$s['id']] = $s; } catch (PDOException $e) {}
    }
    if (!empty($u['shift_id']) && isset($shifts[(int)$u['shift_id']])) {
        $s = $shifts[(int)$u['shift_id']];
        return ['id' => (int)$s['id'], 'name' => $s['name'], 'start' => substr($s['start_time'], 0, 5), 'end' => substr($s['end_time'], 0, 5), 'lunch' => (int)$s['lunch_minutes'], 'set' => true];
    }
    $start = !empty($u['custom_entry_time']) ? $u['custom_entry_time'] : ($slots[(int)($u['entry_slot_id'] ?? 0)]['start_time'] ?? null);
    $end = !empty($u['custom_exit_time']) ? $u['custom_exit_time'] : ($exits[(int)($u['exit_slot_id'] ?? 0)]['start_time'] ?? null);
    if (!$start) return ['id' => null, 'name' => 'Not set', 'start' => '10:00', 'end' => '19:00', 'lunch' => 45, 'set' => false];
    $start = substr($start, 0, 5);
    $end = $end ? substr($end, 0, 5) : hm_str(hm($start) + 540);
    return ['id' => null, 'name' => 'Own time', 'start' => $start, 'end' => $end, 'lunch' => 45, 'set' => true];
}

function user_row(int $id): ?array { return q1('SELECT * FROM users WHERE id = ?', [$id]); }

/** Monthly salary row in force on a date (latest effective_from <= date). */
function salary_of(int $uid, string $date): ?array {
    return q1('SELECT * FROM salary_settings WHERE user_id = ? AND effective_from <= ? ORDER BY effective_from DESC, id DESC LIMIT 1', [$uid, $date])
        ?: q1('SELECT * FROM salary_settings WHERE user_id = ? ORDER BY effective_from DESC, id DESC LIMIT 1', [$uid]);
}

function late_pct_for(int $n): float {
    $free = (int)setting('late_free');
    if ($n <= $free) return 0.0;
    $pcts = array_map('floatval', array_filter(array_map('trim', explode(',', setting('late_pcts'))), 'strlen'));
    return $pcts[$n - $free - 1] ?? 100.0;
}

/**
 * Entry result at a minute of the day. $lateBefore = late entries already this month.
 * Returns is_late, minutes_late, status, fine_type, fine_pct, late_no, text.
 */
function entry_rule(array $shift, int $nowMin, int $lateBefore, bool $weekOff): array {
    $r = ['is_late' => 0, 'minutes_late' => 0, 'status' => 'present', 'fine_type' => 'none', 'fine_pct' => 0.0, 'late_no' => $lateBefore, 'text' => 'On time'];
    if ($weekOff) { $r['text'] = 'Week off (extra day)'; return $r; }
    $start = hm($shift['start']);
    $grace = $start + (int)setting('grace_minutes');
    if ($nowMin <= $grace) return $r;
    $flatFrom = $start + (hm(setting('flat_from')) - hm('10:00'));
    $halfFrom = $start + (hm(setting('flat_to')) - hm('10:00'));
    $r['is_late'] = 1;
    $r['minutes_late'] = $nowMin - $start;
    $r['late_no'] = $lateBefore + 1;
    if ($nowMin > $halfFrom) {
        $r['status'] = 'half_day'; $r['fine_type'] = 'half_day_fine'; $r['fine_pct'] = 0.0;
        $r['text'] = 'Half day (entry after ' . time12(hm_str($halfFrom)) . ')';
    } elseif ($nowMin >= $flatFrom) {
        $r['fine_type'] = 'flat_50'; $r['fine_pct'] = 50.0;
        $r['text'] = 'Late ' . $r['minutes_late'] . ' min: 50% of day pay (entry after ' . time12(hm_str($flatFrom)) . ')';
    } else {
        $r['fine_type'] = 'late_minor'; $r['fine_pct'] = late_pct_for($r['late_no']);
        $r['text'] = 'Late ' . $r['minutes_late'] . ' min (late no. ' . $r['late_no'] . ' this month): ' . ($r['fine_pct'] > 0 ? $r['fine_pct'] . '% of day pay' : 'free');
    }
    return $r;
}

/** Late entries of a user in the month of $date, before $date. */
function late_count_before(int $uid, string $date): int {
    return (int)qv('SELECT COUNT(*) FROM attendance WHERE user_id = ? AND attendance_date >= ? AND attendance_date < ? AND is_late = 1',
        [$uid, substr($date, 0, 8) . '01', $date]);
}

/* ---------------- location ---------------- */
function distance_m(float $lat1, float $lon1, float $lat2, float $lon2): float {
    $r = 6371000; $dLat = deg2rad($lat2 - $lat1); $dLon = deg2rad($lon2 - $lon1);
    $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLon / 2) ** 2;
    return $r * 2 * atan2(sqrt($a), sqrt(1 - $a));
}

function shop_ip(string $ip): bool {
    $list = array_filter(array_map('trim', explode(',', setting('shop_ips'))));
    return $ip !== '' && in_array($ip, $list, true);
}

/**
 * Where the person is. Returns ['result' => ok|check|blocked, 'distance' => m|null, 'text' => ..., 'flags' => [...]].
 * ok: inside the shop radius, or on the shop internet. check: a bit outside, or GPS weak (owner sees it). blocked: far away.
 */
function location_check(?float $lat, ?float $lon, ?float $acc, string $ip): array {
    $flags = [];
    $onIp = shop_ip($ip);
    $radius = (float)setting('office_radius');
    $block = max($radius, (float)setting('block_distance'));
    if ($lat === null || $lon === null || ($lat == 0 && $lon == 0)) {
        if ($onIp) return ['result' => 'ok', 'distance' => null, 'text' => 'Shop internet', 'flags' => ['no_gps']];
        return ['result' => 'blocked', 'distance' => null, 'text' => 'Location is off. Turn on location and try again.', 'flags' => ['no_gps']];
    }
    $d = distance_m($lat, $lon, (float)setting('office_latitude'), (float)setting('office_longitude'));
    if ($acc !== null && $acc <= 0.0) $flags[] = 'gps_exact';      // real phones never give 0 m accuracy: fake GPS apps do
    if ($acc !== null && $acc > 100) $flags[] = 'weak_gps';
    if ($d <= $radius) return ['result' => $flags ? 'check' : 'ok', 'distance' => round($d), 'text' => 'At shop · ' . round($d) . ' m', 'flags' => $flags];
    if ($onIp) return ['result' => 'ok', 'distance' => round($d), 'text' => 'Shop internet · GPS ' . round($d) . ' m', 'flags' => array_merge($flags, ['far_gps_shop_ip'])];
    // weak GPS: the true place can be anywhere inside the accuracy circle
    if ($acc !== null && $d - $acc <= $radius && $d <= $block) return ['result' => 'check', 'distance' => round($d), 'text' => 'Weak GPS · ' . round($d) . ' m', 'flags' => array_merge($flags, ['weak_gps'])];
    if ($d <= $block) return ['result' => 'check', 'distance' => round($d), 'text' => round($d) . ' m from shop', 'flags' => array_merge($flags, ['outside'])];
    return ['result' => 'blocked', 'distance' => round($d), 'text' => 'You are ' . ($d >= 1000 ? round($d / 1000, 1) . ' km' : round($d) . ' m') . ' from the shop. Attendance only at the shop.', 'flags' => array_merge($flags, ['far'])];
}

/* ---------------- face ---------------- */
function parse_descriptor($d): ?array {
    if (is_string($d)) $d = json_decode($d, true);
    if (!is_array($d) || count($d) !== 128) return null;
    $out = [];
    foreach ($d as $v) { if (!is_numeric($v)) return null; $out[] = (float)$v; }
    return $out;
}
function face_distance(array $a, array $b): float { $s = 0; for ($i = 0; $i < 128; $i++) $s += ($a[$i] - $b[$i]) ** 2; return sqrt($s); }

/* Sam 3 Dec 20:49 IST ("दूसरे का फेस दिखाऊंगा तब भी अटेंडेंस ले लेगा ... ऐसा भी नहीं होना कि मेरा फेस ले ही नहीं"): another person's
 * face was marked as his. Measured on the saved faces from the old app (61 staff): two different staff are 0.70 apart on
 * average, 4 pairs in 10 were inside the old "a little over" limit (0.68) and 1 in 10 inside 0.60; 10 staff even had the very
 * same saved face. So a face is now matched against every staff, not only the one tapped:
 *   - one limit (face_threshold, 0.50 at most: the owner can make it stricter), nothing "a little over" any more;
 *   - the face must be nearer to the tapped staff than to every other staff, by FACE_GAP at least; a face that matches
 *     another staff is blocked as "looks like another staff" (and never leads to Register face again);
 *   - a saved face that two staff have (the old app) is used for nobody: they register again on the shop screen;
 *   - the shop screen sends up to 5 pictures of one try, matched as one (their average: less camera noise);
 *   - a mark's face is kept as an extra sample only when sure (FACE_SURE to the registered faces, FACE_SURE_GAP from all
 *     others); the extra faces kept the old way (label 'learned') are not used any more. */
const FACE_LEARNED = 'learned';      // the old way's extra faces: not used since 3 Dec, removed at the next learn
const FACE_LEARNED2 = 'learned 2';   // extra faces kept the strict way
const FACE_MAX = 0.50;
const FACE_GAP = 0.08;
const FACE_SURE = 0.45;
const FACE_SURE_GAP = 0.12;
const FACE_SAME = 0.42;           // a new face this near to another staff's saved face is that staff's face
function face_limit(): float { $t = (float)setting('face_threshold'); return $t > 0 ? min($t, FACE_MAX) : 0.50; }

/** The live face of one try: the average of its pictures (up to 5, the same face each) or the one picture.
 *  ['d' => descriptor, 'n' => pictures, 'spread' => the farthest picture from the average] or null (not read). */
function face_live($many, $one): ?array {
    $list = [];
    if (is_array($many)) foreach (array_slice($many, 0, 5) as $x) { $p = parse_descriptor($x); if ($p) $list[] = $p; }
    if (!$list) { $p = parse_descriptor($one); if ($p) $list[] = $p; }
    if (!$list) return null;
    $n = count($list); $avg = array_fill(0, 128, 0.0);
    foreach ($list as $d) for ($i = 0; $i < 128; $i++) $avg[$i] += $d[$i] / $n;
    $spread = 0.0;
    foreach ($list as $d) $spread = max($spread, face_distance($d, $avg));
    return ['d' => $avg, 'n' => $n, 'spread' => round($spread, 3)];
}

/** Every active staff's usable saved faces: [['u' => user id, 'learned' => bool, 'd' => descriptor]]. A face saved for two or
 *  more staff (the same numbers) is left out, and so are the old way's extra faces. $mine = staff ids that have any face. */
function face_all(?array &$mine = null): array {
    $owners = []; $rows = []; $mine = [];
    foreach (qall("SELECT s.user_id, s.label, s.descriptor FROM face_samples s JOIN users u ON u.id = s.user_id WHERE u.status = 'active'") as $r) {
        $uid = (int)$r['user_id']; $mine[$uid] = true;
        if ((string)$r['label'] === FACE_LEARNED) continue;
        $d = parse_descriptor($r['descriptor']);
        if (!$d) continue;
        $k = implode(',', array_map(function ($v) { return number_format($v, 3, '.', ''); }, $d));
        $owners[$k][$uid] = true;
        $rows[] = ['u' => $uid, 'learned' => (string)$r['label'] === FACE_LEARNED2, 'd' => $d, 'k' => $k];
    }
    $out = [];
    foreach ($rows as $r) if (count($owners[$r['k']]) === 1) { unset($r['k']); $out[] = $r; }
    return $out;
}

/** The nearest other staff to a face (not $uid): ['id' => ..., 'distance' => ...] or null. */
function face_nearest_other(int $uid, array $live, ?array $all = null): ?array {
    $best = null; $bu = 0;
    foreach ($all ?? face_all() as $s) {
        if ($s['u'] === $uid) continue;
        $x = face_distance($live, $s['d']);
        if ($best === null || $x < $best) { $best = $x; $bu = $s['u']; }
    }
    return $bu ? ['id' => $bu, 'distance' => round($best, 3)] : null;
}

/** The live face against the tapped staff ($uid) and all others.
 *  why: '' = marked; 'other' = another staff's face (inside the limit for them and nearer to them than to this staff);
 *  'far' = not this staff's face for sure (over the limit, or not FACE_GAP nearer to this staff than to all others: then
 *  Register face again can fix it, see face_not_other); 'none' = this staff's saved faces cannot be used (the same as
 *  another staff's): like 'far', they register again.
 *  Returns ['ok', 'why', 'learn', 'registered', 'distance' => to the tapped staff, 'other' => nearest other staff]. */
function face_match(int $uid, array $live): array {
    $t = face_limit();
    $all = face_all($mine);
    $self = null; $reg = null; $other = null; $ou = 0;
    foreach ($all as $s) {
        $x = face_distance($live, $s['d']);
        if ($s['u'] === $uid) { $self = $self === null ? $x : min($self, $x); if (!$s['learned']) $reg = $reg === null ? $x : min($reg, $x); }
        elseif ($other === null || $x < $other) { $other = $x; $ou = $s['u']; }
    }
    if ($other !== null && $other <= $t && ($self === null || $other < $self)) $why = 'other';
    elseif ($self === null) $why = 'none';
    elseif ($self > $t || ($other !== null && $other - $self < FACE_GAP)) $why = 'far';
    else $why = '';
    $ok = $why === '';
    return ['ok' => $ok, 'why' => $why, 'registered' => !empty($mine[$uid]),
        'learn' => $ok && $reg !== null && $reg <= FACE_SURE && ($other === null || $other - $self >= FACE_SURE_GAP),
        'distance' => $self === null ? null : round($self, 3), 'other' => $ou ? ['id' => $ou, 'distance' => round($other, 3)] : null];
}
/* Register face again (Sam 2 Dec 13:45 IST: "face match nahi ho raha: option of register face again in a few seconds, saved,
 * next time it takes the attendance automatically"): on the shop screen, after 3 tries did not match, the person takes the 3
 * photos of a registration there; the new face replaces the saved one and the mark is made at once. Once a day for each staff
 * (more: the manager's Open face registration, as before); each one is a row in Admin > GPS security with the new photo and
 * the saved one, for the manager to check. */
const FACE_AGAIN = 'Face registered again at the shop screen (did not match 3 times)';
/** 'ok' = may register again now (3 tries did not match in the last 15 minutes), 'used' = done today already, '' = not now. */
function face_again_state(int $uid): string {
    if (qv('SELECT id FROM security_events WHERE user_id = ? AND what = ? AND at >= ? LIMIT 1', [$uid, FACE_AGAIN, today() . ' 00:00:00'])) return 'used';
    $n = (int)qv("SELECT COUNT(*) FROM security_events WHERE user_id = ? AND what = 'Face did not match' AND at >= ?", [$uid, date('Y-m-d H:i:s', now_ts() - 900)]);
    return $n >= 3 ? 'ok' : '';
}
/** security_events.photo_saved (the saved face's photo of a Register face again) is made by the server update; until then the
 *  row has the new photo only. */
function sec_has_saved_photo(): bool {
    static $has = null;
    if ($has === null) { try { db()->query('SELECT photo_saved FROM security_events WHERE 1 = 0'); $has = true; } catch (Throwable $e) { $has = false; } }
    return $has;
}

/** A sure mark's face kept as an extra sample of that person (the 6 newest stay; the old way's extra faces go). */
function face_learn(int $uid, array $live): void {
    insert('face_samples', ['user_id' => $uid, 'descriptor' => json_encode(array_map(function ($v) { return round($v, 6); }, $live)), 'photo' => null, 'label' => FACE_LEARNED2, 'created_at' => now_dt()]);
    q('DELETE FROM face_samples WHERE user_id = ? AND label = ?', [$uid, FACE_LEARNED]);
    foreach (array_slice(qall('SELECT id FROM face_samples WHERE user_id = ? AND label = ? ORDER BY id DESC', [$uid, FACE_LEARNED2]), 6) as $r)
        q('DELETE FROM face_samples WHERE id = ?', [(int)$r['id']]);
}

/* ---------------- managers ---------------- */
const FULL_ROLES = ['owner', 'admin', 'hr'];
const ROLE_LABELS = ['owner' => 'Owner', 'admin' => 'Admin', 'hr' => 'HR', 'mechanic_manager' => 'Mechanic Manager', 'bs_pharma_manager' => 'Bike Pharma Manager',
    'bike_pharma_manager' => 'Bike Pharma Manager', 'motor_lab_manager' => 'Moto Lab Manager', 'service_advisor' => 'Service Advisor Manager',
    'cashier_manager' => 'Cashier Manager', 'accountant_manager' => 'Accounts Manager', 'bs_sales_manager' => 'Sales Manager', 'operations_manager' => 'Operations Manager',
    'demo_lab_manager' => 'Demo Lab Manager'];
const DEPT_LABELS = ['mechanic' => 'Mechanic', 'bs_pharma_warriors' => 'Bike Pharma', 'general' => 'General', 'motor_lab' => 'Moto Lab', 'washing' => 'Washing',
    'service_advisor' => 'Service Advisor', 'cleaner' => 'Cleaner', 'accountant' => 'Accounts', 'cashier' => 'Cashier', 'service_parts_handover' => 'Parts Handover', 'worker' => 'Worker'];

function dept_label(?string $d): string { return DEPT_LABELS[$d ?? ''] ?? ucwords(str_replace('_', ' ', (string)$d)); }

/** Admin login that manages a staff member's department (first active one), null = owner decides. */
function manager_of(array $u): ?array {
    if (!empty($u['manager_admin_id'])) { $m = q1('SELECT * FROM admin_users WHERE id = ? AND is_active = 1', [(int)$u['manager_admin_id']]); if ($m) return $m; }
    foreach (qall("SELECT * FROM admin_users WHERE is_active = 1 ORDER BY id") as $a) {
        if (bs_manager_dept($a['role']) === ($u['department'] ?? '') && phone10($a['phone']) !== phone10($u['mobile'])) return $a;
    }
    return null;
}

/** Is this staff member the same person as this admin (a manager's own record)? */
function is_self(array $admin, array $u): bool { $p = phone10($admin['phone'] ?? ''); return strlen($p) === 10 && $p === phone10($u['mobile'] ?? ''); }

/** Can this admin see / act for this staff member? */
function admin_can_staff(array $admin, array $u, bool $forApproval = false): bool {
    if (in_array($admin['role'], FULL_ROLES, true)) return !($forApproval && is_self($admin, $u) && $admin['role'] !== 'owner');
    if ($forApproval && is_self($admin, $u)) return false;
    if (!empty($u['manager_admin_id'])) return (int)$u['manager_admin_id'] === (int)$admin['id'];
    return bs_manager_dept($admin['role']) === ($u['department'] ?? null);
}

function admin_sees_money(array $admin): bool { return in_array($admin['role'], FULL_ROLES, true); }

/* ---------------- salary ---------------- */
/**
 * Salary of a user for a month. Same rule as before: 26 days = full, per day = salary / 26,
 * absent (+ half days as 0.5) beyond the free sick days are cut, fines are cut, PF is cut, a worked week off is paid extra.
 */
function salary_month(array $u, string $month, ?array $sum = null, ?array $rows = null): array {
    $from = $month . '-01'; $to = date('Y-m-t', strtotime($from));
    $uid = (int)$u['id'];
    if ($rows === null) $rows = qall('SELECT * FROM attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ?', [$uid, $from, $to]);
    if ($sum === null) $sum = bs_period_summary($u, $from, $to, $rows, bs_weekoff_map(db(), [$uid]))['summary'];
    $sal = salary_of($uid, $to);
    $base = (float)($sal['monthly_salary'] ?? 0);
    $perDay = $base > 0 ? round($base / BS_WORK_DAYS, 2) : 0.0;
    $fine = 0.0; $waived = 0.0;
    foreach ($rows as $r) {
        $pct = (float)($r['fine_percentage'] ?? 0);
        $amt = $pct > 0 && $perDay > 0 ? round($perDay * $pct / 100, 2) : (float)($r['fine_amount'] ?? 0);
        if (!empty($r['fine_waived'])) $waived += $amt; else $fine += $amt;
    }
    $sickFree = (int)($sal['sick_leave_free'] ?? 2);
    $effAbsent = max(0, $sum['absent'] + $sum['half_days'] * 0.5 - $sickFree);
    $absentCut = round($effAbsent * $perDay, 2);
    $pf = ((int)($u['pf_applicable'] ?? 1)) ? (float)($u['pf_amount'] ?? 200) : 0.0;
    $woPay = round($perDay * $sum['week_off_worked'], 2);
    $extraDays = (int)($sal['extra_work_days'] ?? 0);
    $extraPay = $extraDays > 0 ? round($perDay * $extraDays, 2) : (float)($sal['extra_work_pay'] ?? 0);
    $ret = (float)(bs_erp_fines($month)['by'][$uid]['total'] ?? 0);   // the service manager's return fines (ERP)
    $net = $base > 0 ? max(0, round($base - $absentCut - $fine - $ret - $pf + $woPay + $extraPay, 2)) : 0.0;
    return ['salary_set' => $base > 0, 'base' => $base, 'per_day' => $perDay, 'absent' => $sum['absent'], 'half_days' => $sum['half_days'],
        'leaves' => $sum['leaves'], 'sick_free' => $sickFree, 'eff_absent' => $effAbsent, 'absent_cut' => $absentCut, 'fine' => round($fine + $ret, 2),
        'late_fine' => round($fine, 2), 'ret_fine' => round($ret, 2),
        'fine_waived' => round($waived, 2), 'pf' => $pf, 'week_off_worked' => $sum['week_off_worked'], 'week_off_pay' => $woPay,
        'extra_days' => $extraDays, 'extra_pay' => $extraPay, 'net' => $net, 'present' => $sum['present'], 'late' => $sum['late'],
        'working_days' => $sum['working_days'], 'week_off_days' => $sum['week_off_days']];
}

/* ---------------- return fines (Sam 4 Dec 2026, Flow 9) ----------------
 * The service manager fines a mechanic for a part damaged in a return (ERP > Return orders). The ERP's admin panel on this
 * server lists a month's fines (local only); each is matched to a staff member by name and cut from that month's salary.
 * Returns ['by' => [user_id => ['total', 'list']], 'unmatched' => [...], 'ok' => bool]. */
function bs_erp_fines_url(): string { return (string)(app_config()['erp_fines_url'] ?? 'http://127.0.0.1:3040/api/pub/fines'); }
function bs_erp_fines(string $month): array {
    static $cache = [];
    if (isset($cache[$month])) return $cache[$month];
    $from = $month . '-01'; $to = date('Y-m-t', strtotime($from));
    $url = bs_erp_fines_url() . '?from=' . $from . '&to=' . $to;
    $body = null;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_PROXY => '', CURLOPT_HTTPHEADER => ['Accept: application/json']]);
        $b = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
        if ($b !== false && $code === 200) $body = (string)$b;
    } else {
        $b = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 8]]));
        if ($b !== false) $body = (string)$b;
    }
    $j = $body !== null ? json_decode($body, true) : null;
    $out = ['by' => [], 'unmatched' => [], 'ok' => is_array($j)];
    if (!is_array($j)) { error_log('return fines: the admin panel did not answer'); return $cache[$month] = $out; }
    $list = is_array($j['list'] ?? null) ? $j['list'] : [];
    if (!$list) return $cache[$month] = $out;
    $cands = [];
    foreach (qall("SELECT id, name FROM users WHERE status = 'active' OR id IN (SELECT DISTINCT user_id FROM attendance WHERE attendance_date BETWEEN ? AND ?)", [$from, $to]) as $u)
        $cands[(int)$u['id']] = (string)$u['name'];
    foreach ($list as $f) {
        if (!is_array($f)) continue;
        $amt = round((float)($f['amount'] ?? 0), 2); $name = trim((string)($f['name'] ?? ''));
        if ($amt <= 0) continue;
        $row = ['ref' => mb_substr((string)($f['ref'] ?? ''), 0, 20), 'date' => mb_substr((string)($f['date'] ?? ''), 0, 10), 'amount' => $amt,
            'reason' => mb_substr((string)($f['reason'] ?? ''), 0, 300), 'by' => mb_substr((string)($f['by'] ?? ''), 0, 60), 'name' => mb_substr($name, 0, 80)];
        $uid = null;
        if ($name !== '') {
            if (function_exists('bs_best_match')) $uid = bs_best_match($name, $cands);
            else { $k = array_search(strtolower($name), array_map('strtolower', $cands), true); $uid = $k === false ? null : $k; }
        }
        if (!$uid) { $out['unmatched'][] = $row; continue; }
        $out['by'][$uid]['total'] = round(($out['by'][$uid]['total'] ?? 0) + $amt, 2);
        $out['by'][$uid]['list'][] = $row;
    }
    return $cache[$month] = $out;
}

function status_text(array $day): string { return bs_status_label($day['status']); }
