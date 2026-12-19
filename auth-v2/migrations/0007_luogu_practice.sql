CREATE TABLE IF NOT EXISTS orbit_v2_lg_import_limits (
  actor INTEGER PRIMARY KEY,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orbit_v2_lg_import_at ON orbit_v2_lg_import_limits(at);
