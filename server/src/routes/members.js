import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, callWithOut, deleteAudited } from '../db.js';
import { allow } from '../auth.js';
import { wrap, id, text, email, password, phone, date, oneOf, notFound, HttpError } from '../http.js';
import { MEMBERSHIP_TYPES } from './auth.js';

// User Management module (FR 8): staff can look up members; only admins add, edit and delete them
const router = Router();

router.get('/', allow('staff'), wrap(async (req, res) => {
  const q = req.query.q ? `%${req.query.q}%` : null;
  const rows = await query(
    `SELECT m.member_id, m.full_name, m.email_address, m.contact_number, m.date_of_birth, m.membership_type,
            m.registration_date, m.username, fn_member_status(m.member_id) AS member_status,
            (SELECT COUNT(*) FROM orders o WHERE o.member_id = m.member_id) AS order_count
     FROM member m
     ${q ? 'WHERE m.full_name LIKE ? OR m.email_address LIKE ? OR m.username LIKE ?' : ''}
     ORDER BY m.full_name`, q ? [q, q, q] : []);
  res.json(rows);
}));

router.get('/:id', allow('staff'), wrap(async (req, res) => {
  const [member] = await query(
    `SELECT member_id, full_name, email_address, contact_number, date_of_birth, membership_type, registration_date,
            username, fn_member_status(member_id) AS member_status, fn_weight_change(member_id) AS weight_change
     FROM member WHERE member_id = ?`, [id(req.params.id)]);
  if (!member) throw notFound('Member');
  res.json(member);
}));

function readMember(b) {
  return {
    full_name: text(b.full_name, 'Full name', { min: 2, max: 100 }),
    email_address: email(b.email_address),
    contact_number: phone(b.contact_number),
    date_of_birth: date(b.date_of_birth, 'Date of birth', { required: false, notFuture: true }),
    membership_type: oneOf(b.membership_type, 'Membership type', MEMBERSHIP_TYPES, { fallback: 'Regular' }),
  };
}

// Admin "Add member" uses the same sp_register_member as self sign-up
router.post('/', allow('Admin'), wrap(async (req, res) => {
  const m = readMember(req.body);
  const hash = await bcrypt.hash(password(req.body.password), 10);
  const { member_id } = await callWithOut('sp_register_member',
    [m.full_name, m.email_address, hash, m.contact_number, m.date_of_birth, m.membership_type, req.user.id], ['member_id']);
  res.status(201).json({ member_id, ...m });
}));

router.put('/:id', allow('Admin'), wrap(async (req, res) => {
  const memberId = id(req.params.id);
  const m = readMember(req.body);
  const [taken] = await query(
    'SELECT 1 FROM member WHERE email_address = ? AND member_id <> ? UNION SELECT 1 FROM staff WHERE email_address = ?',
    [m.email_address, memberId, m.email_address]);
  if (taken) throw new HttpError(409, 'This email address is already registered.');

  const newPassword = req.body.password ? await bcrypt.hash(password(req.body.password), 10) : null;
  const result = await query(
    `UPDATE member SET full_name = ?, email_address = ?, contact_number = ?, date_of_birth = ?, membership_type = ?,
            password = COALESCE(?, password)
     WHERE member_id = ?`,
    [m.full_name, m.email_address, m.contact_number, m.date_of_birth, m.membership_type, newPassword, memberId]);
  if (!result.affectedRows) throw notFound('Member');
  res.json({ member_id: memberId, ...m });
}));

// ON DELETE CASCADE removes the member's orders, order lines and progress records.
// Members with any payment are refused, so paid history can't be erased through this route.
router.delete('/:id', allow('Admin'), wrap(async (req, res) => {
  const memberId = id(req.params.id);
  const [member] = await query(
    'SELECT full_name, (SELECT COUNT(*) FROM payment p WHERE p.member_id = m.member_id) AS payments FROM member m WHERE member_id = ?',
    [memberId]);
  if (!member) throw notFound('Member');
  if (member.payments) {
    throw new HttpError(409, "This member has payment history, so the account can't be deleted. Payment records are kept for the sales reports.");
  }
  const result = await deleteAudited('DELETE FROM member WHERE member_id = ?', [memberId], {
    table: 'member', recordId: memberId, actorId: req.user.id, details: `Member deleted: ${member.full_name}`,
  });
  if (!result.affectedRows) throw notFound('Member');
  res.json({ message: 'Member deleted together with their unpaid orders and progress records.' });
}));

export default router;
