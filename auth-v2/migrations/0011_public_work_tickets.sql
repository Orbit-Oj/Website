-- Existing tickets and their private histories never become public by migration.
CREATE TABLE IF NOT EXISTS orbit_v2_ticket_publications (
  private_id TEXT PRIMARY KEY REFERENCES orbit_v2_tickets(id) ON DELETE CASCADE,
  public_id TEXT UNIQUE,
  title TEXT,
  summary TEXT,
  status TEXT CHECK(status IS NULL OR status IN ('open','processing','resolved')),
  revision INTEGER NOT NULL CHECK(revision>=1),
  changed_at INTEGER NOT NULL,
  CHECK((public_id IS NULL AND title IS NULL AND summary IS NULL AND status IS NULL)
     OR (public_id IS NOT NULL AND title IS NOT NULL AND summary IS NOT NULL AND status IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS orbit_v2_ticket_public_board ON orbit_v2_ticket_publications(changed_at DESC, public_id DESC)
  WHERE public_id IS NOT NULL;
