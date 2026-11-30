<?php
/**
 * Small mail sender. Settings in config.php:
 *   'smtp' => ['host' => 'smtp.gmail.com', 'port' => 587, 'user' => '...', 'pass' => 'app password', 'from' => '...', 'name' => 'Bike Surgeon Attendance']
 * Without 'smtp' it tries PHP mail() (works only if the server has a mail program).
 */

function mail_ready(): bool {
    $s = app_config()['smtp'] ?? null;
    if (!empty($s['host']) && !empty($s['user']) && !empty($s['pass'])) return true;
    return !empty(app_config()['use_php_mail']);
}

/** Send an HTML mail to one or more addresses (comma separated). Returns '' when sent, else the error. */
function send_mail(string $to, string $subject, string $html, array $attach = []): string {
    $list = array_values(array_filter(array_map('trim', explode(',', $to)), fn($e) => filter_var($e, FILTER_VALIDATE_EMAIL)));
    if (!$list) return 'No email address';
    if (getenv('ATT_MAIL_FILE')) { file_put_contents(getenv('ATT_MAIL_FILE'), "TO: " . implode(',', $list) . "\nSUBJECT: $subject\n\n$html\n\n", FILE_APPEND); return ''; }
    $s = app_config()['smtp'] ?? [];
    $from = $s['from'] ?? ($s['user'] ?? 'attendance@localhost');
    $name = $s['name'] ?? 'Bike Surgeon Attendance';
    $b = 'b' . bin2hex(random_bytes(8));
    $head = ['From: ' . mb_encode_mimeheader($name) . " <$from>", 'MIME-Version: 1.0', 'Date: ' . date('r')];
    if ($attach) {
        $head[] = "Content-Type: multipart/mixed; boundary=\"$b\"";
        $body = "--$b\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html));
        foreach ($attach as $fn => $data) $body .= "--$b\r\nContent-Type: text/csv; charset=UTF-8; name=\"$fn\"\r\nContent-Disposition: attachment; filename=\"$fn\"\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($data));
        $body .= "--$b--\r\n";
    } else {
        $head[] = 'Content-Type: text/html; charset=UTF-8';
        $head[] = 'Content-Transfer-Encoding: base64';
        $body = chunk_split(base64_encode($html));
    }
    $subj = mb_encode_mimeheader($subject, 'UTF-8');
    if (empty($s['host'])) {
        return @mail(implode(',', $list), $subj, $body, implode("\r\n", $head)) ? '' : 'PHP mail() failed';
    }
    try { smtp_send($s, $from, $list, "To: " . implode(', ', $list) . "\r\nSubject: $subj\r\n" . implode("\r\n", $head) . "\r\n\r\n" . $body); return ''; }
    catch (Throwable $e) { error_log('mail: ' . $e->getMessage()); return $e->getMessage(); }
}

function smtp_send(array $s, string $from, array $to, string $data): void {
    $port = (int)($s['port'] ?? 587);
    $host = ($port === 465 ? 'ssl://' : 'tcp://') . $s['host'] . ':' . $port;
    $fp = @stream_socket_client($host, $en, $es, 20);
    if (!$fp) throw new RuntimeException("SMTP connect: $es");
    stream_set_timeout($fp, 20);
    $read = function () use ($fp) { $out = ''; while (($l = fgets($fp, 515)) !== false) { $out .= $l; if (isset($l[3]) && $l[3] === ' ') break; } return $out; };
    $cmd = function (string $c, array $okCodes) use ($fp, $read) {
        if ($c !== '') fwrite($fp, $c . "\r\n");
        $r = $read();
        if (!in_array((int)substr($r, 0, 3), $okCodes, true)) throw new RuntimeException('SMTP: ' . trim(preg_replace('/AUTH.*/', 'AUTH ...', $c)) . ' -> ' . trim($r));
        return $r;
    };
    $cmd('', [220]);
    $cmd('EHLO bikesurgeon', [250]);
    if ($port !== 465) {
        $cmd('STARTTLS', [220]);
        if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) throw new RuntimeException('SMTP TLS failed');
        $cmd('EHLO bikesurgeon', [250]);
    }
    $cmd('AUTH LOGIN', [334]);
    $cmd(base64_encode($s['user']), [334]);
    $cmd(base64_encode($s['pass']), [235]);
    $cmd("MAIL FROM:<$from>", [250]);
    foreach ($to as $t) $cmd("RCPT TO:<$t>", [250, 251]);
    $cmd('DATA', [354]);
    $cmd(preg_replace('/^\./m', '..', $data) . "\r\n.", [250]);
    fwrite($fp, "QUIT\r\n");
    fclose($fp);
}
