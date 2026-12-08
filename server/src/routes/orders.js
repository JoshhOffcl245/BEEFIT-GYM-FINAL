import { Router } from 'express';
import { query, callWithOut, deleteAudited } from '../db.js';
import { allow } from '../auth.js';
import { wrap, bad, id, number, text, oneOf, notFound, HttpError } from '../http.js';

// Order Processing module: members place orders; staff process them and record payments
const router = Router();
export const ORDER_STATUSES = ['Pending', 'Processing', 'Completed', 'Cancelled'];
const PAYMENT_METHODS = ['Cash', 'E-payment'];
const ORDER_HANDLERS = ['Cashier', 'Manager', 'Admin']; // Trainers can view orders but not take money or change them

const ORDER_SELECT = `
  SELECT o.order_id, o.member_id, m.full_name AS member_name, o.staff_id, s.full_name AS staff_name,
         o.order_date, o.total_amount, o.order_status, o.updated_at,
         fn_get_order_balance(o.order_id) AS balance,
         (SELECT SUM(d.quantity) FROM program_detail d WHERE d.order_id = o.order_id) AS item_count
  FROM orders o
  JOIN member m ON m.member_id = o.member_id
  LEFT JOIN staff s ON s.staff_id = o.staff_id`;

async function findOrder(orderId, user) {
  const [order] = await query(`${ORDER_SELECT} WHERE o.order_id = ?`, [orderId]);
  if (!order || (user.kind === 'member' && order.member_id !== user.id)) throw notFound('Order');
  return order;
}

router.get('/', allow('member', 'staff'), wrap(async (req, res) => {
  const where = [];
  const params = [];
  if (req.user.kind === 'member') {
    where.push('o.member_id = ?');
    params.push(req.user.id);
  } else if (req.query.member_id) {
    where.push('o.member_id = ?');
    params.push(id(req.query.member_id, 'Member'));
  }
  if (req.query.status) {
    where.push('o.order_status = ?');
    params.push(oneOf(req.query.status, 'Status', ORDER_STATUSES));
  }
  if (req.query.q) {
    where.push('(m.full_name LIKE ? OR o.order_id = ?)');
    params.push(`%${req.query.q}%`, Number(req.query.q) || 0);
  }
  const rows = await query(
    `${ORDER_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.order_date DESC, o.order_id DESC`,
    params);
  res.json(rows);
}));

router.get('/:id', allow('member', 'staff'), wrap(async (req, res) => {
  const order = await findOrder(id(req.params.id), req.user);
  const items = await query(
    `SELECT d.program_detail_id, d.program_id, p.program_name, p.duration_weeks, d.quantity, d.subtotal,
            ROUND(d.subtotal / d.quantity, 2) AS unit_price
     FROM program_detail d JOIN program p ON p.program_id = d.program_id
     WHERE d.order_id = ? ORDER BY d.program_detail_id`, [order.order_id]);
  const payments = await query(
    `SELECT payment_id, payment_date, amount, payment_method, reference_number, payment_status, notes
     FROM payment WHERE order_id = ? ORDER BY payment_date, payment_id`, [order.order_id]);
  res.json({ ...order, items, payments });
}));

// Core business process: checkout -> txn_place_order (all items saved, or none)
router.post('/', allow('member'), wrap(async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) throw bad('Your cart is empty.');
  if (items.length > 20) throw bad('An order can contain at most 20 different programs.');

  const merged = new Map();
  for (const item of items) {
    const programId = id(item.program_id, 'Program');
    const qty = number(item.quantity, 'Quantity', { min: 1, max: 12, integer: true });
    merged.set(programId, (merged.get(programId) || 0) + qty);
  }
  const payload = [...merged].map(([program_id, quantity]) => ({ program_id, quantity }));
  if (payload.some((i) => i.quantity > 12)) throw bad('Quantity per program must be between 1 and 12.');

  const { order_id } = await callWithOut('txn_place_order', [req.user.id, JSON.stringify(payload)], ['order_id']);
  res.status(201).json(await findOrder(order_id, req.user));
}));

// FR 6: update order status -> sp_update_order_status (Cancelled calls txn_cancel_order)
router.patch('/:id/status', allow('member', ...ORDER_HANDLERS), wrap(async (req, res) => {
  const status = oneOf(req.body.status, 'Status', ORDER_STATUSES);
  const order = await findOrder(id(req.params.id), req.user);

  if (req.user.kind === 'member') {
    if (status !== 'Cancelled') throw new HttpError(403, 'Members can only cancel their own orders.');
    if (order.order_status !== 'Pending') throw bad('Only pending orders can be cancelled. Please contact the front desk.');
  }

  await query('CALL sp_update_order_status(?, ?, ?)', [order.order_id, req.user.kind === 'staff' ? req.user.id : null, status]);
  res.json(await findOrder(order.order_id, req.user));
}));

// Payment of fees -> txn_record_payment
router.post('/:id/payments', allow(...ORDER_HANDLERS), wrap(async (req, res) => {
  const orderId = id(req.params.id);
  const amount = number(req.body.amount, 'Amount', { min: 0.01, max: 10000000 });
  const method = oneOf(req.body.payment_method, 'Payment method', PAYMENT_METHODS);
  const reference = text(req.body.reference_number, 'Reference number', { required: method === 'E-payment', max: 100 });
  const notes = text(req.body.notes, 'Notes', { required: false, max: 500 });

  const { payment_id } = await callWithOut('txn_record_payment',
    [orderId, req.user.id, amount, method, reference, notes], ['payment_id']);
  res.status(201).json({ payment_id, order: await findOrder(orderId, req.user) });
}));

router.delete('/:id', allow('Admin'), wrap(async (req, res) => {
  const order = await findOrder(id(req.params.id), req.user);
  const [{ payments }] = await query('SELECT COUNT(*) AS payments FROM payment WHERE order_id = ?', [order.order_id]);
  if (!['Pending', 'Cancelled'].includes(order.order_status) || payments) {
    throw bad('Only pending or cancelled orders with no payments can be deleted. Orders with payments are kept for the sales records.');
  }
  await deleteAudited('DELETE FROM orders WHERE order_id = ?', [order.order_id], {
    table: 'orders', recordId: order.order_id, actorId: req.user.id,
    details: `Order deleted (${order.order_status}, ${order.member_name}, total ${order.total_amount})`,
  });
  res.json({ message: `Order #${order.order_id} deleted.` });
}));

export default router;
