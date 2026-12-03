<?php
/** Shared by the staff phone app and the shop kiosk screen. */

function day_row(int $uid, string $date): ?array { return q1('SELECT * FROM attendance WHERE user_id = ? AND attendance_date = ?', [$uid, $date]); }

function today_view(array $u): array {
    $d = today();
    $map = bs_weekoff_map(db(), [(int)$u['id']]);
    $shift = user_shift($u);
    $row = day_row((int)$u['id'], $d);
    $wd = bs_weekoff_day($map, (int)$u['id'], $d);
    $req = qall("SELECT type, date_from, time_value, status FROM requests WHERE user_id = ? AND status = 'pending' ORDER BY id DESC", [$u['id']]);
    $early = q1("SELECT time_value FROM requests WHERE user_id = ? AND type = 'early_exit' AND status = 'approved' AND date_from = ? ORDER BY id DESC LIMIT 1", [$u['id'], $d]);
    $next = 'entry';
    if ($row && $row['status'] === 'leave') $next = 'leave';
    elseif ($row && $row['entry_time']) {
        if ($row['exit_time']) $next = 'done';
        elseif ($row['lunch_out_time'] && !$row['lunch_in_time']) $next = 'lunch_in';
        else $next = 'exit';
    }
    return [
        'date' => $d, 'server_time' => date('H:i:s', now_ts()),
        'shift' => $shift, 'week_off_day' => BS_DAY_NAMES[$wd], 'is_week_off' => (int)date('N', now_ts()) === $wd,
        'grace' => (int)setting('grace_minutes'),
        'row' => $row ? ['entry' => $row['entry_time'], 'lunch_out' => $row['lunch_out_time'], 'lunch_in' => $row['lunch_in_time'], 'exit' => $row['exit_time'],
            'status' => $row['status'], 'is_late' => (int)$row['is_late'], 'minutes_late' => (int)$row['minutes_late'], 'place' => $row['entry_place']] : null,
        'next' => $next, 'lunch_done' => $row && $row['lunch_in_time'] ? true : false,
        'early_exit_ok' => $early['time_value'] ?? null,
        'pending' => $req,
    ];
}


const MARK_NAMES = ['entry' => 'Entry', 'lunch_out' => 'Lunch out', 'lunch_in' => 'Back from lunch', 'exit' => 'Exit'];

/** Mark entry / lunch / exit for $u. $in = input getter. $via = 'phone' or 'kiosk'. $again = the mark right after Register
 *  face again (see FACE_AGAIN). Ends with ok() or fail(). */
