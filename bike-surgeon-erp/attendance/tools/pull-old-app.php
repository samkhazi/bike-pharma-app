<?php
/**
 * The old attendance app's newest records into the new attendance (Sam 1 Dec 16:00 IST: "yesterday evening's attendance, this
 * morning's and the lunch times are in the old database; pull them into the new attendance; in the evening the new app goes
 * on the shop phone"). The root word attpull of update.sh runs it; it runs on any PHP from 7.4.
 *
 *   php pull-old-app.php <attendance config.php> <old app's .sql export> [check]
 *
 * Reads the phpMyAdmin export of the old app's database (u119448433_bikesurgeon) without loading it anywhere, and adds to the
 * new attendance only what it does not have yet, from 30 Nov (the day of the last full import, 30 Nov 17:02 IST) on:
 *  - a day of a staff member that the new attendance does not have: added as the old app has it;
 *  - a day it has: only its empty marks are filled (entry, lunch out, back from lunch, exit, each with its photo, place, late
 *    and fine); a mark the new attendance already has stays as it is (counted as kept); a day an admin changed by hand in
 *    the new attendance is never touched;
 *  - a staff member added in the old app (found by mobile number): added; a face registered in the old app: added to that
 *    person's faces; a leave request: added once, or its approval when it is still pending here.
 * Safe to run again: a second run adds nothing. One transaction: all or nothing. "check" counts only and changes nothing.
 * Exit 0 = done, 1 = failed (nothing changed), 2 = the file is not the old app's export (nothing changed).
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

const PULL_SINCE = '2026-11-30';
// TIMESTAMP columns: the export writes them in UTC (SET time_zone = "+00:00"); the new attendance keeps local time
const PULL_UTC_COLS = ['created_at', 'registered_at', 'requested_at', 'updated_at'];
// what goes with each mark of a day
const PULL_MARKS = [
    'entry' => ['entry_time', 'entry_photo', 'entry_latitude', 'entry_longitude', 'gps_accuracy', 'ip_address', 'ip_latitude', 'ip_longitude',
        'location_verified', 'is_late', 'minutes_late', 'late_count_this_month', 'fine_amount', 'fine_reason', 'fine_type', 'fine_percentage', 'status'],
    'lunch_out' => ['lunch_out_time', 'lunch_out_photo'],
    'lunch_in' => ['lunch_in_time', 'lunch_in_photo', 'lunch_late_fine'],
    'exit' => ['exit_time', 'exit_photo', 'exit_latitude', 'exit_longitude', 'overtime_hours'],
];
const PULL_MARK_NAMES = ['entry' => 'entries', 'lunch_out' => 'lunch out', 'lunch_in' => 'back from lunch', 'exit' => 'exits'];
const PULL_MARK_ONE = ['entry' => 'entry', 'lunch_out' => 'lunch out', 'lunch_in' => 'back from lunch', 'exit' => 'exit'];
function pull_marks(int $n, string $mark): string { return $n . ' ' . ($n === 1 ? PULL_MARK_ONE[$mark] : PULL_MARK_NAMES[$mark]); }

/* ---------- the .sql export (phpMyAdmin: INSERT INTO `t` (`a`, `b`) VALUES (...), (...);) ---------- */

/** Rows of the tables in $want, as [table => [[col => value|null], ...]], and the export's own lines (time made). */
function pull_read_dump(string $file, array $want): array {
    $s = @file_get_contents($file);
    if ($s === false) throw new RuntimeException('the file could not be read');
    $out = array_fill_keys($want, []);
    $seen = [];
    $n = strlen($s);
    $p = 0;
    while (preg_match('/^INSERT INTO `(\w+)` \(([^)]*)\) VALUES\s*/m', $s, $m, PREG_OFFSET_CAPTURE, $p)) {
        $table = $m[1][0];
        $cols = array_map(function ($c) { return trim($c, " `\r\n\t"); }, explode(',', $m[2][0]));
        $p = $m[0][1] + strlen($m[0][0]);
        $rows = pull_values($s, $p, $n);
        $seen[$table] = true;
        if (!array_key_exists($table, $out)) continue;
        foreach ($rows as $r) {
            if (count($r) !== count($cols)) throw new RuntimeException("a row of $table has " . count($r) . ' values for ' . count($cols) . ' columns');
            $out[$table][] = array_combine($cols, $r);
        }
    }
    $made = preg_match('/^-- Generation Time: (.+)$/m', $s, $g) ? trim($g[1]) : '';
    return ['tables' => $out, 'seen' => array_keys($seen), 'made' => $made];
}

