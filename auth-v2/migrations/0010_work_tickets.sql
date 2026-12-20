-- Private site-support tickets. No legacy GitHub repository writes.
CREATE TABLE orbit_v2_tickets (
  id TEXT PRIMARY KEY,
  author INTEGER NOT NULL,
  login TEXT NOT NULL,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
  category TEXT NOT NULL CHECK(category IN ('bug','question','suggestion','other')),
  status TEXT NOT NULL CHECK(status IN ('open','processing','resolved')),
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 200),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX orbit_v2_tickets_author ON orbit_v2_tickets(author,updated_at DESC,id DESC);
CREATE INDEX orbit_v2_tickets_updated ON orbit_v2_tickets(updated_at DESC,id DESC);
CREATE TABLE orbit_v2_ticket_events (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  ticket TEXT NOT NULL,
  actor INTEGER NOT NULL,
  login TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('create','reply','status')),
  title TEXT,
  category TEXT,
  body TEXT CHECK(body IS NULL OR length(CAST(body AS BLOB)) BETWEEN 1 AND 4096),
  status TEXT CHECK(status IS NULL OR status IN ('open','processing','resolved')),
  expected INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX orbit_v2_ticket_event_ticket ON orbit_v2_ticket_events(ticket,seq);
CREATE INDEX orbit_v2_ticket_event_actor ON orbit_v2_ticket_events(actor,at);
CREATE TRIGGER orbit_v2_ticket_create AFTER INSERT ON orbit_v2_ticket_events
WHEN NEW.kind='create' BEGIN
  INSERT INTO orbit_v2_tickets VALUES(NEW.ticket,NEW.actor,NEW.login,NEW.title,NEW.category,'open',1,NEW.at,NEW.at);
END;
CREATE TRIGGER orbit_v2_ticket_update AFTER INSERT ON orbit_v2_ticket_events
WHEN NEW.kind<>'create' BEGIN
  UPDATE orbit_v2_tickets SET revision=revision+1,updated_at=NEW.at,
    status=CASE WHEN NEW.kind='status' THEN NEW.status ELSE status END
    WHERE id=NEW.ticket;
END;
