PRAGMA foreign_keys = ON;

-- The existing CRM records are demo/legacy data and the owner requested a clean workspace.
DELETE FROM activities;
DELETE FROM tasks;
DELETE FROM leads;
