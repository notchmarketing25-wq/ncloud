<?php
/**
 * Notch Business sync (one way: Notch Cloud -> Notch Business).
 *
 * Every client, invoice (with its whole payment/credit/refund ledger) and provider purchase (our expense) that changes is put on a
 * queue inside the same database write, then sent as a signed POST. Every record is the FULL current state of that thing, so sending
 * it again replaces it on the other side (nothing is counted twice), and edits, voids, refunds and deletes arrive the same way.
 * Nothing is sent until an admin turns it on in Settings and enters the address and shared key. Turning it on sends nothing old:
 * "Send everything" is a separate button.
 *
 * Signature: X-Notch-Timestamp (unix seconds) and X-Notch-Signature = hex HMAC-SHA256 of "timestamp.rawBody" with the shared key.
 * Body: {"source":"cloud","version":1,"sent_at":"…","records":[ … ]}   Answer: 200 {"ok":true,"applied":n,"skipped":[{"external_id","reason"}]}
 * Records: customer | invoice (embeds its customer; add_funds marks a client-credit top-up) | invoice_deleted | expense | expense_deleted. See biz_record_* below.
 */

function biz_cfg($db) {
    $c = meta_get($db, 'bizSync', array());
    return array('expenses' => !isset($c['expenses']) || !empty($c['expenses']), 'on' => !empty($c['on']), 'url' => isset($c['url']) ? (string) $c['url'] : '', 'secret' => isset($c['secret']) ? (string) $c['secret'] : '');
}
function biz_ready($db) { $c = biz_cfg($db); return $c['on'] && $c['url'] !== '' && $c['secret'] !== ''; }
/** Takes away what a paste can add by accident: invisible format characters, spaces and wrapping quotes. */
function biz_clean_key($s) { $s = preg_replace('/[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2060}\x{FEFF}]/u', '', (string) $s); return trim((string) $s, " \t\r\n\"'`"); }
function biz_key($db) { require_once __DIR__ . '/providers.php'; $c = biz_cfg($db); return $c['secret'] === '' ? '' : biz_clean_key(mail_unseal($c['secret'])); }

function biz_customer($u) {
    return array('type' => 'customer', 'external_id' => (string) $u['id'], 'no' => isset($u['no']) ? (int) $u['no'] : 0, 'name' => (string) $u['name'], 'email' => (string) $u['email'],
        'phone' => isset($u['phone']) ? (string) $u['phone'] : '', 'company' => isset($u['company']) ? (string) $u['company'] : '', 'address' => isset($u['addr']) && is_array($u['addr']) ? $u['addr'] : new stdClass(),
        'tax_exempt' => !empty($u['taxExempt']), 'notes' => isset($u['notes']) ? (string) $u['notes'] : '', 'disabled' => !empty($u['disabled']), 'created_at' => isset($u['created']) ? $u['created'] : null);
}
function biz_payments($inv) {
    $out = array();
    foreach ((array) (isset($inv['payments']) ? $inv['payments'] : array()) as $e) {
        $out[] = array('external_id' => (string) $e['id'], 'at' => $e['at'], 'type' => $e['type'], 'method' => isset($e['method']) ? (string) $e['method'] : '', 'ref' => isset($e['ref']) ? (string) $e['ref'] : '',
            'amount' => round((float) $e['amount'], 2), 'fee' => round((float) (isset($e['fee']) ? $e['fee'] : 0), 2), 'note' => isset($e['note']) ? (string) $e['note'] : '');
    }
    return $out;
}
function biz_invoice($db, $inv) {
    $inv = inv_public($db, $inv);
    $ui = find_user($db, 'id', $inv['uid']);
    $items = array();
    foreach ($inv['items'] as $it) { $items[] = array('desc' => (string) $it['desc'], 'amount' => round((float) $it['amount'], 2), 'taxed' => !empty($it['taxed']), 'late_fee' => !empty($it['late'])); }
    return array('type' => 'invoice', 'external_id' => (string) $inv['id'], 'number' => (string) $inv['number'], 'customer_id' => (string) $inv['uid'], 'customer' => $ui >= 0 ? biz_customer($db['users'][$ui]) : null,
        'add_funds' => !empty($inv['addFunds']), 'status' => (string) $inv['status'], 'currency' => meta_get($db, 'currency', '') ?: 'EGP', 'description' => isset($inv['item']) ? (string) $inv['item'] : '', 'items' => $items,
        'discount' => round((float) (isset($inv['discount']) ? $inv['discount'] : 0), 2), 'tax_lines' => $inv['taxes'], 'tax_inclusive' => !empty($inv['inclusive']), 'total' => round((float) $inv['amount'], 2),
        'paid' => $inv['paid'], 'balance' => $inv['balance'], 'issued_at' => isset($inv['date']) ? $inv['date'] : substr((string) $inv['created'], 0, 10), 'due_date' => isset($inv['dueDate']) ? $inv['dueDate'] : null,
        'paid_at' => isset($inv['paidAt']) ? $inv['paidAt'] : null, 'payments' => biz_payments($inv));
}
function biz_expense($db, $p) {
    $ui = !empty($p['client']) ? find_user($db, 'id', $p['client']) : -1;
    return array('type' => 'expense', 'external_id' => (string) $p['id'], 'item' => (string) $p['item'], 'provider' => isset($p['provider']) ? (string) $p['provider'] : '', 'ref' => isset($p['ref']) ? (string) $p['ref'] : '',
        'service' => isset($p['service']) ? (string) $p['service'] : '', 'for_customer' => $ui >= 0 ? (string) $db['users'][$ui]['name'] : '', 'amount' => round((float) $p['amount'], 2), 'currency' => meta_get($db, 'currency', '') ?: 'EGP',
        'period' => isset($p['period']) ? (string) $p['period'] : 'once', 'date' => isset($p['date']) ? $p['date'] : substr((string) $p['created'], 0, 10), 'status' => isset($p['status']) ? (string) $p['status'] : 'due');
}

