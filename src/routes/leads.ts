import { Hono } from "hono";
import type { Context } from "hono";
import type { z } from "zod";
import type { ApiVariables, AppEnv } from "../types";
import { isoNow, jsonError, newId, parseLimit } from "../lib/http";
import { createActivitySchema, createLeadSchema, leadStage, updateLeadSchema } from "../lib/validation";

type Api = { Bindings: AppEnv; Variables: ApiVariables };
export const leads = new Hono<Api>();

const leadSelect = `id, name, company, role, email, phone, source, source_detail AS sourceDetail,
  stage, score, owner_name AS owner, owner_email AS ownerEmail, industry, need, budget, timeline,
  confidence, verification_status AS verified, created_at AS created, updated_at AS updated,
  last_activity_at AS lastActivity, next_action AS nextAction, next_action_at AS nextAt`;

function organizationId(env: AppEnv): string {
  return env.ORGANIZATION_ID || "main";
}

async function parseBody<S extends z.ZodType>(c: Context<Api>, schema: S): Promise<{ data: z.infer<S> } | { error: Response }> {
  let body: unknown;
  try { body = await c.req.json(); }
  catch { return { error: jsonError(400, "INVALID_JSON", "Request body must be valid JSON.") }; }
  const result = schema.safeParse(body);
  return result.success ? { data: result.data } : { error: jsonError(400, "VALIDATION_ERROR", "Some fields are invalid.", result.error.issues) };
}

leads.get("/", async (c) => {
  const orgId = organizationId(c.env);
  const limit = parseLimit(c.req.query("limit"));
  const rawOffset = Number(c.req.query("offset") || 0);
  const offset = Number.isInteger(rawOffset) && rawOffset > 0 ? Math.min(rawOffset, 10000) : 0;
  const search = (c.req.query("q") || "").trim().slice(0, 200);
  const stage = c.req.query("stage");
  const source = c.req.query("source");
  const owner = c.req.query("owner");
  if (stage && !leadStage.safeParse(stage).success) return jsonError(400, "INVALID_STAGE", "The requested lead stage is invalid.");

  const conditions = ["organization_id = ?"];
  const values: Array<string | number> = [orgId];
  if (search) { conditions.push("(name LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')"); const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`; values.push(like, like, like); }
  if (stage) { conditions.push("stage = ?"); values.push(stage); }
  if (source) { conditions.push("source = ?"); values.push(source.slice(0, 80)); }
  if (owner) { conditions.push("owner_name = ?"); values.push(owner.slice(0, 160)); }
  const where = conditions.join(" AND ");
  const [rows, count] = await Promise.all([
    c.env.DB.prepare(`SELECT ${leadSelect} FROM leads WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(...values, limit, offset).all(),
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM leads WHERE ${where}`).bind(...values).first<{ total: number }>(),
  ]);
  return c.json({ items: rows.results, total: count?.total ?? 0, limit, offset });
});

leads.post("/", async (c) => {
  const parsed = await parseBody(c, createLeadSchema);
  if ("error" in parsed) return parsed.error;
  const input = parsed.data;
  const id = newId();
  const now = isoNow();
  const identity = c.get("identity");
  await c.env.DB.prepare(`INSERT INTO leads (
    id, organization_id, name, company, role, email, phone, source, source_detail, stage, score,
    owner_name, owner_email, industry, need, budget, timeline, confidence, verification_status,
    created_by_email, created_at, updated_at, last_activity_at, next_action, next_action_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, organizationId(c.env), input.name, input.company, input.role || "", input.email || "", input.phone || "", input.source || "Khác", input.sourceDetail || "", input.stage || "Lead mới", input.score ?? 50, input.owner || identity.name || identity.email, input.ownerEmail || "", input.industry || "", input.need || "", input.budget || "", input.timeline || "", input.confidence || "Thấp", input.verified || "Cần kiểm tra", identity.email, now, now, now, input.nextAction || "", input.nextAt || "")
    .run();
  const created = await c.env.DB.prepare(`SELECT ${leadSelect} FROM leads WHERE id = ? AND organization_id = ?`).bind(id, organizationId(c.env)).first();
  return c.json({ item: created }, 201);
});

leads.get("/:id", async (c) => {
  const orgId = organizationId(c.env);
  const lead = await c.env.DB.prepare(`SELECT ${leadSelect} FROM leads WHERE id = ? AND organization_id = ?`).bind(c.req.param("id"), orgId).first();
  if (!lead) return jsonError(404, "LEAD_NOT_FOUND", "Lead was not found.");
  const activities = await c.env.DB.prepare(`SELECT id, type, title, note, actor_email AS actorEmail, happened_at AS time FROM activities WHERE lead_id = ? AND organization_id = ? ORDER BY happened_at DESC LIMIT 100`).bind(c.req.param("id"), orgId).all();
  return c.json({ item: { ...lead, activity: activities.results } });
});

leads.patch("/:id", async (c) => {
  const parsed = await parseBody(c, updateLeadSchema);
  if ("error" in parsed) return parsed.error;
  const input = parsed.data;
  const columns: Record<string, string> = {
    name: "name", company: "company", role: "role", email: "email", phone: "phone", source: "source",
    sourceDetail: "source_detail", stage: "stage", score: "score", owner: "owner_name", ownerEmail: "owner_email",
    industry: "industry", need: "need", budget: "budget", timeline: "timeline", confidence: "confidence",
    verified: "verification_status", nextAction: "next_action", nextAt: "next_action_at",
  };
  const updates = Object.entries(input).filter(([key]) => columns[key]);
  const setClause = updates.map(([key]) => `${columns[key]} = ?`).join(", ");
  const result = await c.env.DB.prepare(`UPDATE leads SET ${setClause}, updated_at = ? WHERE id = ? AND organization_id = ?`)
    .bind(...updates.map(([, value]) => value), isoNow(), c.req.param("id"), organizationId(c.env)).run();
  if (!result.meta.changes) return jsonError(404, "LEAD_NOT_FOUND", "Lead was not found.");
  const item = await c.env.DB.prepare(`SELECT ${leadSelect} FROM leads WHERE id = ? AND organization_id = ?`).bind(c.req.param("id"), organizationId(c.env)).first();
  return c.json({ item });
});

leads.post("/:id/activities", async (c) => {
  const parsed = await parseBody(c, createActivitySchema);
  if ("error" in parsed) return parsed.error;
  const leadId = c.req.param("id");
  const orgId = organizationId(c.env);
  const existing = await c.env.DB.prepare("SELECT id FROM leads WHERE id = ? AND organization_id = ?").bind(leadId, orgId).first();
  if (!existing) return jsonError(404, "LEAD_NOT_FOUND", "Lead was not found.");
  const input = parsed.data;
  const id = newId();
  const time = input.time || isoNow();
  const identity = c.get("identity");
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO activities (id, organization_id, lead_id, type, title, note, actor_email, happened_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, orgId, leadId, input.type, input.title, input.note || "", identity.email, time),
    c.env.DB.prepare("UPDATE leads SET last_activity_at = ?, updated_at = ? WHERE id = ? AND organization_id = ?")
      .bind(time, isoNow(), leadId, orgId),
  ]);
  return c.json({ item: { id, type: input.type, title: input.title, note: input.note || "", actorEmail: identity.email, time } }, 201);
});
