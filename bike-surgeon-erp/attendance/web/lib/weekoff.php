<?php
/**
 * Week off + day counting (Bike Surgeon, Nov 2026).
 *
 * Rules
 *  - From BS_WEEKOFF_START (13 Nov 2026, the day the showroom opened on Sunday) every staff member has
 *    one fixed week-off day (table staff_week_off, newest row with effective_from <= the day wins).
 *  - A staff member with no week-off row keeps Sunday off, and every day before BS_WEEKOFF_START keeps Sunday off.
 *  - A week-off day is never absent and never fined. Working on it counts as an extra paid day.
 *  - From BS_WEEKOFF_START a working day with no attendance record is absent (once the day is over).
 *    Before that date only rows marked absent count (the way the salary page always counted).
 *  - Salary stays on 26 days.
 */
if (!defined('APP_ACCESS')) { die('Direct access not permitted'); }

if (!defined('BS_WEEKOFF_START')) define('BS_WEEKOFF_START', '2026-11-13');
if (!defined('BS_WORK_DAYS'))     define('BS_WORK_DAYS', 26);

const BS_DAY_NAMES = [1 => 'Monday', 2 => 'Tuesday', 3 => 'Wednesday', 4 => 'Thursday', 5 => 'Friday', 6 => 'Saturday', 7 => 'Sunday'];

/** Week-off history of the given users (all users when null): [user_id => [[from, weekday], ...] newest first]. */
function bs_weekoff_map(PDO $db, ?array $userIds = null): array {
    $map = [];
    try {
        $sql = 'SELECT user_id, weekday, effective_from FROM staff_week_off';
        $p = [];
        if ($userIds !== null) {
            $userIds = array_values(array_filter(array_map('intval', $userIds)));
            if (!$userIds) return [];
            $sql .= ' WHERE user_id IN (' . implode(',', array_fill(0, count($userIds), '?')) . ')';
            $p = $userIds;
        }
        $sql .= ' ORDER BY user_id, effective_from DESC, id DESC';
        $st = $db->prepare($sql);
        $st->execute($p);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $map[(int)$r['user_id']][] = [substr($r['effective_from'], 0, 10), (int)$r['weekday']];
        }
    } catch (PDOException $e) {
        // table not created yet: everyone keeps Sunday off
        error_log('weekoff map: ' . $e->getMessage());
    }
    return $map;
}

/** Week-off weekday (1 = Monday ... 7 = Sunday) of a user on a date. */
function bs_weekoff_day(array $map, int $userId, string $date): int {
    if ($date >= BS_WEEKOFF_START) {
        foreach ($map[$userId] ?? [] as [$from, $wd]) {
            if ($from <= $date) return $wd;
        }
    }
    return 7;
}

function bs_is_weekoff(array $map, int $userId, string $date): bool {
    return (int)date('N', strtotime($date)) === bs_weekoff_day($map, $userId, $date);
}

/** Users (id => row) whose week off is the given date, out of the given rows (each with 'id' or 'user_id'). */
function bs_weekoff_today_ids(PDO $db, string $date, array $rows): array {
    $ids = [];
    foreach ($rows as $r) $ids[] = (int)($r['user_id'] ?? $r['id']);
    $map = bs_weekoff_map($db, $ids);
    $out = [];
    foreach ($ids as $id) if (bs_is_weekoff($map, $id, $date)) $out[$id] = true;
    return $out;
}

/**
 * Day by day summary of one user for a period.
 * $user needs id and (optionally) created_at. $rows = attendance rows of the period (attendance_date, status, ...).
 * Returns ['summary' => counts, 'days' => [date => ['date','status','record'|null]]].
 * Day status: present, half_day, leave, absent, week_off, week_off_worked, week_off_half, not_joined, upcoming.
 */
