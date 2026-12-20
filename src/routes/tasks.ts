import { Hono } from "hono";
import type { ApiVariables, AppEnv } from "../types";
import { isoNow, jsonError, newId, parseLimit } from "../lib/http";
import { createTaskSchema, updateTaskSchema } from "../lib/validation";

type Api = { Bindings: AppEnv; Variables: ApiVariables };
export const tasks = new Hono<Api>();

tasks.get("/", async (c) => {
  const orgId = c.env.ORGANIZATION_ID || "main";
  const limit = parseLimit(c.req.query("limit"));
  const rawOffset = Number(c.req.query("offset") || 0);
  const offset = Number.isInteger(rawOffset) && rawOffset > 0 ? Math.min(rawOffset, 10000) : 0;
  const status = c.req.query("status");
  if (status && !["open", "done"].includes(status)) return jsonError(400, "INVALID_STATUS", "Status must be 'open' or 'done'.");
  const values: Array<string | number> = [orgId];
  const statusSql = status ? "AND done = ?" : "";
  if (status) values.push(status === "done" ? 1 : 0);
  const [result, count] = await Promise.all([
    c.env.DB.prepare(`SELECT id, lead_id AS leadId, title, subtitle, type, due_at AS due, priority, done, created_by_email AS createdByEmail, created_at AS createdAt FROM tasks WHERE organization_id = ? ${statusSql} ORDER BY done ASC, due_at ASC LIMIT ? OFFSET ?`)
      .bind(...values, limit, offset).all(),
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM tasks WHERE organization_id = ? ${statusSql}`).bind(...values).first<{ total: number }>(),
  ]);
  return c.json({ items: result.results, total: count?.total ?? 0, limit, offset });
});

tasks.post("/", async (c) => {
  let body: unknown;
  try { body = await c.req.json(); }
  catch { return jsonError(400, "INVALID_JSON", "Request body must be valid JSON."); }
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Some fields are invalid.", parsed.error.issues);
  const input = parsed.data;
  const orgId = c.env.ORGANIZATION_ID || "main";
  if (input.leadId) {
    const lead = await c.env.DB.prepare("SELECT id FROM leads WHERE id = ? AND organization_id = ?").bind(input.leadId, orgId).first();
    if (!lead) return jsonError(404, "LEAD_NOT_FOUND", "The linked lead was not found.");
  }
  const id = newId();
  const now = isoNow();
  const identity = c.get("identity");
  await c.env.DB.prepare("INSERT INTO tasks (id, organization_id, lead_id, title, subtitle, type, due_at, priority, done, created_by_email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)")
    .bind(id, orgId, input.leadId || null, input.title, input.subtitle || "", input.type || "Nhắc việc", input.due, input.priority || "Vừa", identity.email, now, now).run();
  return c.json({ item: { id, leadId: input.leadId || null, title: input.title, subtitle: input.subtitle || "", type: input.type || "Nhắc việc", due: input.due, priority: input.priority || "Vừa", done: false, createdByEmail: identity.email, createdAt: now } }, 201);
});

tasks.patch("/:id", async (c) => {
  let body: unknown;
  try { body = await c.req.json(); }
  catch { return jsonError(400, "INVALID_JSON", "Request body must be valid JSON."); }
  const parsed = updateTaskSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "A boolean 'done' value is required.", parsed.error.issues);
  const result = await c.env.DB.prepare("UPDATE tasks SET done = ?, updated_at = ? WHERE id = ? AND organization_id = ?")
    .bind(parsed.data.done ? 1 : 0, isoNow(), c.req.param("id"), c.env.ORGANIZATION_ID || "main").run();
  if (!result.meta.changes) return jsonError(404, "TASK_NOT_FOUND", "Task was not found.");
  return c.json({ item: { id: c.req.param("id"), done: parsed.data.done } });
});
