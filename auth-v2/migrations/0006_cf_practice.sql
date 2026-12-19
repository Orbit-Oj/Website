-- Shared provider budget across all OAuth instances; no credentials or submission contents.
CREATE TABLE orbit_v2_cf_provider_budget (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  available_at INTEGER NOT NULL,
  claim TEXT NOT NULL
);
INSERT INTO orbit_v2_cf_provider_budget VALUES (1,0,'');
CREATE TABLE orbit_v2_cf_actor_budget (
  github_id INTEGER PRIMARY KEY REFERENCES orbit_v2_members(github_id) ON DELETE CASCADE,
  available_at INTEGER NOT NULL,
  day INTEGER NOT NULL,
  used INTEGER NOT NULL CHECK(used BETWEEN 1 AND 30)
);
