<?php
/**
 * The incentive month as a PDF (Sam 2 Dec 8:55 IST: a proper PDF of how much was reached, the strategy followed and what was
 * not done; Ganesh's with his staff, Sultan's with everyone under him, the service advisors, the Moto Lab). One file for
 * everybody, a team (its manager and the people in it), a role or one person: the month's state, the team's own numbers
 * (Bike Pharma sales against its target with the counter sale and the wholesale apart, and the counters; the Service job
 * cards and feedback; the Moto Lab sales), a bar chart of what each person earned, each person's parts (what is needed,
 * what happened, earned) and what was not done, then how each part is worked out. The numbers are the Incentives page's
 * (bs_incentive_sheet), so the PDF and the page always agree.
 */
if (!defined('APP_ACCESS')) { die('Direct access not permitted'); }
require_once __DIR__ . '/pdf.php';

const BSP_INK = [0.08, 0.08, 0.075], BSP_Y = [1, 0.8, 0], BSP_GREY = [0.42, 0.42, 0.42], BSP_LINE = [0.86, 0.86, 0.84], BSP_SOFT = [0.962, 0.962, 0.952],
    BSP_G = [0.10, 0.50, 0.24], BSP_O = [0.70, 0.40, 0.0], BSP_R = [0.75, 0.13, 0.12], BSP_W = [1, 1, 1], BSP_PALE = [0.8, 0.8, 0.8], BSP_B = [0.11, 0.30, 0.85];
const BSP_ROLES = ['service_manager' => 'Service manager', 'mechanic' => 'Service mechanics', 'advisor' => 'Service advisors', 'pharma_manager' => 'Bike Pharma manager', 'pharma_staff' => 'Bike Pharma counter staff',
    'motolab_manager' => 'Moto Lab manager', 'motolab_staff' => 'Moto Lab sales executives'];

/** [word, colour] of a part's state. */
function bsp_status(array $k): array {
    if (!empty($k['cut'])) return ['Cut: attendance', BSP_R];
    // Sam 4 Dec 00:38 IST: a month with the owner's amounts says how each part is paid (lib/incsheet.php bs_fit_row)
    if (!empty($k['paid'])) return [(string)$k['paid'], ($k['status'] ?? '') === 'mgmt' ? BSP_B : BSP_GREY];
    $m = ['done' => ['Reached', BSP_G], 'part' => ['Part', BSP_O], 'ok' => ['On track', BSP_G], 'risk' => ['At risk', BSP_O], 'behind' => ['Behind', BSP_O],
        'lost' => ['Lost', BSP_R], 'miss' => ['Not reached', BSP_R], 'type' => ['To type', BSP_O], 'link' => ['Not linked', BSP_O], 'wait' => ['Waiting', BSP_GREY], 'err' => ['Not read', BSP_O],
        'off' => ['Not counted', BSP_GREY]];
    if (!empty($k['free']) && ($k['status'] ?? '') === 'done') return ['Always paid', BSP_G];
    return $m[$k['status']] ?? ['', BSP_GREY];
}
function bsp_slug(string $s): string { return trim(strtolower(preg_replace('/[^A-Za-z0-9]+/', '-', $s) ?? ''), '-') ?: 'person'; }
function bsp_pct(float $a, float $b): int { return $b > 0 ? (int)floor(100 * $a / $b) : 0; }

