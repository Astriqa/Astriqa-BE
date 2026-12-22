import { Hono } from "hono";
import { cors } from "hono/cors";
import { requireIdentity } from "./lib/auth";
import { jsonError } from "./lib/http";
import { leads } from "./routes/leads";
import { tasks } from "./routes/tasks";
import { auth } from "./routes/auth";
import { ai } from "./routes/ai";
import type { ApiVariables, AppEnv } from "./types";

type Api = { Bindings: AppEnv; Variables: ApiVariables };
const app = new Hono<Api>();

function allowedOrigins(env: AppEnv): string[] {
  const configured = (env.CORS_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean);
  if (env.DEV_AUTH_MODE === "true") configured.push("http://localhost:3000", "http://127.0.0.1:3000");
  return [...new Set(configured)];
}

app.use("/api/*", cors({
  origin: (origin, c) => allowedOrigins(c.env).includes(origin) ? origin : "",
  allowMethods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowHeaders: ["Authorization", "Content-Type", "Cf-Access-Jwt-Assertion"],
  credentials: true,
  maxAge: 600,
}));

app.get("/api/health", (c) => c.json({ ok: true, service: "astriqa-api" }));
app.route("/api/auth", auth);

app.use("/api/*", requireIdentity);
app.route("/api/leads", leads);
app.route("/api/tasks", tasks);
app.route("/api/ai", ai);

app.notFound((c) => jsonError(404, "NOT_FOUND", "The requested API route does not exist."));
app.onError((error, c) => {
  console.error("Unhandled API error", error);
  return jsonError(500, "INTERNAL_ERROR", "The API could not complete this request.");
});

export default app;
