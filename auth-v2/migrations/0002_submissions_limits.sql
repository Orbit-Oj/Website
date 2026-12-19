-- Apply only to the same isolated D1 used by the OAuth preview Worker.
CREATE TABLE IF NOT EXISTS orbit_v2_submissions_limits (
  github_id INTEGER PRIMARY KEY REFERENCES orbit_v2_members(github_id) ON DELETE CASCADE,
  minute INTEGER NOT NULL,
  minute_uses INTEGER NOT NULL CHECK (minute_uses BETWEEN 1 AND 6),
  day INTEGER NOT NULL,
  day_uses INTEGER NOT NULL CHECK (day_uses BETWEEN 1 AND 100)
);
