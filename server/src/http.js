// Shared HTTP helpers: errors, async wrapper, input validation, DB-error translation.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const bad = (msg) => new HttpError(400, msg);
export const notFound = (what = 'Record') => new HttpError(404, `${what} not found. It may have been deleted.`);

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- validation (throws 400 with a readable message) ----------

export function text(value, label, { required = true, min = 0, max = 255 } = {}) {
  const v = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
  if (!v) {
    if (required) throw bad(`${label} is required.`);
    return null;
  }
  if (v.length < min) throw bad(`${label} must be at least ${min} characters.`);
  if (v.length > max) throw bad(`${label} must be at most ${max} characters.`);
  return v;
}

export function email(value, label = 'Email address') {
  const v = text(value, label, { max: 100 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) throw bad(`${label} is not a valid email address.`);
  return v;
}

export function password(value, label = 'Password') {
  const v = typeof value === 'string' ? value : '';
  if (v.length < 8) throw bad(`${label} must be at least 8 characters.`);
  if (v.length > 72) throw bad(`${label} must be at most 72 characters.`);
  if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) throw bad(`${label} must contain both letters and numbers.`);
  return v;
}

export function phone(value, label = 'Contact number', { required = false } = {}) {
  const v = text(value, label, { required, max: 20 });
  if (v && !/^\+?[0-9\s-]{7,20}$/.test(v)) throw bad(`${label} may only contain digits, spaces, dashes and a leading +.`);
  return v;
}

export function number(value, label, { required = true, min = -Infinity, max = Infinity, integer = false } = {}) {
  if (value === '' || value == null) {
    if (required) throw bad(`${label} is required.`);
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw bad(`${label} must be a number.`);
  if (integer && !Number.isInteger(n)) throw bad(`${label} must be a whole number.`);
  if (n < min || n > max) throw bad(`${label} must be between ${min} and ${max}.`);
  return n;
}

export function date(value, label, { required = true, notFuture = false } = {}) {
  if (!value) {
    if (required) throw bad(`${label} is required.`);
    return null;
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw bad(`${label} must be a valid date.`);
  // Date.parse accepts 2026-02-31 (rolls it over to March), so check the day really exists
  const [y, m, d] = value.split('-').map(Number);
  const real = new Date(Date.UTC(y, m - 1, d));
  if (real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) throw bad(`${label} must be a valid date.`);
  if (notFuture && value > today()) throw bad(`${label} cannot be in the future.`);
  return value;
}

export function oneOf(value, label, options, { fallback } = {}) {
  if ((value == null || value === '') && fallback !== undefined) return fallback;
  if (!options.includes(value)) throw bad(`${label} must be one of: ${options.join(', ')}.`);
  return value;
}

export function id(value, label = 'ID') {
  return number(value, label, { min: 1, integer: true });
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- error middleware ----------

const DUPLICATE_MESSAGES = {
  member_email_index: 'This email address is already registered.',
  staff_email_index: 'This email address is already used by another staff account.',
  member_username_index: 'This username is already taken.',
  staff_username_index: 'This username is already taken.',
  program_name_index: 'A program with this name already exists.',
  payment_reference_index: 'This reference number has already been used for another payment.',
};

const CHECK_MESSAGES = {
  chk_progress_weight: 'Weight must be between 20 and 350 kg.',
  chk_progress_duration: 'Workout duration must be between 0 and 600 minutes.',
  chk_progress_has_data: 'Enter at least a weight or a workout duration.',
  chk_payment_amount: 'Payment amount must be greater than zero.',
  chk_payment_ref: 'Enter a reference number for e-payments (GCash or Maya).',
  chk_payment_method: 'Payment method must be Cash or E-payment.',
  chk_program_price: 'Price must be greater than zero.',
  chk_program_duration: 'Duration must be at least 1 week.',
};

export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request body is not valid JSON.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large. Shorten the text and try again.' });

  // Business-rule errors raised with SIGNAL SQLSTATE '45000' in procedures/triggers
  if (err.sqlState === '45000') return res.status(400).json({ error: err.sqlMessage });

  if (err.code === 'ER_DUP_ENTRY') {
    const key = Object.keys(DUPLICATE_MESSAGES).find((k) => err.sqlMessage?.includes(k));
    return res.status(409).json({ error: key ? DUPLICATE_MESSAGES[key] : 'This record already exists.' });
  }
  if (err.errno === 4025 || err.errno === 3819) {
    // CHECK constraint violated (MariaDB 4025 / MySQL 3819)
    const key = Object.keys(CHECK_MESSAGES).find((k) => err.sqlMessage?.includes(k));
    return res.status(400).json({ error: key ? CHECK_MESSAGES[key] : 'One of the values is outside the allowed range. Check the form and try again.' });
  }
  if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
    return res.status(409).json({ error: "This record can't be deleted because other records still use it." });
  }
  if (err.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ error: 'A linked record no longer exists. Refresh the page and try again.' });
  if (err.code === 'ER_DATA_TOO_LONG') return res.status(400).json({ error: 'One of the values is too long. Shorten it and try again.' });
  if (err.code === 'ECONNREFUSED' || err.code === 'ER_BAD_DB_ERROR') {
    console.error(err.message);
    return res.status(503).json({ error: "Can't connect to the database. Make sure MySQL is running in XAMPP, then try again." });
  }

  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
}
