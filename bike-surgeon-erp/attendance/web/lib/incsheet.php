<?php
/**
 * The owner's own incentive sheet for a month (Sam 2 Dec 16:28 IST, with the owner's November Excel: "what is there in excel
 * that much only i need in system, if not then give option name link it").
 * The owner uploads the Excel (SL no, employee name, remarks, incentive; read in the browser, rows sent here). The month then
 * shows the sheet's people with the sheet's amounts: these are what is paid. Each name is linked to a staff member by itself
 * (a link the owner made for the same name before wins); a name it cannot be sure of waits for the owner's Link name. The
 * system's own worked-out amount stays beside each name, only to look at. The sheet is kept in its own table (made here the
 * first time), and goes into the month's snapshot when the owner approves it.
 */
if (!defined('APP_ACCESS')) { die('Direct access not permitted'); }

const BS_SHEET_MAX_ROWS = 300;
const BS_SHEET_MAX_AMOUNT = 10000000;           // ₹1 crore: anything above is a wrong column
/** Words that say little about who it is: "MD", "Mohammed", "Syed", "New" (a new joinee) ... and a name's single letters. */
const BS_NAME_SKIP = ['md', 'mohammed', 'mohammad', 'mohamed', 'mohamad', 'muhammad', 'muhammed', 'mohd', 'syed', 'sayed', 'sk', 'shaik', 'shaikh', 'new', 'mr', 'mrs', 'ms', 'miss'];

function bs_sheet_table(PDO $db): void {
    static $done = false;
    if ($done) return;
    $sqlite = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $db->exec($sqlite
        ? 'CREATE TABLE IF NOT EXISTS incentive_sheets (month TEXT PRIMARY KEY, file_name TEXT, rows_json TEXT NOT NULL, total NUMERIC NOT NULL DEFAULT 0, uploaded_by TEXT, uploaded_at TEXT)'
        : 'CREATE TABLE IF NOT EXISTS incentive_sheets (month char(7) NOT NULL, file_name varchar(200) DEFAULT NULL, rows_json longtext NOT NULL,'
          . ' total decimal(12,2) NOT NULL DEFAULT 0, uploaded_by varchar(100) DEFAULT NULL, uploaded_at datetime DEFAULT NULL, PRIMARY KEY (month)) DEFAULT CHARSET=utf8mb4');
    $done = true;
}

/** The month's sheet as saved: ['month', 'file', 'by', 'at', 'rows' => [[sl, name, remarks, amount, user_id, auto], ...]] or null. */
function bs_sheet_get(PDO $db, string $month): ?array {
    try {
        bs_sheet_table($db);
        $st = $db->prepare('SELECT * FROM incentive_sheets WHERE month = ?');
        $st->execute([$month]);
        $r = $st->fetch(PDO::FETCH_ASSOC);
    } catch (PDOException $e) { error_log('incentive sheet: ' . $e->getMessage()); return null; }
    if (!$r) return null;
    $rows = json_decode((string)$r['rows_json'], true);
    if (!is_array($rows)) return null;
    return ['month' => $month, 'file' => (string)$r['file_name'], 'by' => (string)$r['uploaded_by'], 'at' => (string)$r['uploaded_at'], 'rows' => $rows];
}

function bs_sheet_put(PDO $db, string $month, string $file, array $rows, string $by): void {
    bs_sheet_table($db);
    $total = array_sum(array_map(function ($r) { return (float)$r['amount']; }, $rows));
    $json = json_encode(array_values($rows), JSON_UNESCAPED_UNICODE);
    $now = date('Y-m-d H:i:s', now_ts());
    $st = $db->prepare('SELECT month FROM incentive_sheets WHERE month = ?');
    $st->execute([$month]);
    if ($st->fetchColumn() !== false) $db->prepare('UPDATE incentive_sheets SET file_name = ?, rows_json = ?, total = ?, uploaded_by = ?, uploaded_at = ? WHERE month = ?')->execute([$file, $json, $total, $by, $now, $month]);
    else $db->prepare('INSERT INTO incentive_sheets (month, file_name, rows_json, total, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?)')->execute([$month, $file, $json, $total, $by, $now]);
}

/** Only the links of rows (keeps who uploaded the file and when). */
function bs_sheet_put_rows(PDO $db, string $month, array $rows): void {
    bs_sheet_table($db);
    $db->prepare('UPDATE incentive_sheets SET rows_json = ? WHERE month = ?')->execute([json_encode(array_values($rows), JSON_UNESCAPED_UNICODE), $month]);
}

