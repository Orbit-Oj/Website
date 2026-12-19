-- Use a separate D1 database for the pilot. No account is enrolled implicitly.
CREATE TABLE orbit_v2_members (
  github_id INTEGER PRIMARY KEY CHECK (github_id > 0),
  role TEXT NOT NULL CHECK (role IN ('member','admin','owner')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);
CREATE TABLE orbit_v2_oauth (
  state_hash TEXT PRIMARY KEY NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX orbit_v2_oauth_exp ON orbit_v2_oauth(expires);
CREATE TABLE orbit_v2_sessions (
  session_hash TEXT PRIMARY KEY NOT NULL,
  github_id INTEGER NOT NULL REFERENCES orbit_v2_members(github_id) ON DELETE CASCADE,
  login TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX orbit_v2_session_exp ON orbit_v2_sessions(expires);
CREATE INDEX orbit_v2_session_member ON orbit_v2_sessions(github_id);
CREATE TRIGGER orbit_v2_revoke AFTER UPDATE OF active ON orbit_v2_members
WHEN NEW.active=0 BEGIN
  DELETE FROM orbit_v2_sessions WHERE github_id = NEW.github_id;
END;
