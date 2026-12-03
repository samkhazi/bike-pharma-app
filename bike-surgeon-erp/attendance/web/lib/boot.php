<?php
// PHP 7.4 support (the billing site runs 7.4)
if (!function_exists('str_starts_with')) {
    function str_starts_with($h, $n) { return $n === '' || strpos((string)$h, (string)$n) === 0; }
    function str_contains($h, $n) { return $n === '' || strpos((string)$h, (string)$n) !== false; }
}
/**
 * Bike Surgeon attendance (new, Nov 2026). Shared start for every page and API.
 * Private files (config, photos) live OUTSIDE the web folder; setup.sh writes the path into lib/private_path.php.
 */
if (!defined('APP_ACCESS')) define('APP_ACCESS', true);
// lib files are never opened directly from the web
if (PHP_SAPI !== 'cli' && str_starts_with(realpath($_SERVER['SCRIPT_FILENAME'] ?? '') ?: '', __DIR__)) { http_response_code(404); exit; }

const APP_VERSION = '1.0.0';

function app_private_dir(): string {
    static $d = null;
    if ($d !== null) return $d;
    $d = getenv('ATT_PRIVATE') ?: '';
    if ($d === '' && is_file(__DIR__ . '/private_path.php')) $d = (string)include __DIR__ . '/private_path.php'; // written by setup.sh
    if ($d === '') $d = dirname(__DIR__, 2) . '/attendance-private';
    return $d = rtrim($d, '/');
}

function app_config(): array {
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $f = app_private_dir() . '/config.php';
    if (!is_file($f)) { http_response_code(500); exit('Setup not finished: config.php missing.'); }
    $cfg = include $f;
    return $cfg;
}

date_default_timezone_set(app_config()['tz'] ?? 'Asia/Kolkata');

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = app_config()['db'];
    $pdo = new PDO($c['dsn'], $c['user'] ?? null, $c['pass'] ?? null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    if (str_starts_with($c['dsn'], 'mysql')) $pdo->exec("SET time_zone = '+05:30'");
    return $pdo;
}