function pull_ws(string $s, int &$p, int $n): void {
    while ($p < $n && ($s[$p] === ' ' || $s[$p] === "\n" || $s[$p] === "\r" || $s[$p] === "\t")) $p++;
}

/** The tuples of one INSERT, up to its ';'. */
function pull_values(string $s, int &$p, int $n): array {
    $rows = [];
    while (true) {
        pull_ws($s, $p, $n);
        if ($p >= $n) throw new RuntimeException('the file ends inside an INSERT (cut off?)');
        $c = $s[$p];
        if ($c === '(') { $p++; $rows[] = pull_tuple($s, $p, $n); continue; }
        if ($c === ',') { $p++; continue; }
        if ($c === ';') { $p++; return $rows; }
        throw new RuntimeException('unexpected "' . $c . '" at byte ' . $p);
    }
}

function pull_tuple(string $s, int &$p, int $n): array {
    $vals = [];
    while (true) {
        pull_ws($s, $p, $n);
        if ($p >= $n) throw new RuntimeException('the file ends inside a row (cut off?)');
        $c = $s[$p];
        if ($c === "'") {
            $vals[] = pull_string($s, $p, $n);
        } elseif (strncasecmp(substr($s, $p, 4), 'NULL', 4) === 0 && strpos(",) \n\r\t", $s[$p + 4] ?? ')') !== false) {
            $vals[] = null; $p += 4;
        } elseif ($c === '0' && ($s[$p + 1] ?? '') === 'x') {
            $st = $p + 2; $p = $st; while ($p < $n && ctype_xdigit($s[$p])) $p++;
            $vals[] = (string)hex2bin(substr($s, $st, $p - $st));
        } else {
            $st = $p; while ($p < $n && strpos(",) \n\r\t", $s[$p]) === false) $p++;
            $v = substr($s, $st, $p - $st);
            if ($v === '' || !preg_match('/^[-+0-9.eE]+$/', $v)) throw new RuntimeException('unexpected value "' . substr($v, 0, 20) . '" at byte ' . $st);
            $vals[] = $v;
        }
        pull_ws($s, $p, $n);
        $c = $s[$p] ?? '';
        if ($c === ',') { $p++; continue; }
        if ($c === ')') { $p++; return $vals; }
        throw new RuntimeException('unexpected "' . $c . '" in a row at byte ' . $p);
    }
}

function pull_string(string $s, int &$p, int $n): string {
    static $esc = ['0' => "\0", "'" => "'", '"' => '"', 'b' => "\x08", 'n' => "\n", 'r' => "\r", 't' => "\t", 'Z' => "\x1a", '\\' => '\\', '%' => '\\%', '_' => '\\_'];
    $p++;
    $out = '';
    while ($p < $n) {
        $k = strcspn($s, "'\\", $p);
        $out .= substr($s, $p, $k);
        $p += $k;
        if ($p >= $n) break;
        if ($s[$p] === '\\') { $e = $s[$p + 1] ?? ''; $out .= $esc[$e] ?? $e; $p += 2; continue; }
        if (($s[$p + 1] ?? '') === "'") { $out .= "'"; $p += 2; continue; }
        $p++;
        return $out;
    }
    throw new RuntimeException('the file ends inside a text (cut off?)');
}

/* ---------- small helpers ---------- */

