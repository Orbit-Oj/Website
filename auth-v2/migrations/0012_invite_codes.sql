-- Compatible with the existing production invite schema; no existing records rewritten.
CREATE TABLE IF NOT EXISTS orbit_v2_invite_codes (
  id TEXT PRIMARY KEY NOT NULL,
  digest TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,
  max_uses INTEGER NOT NULL CHECK(max_uses BETWEEN 1 AND 500),
  used INTEGER NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND max_uses),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL CHECK(created_at < expires_at),
  created_by INTEGER NOT NULL,
  revoked_at INTEGER,
  revoked_by INTEGER,
  CHECK((revoked_at IS NULL)=(revoked_by IS NULL))
);
CREATE INDEX IF NOT EXISTS orbit_v2_invite_codes_creator ON orbit_v2_invite_codes(created_by,created_at);
CREATE TABLE IF NOT EXISTS orbit_v2_invite_redemptions (
  github_id INTEGER PRIMARY KEY,
  invite_id TEXT NOT NULL REFERENCES orbit_v2_invite_codes(id),
  login TEXT NOT NULL,
  issuer INTEGER NOT NULL,
  at INTEGER NOT NULL,
  CHECK(github_id <> issuer)
);
CREATE INDEX IF NOT EXISTS orbit_v2_invite_redemptions_code ON orbit_v2_invite_redemptions(invite_id);
CREATE TABLE IF NOT EXISTS orbit_v2_invite_flows (
  state_hash TEXT PRIMARY KEY CHECK(length(state_hash)=43),
  code_digest TEXT NOT NULL CHECK(length(code_digest)=43),
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orbit_v2_invite_attempts (
  github_id INTEGER PRIMARY KEY,
  bucket INTEGER NOT NULL,
  count INTEGER NOT NULL CHECK(count BETWEEN 1 AND 8)
);
-- Match the trigger already installed in production. Entire statement rolls
-- back on stale or exhausted code or a non-pending enrollment.
CREATE TRIGGER IF NOT EXISTS orbit_v2_invite_grant
AFTER INSERT ON orbit_v2_invite_redemptions
BEGIN
  UPDATE orbit_v2_invite_codes SET used=used+1 WHERE id=NEW.invite_id AND created_by=NEW.issuer AND revoked_at IS NULL AND expires_at>NEW.at AND used<max_uses;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'invite_unavailable') END;
  INSERT INTO orbit_v2_enrollment(github_id,login,state,requested_at) VALUES(NEW.github_id,NEW.login,'pending',NEW.at) ON CONFLICT(github_id) DO NOTHING;
  UPDATE orbit_v2_enrollment SET login=NEW.login,state='approved',decided_by=NEW.issuer,decided_at=NEW.at WHERE github_id=NEW.github_id AND state='pending';
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'invite_unavailable') END;
END;
