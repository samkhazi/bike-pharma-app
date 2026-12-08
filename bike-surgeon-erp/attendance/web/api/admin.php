<?php
/** Admin panel API. One endpoint, ?a=action. Owner / admin / HR see everything; a manager sees only their team and never money. */
require __DIR__ . '/../lib/rules.php';
require __DIR__ . '/../lib/incentives.php';
require __DIR__ . '/../lib/mail.php';
require __DIR__ . '/../lib/board.php';
require __DIR__ . '/../lib/org.php';
start_session('bs_admin');

$a = (string)arg('a', '');
$isExport = in_array($a, ['export', 'slip', 'photo', 'incentive_pdf'], true);
if (!$isExport) require_app_header();

function admin(): array {
    $g = gate_admin();
    if ($g) return $g;
    $id = (int)($_SESSION['admin_id'] ?? 0);
    $ad = $id ? q1('SELECT * FROM admin_users WHERE id = ? AND is_active = 1', [$id]) : null;
    if (!$ad) { $_SESSION = []; fail('Please login again', 401, ['login' => true]); }
    return $ad;
}
/** Sam 8 Dec 9:37 PM IST: the attendance inside panel.bikesurgeon.online (its menu Attendance, for the owners and the managers
 *  he named). The front door there says who is signed in (x-bs-gate-user), trusted only with the key the two of them share
 *  (via_front_door): that person is signed in here with no second password. Their attendance login with the same mobile
 *  (else the same email) is used. Without one, a login is made once: an owner login for an owner, else a manager login with
 *  the role the front door names (no password of its own; the owner changes it on Admins). Once per manager login, the staff
 *  of the departments the front door names who have no manager yet get this manager (Sultan: mechanics, service advisors,
 *  washing; Ganesh: Bike Pharma; Mehek: The Moto Lab); the owner changes anyone's manager on Staff > Edit. When an owner
 *  opens it, the managers the front door names get their login and their team at once (the owner sees them there first). */
function gate_login(array $g, bool $owner): ?array {
    $p = phone10($g['p'] ?? ''); $mail = mb_substr(strtolower(trim((string)($g['e'] ?? ''))), 0, 100);
    $name = mb_substr(trim((string)($g['n'] ?? '')), 0, 100);
    $role = (string)($g['r'] ?? ''); $depts = array_values(array_filter((array)($g['d'] ?? []), fn($d) => is_string($d) && isset(DEPT_LABELS[$d])));
    if (strlen($p) !== 10 && $mail === '') return null;
    $ad = null;
    $rows = qall('SELECT * FROM admin_users WHERE is_active = 1 ORDER BY id');
    foreach ($rows as $r) if (strlen($p) === 10 && phone10($r['phone']) === $p) { $ad = $r; break; }
    if (!$ad && $mail !== '') foreach ($rows as $r) if (strcasecmp((string)$r['email'], $mail) === 0) { $ad = $r; break; }
    if (!$ad) {
        if ($owner) $role = 'owner';
        elseif (!isset(ROLE_LABELS[$role]) || in_array($role, FULL_ROLES, true)) $role = 'operations_manager';
        if ($name === '') $name = $owner ? 'Owner' : 'Manager';
        $email = ($mail !== '' && strpos($mail, '@') && !qv('SELECT id FROM admin_users WHERE email = ?', [$mail])) ? $mail : 'panel-' . ($p !== '' ? $p : substr(sha1($mail), 0, 10)) . '@panel.local';
        $id = insert('admin_users', ['name' => $name, 'email' => $email, 'phone' => $p, 'password' => '!', 'role' => $role, 'is_active' => 1, 'created_at' => now_dt()]);
        audit($name, 'admin login made by the panel', ROLE_LABELS[$role] ?? $role);
        $ad = q1('SELECT * FROM admin_users WHERE id = ?', [$id]);
        if (!$ad) return null;
    }
    if (!$owner && $depts && !in_array($ad['role'], FULL_ROLES, true) && setting('team_panel_' . (int)$ad['id']) !== 'done') {
        $n = 0; $ap = phone10($ad['phone'] ?? '');
        foreach (qall("SELECT id, mobile, department FROM users WHERE status = 'active' AND manager_admin_id IS NULL") as $u) {
            if (!in_array((string)$u['department'], $depts, true) || (strlen($ap) === 10 && phone10($u['mobile']) === $ap)) continue;
            update('users', ['manager_admin_id' => (int)$ad['id']], 'id = ?', [(int)$u['id']]); $n++;
        }
        setting_save('team_panel_' . (int)$ad['id'], 'done');
        audit($ad['name'], 'team from the panel', "$n staff of " . implode(', ', array_map('dept_label', $depts)));
    }
    return $ad;
}
function gate_admin(): ?array {
    static $done = false, $ad = null;
    if ($done) return $ad;
    $done = true;
    if (!via_front_door()) return null;
    $raw = (string)($_SERVER['HTTP_X_BS_GATE_USER'] ?? '');
    $g = ($raw !== '' && strlen($raw) <= 8000) ? json_decode((string)base64_decode($raw, true), true) : null;
    $ad = is_array($g) ? gate_login($g, !empty($g['o'])) : null;
    // a sign-in made by the panel ends as soon as the panel no longer names an allowed person (signed out there, or another
    // login on the same phone): never someone else's attendance on a shared phone
    if (!$ad) { if (!empty($_SESSION['gate'])) $_SESSION = []; return null; }
    if (!empty($g['o']) && is_array($g['m'] ?? null)) {
        $mh = sha1(json_encode($g['m']));
        if (($_SESSION['gate_m'] ?? '') !== $mh) { foreach (array_slice($g['m'], 0, 10) as $m) if (is_array($m)) gate_login($m, false); $_SESSION['gate_m'] = $mh; }
    }
    if ((int)($_SESSION['admin_id'] ?? 0) !== (int)$ad['id']) { if (PHP_SAPI !== 'cli') session_regenerate_id(true); $_SESSION['admin_id'] = (int)$ad['id']; }
    $_SESSION['gate'] = 1;
    return $ad;
}
function full(array $ad): bool { return in_array($ad['role'], FULL_ROLES, true); }
function boss(array $ad): bool { return in_array($ad['role'], ['owner', 'admin'], true); }
function need_full(array $ad): void { if (!full($ad)) fail('Only owner, admin or HR can do this.', 403); }
function need_boss(array $ad): void { if (!boss($ad)) fail('Only owner or admin can do this.', 403); }
function who(array $ad): string { return $ad['name'] . ' (' . (ROLE_LABELS[$ad['role']] ?? $ad['role']) . ')'; }
function valid_date($d): bool { return is_string($d) && (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) && strtotime($d); }
function valid_month($m): bool { return is_string($m) && (bool)preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $m); }
function valid_time($t): bool { return is_string($t) && (bool)preg_match('/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/', $t); }

function alerts(array $ad): array {
    $out = [];
    $staffIds = array_map(fn($u) => (int)$u['id'], my_staff($ad));
    if (!$staffIds) return $out;
    $in = in_list($staffIds);
    $since = date('Y-m-d', now_ts() - 7 * DAY_SECONDS);
    $n = (int)qv("SELECT COUNT(*) FROM attendance WHERE needs_check = 1 AND attendance_date >= ? AND user_id IN ($in)", array_merge([$since], $staffIds));
    if ($n) $out[] = ['kind' => 'check', 'text' => "$n entries in the last 7 days need your check (far from shop, weak GPS or offline)", 'go' => 'attendance'];
    $y = date('Y-m-d', now_ts() - DAY_SECONDS);
    $n = (int)qv("SELECT COUNT(*) FROM attendance WHERE attendance_date BETWEEN ? AND ? AND entry_time IS NOT NULL AND exit_time IS NULL AND user_id IN ($in)", array_merge([$since, $y], $staffIds));
    if ($n) $out[] = ['kind' => 'exit', 'text' => "$n days in the last 7 days have entry but no exit", 'go' => 'attendance'];
    $n = (int)qv("SELECT COUNT(*) FROM requests WHERE status = 'pending' AND user_id IN ($in)", $staffIds);
    if ($n) $out[] = ['kind' => 'req', 'text' => "$n requests waiting", 'go' => 'requests'];
    if (full($ad)) {
        $noSal = []; $noShift = []; $noFace = [];
        foreach (my_staff($ad) as $u) {
            if (!salary_of((int)$u['id'], today())) $noSal[] = $u['name'];
            if (!user_shift($u)['set']) $noShift[] = $u['name'];
            if (!qv('SELECT id FROM face_samples WHERE user_id = ?', [$u['id']])) $noFace[] = $u['name'];
        }
        if ($noSal) $out[] = ['kind' => 'setup', 'text' => 'No salary set: ' . implode(', ', array_slice($noSal, 0, 6)) . (count($noSal) > 6 ? ' +' . (count($noSal) - 6) : ''), 'go' => 'staff'];
        if ($noShift) $out[] = ['kind' => 'setup', 'text' => 'No shift set: ' . implode(', ', $noShift), 'go' => 'staff'];
        if ($noFace) $out[] = ['kind' => 'setup', 'text' => 'Face not registered: ' . implode(', ', $noFace), 'go' => 'staff'];
    }
    $n = (int)qv("SELECT COUNT(*) FROM security_events WHERE reviewed = 0 AND at >= ? AND user_id IN ($in)", array_merge([$since . ' 00:00:00'], $staffIds));
    if ($n) $out[] = ['kind' => 'gps', 'text' => "$n blocked or doubtful tries in the last 7 days", 'go' => 'security'];
    return $out;
}