/** Called inside db_update before the write: queues what changed between $old and $new. */
function biz_enqueue($old, &$new) {
    global $NC_BIZ_DIRTY;
    if (!biz_ready($new)) { return; }
    $q = meta_get($new, 'bizQueue', array()); if (!is_array($q)) { $q = array(); }
    $stamp = microtime(true); $n = 0;
    $map = function ($list) { $m = array(); foreach ($list as $x) { if (isset($x['id'])) { $m[(string) $x['id']] = $x; } } return $m; };
    $add = function ($key, $kind, $id) use (&$q, $stamp, &$n) { $q[$key] = array('k' => $kind, 'id' => $id, 'at' => $stamp); $n++; };
    $users = function ($db) { $m = array(); foreach ($db['users'] as $u) { if (isset($u['id']) && $u['role'] !== 'admin') { $m[(string) $u['id']] = nc_j(biz_customer($u)); } } return $m; };
    $ou = $users($old); $nu = $users($new);
    foreach ($nu as $id => $json) { if (!isset($ou[$id]) || $ou[$id] !== $json) { $add('c:' . $id, 'customer', $id); } }
    $oi = $map(items_of($old, 'invoices')); $ni = $map(items_of($new, 'invoices'));
    foreach ($ni as $id => $inv) {
        if (!isset($oi[$id]) || nc_j($oi[$id]) !== nc_j($inv) || (isset($nu[$inv['uid']]) && isset($ou[$inv['uid']]) && $nu[$inv['uid']] !== $ou[$inv['uid']])) { $add('i:' . $id, 'invoice', $id); }
    }
    foreach ($oi as $id => $inv) { if (!isset($ni[$id])) { $add('i:' . $id, 'invoice_deleted', $id); } }
    // Purchases (our expenses) go unless an admin switched them off (bizSync.expenses = false).
    $withExp = biz_cfg($new)['expenses'];
    $op = $withExp ? $map(items_of($old, 'purchases')) : array(); $np = $withExp ? $map(items_of($new, 'purchases')) : array();
    foreach ($np as $id => $p) { if (!isset($op[$id]) || nc_j($op[$id]) !== nc_j($p)) { $add('p:' . $id, 'expense', $id); } }
    foreach ($op as $id => $p) { if (!isset($np[$id])) { $add('p:' . $id, 'expense_deleted', $id); } }
    if ($n > 0) { $new['meta']['bizQueue'] = $q; $NC_BIZ_DIRTY = true; }
}

/** Queues every customer, invoice and purchase (the owner pressed "Send everything"). Returns how many. */
function biz_queue_all(&$db) {
    $q = meta_get($db, 'bizQueue', array()); if (!is_array($q)) { $q = array(); }
    $stamp = microtime(true); $n = 0;
    foreach ($db['users'] as $u) { if ($u['role'] !== 'admin') { $q['c:' . $u['id']] = array('k' => 'customer', 'id' => (string) $u['id'], 'at' => $stamp); $n++; } }
    foreach (items_of($db, 'invoices') as $i) { $q['i:' . $i['id']] = array('k' => 'invoice', 'id' => (string) $i['id'], 'at' => $stamp); $n++; }
    if (biz_cfg($db)['expenses']) { foreach (items_of($db, 'purchases') as $p) { $q['p:' . $p['id']] = array('k' => 'expense', 'id' => (string) $p['id'], 'at' => $stamp); $n++; } }
    $db['meta']['bizQueue'] = $q;
    return $n;
}

