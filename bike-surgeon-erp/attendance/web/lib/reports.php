<?php
/** Emails (absent alert, daily, monthly), CSV exports and salary slips. */
require_once __DIR__ . '/incentives.php';
require_once __DIR__ . '/mail.php';
require_once __DIR__ . '/board.php';

function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function t12($t): string { return $t ? time12($t) : '—'; }
function rs($n): string { return 'Rs ' . number_format((float)$n, 0); }

/** Logged once per kind + date, so cron never sends twice. */
function report_once(string $kind, string $for, bool $force, callable $make): string {
    $to = setting('report_email');
    if ($to === '') return 'No report email set (Settings).';
    if (!mail_ready()) return 'Email is not set up on the server yet.';
    $done = q1('SELECT * FROM sent_reports WHERE kind = ? AND for_date = ?', [$kind, $for]);
    if ($done && $done['status'] === 'sent' && !$force) return 'Already sent';
    [$subject, $html, $attach] = $make() + [2 => []];
    $err = send_mail($to, $subject, mail_wrap($subject, $html), $attach);
    $row = ['sent_to' => $to, 'status' => $err === '' ? 'sent' : 'failed', 'sent_at' => now_dt()];
    if ($done) update('sent_reports', $row, 'id = ?', [$done['id']]); else insert('sent_reports', ['kind' => $kind, 'for_date' => $for] + $row);
    return $err === '' ? "Sent to $to" : "Not sent: $err";
}

function mail_wrap(string $title, string $body): string {
    return '<div style="font-family:Arial,sans-serif;max-width:720px;margin:auto;color:#111"><div style="background:#111;color:#fc0;padding:12px 16px;font-weight:bold">Bike Surgeon Attendance</div>'
        . '<div style="padding:16px"><h2 style="margin:0 0 12px;font-size:18px">' . h($title) . '</h2>' . $body . '</div></div>';
}
function mail_table(array $head, array $rows): string {
    if (!$rows) return '<p style="color:#666">None</p>';
    $o = '<table style="border-collapse:collapse;width:100%;font-size:13px"><tr>';
    foreach ($head as $x) $o .= '<th style="text-align:left;border-bottom:2px solid #111;padding:6px">' . h($x) . '</th>';
    $o .= '</tr>';
    foreach ($rows as $r) { $o .= '<tr>'; foreach ($r as $c) $o .= '<td style="border-bottom:1px solid #ddd;padding:6px">' . h($c) . '</td>'; $o .= '</tr>'; }
    return $o . '</table>';
}

/** 11:00 alert: who has not come (not week off, not leave, shift already started). */
function send_absent_alert(string $date, bool $force = false): string {
    return report_once('absent_alert', $date, $force, function () use ($date) {
        $b = day_board(system_admin(), $date);
        $rows = [];
        foreach ($b['list'] as $r) if ($r['kind'] === 'absent') $rows[] = [$r['name'], $r['department'], $r['shift']];
        $html = '<p><b>' . count($rows) . '</b> staff have not marked entry by ' . date('g:i A', now_ts()) . ' on ' . date('j M Y', strtotime($date)) . '.</p>'
            . mail_table(['Name', 'Department', 'Shift'], $rows);
        return ['Not come yet: ' . count($rows) . ' staff (' . date('j M', strtotime($date)) . ')', $html];
    });
}

