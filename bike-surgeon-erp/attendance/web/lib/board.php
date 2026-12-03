<?php
/** Shared lists for the admin panel, reports and cron. $ad = the admin row (cron uses a system owner). */

function system_admin(): array { return ['id' => 0, 'name' => 'System', 'role' => 'owner']; }

/** Active (or all) staff this admin may see. */
function my_staff(array $ad, bool $withInactive = false): array {
    $rows = qall('SELECT * FROM users' . ($withInactive ? '' : " WHERE status = 'active'") . ' ORDER BY name');
    return array_values(array_filter($rows, fn($u) => admin_can_staff($ad, $u)));
}
function staff_or_fail(array $ad, int $uid, bool $forApproval = false): array {
    $u = user_row($uid);
    if (!$u || !admin_can_staff($ad, $u, $forApproval)) fail($forApproval && $u && is_self($ad, $u) ? 'Your own requests go to the owner.' : 'Not your staff.', 403);
    return $u;
}

/** Day board for one date. */
function day_board(array $ad, string $date): array {
    $staff = my_staff($ad);
    $ids = array_map(fn($u) => (int)$u['id'], $staff);
    $map = bs_weekoff_map(db(), $ids);
    $rows = [];
    foreach (qall('SELECT * FROM attendance WHERE attendance_date = ?', [$date]) as $r) $rows[(int)$r['user_id']] = $r;
    $isToday = $date === today();
    $nowMin = hm(date('H:i', now_ts()));
    $c = ['present' => 0, 'late' => 0, 'absent' => 0, 'not_yet' => 0, 'week_off' => 0, 'leave' => 0, 'check' => 0, 'half_day' => 0];
    $list = [];
    foreach ($staff as $u) {
        $uid = (int)$u['id'];
        $r = $rows[$uid] ?? null;
        $sh = user_shift($u);
        $off = bs_is_weekoff($map, $uid, $date);
        if ($r && $r['entry_time']) {
            $st = $r['status'] === 'half_day' ? 'Half day' : ((int)$r['is_late'] ? 'Late ' . (int)$r['minutes_late'] . ' min' : ($off ? 'Week off (working)' : 'On time'));
            $c['present']++; if ((int)$r['is_late']) $c['late']++; if ($r['status'] === 'half_day') $c['half_day']++;
            $k = (int)$r['is_late'] ? 'late' : 'ok';
        } elseif ($r && $r['status'] === 'leave') { $st = 'Leave'; $c['leave']++; $k = 'leave'; }
        elseif ($off) { $st = 'Week off'; $c['week_off']++; $k = 'off'; }
        elseif ($r && $r['status'] === 'absent') { $st = 'Absent'; $c['absent']++; $k = 'absent'; }
        elseif ($isToday && $nowMin <= hm($sh['start']) + (int)setting('grace_minutes')) { $st = 'Not yet'; $c['not_yet']++; $k = 'wait'; }
        elseif ($date > today()) { $st = '—'; $k = 'wait'; }
        else { $st = 'Absent'; $c['absent']++; $k = 'absent'; }
        if ($r && (int)$r['needs_check']) $c['check']++;
        $list[] = ['user_id' => $uid, 'name' => $u['name'], 'department' => dept_label($u['department']), 'dept' => $u['department'],
            'shift' => time12($sh['start']) . '–' . time12($sh['end']), 'shift_start' => substr((string)$sh['start'], 0, 5), 'entry' => $r['entry_time'] ?? null, 'lunch_out' => $r['lunch_out_time'] ?? null,
            'lunch_in' => $r['lunch_in_time'] ?? null, 'exit' => $r['exit_time'] ?? null, 'place' => $r['entry_place'] ?? null,
            'status' => $st, 'kind' => $k, 'needs_check' => (int)($r['needs_check'] ?? 0), 'flags' => $r['flags'] ?? '', 'att_id' => $r['id'] ?? null,
            'entry_photo' => !empty($r['entry_photo']) ? (int)$r['id'] : null];
    }
    return ['date' => $date, 'counts' => $c + ['total' => count($staff)], 'list' => $list];
}


/** Attendance rows for a date range. $f: user_id, dept, status (present/late/absent/leave/half_day/week_off/check/no_exit). */
function att_list(array $ad, string $from, string $to, array $f = []): array {
    $staff = my_staff($ad, true);
    if (!empty($f['user_id'])) $staff = array_values(array_filter($staff, fn($u) => (int)$u['id'] === (int)$f['user_id']));
    if (!empty($f['dept'])) $staff = array_values(array_filter($staff, fn($u) => $u['department'] === $f['dept']));
    $ids = array_map(fn($u) => (int)$u['id'], $staff);
    $map = bs_weekoff_map(db(), $ids);
    $full = [];
    if ($ids) foreach (qall('SELECT * FROM attendance WHERE attendance_date BETWEEN ? AND ? AND user_id IN (' . in_list($ids) . ')', array_merge([$from, $to], $ids)) as $r) $full[(int)$r['user_id']][$r['attendance_date']] = $r;
    $want = (string)($f['status'] ?? '');
    $out = [];
    foreach ($staff as $u) {
        if ($u['status'] !== 'active' && empty($full[(int)$u['id']])) continue;
        $ps = bs_period_summary($u, $from, $to, array_values($full[(int)$u['id']] ?? []), $map, today());
        foreach ($ps['days'] as $d => $day) {
            if (in_array($day['status'], ['upcoming', 'not_joined', 'no_record'], true) && !$day['record']) continue;
            $r = $day['record'];
            $k = $day['status'];
            if ($r && (int)$r['is_late'] && $k === 'present') $k = 'late';
            if ($want === 'check' && !($r && (int)$r['needs_check'])) continue;
            if ($want === 'no_exit' && !($r && $r['entry_time'] && !$r['exit_time'] && $d < today())) continue;
            if ($want !== '' && !in_array($want, ['check', 'no_exit'], true) && $k !== $want) continue;
            $out[] = ['id' => $r['id'] ?? null, 'user_id' => (int)$u['id'], 'name' => $u['name'], 'department' => dept_label($u['department']), 'date' => $d,
                'entry' => $r['entry_time'] ?? null, 'lunch_out' => $r['lunch_out_time'] ?? null, 'lunch_in' => $r['lunch_in_time'] ?? null, 'exit' => $r['exit_time'] ?? null,
                'hours' => $r['total_hours'] ?? null, 'status' => $k, 'label' => $k === 'late' ? 'Late ' . (int)$r['minutes_late'] . ' min' : bs_status_label($day['status']),
                'fine_pct' => (float)($r['fine_percentage'] ?? 0), 'waived' => (int)($r['fine_waived'] ?? 0), 'place' => $r['entry_place'] ?? null,
                'needs_check' => (int)($r['needs_check'] ?? 0), 'flags' => $r['flags'] ?? '', 'photo' => !empty($r['entry_photo']), 'exit_photo' => !empty($r['exit_photo']),
                'edited' => str_contains((string)($r['flags'] ?? ''), 'edited')];
        }
    }
    usort($out, fn($x, $y) => [$y['date'], $x['name']] <=> [$x['date'], $y['name']]);
    return $out;
}
