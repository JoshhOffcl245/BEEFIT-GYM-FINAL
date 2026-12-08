// End-to-end API test: reloads the database, starts the server, and exercises every
// transaction (commit + rollback), procedure, trigger, function, CRUD module and role rule.
// Run: npm test   (MySQL/MariaDB must be running; the demo data is reloaded afterwards)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sqlFile = path.join(root, 'database', 'IM101_Beefit_Database.sql');
const mysqlBin = process.env.MYSQL_BIN || (fs.existsSync('C:/xampp/mysql/bin/mysql.exe') ? 'C:/xampp/mysql/bin/mysql.exe' : 'mysql');
const PORT = 4111;
const BASE = `http://localhost:${PORT}/api`;
let server;

function loadDatabase() {
  const args = ['-u', process.env.DB_USER || 'root', '--default-character-set=utf8mb4'];
  if (process.env.DB_PASSWORD) args.push(`-p${process.env.DB_PASSWORD}`);
  execFileSync(mysqlBin, args, { input: fs.readFileSync(sqlFile), stdio: ['pipe', 'ignore', 'inherit'] });
}

async function api(method, url, token, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}
const login = async (email) => (await api('POST', '/auth/login', null, { email, password: 'Beefit@123' })).body.token;
const todayStr = () => new Date().toLocaleDateString('en-CA');
const salesToday = async (token) => (await api('GET', `/reports/sales?from=${todayStr()}&to=${todayStr()}`, token)).body.summary;

let admin, cashier, manager, trainer, juan;

