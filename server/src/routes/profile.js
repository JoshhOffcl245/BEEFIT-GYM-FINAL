import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { allow, signToken } from '../auth.js';
import { wrap, bad, HttpError, text, email, password, phone, date, notFound } from '../http.js';

// FR 2: members view and update their personal profile
const router = Router();
router.use(allow('member'));

const PROFILE_SQL = `
  SELECT member_id, full_name, contact_number, email_address, date_of_birth, membership_type,
         registration_date, username, fn_member_status(member_id) AS member_status,
         fn_weight_change(member_id) AS weight_change
  FROM member WHERE member_id = ?`;

router.get('/', wrap(async (req, res) => {
  const [profile] = await query(PROFILE_SQL, [req.user.id]);
  if (!profile) throw notFound('Member');
  res.json(profile);
}));

router.put('/', wrap(async (req, res) => {
  const b = req.body;
  const fullName = text(b.full_name, 'Full name', { min: 2, max: 100 });
  const mail = email(b.email_address);
  const contact = phone(b.contact_number);
  const dob = date(b.date_of_birth, 'Date of birth', { required: false, notFuture: true });

  const [taken] = await query(
    `SELECT 1 FROM member WHERE email_address = ? AND member_id <> ?
     UNION SELECT 1 FROM staff WHERE email_address = ?`, [mail, req.user.id, mail]);
  if (taken) throw new HttpError(409, 'This email address is already registered.');

  await query(
    'UPDATE member SET full_name = ?, email_address = ?, contact_number = ?, date_of_birth = ? WHERE member_id = ?',
    [fullName, mail, contact, dob, req.user.id]);

  const [profile] = await query(PROFILE_SQL, [req.user.id]);
  const user = { ...req.user, name: fullName, email: mail };
  res.json({ profile, token: signToken(user), user });
}));

router.put('/password', wrap(async (req, res) => {
  const current = typeof req.body.current_password === 'string' ? req.body.current_password : '';
  const next = password(req.body.new_password, 'New password');
  if (req.body.confirm_password !== undefined && req.body.confirm_password !== next) throw bad('New passwords do not match.');

  const [row] = await query('SELECT password FROM member WHERE member_id = ?', [req.user.id]);
  if (!row || !(await bcrypt.compare(current, row.password))) throw bad('Current password is incorrect.');

  await query('UPDATE member SET password = ? WHERE member_id = ?', [await bcrypt.hash(next, 10), req.user.id]);
  res.json({ message: 'Password updated.' });
}));

export default router;