function is_sqlite(): bool { return db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'; }

/** Now (tests can freeze time with ATT_NOW='2026-11-17 10:20:00'). */
function now_ts(): int { $n = getenv('ATT_NOW'); return $n ? strtotime($n) : time(); }
function today(): string { return date('Y-m-d', now_ts()); }
function now_dt(): string { return date('Y-m-d H:i:s', now_ts()); }

function q(string $sql, array $p = []): PDOStatement { $st = db()->prepare($sql); $st->execute($p); return $st; }
function q1(string $sql, array $p = []) { $r = q($sql, $p)->fetch(); return $r ?: null; }
function qv(string $sql, array $p = []) { $v = q($sql, $p)->fetchColumn(); return $v === false ? null : $v; }
function qall(string $sql, array $p = []): array { return q($sql, $p)->fetchAll(); }
function in_list(array $ids): string { return implode(',', array_fill(0, max(1, count($ids)), '?')); }

function insert(string $table, array $row): int {
    $cols = array_keys($row);
    q("INSERT INTO $table (" . implode(',', $cols) . ') VALUES (' . in_list($cols) . ')', array_values($row));
    return (int)db()->lastInsertId();
}
function update(string $table, array $row, string $where, array $wp): void {
    $set = implode(',', array_map(fn($c) => "$c = ?", array_keys($row)));
    q("UPDATE $table SET $set WHERE $where", array_merge(array_values($row), $wp));
}

/* ---------------- settings ---------------- */
const SETTING_DEFAULTS = [
    'office_latitude' => '14.47387', 'office_longitude' => '75.88722', 'office_radius' => '150',
    'block_distance' => '500',          // farther than this and not on shop internet = entry refused
    'shop_ips' => '',                   // shop internet IPs, comma separated: on these, GPS is not needed
    'face_threshold' => '0.50',         // lower = stricter face match; 0.50 at most (Sam 3 Dec: another person's face marked at 0.60, see face_match)
    'blink_check' => '0',               // Sam 1 Dec: marks at once, like the old app (no blink); Admin > Settings turns it on
    'one_phone' => '1',
    'grace_minutes' => '15',
    'flat_from' => '11:15', 'flat_to' => '13:15',
    'late_free' => '2',
    'late_pcts' => '10,20,30,50,60,70,80',  // 3rd, 4th ... late; after the list = 100
    'offline_hours' => '6',
    'report_email' => '', 'daily_report_time' => '21:00', 'absent_alert_time' => '11:00',
    'weekoff_start' => '2026-11-13',
    'inc_att_gate' => '0',              // a whole-month cut: present on fewer than this % of the working days = no incentive that month; 0 = off
                                        // (Sam 2 Dec 9:35 IST: off, each part pays what it reached; attendance stays its own part)
    'inc_feedback_real' => '0',         // Sam 2 Dec 9:46 IST: the billing's feedback calls are not real calls now: the rating parts pay nothing until 1
    'inc_svc_target' => '1200000', 'inc_svc_amount' => '5000',   // the service manager's monthly target (paid service bills; Sam 2 Dec 10:14 IST: ₹12 lakh) and the amount at 100% (the owner's sheet, 10:23 IST: ₹5,000)
    'inc_ml_start' => '500000',         // the Moto Lab sales (with GST, as the Sales Report) where its sales incentive starts (Sam 2 Dec 15:59 IST: the ₹5 lakh target)
];

function setting(string $k): string {
    static $all = null;
    if ($all === null) {
        $all = [];
        try { foreach (qall('SELECT setting_key, setting_value FROM system_settings') as $r) $all[$r['setting_key']] = $r['setting_value']; }
        catch (PDOException $e) {}
    }
    return (string)($all[$k] ?? SETTING_DEFAULTS[$k] ?? '');
}
function setting_save(string $k, string $v): void {
    $id = qv('SELECT id FROM system_settings WHERE setting_key = ?', [$k]);
    if ($id) update('system_settings', ['setting_value' => $v, 'updated_at' => now_dt()], 'id = ?', [$id]);
    else insert('system_settings', ['setting_key' => $k, 'setting_value' => $v, 'updated_at' => now_dt()]);
}

/* ---------------- http ---------------- */
function start_session(string $name): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    if (PHP_SAPI === 'cli') { $_SESSION = $_SESSION ?? []; return; }
    session_name($name);
    $life = 30 * 86400;
    ini_set('session.gc_maxlifetime', (string)$life);
    // only for the attendance pages (30 Nov: the app also opens on panel.bikesurgeon.online/attendance, next to the ERP)
    session_set_cookie_params(['lifetime' => $life, 'path' => '/attendance/', 'secure' => !empty($_SERVER['HTTPS']), 'httponly' => true, 'samesite' => 'Lax']);
    session_start();
}

function json_out($data, int $code = 200): never {
    if (PHP_SAPI !== 'cli') { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); }
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function ok(array $data = []): never { json_out(['ok' => true] + $data); }
function fail(string $msg, int $code = 400, array $extra = []): never { json_out(['ok' => false, 'message' => $msg] + $extra + ($GLOBALS['FAIL_ALSO'] ?? []), $code); }
/** Fields every later fail() answer of this request carries too (the shop screen: the new face was saved before the mark failed). */
function fail_also(array $extra): void { $GLOBALS['FAIL_ALSO'] = $extra + ($GLOBALS['FAIL_ALSO'] ?? []); }

function input(): array {
    static $in = null;
    if ($in !== null) return $in;
    $in = $_POST;
    $raw = getenv('ATT_INPUT') ?: (PHP_SAPI === 'cli' ? '' : file_get_contents('php://input'));
    if ($raw !== '' && ($j = json_decode($raw, true)) && is_array($j)) $in = $j + $in;
    $in += $_GET;
    return $in;
}
function arg(string $k, $def = null) { $v = input()[$k] ?? $def; return is_string($v) ? trim($v) : $v; }

