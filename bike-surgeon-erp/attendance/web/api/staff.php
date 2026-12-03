<?php
/** Staff app API. One endpoint, ?a=action. */
require __DIR__ . '/../lib/rules.php';
require __DIR__ . '/../lib/mark.php';
start_session('bs_staff');

$a = (string)arg('a', '');
if ($a !== 'photo') require_app_header();

function me(): array {
    $id = (int)($_SESSION['staff_id'] ?? 0);
    $u = $id ? user_row($id) : null;
    if (!$u || $u['status'] !== 'active') { $_SESSION = []; fail('Please login again', 401, ['login' => true]); }
    return $u;
}

/** One phone per staff: the phone must be the approved one. */
function check_device(array $u, string $dev): void {
    if (setting('one_phone') !== '1') return;
    if ($dev === '') fail('Phone not known. Please login again.', 401, ['login' => true]);
    $row = q1('SELECT * FROM devices WHERE user_id = ? AND device_id = ?', [$u['id'], $dev]);
    if (!$row || !(int)$row['approved']) fail('This phone is not approved for you. Your manager must approve it.', 403, ['device' => true]);
    update('devices', ['last_seen' => now_dt()], 'id = ?', [$row['id']]);
}

function month_counts(array $u, string $month): array {
    $from = $month . '-01'; $to = date('Y-m-t', strtotime($from));
    $rows = qall('SELECT * FROM attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ?', [$u['id'], $from, $to]);
    $ps = bs_period_summary($u, $from, $to, $rows, bs_weekoff_map(db(), [(int)$u['id']]), today());
    $days = [];
    foreach (array_reverse($ps['days']) as $dd) {
        if (in_array($dd['status'], ['upcoming', 'not_joined'], true)) continue;
        $r = $dd['record'];
        $days[] = ['date' => $dd['date'], 'status' => $dd['status'], 'label' => bs_status_label($dd['status']),
            'entry' => $r['entry_time'] ?? null, 'exit' => $r['exit_time'] ?? null, 'late' => (int)($r['minutes_late'] ?? 0) * (int)($r['is_late'] ?? 0)];
    }
    $s = $ps['summary'];
    return ['present' => $s['present'] + $s['half_days'] * 0.5 + $s['week_off_worked'], 'late' => $s['late'], 'absent' => $s['absent'],
        'week_off' => $s['week_off_days'], 'leave' => $s['leaves'], 'days' => $days];
}