/** Change one attendance day with a reason (kept in history). */
function set_day(array $ad, array $u, string $date, array $new, string $reason, bool $byHand = true): int {
    $row = q1('SELECT * FROM attendance WHERE user_id = ? AND attendance_date = ?', [$u['id'], $date]);
    $old = $row ? array_intersect_key($row, array_flip(['entry_time', 'exit_time', 'lunch_out_time', 'lunch_in_time', 'status', 'is_late', 'minutes_late', 'fine_percentage'])) : null;
    $data = $new;
    $flags = array_filter(explode(',', (string)($row['flags'] ?? '')));
    $flags[] = 'edited';
    $data['flags'] = implode(',', array_unique($flags));
    $data['marked_by_admin_id'] = (int)$ad['id'];
    if (array_key_exists('entry_time', $new) || array_key_exists('status', $new)) {
        $status = $new['status'] ?? $row['status'] ?? 'present';
        $entry = array_key_exists('entry_time', $new) ? $new['entry_time'] : ($row['entry_time'] ?? null);
        if (in_array($status, ['present', 'half_day'], true) && $entry) {
            $weekOff = bs_is_weekoff(bs_weekoff_map(db(), [(int)$u['id']]), (int)$u['id'], $date);
            $rule = entry_rule(user_shift($u), hm($entry), late_count_before((int)$u['id'], $date), $weekOff);
            if (!isset($new['status'])) $data['status'] = $rule['status'];
            $data += ['is_late' => $rule['is_late'], 'minutes_late' => $rule['minutes_late'], 'fine_type' => $rule['fine_type'], 'fine_percentage' => $rule['fine_pct'],
                'fine_reason' => $rule['is_late'] ? $rule['text'] : null, 'late_count_this_month' => $rule['late_no']];
        } else {
            $data += ['is_late' => 0, 'minutes_late' => 0, 'fine_type' => 'none', 'fine_percentage' => 0, 'fine_amount' => 0, 'fine_reason' => null];
            if ($status === 'absent' || $status === 'leave') $data += ['entry_time' => null, 'exit_time' => null, 'lunch_out_time' => null, 'lunch_in_time' => null];
        }
    }
    $entryT = $data['entry_time'] ?? $row['entry_time'] ?? null;
    $exitT = array_key_exists('exit_time', $data) ? $data['exit_time'] : ($row['exit_time'] ?? null);
    if ($entryT && $exitT) $data['total_hours'] = round(max(0, hm($exitT) - hm($entryT) - (int)($row['lunch_duration'] ?? 0)) / 60, 2);
    if (array_key_exists('needs_check', $new) === false && $row) $data['needs_check'] = 0;
    if ($row) { update('attendance', $data, 'id = ?', [$row['id']]); $id = (int)$row['id']; }
    else $id = insert('attendance', ['user_id' => $u['id'], 'attendance_date' => $date, 'leave_reason' => ($data['status'] ?? '') === 'leave' ? $reason : null] + $data);
    insert('attendance_changes', ['attendance_id' => $id, 'changed_by' => who($ad), 'changed_at' => now_dt(), 'old_value' => $old ? json_encode($old) : null,
        'new_value' => json_encode($new), 'reason' => mb_substr($reason, 0, 255)]);
    return $id;
}

