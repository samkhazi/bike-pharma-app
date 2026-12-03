<?php
/**
 * Shop screen (like the old app): one phone/tablet at the shop shows all staff; tap a name, face + blink, mark.
 * The device is turned on once by an owner/admin/HR/manager login. The face must match the tapped staff.
 */
require __DIR__ . '/../lib/rules.php';
require __DIR__ . '/../lib/mark.php';
require_app_header();
$a = (string)arg('a', '');

function kiosk(): array {
    $t = (string)($_SERVER['HTTP_X_KIOSK'] ?? arg('kiosk', ''));
    $k = strlen($t) >= 32 ? q1('SELECT * FROM kiosk_devices WHERE token_hash = ? AND is_active = 1', [hash('sha256', $t)]) : null;
    if (!$k) fail('This screen is not turned on. A manager must login once on it.', 401, ['kiosk' => false]);
    if (!$k['last_seen'] || $k['last_seen'] < date('Y-m-d H:i:s', now_ts() - 300)) update('kiosk_devices', ['last_seen' => now_dt()], 'id = ?', [$k['id']]);
    return $k;
}

/** The 3 photos of a registration: their faces (all the same person) and the pictures. */
function three_faces(): array {
    $ds = arg('descriptors');
    if (!is_array($ds) || count($ds) < 3) fail('Take all photos.');
    $list = [];
    foreach ($ds as $d) { $p = parse_descriptor($d); if (!$p) fail('Face not read. Try again.'); $list[] = $p; }
    // all photos must be the same person
    for ($i = 1; $i < count($list); $i++) if (face_distance($list[0], $list[$i]) > 0.6) fail('Photos do not look like the same person. Try again, only you in front of the camera.');
    return [$list, (array)arg('photos', [])];
}
/** A new face must not be another staff's (Sam 3 Dec: one staff's face marked for another). The nearest other staff to any of
 *  the photos within FACE_SAME: blocked, a row in GPS security with that staff's name. */
function face_not_other(int $uid, array $list, string $action): void {
    $all = face_all(); $near = null;
    foreach ($list as $d) { $o = face_nearest_other($uid, $d, $all); if ($o && ($near === null || $o['distance'] < $near['distance'])) $near = $o; }
    if (!$near || $near['distance'] > FACE_SAME) return;
    $on = (string)qv('SELECT name FROM users WHERE id = ?', [$near['id']]);
    insert('security_events', ['user_id' => $uid, 'at' => now_dt(), 'action' => $action, 'what' => mb_substr('New face looks like another staff: ' . $on, 0, 200),
        'result' => 'blocked', 'ip' => client_ip(), 'face_distance' => $near['distance']]);
    fail('This face is already saved for another staff (' . $on . '). Each staff registers only their own face.', 409, ['other' => true]);
}
/** The person's saved face becomes these photos (the old ones and the learned ones go); the new photos' files. */
function face_replace(int $uid, array $list, array $photos): array {
    q('DELETE FROM face_samples WHERE user_id = ?', [$uid]);
    $files = [];
    foreach ($list as $i => $d) {
        $files[] = $f = save_photo((string)($photos[$i] ?? ''), 'face_' . $uid);
        insert('face_samples', ['user_id' => $uid, 'descriptor' => json_encode($d), 'photo' => $f, 'label' => 'pose ' . ($i + 1), 'created_at' => now_dt()]);
    }
    update('users', ['face_open_until' => null, 'face_registered' => 1], 'id = ?', [$uid]);
    return $files;
}