before(async () => {
  loadDatabase();
  server = spawn(process.execPath, ['src/index.js'], { cwd: path.join(root, 'server'), env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${BASE}/auth/me`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  [admin, cashier, manager, trainer, juan] = await Promise.all([
    login('admin@beefit.com'), login('andrea.lim@beefit.com'), login('liza.mendoza@beefit.com'),
    login('marco.delarosa@beefit.com'), login('juan.delacruz@example.com'),
  ]);
});

after(() => {
  server?.kill();
  loadDatabase(); // leave pristine demo data behind
});

test('authentication and validation', async () => {
  assert.equal((await api('POST', '/auth/login', null, { email: 'admin@beefit.com', password: 'wrong' })).status, 401);
  assert.equal((await api('GET', '/dashboard')).status, 401);
  assert.ok(admin && cashier && manager && trainer && juan, 'all demo logins work');
  const me = await api('GET', '/auth/me', admin);
  assert.equal(me.body.user.role, 'Admin');

  // impossible dates are a 400, not a 500 from MySQL strict mode
  const feb31 = await api('POST', '/progress', juan, { date_recorded: '2026-02-31', weight_kg: 70 });
  assert.equal(feb31.status, 400);
  assert.match(feb31.body.error, /valid date/);
  assert.equal((await api('GET', '/reports/sales?from=2026-02-30&to=2026-03-05', admin)).status, 400);
  assert.equal((await api('POST', '/progress', juan, { date_recorded: ['2026-01-01'], weight_kg: 70 })).status, 400);
  const leap = await api('POST', '/progress', juan, { date_recorded: '2024-02-29', weight_kg: 70 });
  assert.equal(leap.status, 201, 'leap day is valid');
  await api('DELETE', `/progress/${leap.body.progress_id}`, juan); // keep juan's history as the later tests expect

  const big = await api('POST', '/progress', juan, { notes: 'x'.repeat(200000) });
  assert.equal(big.status, 413);
});

test('sp_register_member: registers, derives username, rejects duplicate emails', async () => {
  const reg = await api('POST', '/auth/register', null, { full_name: 'Test Member', email: 'Juan.DelaCruz@example.org', password: 'secret123' });
  assert.equal(reg.status, 201);
  const profile = await api('GET', '/profile', reg.body.token);
  assert.equal(profile.body.username, 'juan.delacruz1', 'username derived from email and made unique');
  assert.equal(profile.body.membership_type, 'Regular');

  const dupMember = await api('POST', '/auth/register', null, { full_name: 'X', email: 'maria.santos@example.com', password: 'secret123' });
  assert.equal(dupMember.status, 400);
  const dupStaff = await api('POST', '/auth/register', null, { full_name: 'Xy', email: 'admin@beefit.com', password: 'secret123' });
  assert.match(dupStaff.body.error, /already registered/);
  const weak = await api('POST', '/auth/register', null, { full_name: 'Weak Pw', email: 'weak@example.com', password: 'short' });
  assert.equal(weak.status, 400);
});

test('txn_place_order: commit, and rollback when a program is unavailable', async () => {
  const before = (await api('GET', '/orders', admin)).body.length;
  const ok = await api('POST', '/orders', juan, { items: [{ program_id: 1, quantity: 1 }, { program_id: 4, quantity: 2 }] });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.total_amount, 1500 + 2 * 1800);
  assert.equal(ok.body.order_status, 'Pending');

  const fail = await api('POST', '/orders', juan, { items: [{ program_id: 1, quantity: 1 }, { program_id: 11, quantity: 1 }] });
  assert.equal(fail.status, 400);
  assert.match(fail.body.error, /no longer available/);
  assert.equal((await api('GET', '/orders', admin)).body.length, before + 1, 'failed order left no rows behind');
});

test('txn_record_payment + trg_payment_after_insert + fn_get_order_balance', async () => {
  const order = (await api('POST', '/orders', juan, { items: [{ program_id: 3, quantity: 2 }] })).body; // 5000
  const s0 = await salesToday(admin);

  const partial = await api('POST', `/orders/${order.order_id}/payments`, cashier, { amount: 2000, payment_method: 'Cash' });
  assert.equal(partial.status, 201);
  assert.equal(partial.body.order.order_status, 'Processing');
  assert.equal(partial.body.order.balance, 3000);
  const s1 = await salesToday(admin);
  assert.equal(s1.gross_sales, s0.gross_sales + 2000, 'trigger updated daily_sales_summary');

  // rollback: overpayment -> payment row and summary change are undone
  const over = await api('POST', `/orders/${order.order_id}/payments`, cashier, { amount: 9999, payment_method: 'Cash' });
  assert.equal(over.status, 400);
  assert.match(over.body.error, /exceeds the outstanding balance/);
  const after = await api('GET', `/orders/${order.order_id}`, cashier);
  assert.equal(after.body.payments.length, 1);
  assert.equal(after.body.balance, 3000);
  assert.equal((await salesToday(admin)).gross_sales, s1.gross_sales, 'summary unchanged after rollback');

  assert.equal((await api('POST', `/orders/${order.order_id}/payments`, cashier, { amount: 100, payment_method: 'E-payment' })).status, 400);

  // rollback: duplicate reference number
  const dupRef = await api('POST', `/orders/${order.order_id}/payments`, cashier, { amount: 100, payment_method: 'E-payment', reference_number: 'GC-1001' });
  assert.equal(dupRef.status, 409);
  assert.equal((await salesToday(admin)).gross_sales, s1.gross_sales);

  const full = await api('POST', `/orders/${order.order_id}/payments`, cashier, { amount: 3000, payment_method: 'E-payment', reference_number: 'GC-TEST-1' });
  assert.equal(full.body.order.order_status, 'Completed');
  assert.equal(full.body.order.balance, 0);
  const closed = await api('POST', `/orders/${order.order_id}/payments`, cashier, { amount: 1, payment_method: 'Cash' });
  assert.match(closed.body.error, /already Completed/);
});

test('sp_update_order_status + txn_cancel_order + trg_order_before_update', async () => {
  // trigger: cannot complete with a balance
  const order = (await api('POST', '/orders', juan, { items: [{ program_id: 5, quantity: 1 }] })).body; // 1200
  const early = await api('PATCH', `/orders/${order.order_id}/status`, cashier, { status: 'Completed' });
  assert.equal(early.status, 400);
  assert.match(early.body.error, /unpaid balance/);

  const toProcessing = await api('PATCH', `/orders/${order.order_id}/status`, cashier, { status: 'Processing' });
  assert.equal(toProcessing.body.order_status, 'Processing');

  // commit: cancel a partly paid order -> payments refunded, refund recorded in summary
  await api('POST', `/orders/${order.order_id}/payments`, cashier, { amount: 500, payment_method: 'Cash' });
  const s0 = await salesToday(admin);
  const cancel = await api('PATCH', `/orders/${order.order_id}/status`, cashier, { status: 'Cancelled' });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.order_status, 'Cancelled');
  const detail = await api('GET', `/orders/${order.order_id}`, cashier);
  assert.ok(detail.body.payments.every((p) => p.payment_status === 'Refunded'));
  assert.equal((await salesToday(admin)).refunds, s0.refunds + 500);

  // rollback: cancelling a Completed order (seed order #1) is blocked by the trigger, refunds undone
  const s1 = await salesToday(admin);
  const blocked = await api('PATCH', '/orders/1/status', cashier, { status: 'Cancelled' });
  assert.equal(blocked.status, 400);
  assert.match(blocked.body.error, /final/);
  const o1 = await api('GET', '/orders/1', cashier);
  assert.equal(o1.body.order_status, 'Completed');
  assert.ok(o1.body.payments.every((p) => p.payment_status === 'Paid'), 'refund statements rolled back');
  assert.equal((await salesToday(admin)).refunds, s1.refunds);
});

test('member order rules and admin delete', async () => {
  const mine = (await api('POST', '/orders', juan, { items: [{ program_id: 9, quantity: 1 }] })).body;
  assert.equal((await api('PATCH', `/orders/${mine.order_id}/status`, juan, { status: 'Processing' })).status, 403);
  assert.equal((await api('GET', '/orders/2', juan)).status, 404, "cannot see another member's order");
  const cancelled = await api('PATCH', `/orders/${mine.order_id}/status`, juan, { status: 'Cancelled' });
  assert.equal(cancelled.body.order_status, 'Cancelled');
  assert.equal((await api('DELETE', '/orders/1', admin)).status, 400, 'paid orders are kept');
  assert.equal((await api('DELETE', `/orders/${mine.order_id}`, admin)).status, 200);
});

test('trg_program_after_update writes the audit log; program CRUD', async () => {
  assert.equal((await api('POST', '/programs', trainer, { program_name: 'Trainer Program', price: 999, duration_weeks: 2 })).status, 403, 'trainers cannot change the catalog');
  const created = await api('POST', '/programs', manager, { program_name: 'Test Program', price: 999, duration_weeks: 2 });
  assert.equal(created.status, 201);
  const pid = created.body.program_id;
  await api('PUT', `/programs/${pid}`, manager, { program_name: 'Test Program', price: 1099, duration_weeks: 2, availability: 'Unavailable' });
  const audit = (await api('GET', '/audit?table=program', admin)).body.filter((a) => a.record_id === pid);
  assert.deepEqual(audit.map((a) => a.action).sort(), ['AVAILABILITY_CHANGE', 'PRICE_CHANGE']);
  assert.equal(audit[0].actor_name, 'Liza Mendoza');
  assert.equal((await api('POST', '/programs', manager, { program_name: 'Bad', price: -5, duration_weeks: 2 })).status, 400);
  assert.equal((await api('DELETE', `/programs/${pid}`, trainer)).status, 403);
  assert.equal((await api('DELETE', '/programs/1', manager)).status, 409, 'program with orders is protected');
  assert.equal((await api('DELETE', `/programs/${pid}`, manager)).status, 200);
  const del = (await api('GET', '/audit?table=program', admin)).body.find((a) => a.record_id === pid && a.action === 'DELETE');
  assert.ok(del, 'program delete is in the audit log');
});

test('progress CRUD + fn_weight_change + fn_member_status', async () => {
  const start = (await api('GET', '/progress', juan)).body;
  assert.equal(start.weight_change, -3.2);
  const add = await api('POST', '/progress', juan, { date_recorded: todayStr(), weight_kg: 78.2, workout_duration_min: 50 });
  assert.equal(add.status, 201);
  assert.equal((await api('GET', '/progress', juan)).body.weight_change, -4.2);
  assert.equal((await api('POST', '/progress', juan, { date_recorded: todayStr() })).status, 400);
  assert.equal((await api('POST', '/progress', juan, { date_recorded: '2099-01-01', weight_kg: 70 })).status, 400);
  assert.equal((await api('PUT', `/progress/${add.body.progress_id}`, juan, { date_recorded: todayStr(), weight_kg: 78.0 })).status, 200);
  assert.equal((await api('DELETE', `/progress/${add.body.progress_id}`, juan)).status, 200);
  const staffView = await api('GET', '/progress?member_id=1', trainer);
  assert.equal(staffView.body.records.length, 6);

  const statuses = Object.fromEntries((await api('GET', '/members', trainer)).body.map((m) => [m.member_id, m.member_status]));
  assert.equal(statuses[5], 'Active');
  assert.equal(statuses[7], 'Delinquent');
  assert.equal(statuses[12], 'Inactive');
});

test('sp_generate_sales_report and other reports; role-based access', async () => {
  const sales = await api('GET', '/reports/sales?from=2026-11-01&to=2026-11-30', manager);
  assert.equal(sales.status, 200);
  assert.equal(sales.body.summary.gross_sales, 1500 + 3700 + 2000 + 2000 + 1500 + 15000 + 4000);
  assert.equal(sales.body.daily.length, 7);
  assert.equal(sales.body.programs[0].program_name, 'Annual Membership');
  assert.equal((await api('GET', '/reports/sales?from=2026-12-31&to=2026-12-01', admin)).status, 400);

  assert.equal((await api('GET', '/reports/orders?from=2026-11-01&to=2026-12-31', admin)).status, 200);
  assert.ok((await api('GET', '/reports/members', admin)).body.members.length >= 12);

  assert.equal((await api('GET', '/reports/sales?from=2026-11-01&to=2026-11-30', cashier)).status, 403);
  assert.equal((await api('GET', '/staff', manager)).status, 403);
  assert.equal((await api('GET', '/members', juan)).status, 403);
  assert.equal((await api('POST', '/programs', juan, { program_name: 'Hack', price: 1, duration_weeks: 1 })).status, 403);
});

test('admin manages staff and member accounts', async () => {
  const s = await api('POST', '/staff', admin, { full_name: 'New Cashier', contact_number: '09170000000', email_address: 'new.cashier@beefit.com', role: 'Cashier', username: 'ncashier', password: 'cashier123' });
  assert.equal(s.status, 201);
  assert.equal((await api('POST', '/staff', admin, { full_name: 'Dup', contact_number: '0917000000', email_address: 'juan.delacruz@example.com', role: 'Trainer', username: 'dup', password: 'secret123' })).status, 409);
  assert.equal((await api('PUT', `/staff/${s.body.staff_id}`, admin, { ...s.body, role: 'Manager' })).status, 200);
  const relog = await api('POST', '/auth/login', null, { email: 'new.cashier@beefit.com', password: 'cashier123' });
  assert.equal(relog.body.user.role, 'Manager');
  assert.equal((await api('PUT', '/staff/1', admin, { full_name: 'Ramon Villanueva', contact_number: '09171234501', email_address: 'admin@beefit.com', role: 'Cashier', username: 'admin' })).status, 400);
  assert.equal((await api('DELETE', '/staff/1', admin)).status, 400);
  assert.equal((await api('DELETE', `/staff/${s.body.staff_id}`, admin)).status, 200);

  const m = await api('POST', '/members', admin, { full_name: 'Walk In', email_address: 'walkin@example.com', password: 'walkin123', membership_type: 'Student' });
  assert.equal(m.status, 201);
  const reg = (await api('GET', '/audit?table=member', admin)).body.find((a) => a.record_id === m.body.member_id);
  assert.equal(reg.actor_name, 'Ramon Villanueva');
  assert.equal((await api('PUT', `/members/${m.body.member_id}`, admin, { full_name: 'Walk In Updated', email_address: 'walkin@example.com', membership_type: 'Premium' })).status, 200);
  assert.equal((await api('DELETE', `/members/${m.body.member_id}`, admin)).status, 200);
});

test('loophole fixes: roles, forward-only status, protected history, stale tokens, login limit', async () => {
  // trainers can view orders but not take payments or change status
  const order = (await api('POST', '/orders', juan, { items: [{ program_id: 5, quantity: 1 }] })).body; // 1200
  assert.equal((await api('GET', `/orders/${order.order_id}`, trainer)).status, 200);
  assert.equal((await api('POST', `/orders/${order.order_id}/payments`, trainer, { amount: 1200, payment_method: 'Cash' })).status, 403);
  assert.equal((await api('PATCH', `/orders/${order.order_id}/status`, trainer, { status: 'Processing' })).status, 403);

  // a partly paid order cannot be pushed back to Pending (which would let the member cancel it as a refund)
  await api('POST', `/orders/${order.order_id}/payments`, cashier, { amount: 500, payment_method: 'Cash' });
  const back = await api('PATCH', `/orders/${order.order_id}/status`, cashier, { status: 'Pending' });
  assert.equal(back.status, 400);
  assert.match(back.body.error, /back to Pending/);
  assert.equal((await api('PATCH', `/orders/${order.order_id}/status`, juan, { status: 'Cancelled' })).status, 400);

  // orders with payments (even refunded ones) and members with payments cannot be deleted
  await api('PATCH', `/orders/${order.order_id}/status`, cashier, { status: 'Cancelled' });
  assert.equal((await api('DELETE', `/orders/${order.order_id}`, admin)).status, 400);
  const delMember = await api('DELETE', '/members/1', admin);
  assert.equal(delMember.status, 409);
  assert.match(delMember.body.error, /payment history/);

  // a demoted or deleted account loses access straight away, without waiting for the token to expire
  const s = (await api('POST', '/staff', admin, { full_name: 'Temp Admin', contact_number: '09170000001', email_address: 'temp.admin@beefit.com', role: 'Admin', username: 'tempadmin', password: 'tempadmin1' })).body;
  const tempToken = await (async () => (await api('POST', '/auth/login', null, { email: 'temp.admin@beefit.com', password: 'tempadmin1' })).body.token)();
  assert.equal((await api('GET', '/staff', tempToken)).status, 200);
  await api('PUT', `/staff/${s.staff_id}`, admin, { ...s, role: 'Trainer' });
  assert.equal((await api('GET', '/staff', tempToken)).status, 403, 'old token carries the new role');
  await api('DELETE', `/staff/${s.staff_id}`, admin);
  assert.equal((await api('GET', '/dashboard', tempToken)).status, 401, 'deleted account is signed out');
  assert.ok((await api('GET', '/audit?table=staff', admin)).body.some((a) => a.record_id === s.staff_id && a.action === 'DELETE'));

  // login attempt limit: 5 failures, then locked
  for (let i = 0; i < 5; i++) {
    assert.equal((await api('POST', '/auth/login', null, { email: 'nobody@example.com', password: 'wrong' })).status, 401);
  }
  assert.equal((await api('POST', '/auth/login', null, { email: 'nobody@example.com', password: 'wrong' })).status, 429);
});
