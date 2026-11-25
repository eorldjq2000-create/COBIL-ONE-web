-- 0083_local_auth_accounts.sql
-- Standalone on-premise local user authentication store (used only when COBIL_LOCAL_MODE=true)

CREATE TABLE IF NOT EXISTS app.local_auth_account (
  id uuid PRIMARY KEY DEFAULT app.uuidv7(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

REVOKE ALL ON app.local_auth_account FROM public;
GRANT SELECT, INSERT, UPDATE ON app.local_auth_account TO cobil_app;
