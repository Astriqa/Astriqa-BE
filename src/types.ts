export interface AppEnv extends Env {
  TEAM_DOMAIN?: string;
  POLICY_AUD?: string;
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