/** One signed POST. Returns array(httpCode, decodedBody|null, error). */
function biz_post($url, $key, $payload) {
    $body = json_encode($payload, JSON_UNESCAPED_UNICODE); $ts = (string) time();
    $sig = hash_hmac('sha256', $ts . '.' . $body, $key);
    $headers = array('Content-Type: application/json', 'Accept: application/json', 'X-Notch-Source: cloud', 'X-Notch-Timestamp: ' . $ts, 'X-Notch-Signature: ' . $sig);
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, array(CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_FOLLOWLOCATION => false));
        $res = curl_exec($ch); $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = $res === false ? curl_error($ch) : ''; curl_close($ch);
    } else {
        $ctx = stream_context_create(array('http' => array('method' => 'POST', 'header' => implode("\r\n", $headers), 'content' => $body, 'timeout' => 15, 'ignore_errors' => true, 'follow_location' => 0)));
        $res = @file_get_contents($url, false, $ctx); $code = 0; $err = $res === false ? 'connection failed' : '';
        if (isset($http_response_header[0]) && preg_match('#\s(\d{3})\s#', $http_response_header[0], $m)) { $code = (int) $m[1]; }
    }
    $json = is_string($res) ? json_decode($res, true) : null;
    return array($code, is_array($json) ? $json : null, $err);
}

function biz_url_ok($u) { return (bool) preg_match('#^https://[^\s<>"\']+$#i', $u) || (bool) preg_match('#^http://(localhost|127\.0\.0\.1)(:\d+)?/#i', $u); }

/**
 * Sends what is queued (at most $max records per call). $force ignores the back-off after a failure.
 * Returns array('sent' => n, 'left' => n, 'error' => string).
 */
function biz_flush($force = false, $max = 40) {
    $db = db_read();
    if (!biz_ready($db)) { return array('sent' => 0, 'left' => 0, 'error' => ''); }
    $q = meta_get($db, 'bizQueue', array());
    if (!is_array($q) || !$q) { return array('sent' => 0, 'left' => 0, 'error' => ''); }
    $last = meta_get($db, 'bizLast', array());
    if (!$force && !empty($last['next']) && time() < (int) $last['next']) { return array('sent' => 0, 'left' => count($q), 'error' => isset($last['error']) ? $last['error'] : ''); }
    $cfg = biz_cfg($db); $key = biz_key($db);
    if ($key === '') { return array('sent' => 0, 'left' => count($q), 'error' => 'the shared key cannot be read'); }
    uasort($q, function ($a, $b) { $o = array('customer' => 0, 'invoice' => 1, 'invoice_deleted' => 1, 'expense' => 2, 'expense_deleted' => 2); $x = $o[$a['k']] - $o[$b['k']]; return $x !== 0 ? $x : ($a['at'] < $b['at'] ? -1 : 1); });
    $take = array_slice($q, 0, $max, true); $records = array();
    foreach ($take as $k => $e) {
        if ($e['k'] === 'customer') { $i = find_user($db, 'id', $e['id']); if ($i >= 0 && $db['users'][$i]['role'] !== 'admin') { $records[$k] = biz_customer($db['users'][$i]); } }
        elseif ($e['k'] === 'invoice') { $i = find_by(items_of($db, 'invoices'), 'id', $e['id']); $records[$k] = $i >= 0 ? biz_invoice($db, $db['items']['invoices'][$i]) : array('type' => 'invoice_deleted', 'external_id' => $e['id']); }
        elseif ($e['k'] === 'expense') { $i = find_by(items_of($db, 'purchases'), 'id', $e['id']); $records[$k] = $i >= 0 ? biz_expense($db, $db['items']['purchases'][$i]) : array('type' => 'expense_deleted', 'external_id' => $e['id']); }
        else { $records[$k] = array('type' => $e['k'], 'external_id' => $e['id']); }
    }
    list($code, $res, $err) = biz_post($cfg['url'], $key, array('source' => 'cloud', 'version' => 1, 'sent_at' => gmdate('c'), 'records' => array_values($records)));
    $ok = $code >= 200 && $code < 300 && is_array($res) && !empty($res['ok']);
    $skipped = $ok && !empty($res['skipped']) && is_array($res['skipped']) ? $res['skipped'] : array();
    $msg = $ok ? '' : ($err !== '' ? $err : 'HTTP ' . $code . (is_array($res) && isset($res['message']) ? ': ' . nc_substr((string) $res['message'], 160) : ''));
    $sent = $ok ? count($take) : 0;
    $left = db_update(function (&$d) use ($take, $ok, $msg, $skipped, $code) {
        $q = meta_get($d, 'bizQueue', array());
        if ($ok) { foreach ($take as $k => $e) { if (isset($q[$k]) && $q[$k]['at'] == $e['at']) { unset($q[$k]); } } } // changed again while sending: stays queued
        $fails = $ok ? 0 : (int) (isset($d['meta']['bizLast']['fails']) ? $d['meta']['bizLast']['fails'] : 0) + 1;
        $d['meta']['bizQueue'] = $q;
        $d['meta']['bizLast'] = array('at' => gmdate('c'), 'ok' => $ok, 'code' => $code, 'error' => $msg, 'fails' => $fails, 'skipped' => array_slice($skipped, 0, 20), 'next' => $ok ? 0 : time() + min(3600, 60 * pow(2, min(6, $fails - 1))));
        return count($q);
    });
    return array('sent' => $sent, 'left' => $left, 'error' => $msg);
}