function pull_phone10($p): string { $d = preg_replace('/\D/', '', (string)$p); return strlen($d) >= 10 ? substr($d, -10) : $d; }
function pull_hm(string $t): int { $x = explode(':', $t); return (int)$x[0] * 60 + (int)($x[1] ?? 0); }
function pull_ist(?string $utc): ?string {
    if ($utc === null || $utc === '' || strpos($utc, '0000') === 0) return $utc;
    try { $t = new DateTime($utc, new DateTimeZone('UTC')); } catch (Exception $e) { return $utc; }
    $t->setTimezone(new DateTimeZone('Asia/Kolkata'));
    return $t->format('Y-m-d H:i:s');
}
function pull_descriptor($d): ?array {
    if (is_string($d)) $d = json_decode($d, true);
    if (!is_array($d) || count($d) !== 128) return null;
    $out = [];
    foreach ($d as $v) { if (!is_numeric($v)) return null; $out[] = (float)$v; }
    return $out;
}
function pull_cols(PDO $d, string $t): array {
    try {
        if ($d->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') return array_column($d->query("PRAGMA table_info($t)")->fetchAll(PDO::FETCH_ASSOC), 'name');
        return $d->query("SHOW COLUMNS FROM `$t`")->fetchAll(PDO::FETCH_COLUMN, 0);
    } catch (PDOException $e) { return []; }
}
function pull_insert(PDO $d, string $t, array $row): int {
    $cols = array_keys($row);
    $d->prepare("INSERT INTO $t (" . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')')->execute(array_values($row));
    return (int)$d->lastInsertId();
}
function pull_update(PDO $d, string $t, array $row, int $id): void {
    $set = implode(',', array_map(function ($c) { return "$c = ?"; }, array_keys($row)));
    $d->prepare("UPDATE $t SET $set WHERE id = ?")->execute(array_merge(array_values($row), [$id]));
}
/** A copy of an old row for the new table: only the columns it has, without the id, times in local time. */
function pull_row(array $r, array $cols): array {
    $o = [];
    foreach ($r as $k => $v) {
        if ($k === 'id' || !in_array($k, $cols, true)) continue;
        $o[$k] = in_array($k, PULL_UTC_COLS, true) ? pull_ist($v) : $v;
    }
    return $o;
}
function pull_day(string $d): string { return date('j M', strtotime($d)); }

/* ---------- the pull ---------- */

/** Adds the old app's newest records to the new attendance ($d). Returns the lines to show. */
function pull_run(PDO $d, array $dump): array {
    $t = $dump['tables'];
    foreach (['users', 'attendance'] as $need) {
        if (!in_array($need, $dump['seen'], true) || !$t[$need]) throw new DomainException("it has no $need rows");
    }
    $from = PULL_SINCE . ' 00:00:00';
    $ucols = pull_cols($d, 'users');
    $acols = pull_cols($d, 'attendance');
    $fcols = pull_cols($d, 'face_samples');
    $rcols = pull_cols($d, 'requests');
    if (!$ucols || !$acols) throw new RuntimeException('the new attendance has no users or attendance table');

    // 1. staff: the same number with the same mobile or name, else the same mobile; a staff member the old app added from
    //    30 Nov on is added here (an older one that is not here was taken out here on purpose)
    $byId = []; $byPhone = [];
    foreach ($d->query('SELECT id, mobile, name FROM users')->fetchAll(PDO::FETCH_ASSOC) as $u) {
        $byId[(int)$u['id']] = $u;
        $ph = pull_phone10($u['mobile']);
        if (strlen($ph) === 10) $byPhone[$ph][] = (int)$u['id'];
    }
    $map = []; $taken = []; $added = []; $left = 0;
    foreach ($t['users'] as $u) {
        $oid = (int)$u['id'];
        $ph = pull_phone10($u['mobile']);
        $same = $byId[$oid] ?? null;
        if ($same && ((strlen($ph) === 10 && pull_phone10($same['mobile']) === $ph) || strcasecmp(trim((string)$same['name']), trim((string)$u['name'])) === 0)) { $map[$oid] = $oid; $taken[$oid] = true; }
    }
    foreach ($t['users'] as $u) {
        $oid = (int)$u['id'];
        if (isset($map[$oid])) continue;
        $ph = pull_phone10($u['mobile']);
        $here = strlen($ph) === 10 ? ($byPhone[$ph] ?? []) : [];
        if (count($here) === 1 && empty($taken[$here[0]])) { $map[$oid] = $here[0]; $taken[$here[0]] = true; continue; }
        if (!$here && (string)pull_ist($u['created_at'] ?? null) >= $from) {
            $map[$oid] = pull_insert($d, 'users', pull_row($u, $ucols));
            $added[] = trim((string)$u['name']);
            continue;
        }
        $left++;
    }
    // a staff member the old app set inactive (or active again) after the last import: the same here, unless an admin saved
    // that staff member here since then (then the new attendance's choice stays)
    $savedHere = [];
    try {
        $st = $d->prepare("SELECT detail FROM audit_log WHERE what = 'staff saved' AND at >= ?");
        $st->execute([$from]);
        foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $det) if (preg_match('/#(\d+)$/', (string)$det, $m)) $savedHere[(int)$m[1]] = true;
    } catch (PDOException $e) { /* no audit log: nothing saved here */ }
    $statusOf = [];
    foreach ($d->query('SELECT id, status FROM users')->fetchAll(PDO::FETCH_ASSOC) as $u) $statusOf[(int)$u['id']] = (string)$u['status'];
    $off = []; $on = [];
    foreach ($t['users'] as $u) {
        $id = $map[(int)$u['id']] ?? null;
        $want = (string)$u['status'];
        if (!$id || !in_array($want, ['active', 'inactive'], true) || ($statusOf[$id] ?? $want) === $want || !empty($savedHere[$id])) continue;
        $d->prepare('UPDATE users SET status = ? WHERE id = ?')->execute([$want, $id]);
        if ($want === 'inactive') $off[] = trim((string)$u['name']); else $on[] = trim((string)$u['name']);
    }

    // 2. the days from 30 Nov on
    $edited = [];
    $st = $d->prepare('SELECT id, flags FROM attendance WHERE attendance_date >= ?');
    $st->execute([PULL_SINCE]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        if (in_array('edited', explode(',', (string)$r['flags']), true)) $edited[(int)$r['id']] = true;
    }
    $get = $d->prepare('SELECT * FROM attendance WHERE user_id = ? AND attendance_date = ?');
    $days = []; $kept = []; $skipEdited = 0; $noStaff = 0; $newest = '';
    foreach ($t['attendance'] as $r) {
        $date = (string)$r['attendance_date'];
        if ($date < PULL_SINCE) continue;
        foreach (['entry_time', 'lunch_out_time', 'lunch_in_time', 'exit_time'] as $k) if (!empty($r[$k]) && "$date $r[$k]" > $newest) $newest = "$date $r[$k]";
        $uid = $map[(int)$r['user_id']] ?? null;
        if (!$uid) { $noStaff++; continue; }
        if (!isset($days[$date])) $days[$date] = ['added' => 0, 'entry' => 0, 'lunch_out' => 0, 'lunch_in' => 0, 'exit' => 0];
        $get->execute([$uid, $date]);
        $have = $get->fetch(PDO::FETCH_ASSOC) ?: null;
        if (!$have) {
            $row = pull_row($r, $acols);
            $row['user_id'] = $uid;
            pull_insert($d, 'attendance', $row);
            $days[$date]['added']++;
            continue;
        }
        if (!empty($edited[(int)$have['id']])) { $skipEdited++; continue; }
        $set = [];
        foreach (PULL_MARKS as $mark => $cols) {
            $k = $mark . '_time';
            if (empty($r[$k])) continue;
            if (!empty($have[$k])) { if (substr((string)$have[$k], 0, 5) !== substr((string)$r[$k], 0, 5)) $kept[] = $mark; continue; }
            if ($mark === 'entry' && in_array((string)$have['status'], ['leave', 'absent'], true)) { $kept[] = $mark; continue; }
            if ($mark !== 'entry' && empty($have['entry_time']) && empty($set['entry_time'])) continue; // a lunch or exit with no entry stays out
            foreach ($cols as $col) if (in_array($col, $acols, true) && array_key_exists($col, $r)) $set[$col] = $r[$col];
            $days[$date][$mark]++;
        }
        if (!$set) continue;
        // lunch minutes and hours worked: the old app's own when the day is now just as it has it, else from the day as it is now
        $day = array_merge($have, $set);
        $same = true;
        foreach (['entry_time', 'lunch_out_time', 'lunch_in_time', 'exit_time'] as $k) if ((string)$day[$k] !== (string)$r[$k]) $same = false;
        if ($same) {
            foreach (['lunch_duration', 'total_hours'] as $k) if (in_array($k, $acols, true) && array_key_exists($k, $r)) $set[$k] = $r[$k];
            pull_update($d, 'attendance', $set, (int)$have['id']);
            continue;
        }
        if (!empty($day['lunch_out_time']) && !empty($day['lunch_in_time']) && (isset($set['lunch_out_time']) || isset($set['lunch_in_time'])))
            $set['lunch_duration'] = max(0, pull_hm($day['lunch_in_time']) - pull_hm($day['lunch_out_time']));
        $lunch = (int)($set['lunch_duration'] ?? $have['lunch_duration'] ?? 0);
        if (!empty($day['entry_time']) && !empty($day['exit_time']) && (isset($set['entry_time']) || isset($set['exit_time']) || isset($set['lunch_duration'])))
            $set['total_hours'] = round(max(0, pull_hm($day['exit_time']) - pull_hm($day['entry_time']) - $lunch) / 60, 2);
        pull_update($d, 'attendance', $set, (int)$have['id']);
    }
    ksort($days);

    // 3. a face registered in the old app from 30 Nov on, newer than the faces this person has here: added (the best match counts)
    $faces = 0;
    if ($fcols && !empty($t['face_data'])) {
        $last = $d->prepare('SELECT MAX(created_at) FROM face_samples WHERE user_id = ?');
        $has = $d->prepare('SELECT COUNT(*) FROM face_samples WHERE user_id = ? AND descriptor = ?');
        foreach ($t['face_data'] as $f) {
            $uid = $map[(int)$f['user_id']] ?? null;
            $at = (string)pull_ist($f['registered_at'] ?? null);
            if (!$uid || $at < $from) continue;
            $dsc = pull_descriptor($f['face_descriptor'] ?: $f['descriptor']) ?? pull_descriptor($f['descriptor']);
            if (!$dsc) continue;
            $enc = json_encode($dsc);
            $has->execute([$uid, $enc]);
            if ((int)$has->fetchColumn() > 0) continue;
            $last->execute([$uid]);
            if ((string)$last->fetchColumn() > $at) continue; // registered here again after that: the newer faces stay alone
            $photo = (string)($f['face_image_path'] ?: $f['image_path']);
            if (strpos($photo, 'uploads/faces/') === 0) $photo = 'photos/old-faces/' . basename($photo);
            pull_insert($d, 'face_samples', ['user_id' => $uid, 'descriptor' => $enc, 'photo' => $photo !== '' ? $photo : null, 'label' => 'old app', 'created_at' => $at]);
            if (in_array('face_registered', $ucols, true)) $d->prepare('UPDATE users SET face_registered = 1 WHERE id = ?')->execute([$uid]);
            $faces++;
        }
    }

    // 4. leave requests: one asked from 30 Nov on is added once (by the old app's number); a decision made there is taken
    //    when it is still pending here
    $leaveNew = 0; $leaveDecided = 0;
    if ($rcols && in_array('old_leave_id', $rcols, true) && !empty($t['leave_requests'])) {
        $find = $d->prepare('SELECT id, status FROM requests WHERE old_leave_id = ?');
        foreach ($t['leave_requests'] as $l) {
            $uid = $map[(int)$l['user_id']] ?? null;
            if (!$uid) continue;
            $find->execute([(int)$l['id']]);
            $have = $find->fetch(PDO::FETCH_ASSOC) ?: null;
            $decided = $l['status'] !== 'pending' ? pull_ist($l['updated_at']) : null;
            if ($have) {
                if ($have['status'] === 'pending' && $l['status'] !== 'pending') {
                    pull_update($d, 'requests', ['status' => $l['status'], 'decision_note' => $l['admin_reason'], 'decided_at' => $decided], (int)$have['id']);
                    $leaveDecided++;
                }
                continue;
            }
            if ((string)pull_ist($l['requested_at']) < $from) continue;
            pull_insert($d, 'requests', ['user_id' => $uid, 'type' => 'leave', 'date_from' => $l['leave_date'], 'date_to' => $l['leave_date'], 'reason' => $l['reason'],
                'status' => $l['status'], 'decision_note' => $l['admin_reason'], 'created_at' => pull_ist($l['requested_at']), 'decided_at' => $decided, 'old_leave_id' => (int)$l['id']]);
            $leaveNew++;
        }
    }

    // what was done, day by day
    $lines = []; $any = false;
    foreach ($days as $date => $c) {
        $fill = [];
        foreach (PULL_MARK_NAMES as $mark => $name) if ($c[$mark]) $fill[] = pull_marks($c[$mark], $mark);
        if (!$c['added'] && !$fill) { $lines[] = ['OK', pull_day($date) . ': the new attendance already had all of it']; continue; }
        $any = true;
        $txt = $c['added'] ? $c['added'] . ' staff day' . ($c['added'] === 1 ? '' : 's') . ' added' : '';
        if ($fill) $txt .= ($txt ? '; ' : '') . 'filled in: ' . implode(', ', $fill);
        $lines[] = ['OK', pull_day($date) . ': ' . $txt];
    }
    if (!$days) $lines[] = ['OK', 'the old app has no attendance from ' . pull_day(PULL_SINCE) . ' on'];
    $more = [];
    if ($added) $more[] = count($added) . ' new staff (' . implode(', ', $added) . ')';
    if ($faces) $more[] = $faces . ' face' . ($faces === 1 ? '' : 's') . ' registered in the old app';
    if ($leaveNew) $more[] = $leaveNew . ' leave request' . ($leaveNew === 1 ? '' : 's');
    if ($leaveDecided) $more[] = $leaveDecided . ' leave decision' . ($leaveDecided === 1 ? '' : 's');
    if ($more) { $any = true; $lines[] = ['OK', 'also added: ' . implode(', ', $more)]; }
    if ($off) { $any = true; $lines[] = ['OK', count($off) . ' staff set inactive as in the old app (' . implode(', ', $off) . ')']; }
    if ($on) { $any = true; $lines[] = ['OK', count($on) . ' staff active again as in the old app (' . implode(', ', $on) . ')']; }
    if ($kept) {
        $k = array_count_values($kept);
        $lines[] = ['NOTE', count($kept) . ' mark' . (count($kept) === 1 ? '' : 's') . ' the new attendance already had at another time stayed as they are ('
            . implode(', ', array_map(function ($m) use ($k) { return pull_marks($k[$m], $m); }, array_keys($k))) . ')'];
    }
    if ($skipEdited) $lines[] = ['NOTE', $skipEdited . ' day' . ($skipEdited === 1 ? '' : 's') . ' changed by hand in the new attendance stayed as they are'];
    if ($noStaff) $lines[] = ['WARN', $noStaff . ' day' . ($noStaff === 1 ? '' : 's') . ' of ' . $left . ' old app staff not found here (taken out here, or a mobile number two staff share) were left out'];
    return ['lines' => $lines, 'changed' => $any, 'newest' => $newest];
}

