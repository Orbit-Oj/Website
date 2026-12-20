-- Shared six-second rate limit for anonymous YBT status pagination.
CREATE TABLE orbit_v2_ybt_provider_budget (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  available_at INTEGER NOT NULL,
  claim TEXT NOT NULL
);
INSERT INTO orbit_v2_ybt_provider_budget VALUES (1,0,'');
CREATE TABLE orbit_v2_ybt_actor_budget (
  github_id INTEGER PRIMARY KEY REFERENCES orbit_v2_members(github_id) ON DELETE CASCADE,
  available_at INTEGER NOT NULL,
  day INTEGER NOT NULL,
  used INTEGER NOT NULL CHECK(used BETWEEN 1 AND 100)
);