/** [pdf bytes, file name] of a month's sheet for $scope: all | team:<key>|team:none | scheme:<key> | user:<id>. */
function bs_incentive_pdf(array $sheet, string $scope): array {
    $rows = $sheet['rows'] ?? []; $all = $rows; $teams = []; $leadOf = null;
    foreach ($sheet['teams'] ?? [] as $t) $teams[$t['key']] = $t;
    $mon = date('F Y', strtotime($sheet['month'] . '-01'));
    $team = null; $title = 'All staff'; $sub = ''; $file = 'all-staff'; $showTeams = [];
    if ($scope === 'all') $showTeams = array_keys($teams);
    elseif (preg_match('/^team:(\w+)$/', $scope, $m) && (isset(BS_TEAMS[$m[1]]) || $m[1] === 'none')) {
        $key = $m[1] === 'none' ? '' : $m[1];
        $rows = array_values(array_filter($rows, function ($r) use ($key) { return ($r['team'] ?? '') === $key; }));
        $title = $key === '' ? 'Other staff' : BS_TEAMS[$key]['label'] . ' team';
        $file = $key === '' ? 'no-team' : bsp_slug(BS_TEAMS[$key]['label']) . '-team';
        if (isset($teams[$key])) { $team = $teams[$key]; $showTeams = [$key]; if ($team['lead'] !== '') $sub = 'Manager: ' . $team['lead']; }
    } elseif (preg_match('/^scheme:(\w+)$/', $scope, $m) && isset(BSP_ROLES[$m[1]])) {
        $rows = array_values(array_filter($rows, function ($r) use ($m) { return $r['scheme'] === $m[1]; }));
        $title = BSP_ROLES[$m[1]]; $file = bsp_slug($title);
    } elseif (preg_match('/^user:(\d+)$/', $scope, $m)) {
        $rows = array_values(array_filter($rows, function ($r) use ($m) { return (int)$r['user_id'] === (int)$m[1]; }));
        if ($rows) {
            $r = $rows[0]; $title = $r['name']; $file = bsp_slug($r['name']);
            $sub = $r['scheme_label'] . (($r['team'] ?? '') !== '' && isset(BS_TEAMS[$r['team']]) ? ' · ' . BS_TEAMS[$r['team']]['label'] . ' team' : '');
            if (isset(BS_TEAMS[$r['team'] ?? '']) && BS_TEAMS[$r['team']]['lead'] === $r['scheme'] && isset($teams[$r['team']])) { $team = $teams[$r['team']]; $showTeams = [$r['team']]; $leadOf = $r['team']; }
        }
    } else fail('Pick what to download');
    if (!$rows) fail('Nobody in this list for ' . $mon . '.', 404);

    $approved = ($sheet['status'] ?? '') === 'approved'; $closed = !empty($sheet['closed']);
    $state = $approved ? ['APPROVED', 'by ' . preg_replace('/\s*\(.*\)$/', '', (string)($sheet['approved_by'] ?? '')) . (!empty($sheet['approved_at']) ? ' on ' . date('j M Y', strtotime($sheet['approved_at'])) : '') . ' · locked']
        : ($closed ? ['NOT APPROVED YET', 'month closed · the owner approves it'] : ['RUNNING MONTH', 'numbers so far · day ' . (int)$sheet['day'] . ' of ' . (int)$sheet['days']]);
    $made = date('j M Y, g:i A', now_ts());
    $p = new BsPdf('Incentives ' . $mon . ' - ' . $title, 'Bike Surgeon · Incentives · ' . $title . ' · ' . $mon . ' · made ' . $made);
    $W = $p->x1 - $p->x0;
    // the first page's band
    $p->rect(0, 0, BsPdf::W, 84, BSP_INK);
    $p->rect(0, 84, BsPdf::W, 3, BSP_Y);
    $p->text($p->x0, 25, 'BIKE SURGEON  ·  INCENTIVE REPORT', 8, true, BSP_Y);
    $p->text($p->x0, 53, $title, 20, true, BSP_W, 'L', 330);
    $p->text($p->x0, 71, $mon . ($sub !== '' ? '  ·  ' . $sub : ''), 10, false, BSP_PALE, 'L', 330);
    $p->text(370, 47, $state[0], 11, true, $approved ? BSP_Y : BSP_W, 'R', $p->x1 - 370);
    $p->text(370, 63, $state[1], 8, false, BSP_PALE, 'R', $p->x1 - 370);
    $p->onPage = function (BsPdf $q) use ($title, $mon) {
        $q->text($q->x0, 27, 'Bike Surgeon · Incentive report · ' . $title . ' · ' . $mon, 7.5, false, BSP_GREY, 'L', $q->x1 - $q->x0);
        $q->line($q->x0, 33, $q->x1, 33, BSP_LINE);
        $q->y = 46;
    };
    $p->y = 102;
    $p->text($p->x0, $p->y, 'Made ' . $made . ' from attendance, job cards, feedback calls, the bills, parts requests, the parts list and the Daily Order Sheet.', 7.5, false, BSP_GREY, 'L', $W);
    $p->y += 10;
    if (empty($sheet['feed']['ok']) && !$approved) {
        $p->y += 4;
        $p->para('The billing numbers could not be read when this was made (' . ($sheet['feed']['error'] ?? '') . '). Job cards, ratings, sales and the Moto Lab are missing below; attendance counts.', $p->x0, $W, 8.5, true, BSP_O);
    }

    // the tiles
    $tot = array_sum(array_column($rows, 'total')); $max = array_sum(array_column($rows, 'max'));
    $pace = !empty($sheet['pace']) ? array_sum(array_map(function ($r) { return $r['pace_total'] ?? $r['total']; }, $rows)) : null;
    $full = count(array_filter($rows, function ($r) { return $r['max'] > 0 && $r['total'] >= $r['max']; }));
    $none = count(array_filter($rows, function ($r) { return $r['total'] <= 0; }));
    $cut = count(array_filter($rows, function ($r) { return ($r['gate']['state'] ?? '') === 'cut'; }));
    $gp = (float)($sheet['gate_pct'] ?? 0); $fit = !empty($sheet['fitted']);
    if ($fit) {                                                       // Sam 4 Dec 00:38 IST: the incentive and the targets the system's numbers reached
        $rn = 0; $rof = 0; $every = 0; $paidN = 0;
        foreach ($rows as $r) {
            $rn += (int)($r['reach']['n'] ?? 0); $rof += (int)($r['reach']['of'] ?? 0); if ($r['total'] > 0) $paidN++;
            if ((int)($r['reach']['of'] ?? 0) > 0 && (int)$r['reach']['n'] >= (int)$r['reach']['of']) $every++;
        }
        $tiles = [[bs_inr($tot), 'incentive' . ($closed ? '' : ' so far') . ' for ' . $paidN . ($paidN === 1 ? ' person' : ' people') . (count($rows) > $paidN ? ' · ' . (count($rows) - $paidN) . ' not paid this month' : '')],
            [$rn . ' of ' . $rof, 'targets reached by the system\'s numbers (attendance, job cards, bills)']];
        if (count($rows) > 1) $tiles[] = [(string)$every, ($every === 1 ? 'person' : 'people') . ' reached every target'];
    } else $tiles = [[bs_inr($tot), ($closed ? 'earned' : 'earned so far') . ' of ' . bs_inr($max) . ' max (' . bsp_pct($tot, $max) . '%)' . ($pace !== null ? ' · ' . bs_inr($pace) . ' at this pace' : '')],
        [count($rows) . (count($rows) === 1 ? ' person' : ' people'), 'full ' . $full . ' · part ' . max(0, count($rows) - $full - $none) . ' · nothing ' . $none],
        [$gp > 0 ? (string)$cut : 'Off', $gp > 0 ? 'below ' . bs_num($gp) . '% attendance: no incentive this month' : 'no whole-month attendance cut']];
    if ($team && isset($team['sales'])) $tiles[] = [bsp_pct($team['sales'], $team['target']) . '%', 'Bike Pharma sales ' . bs_lakh($team['sales']) . ' of ' . bs_lakh($team['target']) . ' target'];
    elseif ($team && isset($team['job_cards'])) $tiles[] = !empty($team['svc']) ? [bs_lakh($team['svc']['sales']), 'service sales · ' . $team['job_cards'] . ' job cards · ' . $team['comebacks'] . ' comebacks']
        : [$team['job_cards'] . ' job cards', 'completed · ' . $team['comebacks'] . ' comebacks'];
    elseif ($team && isset($team['ml'])) $tiles[] = [bs_lakh($team['ml']['net']), 'Moto Lab sales ' . (!empty($team['ml']['gst_in']) ? 'with' : 'without') . ' GST, ' . bsp_pct($team['ml']['net'], $team['ml']['start']) . '% of ' . bs_lakh($team['ml']['start'])];
    $p->y += 8;
    $n = count($tiles); $gap = 8; $tw = ($W - $gap * ($n - 1)) / $n; $th = 54;
    foreach ($tiles as $i => [$big, $small]) {
        $x = $p->x0 + $i * ($tw + $gap);
        $p->rect($x, $p->y, $tw, $th, BSP_SOFT, BSP_LINE);
        $p->rect($x, $p->y, 3, $th, $i === 0 ? BSP_Y : BSP_INK);
        $p->text($x + 10, $p->y + 22, $big, 15, true, !$fit && $i === 2 && $gp > 0 && $cut > 0 ? BSP_R : BSP_INK, 'L', $tw - 16);
        foreach (array_slice($p->wrap($small, $tw - 16, 7.5), 0, 2) as $j => $l) $p->text($x + 10, $p->y + 36 + $j * 9.5, $l, 7.5, false, BSP_GREY);
    }
    $p->y += $th + 16;

    // the teams' own numbers
    foreach ($showTeams as $tk) if (isset($teams[$tk]) && $teams[$tk]['people'] > 0) bsp_team($p, $teams[$tk], $scope === 'all', $fit);

    // what each person earned (a manager's own file: the team's)
    if (count($rows) > 1) bsp_chart($p, $rows, $fit ? 'The incentive of each person' : 'What each person earned', $fit);
    elseif ($leadOf !== null) {
        $mates = array_values(array_filter($all, function ($r) use ($leadOf) { return ($r['team'] ?? '') === $leadOf; }));
        if (count($mates) > 1) bsp_chart($p, $mates, $fit ? 'The team: the incentive of each person' : 'The team: what each person earned', $fit);
    }

    // each person
    $p->need(170);
    $p->text($p->x0, $p->y + 12, $fit ? 'Each person: the parts of the incentive and the result behind each' : 'Each person: the parts of the incentive', 12, true, BSP_INK);
    $p->y += 22;
    $order = $rows;
    usort($order, function ($a, $b) {
        $la = isset(BS_TEAMS[$a['team'] ?? '']) && BS_TEAMS[$a['team']]['lead'] === $a['scheme'] ? 0 : 1;
        $lb = isset(BS_TEAMS[$b['team'] ?? '']) && BS_TEAMS[$b['team']]['lead'] === $b['scheme'] ? 0 : 1;
        return [array_search($a['team'] ?? '', array_keys(BS_TEAMS)) === false ? 9 : array_search($a['team'], array_keys(BS_TEAMS)), $la, $a['scheme'], strtolower($a['name'])]
            <=> [array_search($b['team'] ?? '', array_keys(BS_TEAMS)) === false ? 9 : array_search($b['team'], array_keys(BS_TEAMS)), $lb, $b['scheme'], strtolower($b['name'])];
    });
    foreach ($order as $r) bsp_person($p, $r, $closed);

    // how it is worked out
    bsp_rules($p, array_values(array_unique(array_column($rows, 'scheme'))), $gp, $fit);
    return [$p->out(), 'incentives-' . $sheet['month'] . '-' . $file . '.pdf'];
}

