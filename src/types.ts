export interface AppEnv extends Env {
  CORS_ORIGINS?: string;
  TEAM_DOMAIN?: string;
  POLICY_AUD?: string;
  DEV_AUTH_MODE?: string;
  DEV_AUTH_TOKEN?: string;
  DEV_AUTH_EMAIL?: string;
}

export interface AccessIdentity {
  subject: string;
  email: string;
  name: string;
}

export type ApiVariables = {
  identity: AccessIdentity;
};
