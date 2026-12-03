<?php
/**
 * Org chart + staff roles (Sam 3 Dec 16:55 IST, with the old app's org chart: "graph in org chart, flow diagram ... more
 * professional, more clean"; and with the Staff Edit department list: "not correct, Nagaraj is Bike Pharma Supervisor").
 * A role is not a department. Department stays as it is and still decides the incentives and the manager rights.
 * Role, Reports to and Extra roles (Staff > Edit, the NEW block of the Figma "Org chart (3 Dec)") only place a person on the
 * chart and show under the name. They are kept in their own table (staff_roles, made here the first time; the server update
 * makes it too). The list of roles is the first list below + the roles added with + New role (their own small table,
 * org_roles: not the settings, whose value column on the old database may be short).
 *
 * The chart, from the top:
 *   Directors    the owner logins
 *   cards        the other logins (managers, HR): a login's own staff row (same mobile) is that card, not a row
 *   lead cards   staff whose role is Supervisor or Manager, or anyone somebody reports to: a card with a team of its own
 *   team boxes   everybody else, under the card they report to: one box for each team (Mechanics, Service advisors,
 *                Washing, Bike Pharma, Moto Lab, Office)
 * A person comes under: their Reports to; else the Supervisor of their department; else the manager of their department
 * (the one their requests go to); else the Workshop manager for service advisors and washing, HR for the office; else
 * the Directors.
 */
if (!defined('APP_ACCESS')) { die('Direct access not permitted'); }

const ORG_ROLES = ['Director', 'Manager', 'Supervisor', 'HR', 'Senior mechanic', 'Mechanic', 'Electrician', 'Helper', 'Service advisor',
    'Counter', 'Store', 'Billing', 'Delivery', 'Cashier', 'Accounts', 'Washing', 'Cleaner', 'Parts handover', 'General'];
const ORG_LEADS = ['supervisor', 'manager'];   // these roles get a card of their own, with their department's staff under them
const ORG_EXTRA_MAX = 6;
/** Team colour of a department, and the box it goes in (the rest: Office). */
const ORG_DEPT_TEAM = ['mechanic' => 'workshop', 'service_advisor' => 'workshop', 'washing' => 'workshop', 'bs_pharma_warriors' => 'pharma', 'motor_lab' => 'motolab'];
const ORG_DEPT_BOX = ['mechanic' => 'Mechanics', 'service_advisor' => 'Service advisors', 'washing' => 'Washing', 'bs_pharma_warriors' => 'Bike Pharma', 'motor_lab' => 'Moto Lab'];
const ORG_BOX_ORDER = ['Mechanics', 'Service advisors', 'Washing', 'Bike Pharma', 'Moto Lab', 'Office'];
const ORG_TEAM_ORDER = ['workshop', 'pharma', 'motolab', 'office', ''];
/** Team colour of a login's role. */
const ORG_ROLE_TEAM = ['mechanic_manager' => 'workshop', 'service_advisor' => 'workshop', 'washing_manager' => 'workshop', 'bs_pharma_manager' => 'pharma',
    'bike_pharma_manager' => 'pharma', 'motor_lab_manager' => 'motolab', 'hr' => 'office', 'accountant_manager' => 'office', 'cashier_manager' => 'office',
    'parts_manager' => 'office', 'cleaner_manager' => 'office', 'worker_manager' => 'office'];
/** A department with no manager login of its own comes under this login's role on the chart (the Figma: service advisors
 *  and washing under the Workshop manager, the office under HR). Only the chart: requests still go to the owner. */
const ORG_DEPT_HOME = ['service_advisor' => 'mechanic_manager', 'washing' => 'mechanic_manager', 'accountant' => 'hr', 'cashier' => 'hr', 'cleaner' => 'hr',
    'service_parts_handover' => 'hr', 'general' => 'hr', 'worker' => 'hr'];

function org_table(): void {
    static $done = false;
    if ($done) return;
    db()->exec(is_sqlite()
        ? 'CREATE TABLE IF NOT EXISTS staff_roles (user_id INTEGER PRIMARY KEY, job_role TEXT, reports_to TEXT, extra_roles TEXT, updated_by TEXT, updated_at TEXT)'
        : 'CREATE TABLE IF NOT EXISTS staff_roles (user_id int(11) NOT NULL, job_role varchar(60) DEFAULT NULL, reports_to varchar(20) DEFAULT NULL,'
          . ' extra_roles text DEFAULT NULL, updated_by varchar(120) DEFAULT NULL, updated_at datetime DEFAULT NULL, PRIMARY KEY (user_id)) DEFAULT CHARSET=utf8mb4');
    db()->exec(is_sqlite()
        ? 'CREATE TABLE IF NOT EXISTS org_roles (name TEXT PRIMARY KEY, added_by TEXT, added_at TEXT)'
        : 'CREATE TABLE IF NOT EXISTS org_roles (name varchar(60) NOT NULL, added_by varchar(120) DEFAULT NULL, added_at datetime DEFAULT NULL,'
          . ' PRIMARY KEY (name)) DEFAULT CHARSET=utf8mb4');
    $done = true;
}

