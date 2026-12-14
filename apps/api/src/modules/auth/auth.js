import { Router } from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import bcrypt from 'bcryptjs';
import { badRequest } from '../../lib/errors.js';

/**
 * Logging in and out, and keeping everything behind a login.
 * Logins are the calibration lab system's (users table, on the branch): same email and password.
 *
 *   POST /api/login    { login, password }   login: work email or username
 *   POST /api/logout
 *   GET  /api/me       who is logged in (401 if nobody)
 *
 * Sessions are stored in Postgres (the "session" table), so a login survives server restarts.
 * Logged out after 10 hours without using the app.
 */

export const ROLE_LABELS = {
  intern: 'Intern',
  engineer: 'Calibration Engineer',
  head: 'Head Calibration Engineer',
  management: 'Management',
  hr: 'HR',
};

/** Only these roles may be (and sign as) the approving officer. User decision 14 Dec 2026. */
export const APPROVER_ROLES = ['head', 'management'];
export const hasFullAccess = (user) => Boolean(user) && APPROVER_ROLES.includes(user.role);

// Addresses anyone may open without logging in. The screens themselves (not under /api)
// are public too: they show the login page when /api/me says nobody is logged in.
const PUBLIC_API = ['/api/login', '/api/logout', '/api/me', '/api/health'];

// --- Too many wrong passwords: pause that login for 10 minutes ---
const MAX_FAILURES = 5;
const LOCK_MINUTES = 10;
const failures = new Map(); // login -> { count, until }

const isLocked = (login) => (failures.get(login)?.until ?? 0) > Date.now();
function recordFailure(login) {
  const f = failures.get(login) ?? { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= MAX_FAILURES) {
    f.until = Date.now() + LOCK_MINUTES * 60 * 1000;
    f.count = 0;
  }
  failures.set(login, f);
}
const LOCKED_MESSAGE = `Too many wrong attempts. Try again in ${LOCK_MINUTES} minutes.`;

export function sessionMiddleware(pool) {
  let secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.RENDER) throw new Error('SESSION_SECRET is not set. Add it under Environment in the Render dashboard.');
    secret = 'local-development-only-secret';
    console.warn('SESSION_SECRET is not set: using a development secret. Never do this on the live site.');
  }
  const PgStore = connectPgSimple(session);
  return session({
    store: new PgStore({ pool, tableName: 'session', createTableIfMissing: false }),
    name: 'osc.sid',                 // our own cookie, separate from the lab system's
    secret,
    resave: false,
    saveUninitialized: false,
    rolling: true,                   // each visit restarts the 10 hours
    cookie: {
      httpOnly: true,                // page scripts can't read the cookie
      sameSite: 'lax',
      secure: 'auto',                // HTTPS-only on Render, plain http on localhost
      maxAge: 10 * 60 * 60 * 1000,
    },
  });
}

/** Every /api address except the public ones needs a login. */
export function requireLogin(req, res, next) {
  if (req.session?.user || !req.path.startsWith('/api/') || PUBLIC_API.includes(req.path) || req.path.startsWith('/api/assets/')) return next();
  // The report page is opened directly in a tab: show a link to log in instead of an error.
  if (req.method === 'GET' && req.path.endsWith('/report')) {
    return res.status(401).type('html').send('<!DOCTYPE html><meta charset="utf-8"><title>Please log in</title>'
      + '<p style="font-family:sans-serif;margin:40px">Please <a href="/">log in</a>, then open the report again.</p>');
  }
  return res.status(401).json({ error: 'Please log in.' });
}

export function authRoutes(store) {
  const router = Router();

  router.post('/login', async (req, res, next) => {
    const login = String(req.body?.login ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!login || !password) throw badRequest('Please enter your email and password.');
    if (isLocked(login)) return res.status(429).json({ error: LOCKED_MESSAGE });

    const rows = await store.findLogins(login);
    // An email shared by two logins can't tell them apart: treated as unknown (the username still works).
    const user = rows.length === 1 ? rows[0] : null;
    // Same message whether the email or the password is wrong.
    const ok = user && await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      recordFailure(login);
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    if (!user.active || !user.employee_active) {
      return res.status(403).json({ error: 'This account is switched off. Please ask your supervisor.' });
    }
    failures.delete(login);

    // New session id on login, so an old one can't be reused.
    req.session.regenerate(async (err) => {
      if (err) return next(err);
      req.session.user = {
        id: user.id,
        username: user.username,
        name: user.name,               // short name, for the screens
        fullName: user.full_name,      // as printed on reports
        role: user.role,
        roleLabel: ROLE_LABELS[user.role] ?? user.role,
        employeeId: `emp-${user.employee_id}`,
      };
      try {
        await store.touchLogin(user.id);
      } catch (e) {
        return next(e);
      }
      req.session.save((err2) => (err2 ? next(err2) : res.json(req.session.user)));
    });
  });

  router.post('/logout', (req, res, next) => {
    if (!req.session) return res.json({ ok: true });
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('osc.sid');
      res.json({ ok: true });
    });
  });

  router.get('/me', (req, res) => {
    if (!req.session?.user) return res.status(401).json({ error: 'Please log in.' });
    res.json(req.session.user);
  });

  return router;
}

/**
 * Re-check the logged-in person's password (used when signing), with the same lockout as logging in.
 * Returns null if correct, otherwise the message to show.
 */
export async function checkPassword(store, user, password) {
  const key = String(user.username).toLowerCase();
  if (isLocked(key)) return LOCKED_MESSAGE;
  const hash = await store.passwordHash(user.id);
  const ok = hash && await bcrypt.compare(String(password ?? ''), hash);
  if (!ok) {
    recordFailure(key);
    return 'Wrong password.';
  }
  failures.delete(key);
  return null;
}
