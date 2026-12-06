import jwt from 'jsonwebtoken';
import { HttpError } from './http.js';

const SECRET = process.env.JWT_SECRET || 'beefit-dev-secret-change-me';
if (!process.env.JWT_SECRET) console.warn('[auth] JWT_SECRET not set - using the development secret.');

export const STAFF_ROLES = ['Trainer', 'Cashier', 'Manager', 'Admin'];

// user = { id, kind: 'member' | 'staff', role: 'Member' | Trainer | Cashier | Manager | Admin, name, email }
export const signToken = (user) => jwt.sign(user, SECRET, { expiresIn: '8h' });

export function requireAuth(req, _res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return next(new HttpError(401, 'Please log in to continue.'));
  try {
    const { iat, exp, ...user } = jwt.verify(token, SECRET);
    req.user = user;
    next();
  } catch {
    next(new HttpError(401, 'Your session has expired. Please log in again.'));
  }
}

/** allow(...roles): 'member', 'staff' (any staff role), or a specific staff role such as 'Admin'. */
export const allow = (...roles) => (req, _res, next) => {
  const { kind, role } = req.user;
  const ok = roles.some((r) => r === kind || r === role);
  next(ok ? undefined : new HttpError(403, 'You do not have permission to do this.'));
};
