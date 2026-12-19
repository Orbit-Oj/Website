-- Optional isolated D1 policy. No GitHub permissions or legacy Users rows are written.
CREATE TABLE orbit_v2_member_permissions (
  github_id INTEGER PRIMARY KEY,
  revision INTEGER NOT NULL CHECK(revision > 0),
  special_admin INTEGER NOT NULL CHECK(special_admin IN (0,1)),
  basic_access INTEGER NOT NULL CHECK(basic_access IN (0,1)),
  question_bank INTEGER NOT NULL DEFAULT 1 CHECK(question_bank=1),
  managed_mail INTEGER NOT NULL CHECK(managed_mail IN (0,1)),
  discussion_post INTEGER NOT NULL CHECK(discussion_post IN (0,1)),
  post_tickets INTEGER NOT NULL CHECK(post_tickets IN (0,1)),
  changed_by INTEGER NOT NULL CHECK(changed_by <> github_id),
  changed_at INTEGER NOT NULL
);
CREATE TABLE orbit_v2_member_permission_audit (
  github_id INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  actor_id INTEGER NOT NULL,
  changed_at INTEGER NOT NULL,
  before_policy TEXT NOT NULL CHECK(json_valid(before_policy)),
  after_policy TEXT NOT NULL CHECK(json_valid(after_policy)),
  PRIMARY KEY(github_id,revision)
);
CREATE TRIGGER orbit_v2_policy_created AFTER INSERT ON orbit_v2_member_permissions BEGIN
  INSERT INTO orbit_v2_member_permission_audit VALUES(NEW.github_id,NEW.revision,NEW.changed_by,NEW.changed_at,
    '[0,1,1,1,1,1]',json_array(NEW.special_admin,NEW.basic_access,NEW.question_bank,NEW.managed_mail,NEW.discussion_post,NEW.post_tickets));
  DELETE FROM orbit_v2_sessions WHERE github_id=NEW.github_id AND NEW.basic_access=0;
  UPDATE orbit_v2_live_heads SET revision=lower(hex(randomblob(20)));
END;
CREATE TRIGGER orbit_v2_policy_changed AFTER UPDATE ON orbit_v2_member_permissions BEGIN
  INSERT INTO orbit_v2_member_permission_audit VALUES(NEW.github_id,NEW.revision,NEW.changed_by,NEW.changed_at,
    json_array(OLD.special_admin,OLD.basic_access,OLD.question_bank,OLD.managed_mail,OLD.discussion_post,OLD.post_tickets),
    json_array(NEW.special_admin,NEW.basic_access,NEW.question_bank,NEW.managed_mail,NEW.discussion_post,NEW.post_tickets));
  DELETE FROM orbit_v2_sessions WHERE github_id=NEW.github_id AND NEW.basic_access=0;
  UPDATE orbit_v2_live_heads SET revision=lower(hex(randomblob(20)));
END;