/** A team's own numbers: Bike Pharma sales against its target (counter sale, wholesale, job card parts) and the counters;
 *  the Service job cards and feedback; the Moto Lab sales (with GST) against its target (Settings, ₹5 lakh). */
function bsp_team(BsPdf $p, array $t, bool $withHead, bool $fit = false): void {
    $W = $p->x1 - $p->x0;
    $p->need(80);
    $p->text($p->x0, $p->y + 12, $t['key'] === '' ? 'Other staff' : $t['label'] . ' team', 12, true, BSP_INK);
    $p->text($p->x0, $p->y + 12, ($t['lead'] !== '' ? 'Manager ' . $t['lead'] . ' · ' : '') . $t['people'] . ' people · ' . bs_inr($t['total']) . ($fit ? ' incentive' : ' of ' . bs_inr($t['max'])),
        8.5, false, BSP_GREY, 'R', $W);
    $p->y += 18; $p->line($p->x0, $p->y, $p->x1, $p->y, BSP_LINE); $p->y += 8;
    if (!$t['lead_in'] && $t['key'] !== '') {
        $p->para(($t['key'] === 'service' ? ($t['lead'] !== '' ? $t['lead'] . ', the service manager: no incentive type yet (Staff: Service manager). ' : 'No service manager in this team yet. ') . 'The team below is worked out now.'
            : 'The manager' . ($t['lead'] !== '' ? ' (' . $t['lead'] . ')' : '') . ' has no incentive type set.'), $p->x0, $W, 8.5, false, BSP_O);
        $p->y += 2;
    }
    if (isset($t['sales'])) {                                        // Bike Pharma
        $s = (float)$t['sales']; $tv = max(1.0, (float)$t['target']); $pc = 100 * $s / $tv;
        $p->text($p->x0, $p->y + 10, 'Monthly sales target', 9.5, true, BSP_INK);
        $p->text($p->x0, $p->y + 10, bs_inr($s) . ' of ' . bs_inr($tv) . ' (' . (int)floor($pc) . '%)', 9.5, true, $pc >= 100 ? BSP_G : ($pc >= 90 ? BSP_O : BSP_R), 'R', $W);
        $p->y += 16;
        bsp_bar($p, $s, $tv, [[0.9 * $tv, '90%: ' . bs_lakh(0.9 * $tv) . ' (half)'], [$tv, '100%: ' . bs_lakh($tv) . ' (full)']]);
        $msg = $pc >= 100 ? 'Target reached.' : bs_inr($tv - $s) . ' more was needed for the full amount' . ($pc < 90 ? ', ' . bs_inr(0.9 * $tv - $s) . ' more for half.' : '.');
        $p->para('The Bike Pharma bills of the month (counter sale and wholesale, paid or on dealer credit, as the Sales Report). ' . $msg, $p->x0, $W, 8, false, BSP_GREY);
        $p->y += 4;
        if (!empty($t['types'])) {
            $T = $t['types'];
            $lines = [['Counter sale: customers (walk-in)', $T['regular'] ?? null], ['Counter sale: mechanics', $T['mechanic'] ?? null],
                ['Wholesale: paid', $T['wholesale'] ?? null], ['Wholesale: on dealer credit', $T['credit'] ?? null]];
            $cols = [[0, 210, 'CHANNEL', 'L'], [210, 60, 'BILLS', 'R'], [270, 100, 'SALES', 'R'], [380, $W - 380, 'SHARE OF THE SALES', 'L']];
            bsp_thead($p, $cols);
            $sum = max(1.0, $s);
            foreach ($lines as $i => [$label, $x]) {
                $v = (float)($x['sales'] ?? 0);
                bsp_trow($p, $cols, [$label, (string)(int)($x['bills'] ?? 0), bs_inr($v), ''], $i % 2 === 1);
                $p->rect($p->x0 + 382, $p->y - 10.5, ($W - 420) * min(1, $v / $sum), 6, BSP_Y);
                $p->text($p->x0 + 382 + ($W - 420) * min(1, $v / $sum) + 4, $p->y - 5, bsp_pct($v, $sum) . '%', 7, false, BSP_GREY);
            }
            bsp_trow($p, $cols, ['Bike Pharma sales (counts for the target)', (string)(int)($t['bills'] ?? 0), bs_inr($s), ''], false, true);
            if ($t['workshop'] !== null) bsp_trow($p, $cols, ['Job card parts (the workshop\'s, not counted)', '', bs_inr($t['workshop']), ''], false, false, BSP_GREY);
            $p->y += 6;
        }
        if (!empty($t['counters'])) {
            $p->need(40);
            $p->text($p->x0, $p->y + 10, 'The counters (each counter = its brands; its 2 staff share its sales and its target)', 9.5, true, BSP_INK);
            $p->y += 16;
            $cols = [[0, 50, 'COUNTER', 'L'], [50, 92, 'BRANDS', 'L'], [142, 118, 'STAFF', 'L'], [260, 62, 'AT COUNTER', 'R'], [322, 62, 'ON JOB CARDS', 'R'], [384, 58, 'TOTAL', 'R'],
                [442, 50, 'TARGET', 'R'], [492, $W - 492, '%', 'R']];
            bsp_thead($p, $cols);
            foreach ($t['counters'] as $i => $c) {
                $pc2 = bsp_pct($c['sales'], max(1, $c['target']));
                bsp_trow($p, $cols, ['Counter ' . $c['no'], $c['brands'], implode(' + ', $c['people']), bs_inr($c['counter']), bs_inr($c['workshop']), bs_inr($c['sales']), bs_lakh($c['target']), $pc2 . '%'],
                    $i % 2 === 1, false, null, [7 => $pc2 >= 100 ? BSP_G : BSP_R]);
            }
            $p->y += 6;
        }
        if (isset($t['margin']) && $t['margin'] !== null) { $p->para('Gross margin on the Bike Pharma bills: ' . bs_num($t['margin']) . '% (a part with no purchase price counts with no profit).', $p->x0, $W, 8, false, BSP_GREY); }
        $p->y += 10;
    } elseif (isset($t['job_cards'])) {                               // Service
        if (!empty($t['svc'])) {                                     // Sam 2 Dec 9:51 IST: the service sales, parts and labour
            $sv = $t['svc']; $tv = (float)($t['svc_target'] ?? 0);
            $p->text($p->x0, $p->y + 10, 'Service sales (paid job card bills)', 9.5, true, BSP_INK);
            $p->text($p->x0, $p->y + 10, bs_inr($sv['sales']) . ($tv > 0 ? ' of ' . bs_inr($tv) . ' (' . bsp_pct($sv['sales'], $tv) . '%)' : '') . ' · ' . $sv['bills'] . ' bills', 9.5, true, $tv > 0 ? ($sv['sales'] >= $tv ? BSP_G : BSP_R) : BSP_INK, 'R', $W);
            $p->y += 16;
            if ($tv > 0) bsp_bar($p, $sv['sales'], max($tv * 1.2, $sv['sales'] * 1.05), [[$tv, bs_lakh($tv) . ' target']], true);
            $p->para('Parts ' . bs_inr($sv['parts']) . ' · labour ' . bs_inr($sv['labour']) . ($sv['free'] ? ' · ' . $sv['free'] . ' free services' : '') . ($tv > 0 ? (!empty($sv['reached']) ? ' · target reached on ' . date('j M', strtotime($sv['reached'])) : '') : ' · the owner types the service target and the amount in Settings > Incentives') . '.', $p->x0, $W, 8, false, BSP_GREY);
            $p->y += 4;
        }
        $p->para('Completed job cards (made by the advisors): ' . $t['job_cards'] . (!empty($t['feedback_real']) ? ' · feedback calls answered: ' . $t['rated'] . ', with 5 stars: ' . $t['five'] . ' (' . bsp_pct($t['five'], max(1, $t['rated'])) . '%)' : ' · feedback calls not counted until they are verified')
            . ' · comebacks (back within ' . (int)($t['back_days'] ?? 15) . ' days): ' . $t['comebacks'] . '.', $p->x0, $W, 8.5, false, BSP_INK);
        $p->y += 10;
    } elseif (isset($t['ml'])) {                                      // The Moto Lab
        $net = (float)$t['ml']['net']; $st = (float)$t['ml']['start']; $mn = (float)$t['ml']['min']; $g = !empty($t['ml']['gst_in']) ? 'with GST' : 'without GST';
        $p->text($p->x0, $p->y + 10, 'Moto Lab sales ' . $g . (!empty($t['ml']['gst_in']) ? ' (as the Sales Report)' : ''), 9.5, true, BSP_INK);
        $p->text($p->x0, $p->y + 10, bs_inr($net) . ' of ' . bs_inr($st) . ' (' . bsp_pct($net, $st) . '%) · ' . $t['ml']['bills'] . ' paid bills', 9.5, true, $net >= $st ? BSP_G : BSP_R, 'R', $W);
        $p->y += 16;
        bsp_bar($p, $net, max($st * 1.35, $net * 1.05), $st > $mn ? [[$mn, bs_lakh($mn) . ' minimum'], [$st, bs_lakh($st) . ' incentive starts']] : [[$st, bs_lakh($st) . ' target: the incentive starts']], true);
        $p->para($net >= $st ? 'The target is reached: the sales incentive is earned, +Rs 1,000 for every full Rs 50,000 above ' . bs_lakh($st) . '.'
            : bs_inr($st - $net) . ' more sales (' . $g . ') were needed for the sales incentive.', $p->x0, $W, 8, false, BSP_GREY);
        $p->y += 10;
    } else $p->y += 4;
}
/** A progress bar of $v on a scale up to $top (or to $top × 1.1 when $top is the target), with marks. */
function bsp_bar(BsPdf $p, float $v, float $top, array $marks, bool $scaleIsTop = false): void {
    $W = $p->x1 - $p->x0; $scale = $scaleIsTop ? $top : max($top * 1.1, $v * 1.03);
    $p->rect($p->x0, $p->y, $W, 9, BSP_SOFT, BSP_LINE);
    $p->rect($p->x0, $p->y, $W * min(1, $v / $scale), 9, BSP_Y);
    $last = count($marks) - 1;
    foreach ($marks as $i => [$at, $label]) {                         // the first label ends at its mark, the others start at theirs
        $x = $p->x0 + $W * min(1, $at / $scale);
        $p->line($x, $p->y - 3, $x, $p->y + 12, BSP_INK, 0.8);
        $tw = $p->width(BsPdf::enc($label), 7);
        $lx = $i === 0 && $last > 0 ? $x - 3 - $tw : $x + 3;
        $p->text(min($p->x1 - $tw, max($p->x0, $lx)), $p->y + 20, $label, 7, false, BSP_GREY);
    }
    $p->y += 27;
}
function bsp_thead(BsPdf $p, array $cols): void {
    $W = $p->x1 - $p->x0;
    $p->need(30);
    $p->rect($p->x0, $p->y, $W, 14, BSP_INK);
    foreach ($cols as [$x, $w, $h, $al]) $p->text($p->x0 + $x + 4, $p->y + 9.6, $h, 6.8, true, BSP_W, $al, $w - 8);
    $p->y += 14;
}
/** One table row of single-line cells. */
function bsp_trow(BsPdf $p, array $cols, array $cells, bool $zebra, bool $bold = false, ?array $ink = null, array $colour = []): void {
    $W = $p->x1 - $p->x0;
    if ($p->room() < 15) { $p->add(); bsp_thead($p, $cols); }
    if ($zebra) $p->rect($p->x0, $p->y, $W, 15, BSP_SOFT);
    if ($bold) $p->line($p->x0, $p->y, $p->x1, $p->y, BSP_INK, 0.8);
    foreach ($cols as $i => [$x, $w, , $al]) $p->text($p->x0 + $x + 4, $p->y + 10.5, (string)($cells[$i] ?? ''), 8, $bold, $colour[$i] ?? ($ink ?? BSP_INK), $al, $w - 8);
    $p->y += 15;
}
/** What each person earned: a bar for each, against the person's maximum (everybody on one scale). */
function bsp_chart(BsPdf $p, array $rows, string $title = 'What each person earned', bool $fit = false): void {
    $W = $p->x1 - $p->x0;
    $p->need(60);
    $p->text($p->x0, $p->y + 12, $title, 12, true, BSP_INK);
    $p->text($p->x0, $p->y + 12, $fit ? 'yellow = the incentive of the month' : 'yellow = earned · green = full · grey = the most it could be', 7.5, false, BSP_GREY, 'R', $W);
    $p->y += 22;
    $list = $rows;
    usort($list, function ($a, $b) { return [$b['total'], $b['max'], $a['name']] <=> [$a['total'], $a['max'], $b['name']]; });
    $top = max(1, max(array_column($list, $fit ? 'total' : 'max')));
    $bx = $p->x0 + 160; $bw = $W - 160 - 100;
    foreach ($list as $i => $r) {
        $p->need(15);
        if ($i % 2 === 1) $p->rect($p->x0, $p->y, $W, 14, BSP_SOFT);
        $p->text($p->x0 + 4, $p->y + 10, $r['name'], 8, true, BSP_INK, 'L', 150);
        if (!$fit) $p->rect($bx, $p->y + 3.5, $bw * $r['max'] / $top, 7, [0.9, 0.9, 0.88]);
        $full = !$fit && $r['max'] > 0 && $r['total'] >= $r['max'];
        if ($r['total'] > 0) $p->rect($bx, $p->y + 3.5, $bw * ($fit ? $r['total'] : min($r['max'], $r['total'])) / $top, 7, $full ? BSP_G : BSP_Y);
        $cutp = ($r['gate']['state'] ?? '') === 'cut';
        $p->text($bx + $bw + 6, $p->y + 10, $cutp ? 'Rs 0 · attendance' : ($fit ? ($r['total'] > 0 ? bs_inr($r['total']) : 'Not paid this month') : bs_inr($r['total']) . ' of ' . bs_inr($r['max'])), 7.5, $cutp, $cutp ? BSP_R : BSP_INK, 'L', 94);
        $p->y += 14;
    }
    $p->y += 14;
}
/** One person: the head, the attendance, the parts table and what was not done. */
function bsp_person(BsPdf $p, array $r, bool $closed): void {
    $W = $p->x1 - $p->x0;
    $p->need(120);
    $p->rect($p->x0, $p->y, $W, 38, BSP_SOFT);
    $p->rect($p->x0, $p->y, 3, 38, BSP_Y);
    $p->text($p->x0 + 10, $p->y + 15, $r['name'], 12, true, BSP_INK, 'L', 330);
    $bits = [$r['scheme_label']];
    if (!empty($r['counter'])) $bits[] = 'Counter ' . $r['counter']['no'] . ' (' . $r['counter']['brands'] . ')';
    if (isset(BS_TEAMS[$r['team'] ?? ''])) $bits[] = BS_TEAMS[$r['team']]['label'] . ' team';
    if (!empty($r['link']['name'])) $bits[] = 'billing: ' . $r['link']['name'];
    $p->text($p->x0 + 10, $p->y + 29, implode(' · ', $bits), 7.8, false, BSP_GREY, 'L', 360);
    $fit = !empty($r['fit']);
    $p->text($p->x1 - 150, $p->y + 17, bs_inr($r['total']), 14, true, ($r['gate']['state'] ?? '') === 'cut' ? BSP_R : BSP_INK, 'R', 142);
    $p->text($p->x1 - 200, $p->y + 30, ($fit && $r['scheme'] === 'staff' ? '' : 'of ' . bs_inr($r['max']) . ' · ') . ($r['state']['text'] ?? ''), 7.8, false,
        $fit && ($r['state']['cls'] ?? '') === 'g' ? BSP_G : BSP_GREY, 'R', 192);
    $p->y += 46;
    $a = $r['attendance'];
    $fa = null; foreach ($r['kpis'] as $k) if (($k['key'] ?? '') === 'attendance' && !empty($k['free'])) $fa = $k;
    if ($fa !== null) {                                                // Sam 2 Dec 9:50 + 10:08 IST: no attendance marking for this role
        $p->para('Attendance: not needed for this role (' . preg_replace('/^Always paid: /', '', (string)$fa['text']) . '): the attendance and on-time parts are always paid in full.', $p->x0, $W, 8.3, false, BSP_INK);
    } else {
        $p->para('Attendance: present ' . bs_num($a['attended']) . ' of ' . ($a['working_days'] - $a['upcoming']) . ' working days' . ($a['upcoming'] ? ' so far (' . $a['upcoming'] . ' to come)' : '')
            . ' · late ' . $a['late'] . ' · absent ' . $a['absent'] . ' · leave ' . $a['leaves'] . ' · half days ' . $a['half_days']
            . (isset($a['week_offs']) ? ' · week offs ' . $a['week_offs'] . (!empty($a['week_off_worked']) ? ' (worked ' . bs_num($a['week_off_worked']) . ')' : '') . (!empty($a['holiday']) ? ' · shop holidays ' . $a['holiday'] : '') . ' · extra days off ' . bs_num($a['extra_off']) : ''),
            $p->x0, $W, 8.3, false, BSP_INK);
        // Sam 2 Dec 9:55 IST: when each late day was, with the time, and each day off
        if (!empty($a['late_days'])) $p->para('Late (came in; minutes after the shift start + grace): ' . implode(', ', array_map(function ($d) { return date('j M', strtotime($d['date'])) . ($d['in'] !== '' ? ' ' . $d['in'] : '') . ($d['min'] > 0 ? ' (+' . $d['min'] . ')' : ''); }, $a['late_days'])) . '.', $p->x0, $W, 7.8, false, BSP_R);
        if (!empty($a['off_days'])) $p->para('Days off (working days): ' . implode(', ', array_map(function ($d) { return date('j M', strtotime($d['date'])) . ' ' . $d['kind']; }, $a['off_days'])) . '.', $p->x0, $W, 7.8, false, BSP_GREY);
    }
    $g = $r['gate'] ?? ['state' => 'off'];
    if ($g['state'] === 'cut') $p->para($g['text'] . ' The parts below show what they would have been.', $p->x0, $W, 8.3, true, BSP_R);
    elseif ($g['state'] === 'risk') $p->para($g['text'], $p->x0, $W, 8.3, true, BSP_O);
    $p->y += 4;
    // the parts (Sam 4 Dec 00:38 IST: the result of each from the system, and how it is paid)
    $cols = $fit ? [[0, 112, 'PART', 'L'], [112, 122, 'TARGET', 'L'], [234, 207, 'RESULT (FROM THE SYSTEM)', 'L'], [441, $W - 441, 'PAID', 'R']]
        : [[0, 112, 'PART', 'L'], [112, 122, 'WHAT IS NEEDED', 'L'], [234, 207, 'THIS MONTH', 'L'], [441, $W - 441, 'EARNED', 'R']];
    $head = function () use ($p, $cols) { bsp_thead($p, $cols); };
    $head();
    foreach ($r['kpis'] as $i => $k) {
        $c1 = $p->wrap($k['label'], 104, 8.3, true);
        $c2 = $p->wrap((string)($k['need'] ?? ''), 114, 7.8);
        $c3 = [];
        foreach ($p->wrap((string)$k['text'], 199, 7.8) as $l) $c3[] = [$l, BSP_INK];
        if (!empty($k['warn'])) foreach ($p->wrap((string)$k['warn'], 199, 7.5) as $l) $c3[] = [$l, BSP_O];
        if (!empty($k['hint'])) foreach ($p->wrap((string)$k['hint'], 199, 7.5) as $l) $c3[] = [$l, BSP_GREY];
        if (!empty($k['typed']['by'])) foreach ($p->wrap('Typed by ' . preg_replace('/\s*\(.*\)$/', '', (string)$k['typed']['by']) . (!empty($k['typed']['note']) ? ': ' . $k['typed']['note'] : ''), 199, 7.5) as $l) $c3[] = [$l, BSP_GREY];
        [$word, $col] = bsp_status($k);
        $c4 = [[$fit && ($k['src'] ?? '') === 'sheet' ? bs_inr($k['amount']) : bs_inr($k['amount']) . ' / ' . bs_inr($k['max']), BSP_INK, true]];
        foreach ($p->wrap($word, $W - 449, 7.5, true) as $l) $c4[] = [$l, $col, true];
        if (!empty($k['cut'])) $c4[] = ['would be ' . bs_inr($k['cut']), BSP_GREY, false];
        elseif (isset($k['pace_amount']) && $k['pace_amount'] !== null && (int)$k['pace_amount'] !== (int)$k['amount']) $c4[] = [bs_inr($k['pace_amount']) . ' at this pace', BSP_GREY, false];
        $h = max(count($c1), count($c2), count($c3), count($c4)) * 9.6 + 7;
        if ($p->room() < $h) { $p->add(); $head(); }
        if ($i % 2 === 1) $p->rect($p->x0, $p->y, $W, $h, BSP_SOFT);
        $y = $p->y + 10.5;
        foreach ($c1 as $j => $l) $p->text($p->x0 + 4, $y + $j * 9.6, $l, 8.3, true, BSP_INK);
        foreach ($c2 as $j => $l) $p->text($p->x0 + 116, $y + $j * 9.6, $l, 7.8, false, BSP_INK);
        foreach ($c3 as $j => [$l, $c]) $p->text($p->x0 + 238, $y + $j * 9.6, $l, $c === BSP_INK ? 7.8 : 7.5, false, $c);
        foreach ($c4 as $j => [$l, $c, $b]) $p->text($p->x0 + 441, $y + $j * 9.6, $l, $j === 0 ? 8.3 : 7.5, $b, $c, 'R', $W - 445);
        $p->y += $h;
    }
    // Sam 11 Dec 2026: the comebacks' minus of an advisor, the service manager or a counter person (counted by the system, not a fine)
    if (!empty($r['minus']['total'])) {
        $m = $r['minus']; $role = ['advisor' => 'advisor of the last job card', 'manager' => 'service manager', 'counter' => 'the counter never gave the part', 'mechanic' => 'mechanic'];
        $c1 = $p->wrap('Comebacks', 104, 8.3, true);
        $c2 = $p->wrap('No repeat work within ' . (int)($m['days'] ?? BS_BACK_DAYS) . ' days of a job card', 114, 7.8);
        $c3 = [];
        foreach (array_slice($m['items'] ?? [], 0, 8) as $it)
            foreach ($p->wrap($it['vehicle'] . ' back ' . date('j M', strtotime($it['day'])) . ((string)($it['what'] ?? '') !== '' ? ' (' . $it['what'] . ')' : '') . ' · ' . ($role[$it['role']] ?? $it['role']) . ' ' . (int)$it['pct'] . '% of ' . bs_inr($it['cost']) . ' = ' . bs_inr(-(int)$it['share']), 199, 7.8) as $l) $c3[] = [$l, BSP_INK];
        foreach ($p->wrap('Counted by the system. Not a fine; never below Rs 0.', 199, 7.5) as $l) $c3[] = [$l, BSP_GREY];
        $c4 = [[bs_inr(-(int)$m['total']), BSP_R, true]];
        $h = max(count($c1), count($c2), count($c3), count($c4)) * 9.6 + 7;
        if ($p->room() < $h) { $p->add(); $head(); }
        $y = $p->y + 10.5;
        foreach ($c1 as $j => $l) $p->text($p->x0 + 4, $y + $j * 9.6, $l, 8.3, true, BSP_INK);
        foreach ($c2 as $j => $l) $p->text($p->x0 + 116, $y + $j * 9.6, $l, 7.8, false, BSP_INK);
        foreach ($c3 as $j => [$l, $c]) $p->text($p->x0 + 238, $y + $j * 9.6, $l, $c === BSP_INK ? 7.8 : 7.5, false, $c);
        foreach ($c4 as $j => [$l, $c, $b]) $p->text($p->x0 + 441, $y + $j * 9.6, $l, 8.3, $b, $c, 'R', $W - 445);
        $p->y += $h;
    }
    $p->line($p->x0, $p->y, $p->x1, $p->y, BSP_LINE);
    $p->y += 8;
    foreach ($r['kpis'] as $k) if (($k['key'] ?? '') === 'svc_sales' && !empty($k['svc'])) bsp_svc($p, $k['svc']);
    foreach ($r['kpis'] as $k) if (($k['key'] ?? '') === 'satisfaction' && !empty($k['sat'])) bsp_sat($p, $k['sat']);
    if ($fit && $r['scheme'] === 'staff') { $p->y += 10; return; }  // a monthly incentive with no targets: nothing more to say
    // what was not done; a month with the owner's amounts: the targets the system's numbers did not reach (paid or not)
    $miss = [];
    if (($g['state'] ?? '') === 'cut') $miss[] = 'Attendance: ' . $g['text'];
    foreach ($r['kpis'] as $k) {
        if (!empty($k['off'])) continue;                                // not counted for anybody this month
        if ($fit) {
            if (empty($k['measured']) || !empty($k['reached'])) continue;
            $miss[] = $k['label'] . ': ' . rtrim((string)$k['text'], '.') . '.' . (!empty($k['need']) ? ' Target: ' . rtrim((string)$k['need'], '.') . '.' : '')
                . (!empty($k['paid']) ? ' ' . $k['paid'] . ' (' . bs_inr($k['amount']) . ').' : ((int)$k['amount'] > 0 ? ' Paid ' . bs_inr($k['amount']) . '.' : ''));
            continue;
        }
        $short = (int)($k['cut'] ?? 0) + (int)$k['amount'] < (int)$k['max'];      // a part reached but cut by attendance is not "not done"
        if ($closed ? !$short : !in_array($k['status'], ['lost', 'behind', 'risk', 'miss', 'type', 'link', 'err'], true)) continue;
        $miss[] = $k['label'] . ' (' . bs_inr($k['amount']) . ' of ' . bs_inr($k['max']) . '): ' . rtrim((string)$k['text'], '.') . '.' . (!empty($k['warn']) ? ' ' . $k['warn'] . '.' : '') . (!empty($k['hint']) ? ' ' . $k['hint'] : '');
    }
    $p->need(24);
    $p->text($p->x0, $p->y + 9, $fit ? 'Targets not reached this month' : ($closed ? 'Not done this month' : 'To watch this month'), 9, true, BSP_INK);
    $p->y += 14;
    if (!$miss) $p->para($fit ? 'None: every target with a result in the system was reached.' : ($closed ? 'Nothing: every part was earned in full.' : 'Every part is on track so far.'), $p->x0 + 8, $W - 8, 8.3, false, BSP_G);
    foreach ($miss as $m) {
        $lines = $p->wrap($m, $W - 18, 8);
        foreach ($lines as $j => $l) { $p->need(11); if ($j === 0) $p->text($p->x0 + 6, $p->y + 8, "\u{2022}", 8, true, $fit ? BSP_GREY : BSP_R); $p->text($p->x0 + 16, $p->y + 8, $l, 8, false, BSP_INK); $p->y += 10.5; }
    }
    $p->y += 16;
}
/** The service manager's customer satisfaction, from the job cards (Sam 4 Dec 00:38 IST: "कस्टमर सेटिस्फिकेशन कैसे हो गया ... वो डेटा
 *  भी आप दिखा दो सिस्टम से"): completed, back within the days (a repeated complaint), with no repeated complaint, the repeat
 *  customers, and the vehicles back by the mechanic who did the job. */
