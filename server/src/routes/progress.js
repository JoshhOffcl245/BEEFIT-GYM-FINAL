import { Router } from 'express';
import { query } from '../db.js';
import { allow } from '../auth.js';
import { wrap, bad, id, number, date, text, notFound } from '../http.js';

// FR 3 / Progress Tracking module: members log progress; staff can view a member's records
const router = Router();

function readRecord(b) {
  const record = {
    date_recorded: date(b.date_recorded, 'Date', { notFuture: true }),
    weight_kg: number(b.weight_kg, 'Weight (kg)', { required: false, min: 20, max: 350 }),
    workout_duration_min: number(b.workout_duration_min, 'Workout duration (min)', { required: false, min: 0, max: 600, integer: true }),
    notes: text(b.notes, 'Notes', { required: false, max: 500 }),
  };
  if (record.weight_kg == null && record.workout_duration_min == null) throw bad('Enter at least a weight or a workout duration.');
  return record;
}

router.get('/', allow('member', 'staff'), wrap(async (req, res) => {
  const memberId = req.user.kind === 'member' ? req.user.id : id(req.query.member_id, 'Member');
  const records = await query(
    `SELECT progress_id, date_recorded, weight_kg, workout_duration_min, notes
     FROM progress_record WHERE member_id = ? ORDER BY date_recorded, progress_id`, [memberId]);
  const [{ weight_change }] = await query('SELECT fn_weight_change(?) AS weight_change', [memberId]);
  res.json({ records, weight_change });
}));

router.post('/', allow('member'), wrap(async (req, res) => {
  const r = readRecord(req.body);
  const result = await query(
    'INSERT INTO progress_record (member_id, date_recorded, weight_kg, workout_duration_min, notes) VALUES (?, ?, ?, ?, ?)',
    [req.user.id, r.date_recorded, r.weight_kg, r.workout_duration_min, r.notes]);
  res.status(201).json({ progress_id: result.insertId, ...r });
}));

router.put('/:id', allow('member'), wrap(async (req, res) => {
  const r = readRecord(req.body);
  const result = await query(
    `UPDATE progress_record SET date_recorded = ?, weight_kg = ?, workout_duration_min = ?, notes = ?
     WHERE progress_id = ? AND member_id = ?`,
    [r.date_recorded, r.weight_kg, r.workout_duration_min, r.notes, id(req.params.id), req.user.id]);
  if (!result.affectedRows) throw notFound('Progress record');
  res.json({ progress_id: Number(req.params.id), ...r });
}));

router.delete('/:id', allow('member'), wrap(async (req, res) => {
  const result = await query('DELETE FROM progress_record WHERE progress_id = ? AND member_id = ?', [id(req.params.id), req.user.id]);
  if (!result.affectedRows) throw notFound('Progress record');
  res.json({ message: 'Progress record deleted.' });
}));

export default router;
