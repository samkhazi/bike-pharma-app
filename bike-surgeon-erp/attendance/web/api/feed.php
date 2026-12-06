<?php
/**
 * Who is in the shop right now, for the ERP's Service floor on this server (Sam 6 Dec 2026, Cover access: Sultan gives Prasad's
 * parts push to Rihan and Sameer's mechanic floor to Ravi only while that person is away). Read only: nothing is changed.
 * POST {"phones": ["<10 digits>", ...]} (1 to 10 numbers) with the header X-Att-Key: <the key in the private folder's feed_key,
 * made by the server update; the same key as the incentives feed>. Only from this server itself, never through the front door.
 * The answer keeps the order of the numbers, per number: st = in (entry marked, no exit yet), left (exit marked), leave, week_off,
 * absent, not_yet (no entry yet, before the shift start + grace), none (no active staff has the number), two (more than one has
 * it); entry and exit as HH:MM. The same rules as the attendance admin's Today board (lib/board.php day_board).
 */
require __DIR__ . '/../lib/rules.php';
require __DIR__ . '/../lib/board.php';

if (PHP_SAPI !== 'cli') {
    $from = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || !in_array($from, ['127.0.0.1', '::1', '::ffff:127.0.0.1'], true) || isset($_SERVER['HTTP_X_BS_PROXY'])) fail('Not found.', 404);
}
$kf = app_private_dir() . '/feed_key';
$key = is_file($kf) ? trim((string)@file_get_contents($kf)) : '';
$got = PHP_SAPI === 'cli' ? (string)getenv('ATT_FEED_KEY') : (string)($_SERVER['HTTP_X_ATT_KEY'] ?? '');
if (strlen($key) < 32 || !hash_equals($key, $got)) fail('Not found.', 404);

$want = arg('phones', []);
if (!is_array($want) || !$want || count($want) > 10) fail('Give 1 to 10 numbers.');
$want = array_map(fn($p) => phone10(is_scalar($p) ? (string)$p : ''), array_values($want));

$board = day_board(system_admin(), today());
$byUser = [];
foreach ($board['list'] as $r) $byUser[(int)$r['user_id']] = $r;
$byPhone = [];
foreach (qall("SELECT id, mobile FROM users WHERE status = 'active'") as $u) {
    $p = phone10($u['mobile'] ?? '');
    if (strlen($p) === 10) $byPhone[$p][] = (int)$u['id'];
}
$hm = fn($t) => $t ? substr((string)$t, 0, 5) : null;
$out = [];
foreach ($want as $p) {
    $ids = strlen($p) === 10 ? ($byPhone[$p] ?? []) : [];
    if (count($ids) !== 1) { $out[] = ['st' => $ids ? 'two' : 'none']; continue; }
    $r = $byUser[$ids[0]] ?? null;
    if (!$r) { $out[] = ['st' => 'none']; continue; }
    if (!empty($r['entry'])) $st = empty($r['exit']) ? 'in' : 'left';
    else $st = ['leave' => 'leave', 'off' => 'week_off', 'absent' => 'absent', 'wait' => 'not_yet'][$r['kind']] ?? 'absent';
    $out[] = ['st' => $st, 'entry' => $hm($r['entry']), 'exit' => $hm($r['exit'])];
}
ok(['date' => today(), 'at' => date('H:i', now_ts()), 'people' => $out]);