/** 21:00 daily report. */
function send_daily_report(string $date, bool $force = false): string {
    return report_once('daily', $date, $force, function () use ($date) {
        $b = day_board(system_admin(), $date);
        $c = $b['counts'];
        $late = $abs = $noExit = $check = [];
        foreach ($b['list'] as $r) {
            if ($r['kind'] === 'late') $late[] = [$r['name'], $r['department'], t12($r['entry']), $r['status']];
            if ($r['kind'] === 'absent') $abs[] = [$r['name'], $r['department'], $r['shift']];
            if ($r['entry'] && !$r['exit']) $noExit[] = [$r['name'], $r['department'], t12($r['entry'])];
            if ($r['needs_check']) $check[] = [$r['name'], $r['place'] ?: '', $r['flags']];
        }
        $html = '<p style="font-size:15px">Total <b>' . $c['total'] . '</b> · Present <b>' . $c['present'] . '</b> · Late <b>' . $c['late'] . '</b> · Absent <b>' . $c['absent']
            . '</b> · Leave <b>' . $c['leave'] . '</b> · Week off <b>' . $c['week_off'] . '</b></p>'
            . '<h3>Late</h3>' . mail_table(['Name', 'Department', 'Entry', ''], $late)
            . '<h3>Absent</h3>' . mail_table(['Name', 'Department', 'Shift'], $abs)
            . '<h3>Entry but no exit</h3>' . mail_table(['Name', 'Department', 'Entry'], $noExit)
            . '<h3>Needs your check</h3>' . mail_table(['Name', 'Place', 'Flags'], $check);
        $csv = csv_string(['Name', 'Department', 'Shift', 'Entry', 'Lunch out', 'Lunch in', 'Exit', 'Status', 'Place'],
            array_map(fn($r) => [$r['name'], $r['department'], $r['shift'], $r['entry'], $r['lunch_out'], $r['lunch_in'], $r['exit'], $r['status'], $r['place']], $b['list']));
        return ['Attendance ' . date('j M Y', strtotime($date)) . ': ' . $c['present'] . ' present, ' . $c['late'] . ' late, ' . $c['absent'] . ' absent', $html, ['attendance-' . $date . '.csv' => $csv]];
    });
}

/** Monthly report (cron on the 1st, for last month): salary, fines, incentives as CSV. */
function send_monthly_reports(string $month, bool $force = false): string {
    return report_once('monthly', $month, $force, function () use ($month) {
        $ad = system_admin();
        [$sh, $sr] = salary_table($ad, $month);
        [$fh, $fr] = fines_table($ad, $month);
        [$ih, $ir, $itot] = incentive_table($month);
        $net = array_sum(array_map(fn($r) => (float)end($r), $sr));
        $html = '<p>Month: <b>' . date('F Y', strtotime($month . '-01')) . '</b></p><p>Salary to pay (net): <b>' . rs($net) . '</b> for ' . count($sr) . ' staff.<br>Incentives: <b>' . rs($itot) . '</b>.</p>'
            . '<p>Files attached: salary, fines, incentives, full attendance (open in Excel).</p>';
        $from = $month . '-01'; $to = date('Y-m-t', strtotime($from));
        [$ah, $ar] = attendance_table($ad, $from, $to, []);
        return ['Monthly report ' . date('M Y', strtotime($from)), $html, [
            "salary-$month.csv" => csv_string($sh, $sr), "fines-$month.csv" => csv_string($fh, $fr),
            "incentives-$month.csv" => csv_string($ih, $ir), "attendance-$month.csv" => csv_string($ah, $ar)]];
    });
}

/* ---------------- tables used by CSV + mail ---------------- */
function attendance_table(array $ad, string $from, string $to, array $f): array {
    $rows = att_list($ad, $from, $to, $f);
    usort($rows, fn($a, $b) => [$a['name'], $a['date']] <=> [$b['name'], $b['date']]);
    return [['Date', 'Name', 'Department', 'Entry', 'Lunch out', 'Lunch in', 'Exit', 'Hours', 'Status', 'Fine %', 'Fine waived', 'Place', 'Needs check', 'Flags'],
        array_map(fn($r) => [$r['date'], $r['name'], $r['department'], $r['entry'], $r['lunch_out'], $r['lunch_in'], $r['exit'], $r['hours'], $r['label'],
            $r['fine_pct'], $r['waived'] ? 'yes' : '', $r['place'], $r['needs_check'] ? 'yes' : '', $r['flags']], $rows)];
}

