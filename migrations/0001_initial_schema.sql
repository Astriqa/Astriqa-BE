PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  company TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'Khác',
  source_detail TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'Lead mới'
    CHECK (stage IN ('Lead mới', 'Đã liên hệ', 'Đang tư vấn', 'Báo giá', 'Đàm phán', 'Thắng', 'Thua')),
  score INTEGER NOT NULL DEFAULT 50 CHECK (score BETWEEN 0 AND 100),
  owner_name TEXT NOT NULL DEFAULT '',
  owner_email TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT '',
  need TEXT NOT NULL DEFAULT '',
  budget TEXT NOT NULL DEFAULT '',
  timeline TEXT NOT NULL DEFAULT '',
  confidence TEXT NOT NULL DEFAULT 'Thấp' CHECK (confidence IN ('Thấp', 'Trung bình', 'Cao')),
  verification_status TEXT NOT NULL DEFAULT 'Cần kiểm tra'
    CHECK (verification_status IN ('Đã xác minh', 'Cần kiểm tra')),
  created_by_email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_activity_at TEXT NOT NULL,
  next_action TEXT NOT NULL DEFAULT '',
  next_action_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_leads_org_created ON leads (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_org_stage ON leads (organization_id, stage, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_org_owner ON leads (organization_id, owner_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_org_source ON leads (organization_id, source, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_org_email ON leads (organization_id, email);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  lead_id TEXT,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'Nhắc việc' CHECK (type IN ('Gọi điện', 'Email', 'Cuộc họp', 'Nhắc việc')),
  due_at TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Vừa' CHECK (priority IN ('Cao', 'Vừa', 'Thấp')),
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  created_by_email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_org_due ON tasks (organization_id, done, due_at);
CREATE INDEX IF NOT EXISTS idx_tasks_org_lead ON tasks (organization_id, lead_id, due_at);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  lead_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('call', 'email', 'meeting', 'file', 'note')),
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  actor_email TEXT NOT NULL,
  happened_at TEXT NOT NULL,
  FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_activities_org_lead_time ON activities (organization_id, lead_id, happened_at DESC);
