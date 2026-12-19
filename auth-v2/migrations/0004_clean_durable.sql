-- Fresh OAuth data. Nothing is imported from GitHub or the synthetic lab tables.
CREATE TABLE orbit_v2_live_heads (
  scope TEXT PRIMARY KEY CHECK(scope IN ('Submissions','Mail')),
  revision TEXT NOT NULL CHECK(length(revision)=40)
);
INSERT INTO orbit_v2_live_heads VALUES
  ('Submissions','3000000000000000000000000000000000000000'),
  ('Mail','4000000000000000000000000000000000000000');
CREATE TABLE orbit_v2_live_items (
  scope TEXT NOT NULL REFERENCES orbit_v2_live_heads(scope),
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  owner TEXT NOT NULL,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  PRIMARY KEY(scope,kind,key)
) WITHOUT ROWID;
CREATE INDEX orbit_v2_live_items_owner ON orbit_v2_live_items(scope,kind,owner,key);
CREATE UNIQUE INDEX orbit_v2_live_keys_unique ON orbit_v2_live_items(payload) WHERE scope='Mail' AND kind='keys';
CREATE TABLE orbit_v2_live_memberships (
  thread TEXT NOT NULL,
  github_id TEXT NOT NULL,
  PRIMARY KEY(thread,github_id)
) WITHOUT ROWID;
CREATE INDEX orbit_v2_live_memberships_actor ON orbit_v2_live_memberships(github_id,thread);
CREATE TABLE orbit_v2_live_messages (
  thread TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK(seq>0),
  id TEXT NOT NULL UNIQUE,
  author TEXT NOT NULL,
  time TEXT NOT NULL,
  PRIMARY KEY(thread,seq)
) WITHOUT ROWID;
CREATE TABLE orbit_v2_live_files (
  scope TEXT NOT NULL REFERENCES orbit_v2_live_heads(scope),
  path TEXT NOT NULL,
  data TEXT NOT NULL CHECK(length(CAST(data AS BLOB)) <= 131072),
  PRIMARY KEY(scope,path)
) WITHOUT ROWID;
