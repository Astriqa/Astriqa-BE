import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { AccessIdentity, ApiVariables, AppEnv } from "../types";
import { jsonError } from "./http";
import { readSession } from "./session";

const jwksByDomain = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function remoteKeys(teamDomain: string): ReturnType<typeof createRemoteJWKSet> {
  const domain = new URL(teamDomain).origin;
  let jwks = jwksByDomain.get(domain);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${domain}/cdn-cgi/access/certs`));
    jwksByDomain.set(domain, jwks);
  }
  return jwks;
}

function identityFromClaims(claims: JWTPayload): AccessIdentity | null {
  const email = typeof claims.email === "string" ? claims.email.toLowerCase() : "";
  const subject = typeof claims.sub === "string" ? claims.sub : "";
  const name = typeof claims.name === "string" ? claims.name : email;
  if (!subject || !email) return null;
  return { subject, email, name, role: "member" };
}

export const requireIdentity: MiddlewareHandler<{ Bindings: AppEnv; Variables: ApiVariables }> = async (c, next) => {
  const authorization = c.req.header("Authorization") || "";
  const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1];

  // This local-only gate is available only when explicitly enabled in .dev.vars.
  // Wrangler does not upload .dev.vars during deployment.
  if (c.env.DEV_AUTH_MODE === "true" && c.env.DEV_AUTH_TOKEN && bearer === c.env.DEV_AUTH_TOKEN) {
    const email = (c.env.DEV_AUTH_EMAIL || "developer@localhost").toLowerCase();
    c.set("identity", { subject: `local:${email}`, email, name: email, role: email === (c.env.ADMIN_EMAIL || "").toLowerCase() ? "admin" : "member" });
    await next();
    return;
  }

  const sessionToken = getCookie(c, "astriqa_session");
  if (sessionToken && c.env.SESSION_SECRET) {
    const identity = await readSession(sessionToken, c.env.SESSION_SECRET);
    if (identity) { c.set("identity", identity); await next(); return; }
  }

  if (!c.env.TEAM_DOMAIN || !c.env.POLICY_AUD) {
    return c.json({ error: { code: "AUTH_NOT_CONFIGURED", message: "Cloudflare Access is not configured for this API." } }, 503);
  }

  const token = c.req.header("Cf-Access-Jwt-Assertion");
  if (!token) {
    return c.json({ error: { code: "UNAUTHENTICATED", message: "A Cloudflare Access session is required." } }, 401);
  }

  try {
    const domain = new URL(c.env.TEAM_DOMAIN).origin;
    const { payload } = await jwtVerify(token, remoteKeys(domain), {
      issuer: domain,
      audience: c.env.POLICY_AUD,
    });
    const identity = identityFromClaims(payload);
    if (!identity) return c.json({ error: { code: "INVALID_IDENTITY", message: "The Access token has no user identity." } }, 401);
    identity.role = identity.email === (c.env.ADMIN_EMAIL || "").toLowerCase() ? "admin" : "member";
    c.set("identity", identity);
  } catch {
    return c.json({ error: { code: "INVALID_ACCESS_TOKEN", message: "The Cloudflare Access token could not be verified." } }, 401);
  }

  await next();
};