function salary_table(array $ad, string $month): array {
    $from = $month . '-01'; $to = date('Y-m-t', strtotime($from));
    $out = [];
    foreach (my_staff($ad, true) as $u) {
        if ($u['status'] !== 'active' && !qv('SELECT id FROM attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ? LIMIT 1', [$u['id'], $from, $to])) continue;
        $s = salary_month($u, $month);
        $out[] = [$u['name'], dept_label($u['department']), $s['salary_set'] ? $s['base'] : 'not set', $s['per_day'], $s['present'], $s['late'], $s['absent'], $s['half_days'],
            $s['leaves'], $s['sick_free'], $s['eff_absent'], $s['absent_cut'], $s['fine'], $s['fine_waived'], $s['pf'], $s['week_off_worked'], $s['week_off_pay'], $s['extra_pay'], $s['net']];
    }
    return [['Name', 'Department', 'Salary', 'Per day', 'Present', 'Late', 'Absent', 'Half days', 'Leave', 'Sick free', 'Days cut', 'Absent cut', 'Fines', 'Fines waived', 'PF',
        'Week off worked', 'Week off pay', 'Extra pay', 'Net pay'], $out];
}

function fines_table(array $ad, string $month): array {
    $from = $month . '-01'; $to = date('Y-m-t', strtotime($from));
    $money = admin_sees_money($ad);
    $out = [];
    foreach (my_staff($ad, true) as $u) {
        $sal = salary_of((int)$u['id'], $to);
        $perDay = !empty($sal['monthly_salary']) ? round((float)$sal['monthly_salary'] / BS_WORK_DAYS, 2) : 0;
        foreach (qall('SELECT * FROM attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ? AND (is_late = 1 OR status = ?) ORDER BY attendance_date', [$u['id'], $from, $to, 'half_day']) as $r) {
            $row = [$r['attendance_date'], $u['name'], dept_label($u['department']), $r['entry_time'], (int)$r['minutes_late'], $r['status'] === 'half_day' ? 'Half day' : 'Late',
                (float)$r['fine_percentage'], $r['fine_reason'], (int)$r['fine_waived'] ? 'yes: ' . $r['waive_reason'] . ' (' . $r['waived_by'] . ')' : ''];
            if ($money) $row[] = round($perDay * (float)$r['fine_percentage'] / 100, 2);
            $out[] = $row;
        }
    }
    $head = ['Date', 'Name', 'Department', 'Entry', 'Minutes late', 'Type', 'Fine %', 'Rule', 'Waived'];
    if ($money) $head[] = 'Fine Rs';
    return [$head, $out];
}

function incentive_table(string $month, ?string $dept = null, ?int $userId = null): array {
    $sheet = bs_incentive_sheet(db(), $month, $dept, today());
    if ($dept === null && !$userId && isset($sheet['owner'])) {    // the owner's sheet is what is paid: the file as the owner made it
        $out = array_map(function ($r) { return [$r['sl'], $r['name'], $r['remarks'], (float)$r['amount']]; }, $sheet['owner']['rows']);
        $out[] = ['', 'TOTAL', '', (float)$sheet['owner']['total']];
        return [['SL NO', 'Employee Name', 'Remarks', 'Incentives'], $out, $sheet['owner']['total']];
    }
    $out = [];
    foreach ($sheet['rows'] as $r) {
        if ($userId && (int)$r['user_id'] !== $userId) continue;
        $parts = [];
        foreach ($r['kpis'] as $k) $parts[] = $k['label'] . ': ' . ($k['text'] !== '' ? $k['text'] : '-') . ' = Rs ' . (int)$k['amount'] . ' of ' . (int)$k['max'];
        $out[] = [$r['name'], $r['scheme_label'], (int)$r['total'], (int)$r['max'], $r['pace_total'] === null ? '' : (int)$r['pace_total'], $r['state']['text'] ?? '', implode(' | ', $parts)];
    }
    $head = ['Name', 'Role', 'Earned Rs', 'Max Rs', 'At this pace Rs', 'Status', 'Parts (what, Rs earned of max)'];
    if (!empty($sheet['feed']) && empty($sheet['feed']['ok'])) $out[] = ['Note: ' . $sheet['feed']['error'], '', '', '', '', '', ''];
    return [$head, $out, $sheet['total']];
}