/** Only our own pages may call the API (they send this header; other sites cannot). */
function require_app_header(): void {
    if (PHP_SAPI === 'cli') return;
    if (($_SERVER['HTTP_X_APP'] ?? '') !== 'bs-att') fail('Bad request', 400);
}

/** Sam 30 Nov: the attendance opens on panel.bikesurgeon.online/attendance. The front door there passes each request on to
 *  this app on the same server and says who the visitor is, with a key only the two of them know (proxy_key in the private
 *  folder, made by the server update; the same key is in the front door's .env). */
function via_front_door(): bool {
    static $ok = null;
    if ($ok !== null) return $ok;
    $got = (string)($_SERVER['HTTP_X_BS_PROXY'] ?? '');
    $f = app_private_dir() . '/proxy_key';
    $key = ($got !== '' && is_file($f)) ? trim((string)file_get_contents($f)) : '';
    return $ok = (strlen($key) >= 32 && hash_equals($key, $got));
}

function client_ip(): string {
    $fd = via_front_door() ? trim((string)($_SERVER['HTTP_X_BS_CLIENT_IP'] ?? '')) : '';
    if ($fd !== '' && filter_var($fd, FILTER_VALIDATE_IP)) return $fd;
    $ip = $_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['REMOTE_ADDR'] ?? (getenv('ATT_IP') ?: '');
    return trim(explode(',', $ip)[0]);
}

function phone10($p): string { $d = preg_replace('/\D/', '', (string)$p); return strlen($d) >= 10 ? substr($d, -10) : $d; }

function audit(string $who, string $what, string $detail = ''): void {
    try { insert('audit_log', ['at' => now_dt(), 'who' => mb_substr($who, 0, 100), 'what' => mb_substr($what, 0, 100), 'detail' => mb_substr($detail, 0, 2000)]); }
    catch (Throwable $e) { error_log('audit: ' . $e->getMessage()); }
}

/** Simple lockout: 5 wrong tries in 15 minutes. */
function login_blocked(string $key): bool {
    $since = date('Y-m-d H:i:s', now_ts() - 900);
    return (int)qv('SELECT COUNT(*) FROM login_attempts WHERE k = ? AND at > ? AND ok = 0', [$key, $since]) >= 5;
}
function login_note(string $key, bool $ok): void {
    insert('login_attempts', ['k' => $key, 'at' => now_dt(), 'ok' => $ok ? 1 : 0, 'ip' => client_ip()]);
    if ($ok) q('DELETE FROM login_attempts WHERE k = ? AND ok = 0', [$key]);
}

/* Sam 3 Dec 20:53 IST ("database me bcrypt ... normal password, text passwords"): a password put in the database by hand
 * works as typed there: plain text or a bcrypt hash from a generator ($2a$, $2b$ or $2y$; PHP's own check reads them all).
 * '!' or empty = no password yet. Sam's choice (3 Dec 20:58 IST, "Keep as readable text"): passwords are kept as readable
 * text: a new one is saved as typed, and an old bcrypt one becomes the typed text at its next good login. */
function pass_is_hash(string $s): bool { return (bool)preg_match('/^\$(2[abxy]\$\d\d\$|argon2id?\$)/', $s); }
function pass_ok(string $typed, $stored): bool {
    $stored = trim((string)$stored);
    if ($typed === '' || $stored === '' || $stored === '!') return false;
    return pass_is_hash($stored) ? password_verify($typed, $stored) : hash_equals($stored, trim($typed));
}
/** After a good login: an old bcrypt password is saved as the readable text just typed (a failure never stops the login). */
function pass_text(string $table, int $id, string $typed, $stored): void {
    if (!pass_is_hash(trim((string)$stored))) return;
    try { update($table, ['password' => trim($typed)], 'id = ?', [$id]); } catch (Throwable $e) { error_log('pass text: ' . $e->getMessage()); }
}