/** user_id => ['job_role', 'reports_to' ('' | 'a:ID' a login | 'u:ID' a staff member), 'extra_roles' => [...]]. */
function staff_roles_all(): array {
    static $all = null;
    if ($all !== null) return $all;
    $all = [];
    try {
        org_table();
        foreach (qall('SELECT user_id, job_role, reports_to, extra_roles FROM staff_roles') as $r) {
            $x = json_decode((string)$r['extra_roles'], true);
            $all[(int)$r['user_id']] = ['job_role' => (string)$r['job_role'], 'reports_to' => (string)$r['reports_to'],
                'extra_roles' => is_array($x) ? array_values(array_filter($x, 'is_string')) : []];
        }
    } catch (PDOException $e) { error_log('staff roles: ' . $e->getMessage()); }
    return $all;
}
function staff_role_of(int $uid): array { return staff_roles_all()[$uid] ?? ['job_role' => '', 'reports_to' => '', 'extra_roles' => []]; }

function staff_role_save(int $uid, string $role, string $to, array $extra, string $by): void {
    org_table();
    $row = ['job_role' => $role !== '' ? $role : null, 'reports_to' => $to !== '' ? $to : null,
        'extra_roles' => $extra ? json_encode(array_values($extra), JSON_UNESCAPED_UNICODE) : null, 'updated_by' => mb_substr($by, 0, 120), 'updated_at' => now_dt()];
    if (qv('SELECT user_id FROM staff_roles WHERE user_id = ?', [$uid]) !== null) update('staff_roles', $row, 'user_id = ?', [$uid]);
    else insert('staff_roles', ['user_id' => $uid] + $row);
}

/** The list of roles (Staff > Edit > Role): the first list, then the roles added with + New role (oldest first). */
function org_roles(): array {
    static $list = null;
    if ($list !== null) return $list;
    $list = ORG_ROLES;
    $low = array_map('mb_strtolower', $list);
    try {
        org_table();
        foreach (qall('SELECT name FROM org_roles ORDER BY added_at, name') as $r) {
            $n = trim((string)$r['name']);
            if ($n === '' || in_array(mb_strtolower($n), $low, true)) continue;
            $list[] = $n; $low[] = mb_strtolower($n);
        }
    } catch (PDOException $e) { error_log('org roles: ' . $e->getMessage()); }
    return $list;
}
/** + New role: returns [the list, the name as kept]. The same name in other letters is the one already there. */
function org_role_add(string $name, string $by): array {
    $name = trim((string)preg_replace('/\s+/u', ' ', $name));
    if (mb_strlen($name) < 2 || mb_strlen($name) > 40) fail('Role name: 2 to 40 letters.');
    if (!preg_match("/^[\\p{L}\\p{N} &.\\/'()+-]+$/u", $name)) fail('Role name: letters, numbers and spaces only.');
    $name = mb_strtoupper(mb_substr($name, 0, 1)) . mb_substr($name, 1);
    $list = org_roles();
    foreach ($list as $r) if (mb_strtolower($r) === mb_strtolower($name)) return [$list, $r];
    if (count($list) >= 80) fail('The role list is full (80).');
    org_table();
    try { insert('org_roles', ['name' => $name, 'added_by' => mb_substr($by, 0, 120), 'added_at' => now_dt()]); }
    catch (PDOException $e) { error_log('org role add: ' . $e->getMessage()); fail('That role is already in the list (open Staff again to see it).'); }
    $list[] = $name;
    return [$list, $name];
}
/** A role from the form: '' or the list's own spelling of it. */
function org_clean_role($r): string {
    $r = trim((string)$r);
    if ($r === '') return '';
    foreach (org_roles() as $x) if (mb_strtolower($x) === mb_strtolower($r)) return $x;
    fail('Pick a role from the list (or add it with + New role).');
}
function org_is_lead(string $role): bool { return in_array(mb_strtolower($role), ORG_LEADS, true); }