/* ---------------- CSV ---------------- */
function csv_string(array $head, array $rows): string {
    $f = fopen('php://temp', 'w+');
    fwrite($f, "\xEF\xBB\xBF");
    fputcsv($f, $head, ',', '"', '');
    foreach ($rows as $r) fputcsv($f, array_map(fn($v) => is_string($v) && preg_match('/^[=+\-@]/', $v) ? "'" . $v : $v, $r), ',', '"', '');
    rewind($f);
    return stream_get_contents($f);
}

function export_csv(array $ad, string $kind, array $in): never {
    $m = (string)($in['month'] ?? substr(today(), 0, 7));
    if (!preg_match('/^\d{4}-\d{2}$/', $m)) fail('Pick a month');
    $full = in_array($ad['role'], FULL_ROLES, true);
    switch ($kind) {
        case 'attendance':
            $from = (string)($in['from'] ?? $m . '-01'); $to = (string)($in['to'] ?? today());
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $to) || $to < $from || (strtotime($to) - strtotime($from)) > 92 * DAY_SECONDS) fail('Pick dates (max 3 months)');
            [$hd, $rows] = attendance_table($ad, $from, $to, ['user_id' => $in['user_id'] ?? null, 'dept' => $in['dept'] ?? null, 'status' => (string)($in['status'] ?? '')]);
            $name = "attendance-$from-to-$to"; break;
        case 'salary':
            if (!$full) fail('No access', 403);
            [$hd, $rows] = salary_table($ad, $m); $name = "salary-$m"; break;
        case 'fines':
            [$hd, $rows] = fines_table($ad, $m); $name = "fines-$m"; break;
        case 'incentives':
            $dept = $full ? null : bs_manager_dept($ad['role']);
            if (!$full && $dept === null) fail('No access', 403);
            $one = (int)($in['user_id'] ?? 0);
            [$hd, $rows] = incentive_table($m, $dept, $one ?: null); $name = "incentives-$m" . ($one && $rows ? '-' . preg_replace('/[^a-z0-9]+/', '-', strtolower($rows[0][0])) : ''); break;
        default: fail('Unknown file');
    }
    audit($ad['name'], 'export', $name);
    if (PHP_SAPI !== 'cli') { header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="' . $name . '.csv"'); header('Cache-Control: no-store'); }
    echo csv_string($hd, $rows);
    exit;
}

/* ---------------- salary slips (print page) ----------------
 * A month with the owner's salary sheet (Admin > Salary, lib/salsheet.php): the slips are the sheet's (what was paid), one for
 * each of its names; a staff member's own slip is the sheet's when the name is linked to them. Else the system's own slip. */
