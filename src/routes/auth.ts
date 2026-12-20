import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { hashPassword, verifyPassword } from "../lib/password";
import { createSession } from "../lib/session";
import { isoNow, jsonError, newId } from "../lib/http";
import type { ApiVariables, AppEnv, AccessIdentity } from "../types";

type Api = { Bindings: AppEnv; Variables: ApiVariables };
export const auth = new Hono<Api>();
const sessionCookie = "astriqa_session";
const orgId = (env: AppEnv) => env.ORGANIZATION_ID || "main";

async function userCount(env: AppEnv): Promise<number> {
  const result = await env.DB.prepare("SELECT COUNT(*) AS total FROM users WHERE organization_id = ?").bind(orgId(env)).first<{ total: number }>();
  return result?.total || 0;
}

async function seedLocalAdmin(env: AppEnv): Promise<void> {
  if (env.DEV_AUTH_MODE !== "true" || !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12) return;
  if (await userCount(env)) return;
  const now = isoNow();
  await env.DB.prepare("INSERT OR IGNORE INTO users (id, organization_id, email, display_name, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'admin', 1, ?, ?)")
    .bind(newId(), orgId(env), env.ADMIN_EMAIL.trim().toLowerCase(), env.ADMIN_NAME?.trim() || "Astriqa Admin", await hashPassword(env.ADMIN_PASSWORD), now, now).run();
}

function cookieOptions(c: Parameters<typeof setCookie>[0]) {
  return { httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax" as const, path: "/", maxAge: 60 * 60 * 24 * 7 };
}

async function issueSession(c: Parameters<typeof setCookie>[0], identity: AccessIdentity): Promise<void> {
  if (!c.env.SESSION_SECRET || c.env.SESSION_SECRET.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters.");
  const token = await createSession(identity, c.env.SESSION_SECRET);
  setCookie(c, sessionCookie, token, cookieOptions(c));
}

auth.get("/status", async (c) => {
  await seedLocalAdmin(c.env);
  return c.json({ adminConfigured: (await userCount(c.env)) > 0 });
});

auth.get("/me", async (c) => {
  await seedLocalAdmin(c.env);
  const token = getCookie(c, sessionCookie);
  if (!token || !c.env.SESSION_SECRET) return jsonError(401, "UNAUTHENTICATED", "Please sign in.");
  const { readSession } = await import("../lib/session");
  const identity = await readSession(token, c.env.SESSION_SECRET);
  if (!identity) return jsonError(401, "UNAUTHENTICATED", "Please sign in.");
  const user = await c.env.DB.prepare("SELECT id, email, display_name AS name, role FROM users WHERE id = ? AND organization_id = ? AND active = 1").bind(identity.subject, orgId(c.env)).first();
  if (!user) return jsonError(401, "UNAUTHENTICATED", "This account is inactive.");
  return c.json({ user });
});

auth.post("/setup", async (c) => {
  if (!c.env.ADMIN_BOOTSTRAP_SECRET) return jsonError(503, "SETUP_DISABLED", "Admin setup is not configured.");
  let body: unknown;
  try { body = await c.req.json(); } catch { return jsonError(400, "INVALID_JSON", "Request body must be valid JSON."); }
  const input = body as { setupSecret?: unknown; email?: unknown; name?: unknown; password?: unknown };
  if (input.setupSecret !== c.env.ADMIN_BOOTSTRAP_SECRET) return jsonError(403, "INVALID_SETUP_SECRET", "The setup secret is incorrect.");
  if (await userCount(c.env)) return jsonError(409, "ADMIN_EXISTS", "An admin account has already been created.");
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || name.length > 160 || password.length < 12 || password.length > 200) {
    return jsonError(400, "VALIDATION_ERROR", "Enter a valid email, name, and password with at least 12 characters.");
  }
  const now = isoNow();
  const id = newId();
  await c.env.DB.prepare("INSERT INTO users (id, organization_id, email, display_name, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'admin', 1, ?, ?)")
    .bind(id, orgId(c.env), email, name, await hashPassword(password), now, now).run();
  const user = { id, email, name, role: "admin" };
  await issueSession(c, { subject: id, email, name, role: "admin" });
  return c.json({ user }, 201);
});

auth.post("/login", async (c) => {
  await seedLocalAdmin(c.env);
  let body: unknown;
  try { body = await c.req.json(); } catch { return jsonError(400, "INVALID_JSON", "Request body must be valid JSON."); }
  const input = body as { email?: unknown; password?: unknown };
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (!email || !password) return jsonError(400, "VALIDATION_ERROR", "Email and password are required.");

  const now = Date.now();
  const key = `${orgId(c.env)}:${email}`;
  const attempt = await c.env.DB.prepare("SELECT failed_count AS failedCount, window_started_at AS windowStartedAt, locked_until AS lockedUntil FROM login_attempts WHERE email_key = ?").bind(key).first<{ failedCount: number; windowStartedAt: string; lockedUntil: string }>();
  if (attempt?.lockedUntil && Date.parse(attempt.lockedUntil) > now) return jsonError(429, "LOGIN_LOCKED", "Too many failed attempts. Try again in 15 minutes.");

  const user = await c.env.DB.prepare("SELECT id, email, display_name AS name, password_hash AS passwordHash, role FROM users WHERE organization_id = ? AND email = ? AND active = 1")
    .bind(orgId(c.env), email).first<{ id: string; email: string; name: string; passwordHash: string; role: "admin" | "member" }>();
  const valid = user ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !valid) {
    const windowStart = attempt && now - Date.parse(attempt.windowStartedAt) < 15 * 60 * 1000 ? attempt.windowStartedAt : new Date(now).toISOString();
    const failedCount = attempt && windowStart === attempt.windowStartedAt ? attempt.failedCount + 1 : 1;
    const lockedUntil = failedCount >= 8 ? new Date(now + 15 * 60 * 1000).toISOString() : "";
    await c.env.DB.prepare("INSERT INTO login_attempts (email_key, failed_count, window_started_at, locked_until) VALUES (?, ?, ?, ?) ON CONFLICT(email_key) DO UPDATE SET failed_count = excluded.failed_count, window_started_at = excluded.window_started_at, locked_until = excluded.locked_until")
      .bind(key, failedCount, windowStart, lockedUntil).run();
    return jsonError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  await c.env.DB.prepare("DELETE FROM login_attempts WHERE email_key = ?").bind(key).run();
  const identity = { subject: user.id, email: user.email, name: user.name, role: user.role };
  await issueSession(c, identity);
  return c.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

auth.post("/logout", (c) => {
  deleteCookie(c, sessionCookie, { path: "/", secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax" });
  return c.json({ ok: true });
});
