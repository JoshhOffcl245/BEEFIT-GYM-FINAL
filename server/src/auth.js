import jwt from 'jsonwebtoken';
import { HttpError } from './http.js';
import { query } from './db.js';

if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET must be set when NODE_ENV=production. Refusing to start with the public development secret.');
}
const SECRET = process.env.JWT_SECRET || 'beefit-dev-secret-change-me';
if (!process.env.JWT_SECRET) console.warn('[auth] JWT_SECRET not set - using the development secret.');

export const STAFF_ROLES = ['Trainer', 'Cashier', 'Manager', 'Admin'];

// user = { id, kind: 'member' | 'staff', role: 'Member' | Trainer | Cashier | Manager | Admin, name, email }
export const signToken = (user) => jwt.sign(user, SECRET, { expiresIn: '8h' });

export async function requireAuth(req, _res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return next(new HttpError(401, 'Please log in to continue.'));
  let claims;
  try {
    claims = jwt.verify(token, SECRET);
  } catch {
    return next(new HttpError(401, 'Your session has expired. Please log in again.'));
  }
  try {
    // Re-read the account so a demoted or deleted account loses access at once, not when the token expires
    const [row] = claims.kind === 'staff'
      ? await query('SELECT full_name, email_address, role FROM staff WHERE staff_id = ?', [claims.id])
      : await query("SELECT full_name, email_address, 'Member' AS role FROM member WHERE member_id = ?", [claims.id]);
    if (!row) return next(new HttpError(401, 'This account no longer exists. Please log in again.'));
    req.user = { id: claims.id, kind: claims.kind, role: row.role, name: row.full_name, email: row.email_address };
    next();
  } catch (err) {
    next(err);
  }
}

/** allow(...roles): 'member', 'staff' (any staff role), or a specific staff role such as 'Admin'. */
export const allow = (...roles) => (req, _res, next) => {
  const { kind, role } = req.user;
  const ok = roles.some((r) => r === kind || r === role);
  next(ok ? undefined : new HttpError(403, 'You do not have permission to do this.'));
};

// Login attempt limit: 5 failures per IP + email, then locked for 15 minutes.
// shortcut: in-memory, so it resets on restart and is per process; move to the database or Redis if you run several servers.
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const failures = new Map(); // key -> { count, until }

export function assertLoginAllowed(key) {
  if ((failures.get(key)?.until || 0) > Date.now()) {
    throw new HttpError(429, 'Too many failed login attempts. Please wait 15 minutes and try again.');
  }
}

export function recordLoginFailure(key) {
  if (failures.size > 10000) failures.clear(); // keeps memory bounded if someone sprays random emails
  const f = failures.get(key) || { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= MAX_FAILURES) Object.assign(f, { count: 0, until: Date.now() + LOCK_MS });
  failures.set(key, f);
}

export const clearLoginFailures = (key) => failures.delete(key);