function bs_period_summary(array $user, string $from, string $to, array $rows, array $map, ?string $today = null): array {
    $today = $today ?? date('Y-m-d');
    $uid = (int)$user['id'];
    $joined = !empty($user['created_at']) ? substr($user['created_at'], 0, 10) : '0000-00-00';
    $byDate = [];
    foreach ($rows as $r) $byDate[substr($r['attendance_date'], 0, 10)] = $r;

    $s = ['period_days' => 0, 'working_days' => 0, 'week_off_days' => 0, 'present' => 0, 'half_days' => 0,
          'leaves' => 0, 'absent' => 0, 'absent_marked' => 0, 'absent_no_entry' => 0,
          'week_off_worked' => 0.0, 'late' => 0, 'upcoming_days' => 0, 'not_joined_days' => 0, 'attended' => 0.0];
    $days = [];
    $d = new DateTime($from);
    $end = new DateTime($to);
    while ($d <= $end) {
        $ds = $d->format('Y-m-d');
        $d->modify('+1 day');
        $s['period_days']++;
        $rec = $byDate[$ds] ?? null;
        if ($ds < $joined && !$rec) { $days[$ds] = ['date' => $ds, 'status' => 'not_joined', 'record' => null]; $s['not_joined_days']++; continue; }
        $off = bs_is_weekoff($map, $uid, $ds);
        $st = $rec ? ($rec['status'] ?: 'present') : null;
        $worked = $rec && in_array($st, ['present', 'half_day'], true);
        if ($rec && !empty($rec['is_late'])) $s['late']++;

        if ($off) {
            $s['week_off_days']++;
            if ($worked) {
                $v = $st === 'half_day' ? 0.5 : 1.0;
                $s['week_off_worked'] += $v;
                $s['attended'] += $v;
                $days[$ds] = ['date' => $ds, 'status' => $st === 'half_day' ? 'week_off_half' : 'week_off_worked', 'record' => $rec];
            } else {
                $days[$ds] = ['date' => $ds, 'status' => 'week_off', 'record' => $rec];
            }
            continue;
        }

        $s['working_days']++;
        if ($st === 'present')      { $s['present']++; $s['attended'] += 1; $status = 'present'; }
        elseif ($st === 'half_day') { $s['half_days']++; $s['attended'] += 0.5; $status = 'half_day'; }
        elseif ($st === 'leave')    { $s['leaves']++; $status = 'leave'; }
        elseif ($st === 'absent')   { $s['absent']++; $s['absent_marked']++; $status = 'absent'; }
        elseif ($ds >= $today)      { $s['upcoming_days']++; $status = 'upcoming'; }
        elseif ($ds >= BS_WEEKOFF_START) { $s['absent']++; $s['absent_no_entry']++; $status = 'absent'; }
        else                        { $status = 'no_record'; }
        $days[$ds] = ['date' => $ds, 'status' => $status, 'record' => $rec];
    }
    return ['summary' => $s, 'days' => $days];
}

/** Attendance rows of users for a period: [user_id => rows]. */
function bs_attendance_rows(PDO $db, array $userIds, string $from, string $to): array {
    $out = [];
    $userIds = array_values(array_filter(array_map('intval', $userIds)));
    if (!$userIds) return $out;
    $st = $db->prepare('SELECT user_id, attendance_date, status, is_late, minutes_late, fine_amount, entry_time
        FROM attendance WHERE attendance_date BETWEEN ? AND ? AND user_id IN (' . implode(',', array_fill(0, count($userIds), '?')) . ')');
    $st->execute(array_merge([$from, $to], $userIds));
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) $out[(int)$r['user_id']][] = $r;
    return $out;
}

/** Summaries of many users at once: [user_id => summary]. $users = rows with id, created_at. */
function bs_period_summaries(PDO $db, array $users, string $from, string $to): array {
    $ids = array_map(fn($u) => (int)$u['id'], $users);
    $map = bs_weekoff_map($db, $ids);
    $rows = bs_attendance_rows($db, $ids, $from, $to);
    $out = [];
    foreach ($users as $u) $out[(int)$u['id']] = bs_period_summary($u, $from, $to, $rows[(int)$u['id']] ?? [], $map)['summary'];
    return $out;
}

/** Last 10 digits of a phone number ('' when shorter). */
function bs_phone10($p): string {
    $d = preg_replace('/\D/', '', (string)$p);
    return strlen($d) >= 10 ? substr($d, -10) : '';
}

/** Department a manager role looks after (null for owner/admin/hr and unknown roles). */
function bs_manager_dept(string $role): ?string {
    $m = ['bs_pharma_manager' => 'bs_pharma_warriors', 'bike_pharma_manager' => 'bs_pharma_warriors',
          'motor_lab_manager' => 'motor_lab', 'mechanic_manager' => 'mechanic', 'service_advisor' => 'service_advisor',
          'cashier_manager' => 'cashier', 'accountant_manager' => 'accountant', 'parts_manager' => 'service_parts_handover',
          'worker_manager' => 'worker', 'cleaner_manager' => 'cleaner', 'washing_manager' => 'washing'];
    return $m[$role] ?? null;
}

/** Phone of the logged-in admin (to stop a manager approving their own leave). */
function bs_admin_phone(PDO $db, int $adminId): string {
    try {
        $st = $db->prepare('SELECT phone FROM admin_users WHERE id = ?');
        $st->execute([$adminId]);
        return bs_phone10($st->fetchColumn() ?: '');
    } catch (PDOException $e) { return ''; }
}

/** Words shown for a day status. */
function bs_status_label(string $s): string {
    $l = ['present' => 'Present', 'absent' => 'Absent', 'half_day' => 'Half Day', 'leave' => 'Leave', 'week_off' => 'Week Off',
          'week_off_worked' => 'Worked (Week Off)', 'week_off_half' => 'Half Day (Week Off)', 'upcoming' => '—', 'no_record' => 'No record',
          'not_joined' => '—', 'holiday' => 'Holiday'];
    return $l[$s] ?? ucfirst(str_replace('_', ' ', $s));
}