function salary_slips_html(array $ad, string $month, ?int $userId, ?int $row = null): never {
    if (!preg_match('/^\d{4}-\d{2}$/', $month)) fail('Pick a month');
    require_once __DIR__ . '/salsheet.php';
    $from = $month . '-01'; $to = date('Y-m-t', strtotime($from));
    $title = date('F Y', strtotime($from));
    $sheet = bs_sal_get(db(), $month);
    $bySheet = [];
    foreach ($sheet['rows'] ?? [] as $r) if ((int)($r['user_id'] ?? 0) > 0) $bySheet[(int)$r['user_id']] = $r;
    $o = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Salary slips ' . h($title) . '</title><style>'
        . 'body{font-family:Arial,sans-serif;margin:0;background:#eee;color:#111}.slip{background:#fff;max-width:640px;margin:16px auto;padding:20px;border-top:6px solid #fc0;page-break-after:always}'
        . 'h1{font-size:18px;margin:0}small{color:#666}table{width:100%;border-collapse:collapse;margin-top:12px;font-size:14px}td{padding:6px;border-bottom:1px solid #eee}td:last-child{text-align:right}'
        . '.net td{font-weight:bold;font-size:16px;border-top:2px solid #111}.bar{max-width:640px;margin:16px auto;text-align:right}button{background:#111;color:#fc0;border:0;padding:10px 16px;border-radius:8px;font-weight:bold}'
        . bs_sal_css()
        . '@media print{body{background:#fff}.bar{display:none}.slip{margin:0;max-width:none}}</style></head><body><div class="bar"><button onclick="print()">Print / Save PDF</button></div>';
    $n = 0;
    if ($sheet && $row !== null) {                       // one name of the sheet (Admin > Salary > Salary sheet > Slip)
        $r = $sheet['rows'][$row] ?? null;
        $uid = (int)($r['user_id'] ?? 0); $u = $uid > 0 ? user_row($uid) : null;
        if ($r && (!$u || admin_can_staff($ad, $u))) { $o .= bs_sal_slip_html($r, $u, $month); $n++; }
    } elseif ($sheet && !$userId) {
        foreach ($sheet['rows'] as $r) {
            $uid = (int)($r['user_id'] ?? 0); $u = $uid > 0 ? user_row($uid) : null;
            if ($u && !admin_can_staff($ad, $u)) continue;
            $o .= bs_sal_slip_html($r, $u, $month); $n++;
        }
    }
    foreach ($sheet && (!$userId || $row !== null) ? [] : my_staff($ad, true) as $u) {
        if ($userId && (int)$u['id'] !== $userId) continue;
        if (isset($bySheet[(int)$u['id']])) { $o .= bs_sal_slip_html($bySheet[(int)$u['id']], $u, $month); $n++; continue; }
        if ($u['status'] !== 'active' && !qv('SELECT id FROM attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ? LIMIT 1', [$u['id'], $from, $to])) continue;
        $s = salary_month($u, $month);
        if (!$s['salary_set']) continue;
        $line = fn($l, $v, $minus = false) => '<tr><td>' . h($l) . '</td><td>' . ($minus && $v > 0 ? '− ' : '') . rs($v) . '</td></tr>';
        $o .= '<div class="slip"><h1>Bike Surgeon · Salary slip</h1><small>' . h($title) . '</small>'
            . '<table><tr><td>Name</td><td>' . h($u['name']) . '</td></tr><tr><td>Department</td><td>' . h(dept_label($u['department'])) . '</td></tr>'
            . '<tr><td>Days present / late / absent / half / leave</td><td>' . $s['present'] . ' / ' . $s['late'] . ' / ' . $s['absent'] . ' / ' . $s['half_days'] . ' / ' . $s['leaves'] . '</td></tr>'
            . '<tr><td>Week off days worked</td><td>' . $s['week_off_worked'] . '</td></tr></table><table>'
            . $line('Monthly salary (26 days)', $s['base']) . $line('Absent cut (' . $s['eff_absent'] . ' days after ' . $s['sick_free'] . ' free)', $s['absent_cut'], true)
            . $line('Late fines', $s['late_fine'], true) . ($s['ret_fine'] ? $line('Return fines', $s['ret_fine'], true) : '') . $line('PF', $s['pf'], true) . $line('Week off worked pay', $s['week_off_pay']) . ($s['extra_pay'] ? $line('Extra pay', $s['extra_pay']) : '')
            . '<tr class="net"><td>Net pay</td><td>' . rs($s['net']) . '</td></tr></table></div>';
        $n++;
    }
    if (!$n) $o .= '<div class="slip"><h1>No salary slip</h1><small>' . h($title) . '</small><p>' . ($userId ? 'This staff member has no salary set and is not on this month\'s salary sheet.' : 'Nobody has a salary set this month, and no salary sheet is uploaded.') . '</p></div>';
    $o .= '</body></html>';
    if (PHP_SAPI !== 'cli') header('Content-Type: text/html; charset=utf-8');
    echo $o;
    exit;
}