/**
 * Asks the receiver what it WOULD do with every current customer and invoice (dry_run: nothing is written there, and our queue is untouched).
 * Returns array('ok', 'would_apply', 'skipped' => [...], 'error', 'sent').
 */
function biz_dry_run() {
    $db = db_read(); $cfg = biz_cfg($db); $key = biz_key($db);
    if ($cfg['url'] === '' || $key === '') { return array('ok' => false, 'would_apply' => 0, 'skipped' => array(), 'error' => 'enter the address and the shared key first', 'sent' => 0); }
    $records = array();
    foreach ($db['users'] as $u) { if ($u['role'] !== 'admin') { $records[] = biz_customer($u); } }
    foreach (items_of($db, 'invoices') as $inv) { $records[] = biz_invoice($db, $inv); }
    if ($cfg['expenses']) { foreach (items_of($db, 'purchases') as $p) { $records[] = biz_expense($db, $p); } }
    $would = 0; $skipped = array(); $err = ''; $sent = 0;
    foreach (array_chunk($records, 40) as $chunk) {
        list($code, $res, $e) = biz_post($cfg['url'], $key, array('source' => 'cloud', 'version' => 1, 'dry_run' => true, 'sent_at' => gmdate('c'), 'records' => $chunk));
        if (!($code >= 200 && $code < 300 && is_array($res))) { $err = $e !== '' ? $e : 'HTTP ' . $code; if ($code === 409 && is_array($res) && !empty($res['skipped'])) { $skipped = array_merge($skipped, $res['skipped']); $sent += count($chunk); continue; } break; }
        $sent += count($chunk); $would += isset($res['would_apply']) ? (int) $res['would_apply'] : 0;
        if (!empty($res['skipped']) && is_array($res['skipped'])) { $skipped = array_merge($skipped, $res['skipped']); }
    }
    // what was left out, with its invoice number, amount and reason, and the total, so nothing goes missing from Business unnoticed
    $byId = array(); foreach ($records as $rec) { if ($rec['type'] === 'invoice') { $byId[$rec['external_id']] = $rec; } }
    $list = array(); $total = 0.0;
    foreach ($skipped as $x) {
        $id = isset($x['external_id']) ? (string) $x['external_id'] : ''; $inv = isset($byId[$id]) ? $byId[$id] : null;
        if ($inv) { $total += (float) $inv['total']; }
        $list[] = array('external_id' => $id, 'kind' => isset($x['kind']) ? $x['kind'] : '', 'reason' => isset($x['reason']) ? $x['reason'] : '', 'number' => $inv ? $inv['number'] : '', 'total' => $inv ? $inv['total'] : null, 'status' => $inv ? $inv['status'] : '', 'currency' => $inv ? $inv['currency'] : '');
    }
    return array('ok' => $err === '', 'would_apply' => $would, 'skipped' => array_slice($list, 0, 200), 'skipped_count' => count($skipped), 'skipped_total' => round($total, 2), 'error' => $err, 'sent' => $sent);
}

/** After the answer is out: sends what this request queued, without making the visitor wait. */
function biz_shutdown() {
    global $NC_BIZ_DIRTY;
    if (empty($NC_BIZ_DIRTY)) { return; }
    $NC_BIZ_DIRTY = false;
    if (function_exists('fastcgi_finish_request')) { @fastcgi_finish_request(); } else { while (ob_get_level() > 0) { @ob_end_flush(); } @flush(); }
    try { biz_flush(false); } catch (Exception $e) { /* never break a request over a sync */ }
}
register_shutdown_function('biz_shutdown');