function bs_sheet_delete(PDO $db, string $month): void {
    bs_sheet_table($db);
    $db->prepare('DELETE FROM incentive_sheets WHERE month = ?')->execute([$month]);
}

/* ---------------- names ---------------- */
function bs_name_tokens(string $n): array {
    $w = preg_split('/\s+/', strtolower(trim((string)preg_replace('/[^a-z]+/i', ' ', $n)))) ?: [];
    $keep = array_values(array_filter($w, function ($x) { return strlen($x) >= 2 && !in_array($x, BS_NAME_SKIP, true); }));
    return $keep ?: array_values(array_filter($w, function ($x) { return strlen($x) >= 2; }));
}
/** The sheet's name as a key: its words, lower case (the owner's link for a name is kept by it). */
function bs_name_key(string $n): string {
    return implode(' ', preg_split('/\s+/', strtolower(trim((string)preg_replace('/[^a-z]+/i', ' ', $n)))) ?: []);
}
/** Two words of names that are the same name: equal, one the start of the other, one or two letters apart ("Mehek" /
 *  "Mehak", "Ragu" / "Raghu", "Varoun" / "Varun"), or the same sound ("Suhil" / "Suheel"). */
function bs_word_like(string $a, string $b): bool {
    if ($a === $b) return true;
    $la = strlen($a); $lb = strlen($b); $mn = min($la, $lb);
    if ($mn >= 4 && (strpos($a, $b) === 0 || strpos($b, $a) === 0)) return true;
    if ($mn >= 4 && levenshtein($a, $b) / max($la, $lb) <= 0.25) return true;
    if ($mn >= 3) { $ma = metaphone($a); if (strlen($ma) >= 2 && $ma === metaphone($b)) return true; }
    return false;
}
/** How sure a sheet name is a staff name, 0..1: words alike over the words of the longer name; the first word of the sheet's
 *  name must be one of them ("Ravi Kumar" = "Ravi r" 0.5, "Mohammed Bilal" = "Mohammed bilal" 1). */
function bs_name_score(array $ts, array $tu): float {
    if (!$ts || !$tu) return 0.0;
    $hit = 0; $used = []; $first = false;
    foreach ($ts as $i => $a) foreach ($tu as $j => $b) {
        if (isset($used[$j]) || !bs_word_like($a, $b)) continue;
        $hit++; $used[$j] = true; if ($i === 0) $first = true;
        break;
    }
    return $first ? $hit / max(count($ts), count($tu)) : 0.0;
}

/**
 * Links each row to a staff member: a link the owner made before for the same name (this month's earlier file or another
 * month) first, then the surest name match (at least half; two staff equally sure = not linked, the owner picks). A staff
 * member is linked to one row only. $rows: [['name' => ...], ...]; returns the rows with user_id (0 = not linked), auto and
 * sure (how much of the name matched, on a name linked by itself).
 */
function bs_sheet_match(PDO $db, string $month, array $rows): array {
    $users = qall("SELECT id, name, status FROM users WHERE status = 'active' OR id IN (SELECT DISTINCT user_id FROM attendance WHERE attendance_date BETWEEN ? AND ?)",
        [$month . '-01', date('Y-m-t', strtotime($month . '-01'))]);
    $byId = [];
    foreach ($users as $u) $byId[(int)$u['id']] = $u;
    // the owner's own links of a name, the newest month first (this month's earlier file too)
    $mine = [];
    try {
        bs_sheet_table($db);
        foreach (qall('SELECT month, rows_json FROM incentive_sheets ORDER BY month DESC') as $s) {
            foreach (json_decode((string)$s['rows_json'], true) ?: [] as $r) {
                $k = bs_name_key((string)($r['name'] ?? ''));
                if ($k !== '' && empty($r['auto']) && (int)($r['user_id'] ?? 0) > 0 && !isset($mine[$k])) $mine[$k] = (int)$r['user_id'];
            }
        }
    } catch (PDOException $e) { error_log('incentive sheet links: ' . $e->getMessage()); }
    $taken = [];
    foreach ($rows as $i => $r) {
        $rows[$i]['user_id'] = 0; $rows[$i]['auto'] = true; unset($rows[$i]['sure']);
        $k = bs_name_key((string)$r['name']);
        if (isset($mine[$k]) && !isset($taken[$mine[$k]]) && (isset($byId[$mine[$k]]) || user_row($mine[$k]))) {
            $rows[$i]['user_id'] = $mine[$k]; $rows[$i]['auto'] = false; $taken[$mine[$k]] = true;
        }
    }
    $cand = [];
    foreach ($rows as $i => $r) {
        if ($r['user_id'] > 0) continue;
        $ts = bs_name_tokens((string)$r['name']); $list = [];
        foreach ($users as $u) { $s = bs_name_score($ts, bs_name_tokens((string)$u['name'])); if ($s >= 0.5) $list[] = [(int)$u['id'], $s]; }
        usort($list, function ($a, $b) { return $b[1] <=> $a[1]; });
        if ($list) $cand[$i] = $list;
    }
    uasort($cand, function ($a, $b) { return $b[0][1] <=> $a[0][1]; });      // the surest rows pick first
    foreach ($cand as $i => $list) {
        $free = array_values(array_filter($list, function ($c) use ($taken) { return !isset($taken[$c[0]]); }));
        if (!$free) continue;
        if (isset($free[1]) && abs($free[1][1] - $free[0][1]) < 1e-9) continue;   // two staff equally sure: the owner picks
        $rows[$i]['user_id'] = $free[0][0]; $rows[$i]['sure'] = round($free[0][1], 2); $taken[$free[0][0]] = true;
    }
    return $rows;
}

