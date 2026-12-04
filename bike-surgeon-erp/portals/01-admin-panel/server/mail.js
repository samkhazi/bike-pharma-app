// A small mail sender for the panel (Sam 4 Dec, the workflow plan: Return orders with no manager action for 24 hours go to the
// directors by email, again every day). The mailbox comes from the panel .env, set by  bash /root/bs-erp-update.sh mailbox
// (the password is typed hidden there, never shown):
//   MAIL_HOST, MAIL_PORT (465 = TLS from the start, 587 = STARTTLS), MAIL_USER, MAIL_PASS_B64 (the password in base64, so
//   any sign in it stays as typed; MAIL_PASS works too), MAIL_FROM (else MAIL_USER)
// MAIL_FILE (tests only): the mail is written to this file instead of being sent.
'use strict';
const net = require('node:net');
const tls = require('node:tls');
const fs = require('node:fs');

const env = k => String(process.env[k] || '').trim();
const pass = () => env('MAIL_PASS') || (env('MAIL_PASS_B64') ? Buffer.from(env('MAIL_PASS_B64'), 'base64').toString('utf8') : '');
const ready = () => !!env('MAIL_FILE') || !!(env('MAIL_HOST') && env('MAIL_USER') && pass());
const fromOf = () => env('MAIL_FROM') || env('MAIL_USER');
const okAddr = a => /^[^\s@<>(),;:"]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/.test(String(a || ''));
const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
const hdr = s => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

// one SMTP talk: each command waits for its answer code (an error or a closed line ends the wait)
function talk(sock) {
  let buf = '', waiter = null, gone = null;
  const feed = () => {
    if (!waiter) return;
    const lines = buf.split('\r\n');
    for (let i = 0; i < lines.length - 1; i++) {
      if (/^\d{3} /.test(lines[i])) { const all = lines.slice(0, i + 1).join('\n'); buf = lines.slice(i + 1).join('\r\n'); const w = waiter; waiter = null; w.res(all); return; }
    }
    if (gone) { const w = waiter; waiter = null; w.rej(gone); }
  };
  const end = e => { gone = gone || e; feed(); };
  sock.on('data', d => { buf += d.toString('utf8'); feed(); });
  sock.on('error', e => end(e));
  sock.on('close', () => end(new Error('The mail server closed the line.')));
  sock.setTimeout(20000, () => sock.destroy(new Error('The mail server did not answer.')));
  return {
    wait: () => new Promise((res, rej) => { waiter = { res, rej }; feed(); }),
    async cmd(line, want) {
      if (line !== null) sock.write(line + '\r\n');
      const r = await this.wait(), code = Number(r.slice(0, 3));
      if (!want.includes(code)) throw new Error(`The mail server said: ${r.split('\n').pop().slice(0, 160)}`);
      return r;
    },
  };
}
function connect(host, port, secure) {
  return new Promise((res, rej) => {
    const s = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    s.setTimeout(20000, () => { s.destroy(new Error('The mail server did not answer.')); });
    s.once(secure ? 'secureConnect' : 'connect', () => res(s));
    s.once('error', rej);
  });
}
// send one HTML mail to some addresses; returns '' when sent, else why not
async function send(to, subject, html) {
  const list = [...new Set((Array.isArray(to) ? to : String(to || '').split(',')).map(x => String(x).trim()).filter(okAddr))];
  if (!list.length) return 'No director email set (Settings > Workflow).';
  if (!ready()) return 'The mailbox is not set: the owner runs  bash /root/bs-erp-update.sh mailbox  once.';
  const from = fromOf();
  const msg = [`From: ${hdr('Bike Surgeon ERP')} <${from}>`, `To: ${list.join(', ')}`, `Subject: ${hdr(subject)}`, `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}@${from.split('@')[1] || 'localhost'}>`,
    'MIME-Version: 1.0', 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(html).replace(/.{76}/g, '$&\r\n')].join('\r\n');
  if (env('MAIL_FILE')) { fs.appendFileSync(env('MAIL_FILE'), `TO: ${list.join(',')}\nSUBJECT: ${subject}\n\n${html}\n\n`); return ''; }
  const host = env('MAIL_HOST'), port = Number(env('MAIL_PORT')) || 587, secure = port === 465;
  let s;
  try {
    s = await connect(host, port, secure);
    let t = talk(s);
    await t.cmd(null, [220]);
    await t.cmd('EHLO bikesurgeon-erp', [250]);
    if (!secure) {
      await t.cmd('STARTTLS', [220]);
      s = await new Promise((res, rej) => { const x = tls.connect({ socket: s, servername: host }, () => res(x)); x.once('error', rej); });
      t = talk(s);
      await t.cmd('EHLO bikesurgeon-erp', [250]);
    }
    await t.cmd('AUTH LOGIN', [334]);
    await t.cmd(b64(env('MAIL_USER')), [334]);
    await t.cmd(b64(pass()), [235]);
    await t.cmd(`MAIL FROM:<${from}>`, [250]);
    for (const a of list) await t.cmd(`RCPT TO:<${a}>`, [250, 251]);
    await t.cmd('DATA', [354]);
    await t.cmd(msg.replace(/\r\n\./g, '\r\n..') + '\r\n.', [250]);
    try { s.write('QUIT\r\n'); } catch { /* closing */ }
    return '';
  } catch (e) { return String(e.message || e).replace(/[A-Za-z0-9+/=]{24,}/g, '…').slice(0, 200); }
  finally { try { if (s) s.end(); } catch { /* gone */ } }
}

module.exports = { send, ready, okAddr };