switch ($a) {

case 'login': {
    $mobile = phone10(arg('mobile', ''));
    $pass = (string)arg('password', '');
    $dev = substr(preg_replace('/[^A-Za-z0-9-]/', '', (string)arg('device_id', '')), 0, 64);
    if (strlen($mobile) !== 10 || $pass === '') fail('Type your 10 digit mobile number and password.');
    $key = 'staff:' . $mobile;
    if (login_blocked($key)) fail('Too many wrong tries. Wait 15 minutes.', 429);
    $u = null;
    foreach (qall('SELECT * FROM users WHERE mobile LIKE ?', ['%' . $mobile]) as $r) if (phone10($r['mobile']) === $mobile) $u = $r;
    if (!$u || !pass_ok($pass, $u['password'])) { login_note($key, false); fail('Wrong mobile number or password.'); }
    if ($u['status'] !== 'active') fail('Your login is off. Ask the office.');
    pass_lock('users', (int)$u['id'], $pass, $u['password']);
    // no phone lock here: this link is only for leave, history and profile; attendance is marked on the shop screen
    login_note($key, true);
    if (PHP_SAPI !== 'cli') session_regenerate_id(true);
    $_SESSION['staff_id'] = (int)$u['id'];
    $_SESSION['device_id'] = $dev;
    ok(['name' => $u['name']]);
}

case 'logout':
    $_SESSION = [];
    if (PHP_SAPI !== 'cli') session_destroy();
    ok();

case 'me': {
    $u = me();
    $faces = (int)qv('SELECT COUNT(*) FROM face_samples WHERE user_id = ?', [$u['id']]);
    ok(['user' => ['id' => (int)$u['id'], 'name' => $u['name'], 'mobile' => $u['mobile'], 'department' => dept_label($u['department']),
            'manager' => ($m = manager_of($u)) ? $m['name'] : 'Owner', 'photo' => profile_photo_ids()[(int)$u['id']] ?? 0],
        'face_registered' => $faces > 0, 'face_open' => !empty($u['face_open_until']) && $u['face_open_until'] > now_dt(),
        'today' => today_view($u), 'month' => month_counts($u, substr(today(), 0, 7)),
        'checks' => ['blink' => setting('blink_check') === '1', 'threshold' => (float)setting('face_threshold')],
        'office' => ['lat' => (float)setting('office_latitude'), 'lon' => (float)setting('office_longitude'), 'radius' => (int)setting('office_radius')]]);
}

case 'photo': {
    $u = me();
    send_profile_photo((int)$u['id']);
}

case 'history': {
    $u = me();
    $m = (string)arg('month', substr(today(), 0, 7));
    if (!preg_match('/^\d{4}-\d{2}$/', $m)) fail('Bad month');
    ok(['month' => $m] + month_counts($u, $m));
}

case 'mark':
    fail('Mark attendance on the shop screen.', 403);

case 'request': {
    $u = me();
    $type = (string)arg('type', '');
    $reason = mb_substr((string)arg('reason', ''), 0, 500);
    if ($reason === '') fail('Write the reason.');
    $row = ['user_id' => $u['id'], 'type' => $type, 'reason' => $reason, 'status' => 'pending', 'created_at' => now_dt()];
    $isDate = fn($d) => is_string($d) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $d);
    $isTime = fn($t) => is_string($t) && preg_match('/^\d{2}:\d{2}$/', $t);
    if ($type === 'leave') {
        $f = arg('date_from'); $t = arg('date_to') ?: $f;
        if (!$isDate($f) || !$isDate($t) || $t < $f) fail('Choose the leave dates.');
        if ((strtotime($t) - strtotime($f)) / DAY_SECONDS > 30) fail('Max 31 days in one request.');
        if ($f < date('Y-m-d', now_ts() - 7 * DAY_SECONDS)) fail('Leave can be asked max 7 days back.');
        $row += ['date_from' => $f, 'date_to' => $t];
    } elseif ($type === 'early_exit') {
        $f = arg('date_from') ?: today(); $tm = arg('time');
        if (!$isDate($f) || !$isTime($tm)) fail('Choose the date and time you want to leave.');
        $row += ['date_from' => $f, 'date_to' => $f, 'time_value' => $tm . ':00'];
    } elseif ($type === 'missed_punch') {
        $f = arg('date_from'); $tm = arg('time'); $p = arg('punch');
        if (!$isDate($f) || !$isTime($tm) || !in_array($p, ['entry', 'exit'], true)) fail('Choose the day, entry or exit, and the time.');
        if ($f > today() || $f < date('Y-m-d', now_ts() - 7 * DAY_SECONDS)) fail('Missed punch: only for the last 7 days.');
        $row += ['date_from' => $f, 'date_to' => $f, 'time_value' => $tm . ':00', 'punch' => $p];
    } else fail('Unknown request');
    $dup = qv("SELECT id FROM requests WHERE user_id = ? AND type = ? AND date_from = ? AND status = 'pending'", [$u['id'], $type, $row['date_from']]);
    if ($dup) fail('You already sent this request. Wait for your manager.');
    insert('requests', $row);
    $m = manager_of($u);
    ok(['message' => 'Sent to ' . ($m ? $m['name'] : 'the owner') . '.']);
}

case 'requests': {
    $u = me();
    $rows = qall('SELECT id, type, date_from, date_to, time_value, punch, reason, status, decided_by, decision_note, created_at FROM requests WHERE user_id = ? ORDER BY id DESC LIMIT 30', [$u['id']]);
    ok(['rows' => $rows]);
}

case 'cancel_request': {
    $u = me();
    $id = (int)arg('id');
    $r = q1("SELECT * FROM requests WHERE id = ? AND user_id = ? AND status = 'pending'", [$id, $u['id']]);
    if (!$r) fail('Not found');
    update('requests', ['status' => 'cancelled', 'decided_at' => now_dt(), 'decided_by' => $u['name']], 'id = ?', [$id]);
    ok();
}

case 'face_register':
    fail('Register the face on the shop screen.', 403);

default:
    fail('Unknown action', 404);
}
