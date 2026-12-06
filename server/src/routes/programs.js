import { Router } from 'express';
import { query } from '../db.js';
import { allow } from '../auth.js';
import { wrap, id, number, text, oneOf, notFound, HttpError } from '../http.js';

// FR 4 (catalog) and FR 6 / Services Management module (staff add, update, remove)
const router = Router();
const AVAILABILITY = ['Available', 'Unavailable'];

function readProgram(b) {
  return {
    program_name: text(b.program_name, 'Program name', { min: 3, max: 100 }),
    description: text(b.description, 'Description', { required: false, max: 2000 }),
    price: number(b.price, 'Price', { min: 1, max: 1000000 }),
    duration_weeks: number(b.duration_weeks, 'Duration (weeks)', { min: 1, max: 104, integer: true }),
    availability: oneOf(b.availability, 'Availability', AVAILABILITY, { fallback: 'Available' }),
  };
}

router.get('/', allow('member', 'staff'), wrap(async (req, res) => {
  const rows = await query(
    `SELECT p.program_id, p.program_name, p.description, p.price, p.duration_weeks, p.availability,
            p.staff_id, s.full_name AS managed_by, p.updated_at,
            (SELECT COUNT(*) FROM program_detail d WHERE d.program_id = p.program_id) AS times_ordered
     FROM program p LEFT JOIN staff s ON s.staff_id = p.staff_id
     ORDER BY p.availability, p.program_name`);
  res.json(rows);
}));

router.post('/', allow('staff'), wrap(async (req, res) => {
  const p = readProgram(req.body);
  const result = await query(
    `INSERT INTO program (staff_id, program_name, description, price, duration_weeks, availability)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [req.user.id, p.program_name, p.description, p.price, p.duration_weeks, p.availability]);
  res.status(201).json({ program_id: result.insertId, ...p });
}));

// staff_id is set to the editor, so trg_program_after_update records who changed price/availability
router.put('/:id', allow('staff'), wrap(async (req, res) => {
  const p = readProgram(req.body);
  const result = await query(
    `UPDATE program SET staff_id = ?, program_name = ?, description = ?, price = ?, duration_weeks = ?, availability = ?
     WHERE program_id = ?`,
    [req.user.id, p.program_name, p.description, p.price, p.duration_weeks, p.availability, id(req.params.id)]);
  if (!result.affectedRows) throw notFound('Program');
  res.json({ program_id: Number(req.params.id), ...p });
}));

router.delete('/:id', allow('staff'), wrap(async (req, res) => {
  try {
    const result = await query('DELETE FROM program WHERE program_id = ?', [id(req.params.id)]);
    if (!result.affectedRows) throw notFound('Program');
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      throw new HttpError(409, 'This program already has orders, so it cannot be deleted. Set it to Unavailable instead.');
    }
    throw err;
  }
  res.json({ message: 'Program deleted.' });
}));

export default router;
