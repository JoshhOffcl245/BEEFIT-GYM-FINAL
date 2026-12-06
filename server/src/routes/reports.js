import { Router } from 'express';
import { query } from '../db.js';
import { allow } from '../auth.js';
import { wrap, bad, date, oneOf } from '../http.js';
import { ORDER_STATUSES } from './orders.js';
import { MEMBERSHIP_TYPES } from './auth.js';

// Reporting module (FR 7): sales, order and member reports for administrators and managers
const router = Router();
router.use(allow('Admin', 'Manager'));

function range(q) {
  const from = date(q.from, 'Start date');
  const to = date(q.to, 'End date');
  if (from > to) throw bad('Start date must be on or before the end date.');
  return { from, to };
}

router.get('/sales', wrap(async (req, res) => {
  const { from, to } = range(req.query);
  // CALL returns one array per SELECT in the procedure (plus a status packet)
  const [[summary], daily, programs] = await query('CALL sp_generate_sales_report(?, ?)', [from, to]);
  res.json({ from, to, summary, daily, programs });
}));

router.get('/orders', wrap(async (req, res) => {
  const { from, to } = range(req.query);
  const status = req.query.status ? oneOf(req.query.status, 'Status', ORDER_STATUSES) : null;
  const params = [from, to, ...(status ? [status] : [])];
  const orders = await query(
    `SELECT o.order_id, o.order_date, m.full_name AS member_name, s.full_name AS staff_name,
            o.total_amount, o.order_status, fn_get_order_balance(o.order_id) AS balance,
            (SELECT GROUP_CONCAT(CONCAT(p.program_name, ' x', d.quantity) SEPARATOR ', ')
               FROM program_detail d JOIN program p ON p.program_id = d.program_id
              WHERE d.order_id = o.order_id) AS items
     FROM orders o JOIN member m ON m.member_id = o.member_id LEFT JOIN staff s ON s.staff_id = o.staff_id
     WHERE DATE(o.order_date) BETWEEN ? AND ? ${status ? 'AND o.order_status = ?' : ''}
     ORDER BY o.order_date`, params);
  const byStatus = await query(
    `SELECT order_status, COUNT(*) AS orders, SUM(total_amount) AS amount
     FROM orders WHERE DATE(order_date) BETWEEN ? AND ? ${status ? 'AND order_status = ?' : ''}
     GROUP BY order_status ORDER BY FIELD(order_status, 'Pending', 'Processing', 'Completed', 'Cancelled')`, params);
  res.json({ from, to, status, orders, byStatus });
}));

router.get('/members', wrap(async (req, res) => {
  const type = req.query.type ? oneOf(req.query.type, 'Membership type', MEMBERSHIP_TYPES) : null;
  const status = req.query.status ? oneOf(req.query.status, 'Status', ['Active', 'Pending', 'Delinquent', 'Inactive']) : null;
  const rows = await query(
    `SELECT * FROM (
       SELECT m.member_id, m.full_name, m.email_address, m.membership_type, m.registration_date,
              fn_member_status(m.member_id) AS member_status,
              fn_weight_change(m.member_id) AS weight_change,
              (SELECT COUNT(*) FROM orders o WHERE o.member_id = m.member_id) AS order_count,
              (SELECT COALESCE(SUM(p.amount), 0) FROM payment p
                WHERE p.member_id = m.member_id AND p.payment_status = 'Paid') AS total_paid,
              (SELECT COUNT(*) FROM progress_record r WHERE r.member_id = m.member_id) AS progress_logs,
              (SELECT MAX(r.date_recorded) FROM progress_record r WHERE r.member_id = m.member_id) AS last_progress
       FROM member m ${type ? 'WHERE m.membership_type = ?' : ''}
     ) t ${status ? 'WHERE t.member_status = ?' : ''}
     ORDER BY t.full_name`, [...(type ? [type] : []), ...(status ? [status] : [])]);
  const counts = rows.reduce((acc, r) => ({ ...acc, [r.member_status]: (acc[r.member_status] || 0) + 1 }), {});
  res.json({ type, status, members: rows, counts });
}));

export default router;