/* ---------------- photos (private, served through photo.php) ---------------- */
function save_photo(string $dataUrl, string $prefix): ?string {
    if (!preg_match('#^data:image/(jpeg|png|webp);base64,#', $dataUrl, $m)) return null;
    $bin = base64_decode(substr($dataUrl, strpos($dataUrl, ',') + 1), true);
    if ($bin === false || strlen($bin) < 500 || strlen($bin) > 1500000) return null;
    $rel = 'photos/' . date('Y-m', now_ts()) . '/' . $prefix . '_' . date('Ymd_His', now_ts()) . '_' . bin2hex(random_bytes(3)) . '.' . ($m[1] === 'jpeg' ? 'jpg' : $m[1]);
    $abs = app_private_dir() . '/' . $rel;
    if (!is_dir(dirname($abs))) mkdir(dirname($abs), 0750, true);
    return file_put_contents($abs, $bin) ? $rel : null;
}

/* profile photo = first face photo of the staff (old app photos are in photos/old-faces) */
function profile_photo_ids(): array {
    $o = [];
    foreach (qall("SELECT user_id, MIN(id) i FROM face_samples WHERE photo IS NOT NULL AND photo <> '' GROUP BY user_id") as $r) $o[(int)$r['user_id']] = (int)$r['i'];
    return $o;
}
function send_profile_photo(int $uid, int $size = 0): void {
    $path = qv("SELECT photo FROM face_samples WHERE user_id = ? AND photo IS NOT NULL AND photo <> '' ORDER BY id LIMIT 1", [$uid]);
    $abs = $path ? realpath(app_private_dir() . '/' . $path) : false;
    $root = realpath(app_private_dir() . '/photos');
    if (!$abs || !$root || !str_starts_with($abs, $root . DIRECTORY_SEPARATOR) || !is_file($abs)) { http_response_code(404); exit; }
    header('Cache-Control: private, max-age=2592000');
    // the shop screen asks for a small square (s=192, Sam 30 Nov: "very fast, all the photos"): made once, kept in photos/thumbs
    if ($size >= 64 && $size <= 400) {
        $th = $root . '/thumbs/' . $size . '_' . sha1($path) . '.jpg';
        if (!is_file($th)) photo_thumb($abs, $th, $size);
        if (is_file($th)) { header('Content-Type: image/jpeg'); header('Content-Length: ' . filesize($th)); readfile($th); exit; }
    }
    $ext = strtolower(pathinfo($abs, PATHINFO_EXTENSION));
    header('Content-Type: ' . ($ext === 'png' ? 'image/png' : ($ext === 'webp' ? 'image/webp' : 'image/jpeg')));
    readfile($abs); exit;
}
/* a square JPEG of the photo's middle, $size px; nothing when GD is missing or the photo is too big to open (the full photo is sent then) */
function photo_thumb(string $src, string $dst, int $size): void {
    if (!function_exists('imagecreatefromstring') || !function_exists('imagejpeg')) return;
    $info = @getimagesize($src);
    if (!$info || $info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > 16000000) return;
    $raw = @file_get_contents($src);
    $im = $raw === false ? false : @imagecreatefromstring($raw);
    if (!$im) return;
    $w = imagesx($im); $h = imagesy($im); $c = min($w, $h);
    $t = imagecreatetruecolor($size, $size);
    imagecopyresampled($t, $im, 0, 0, (int)(($w - $c) / 2), (int)(($h - $c) / 2), $size, $size, $c, $c);
    if (!is_dir(dirname($dst))) @mkdir(dirname($dst), 0750, true);
    $tmp = $dst . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (@imagejpeg($t, $tmp, 80)) @rename($tmp, $dst); else @unlink($tmp);
    imagedestroy($t); imagedestroy($im);
}

require_once __DIR__ . '/weekoff.php';
