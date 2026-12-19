-- Additive to the isolated OAuth D1. Never points at the legacy GitHub membership store.
CREATE TABLE IF NOT EXISTS orbit_v2_enrollment (
  github_id INTEGER PRIMARY KEY CHECK (github_id BETWEEN 1 AND 9007199254740991),
  login TEXT NOT NULL CHECK(length(login) BETWEEN 1 AND 39),
  state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','revoked')),
  requested_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by INTEGER,
  CHECK (
    (state = 'pending' AND decided_at IS NULL AND decided_by IS NULL)
    OR (state <> 'pending' AND decided_at IS NOT NULL AND decided_by IS NOT NULL AND decided_by <> github_id)
  )
);
CREATE INDEX IF NOT EXISTS orbit_v2_enrollment_state ON orbit_v2_enrollment(state,requested_at,github_id);
CREATE TABLE IF NOT EXISTS orbit_v2_enrollment_log (
  event_id INTEGER PRIMARY KEY,
  github_id INTEGER NOT NULL,
  actor_id INTEGER NOT NULL,
  prior_state TEXT NOT NULL,
  state TEXT NOT NULL,
  decided_at INTEGER NOT NULL
);
-- A decision and its membership change are one SQLite transaction. Existing privilege is
-- never overwritten; the HTTP decision also excludes admin/owner targets.
CREATE TRIGGER IF NOT EXISTS orbit_v2_enrollment_decision
AFTER UPDATE OF state ON orbit_v2_enrollment
WHEN NEW.state <> OLD.state
BEGIN
  INSERT INTO orbit_v2_enrollment_log(github_id,actor_id,prior_state,state,decided_at)
  VALUES (NEW.github_id,NEW.decided_by,OLD.state,NEW.state,NEW.decided_at);

  INSERT INTO orbit_v2_members(github_id,role,active)
  SELECT NEW.github_id,'member',1 WHERE OLD.state='pending' AND NEW.state='approved'
  ON CONFLICT(github_id) DO UPDATE SET active=1 WHERE orbit_v2_members.role='member';

  UPDATE orbit_v2_members SET active=0
   WHERE github_id=NEW.github_id AND role='member' AND NEW.state='revoked' AND OLD.state='approved';
  -- orbit_v2_revoke from 0001 atomically removes every session for that member.
END;
