/**
 * Who can come in. Two roles: `dueno` (one business) and `agencia` (all of them). Nobody chooses a
 * password for someone else: a new account, or a forgotten password, gets a one-use link. Session and
 * link secrets are stored hashed, so a copy of the database opens nothing.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { atomic, db } from './db.ts';

export interface User { id: number; email: string; name: string; role: 'agencia' | 'dueno'; tenant: string | null; disabled: boolean; active: boolean }
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const HOUR = 60 * 60 * 1000;
export const INVITE_MS = 7 * 24 * HOUR;
export const RESET_MS = HOUR;
export const SESSION_MS = { dueno: 30 * 24 * HOUR, agencia: 7 * 24 * HOUR };
const MIN_PASSWORD = 10;

const hash = (secret: string) => createHash('sha256').update(secret).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((done, fail) => scrypt(password.normalize('NFKC'), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, key) => (e ? fail(e) : done(key))));

async function seal(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${(await derive(password, salt)).toString('base64')}`;
}
async function matches(password: string, sealed: string): Promise<boolean> {
  const [salt, key] = sealed.split('.').map((p) => Buffer.from(p, 'base64'));
  return timingSafeEqual(await derive(password, salt), key);
}

type Row = { id: number; email: string; name: string; role: User['role']; tenant: string | null; password: string | null; disabled: number };
const user = (r: Row): User => ({ id: r.id, email: r.email, name: r.name, role: r.role, tenant: r.tenant, disabled: !!r.disabled, active: r.password !== null });
const byEmail = (email: string) => db().prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail(email)) as Row | undefined;
const cleanEmail = (email: string) => email.trim().toLowerCase();

export function createUser(input: { email: string; name: string; role: User['role']; tenant: string | null }): Result<User> {
  const email = cleanEmail(input.email);
  const name = input.name.trim();
  if (email.length > 200 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) return { ok: false, error: 'Ese correo no es válido.' };
  if (!name || name.length > 80) return { ok: false, error: 'Escribe el nombre de la persona.' };
  if (byEmail(email)) return { ok: false, error: 'Ya hay una cuenta con ese correo.' };
  db().prepare('INSERT INTO users (email, name, role, tenant, created_at) VALUES (?, ?, ?, ?, ?)').run(email, name, input.role, input.tenant, Date.now());
  return { ok: true, value: user(byEmail(email)!) };
}

export const findUser = (id: number): User | undefined => {
  const r = db().prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;
  return r && user(r);
};
export const findUserByEmail = (email: string): User | undefined => {
  const r = byEmail(email);
  return r && user(r);
};
export const listUsers = (): User[] => (db().prepare('SELECT * FROM users ORDER BY name').all() as Row[]).map(user);

/** The single gate between businesses: an owner reaches only their own. */
export const canAccess = (u: User, tenant: string) => u.role === 'agencia' || (u.role === 'dueno' && u.tenant === tenant);

export function setDisabled(id: number, disabled: boolean): void {
  db().prepare('UPDATE users SET disabled = ? WHERE id = ?').run(Number(disabled), id);
  if (disabled) for (const t of ['sessions', 'access_links']) db().prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(id);
}

/**
 * A one-use link to choose a password. A new one cancels the previous ones, except when anybody could
 * have asked for it (`keepOthers`): a stranger must not be able to cancel an invitation.
 */
export function createAccessLink(userId: number, lasts: number, { keepOthers = false, now = Date.now() } = {}): string {
  const token = secret();
  db().prepare('DELETE FROM access_links WHERE (user_id = ? AND ?) OR expires_at < ?').run(userId, Number(!keepOthers), now);
  db().prepare('INSERT INTO access_links (token, user_id, expires_at) VALUES (?, ?, ?)').run(hash(token), userId, now + lasts);
  return token;
}

export function linkUser(token: string, now = Date.now()): User | undefined {
  const r = db().prepare('SELECT u.* FROM access_links l JOIN users u ON u.id = l.user_id WHERE l.token = ? AND l.expires_at > ? AND u.disabled = 0').get(hash(token), now) as Row | undefined;
  return r && user(r);
}

/** Sets the password behind a link and closes every session the account had open. */
export async function choosePassword(token: string, password: string, now = Date.now()): Promise<Result<User>> {
  if (password.length < MIN_PASSWORD) return { ok: false, error: `Usa al menos ${MIN_PASSWORD} caracteres.` };
  if (password.length > 200) return { ok: false, error: 'Esa contraseña es demasiado larga.' };
  const sealed = await seal(password);
  return atomic(() => {
    const owner = linkUser(token, now);
    if (!owner) return { ok: false, error: 'Este enlace ya se usó o venció. Pide uno nuevo.' };
    db().prepare('UPDATE users SET password = ? WHERE id = ?').run(sealed, owner.id);
    for (const t of ['sessions', 'access_links']) db().prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(owner.id);
    return { ok: true, value: owner };
  });
}

let decoy: Promise<string> | undefined;
/** Takes the same time whether or not the account exists, so it does not reveal who has one. */
export async function checkPassword(email: string, password: string): Promise<User | undefined> {
  const r = byEmail(email);
  const right = await matches(password.slice(0, 200), r?.password ?? (await (decoy ??= seal(secret()))));
  return r?.password && right && !r.disabled ? user(r) : undefined;
}

export function openSession(u: User, now = Date.now()): string {
  const token = secret();
  db().prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db().prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(hash(token), u.id, now + SESSION_MS[u.role]);
  return token;
}

export function sessionUser(token: string | undefined, now = Date.now()): User | undefined {
  if (!token) return undefined;
  const r = db().prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ? AND u.disabled = 0').get(hash(token), now) as Row | undefined;
  return r && user(r);
}

export const closeSession = (token: string) => void db().prepare('DELETE FROM sessions WHERE token = ?').run(hash(token));
