// Notch Business sync: signed, full-state records, queued in the same write, retried on failure, nothing sent while it is off.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { ADMIN, CLIENT, startServer, wait } from './helpers.mjs';

const KEY = 'shared-key-for-tests-0123456789';
let S, admin, clientId, rx, hits = [], mode = 'ok', port;

before(async () => {
  S = await startServer();
  admin = S.client();
  assert.equal((await admin.login(ADMIN.email, ADMIN.password)).status, 200);
  const r = await S.client().call('auth/register', { name: CLIENT.name, email: CLIENT.email, password: CLIENT.password, phone: '01000000000' });
  clientId = r.json.user.id;
  rx = createServer((req, res) => {
    let raw = ''; req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const ts = req.headers['x-notch-timestamp'];
      const good = createHmac('sha256', KEY).update(`${ts}.${raw}`).digest('hex') === req.headers['x-notch-signature'];
      hits.push({ good, body: good ? JSON.parse(raw) : null });
      if (mode === 'down') { res.writeHead(503); return res.end('{}'); }
      if (good && JSON.parse(raw).dry_run) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, would_apply: JSON.parse(raw).records.length, skipped: [{ kind: 'invoice', external_id: 'x', reason: 'draft' }] })); }
      res.writeHead(good ? 200 : 401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: good, applied: good ? JSON.parse(raw).records.length : 0 }));
    });
  });
  await new Promise((ok) => rx.listen(0, '127.0.0.1', ok)); port = rx.address().port;
});
after(() => { S.stop(); rx.close(); });

const records = () => hits.flatMap((h) => (h.good ? h.body.records : []));
const lastInvoice = (id) => records().filter((r) => r.type === 'invoice' && r.external_id === id).pop();

test('off by default: changes are not queued or sent', async () => {
  const inv = (await admin.call('admin/invoice-save', { uid: clientId, items: [{ desc: 'Before', amount: 100 }], status: 'due' })).json.invoice;
  await wait(300);
  assert.equal(hits.length, 0);
  assert.ok(inv.id);
});

test('settings: address must be https, key needed to turn on, test is signed', async () => {
  assert.equal((await admin.call('admin/biz-save', { url: 'http://example.com/x', key: KEY, on: true })).status, 422);
  assert.equal((await admin.call('admin/biz-save', { url: `http://127.0.0.1:${port}/api/cloud/sync`, on: true })).status, 422);
  const s = await admin.call('admin/biz-save', { url: `http://127.0.0.1:${port}/api/cloud/sync`, key: ` "${KEY}" `, on: true });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.on, true); assert.equal(s.json.keyCheck.length, KEY.length); assert.equal(JSON.stringify(s.json).includes(KEY), false);
  const t = await admin.call('admin/biz-test', {});
  assert.equal(t.json.ok, true);
  assert.equal(hits.at(-1).good, true);
});

test('an invoice, its payment, edit and refund arrive as full state; sending twice does not double', async () => {
  hits = [];
  const inv = (await admin.call('admin/invoice-save', { uid: clientId, items: [{ desc: 'Hosting', amount: 1000 }], status: 'due' })).json.invoice;
  await wait(400);
  let r = lastInvoice(inv.id);
  assert.ok(r, 'invoice sent'); assert.equal(r.total, 1000); assert.equal(r.status, 'due'); assert.equal(r.customer.email, CLIENT.email); assert.equal(r.payments.length, 0);
  await admin.call('admin/invoice-payment', { id: inv.id, amount: 400, method: 'Cash', fee: 10, ref: 'A1' });
  await wait(400);
  r = lastInvoice(inv.id);
  assert.equal(r.payments.length, 1); assert.equal(r.payments[0].fee, 10); assert.equal(r.paid, 400);
  const pid = r.payments[0].external_id;
  await admin.call('admin/invoice-payment', { id: inv.id, amount: 600, method: 'Bank' });
  await admin.call('admin/invoice-refund', { id: inv.id, amount: 100 });
  await wait(500);
  r = lastInvoice(inv.id);
  assert.equal(r.payments.length, 3); assert.equal(r.payments[0].external_id, pid, 'same payment keeps its id');
  assert.deepEqual(r.payments.map((p) => p.type), ['payment', 'payment', 'refund']);
  assert.equal(r.paid, 900); assert.equal(r.balance, 100);
  // the ledger is always whole, so the receiver can replace instead of add
  assert.equal(new Set(r.payments.map((p) => p.external_id)).size, 3);
});

test('when the receiver is down nothing is lost: it stays queued and goes on the next send', async () => {
  hits = []; mode = 'down';
  const inv = (await admin.call('admin/invoice-save', { uid: clientId, items: [{ desc: 'Domain', amount: 250 }], status: 'due' })).json.invoice;
  await wait(500);
  let st = (await admin.call('admin/biz')).json;
  assert.ok(st.queued >= 1); assert.equal(st.last.ok, false);
  mode = 'ok'; hits = [];
  const sent = await admin.call('admin/biz-send', {});
  assert.equal(sent.json.error, ''); assert.equal((await admin.call('admin/biz')).json.queued, 0);
  assert.ok(lastInvoice(inv.id));
});

test('a deleted invoice is announced, and "send everything" resends the lot', async () => {
  hits = [];
  const inv = (await admin.call('admin/invoice-save', { uid: clientId, items: [{ desc: 'Temp', amount: 5 }], status: 'draft' })).json.invoice;
  await wait(300);
  const del = await admin.call('admin/item-delete', { id: inv.id }, { res: 'invoices' });
  await wait(400);
  assert.equal(del.status, 200, JSON.stringify(del.json)); assert.ok(records().some((r) => r.type === 'invoice_deleted' && r.external_id === inv.id));
  hits = [];
  const all = await admin.call('admin/biz-all', {});
  assert.equal(all.status, 200); assert.ok(all.json.queued >= 3);
  assert.ok(records().some((r) => r.type === 'customer' && r.email === CLIENT.email));
});

test('only admins reach the sync settings', async () => {
  const c = S.client(); await c.login(CLIENT.email, CLIENT.password);
  assert.equal((await c.call('admin/biz')).status, 403);
});

test('preview asks the receiver with dry_run and leaves our queue alone; purchases are sent as expenses', async () => {
  hits = [];
  const before = (await admin.call('admin/biz')).json.queued;
  const r = await admin.call('admin/biz-dry', {});
  assert.equal(r.json.ok, true); assert.ok(r.json.would_apply >= 3); assert.equal(r.json.skipped_count >= 1, true);
  assert.ok(hits.length >= 1 && hits.every((h) => h.body.dry_run === true));
  assert.equal((await admin.call('admin/biz')).json.queued, before);
  hits = [];
  await admin.call('admin/item-save', { item: { item: 'Domain buy', amount: 50, status: 'due' } }, { res: 'purchases' });
  await wait(400);
  const ex = records().find((x) => x.type === 'expense'); assert.ok(ex); assert.equal(ex.amount, 50); assert.equal(ex.status, 'due');
});
