import { Router } from 'express';
import { query } from '../db.js';
import { allow } from '../auth.js';
import { wrap, oneOf } from '../http.js';

// Audit trail written by triggers and procedures (admin only)
const router = Router();
router.use(allow('Admin'));

router.get('/', wrap(async (req, res) => {
  const table = req.query.table ? oneOf(req.query.table, 'Table', ['member', 'orders', 'payment', 'program', 'staff']) : null;
  const rows = await query(
    `SELECT a.log_id, a.table_name, a.record_id, a.action, a.details, a.actor_type, a.actor_id, a.logged_at,
            CASE a.actor_type WHEN 'staff' THEN s.full_name WHEN 'member' THEN m.full_name ELSE 'System' END AS actor_name
     FROM audit_log a
     LEFT JOIN staff s  ON a.actor_type = 'staff'  AND s.staff_id  = a.actor_id
     LEFT JOIN member m ON a.actor_type = 'member' AND m.member_id = a.actor_id
     ${table ? 'WHERE a.table_name = ?' : ''}
     ORDER BY a.log_id DESC LIMIT 300`, table ? [table] : []);
  res.json(rows);
}));

export default router;