switch ($a) {
case 'activate': {
    $id = trim((string)arg('login', '')); $pass = (string)arg('password', '');
    $key = 'kiosk:' . strtolower($id);
    if (login_blocked($key)) fail('Too many wrong tries. Wait 15 minutes.', 429);
    $ad = null; $p = phone10($id);
    foreach (qall('SELECT * FROM admin_users WHERE is_active = 1') as $r)
        if (strcasecmp((string)$r['email'], $id) === 0 || (strlen($p) === 10 && phone10($r['phone']) === $p)) { $ad = $r; break; }
    if (!$ad || !pass_ok($pass, $ad['password'])) { login_note($key, false); fail('Wrong login or password.'); }
    login_note($key, true);
    pass_text('admin_users', (int)$ad['id'], $pass, $ad['password']);
    $tok = bin2hex(random_bytes(32));
    $name = mb_substr(trim((string)arg('name', '')) ?: 'Shop screen', 0, 100);
    insert('kiosk_devices', ['token_hash' => hash('sha256', $tok), 'name' => $name, 'created_by' => $ad['name'], 'created_at' => now_dt(), 'is_active' => 1]);
    audit($ad['name'], 'shop screen turned on', $name . ' ' . client_ip());
    ok(['token' => $tok, 'name' => $name]);
}

case 'list': {
    $k = kiosk();
    $d = today();
    $map = bs_weekoff_map(db());
    $rows = [];
    foreach (qall('SELECT * FROM attendance WHERE attendance_date = ?', [$d]) as $r) $rows[(int)$r['user_id']] = $r;
    $faces = [];
    foreach (qall('SELECT user_id, COUNT(*) n FROM face_samples GROUP BY user_id') as $f) $faces[(int)$f['user_id']] = (int)$f['n'];
    $ph = profile_photo_ids();
    $out = [];
    foreach (qall("SELECT * FROM users WHERE status = 'active' ORDER BY name") as $u) {
        $uid = (int)$u['id']; $r = $rows[$uid] ?? null; $sh = user_shift($u);
        $next = 'entry';
        if ($r && $r['status'] === 'leave' && !$r['entry_time']) $next = 'leave';
        elseif ($r && $r['entry_time']) $next = $r['exit_time'] ? 'done' : ($r['lunch_out_time'] && !$r['lunch_in_time'] ? 'lunch_in' : 'exit');
        $out[] = ['id' => $uid, 'name' => $u['name'], 'department' => dept_label($u['department']), 'face' => !empty($faces[$uid]), 'photo' => $ph[$uid] ?? 0,
            'face_open' => !empty($u['face_open_until']) && $u['face_open_until'] > now_dt(), 'shift' => $sh['set'] ? time12($sh['start']) . ' – ' . time12($sh['end']) : '', 'week_off' => bs_is_weekoff($map, $uid, $d),
            'entry' => $r['entry_time'] ?? null, 'lunch_out' => $r['lunch_out_time'] ?? null, 'lunch_in' => $r['lunch_in_time'] ?? null, 'exit' => $r['exit_time'] ?? null,
            'late' => $r && (int)$r['is_late'] ? (int)$r['minutes_late'] : 0, 'next' => $next, 'lunch_done' => (bool)($r['lunch_in_time'] ?? null)];
    }
    ok(['date' => $d, 'name' => $k['name'], 'staff' => $out, 'checks' => ['blink' => setting('blink_check') === '1'],
        'office' => ['lat' => (float)setting('office_latitude'), 'lon' => (float)setting('office_longitude'), 'radius' => (int)setting('office_radius')]]);
}

case 'photo': { // profile photo for the staff card
    kiosk();
    send_profile_photo((int)arg('user_id'), (int)arg('s', 0));
}

case 'mark': {
    kiosk();
    $u = user_row((int)arg('user_id'));
    if (!$u || $u['status'] !== 'active') fail('Staff not found');
    do_mark($u, 'arg', 'kiosk');
}

case 'face_register': {
    kiosk();
    $u = user_row((int)arg('user_id'));
    if (!$u || $u['status'] !== 'active') fail('Staff not found');
    if (empty($u['face_open_until']) || $u['face_open_until'] < now_dt()) fail('Face registration is closed. Your manager must open it in the admin panel.');
    [$list, $photos] = three_faces();
    face_not_other((int)$u['id'], $list, 'register');
    db()->beginTransaction();
    face_replace((int)$u['id'], $list, $photos);
    db()->commit();
    audit($u['name'], 'face registered', count($list) . ' photos');
    ok(['message' => 'Face saved. You can mark attendance now.']);
}

case 'face_again': { // Register face again after 3 tries did not match (see FACE_AGAIN in lib/rules.php), then the mark at once
    $k = kiosk();
    $u = user_row((int)arg('user_id'));
    if (!$u || $u['status'] !== 'active') fail('Staff not found');
    $uid = (int)$u['id'];
    $action = (string)arg('action', '');
    if (!array_key_exists($action, MARK_NAMES)) fail('Unknown action');
    $st = face_again_state($uid);
    if ($st === 'used') fail('The face was registered again today already. Manager: Admin panel > Staff > ' . $u['name'] . ' > Open face registration.', 409, ['again' => 'used']);
    if ($st !== 'ok') fail('Register face again is there only after 3 tries did not match. Tap Try again.', 409);
    [$list, $photos] = three_faces();
    face_not_other($uid, $list, $action);
    // the saved face, for the manager: its first photo, and how near the new face is to it
    $old = null; $near = null;
    foreach (qall('SELECT descriptor, photo, label FROM face_samples WHERE user_id = ? ORDER BY id', [$uid]) as $r) {
        if ((string)$r['label'] === FACE_LEARNED || (string)$r['label'] === FACE_LEARNED2) continue;
        if ($old === null && !empty($r['photo'])) $old = (string)$r['photo'];
        $d = parse_descriptor($r['descriptor']);
        if ($d) foreach ($list as $n) { $x = face_distance($n, $d); $near = $near === null ? $x : min($near, $x); }
    }
    $ev = ['user_id' => $uid, 'at' => now_dt(), 'action' => $action, 'what' => FACE_AGAIN, 'result' => 'check', 'ip' => client_ip(), 'face_distance' => $near === null ? null : round($near, 3)];
    if (sec_has_saved_photo()) $ev['photo_saved'] = $old;
    db()->beginTransaction();
    $ev['photo'] = face_replace($uid, $list, $photos)[0];
    insert('security_events', $ev);
    db()->commit();
    audit($u['name'], 'face registered again', 'shop screen ' . $k['name'] . ', after 3 tries did not match');
    fail_also(['face_saved' => true]);
    // the mark at once with the straight photo (turning the head both ways stands for the blink)
    $m = ['action' => $action, 'descriptor' => $list[0], 'photo' => (string)($photos[0] ?? ''), 'blink' => 1, 'lat' => arg('lat'), 'lon' => arg('lon'), 'acc' => arg('acc')];
    do_mark($u, function (string $key, $def = null) use ($m) { return $m[$key] ?? $def; }, 'kiosk', true);
}

case 'off': {
    $k = kiosk();
    // the Android app's own key (made a shop screen by update.sh) stays on: the app has no "Turn off this screen"
    if (($k['created_by'] ?? '') === 'app') ok(['kept' => true]);
    update('kiosk_devices', ['is_active' => 0], 'id = ?', [$k['id']]);
    ok();
}

default:
    fail('Unknown action', 404);
}
