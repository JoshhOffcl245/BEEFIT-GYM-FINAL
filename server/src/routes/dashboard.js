import { Router } from 'express';
import { query } from '../db.js';
import { allow } from '../auth.js';
import { wrap, today } from '../http.js';

const router = Router();

router.get('/', allow('member', 'staff'), wrap(async (req, res) => {
  if (req.user.kind === 'member') {
    const memberId = req.user.id;
    const [[stats], recentOrders, progress] = await Promise.all([
      query(
        `SELECT fn_member_status(?) AS member_status, fn_weight_change(?) AS weight_change,
                (SELECT weight_kg FROM progress_record WHERE member_id = ? AND weight_kg IS NOT NULL
                  ORDER BY date_recorded DESC, progress_id DESC LIMIT 1) AS latest_weight,
                (SELECT COUNT(*) FROM progress_record WHERE member_id = ?
                  AND date_recorded >= CURRENT_DATE - INTERVAL 30 DAY) AS workouts_30d,
                (SELECT COALESCE(SUM(workout_duration_min), 0) FROM progress_record WHERE member_id = ?
                  AND date_recorded >= CURRENT_DATE - INTERVAL 30 DAY) AS minutes_30d,
                (SELECT COUNT(*) FROM orders WHERE member_id = ? AND order_status IN ('Pending', 'Processing')) AS open_orders`,
        Array(6).fill(memberId)),
      query(
        `SELECT order_id, order_date, total_amount, order_status, fn_get_order_balance(order_id) AS balance
         FROM orders WHERE member_id = ? ORDER BY order_date DESC LIMIT 5`, [memberId]),
      query(
        `SELECT date_recorded, weight_kg, workout_duration_min FROM progress_record
         WHERE member_id = ? ORDER BY date_recorded DESC, progress_id DESC LIMIT 12`, [memberId]),
    ]);
    return res.json({ kind: 'member', stats, recentOrders, progress: progress.reverse() });
  }

  const [[stats], recentOrders, week] = await Promise.all([
    query(
      `SELECT (SELECT COUNT(*) FROM orders WHERE order_status = 'Pending') AS pending_orders,
              (SELECT COUNT(*) FROM orders WHERE order_status = 'Processing') AS processing_orders,
              (SELECT COALESCE(gross_sales - refunds, 0) FROM daily_sales_summary WHERE summary_date = ?) AS sales_today,
              (SELECT COUNT(*) FROM member) AS members,
              (SELECT COUNT(*) FROM program WHERE availability = 'Available') AS active_programs,
              (SELECT COALESCE(SUM(fn_get_order_balance(order_id)), 0) FROM orders
                WHERE order_status IN ('Pending', 'Processing')) AS receivables`, [today()]),
    query(
      `SELECT o.order_id, o.order_date, m.full_name AS member_name, o.total_amount, o.order_status,
              fn_get_order_balance(o.order_id) AS balance
       FROM orders o JOIN member m ON m.member_id = o.member_id
       ORDER BY o.order_date DESC LIMIT 8`),
    query(
      `SELECT summary_date, gross_sales - refunds AS net_sales FROM daily_sales_summary
       WHERE summary_date >= CURRENT_DATE - INTERVAL 29 DAY ORDER BY summary_date`),
  ]);
  res.json({ kind: 'staff', stats: { ...stats, sales_today: stats.sales_today || 0 }, recentOrders, sales: week });
}));

export default router;
