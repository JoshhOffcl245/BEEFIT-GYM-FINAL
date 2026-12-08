import { Router } from 'express';
import { query, deleteAudited } from '../db.js';
import { allow } from '../auth.js';
import { wrap, id, number, text, oneOf, notFound, HttpError } from '../http.js';

// FR 4 (catalog) and FR 6 / Services Management module (staff add, update, remove)
const router = Router();
const AVAILABILITY = ['Available', 'Unavailable'];
const CATALOG_MANAGERS = ['Manager', 'Admin']; // prices and the catalog are management decisions

function readProgram(b) {
  return {
    program_name: text(b.program_name, 'Program name', { min: 3, max: 100 }),
    description: text(b.description, 'Description', { required: false, max: 2000 }),
    // DECIMAL(10,2) rounds on save; round here too so the response matches what is stored
    price: Math.round(number(b.price, 'Price', { min: 1, max: 1000000 }) * 100) / 100,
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

router.post('/', allow(...CATALOG_MANAGERS), wrap(async (req, res) => {
  const p = readProgram(req.body);
  const result = await query(
    `INSERT INTO program (staff_id, program_name, description, price, duration_weeks, availability)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [req.user.id, p.program_name, p.description, p.price, p.duration_weeks, p.availability]);
  res.status(201).json({ program_id: result.insertId, ...p });
}));

// staff_id is set to the editor, so trg_program_after_update records who changed price/availability
router.put('/:id', allow(...CATALOG_MANAGERS), wrap(async (req, res) => {
  const p = readProgram(req.body);
  const result = await query(
    `UPDATE program SET staff_id = ?, program_name = ?, description = ?, price = ?, duration_weeks = ?, availability = ?
     WHERE program_id = ?`,
    [req.user.id, p.program_name, p.description, p.price, p.duration_weeks, p.availability, id(req.params.id)]);
  if (!result.affectedRows) throw notFound('Program');
  res.json({ program_id: Number(req.params.id), ...p });
}));

router.delete('/:id', allow(...CATALOG_MANAGERS), wrap(async (req, res) => {
  const programId = id(req.params.id);
  const [program] = await query('SELECT program_name FROM program WHERE program_id = ?', [programId]);
  if (!program) throw notFound('Program');
  try {
    const result = await deleteAudited('DELETE FROM program WHERE program_id = ?', [programId], {
      table: 'program', recordId: programId, actorId: req.user.id, details: `Program deleted: ${program.program_name}`,
    });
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
