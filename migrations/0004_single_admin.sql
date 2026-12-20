CREATE UNIQUE INDEX IF NOT EXISTS idx_one_admin_per_org ON users (organization_id) WHERE role = 'admin';
