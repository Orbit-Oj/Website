-- New managed mail only; no access to the existing end-to-end encrypted inbox.
CREATE TABLE orbit_v2_managed_mail_threads (
  id TEXT PRIMARY KEY CHECK(length(id)=36),
  updated_at INTEGER NOT NULL,
  updated_seq INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE orbit_v2_managed_mail_participants (
  thread TEXT NOT NULL REFERENCES orbit_v2_managed_mail_threads(id),
  github_id INTEGER NOT NULL CHECK(github_id BETWEEN 1 AND 9007199254740991),
  PRIMARY KEY(thread,github_id)
) WITHOUT ROWID;
CREATE INDEX orbit_v2_managed_mail_actor ON orbit_v2_managed_mail_participants(github_id,thread);
CREATE TABLE orbit_v2_managed_mail_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE CHECK(length(id)=36),
  thread TEXT NOT NULL REFERENCES orbit_v2_managed_mail_threads(id) DEFERRABLE INITIALLY DEFERRED,
  author INTEGER NOT NULL CHECK(author BETWEEN 1 AND 9007199254740991),
  at INTEGER NOT NULL,
  key_version TEXT NOT NULL CHECK(length(key_version) BETWEEN 1 AND 8),
  iv TEXT NOT NULL CHECK(length(iv)=16),
  ciphertext TEXT NOT NULL CHECK(length(ciphertext) BETWEEN 24 AND 5484),
  new_participants TEXT CHECK(new_participants IS NULL OR (json_valid(new_participants) AND json_array_length(new_participants) BETWEEN 2 AND 8))
);
CREATE INDEX orbit_v2_managed_mail_thread_seq ON orbit_v2_managed_mail_messages(thread,seq);
CREATE INDEX orbit_v2_managed_mail_author_at ON orbit_v2_managed_mail_messages(author,at);
CREATE TRIGGER orbit_v2_managed_mail_append
AFTER INSERT ON orbit_v2_managed_mail_messages
BEGIN
  INSERT INTO orbit_v2_managed_mail_threads(id,updated_at,updated_seq)
    VALUES (NEW.thread,NEW.at,NEW.seq)
    ON CONFLICT(id) DO UPDATE SET updated_at=MAX(updated_at,NEW.at),updated_seq=NEW.seq
    WHERE NEW.new_participants IS NULL;
  INSERT INTO orbit_v2_managed_mail_participants(thread,github_id)
    SELECT NEW.thread,CAST(value AS INTEGER) FROM json_each(NEW.new_participants);
END;