switch ($a) {

/* ---------- login ---------- */
case 'login': {
    $id = trim((string)arg('login', ''));
    $pass = (string)arg('password', '');
    if ($id === '' || $pass === '') fail('Type mobile/email and password.');
    $key = 'admin:' . strtolower($id);
    if (login_blocked($key)) fail('Too many wrong tries. Wait 15 minutes.', 429);
    $ad = null;
    $p = phone10($id);
    foreach (qall('SELECT * FROM admin_users WHERE is_active = 1') as $r) {
        if (strcasecmp($r['email'], $id) === 0 || (strlen($p) === 10 && phone10($r['phone']) === $p)) { $ad = $r; break; }
    }
    if (!$ad || !pass_ok($pass, $ad['password'])) { login_note($key, false); audit($id, 'admin login failed', client_ip()); fail('Wrong login or password.'); }
    login_note($key, true);
    pass_text('admin_users', (int)$ad['id'], $pass, $ad['password']);
    if (PHP_SAPI !== 'cli') session_regenerate_id(true);
    $_SESSION['admin_id'] = (int)$ad['id'];
    unset($_SESSION['gate']);
    audit(who($ad), 'admin login', client_ip());
    ok(['name' => $ad['name']]);
}

case 'logout':
    $_SESSION = []; if (PHP_SAPI !== 'cli') session_destroy(); ok();

case 'me': {
    $ad = admin();
    ok(['admin' => ['id' => (int)$ad['id'], 'name' => $ad['name'], 'role' => $ad['role'], 'role_label' => ROLE_LABELS[$ad['role']] ?? $ad['role'],
        'full' => full($ad), 'boss' => boss($ad), 'owner' => $ad['role'] === 'owner', 'money' => admin_sees_money($ad), 'mgr_dept' => bs_manager_dept($ad['role']),
        'gate' => gate_admin() !== null],
        'today' => today(), 'depts' => DEPT_LABELS, 'roles' => ROLE_LABELS]);
}

/* ---------- today ---------- */
case 'today': {
    $ad = admin();
    $d = (string)arg('date', today());
    if (!valid_date($d)) fail('Bad date');
    // Atlas Today (Sam 3 Dec): the day before for "+2 than yesterday", and what the waiting requests are
    $prev = day_board($ad, date('Y-m-d', strtotime($d . ' -1 day')))['counts'];
    $kinds = [];
    foreach (qall("SELECT type, COUNT(*) AS n FROM requests WHERE status = 'pending' GROUP BY type") as $k) $kinds[(string)$k['type']] = (int)$k['n'];
    ok(day_board($ad, $d) + ['alerts' => alerts($ad), 'waiting' => array_sum($kinds), 'waiting_kinds' => $kinds, 'prev' => $prev]);
}

/* ---------- staff ---------- */
case 'staff': {
    $ad = admin();
    $money = admin_sees_money($ad);
    $out = [];
    $map = bs_weekoff_map(db());
    $ph = profile_photo_ids();
    $rowLogin = array_flip(org_login_rows());      // staff id => that person's own login
    foreach (my_staff($ad, (bool)arg('all')) as $u) {
        $uid = (int)$u['id'];
        $ro = staff_role_of($uid);
        $sh = user_shift($u);
        $hasWo = isset($map[$uid]);
        $sal = $money ? salary_of($uid, today()) : null;
        $m = manager_of($u);
        $dev = q1('SELECT device_name, last_seen FROM devices WHERE user_id = ? AND approved = 1 ORDER BY id DESC LIMIT 1', [$uid]);
        $out[] = ['id' => $uid, 'name' => $u['name'], 'mobile' => $u['mobile'], 'email' => $u['email'] ?? '', 'department' => $u['department'], 'dept_label' => dept_label($u['department']),
            'status' => $u['status'], 'shift_id' => $u['shift_id'] ? (int)$u['shift_id'] : null, 'shift' => $sh['set'] ? time12($sh['start']) . '–' . time12($sh['end']) : null,
            'week_off' => $hasWo ? BS_DAY_NAMES[bs_weekoff_day($map, $uid, max(today(), BS_WEEKOFF_START))] : null,
            'week_off_day' => $hasWo ? bs_weekoff_day($map, $uid, max(today(), BS_WEEKOFF_START)) : null,
            'salary' => $sal ? (float)$sal['monthly_salary'] : null, 'pf_applicable' => (int)$u['pf_applicable'], 'pf_amount' => (float)$u['pf_amount'],
            'manager' => $m ? $m['name'] : 'Owner', 'manager_admin_id' => $u['manager_admin_id'] ? (int)$u['manager_admin_id'] : null,
            'face' => (int)qv('SELECT COUNT(*) FROM face_samples WHERE user_id = ?', [$uid]), 'photo' => $ph[$uid] ?? 0, 'face_open' => !empty($u['face_open_until']) && $u['face_open_until'] > now_dt(),
            'phone' => $dev['device_name'] ?? null, 'incentive_scheme' => $u['incentive_scheme'] ?? null, 'billing_ref' => $u['billing_ref'] ?? null,
            'sick_free' => $sal ? (int)$sal['sick_leave_free'] : 2,
            'job_role' => $ro['job_role'], 'reports_to' => $ro['reports_to'], 'extra_roles' => $ro['extra_roles'], 'login' => $rowLogin[$uid] ?? null];
    }
    $shifts = qall('SELECT id, name, start_time, end_time, lunch_minutes, is_active FROM shifts ORDER BY start_time');
    $admins = qall('SELECT id, name, role FROM admin_users WHERE is_active = 1 ORDER BY name');
    ok(['rows' => $out, 'shifts' => $shifts, 'admins' => $admins, 'money' => $money, 'org_roles' => org_roles()]);
}

case 'staff_save': {
    $ad = admin(); need_full($ad);
    $id = (int)arg('id', 0);
    $name = trim((string)arg('name', ''));
    $mobile = phone10(arg('mobile', ''));
    $dept = (string)arg('department', 'general');
    if ($name === '' || strlen($mobile) !== 10) fail('Name and 10 digit mobile are needed.');
    $dup = qv('SELECT id FROM users WHERE mobile LIKE ? AND id <> ?', ['%' . $mobile, $id]);
    if ($dup) fail('This mobile number is already used by another staff.');
    $shiftId = arg('shift_id') ? (int)arg('shift_id') : null;
    if ($shiftId && !qv('SELECT id FROM shifts WHERE id = ?', [$shiftId])) fail('Pick a shift.');
    $row = ['name' => mb_substr($name, 0, 100), 'mobile' => $mobile, 'department' => mb_substr($dept, 0, 50), 'shift_id' => $shiftId,
        'pf_applicable' => arg('pf_applicable', 1) ? 1 : 0, 'pf_amount' => (float)arg('pf_amount', 200),
        'manager_admin_id' => arg('manager_admin_id') ? (int)arg('manager_admin_id') : null, 'email' => mb_substr((string)arg('email', ''), 0, 120) ?: null];
    if (boss($ad)) {
        $sc = (string)arg('incentive_scheme', '');
        if ($sc !== '' && $sc !== 'none' && !isset(bs_incentive_schemes()[$sc])) fail('Wrong incentive type');
        $row['incentive_scheme'] = $sc === '' ? null : $sc;
        $ref = (string)arg('billing_ref', '');
        if ($ref !== '' && !preg_match('/^((mechanic|adviser):\d+|none)$/', $ref)) fail('Wrong billing link');
        $row['billing_ref'] = $ref === '' ? null : $ref;
    }
    $orgSet = arg('job_role') !== null || arg('reports_to') !== null || arg('extra_roles') !== null;
    if ($orgSet) {
        $jobRole = org_clean_role(arg('job_role', ''));
        $reportsTo = org_check_to($id, arg('reports_to', ''));
        $extraRoles = org_clean_extra(arg('extra_roles', []), $jobRole);
    }
    if ($id) {
        $u = staff_or_fail($ad, $id);
        if (arg('status') && in_array(arg('status'), ['active', 'inactive'], true)) $row['status'] = arg('status');
        update('users', $row, 'id = ?', [$id]);
    } else {
        $pass = (string)arg('password', '');
        if (strlen($pass) < 6) fail('Give a password of at least 6 letters for the new staff.');
        $id = insert('users', $row + ['password' => $pass, 'role' => 'staff', 'status' => 'active', 'created_at' => now_dt(),
            'face_registered' => 0, 'face_open_until' => date('Y-m-d H:i:s', now_ts() + 3 * DAY_SECONDS)]);
    }
    if ($orgSet) staff_role_save($id, $jobRole, $reportsTo, $extraRoles, who($ad));
    // week off (from today, or from the given date)
    $wd = arg('week_off_day');
    if ($wd !== null && $wd !== '') {
        $wd = (int)$wd; if ($wd < 1 || $wd > 7) fail('Pick a week off day.');
        $from = (string)arg('week_off_from', max(today(), BS_WEEKOFF_START));
        if (!valid_date($from) || $from < BS_WEEKOFF_START) fail('Week off can start from ' . BS_WEEKOFF_START . '.');
        $map = bs_weekoff_map(db(), [$id]);
        $cur = isset($map[$id]) ? bs_weekoff_day($map, $id, $from) : null;
        if ($cur !== $wd) {
            $ex = qv('SELECT id FROM staff_week_off WHERE user_id = ? AND effective_from = ?', [$id, $from]);
            if ($ex) update('staff_week_off', ['weekday' => $wd, 'set_by' => who($ad)], 'id = ?', [$ex]);
            else insert('staff_week_off', ['user_id' => $id, 'weekday' => $wd, 'effective_from' => $from, 'set_by' => who($ad), 'created_at' => now_dt()]);
        }
    }
    // salary (from the 1st of this month)
    $sal = arg('salary');
    if ($sal !== null && $sal !== '') {
        if (!is_numeric($sal) || (float)$sal < 0) fail('Salary must be a number.');
        $from = substr(today(), 0, 8) . '01';
        $cur = salary_of($id, today());
        $sick = (int)arg('sick_free', $cur['sick_leave_free'] ?? 2);
        if (!$cur || (float)$cur['monthly_salary'] !== (float)$sal || (int)$cur['sick_leave_free'] !== $sick) {
            $ex = qv('SELECT id FROM salary_settings WHERE user_id = ? AND effective_from = ?', [$id, $from]);
            $data = ['monthly_salary' => (float)$sal, 'working_days_per_month' => BS_WORK_DAYS, 'sick_leave_free' => $sick];
            if ($ex) update('salary_settings', $data, 'id = ?', [$ex]);
            else insert('salary_settings', ['user_id' => $id, 'effective_from' => $from, 'created_at' => now_dt(), 'pf_deduction' => 0, 'extra_work_days' => 0, 'extra_work_pay' => 0, 'sick_leave_used' => 0] + $data);
        }
    }
    audit(who($ad), 'staff saved', $name . ' #' . $id);
    ok(['id' => $id, 'message' => 'Saved']);
}

case 'staff_password': {
    $ad = admin();
    $u = staff_or_fail($ad, (int)arg('id'));
    $p = (string)arg('password', '');
    if (strlen($p) < 6) fail('At least 6 letters.');
    update('users', ['password' => $p], 'id = ?', [$u['id']]);   // readable text (Sam 3 Dec, see pass_ok)
    audit(who($ad), 'staff password reset', $u['name']);
    ok(['message' => 'Password changed. Tell ' . $u['name'] . ' the new password.']);
}

case 'face_open': {
    $ad = admin();
    $u = staff_or_fail($ad, (int)arg('id'), true);
    update('users', ['face_open_until' => date('Y-m-d H:i:s', now_ts() + DAY_SECONDS)], 'id = ?', [$u['id']]);
    audit(who($ad), 'face registration opened', $u['name']);
    ok(['message' => $u['name'] . ' can register the face in the next 24 hours, on their own phone.']);
}

case 'device_reset': {
    $ad = admin();
    $u = staff_or_fail($ad, (int)arg('id'), true);
    q('DELETE FROM devices WHERE user_id = ?', [$u['id']]);
    audit(who($ad), 'phone reset', $u['name']);
    ok(['message' => 'Phone removed. The next phone ' . $u['name'] . ' logs in with becomes the approved one.']);
}

/* ---------- shifts + week off ---------- */
case 'shifts': {
    $ad = admin();
    $staff = my_staff($ad);
    $map = bs_weekoff_map(db(), array_map(fn($u) => (int)$u['id'], $staff));
    $per = array_fill(1, 7, []); $who = array_fill(1, 7, []); $notSet = []; $list = [];
    $d = max(today(), BS_WEEKOFF_START);
    foreach ($staff as $u) {
        $id = (int)$u['id'];
        // Sam 8 Dec 10:37 PM IST: each staff's week off with an Edit (the managers their own staff, the owner everyone): the day
        // now and since when, and a change already set for a later date (rows are newest first)
        $cur = null; $next = null;
        foreach ($map[$id] ?? [] as $row) { if ($row[0] <= $d) { $cur = $row; break; } $next = $row; }
        $list[] = ['id' => $id, 'name' => $u['name'], 'department' => dept_label($u['department']), 'day' => $cur ? (int)$cur[1] : 7, 'from' => $cur ? $cur[0] : null,
            'next_day' => $next ? (int)$next[1] : null, 'next_from' => $next ? $next[0] : null, 'set' => isset($map[$id])];
        if (!isset($map[$id])) { $notSet[] = ['id' => $id, 'name' => $u['name'], 'department' => dept_label($u['department'])]; continue; }
        $wd = bs_weekoff_day($map, $id, $d);
        $per[$wd][] = $u['name']; $who[$wd][] = ['id' => $id, 'name' => $u['name']];
    }
    $count = [];
    foreach (qall('SELECT shift_id, COUNT(*) n FROM users WHERE status = ? GROUP BY shift_id', ['active']) as $r) $count[(int)$r['shift_id']] = (int)$r['n'];
    $shifts = array_map(fn($s) => $s + ['staff' => $count[(int)$s['id']] ?? 0], qall('SELECT * FROM shifts ORDER BY start_time'));
    ok(['days' => array_map(fn($i) => ['day' => BS_DAY_NAMES[$i], 'n' => $i, 'names' => $per[$i], 'people' => $who[$i]], range(1, 7)), 'not_set' => $notSet, 'staff' => $list,
        'today' => $d, 'shifts' => $shifts]);
}

case 'shift_save': {
    $ad = admin(); need_full($ad);
    $id = (int)arg('id', 0);
    $s = (string)arg('start_time'); $e = (string)arg('end_time');
    if (!valid_time($s) || !valid_time($e)) fail('Give start and end time.');
    $row = ['name' => mb_substr(trim((string)arg('name', '')) ?: time12($s) . ' - ' . time12($e), 0, 60), 'start_time' => substr($s, 0, 5) . ':00', 'end_time' => substr($e, 0, 5) . ':00',
        'lunch_minutes' => max(0, (int)arg('lunch_minutes', 45)), 'is_active' => 1];
    if ($id) update('shifts', $row, 'id = ?', [$id]); else $id = insert('shifts', $row);
    audit(who($ad), 'shift saved', json_encode($row));
    ok(['id' => $id]);
}

case 'week_off_set': {
    $ad = admin();
    $u = staff_or_fail($ad, (int)arg('id'), true);
    $wd = (int)arg('week_off_day');
    if ($wd < 1 || $wd > 7) fail('Pick a day.');
    $from = (string)arg('from', max(today(), BS_WEEKOFF_START));
    if (!valid_date($from) || $from < BS_WEEKOFF_START) fail('Pick a date from ' . BS_WEEKOFF_START . '.');
    $ex = qv('SELECT id FROM staff_week_off WHERE user_id = ? AND effective_from = ?', [$u['id'], $from]);
    if ($ex) update('staff_week_off', ['weekday' => $wd, 'set_by' => who($ad)], 'id = ?', [$ex]);
    else insert('staff_week_off', ['user_id' => $u['id'], 'weekday' => $wd, 'effective_from' => $from, 'set_by' => who($ad), 'created_at' => now_dt()]);
    audit(who($ad), 'week off', $u['name'] . ' ' . BS_DAY_NAMES[$wd] . ' from ' . $from);
    ok(['message' => $u['name'] . ': ' . BS_DAY_NAMES[$wd] . ' off from ' . date('j M', strtotime($from))]);
}

/* ---------- requests ---------- */
case 'requests': {
    $ad = admin();
    $status = (string)arg('status', 'pending');
    $ids = array_map(fn($u) => (int)$u['id'], my_staff($ad, true));
    if (!$ids) ok(['rows' => []]);
    $p = $ids; $w = '';
    if ($status !== 'all') { $w = ' AND r.status = ?'; $p[] = $status; }
    $rows = qall('SELECT r.*, u.name, u.department, u.mobile FROM requests r JOIN users u ON u.id = r.user_id WHERE r.user_id IN (' . in_list($ids) . ")$w ORDER BY r.id DESC LIMIT 200", $p);
    foreach ($rows as &$r) {
        $u = user_row((int)$r['user_id']);
        $m = manager_of($u);
        $r['manager'] = $m ? $m['name'] : 'Owner';
        $r['can_decide'] = $r['status'] === 'pending' && admin_can_staff($ad, $u, true);
        $r['dept_label'] = dept_label($r['department']);
    }
    unset($r);
    ok(['rows' => $rows]);
}

case 'request_decide': {
    $ad = admin();
    $r = q1('SELECT * FROM requests WHERE id = ?', [(int)arg('id')]);
    if (!$r || $r['status'] !== 'pending') fail('Request not found or already decided.');
    $u = staff_or_fail($ad, (int)$r['user_id'], true);
    $yes = arg('decision') === 'approve';
    $note = mb_substr((string)arg('note', ''), 0, 255);
    db()->beginTransaction();
    if ($yes) {
        if ($r['type'] === 'leave') {
            $map = bs_weekoff_map(db(), [(int)$u['id']]);
            for ($t = strtotime($r['date_from']); $t <= strtotime($r['date_to']); $t += DAY_SECONDS) {
                $d = date('Y-m-d', $t);
                if (bs_is_weekoff($map, (int)$u['id'], $d)) continue;
                $row = q1('SELECT * FROM attendance WHERE user_id = ? AND attendance_date = ?', [$u['id'], $d]);
                if ($row && $row['entry_time']) continue; // came to work that day
                set_day($ad, $u, $d, ['status' => 'leave', 'leave_reason' => $r['reason']], 'Leave approved: ' . $r['reason']);
            }
        } elseif ($r['type'] === 'early_exit') {
            $row = q1('SELECT id FROM attendance WHERE user_id = ? AND attendance_date = ?', [$u['id'], $r['date_from']]);
            if ($row) update('attendance', ['early_exit_ok' => $r['time_value']], 'id = ?', [$row['id']]);
        } elseif ($r['type'] === 'missed_punch') {
            $t = arg('time') && valid_time((string)arg('time')) ? substr((string)arg('time'), 0, 5) . ':00' : $r['time_value'];
            set_day($ad, $u, $r['date_from'], [$r['punch'] === 'entry' ? 'entry_time' : 'exit_time' => $t], 'Missed ' . $r['punch'] . ' approved: ' . $r['reason']);
        } elseif ($r['type'] === 'new_phone') {
            q('UPDATE devices SET approved = 0 WHERE user_id = ?', [$u['id']]);
            q('UPDATE devices SET approved = 1 WHERE user_id = ? AND device_id = ?', [$u['id'], $r['ref']]);
        }
    }
    update('requests', ['status' => $yes ? 'approved' : 'rejected', 'decided_by' => who($ad), 'decided_at' => now_dt(), 'decision_note' => $note ?: null], 'id = ?', [$r['id']]);
    db()->commit();
    audit(who($ad), 'request ' . ($yes ? 'approved' : 'rejected'), $r['type'] . ' #' . $r['id'] . ' ' . $u['name']);
    ok(['message' => ($yes ? 'Approved' : 'Rejected') . ': ' . $u['name']]);
}

/* ---------- attendance ---------- */
case 'attendance': {
    $ad = admin();
    $from = (string)arg('from', substr(today(), 0, 8) . '01'); $to = (string)arg('to', today());
    if (!valid_date($from) || !valid_date($to) || $to < $from) fail('Pick dates');
    if ((strtotime($to) - strtotime($from)) / DAY_SECONDS > 62) fail('Max 2 months at a time.');
    $out = att_list($ad, $from, $to, ['user_id' => arg('user_id'), 'dept' => arg('dept'), 'status' => (string)arg('status', '')]);
    ok(['rows' => array_slice($out, 0, 3000), 'count' => count($out)]);
}

case 'day_save': {
    $ad = admin();
    $u = staff_or_fail($ad, (int)arg('user_id'), true);
    $d = (string)arg('date');
    if (!valid_date($d) || $d > today()) fail('Pick a day up to today.');
    $reason = trim((string)arg('reason', ''));
    if (mb_strlen($reason) < 3) fail('Write why you change it (kept in history).');
    $status = (string)arg('status', 'present');
    if (!in_array($status, ['present', 'half_day', 'leave', 'absent'], true)) fail('Pick a status');
    $new = ['status' => $status];
    foreach (['entry_time' => 'entry', 'exit_time' => 'exit', 'lunch_out_time' => 'lunch_out', 'lunch_in_time' => 'lunch_in'] as $col => $k) {
        $v = arg($k);
        if ($v === null) continue;
        if ($v === '') $new[$col] = null; elseif (valid_time((string)$v)) $new[$col] = substr((string)$v, 0, 5) . ':00'; else fail('Wrong time: ' . $k);
    }
    if (in_array($status, ['present', 'half_day'], true) && empty($new['entry_time']) && !qv('SELECT entry_time FROM attendance WHERE user_id = ? AND attendance_date = ?', [$u['id'], $d])) fail('Give the entry time.');
    if (!empty($new['lunch_out_time']) && !empty($new['lunch_in_time'])) $new['lunch_duration'] = max(0, hm($new['lunch_in_time']) - hm($new['lunch_out_time']));
    $id = set_day($ad, $u, $d, $new, $reason);
    ok(['id' => $id, 'message' => 'Saved. The change is kept in history.']);
}

case 'day_detail': {
    $ad = admin();
    $r = q1('SELECT * FROM attendance WHERE id = ?', [(int)arg('id')]);
    if (!$r) fail('Not found');
    staff_or_fail($ad, (int)$r['user_id']);
    $ch = qall('SELECT changed_by, changed_at, old_value, new_value, reason FROM attendance_changes WHERE attendance_id = ? ORDER BY id DESC', [$r['id']]);
    unset($r['entry_photo'], $r['exit_photo'], $r['lunch_out_photo'], $r['lunch_in_photo']);
    ok(['row' => $r, 'changes' => $ch]);
}

case 'mark_checked': {
    $ad = admin();
    $r = q1('SELECT * FROM attendance WHERE id = ?', [(int)arg('id')]);
    if (!$r) fail('Not found');
    staff_or_fail($ad, (int)$r['user_id'], true);
    update('attendance', ['needs_check' => 0], 'id = ?', [$r['id']]);
    insert('attendance_changes', ['attendance_id' => $r['id'], 'changed_by' => who($ad), 'changed_at' => now_dt(), 'reason' => 'Checked: OK']);
    ok();
}

case 'photo': { // entry/exit photo of a day, a security photo, or a profile photo
    $ad = admin();
    if (arg('user')) { staff_or_fail($ad, (int)arg('user')); send_profile_photo((int)arg('user')); }
    if (arg('sec')) {   // which=saved: the saved face's photo of a Register face again
        $r = q1('SELECT * FROM security_events WHERE id = ?', [(int)arg('sec')]);
        $path = $r ? (arg('which') === 'saved' ? ($r['photo_saved'] ?? null) : $r['photo']) : null;
    } else {
        $r = q1('SELECT user_id, entry_photo, exit_photo FROM attendance WHERE id = ?', [(int)arg('id')]);
        $path = $r ? (arg('which') === 'exit' ? $r['exit_photo'] : $r['entry_photo']) : null;
    }
    if (!$r || !$path) { http_response_code(404); exit; }
    staff_or_fail($ad, (int)$r['user_id']);
    $abs = realpath(app_private_dir() . '/' . $path);
    $root = realpath(app_private_dir() . '/photos');
    if (!$abs || !$root || !str_starts_with($abs, $root) || !is_file($abs)) { http_response_code(404); exit; }
    header('Content-Type: image/jpeg'); header('Cache-Control: private, max-age=86400');
    readfile($abs); exit;
}

/* ---------- salary ---------- */
case 'salary': {
    $ad = admin(); need_full($ad);
    $m = (string)arg('month', substr(today(), 0, 7));
    if (!valid_month($m)) fail('Pick a month');
    require_once __DIR__ . '/../lib/salsheet.php';
    $sheet = bs_sal_view(db(), $m);          // the owner's salary sheet of the month (what was paid), or null
    $sheetNet = [];
    foreach ($sheet['rows'] ?? [] as $x) if ($x['user_id'] > 0) $sheetNet[$x['user_id']] = $x['net'];
    $rows = []; $tot = ['net' => 0, 'fine' => 0, 'pf' => 0, 'week_off_pay' => 0, 'base' => 0];
    $from = $m . '-01'; $to = date('Y-m-t', strtotime($from));
    foreach (my_staff($ad, true) as $u) {
        if ($u['status'] !== 'active' && !isset($sheetNet[(int)$u['id']]) && !qv('SELECT id FROM attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ? LIMIT 1', [$u['id'], $from, $to])) continue;
        $s = salary_month($u, $m);
        $rows[] = ['user_id' => (int)$u['id'], 'name' => $u['name'], 'department' => dept_label($u['department']), 'sheet_net' => $sheetNet[(int)$u['id']] ?? null] + $s;
        foreach ($tot as $k => $v) $tot[$k] += $s[$k];
    }
    $staff = [];
    if ($sheet && boss($ad)) {
        $ids = array_values(array_filter(array_map(function ($x) { return (int)$x['user_id']; }, $sheet['rows'])));
        foreach (qall("SELECT id, name, department, status FROM users WHERE status = 'active' OR id IN (" . in_list($ids) . ') ORDER BY name', $ids ?: [0]) as $u)
            $staff[] = ['id' => (int)$u['id'], 'name' => $u['name'], 'dept' => dept_label($u['department']), 'left' => $u['status'] !== 'active'];
    }
    ok(['month' => $m, 'rows' => $rows, 'total' => $tot, 'running' => $to >= today(), 'sheet' => $sheet, 'can_sheet' => boss($ad), 'sheet_staff' => $staff]);
}

/* The owner's salary sheet of a month (Sam 7 Dec 9:44 PM IST: "this is everyone's salary as paid; the pay slip must show it
 * properly"): the page reads the Excel, the rows come here; each name is linked to a staff member by itself or by Link name.
 * The pay slips then show the sheet's figures. lib/salsheet.php */
case 'sal_sheet_save': {
    $ad = admin(); need_boss($ad);
    require_once __DIR__ . '/../lib/salsheet.php';
    $month = (string)arg('month');
    if (!valid_month($month) || $month > substr(today(), 0, 7)) fail('Pick a month');
    $rows = bs_sal_match(db(), $month, bs_sal_clean((array)arg('rows', [])));
    $file = mb_substr(basename(str_replace('\\', '/', (string)arg('file', ''))), 0, 200);
    bs_sal_put(db(), $month, $file, $rows, who($ad));
    $n = count($rows); $linked = count(array_filter($rows, function ($r) { return $r['user_id'] > 0; }));
    audit(who($ad), 'salary sheet', $month . ': ' . $file . ', ' . $n . ' names, ' . $linked . ' linked');
    ok(['message' => 'Saved ' . $n . ' names' . ($n - $linked ? ' · ' . ($n - $linked) . ' to link' : ' · all linked')]);
}

case 'sal_sheet_link': {
    $ad = admin(); need_boss($ad);
    require_once __DIR__ . '/../lib/salsheet.php';
    $month = (string)arg('month');
    if (!valid_month($month)) fail('Pick a month');
    $s = bs_sal_get(db(), $month);
    if (!$s) fail('No salary sheet for this month');
    $i = (int)arg('i', -1); $uid = (int)arg('user_id', 0);
    if (!isset($s['rows'][$i])) fail('That row is not in the sheet');
    if ($uid > 0) {
        $u = user_row($uid);
        if (!$u) fail('Pick a staff member');
        foreach ($s['rows'] as $j => $r) if ($j !== $i && (int)($r['user_id'] ?? 0) === $uid)
            fail($u['name'] . ' is already linked to "' . $r['name'] . '"' . ($r['sl'] !== '' ? ' (SL ' . $r['sl'] . ')' : '') . '. Unlink that first.');
    }
    $s['rows'][$i]['user_id'] = max(0, $uid); $s['rows'][$i]['auto'] = false; unset($s['rows'][$i]['sure']);
    bs_sal_put_rows(db(), $month, $s['rows']);
    audit(who($ad), 'salary sheet link', $month . ': ' . $s['rows'][$i]['name'] . ' = ' . ($uid > 0 ? 'user ' . $uid : 'not linked'));
    ok(['message' => $uid > 0 ? 'Linked' : 'Unlinked']);
}

case 'sal_sheet_remove': {
    $ad = admin(); need_boss($ad);
    require_once __DIR__ . '/../lib/salsheet.php';
    $month = (string)arg('month');
    if (!valid_month($month)) fail('Pick a month');
    bs_sal_delete(db(), $month);
    audit(who($ad), 'salary sheet removed', $month);
    ok(['message' => 'The salary sheet is removed: the slips show the system\'s own numbers']);
}

/* ---------- fines ---------- */
case 'fines': {
    $ad = admin();
    $m = (string)arg('month', substr(today(), 0, 7));
    if (!valid_month($m)) fail('Pick a month');
    $from = $m . '-01'; $to = date('Y-m-t', strtotime($from));
    $money = admin_sees_money($ad);
    $out = []; $tot = ['fine' => 0, 'waived' => 0, 'late' => 0, 'half' => 0, 'ret' => 0];
    $erp = bs_erp_fines($m);   // the service manager's return fines (ERP > Return orders)
    foreach (my_staff($ad, true) as $u) {
        $sal = salary_of((int)$u['id'], $to);
        $perDay = !empty($sal['monthly_salary']) ? round((float)$sal['monthly_salary'] / BS_WORK_DAYS, 2) : 0;
        $days = [];
        $f = 0; $w = 0; $late = 0; $half = 0;
        foreach (qall('SELECT id, attendance_date, entry_time, minutes_late, fine_type, fine_percentage, fine_reason, fine_waived, waive_reason, waived_by, status, is_late FROM attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ? AND (is_late = 1 OR status = ?) ORDER BY attendance_date', [$u['id'], $from, $to, 'half_day']) as $r) {
            $amt = $perDay * (float)$r['fine_percentage'] / 100;
            if ((int)$r['is_late']) $late++;
            if ($r['status'] === 'half_day') $half++;
            if ((int)$r['fine_waived']) $w += $amt; else $f += $amt;
            $days[] = ['id' => (int)$r['id'], 'date' => $r['attendance_date'], 'entry' => $r['entry_time'], 'late' => (int)$r['minutes_late'], 'pct' => (float)$r['fine_percentage'],
                'amount' => $money ? round($amt, 2) : null, 'reason' => $r['fine_reason'], 'waived' => (int)$r['fine_waived'], 'waive_reason' => $r['waive_reason'], 'waived_by' => $r['waived_by'], 'status' => $r['status']];
        }
        $ret = $erp['by'][(int)$u['id']] ?? null;
        if (!$days && !$ret) continue;
        $out[] = ['user_id' => (int)$u['id'], 'name' => $u['name'], 'department' => dept_label($u['department']), 'late' => $late, 'half' => $half,
            'fine' => $money ? round($f + ($ret['total'] ?? 0), 2) : null, 'waived' => $money ? round($w, 2) : null, 'salary_set' => $perDay > 0, 'days' => $days,
            'ret' => $ret ? array_map(fn($x) => $money ? $x : ['amount' => null] + $x, $ret['list']) : []];
        $tot['fine'] += $f + ($ret['total'] ?? 0); $tot['waived'] += $w; $tot['late'] += $late; $tot['half'] += $half; $tot['ret'] += ($ret['total'] ?? 0);
    }
    usort($out, fn($x, $y) => $y['late'] <=> $x['late']);
    $rules = ['grace' => (int)setting('grace_minutes'), 'free' => (int)setting('late_free'), 'pcts' => setting('late_pcts'), 'flat_from' => setting('flat_from'), 'flat_to' => setting('flat_to')];
    ok(['rows' => $out, 'total' => $money ? array_map(fn($v) => round($v, 2), $tot) : ['late' => $tot['late'], 'half' => $tot['half']], 'rules' => $rules, 'money' => $money,
        'ret_unmatched' => $money && admin_sees_money($ad) ? $erp['unmatched'] : [], 'ret_ok' => $erp['ok']]);
}

case 'fine_waive': {
    $ad = admin(); need_full($ad);
    $r = q1('SELECT * FROM attendance WHERE id = ?', [(int)arg('id')]);
    if (!$r) fail('Not found');
    $u = staff_or_fail($ad, (int)$r['user_id'], true);
    $undo = (bool)arg('undo');
    $reason = trim((string)arg('reason', ''));
    if (!$undo && mb_strlen($reason) < 3) fail('Write why the fine is waived.');
    update('attendance', ['fine_waived' => $undo ? 0 : 1, 'waive_reason' => $undo ? null : mb_substr($reason, 0, 255), 'waived_by' => $undo ? null : who($ad)], 'id = ?', [$r['id']]);
    insert('attendance_changes', ['attendance_id' => $r['id'], 'changed_by' => who($ad), 'changed_at' => now_dt(), 'reason' => ($undo ? 'Fine back: ' : 'Fine waived: ') . $reason]);
    ok(['message' => $undo ? 'Fine is back' : 'Fine waived for ' . $u['name']]);
}

/* ---------- incentives ---------- */
case 'incentives': {
    $ad = admin(); need_full($ad);   // Sam 8 Dec 10:37 PM IST: the managers do not see the incentives
    $all = full($ad);
    $dept = $all ? null : bs_manager_dept($ad['role']);
    $team = $all ? null : bs_role_team($ad['role']);     // a team's manager sees the team (Sam 2 Dec 8:55 IST)
    if (!$all && $dept === null && $team === null) fail('No access', 403);
    $month = (string)arg('month', '');
    if ($month === '') {   // the first days of a month open the month before, until the owner approved it
        $prev = date('Y-m', strtotime(substr(today(), 0, 7) . '-01 -1 month'));
        $month = (int)substr(today(), 8, 2) <= 5 && bs_month_state(db(), $prev)['status'] !== 'approved' ? $prev : substr(today(), 0, 7);
    }
    if (!valid_month($month) || $month > substr(today(), 0, 7)) fail('Pick a month');
    $sheet = bs_incentive_sheet(db(), $month, $dept, today(), $team);
    $locked = $sheet['status'] === 'approved';
    foreach ($sheet['rows'] as &$r) {
        $u = user_row((int)$r['user_id']);
        $mine = $u && is_self($ad, $u);
        $canMgr = !$locked && $u && ($all ? !($mine && $ad['role'] !== 'owner') : !$mine);
        $r['can_edit'] = $canMgr;
        $fit = !empty($r['fit']);           // the owner's amount of the month: nothing to type (Sam 3 Dec 15:56 IST)
        foreach ($r['kpis'] as &$k) $k['can_type'] = !$fit && ($k['src'] === 'typed' || !empty($k['fixable'])) && ($k['by'] === 'owner' ? !$locked && boss($ad) : $canMgr);
        unset($k);
        $r['can_target'] = !$fit && !$locked && boss($ad);
    }
    unset($r);
    $links = null;
    if (boss($ad) && !$locked && !empty($sheet['feed']['ok'])) {   // names to link staff to (no phones)
        $f = bs_feed($month);
        $nm = function ($l) { return array_map(function ($p) { return ['id' => (int)$p['id'], 'name' => $p['name'], 'status' => $p['status'] ?? '']; }, $l ?: []); };
        $links = ['mechanic' => $nm($f['people']['mechanic'] ?? []), 'adviser' => $nm($f['people']['adviser'] ?? []),
            'counter' => []];
        foreach ($f['pharma']['names'] ?? [] as $n) $links['counter'][strtolower(trim((string)$n['name']))] = ['name' => $n['name'], 'bills' => (int)$n['bills']];
        foreach ($f['work']['people'] ?? [] as $n) { $l = strtolower(trim((string)$n['name'])); if (!isset($links['counter'][$l])) $links['counter'][$l] = ['name' => $n['name'], 'bills' => 0]; }
        $links['counter'] = array_values($links['counter']);
    }
    $canSheet = $all && boss($ad) && !$locked;
    if (!$canSheet) unset($sheet['owner']);                             // the owner's list of the file: the owner and admin only
    $sheetStaff = null;
    if ($canSheet && isset($sheet['owner'])) {                          // whom a name of the owner's sheet can be linked to
        $sheetStaff = [];
        foreach (qall("SELECT id, name, department, status FROM users WHERE status = 'active' OR id IN (" . in_list(array_merge([0], array_column($sheet['owner']['rows'], 'user_id'))) . ') ORDER BY name',
            array_merge([0], array_column($sheet['owner']['rows'], 'user_id'))) as $u)
            $sheetStaff[] = ['id' => (int)$u['id'], 'name' => $u['name'], 'dept' => dept_label($u['department']), 'left' => $u['status'] !== 'active'];
    }
    ok(['sheet' => $sheet, 'groups' => BS_GROUPS, 'teams' => array_map(function ($t) { return $t['label']; }, BS_TEAMS), 'can_approve' => $ad['role'] === 'owner',
        'can_link' => boss($ad) && !$locked, 'can_teams' => boss($ad), 'links' => $links, 'month' => $month, 'my_team' => $team,
        'can_sheet' => $canSheet, 'sheet_staff' => $sheetStaff, 'me' => ['name' => $ad['name'], 'role' => $ad['role']]]);
}

/* The owner's own incentive Excel for a month (Sam 2 Dec 16:28 IST): the page reads the file, the rows come here; each name
 * is linked to a staff member by itself or by the owner (Link name). lib/incsheet.php */
case 'inc_sheet_save': {
    $ad = admin(); need_boss($ad);
    $month = (string)arg('month');
    if (!valid_month($month) || $month > substr(today(), 0, 7)) fail('Pick a month');
    if (bs_month_state(db(), $month)['status'] === 'approved') fail('This month is approved. The owner can reopen it.');
    $rows = bs_sheet_match(db(), $month, bs_sheet_clean((array)arg('rows', [])));
    $file = mb_substr(basename(str_replace('\\', '/', (string)arg('file', ''))), 0, 200);
    bs_sheet_put(db(), $month, $file, $rows, who($ad));
    $n = count($rows); $linked = count(array_filter($rows, function ($r) { return $r['user_id'] > 0; }));
    $tot = array_sum(array_column($rows, 'amount'));
    audit(who($ad), 'incentive sheet', $month . ': ' . $file . ', ' . $n . ' names, Rs ' . $tot . ', ' . $linked . ' linked');
    ok(['message' => 'Saved ' . $n . ' names, ' . bs_inr($tot) . ($n - $linked ? ' · ' . ($n - $linked) . ' to link' : ' · all linked')]);
}

case 'inc_sheet_link': {
    $ad = admin(); need_boss($ad);
    $month = (string)arg('month');
    if (!valid_month($month)) fail('Pick a month');
    if (bs_month_state(db(), $month)['status'] === 'approved') fail('This month is approved. The owner can reopen it.');
    $s = bs_sheet_get(db(), $month);
    if (!$s) fail('No owner\'s sheet for this month');
    $i = (int)arg('i', -1); $uid = (int)arg('user_id', 0);
    if (!isset($s['rows'][$i])) fail('That row is not in the sheet');
    if ($uid > 0) {
        $u = user_row($uid);
        if (!$u) fail('Pick a staff member');
        foreach ($s['rows'] as $j => $r) if ($j !== $i && (int)($r['user_id'] ?? 0) === $uid)
            fail($u['name'] . ' is already linked to "' . $r['name'] . '"' . ($r['sl'] !== '' ? ' (SL ' . $r['sl'] . ')' : '') . '. Unlink that first.');
    }
    $s['rows'][$i]['user_id'] = max(0, $uid); $s['rows'][$i]['auto'] = false; unset($s['rows'][$i]['sure']);
    bs_sheet_put_rows(db(), $month, $s['rows']);
    audit(who($ad), 'incentive sheet link', $month . ': ' . $s['rows'][$i]['name'] . ' = ' . ($uid > 0 ? 'user ' . $uid : 'not linked'));
    ok(['message' => $uid > 0 ? 'Linked' : 'Unlinked']);
}

case 'inc_sheet_remove': {
    $ad = admin(); need_boss($ad);
    $month = (string)arg('month');
    if (!valid_month($month)) fail('Pick a month');
    if (bs_month_state(db(), $month)['status'] === 'approved') fail('This month is approved. The owner can reopen it.');
    bs_sheet_delete(db(), $month);
    audit(who($ad), 'incentive sheet removed', $month);
    ok(['message' => 'The owner\'s sheet is removed: the month shows the system\'s own amounts']);
}

case 'inc_teams': {   // who is in which team, with the incentive type (the owner picks both)
    $ad = admin(); need_boss($ad);
    $ov = bs_team_overrides(); $sc = bs_incentive_schemes(); $out = [];
    foreach (qall("SELECT * FROM users WHERE status = 'active' ORDER BY name") as $u) {
        $s = bs_user_scheme($u);
        $out[] = ['id' => (int)$u['id'], 'name' => $u['name'], 'department' => dept_label($u['department']), 'scheme_set' => (string)($u['incentive_scheme'] ?? ''),
            'scheme' => $s, 'scheme_label' => $s !== '' ? ($sc[$s]['label'] ?? $s) : 'No incentive', 'team_set' => (string)($ov[(string)$u['id']] ?? ''), 'team' => bs_user_team($u, $ov)];
    }
    $leads = [];
    foreach (BS_TEAMS as $k => $t) $leads[$k] = (string)(qv('SELECT name FROM admin_users WHERE is_active = 1 AND role IN (' . in_list($t['roles']) . ') ORDER BY id LIMIT 1', $t['roles']) ?: '');
    ok(['rows' => $out, 'teams' => array_map(function ($t) { return $t['label']; }, BS_TEAMS), 'leads' => $leads,
        'schemes' => array_map(function ($x) { return $x['label']; }, $sc)]);
}

case 'inc_team_save': {
    $ad = admin(); need_boss($ad);
    $u = staff_or_fail($ad, (int)arg('user_id'));
    $what = [];
    if (arg('team') !== null) {
        $t = (string)arg('team');
        if ($t !== 'auto' && $t !== 'none' && !isset(BS_TEAMS[$t])) fail('Pick a team');
        $ov = bs_team_overrides();
        if ($t === 'auto') unset($ov[(string)$u['id']]); else $ov[(string)$u['id']] = $t;
        setting_save('inc_teams', json_encode((object)$ov, JSON_UNESCAPED_UNICODE));
        $what[] = 'team ' . $t;
    }
    if (arg('scheme') !== null) {
        $sc = (string)arg('scheme');
        if ($sc !== '' && $sc !== 'none' && !isset(bs_incentive_schemes()[$sc])) fail('Wrong incentive type');
        update('users', ['incentive_scheme' => $sc === '' ? null : $sc], 'id = ?', [$u['id']]);
        $what[] = 'incentive ' . ($sc === '' ? 'automatic' : $sc);
    }
    if (!$what) fail('Nothing to save');
    audit(who($ad), 'incentive team', $u['name'] . ': ' . implode(', ', $what));
    ok(['message' => 'Saved']);
}

case 'incentive_pdf': {   // the month as a PDF: everybody, a team, a role or one person (Sam 2 Dec 8:55 IST)
    $ad = admin(); need_full($ad);   // Sam 8 Dec 10:37 PM IST: the managers do not see the incentives
    $all = full($ad);
    $dept = $all ? null : bs_manager_dept($ad['role']);
    $team = $all ? null : bs_role_team($ad['role']);
    if (!$all && $dept === null && $team === null) fail('No access', 403);
    $month = (string)arg('month', '');
    if (!valid_month($month) || $month > substr(today(), 0, 7)) fail('Pick a month');
    require_once __DIR__ . '/../lib/incpdf.php';
    $sheet = bs_incentive_sheet(db(), $month, $dept, today(), $team);
    [$bytes, $name] = bs_incentive_pdf($sheet, (string)arg('scope', 'all'));
    audit(who($ad), 'export', $name);
    header('Content-Type: application/pdf');
    header('Content-Disposition: ' . (arg('view') ? 'inline' : 'attachment') . '; filename="' . $name . '"');
    header('Cache-Control: no-store');
    header('Content-Length: ' . strlen($bytes));
    echo $bytes;
    exit;
}

case 'incentive_save': {
    $ad = admin(); need_full($ad);   // Sam 8 Dec 10:37 PM IST: the managers do not see the incentives
    $month = (string)arg('month');
    if (!valid_month($month)) fail('Pick a month');
    if (bs_month_state(db(), $month)['status'] === 'approved') fail('This month is approved. The owner can reopen it.');
    $u = staff_or_fail($ad, (int)arg('user_id'), true);
    $kpi = (string)arg('kpi');
    $def = bs_typed_def(bs_user_scheme($u), $kpi);
    if (!$def) fail('This number comes by itself (attendance or billing)');
    if ($def['by'] === 'owner' && !boss($ad)) fail('Only the owner types this', 403);
    $raw = trim(str_replace([',', '₹', '%'], '', (string)arg('value', '')));
    $val = null;
    if ($raw !== '') {
        if (!is_numeric($raw)) fail('Type a number');
        $val = round((float)$raw, 2);
        $in = $def['input'];
        if ($val < 0) fail('The number cannot be below 0');
        if (in_array($in, ['pct', 'score'], true) && $val > 100) fail('Type 0 to 100');
        if ($in === 'yesno' && !in_array($val, [0.0, 1.0], true)) fail('Pick Yes or No');
        if ($in === 'count') $val = round($val);
        if ($in === 'amount' && $val > 100000000) fail('The amount is too big');
    }
    // a counter's target is one for the counter (Sam 1 Dec): it is saved for both of its staff
    $ids = $kpi === 'sales_target' ? bs_counter_mates(db(), (int)$u['id']) : [(int)$u['id']];
    foreach ($ids as $id) bs_incentive_save(db(), (int)$id, $month, $kpi, $val, mb_substr(trim((string)arg('note', '')), 0, 250), who($ad));
    audit(who($ad), 'incentive typed', $u['name'] . ' ' . $month . ' ' . $kpi . ' = ' . ($val === null ? 'cleared' : $val) . (count($ids) > 1 ? ' (counter: ' . implode(',', $ids) . ')' : ''));
    ok(['message' => ($val === null ? 'Cleared' : 'Saved') . (count($ids) > 1 ? ' for the counter' : '')]);
}

case 'incentive_link': {   // the owner links a staff member to his name in the billing (or to his counter's logins)
    $ad = admin(); need_boss($ad);
    $u = staff_or_fail($ad, (int)arg('user_id'));
    $scheme = bs_user_scheme($u);
    $kind = (string)arg('kind');
    $links = bs_counter_links();
    $uid = (string)$u['id'];
    if ($kind === 'auto' || $kind === 'none') {
        update('users', ['billing_ref' => $kind === 'none' ? 'none' : null], 'id = ?', [$u['id']]);
        unset($links[$uid]);
    } elseif (($kind === 'mechanic' && $scheme === 'mechanic') || ($kind === 'adviser' && $scheme === 'advisor')) {
        $id = (int)arg('id');
        if ($id <= 0) fail('Pick a name');
        update('users', ['billing_ref' => $kind . ':' . $id], 'id = ?', [$u['id']]);
    } elseif ($kind === 'counter' && $scheme === 'pharma_staff') {
        $names = array_values(array_unique(array_filter(array_map(function ($n) { return mb_substr(trim((string)$n), 0, 60); }, (array)arg('names', [])), 'strlen')));
        if (!$names || count($names) > 8) fail('Pick 1 to 8 billing logins');
        $links[$uid] = $names;
        update('users', ['billing_ref' => null], 'id = ?', [$u['id']]);
    } else fail('Wrong link for this staff member');
    setting_save('inc_counter_links', json_encode($links, JSON_UNESCAPED_UNICODE));
    audit(who($ad), 'incentive link', $u['name'] . ': ' . $kind . ' ' . json_encode(arg('id') ?: arg('names')));
    ok(['message' => 'Linked']);
}

case 'incentive_approve': {
    $ad = admin();
    if ($ad['role'] !== 'owner') fail('Only the owner approves incentives', 403);
    $month = (string)arg('month');
    if (!valid_month($month)) fail('Pick a month');
    $exists = (bool)qv('SELECT month FROM incentive_months WHERE month = ?', [$month]);
    if (arg('reopen')) {
        if ($exists) update('incentive_months', ['status' => 'draft', 'approved_by' => null, 'approved_at' => null, 'snapshot' => null], 'month = ?', [$month]);
        audit(who($ad), 'incentives reopened', $month);
        ok(['message' => 'Reopened']);
    }
    if (today() <= date('Y-m-t', strtotime($month . '-01'))) fail('A month is approved after it ends (from ' . date('j M', strtotime($month . '-01 +1 month')) . ').');
    $sheet = bs_incentive_sheet(db(), $month, null, today());
    if ($sheet['status'] === 'approved') fail('Already approved');
    if (empty($sheet['feed']['ok'])) fail('The billing numbers are not readable just now, so the month cannot be approved. Try again in a few minutes.');
    $row = ['status' => 'approved', 'approved_by' => who($ad), 'approved_at' => now_dt(), 'snapshot' => json_encode($sheet, JSON_UNESCAPED_UNICODE)];
    if ($exists) update('incentive_months', $row, 'month = ?', [$month]); else insert('incentive_months', ['month' => $month] + $row);
    $pay = isset($sheet['owner']) ? $sheet['owner']['total'] : $sheet['total'];     // the owner's sheet, when there is one, is what is paid
    audit(who($ad), 'incentives approved', $month . ' Rs ' . $pay . (isset($sheet['owner']) ? ' (owner\'s sheet)' : ''));
    ok(['message' => 'Approved: ' . bs_inr($pay) . ' for ' . date('F Y', strtotime($month . '-01'))]);
}

/* ---------- security ---------- */
case 'security': {
    $ad = admin();
    $ids = array_map(fn($u) => (int)$u['id'], my_staff($ad, true));
    $m = (string)arg('month', substr(today(), 0, 7));
    if (!valid_month($m) || !$ids) ok(['rows' => [], 'counts' => []]);
    $from = $m . '-01 00:00:00'; $to = date('Y-m-t', strtotime($m . '-01')) . ' 23:59:59';
    $rows = qall('SELECT e.*, u.name FROM security_events e JOIN users u ON u.id = e.user_id WHERE e.at BETWEEN ? AND ? AND e.user_id IN (' . in_list($ids) . ') ORDER BY e.id DESC LIMIT 500', array_merge([$from, $to], $ids));
    $c = ['blocked' => 0, 'check' => 0, 'face' => 0, 'far' => 0, 'blink' => 0];
    foreach ($rows as &$r) {
        // a Register face again (check, with the new and the saved photo) and the mark made with the new face (ok)
        $r['again'] = $r['what'] === FACE_AGAIN;
        $r['has_saved'] = !empty($r['photo_saved'] ?? null); unset($r['photo_saved']);
        if ($r['result'] !== 'ok') $c[$r['result'] === 'blocked' ? 'blocked' : 'check']++;
        if (str_contains($r['what'], 'Face') && !$r['again'] && $r['result'] !== 'ok') $c['face']++;
        if (str_contains($r['what'], 'blink')) $c['blink']++;
        if ($r['distance'] !== null && $r['distance'] > (float)setting('office_radius')) $c['far']++;
        $r['has_photo'] = !empty($r['photo']); unset($r['photo']);
        $r['map'] = $r['latitude'] ? 'https://www.google.com/maps?q=' . $r['latitude'] . ',' . $r['longitude'] : null;
    }
    unset($r);
    ok(['rows' => $rows, 'counts' => $c]);
}

case 'security_review': {
    $ad = admin();
    $r = q1('SELECT * FROM security_events WHERE id = ?', [(int)arg('id')]);
    if (!$r) fail('Not found');
    staff_or_fail($ad, (int)$r['user_id']);
    update('security_events', ['reviewed' => 1], 'id = ?', [$r['id']]);
    ok();
}

/* ---------- org chart ---------- */
case 'org': {
    $ad = admin();
    ok(org_tree($ad));
}

case 'role_add': {   // Staff > Edit > + New role (Sam 3 Dec): one more name in every staff's Role list
    $ad = admin(); need_full($ad);
    [$list, $name] = org_role_add((string)arg('name', ''), who($ad));
    audit(who($ad), 'role added', $name);
    ok(['roles' => $list, 'role' => $name, 'message' => 'Role added: ' . $name]);
}

/* ---------- admin users ---------- */
case 'admins': {
    $ad = admin(); need_boss($ad);
    $rows = qall('SELECT id, name, email, phone, role, is_active FROM admin_users ORDER BY is_active DESC, id');
    foreach ($rows as &$r) {
        $r['role_label'] = ROLE_LABELS[$r['role']] ?? $r['role'];
        $r['last_login'] = qv("SELECT MAX(at) FROM audit_log WHERE what = 'admin login' AND who LIKE ?", [$r['name'] . ' (%']);
        $r['no_password'] = (bool)qv("SELECT id FROM admin_users WHERE id = ? AND password = '!'", [$r['id']]);
    }
    unset($r);
    ok(['rows' => $rows, 'roles' => ROLE_LABELS]);
}

case 'admin_save': {
    $ad = admin(); need_boss($ad);
    $id = (int)arg('id', 0);
    $role = (string)arg('role');
    if (!isset(ROLE_LABELS[$role])) fail('Pick a role');
    if ($role === 'owner' && $ad['role'] !== 'owner') fail('Only an owner can make an owner.');
    $row = ['name' => mb_substr(trim((string)arg('name')), 0, 100), 'email' => mb_substr(trim((string)arg('email')), 0, 100), 'phone' => phone10(arg('phone', '')), 'role' => $role,
        'is_active' => arg('is_active', 1) ? 1 : 0];
    if ($row['name'] === '' || $row['email'] === '') fail('Name and email are needed (email is the login).');
    if (qv('SELECT id FROM admin_users WHERE email = ? AND id <> ?', [$row['email'], $id])) fail('This email is already used.');
    $pass = (string)arg('password', '');
    if ($pass !== '') { if (strlen($pass) < 8) fail('Password: at least 8 letters.'); $row['password'] = $pass; }   // readable text (Sam 3 Dec, see pass_ok)
    if ($id) {
        $t = q1('SELECT * FROM admin_users WHERE id = ?', [$id]);
        if (!$t) fail('Not found');
        if ($t['role'] === 'owner' && $ad['role'] !== 'owner') fail('Only an owner can change an owner.');
        if ($id === (int)$ad['id'] && !$row['is_active']) fail('You cannot switch off your own login.');
        update('admin_users', $row, 'id = ?', [$id]);
    } else {
        if ($pass === '') fail('Give a password for the new login.');
        $id = insert('admin_users', $row + ['created_at' => now_dt()]);
    }
    audit(who($ad), 'admin user saved', $row['name'] . ' ' . $role);
    ok(['id' => $id, 'message' => 'Saved']);
}

case 'my_password': {
    $ad = admin();
    if (!pass_ok((string)arg('old'), $ad['password'])) fail('Old password is wrong.');
    $p = (string)arg('new');
    if (strlen($p) < 8) fail('At least 8 letters.');
    update('admin_users', ['password' => $p], 'id = ?', [$ad['id']]);   // readable text (Sam 3 Dec, see pass_ok)
    ok(['message' => 'Password changed']);
}

/* ---------- settings ---------- */
case 'settings': {
    $ad = admin(); need_boss($ad);
    $out = [];
    foreach (array_keys(SETTING_DEFAULTS) as $k) $out[$k] = setting($k);
    $out['face_threshold'] = number_format(face_limit(), 2, '.', '');   // a saved 0.60 of before works as 0.50 (see face_match)
    ok(['settings' => $out, 'your_ip' => client_ip(), 'mail_ready' => mail_ready(), 'billing_ok' => !empty(bs_feed(substr(today(), 0, 7))['ok'])]);
}

case 'settings_save': {
    $ad = admin(); need_boss($ad);
    $in = (array)arg('settings', []);
    $num = ['office_latitude', 'office_longitude', 'office_radius', 'block_distance', 'face_threshold', 'grace_minutes', 'late_free', 'offline_hours', 'inc_att_gate', 'inc_svc_target', 'inc_svc_amount', 'inc_ml_start'];
    foreach ($in as $k => $v) {
        if (!array_key_exists($k, SETTING_DEFAULTS)) continue;
        $v = trim((string)$v);
        if (in_array($k, ['inc_svc_target', 'inc_svc_amount', 'inc_ml_start'], true)) $v = str_replace([',', ' ', '₹'], '', $v);
        if (in_array($k, $num, true) && !is_numeric($v) && !($v === '' && in_array($k, ['inc_svc_target', 'inc_svc_amount'], true))) fail("$k must be a number");
        if (in_array($k, ['inc_svc_target', 'inc_svc_amount'], true) && $v !== '' && (float)$v < 0) fail('The service target and amount cannot be below 0');
        if ($k === 'inc_feedback_real' && $v !== '0' && $v !== '1') fail('Feedback calls: pick yes or no');
        if ($k === 'face_threshold' && ((float)$v < 0.35 || (float)$v > 0.5)) fail('Face strictness must be 0.35 to 0.50');
        if ($k === 'inc_att_gate' && ((float)$v < 0 || (float)$v > 100)) fail('Incentive attendance must be 0 to 100 %');
        if ($k === 'inc_ml_start' && ((float)$v < 100000 || (float)$v > 10000000)) fail('Moto Lab: the incentive start must be ₹1,00,000 to ₹1,00,00,000');
        if (in_array($k, ['flat_from', 'flat_to', 'daily_report_time', 'absent_alert_time'], true) && !valid_time($v)) fail("$k must be a time like 11:15");
        if ($k === 'late_pcts' && !preg_match('/^\d+(\.\d+)?(,\s*\d+(\.\d+)?)*$/', $v)) fail('Late % list like 10,20,30');
        if ($k === 'weekoff_start') continue;
        setting_save($k, $v);
    }
    audit(who($ad), 'settings saved', json_encode($in));
    ok(['message' => 'Saved']);
}

/* ---------- reports ---------- */
case 'reports': {
    $ad = admin();
    $rows = qall('SELECT kind, for_date, sent_to, status, sent_at FROM sent_reports ORDER BY id DESC LIMIT 30');
    ok(['sent' => $rows, 'mail_ready' => mail_ready(), 'report_email' => setting('report_email')]);
}

case 'send_report': {
    $ad = admin(); need_full($ad);
    require_once __DIR__ . '/../lib/reports.php';
    $kind = (string)arg('kind', 'daily');
    $r = $kind === 'monthly' ? send_monthly_reports((string)arg('month', date('Y-m', strtotime('first day of last month', now_ts()))), true) : send_daily_report((string)arg('date', today()), true);
    ok(['message' => $r]);
}

case 'export': { // CSV files (open in Excel)
    $ad = admin();
    require_once __DIR__ . '/../lib/reports.php';
    export_csv($ad, (string)arg('kind'), input());
}

case 'slip': {
    $ad = admin(); need_full($ad);
    require_once __DIR__ . '/../lib/reports.php';
    salary_slips_html($ad, (string)arg('month', substr(today(), 0, 7)), arg('user_id') ? (int)arg('user_id') : null, arg('row') !== null && arg('row') !== '' ? (int)arg('row') : null);
}

default:
    fail('Unknown action', 404);
}