function bsp_sat(BsPdf $p, array $s): void {
    $W = $p->x1 - $p->x0; $jc = (int)$s['jobs']; $bk = (int)$s['back']; $d = (int)($s['days'] ?? 15);
    $p->need(90);
    $p->text($p->x0, $p->y + 10, 'Customer satisfaction: no repeated complaints (from the job cards)', 9.5, true, BSP_INK);
    $p->y += 15;
    $cols = [[0, 330, 'FROM THE JOB CARDS OF THE MONTH', 'L'], [330, 90, 'VEHICLES', 'R'], [420, $W - 420, 'SHARE', 'R']];
    bsp_thead($p, $cols);
    $pc = function (int $a) use ($jc) { return $jc > 0 ? bs_num(floor(1000 * $a / $jc) / 10) . '%' : '—'; };
    bsp_trow($p, $cols, ['Job cards completed (each a customer served)', (string)$jc, $jc > 0 ? '100%' : '—'], false);
    bsp_trow($p, $cols, ['Came back for a new job card within ' . $d . ' days (a repeated complaint)', (string)$bk, $pc($bk)], true, false, null, [1 => $bk > 0 ? BSP_O : BSP_G, 2 => $bk > 0 ? BSP_O : BSP_G]);
    bsp_trow($p, $cols, ['No repeated complaint', (string)max(0, $jc - $bk), $pc(max(0, $jc - $bk))], false, true, null, [1 => BSP_G, 2 => BSP_G]);
    bsp_trow($p, $cols, ['Repeat customers: came again for a new service (after ' . $d . ' days, within 12 months)', (string)(int)$s['repeat'], ''], true);
    $p->y += 4;
    if (!empty($s['by_mech'])) $p->para('Vehicles back within ' . $d . ' days, by the mechanic of the job: ' . implode(', ', array_map(function ($x) { return $x['name'] . ' ' . $x['back'] . ' of ' . $x['jobs']; }, $s['by_mech'])) . '.', $p->x0, $W, 7.8, false, BSP_GREY);
    $p->para('The feedback calls are not counted until they are verified.', $p->x0, $W, 7.8, false, BSP_GREY);
    $p->y += 10;
}
/** The service manager's sales (Sam 2 Dec 10:14 IST: "how he has reached ... proper details"): week by week with the total so far,
 *  by the advisor who made the job card, by the mechanic, by the work. */