function do_mark(array $u, callable $in, string $via = 'phone', bool $again = false) {

    $uid = (int)$u['id'];
    $action = (string)$in('action', '');
    if (!in_array($action, ['entry', 'lunch_out', 'lunch_in', 'exit'], true)) fail('Unknown action');

    // time: now, or the time the phone saved it while offline (max offline_hours back)
    $ts = now_ts();
    $flags = $via === 'kiosk' ? ['kiosk'] : [];
    if ($again) $flags[] = 'face_again';
    if ($in('offline')) {
        $ct = strtotime((string)$in('client_time', ''));
        if (!$ct || $ct > now_ts() + 120 || $ct < now_ts() - (int)setting('offline_hours') * 3600) fail('Saved offline too long ago. Mark again now.');
        $ts = min($ct, now_ts());
        $flags[] = 'offline';
    }
    $date = date('Y-m-d', $ts);
    $time = date('H:i:s', $ts);
    $ip = client_ip();

    // face (up to 5 pictures of one try from the shop screen, one from an older screen)
    $lv = face_live($in('descriptors'), $in('descriptor'));
    if (!$lv) fail('Face not read. Try again in good light.');
    if ($lv['spread'] > 0.30) fail('Hold still and look straight at the camera.', 400, ['retry' => true]);
    $live = $lv['d'];
    if (setting('blink_check') === '1' && !$in('blink')) {
        insert('security_events', ['user_id' => $uid, 'at' => now_dt(), 'action' => $action, 'what' => 'No blink (photo held up?)', 'result' => 'blocked', 'ip' => $ip, 'photo' => save_photo((string)$in('photo', ''), 'noblink_' . $uid)]);
        fail('Blink once while looking at the camera.', 400, ['blink' => true]);
    }
    $fm = face_match($uid, $live);
    if (!$fm['registered']) fail('Your face is not registered. Ask your manager to open face registration.');
    $photo = save_photo((string)$in('photo', ''), $action . '_' . $uid);
    // another staff's face (Sam 3 Dec): blocked, with that staff's name for the manager; never Register face again
    if ($fm['why'] === 'other') {
        $on = (string)qv('SELECT name FROM users WHERE id = ?', [$fm['other']['id']]);
        insert('security_events', ['user_id' => $uid, 'at' => now_dt(), 'action' => $action, 'what' => mb_substr('Face looks like another staff: ' . $on, 0, 100), 'result' => 'blocked',
            'ip' => $ip, 'photo' => $photo, 'face_distance' => $fm['distance']]);
        fail('This face is not ' . $u['name'] . '. Tap your own name.', 400, ['retry' => true, 'other' => true, 'again' => '']);
    }
    if (!$fm['ok']) {
        insert('security_events', ['user_id' => $uid, 'at' => now_dt(), 'action' => $action, 'what' => 'Face did not match', 'result' => 'blocked', 'ip' => $ip, 'photo' => $photo, 'face_distance' => $fm['distance']]);
        // the shop screen tries again at once with a new picture (3 tries), the camera still on; after the 3rd it offers
        // Register face again when the server allows it (again: 'ok', or 'used' when done today already)
        $ag = '';
        if ($via === 'kiosk') { try { $ag = face_again_state($uid); } catch (Throwable $e) { error_log('face again: ' . $e->getMessage()); } }
        fail('Face did not match. Look straight at the camera and try again.', 400, ['retry' => true, 'again' => $ag]);
    }

    // place
    $lat = is_numeric($in('lat')) ? (float)$in('lat') : null;
    $lon = is_numeric($in('lon')) ? (float)$in('lon') : null;
    $acc = is_numeric($in('acc')) ? (float)$in('acc') : null;
    $loc = location_check($lat, $lon, $acc, $ip);
    $flags = array_merge($flags, $loc['flags']);
    if ($loc['result'] !== 'ok') {
        insert('security_events', ['user_id' => $uid, 'at' => now_dt(), 'action' => $action, 'what' => $loc['text'], 'result' => $loc['result'] === 'blocked' ? 'blocked' : 'check',
            'distance' => $loc['distance'], 'latitude' => $lat, 'longitude' => $lon, 'accuracy' => $acc, 'ip' => $ip, 'photo' => $photo, 'face_distance' => $fm['distance']]);
    }
    if ($loc['result'] === 'blocked') fail($loc['text']);
    // a mark right after Register face again is for the manager to see too (Today > Needs a look)
    $needsCheck = $loc['result'] === 'check' || $again || in_array('offline', $flags, true) && now_ts() - $ts > 900 ? 1 : 0;

    $row = day_row($uid, $date);
    $shift = user_shift($u);
    $map = bs_weekoff_map(db(), [$uid]);
    $weekOff = bs_is_weekoff($map, $uid, $date);
    $nowMin = hm($time);
    $msg = '';
    $popup = null;

    if ($action === 'entry') {
        if ($row && $row['entry_time']) fail('Entry already marked at ' . time12($row['entry_time']) . '.');
        if ($row && $row['status'] === 'leave') fail('You are on leave today. Ask your manager to cancel the leave first.');
        $rule = entry_rule($shift, $nowMin, late_count_before($uid, $date), $weekOff);
        $sal = salary_of($uid, $date);
        $perDay = !empty($sal['monthly_salary']) ? round((float)$sal['monthly_salary'] / BS_WORK_DAYS, 2) : 0;
        $data = ['entry_time' => $time, 'entry_photo' => $photo, 'entry_latitude' => $lat, 'entry_longitude' => $lon, 'gps_accuracy' => $acc,
            'ip_address' => $ip, 'location_verified' => $loc['result'] === 'ok' ? 1 : 0, 'entry_distance' => $loc['distance'], 'entry_place' => $loc['text'],
            'face_distance' => $fm['distance'], 'is_late' => $rule['is_late'], 'minutes_late' => $rule['minutes_late'], 'late_count_this_month' => $rule['late_no'],
            'status' => $rule['status'], 'fine_type' => $rule['fine_type'], 'fine_percentage' => $rule['fine_pct'],
            'fine_amount' => round($perDay * $rule['fine_pct'] / 100, 2), 'fine_reason' => $rule['is_late'] ? $rule['text'] : null,
            'flags' => implode(',', array_unique($flags)) ?: null, 'needs_check' => $needsCheck];
        if ($row) update('attendance', $data, 'id = ?', [$row['id']]);
        else insert('attendance', ['user_id' => $uid, 'attendance_date' => $date] + $data);
        $msg = 'Entry marked at ' . time12($time) . '.';
        if ($rule['is_late']) $popup = ['title' => $rule['status'] === 'half_day' ? 'Half day' : 'Late entry', 'text' => $rule['text']];
    } else {
        if (!$row || !$row['entry_time']) fail('Mark entry first.');
        if ($row['exit_time']) fail('Exit already marked at ' . time12($row['exit_time']) . '.');
        if ($action === 'lunch_out') {
            if ($row['lunch_out_time']) fail('Lunch already marked.');
            update('attendance', ['lunch_out_time' => $time, 'lunch_out_photo' => $photo], 'id = ?', [$row['id']]);
            $msg = 'Lunch out at ' . time12($time) . '. Mark "Back from lunch" when you are back.';
        } elseif ($action === 'lunch_in') {
            if (!$row['lunch_out_time']) fail('Mark lunch out first.');
            if ($row['lunch_in_time']) fail('Already back from lunch.');
            $mins = max(0, intdiv(hm($time) - hm($row['lunch_out_time']), 1));
            update('attendance', ['lunch_in_time' => $time, 'lunch_in_photo' => $photo, 'lunch_duration' => $mins], 'id = ?', [$row['id']]);
            $msg = 'Back from lunch at ' . time12($time) . ' (' . $mins . ' min' . ($mins > $shift['lunch'] ? ', allowed ' . $shift['lunch'] : '') . ').';
        } else { // exit
            if ($row['lunch_out_time'] && !$row['lunch_in_time']) fail('Mark "Back from lunch" first.');
            $endMin = hm($shift['end']);
            if (!$weekOff && $nowMin < $endMin) {
                $okT = qv("SELECT time_value FROM requests WHERE user_id = ? AND type = 'early_exit' AND status = 'approved' AND date_from = ? ORDER BY id DESC LIMIT 1", [$uid, $date]);
                if (!$okT || $nowMin < hm($okT)) fail('Your shift ends at ' . time12($shift['end']) . '. To leave early, send an early exit request to your manager.', 409, ['early' => true]);
                $flags[] = 'early_exit_ok';
            }
            $hours = round(max(0, $nowMin - hm($row['entry_time']) - (int)$row['lunch_duration']) / 60, 2);
            $old = array_filter(explode(',', (string)$row['flags']));
            update('attendance', ['exit_time' => $time, 'exit_photo' => $photo, 'exit_latitude' => $lat, 'exit_longitude' => $lon, 'exit_distance' => $loc['distance'],
                'exit_place' => $loc['text'], 'total_hours' => $hours, 'flags' => implode(',', array_unique(array_merge($old, $flags))) ?: null,
                'needs_check' => max((int)$row['needs_check'], $needsCheck)], 'id = ?', [$row['id']]);
            $msg = 'Exit marked at ' . time12($time) . '. Worked ' . floor($hours) . ' h ' . round(($hours - floor($hours)) * 60) . ' min.';
        }
    }
    // the mark is saved: a sure face is kept to match this person at once next time (a failure here never stops the mark);
    // after Register face again the new face is all there is, and GPS security shows the mark made with it
    if ($fm['learn'] && !$again) { try { face_learn($uid, $live); } catch (Throwable $e) { error_log('face learn: ' . $e->getMessage()); } }
    if ($again) {
        try { insert('security_events', ['user_id' => $uid, 'at' => now_dt(), 'action' => $action, 'what' => MARK_NAMES[$action] . ' marked with the new face', 'result' => 'ok', 'ip' => $ip, 'face_distance' => $fm['distance'], 'reviewed' => 1]); }
        catch (Throwable $e) { error_log('face again row: ' . $e->getMessage()); }
    }
    ok(['message' => $msg, 'popup' => $popup, 'place' => $loc['text'], 'today' => today_view(user_row($uid))]);
}
