import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, callWithOut } from '../db.js';
import { signToken, requireAuth, assertLoginAllowed, recordLoginFailure, clearLoginFailures } from '../auth.js';
import { wrap, bad, HttpError, text, email, password, phone, date, oneOf } from '../http.js';

export const MEMBERSHIP_TYPES = ['Regular', 'Premium', 'Student'];
const router = Router();

// FR 1: members register with full name, email address and password (other fields optional)
router.post('/register', wrap(async (req, res) => {
  const b = req.body;
  const fullName = text(b.full_name, 'Full name', { min: 2, max: 100 });
  const mail = email(b.email);
  const pw = password(b.password);
  if (b.confirm_password !== undefined && b.confirm_password !== b.password) throw bad('Passwords do not match.');
  const contact = phone(b.contact_number);
  const dob = date(b.date_of_birth, 'Date of birth', { required: false, notFuture: true });
  const type = oneOf(b.membership_type, 'Membership type', MEMBERSHIP_TYPES, { fallback: 'Regular' });

  const hash = await bcrypt.hash(pw, 10);
  const { member_id } = await callWithOut('sp_register_member', [fullName, mail, hash, contact, dob, type, null], ['member_id']);

  const user = { id: member_id, kind: 'member', role: 'Member', name: fullName, email: mail };
  res.status(201).json({ token: signToken(user), user });
}));

// FR 1 + Security module: one login for members and staff, by email and password
router.post('/login', wrap(async (req, res) => {
  const mail = email(req.body.email);
  const pw = typeof req.body.password === 'string' ? req.body.password : '';
  if (!pw) throw bad('Password is required.');
  const limitKey = `${req.ip}|${mail}`;
  assertLoginAllowed(limitKey);

  const [staff] = await query('SELECT staff_id, full_name, email_address, role, password FROM staff WHERE email_address = ?', [mail]);
  const [member] = staff ? [] : await query('SELECT member_id, full_name, email_address, password FROM member WHERE email_address = ?', [mail]);
  const account = staff || member;

  if (!account || !(await bcrypt.compare(pw, account.password))) {
    recordLoginFailure(limitKey);
    throw new HttpError(401, 'Incorrect email or password.');
  }
  clearLoginFailures(limitKey);

  const user = staff
    ? { id: staff.staff_id, kind: 'staff', role: staff.role, name: staff.full_name, email: staff.email_address }
    : { id: member.member_id, kind: 'member', role: 'Member', name: member.full_name, email: member.email_address };
  res.json({ token: signToken(user), user });
}));

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

export default router;