/** login id => its own staff row id (same mobile, active staff). */
function org_login_rows(): array {
    static $map = null;
    if ($map !== null) return $map;
    $map = [];
    $staff = [];
    foreach (qall("SELECT id, mobile FROM users WHERE status = 'active' ORDER BY id") as $u) { $p = phone10($u['mobile']); if (strlen($p) === 10 && !isset($staff[$p])) $staff[$p] = (int)$u['id']; }
    foreach (qall('SELECT id, phone FROM admin_users WHERE is_active = 1 ORDER BY id') as $a) { $p = phone10($a['phone']); if (strlen($p) === 10 && isset($staff[$p])) $map[(int)$a['id']] = $staff[$p]; }
    return $map;
}

/** Check a Reports to for staff $uid (0 = a new staff member): '' | 'a:ID' (an active login) | 'u:ID' (active staff, not a loop). */
function org_check_to(int $uid, $to): string {
    $to = trim((string)$to);
    if ($to === '') return '';
    if (!preg_match('/^([au]):(\d+)$/', $to, $m)) fail('Pick who this person reports to.');
    $self = $uid ? user_row($uid) : null;
    $logins = org_login_rows();
    if ($m[1] === 'a') {
        $a = q1('SELECT * FROM admin_users WHERE id = ? AND is_active = 1', [(int)$m[2]]);
        if (!$a) fail('That login is switched off. Pick another name.');
        if ($self && is_self($a, $self)) fail('A person cannot report to their own login.');
    } else {
        $t = user_row((int)$m[2]);
        if (!$t || $t['status'] !== 'active') fail('Pick an active staff member for Reports to.');
        if ((int)$t['id'] === $uid) fail('A person cannot report to themself.');
    }
    if (!$uid) return $to;
    // the chain up from the new name must not come back to this person
    $roles = staff_roles_all(); $seen = []; $cur = $to;
    while (preg_match('/^([au]):(\d+)$/', $cur, $c)) {
        $sid = $c[1] === 'u' ? (int)$c[2] : ($logins[(int)$c[2]] ?? 0);
        if (!$sid || isset($seen[$sid])) break;
        if ($sid === $uid) fail('This makes a loop: that person already comes under ' . ($self['name'] ?? 'this person') . ' on the chart.');
        $seen[$sid] = 1;
        $cur = $roles[$sid]['reports_to'] ?? '';
    }
    return $to;
}

/** Extra roles from the form (a JSON list or comma separated): list spellings, no repeats, not the main role. */
function org_clean_extra($v, string $main): array {
    if (is_string($v)) { $j = json_decode($v, true); $v = is_array($j) ? $j : explode(',', $v); }
    $out = [];
    foreach ((array)$v as $r) {
        if (!is_string($r) || trim($r) === '') continue;
        $r = org_clean_role($r);
        if ($r !== $main && !in_array($r, $out, true)) $out[] = $r;
    }
    if (count($out) > ORG_EXTRA_MAX) fail('At most ' . ORG_EXTRA_MAX . ' extra roles.');
    return $out;
}

/** Short name in the circle: the first letters of the first two words. */
function org_initials(string $name): string {
    $w = preg_split('/\s+/u', trim($name)) ?: [];
    $s = '';
    foreach (array_slice(array_values(array_filter($w, 'strlen')), 0, 2) as $x) $s .= mb_strtoupper(mb_substr($x, 0, 1));
    return $s !== '' ? $s : '?';
}

