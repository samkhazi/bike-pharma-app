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

/** The owner's own links of a sheet name (Link name) in one sheet table, the newest month first: [name key => user_id]. */
function bs_sheet_links(PDO $db, string $table): array {
    $mine = [];
    try {
        if ($table === 'incentive_sheets') bs_sheet_table($db);
        foreach (qall('SELECT month, rows_json FROM ' . $table . ' ORDER BY month DESC') as $s) {
            foreach (json_decode((string)$s['rows_json'], true) ?: [] as $r) {
                $k = bs_name_key((string)($r['name'] ?? ''));
                if ($k !== '' && empty($r['auto']) && (int)($r['user_id'] ?? 0) > 0 && !isset($mine[$k])) $mine[$k] = (int)$r['user_id'];
            }
        }
    } catch (PDOException $e) { error_log($table . ' links: ' . $e->getMessage()); }
    return $mine;
}

/**
 * Links each row to a staff member: a link the owner made before for the same name (this month's earlier file or another
 * month) first, then the surest name match (at least half; two staff equally sure = not linked, the owner picks). A staff
 * member is linked to one row only. $rows: [['name' => ...], ...]; returns the rows with user_id (0 = not linked), auto and
 * sure (how much of the name matched, on a name linked by itself).
 */
function bs_sheet_match(PDO $db, string $month, array $rows, ?array $mine = null): array {
    $users = qall("SELECT id, name, status FROM users WHERE status = 'active' OR id IN (SELECT DISTINCT user_id FROM attendance WHERE attendance_date BETWEEN ? AND ?)",
        [$month . '-01', date('Y-m-t', strtotime($month . '-01'))]);
    $byId = [];
    foreach ($users as $u) $byId[(int)$u['id']] = $u;
    // the owner's own links of a name, the newest month first (this month's earlier file too); the salary sheet passes its own
    if ($mine === null) $mine = bs_sheet_links($db, 'incentive_sheets');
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

/* ---------------- the owner's amounts on the cards (Sam 3 Dec 15:56 IST) ---------------- */
/**
 * Sam 3 Dec 15:56 IST, November with the owner's Excel: "सुल्तान भाई का 8,000 ही था, तो वो कार्ड्स में भी 8,000 दिखाना है, वो टारगेट रीच
 * हो गया है उनका ... टारगेट वाइज ... ना कि ... अलग से मैच करके एक्स्ट्रा इंसेंटिव", and the page must not say that a sheet was
 * uploaded. So a month with the owner's amounts shows each person's amount as the incentive, worked into the parts: what the
 * system gives stays where it can, the difference is taken up by whole parts (the typed parts first, then the scored ones, the
 * parts part-earned, the other targets, attendance and on time last), so at most one part ends part-earned. A person with an
 * incentive type who is not on the sheet gets ₹0 (the sheet is what is paid); a person on the sheet with no incentive type gets
 * a card of one part; a name not linked to staff yet still gets its card, so the month's total is the sheet's.
 * $m: from, to, today, closed, shut (the shop's holidays), ov (the owner's teams).
 */
function bs_sheet_fit(PDO $db, array $rows, array $own, array $m): array {
    $pay = []; $note = []; $loose = []; $nameOf = [];
    foreach ($own as $r) {
        $uid = (int)($r['user_id'] ?? 0); $amt = max(0, (int)round((float)($r['amount'] ?? 0)));
        $n = trim((string)($r['remarks'] ?? ''));
        if ($uid > 0) { $pay[$uid] = ($pay[$uid] ?? 0) + $amt; $nameOf[$uid] = (string)($r['name'] ?? ''); if ($n !== '') $note[$uid] = $n; }
        elseif ($amt > 0) $loose[] = ['name' => (string)($r['name'] ?? ''), 'pay' => $amt, 'note' => $n];
    }
    $have = [];
    foreach ($rows as $r) $have[(int)$r['user_id']] = true;
    $add = [];
    foreach ($pay as $uid => $amt) if ($amt > 0 && !isset($have[$uid])) $add[] = $uid;
    if ($add) {
        $users = qall('SELECT * FROM users WHERE id IN (' . in_list($add) . ')', $add);
        $ids = array_map(function ($u) { return (int)$u['id']; }, $users);
        $map = bs_weekoff_map($db, $ids);
        $att = bs_attendance_rows($db, $ids, $m['from'], $m['to']);
        usort($users, function ($a, $b) { return strtolower((string)$a['name']) <=> strtolower((string)$b['name']); });
        foreach ($users as $u) {
            $sum = bs_inc_summary($u, $m['from'], $m['to'], $att[(int)$u['id']] ?? [], $map, $m['today'], $m['shut']);
            $rows[] = bs_staff_row((int)$u['id'], (string)$u['name'], (string)$u['department'], bs_user_team($u, $m['ov']), $sum);
        }
        foreach (array_diff($add, $ids) as $uid) {                         // a staff member no longer in the list: by the sheet's name
            $loose[] = ['name' => $nameOf[$uid], 'pay' => $pay[$uid], 'note' => $note[$uid] ?? ''];
            unset($pay[$uid]);
        }
    }
    foreach ($loose as $x) $rows[] = bs_staff_row(0, $x['name'], '', '', []) + ['pay' => $x['pay'], 'note' => $x['note']];
    foreach ($rows as $i => $r) {
        $uid = (int)$r['user_id'];
        $rows[$i] = bs_fit_row($r, $uid > 0 ? ($pay[$uid] ?? 0) : (int)($r['pay'] ?? 0), (bool)$m['closed']);
        $n = $uid > 0 ? ($note[$uid] ?? '') : (string)($r['note'] ?? '');
        unset($rows[$i]['pay']);
        if ($n !== '') $rows[$i]['note'] = mb_substr($n, 0, 120); else unset($rows[$i]['note']);
    }
    return $rows;
}

/** The card of a person with no incentive type (or a name of the sheet not linked to staff yet): one part, the month's amount. */
function bs_staff_row(int $uid, string $name, string $dept, string $team, array $sum): array {
    $label = $dept !== '' ? (function_exists('dept_label') ? dept_label($dept) : ucwords(str_replace('_', ' ', $dept))) : 'Staff';
    return ['user_id' => $uid, 'name' => $name, 'department' => $dept, 'scheme' => 'staff', 'scheme_label' => $label, 'group' => 'other', 'chip' => 'other',
        'team' => $team, 'link' => null, 'counter' => null, 'targets' => [],
        'kpis' => [['key' => 'month', 'label' => 'Monthly incentive', 'max' => 0, 'help' => 'This role\'s incentive for the month.', 'src' => 'sheet', 'rule' => 'sheet',
            'input' => null, 'by' => null, 'value' => null, 'amount' => 0, 'pace' => null, 'pace_amount' => null, 'reach' => 0.0, 'status' => 'done', 'text' => '',
            'warn' => '', 'hint' => '', 'typed' => null, 'fixable' => false, 'need' => '']],
        'max' => 0, 'total' => 0, 'pace_total' => null, 'to_type' => ['manager' => 0, 'owner' => 0],
        'counts' => ['lost' => 0, 'behind' => 0, 'risk' => 0, 'link' => 0, 'miss' => 0, 'err' => 0], 'gate' => ['state' => 'off', 'text' => ''],
        'attendance' => bs_att_out($sum),
        'details' => ['repeat' => [], 'comebacks' => [], 'vehicles' => 0, 'rated' => 0, 'five' => 0, 'jobs' => [], 'back' => [], 'back_days' => BS_BACK_DAYS, 'feedback_real' => bs_feedback_real()]];
}

/** What a card of one part (no incentive type) shows as its basis: the person's attendance of the month. */
function bs_fit_att_text(array $r): string {
    if ((int)($r['user_id'] ?? 0) <= 0) return 'Not linked to a staff member yet';
    $a = $r['attendance'] ?? []; $wd = (int)($a['working_days'] ?? 0) - (int)($a['upcoming'] ?? 0);
    if ($wd <= 0) return 'No attendance in the system this month';
    return 'Present ' . bs_num((float)($a['attended'] ?? 0)) . ' of ' . $wd . ' working days · ' . bs_plural((int)($a['late'] ?? 0), 'late day');
}

/**
 * One person's parts made to add up to $S (whole rupees), as bs_sheet_fit() says. Sam 4 Dec 00:38 IST ("किस बेसिस पे टारगेट रीच
 * हुआ है ... सिस्टम से डिटेक्ट करके ही शो करो"): each part keeps the system's own result (what happened this month, its bar and its
 * value), and says how it is paid: reached by the numbers, approved by management (paid although the numbers fell short),
 * or not paid this month. Nothing is made up: a target the numbers did not reach never says Reached.
 */
function bs_fit_row(array $r, int $S, bool $closed): array {
    $K = $r['kpis'] ?? []; $T = 0; $sys = []; $st0 = []; $max0 = [];
    foreach ($K as $i => $k) {
        $K[$i]['amount'] = (int)round((float)$k['amount']); $K[$i]['max'] = (int)round((float)$k['max']); $T += $K[$i]['amount'];
        $sys[$i] = $K[$i]['amount']; $st0[$i] = (string)($k['status'] ?? ''); $max0[$i] = $K[$i]['max'];
        unset($K[$i]['cut']);
    }
    // the order the difference goes: 0 typed, 1 scored, 2 part earned, 3 the other targets, 4 attendance and on time; a part
    // nobody is paid now (the feedback call ratings while the calls are not real) takes nothing
    $P = [];
    foreach ($K as $i => $k) $P[$i] = !empty($k['off']) ? 9 : (($k['src'] === 'attendance' || $k['src'] === 'punctuality') ? 4
        : (($k['status'] ?? '') === 'type' || $k['src'] === 'typed' ? 0 : ((($k['input'] ?? '') === 'score' || ($k['rule'] ?? '') === 'score') ? 1
        : ($k['amount'] > 0 && $k['amount'] < $k['max'] ? 2 : 3))));
    // a part whose rule pays a share (₹ each, a score, a share of the top) can be part-earned; a target part is all or nothing,
    // so the one part left part-earned is one of these when it can be
    $soft = function (array $k): bool { return in_array($k['rule'] ?? '', ['each', 'score', 'share', 'top', 'sheet', 'ml'], true); };
    $touched = [];
    foreach ($K as $i => $k) if (in_array($k['status'] ?? '', ['type', 'link', 'err', 'wait'], true)) $touched[$i] = true;   // nothing left to type or link
    // the part that takes the rest ($D) once the whole parts are set: a share part first, then this group's, then any other
    $rest = function (array $cand, int $p, bool $up) use (&$K, $P, $soft) {
        $best = null; $bestKey = null;
        foreach ($cand as $i => $v) {
            $key = [$soft($K[$i]) ? 0 : 1, $P[$i] === $p ? 0 : 1, $P[$i] >= 4 ? 1 : 0, $up ? $v : -$v];
            if ($best === null || $key < $bestKey) { $best = $i; $bestKey = $key; }
        }
        return $best;
    };
    $D = $S - $T;
    if ($D > 0) {
        for ($p = 0; $p <= 4 && $D > 0; $p++) {
            $room = [];
            foreach ($K as $i => $k) if ($P[$i] === $p && $k['max'] > $k['amount']) $room[$i] = $k['max'] - $k['amount'];
            if (!$room) continue;
            $pick = array_sum($room) <= $D ? array_keys($room) : bs_fit_pick($room, $D);
            foreach ($pick as $i) { $K[$i]['amount'] += $room[$i]; $D -= $room[$i]; $touched[$i] = true; }
            if ($D > 0 && count($pick) < count($room)) {
                $cand = [];
                foreach ($K as $i => $k) if ($P[$i] <= 4 && $k['max'] - $k['amount'] > $D) $cand[$i] = $k['max'] - $k['amount'];
                $j = $rest($cand, $p, true);
                if ($j !== null) { $K[$j]['amount'] += $D; $D = 0; $touched[$j] = true; }
            }
        }
        if ($D > 0 && $K) {                                                  // above the parts' max: the biggest part carries it
            $j = null;
            foreach ($K as $i => $k) if ($P[$i] < 4 && ($j === null || $k['max'] > $K[$j]['max'])) $j = $i;
            if ($j === null) $j = array_key_first($K);
            $K[$j]['max'] += $D; $K[$j]['amount'] += $D; $D = 0; $touched[$j] = true;
        }
    } elseif ($D < 0) {
        $D = -$D;
        for ($p = 0; $p <= 9 && $D > 0; $p++) {
            $got = [];
            foreach ($K as $i => $k) if ($P[$i] === $p && $k['amount'] > 0) $got[$i] = $k['amount'];
            if (!$got) continue;
            $pick = array_sum($got) <= $D ? array_keys($got) : bs_fit_pick($got, $D);
            foreach ($pick as $i) { $K[$i]['amount'] = 0; $D -= $got[$i]; $touched[$i] = true; }
            if ($D > 0 && count($pick) < count($got)) {
                $cand = [];
                foreach ($K as $i => $k) if ($k['amount'] > $D) $cand[$i] = $k['amount'];
                $j = $rest($cand, $p, false);
                if ($j !== null) { $K[$j]['amount'] -= $D; $D = 0; $touched[$j] = true; }
            }
        }
    }
    // the system's own result stays (its words, its value, its bar); here only how the part is paid: 'earned' = what the numbers
    // gave it, 'reached' = the numbers reached its target, 'measured' = the system has a result for it (not a score nobody gave,
    // not a part no one is paid now, not attendance a role does not need)
    $nR = 0; $nM = 0;
    foreach ($K as $i => $k) {
        if (array_key_exists('pace_amount', $k) && $k['pace_amount'] !== null) $K[$i]['pace_amount'] = $k['amount'];
        $got = (int)$k['amount']; $was = $sys[$i];
        $measured = $k['src'] !== 'sheet' && empty($k['off']) && empty($k['free']) && !in_array($st0[$i], ['type', 'wait', 'link', 'err'], true)
            && !(($k['rule'] ?? '') === 'score' && ($k['value'] ?? null) === null);
        $reached = $measured && $max0[$i] > 0 && $was >= $max0[$i];
        if ($measured) { $nM++; if ($reached) $nR++; }
        $K[$i]['earned'] = $was; $K[$i]['measured'] = $measured; $K[$i]['reached'] = $reached;
        unset($K[$i]['paid']);
        if ($k['src'] === 'sheet') $K[$i]['text'] = bs_fit_att_text($r);
        elseif ($st0[$i] === 'type') { $K[$i]['text'] = (string)($k['result'] ?? 'No score recorded this month'); $K[$i]['hint'] = ''; }
        if ($got > $was) { $K[$i]['status'] = 'mgmt'; $K[$i]['paid'] = 'Approved by management'; }
        elseif ($got < $was) { $K[$i]['status'] = $got > 0 ? 'part' : 'held'; $K[$i]['paid'] = $got > 0 ? 'Part of it paid this month' : 'Not paid this month'; }
        elseif ($closed && in_array($st0[$i], ['type', 'wait', 'lost'], true)) $K[$i]['status'] = 'miss';
        if (!$measured && $got === 0 && empty($K[$i]['paid']) && !in_array($K[$i]['status'] ?? '', ['off', 'err', 'link'], true)) $K[$i]['paid'] = 'Not paid this month';
        if (!($k['max'] > 0 && $got >= $k['max'])) unset($K[$i]['free']);
        if ($closed) $K[$i]['warn'] = '';
    }
    $r['kpis'] = array_values($K);
    $r['total'] = array_sum(array_column($r['kpis'], 'amount'));
    $r['max'] = array_sum(array_column($r['kpis'], 'max'));
    if (($r['pace_total'] ?? null) !== null) $r['pace_total'] = $r['total'];
    $r['to_type'] = ['manager' => 0, 'owner' => 0];
    $n = ['lost' => 0, 'behind' => 0, 'risk' => 0, 'link' => 0, 'miss' => 0, 'err' => 0];
    foreach ($r['kpis'] as $k) if (isset($n[$k['status']])) $n[$k['status']]++;
    $r['counts'] = $n;
    $r['gate'] = ['state' => 'off', 'text' => ''] + ($r['gate'] ?? []);
    $r['gate']['state'] = 'off'; $r['gate']['text'] = '';
    $r['fit'] = true;
    $r['reach'] = ['n' => $nR, 'of' => $nM];
    $r['state'] = $S <= 0 ? ['text' => 'Not paid this month', 'cls' => '', 'key' => 'unpaid']
        : ($nM === 0 ? ['text' => 'Monthly incentive', 'cls' => 'b', 'key' => 'paid']
        : ['text' => $nR . ' of ' . $nM . ' targets reached', 'cls' => $nR >= $nM ? 'g' : 'b', 'key' => $nR >= $nM ? 'full' : 'part']);
    return $r;
}

/** The keys of $val whose values add up closest to $D without going over (fewest parts on a tie). */
function bs_fit_pick(array $val, int $D): array {
    $keys = array_slice(array_keys($val), 0, 12); $n = count($keys);
    $best = []; $bestSum = -1;
    for ($mask = 1; $mask < (1 << $n); $mask++) {
        $sum = 0; $pick = [];
        for ($b = 0; $b < $n; $b++) if ($mask & (1 << $b)) { $sum += $val[$keys[$b]]; $pick[] = $keys[$b]; }
        if ($sum > $D) continue;
        if ($sum > $bestSum || ($sum === $bestSum && count($pick) < count($best))) { $bestSum = $sum; $best = $pick; }
    }
    return $best;
}
