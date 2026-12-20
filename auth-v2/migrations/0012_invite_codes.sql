-- Additive invite tables. Codes are never stored in plaintext or in URLs.
CREATE TABLE IF NOT EXISTS orbit_v2_invite_codes (
  id TEXT PRIMARY KEY CHECK(length(id)=36),
  code_digest TEXT NOT NULL UNIQUE CHECK(length(code_digest)=43),
  hint TEXT NOT NULL CHECK(length(hint)=4),
  max_uses INTEGER NOT NULL CHECK(max_uses BETWEEN 1 AND 500),
  expires_at INTEGER NOT NULL,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  disabled_by INTEGER,
  disabled_at INTEGER,
  CHECK(expires_at>created_at),
  CHECK((disabled_by IS NULL)=(disabled_at IS NULL))
);
CREATE INDEX IF NOT EXISTS orbit_v2_invite_codes_creator ON orbit_v2_invite_codes(created_by,created_at);
CREATE TABLE IF NOT EXISTS orbit_v2_invite_uses (
  code_id TEXT NOT NULL REFERENCES orbit_v2_invite_codes(id),
  github_id INTEGER PRIMARY KEY,
  login TEXT NOT NULL,
  redeemed_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orbit_v2_invite_uses_code ON orbit_v2_invite_uses(code_id);
CREATE TABLE IF NOT EXISTS orbit_v2_invite_flows (
  state_hash TEXT PRIMARY KEY CHECK(length(state_hash)=43),
  code_digest TEXT NOT NULL CHECK(length(code_digest)=43),
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orbit_v2_invite_attempts (
  github_id INTEGER PRIMARY KEY,
  win INTEGER NOT NULL,
  count INTEGER NOT NULL
);
-- All redemption, audit, enrollment, and membership changes happen in the same
-- SQLite write. Neither concurrent requests nor OAuth callback replays can
-- oversubscribe a code or grant an elevated role.
CREATE TRIGGER IF NOT EXISTS orbit_v2_invite_enroll
AFTER INSERT ON orbit_v2_invite_uses
BEGIN
  INSERT INTO orbit_v2_enrollment(github_id,login,state,requested_at)
  VALUES(NEW.github_id,NEW.login,'pending',NEW.redeemed_at)
  ON CONFLICT(github_id) DO UPDATE SET login=excluded.login WHERE state='pending';
  UPDATE orbit_v2_enrollment SET state='approved',decided_at=NEW.redeemed_at,
    decided_by=(SELECT created_by FROM orbit_v2_invite_codes WHERE id=NEW.code_id)
  WHERE github_id=NEW.github_id AND state='pending';
END;