/** The chart for this login (a manager sees their own team). */
function org_tree(array $ad): array {
    $admins = [];
    foreach (qall('SELECT id, name, role, phone FROM admin_users WHERE is_active = 1 ORDER BY id') as $a) $admins[(int)$a['id']] = $a;
    $staff = [];
    foreach (my_staff($ad) as $u) $staff[(int)$u['id']] = $u;
    $roles = staff_roles_all();
    $loginRow = org_login_rows();                       // login id => staff id
    $rowLogin = [];                                     // staff id => login id (the card that person is)
    foreach ($loginRow as $aid => $sid) if (!isset($rowLogin[$sid])) $rowLogin[$sid] = $aid;
    $today = [];
    foreach (day_board($ad, today())['list'] as $x) $today[(int)$x['user_id']] = $x;
    $roleOf = function (int $sid) use ($roles): string { return $roles[$sid]['job_role'] ?? ''; };

    // the node a Reports to points at: 'dir', 'a:ID' or 'u:ID' (null = nobody on this chart)
    $target = function (string $to) use ($admins, $staff, $rowLogin): ?string {
        if (!preg_match('/^([au]):(\d+)$/', $to, $m)) return null;
        $id = (int)$m[2];
        if ($m[1] === 'u') {
            if (isset($rowLogin[$id])) { $id = $rowLogin[$id]; }
            else return isset($staff[$id]) ? 'u:' . $id : null;
        }
        if (!isset($admins[$id])) return null;
        return $admins[$id]['role'] === 'owner' ? 'dir' : 'a:' . $id;
    };
    $firstLogin = function (string $role) use ($admins): ?int { foreach ($admins as $id => $a) if ($a['role'] === $role) return $id; return null; };

    // the lead of each department (Supervisor first, then Manager; the oldest record first)
    $deptLead = [];
    foreach (['supervisor', 'manager'] as $want)
        foreach ($staff as $sid => $u)
            if (!isset($rowLogin[$sid]) && mb_strtolower($roleOf($sid)) === $want && !isset($deptLead[$u['department']])) $deptLead[$u['department']] = $sid;

    $parent = [];
    foreach ($admins as $aid => $a) {
        if ($a['role'] === 'owner') continue;
        $sid = $loginRow[$aid] ?? 0;
        $p = $sid ? $target($roles[$sid]['reports_to'] ?? '') : null;
        $parent['a:' . $aid] = $p && $p !== 'a:' . $aid ? $p : 'dir';
    }
    foreach ($staff as $sid => $u) {
        if (isset($rowLogin[$sid])) continue;           // that person is a login's card (or a Director)
        $n = 'u:' . $sid;
        $p = $target($roles[$sid]['reports_to'] ?? '');
        if ($p === $n) $p = null;
        if (!$p && !org_is_lead($roleOf($sid)) && isset($deptLead[$u['department']]) && $deptLead[$u['department']] !== $sid) $p = 'u:' . $deptLead[$u['department']];
        if (!$p) { $m = manager_of($u); if ($m && isset($admins[(int)$m['id']])) $p = $admins[(int)$m['id']]['role'] === 'owner' ? 'dir' : 'a:' . (int)$m['id']; }
        if (!$p && array_key_exists((string)$u['department'], ORG_DEPT_HOME)) { $h = $firstLogin(ORG_DEPT_HOME[$u['department']]); if ($h) $p = 'a:' . $h; }
        $parent[$n] = $p ?: 'dir';
    }
    // a loop (A under B under A) is cut where it closes: that one goes under the Directors
    foreach (array_keys($parent) as $n) {
        $seen = []; $c = $n;
        while ($c !== 'dir' && isset($parent[$c])) {
            if (isset($seen[$c])) { $parent[$c] = 'dir'; break; }
            $seen[$c] = 1; $c = $parent[$c];
        }
        if ($c !== 'dir' && !isset($parent[$c])) $parent[$n] = 'dir';   // points at someone not on this chart
    }
    $kids = [];
    foreach ($parent as $n => $p) $kids[$p][] = $n;

    $person = function (int $sid) use ($staff, $roles, $today): array {
        $u = $staff[$sid]; $r = $roles[$sid] ?? ['job_role' => '', 'extra_roles' => []]; $t = $today[$sid] ?? null;
        $k = $t['kind'] ?? 'wait';
        $st = ['ok' => 'in', 'late' => 'late', 'absent' => 'absent', 'leave' => 'leave', 'off' => 'off'][$k] ?? 'wait';
        return ['uid' => $sid, 'name' => $u['name'], 'ini' => org_initials($u['name']), 'role' => $r['job_role'] !== '' ? $r['job_role'] : dept_label($u['department']),
            'extra' => $r['extra_roles'], 'dept' => dept_label($u['department']), 'st' => $st, 'time' => !empty($t['entry']) ? substr($t['entry'], 0, 5) : null,
            'status' => $t['status'] ?? '', 'att' => isset($t['att_id']) ? (int)$t['att_id'] : null, 'photo' => !empty($t['entry_photo'])];
    };
    $isIn = function (array $p): bool { return $p['st'] === 'in' || $p['st'] === 'late'; };

    // one card (a login or a lead) with everything under it
    $build = function (string $n) use (&$build, $kids, $admins, $staff, $roles, $loginRow, $person, $isIn, $roleOf, $ad): array {
        $cards = []; $boxes = []; $count = 0; $in = 0;
        foreach ($kids[$n] ?? [] as $k) {
            $sid = (int)substr($k, 2);
            if ($k[0] === 'a' || isset($kids[$k]) || org_is_lead($roleOf($sid))) {
                $c = $build($k); $cards[] = $c;
                $count += $c['staff'] + ($k[0] === 'u' ? 1 : 0);
                $in += $c['in'] + ($k[0] === 'u' && $c['me'] && $isIn($c['me']) ? 1 : 0);
            } else {
                $p = $person($sid);
                $boxes[ORG_DEPT_BOX[$staff[$sid]['department']] ?? 'Office'][] = $p + ['team' => ORG_DEPT_TEAM[$staff[$sid]['department']] ?? 'office'];
                $count++; if ($isIn($p)) $in++;
            }
        }
        usort($cards, function ($x, $y) {
            return [array_search($x['team'], ORG_TEAM_ORDER, true), $x['kind'] === 'lead', mb_strtolower($x['name'])]
                <=> [array_search($y['team'], ORG_TEAM_ORDER, true), $y['kind'] === 'lead', mb_strtolower($y['name'])];
        });
        // the card's own team first (a supervisor's own department box, then the others)
        $myTeam = $n[0] === 'a' ? (ORG_ROLE_TEAM[$admins[(int)substr($n, 2)]['role']] ?? '') : ($n[0] === 'u' ? (ORG_DEPT_TEAM[$staff[(int)substr($n, 2)]['department']] ?? 'office') : '');
        $order = ORG_BOX_ORDER;
        if ($myTeam !== '') usort($order, function ($x, $y) use ($boxes, $myTeam) {
            $tx = $x === 'Office' ? 'office' : ($boxes[$x][0]['team'] ?? ''); $ty = $y === 'Office' ? 'office' : ($boxes[$y][0]['team'] ?? '');
            return [$tx === $myTeam ? 0 : 1, array_search($x, ORG_BOX_ORDER, true)] <=> [$ty === $myTeam ? 0 : 1, array_search($y, ORG_BOX_ORDER, true)];
        });
        $out = [];
        foreach ($order as $title) {
            if (empty($boxes[$title])) continue;
            $list = $boxes[$title];
            usort($list, function ($x, $y) {   // seniors first, then by name
                return [stripos($x['role'], 'senior') === 0 ? 0 : 1, mb_strtolower($x['name'])] <=> [stripos($y['role'], 'senior') === 0 ? 0 : 1, mb_strtolower($y['name'])];
            });
            $team = $title === 'Office' ? 'office' : $list[0]['team'];
            $out[] = ['title' => $title, 'team' => $team, 'people' => array_map(function ($p) { unset($p['team']); return $p; }, $list)];
        }
        $node = ['id' => $n, 'cards' => $cards, 'boxes' => $out, 'staff' => $count, 'in' => $in];
        if ($n === 'dir') return $node;
        if ($n[0] === 'a') {
            $a = $admins[(int)substr($n, 2)];
            $sid = $loginRow[(int)$a['id']] ?? 0;
            $team = ORG_ROLE_TEAM[$a['role']] ?? '';
            if ($team === '' && $out) $team = $out[0]['team'];
            return $node + ['kind' => 'login', 'role_key' => $a['role'], 'name' => $a['name'], 'ini' => org_initials($a['name']), 'role' => ROLE_LABELS[$a['role']] ?? $a['role'],
                'badge' => null, 'team' => $team, 'uid' => $sid && isset($staff[$sid]) ? $sid : null, 'me' => $sid && isset($staff[$sid]) ? $person($sid) : null,
                'self' => (int)$a['id'] === (int)$ad['id']];
        }
        $sid = (int)substr($n, 2); $u = $staff[$sid]; $jr = $roleOf($sid);
        return $node + ['kind' => 'lead', 'name' => $u['name'], 'ini' => org_initials($u['name']),
            'role' => org_is_lead($jr) ? dept_label($u['department']) . ' ' . $jr : ($jr !== '' ? $jr : dept_label($u['department'])),
            'badge' => org_is_lead($jr) ? mb_strtoupper($jr) : null, 'team' => ORG_DEPT_TEAM[$u['department']] ?? 'office', 'uid' => $sid, 'me' => $person($sid), 'self' => false];
    };

    $root = $build('dir');
    // logins with nobody under them: managers and HR stay (for the owner, admin and HR), plain admin logins go
    $full = in_array($ad['role'], FULL_ROLES, true);
    $root['cards'] = array_values(array_filter($root['cards'], function ($c) use ($full) {
        return $c['kind'] !== 'login' || $c['staff'] > 0 || $c['self'] || ($full && $c['role_key'] !== 'admin');
    }));
    $dirs = [];
    foreach ($admins as $a) if ($a['role'] === 'owner') $dirs[] = ['name' => $a['name'], 'ini' => org_initials($a['name'])];
    $in = 0; foreach ($today as $t) if (!empty($t['entry'])) $in++;
    return ['date' => today(), 'total' => count($staff), 'in_today' => $in, 'directors' => $dirs, 'cards' => $root['cards'], 'boxes' => $root['boxes']];
}
