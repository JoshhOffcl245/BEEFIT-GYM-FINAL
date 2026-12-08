import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, deleteAudited } from '../db.js';
import { allow, STAFF_ROLES } from '../auth.js';
import { wrap, bad, id, text, email, password, phone, oneOf, notFound, HttpError } from '../http.js';

// User Management module (FR 8): administrators manage staff accounts and their roles (access level)
const router = Router();
router.use(allow('Admin'));

const SELECT = 'SELECT staff_id, full_name, contact_number, email_address, role, username, created_at FROM staff';

function readStaff(b) {
  const username = text(b.username, 'Username', { min: 3, max: 50 });
  if (!/^[A-Za-z0-9._]+$/.test(username)) throw bad('Username may only contain letters, numbers, dots and underscores.');
  return {
    full_name: text(b.full_name, 'Full name', { min: 2, max: 100 }),
    contact_number: phone(b.contact_number, 'Contact number', { required: true }),
    email_address: email(b.email_address),
    role: oneOf(b.role, 'Role', STAFF_ROLES),
    username,
  };
}

async function assertEmailFree(mail, staffId = 0) {
  const [taken] = await query(
    'SELECT 1 FROM staff WHERE email_address = ? AND staff_id <> ? UNION SELECT 1 FROM member WHERE email_address = ?',
    [mail, staffId, mail]);
  if (taken) throw new HttpError(409, 'This email address is already used by another account.');
}

router.get('/', wrap(async (_req, res) => {
  res.json(await query(`${SELECT} ORDER BY FIELD(role, 'Admin', 'Manager', 'Cashier', 'Trainer'), full_name`));
}));

router.post('/', wrap(async (req, res) => {
  const s = readStaff(req.body);
  await assertEmailFree(s.email_address);
  const hash = await bcrypt.hash(password(req.body.password), 10);
  const result = await query(
    'INSERT INTO staff (full_name, contact_number, email_address, role, username, password) VALUES (?, ?, ?, ?, ?, ?)',
    [s.full_name, s.contact_number, s.email_address, s.role, s.username, hash]);
  res.status(201).json({ staff_id: result.insertId, ...s });
}));

router.put('/:id', wrap(async (req, res) => {
  const staffId = id(req.params.id);
  const s = readStaff(req.body);
  if (staffId === req.user.id && s.role !== 'Admin') throw bad('You cannot remove your own administrator role.');
  await assertEmailFree(s.email_address, staffId);

  const newPassword = req.body.password ? await bcrypt.hash(password(req.body.password), 10) : null;
  const result = await query(
    `UPDATE staff SET full_name = ?, contact_number = ?, email_address = ?, role = ?, username = ?,
            password = COALESCE(?, password)
     WHERE staff_id = ?`,
    [s.full_name, s.contact_number, s.email_address, s.role, s.username, newPassword, staffId]);
  if (!result.affectedRows) throw notFound('Staff member');
  res.json({ staff_id: staffId, ...s });
}));

// ON DELETE SET NULL keeps the staff member's programs and processed orders
router.delete('/:id', wrap(async (req, res) => {
  const staffId = id(req.params.id);
  if (staffId === req.user.id) throw bad('You cannot delete your own account while logged in.');
  const [staff] = await query('SELECT full_name, role FROM staff WHERE staff_id = ?', [staffId]);
  if (!staff) throw notFound('Staff member');
  const result = await deleteAudited('DELETE FROM staff WHERE staff_id = ?', [staffId], {
    table: 'staff', recordId: staffId, actorId: req.user.id, details: `Staff account deleted: ${staff.full_name} (${staff.role})`,
  });
  if (!result.affectedRows) throw notFound('Staff member');
  res.json({ message: 'Staff account deleted.' });
}));

export default router;
