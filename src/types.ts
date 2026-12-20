export interface AppEnv extends Env {
  CORS_ORIGINS?: string;
  TEAM_DOMAIN?: string;
  POLICY_AUD?: string;
  DEV_AUTH_MODE?: string;
  DEV_AUTH_TOKEN?: string;
  DEV_AUTH_EMAIL?: string;
  SESSION_SECRET?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_NAME?: string;
  ADMIN_BOOTSTRAP_SECRET?: string;
}

export interface AccessIdentity {
  subject: string;
  email: string;
  name: string;
  role?: "admin" | "member";
}

export type ApiVariables = {
  identity: AccessIdentity;
};