/** The sheet as the page shows it, with each linked person's name and the system's own amount (from $sysRows). */
function bs_sheet_view(PDO $db, string $month, array $sysRows): ?array {
    $s = bs_sheet_get($db, $month);
    if (!$s) return null;
    $sys = [];
    foreach ($sysRows as $r) $sys[(int)$r['user_id']] = $r;
    $out = []; $total = 0.0; $linked = 0; $sysTotal = 0.0;
    foreach ($s['rows'] as $i => $r) {
        $uid = (int)($r['user_id'] ?? 0);
        $u = $uid > 0 ? user_row($uid) : null;
        if (!$u) $uid = 0;
        $x = $sys[$uid] ?? null;
        $out[] = ['i' => $i, 'sl' => (string)($r['sl'] ?? ''), 'name' => (string)$r['name'], 'remarks' => (string)($r['remarks'] ?? ''), 'amount' => (float)$r['amount'],
            'user_id' => $uid, 'user_name' => $u ? (string)$u['name'] : '', 'auto' => !empty($r['auto']),
            'check' => $uid > 0 && !empty($r['auto']) && isset($r['sure']) && (float)$r['sure'] < 1,      // only part of the name matched
            'sys' => $x ? ['total' => (int)$x['total'], 'max' => (int)$x['max'], 'label' => (string)$x['scheme_label']] : null];
        $total += (float)$r['amount'];
        if ($uid > 0) { $linked++; if ($x) $sysTotal += (int)$x['total']; }
    }
    return ['file' => $s['file'], 'by' => $s['by'], 'at' => $s['at'], 'rows' => $out, 'total' => $total, 'count' => count($out),
        'linked' => $linked, 'unlinked' => count($out) - $linked, 'checks' => count(array_filter($out, function ($r) { return $r['check']; })), 'sys_total' => $sysTotal];
}

/** Clean rows from the browser: [[sl, name, remarks, amount], ...] (the owner's Excel as read on the page). */
function bs_sheet_clean(array $in): array {
    if (!$in) fail('No names were found in the file');
    if (count($in) > BS_SHEET_MAX_ROWS) fail('Too many rows (more than ' . BS_SHEET_MAX_ROWS . ')');
    $rows = [];
    foreach ($in as $r) {
        if (!is_array($r)) fail('The rows of the file could not be read');
        $name = trim(preg_replace('/\s+/u', ' ', (string)($r['name'] ?? '')));
        if ($name === '') continue;
        $raw = str_replace([',', '₹', ' ', 'Rs', 'rs'], '', trim((string)($r['amount'] ?? '')));
        if ($raw !== '' && !is_numeric($raw)) fail('The incentive of ' . mb_substr($name, 0, 40) . ' is not a number: ' . mb_substr($raw, 0, 20));
        $amt = $raw === '' ? 0.0 : round((float)$raw, 2);
        if ($amt < 0 || $amt > BS_SHEET_MAX_AMOUNT) fail('The incentive of ' . mb_substr($name, 0, 40) . ' looks wrong: ' . $raw);
        $rows[] = ['sl' => mb_substr(trim((string)($r['sl'] ?? '')), 0, 12), 'name' => mb_substr($name, 0, 80),
            'remarks' => mb_substr(trim(preg_replace('/\s+/u', ' ', (string)($r['remarks'] ?? ''))), 0, 250), 'amount' => $amt];
    }
    if (!$rows) fail('No names were found in the file');
    return $rows;
}
