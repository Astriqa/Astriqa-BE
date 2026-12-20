import { SignJWT, jwtVerify } from "jose";
import type { AccessIdentity } from "../types";

const secretBytes = (secret: string) => new TextEncoder().encode(secret);

export async function createSession(identity: AccessIdentity, secret: string): Promise<string> {
  return new SignJWT({ email: identity.email, name: identity.name, role: identity.role || "member" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(identity.subject)
    .setIssuer("astriqa-api")
    .setAudience("astriqa-web")
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretBytes(secret));
}

export async function readSession(token: string, secret: string): Promise<AccessIdentity | null> {
  try {
    const { payload } = await jwtVerify(token, secretBytes(secret), { algorithms: ["HS256"], issuer: "astriqa-api", audience: "astriqa-web" });
    if (typeof payload.sub !== "string" || typeof payload.email !== "string" || typeof payload.name !== "string") return null;
    return { subject: payload.sub, email: payload.email.toLowerCase(), name: payload.name, role: payload.role === "admin" ? "admin" : "member" };
  } catch { return null; }
}