function bsp_svc(BsPdf $p, array $sv): void {
    $W = $p->x1 - $p->x0; $tv = (float)($sv['target'] ?? 0); $mon = !empty($sv['month']) ? date('M', strtotime($sv['month'] . '-01')) : '';
    $p->need(90);
    $p->text($p->x0, $p->y + 10, 'How the service sales came', 9.5, true, BSP_INK);
    $p->y += 15;
    $p->para($sv['bills'] . ' paid service bills' . ($sv['free'] ? ' (' . $sv['free'] . ' free services)' : '') . ' · parts ' . bs_inr($sv['parts']) . ' · labour ' . bs_inr($sv['labour'])
        . ($tv > 0 ? ' · target ' . bs_inr($tv) . (!empty($sv['reached']) ? ', reached on ' . date('j M', strtotime($sv['reached'])) : ($sv['sales'] < $tv ? ', ' . bs_inr($tv - $sv['sales']) . ' to go' : '')) : '') . '.', $p->x0, $W, 8, false, BSP_GREY);
    $p->y += 2;
    if (!empty($sv['weeks'])) {
        $cols = [[0, 130, 'DAYS', 'L'], [130, 70, 'BILLS', 'R'], [200, 130, 'SALES', 'R'], [330, $W - 330, 'TOTAL SO FAR', 'R']];
        bsp_thead($p, $cols);
        foreach ($sv['weeks'] as $i => $w) bsp_trow($p, $cols, [$w['from'] . ($w['to'] > $w['from'] ? '-' . $w['to'] : '') . ' ' . $mon, (string)$w['bills'], bs_inr($w['sales']),
            bs_inr($w['total']) . ($tv > 0 ? ' (' . bsp_pct($w['total'], $tv) . '%)' : '')], $i % 2 === 1, false, null, [3 => $tv > 0 && $w['total'] >= $tv ? BSP_G : BSP_INK]);
        $p->y += 10;
    }
    foreach ([['adv', 'By service advisor (who made the job card)', 'ADVISOR', true, 12], ['mech', 'By mechanic', 'MECHANIC', true, 16], ['work', "By work (the job card's service type)", 'WORK', false, 10]] as [$key, $title, $head, $lab, $n]) {
        $all = $sv[$key] ?? []; $L = array_slice($all, 0, $n);
        if (!$L) continue;
        $p->need(52);
        $p->text($p->x0, $p->y + 9, $title, 8.8, true, BSP_INK);
        $p->y += 13;
        $cols = $lab ? [[0, 200, $head, 'L'], [200, 60, 'BILLS', 'R'], [260, 110, 'SALES', 'R'], [370, 60, 'SHARE', 'R'], [430, $W - 430, 'LABOUR', 'R']]
            : [[0, 260, $head, 'L'], [260, 60, 'BILLS', 'R'], [320, 120, 'SALES', 'R'], [440, $W - 440, 'SHARE', 'R']];
        bsp_thead($p, $cols);
        foreach ($L as $i => $v) {
            $cells = [$v['name'], (string)$v['bills'], bs_inr($v['sales']), bsp_pct($v['sales'], max(1.0, (float)$sv['sales'])) . '%'];
            if ($lab) $cells[] = bs_inr($v['labour']);
            bsp_trow($p, $cols, $cells, $i % 2 === 1);
        }
        if (count($all) > $n) $p->para('The first ' . $n . ' are listed.', $p->x0, $W, 7.5, false, BSP_GREY);
        $p->y += 10;
    }
}
/** How each part is worked out (the strategy), for the roles in the file. */
function bsp_rules(BsPdf $p, array $schemes, float $gate, bool $fit = false): void {
    $W = $p->x1 - $p->x0; $sc = bs_incentive_schemes();
    if ($p->room() < 160) $p->add();
    $p->text($p->x0, $p->y + 12, 'How each part is worked out', 12, true, BSP_INK);
    $p->y += 20;
    $gen = [($gate > 0 ? 'Attendance is a must: a person present on fewer than ' . bs_num($gate) . '% of the working days (' . (int)ceil(BS_WORK_DAYS * $gate / 100 - 1e-9) . ' of 26) gets no incentive that month, whatever else was reached.'
            : 'There is no whole-month attendance cut: attendance and punctuality are parts of their own.'),
        '26 working days = 100% attendance; a half day counts half and a leave counts as absent. Late = after the shift start + the grace minutes.',
        'The results come from the system by themselves: attendance, job cards, the bills, the parts requests, the parts list and the Daily Order Sheet. The owner sets only what the system has no number for: the target margin, inventory accuracy and the reporting score, and may change a worked-out score. The mechanic manager may correct a comeback.',
        $fit ? 'Each part shows its result from the system. Reached = the numbers reached the target. Approved by management = the amount was approved by management although the numbers fell short of the target. Not paid this month = management did not pay that part this month. After the month ends the owner approves it and the month is locked.'
            : 'Nobody gets an amount without the work behind it: a part is paid only when its target is reached. After the month ends the owner approves it and the month is locked.'];
    foreach ($gen as $g) { $lines = $p->wrap($g, $W - 18, 8); foreach ($lines as $j => $l) { $p->need(11); if ($j === 0) $p->text($p->x0 + 6, $p->y + 8, "\u{2022}", 8, true, BSP_INK); $p->text($p->x0 + 16, $p->y + 8, $l, 8, false, BSP_INK); $p->y += 10.5; } }
    $p->y += 6;
    foreach ($schemes as $s) {
        if (!isset($sc[$s])) continue;
        $p->need(40);
        $mx = array_sum(array_column($sc[$s]['kpis'], 'max'));
        $p->text($p->x0, $p->y + 10, $sc[$s]['label'] . ' · up to ' . bs_inr($mx) . ' a month' . ($s === 'motolab_manager' || $s === 'motolab_staff' ? ' at ' . bs_lakh(bs_ml_start()) . ' sales with GST (more with more sales)' : ''), 9.5, true, BSP_INK);
        $p->y += 15;
        foreach ($sc[$s]['kpis'] as $k) {
            $p->need(22);
            $p->text($p->x0 + 6, $p->y + 8, $k['label'] . ' · ' . bs_inr($k['max']) . (!empty($k['need']) ? ' · needs: ' . $k['need'] : ''), 8, true, BSP_INK, 'L', $W - 6);
            $p->y += 11;
            $p->para((string)($k['help'] ?? ''), $p->x0 + 6, $W - 6, 7.6, false, BSP_GREY, 9.6);
            $p->y += 3;
        }
        $p->y += 6;
    }
}
