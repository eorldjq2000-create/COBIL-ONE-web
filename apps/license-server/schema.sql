-- COBIL-ONE Central License Server Schema (PostgreSQL 15+)

CREATE TABLE IF NOT EXISTS license_codes (
  id                UUID PRIMARY KEY,
  code_hash         TEXT NOT NULL UNIQUE,
  code_prefix       TEXT NOT NULL,
  batch_id          TEXT NOT NULL,
  sales_channel     TEXT NOT NULL CHECK (sales_channel IN ('SMARTSTORE', 'COUPANG', 'DIRECT_MALL', 'B2B', 'PROMO')),
  external_order_id TEXT,
  memo              TEXT,
  status            TEXT NOT NULL DEFAULT 'UNUSED' CHECK (status IN ('UNUSED', 'ACTIVATED', 'EXPIRED', 'REVOKED')),
  duration_days     INTEGER NOT NULL DEFAULT 1095 CHECK (duration_days > 0),
  purchased_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  activated_at      TIMESTAMPTZ,
  expires_at        TIMESTAMPTZ,
  activated_user_id TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_license_codes_batch ON license_codes (batch_id);
CREATE INDEX IF NOT EXISTS idx_license_codes_channel_order ON license_codes (sales_channel, external_order_id);

CREATE TABLE IF NOT EXISTS user_licenses (
  user_id                   TEXT PRIMARY KEY,
  company_hint              TEXT,
  plan                      TEXT NOT NULL CHECK (plan IN ('TRIAL_14D', 'LICENSE_3Y')),
  expires_at                TIMESTAMPTZ NOT NULL,
  active_session_version    INTEGER NOT NULL DEFAULT 1,
  active_device_fingerprint TEXT,
  last_seen_at              TIMESTAMPTZ,
  last_ip                   TEXT,
  last_sales_channel        TEXT CHECK (last_sales_channel IS NULL OR last_sales_channel IN ('SMARTSTORE', 'COUPANG', 'DIRECT_MALL', 'B2B', 'PROMO')),
  status                    TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'SUSPENDED'))
);

CREATE INDEX IF NOT EXISTS idx_user_licenses_company ON user_licenses (company_hint);
CREATE INDEX IF NOT EXISTS idx_user_licenses_channel ON user_licenses (last_sales_channel);

CREATE TABLE IF NOT EXISTS seat_transfers (
  id               UUID PRIMARY KEY,
  company_hint     TEXT,
  from_user_id     TEXT NOT NULL REFERENCES user_licenses (user_id),
  to_user_id       TEXT NOT NULL REFERENCES user_licenses (user_id),
  transferred_days INTEGER NOT NULL CHECK (transferred_days >= 0),
  transferred_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason           TEXT NOT NULL,
  operator_id      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_seat_transfers_users ON seat_transfers (from_user_id, to_user_id);

CREATE TABLE IF NOT EXISTS admin_operators (
  operator_id        TEXT PRIMARY KEY,
  otp_secret_enc     TEXT NOT NULL,
  otp_fail_count     INTEGER NOT NULL DEFAULT 0 CHECK (otp_fail_count >= 0),
  otp_locked_until   TIMESTAMPTZ,
  last_used_otp_step BIGINT,
  status             TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  recovery_code_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS operator_audit_log (
  id          UUID PRIMARY KEY,
  operator_id TEXT NOT NULL,
  action      TEXT NOT NULL,
  target_id   TEXT,
  detail_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_operator_audit_log_op_time ON operator_audit_log (operator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS release_manifests (
  version       TEXT NOT NULL,
  channel       TEXT NOT NULL DEFAULT 'stable',
  sha256        TEXT NOT NULL,
  download_url  TEXT NOT NULL,
  release_notes TEXT NOT NULL DEFAULT '',
  published_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (channel, version)
);