/* ---------- command line ---------- */

if (realpath($argv[0] ?? '') === realpath(__FILE__)) {
    date_default_timezone_set('Asia/Kolkata');
    $cfgFile = $argv[1] ?? '';
    $file = $argv[2] ?? '';
    $dry = ($argv[3] ?? '') === 'check';
    $say = function ($w, $m) { echo str_pad($w, 8) . $m . "\n"; };
    if (!is_file($cfgFile) || !is_file($file)) { $say('FAILED', 'Use: php pull-old-app.php <attendance config.php> <old app export .sql> [check]'); exit(1); }
    try {
        $dump = pull_read_dump($file, ['users', 'attendance', 'face_data', 'leave_requests']);
    } catch (Exception $e) {
        $say('FAILED', 'The export could not be read: ' . $e->getMessage() . '. Nothing changed. Export it again (phpMyAdmin > Export > Quick > SQL).');
        exit(2);
    }
    if (!in_array('face_data', $dump['seen'], true) || !in_array('attendance', $dump['seen'], true)) {
        $say('FAILED', 'This file is not the old attendance app\'s export (no attendance or face_data rows). Nothing changed.');
        exit(2);
    }
    $c = include $cfgFile;
    $db = $c['db'] ?? [];
    try {
        $pdo = new PDO($db['dsn'], $db['user'] ?? null, $db['pass'] ?? null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES => false]);
        if (strpos($db['dsn'], 'mysql') === 0) $pdo->exec("SET time_zone = '+05:30'");
        $pdo->beginTransaction();
        $r = pull_run($pdo, $dump);
        if ($dry) $pdo->rollBack(); else $pdo->commit();
    } catch (DomainException $e) {
        if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
        $say('FAILED', 'This export cannot be used: ' . $e->getMessage() . '. Nothing changed.');
        exit(2);
    } catch (Exception $e) {
        if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
        $say('FAILED', 'Nothing changed: ' . $e->getMessage());
        exit(1);
    }
    $made = ''; $ts = 0;
    if ($dump['made'] && ($ts = strtotime(str_replace(' at ', ' ', $dump['made']) . ' UTC'))) $made = 'made ' . date('j M g:i A', $ts);
    $say('OK', 'Old app export' . ($made ? " $made" : '') . ($r['newest'] ? ', its newest mark ' . date('j M g:i A', strtotime($r['newest'])) : '')
        . ($dry ? ' (only counted, nothing changed)' : ''));
    foreach ($r['lines'] as $l) $say($l[0], $l[1]);
    if (!empty($ts) && $ts < time() - 3 * 3600) $say('WARN', 'This export is from ' . date('j M g:i A', $ts) . ': marks made in the old app after that are not in it. For them: a new export and this again.');
    exit(0);
}
