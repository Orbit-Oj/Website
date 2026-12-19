CREATE TABLE IF NOT EXISTS orbit_v2_preview_data (
 scope TEXT PRIMARY KEY CHECK(scope IN ('Submissions','Mail')),
 revision TEXT NOT NULL,
 state TEXT NOT NULL CHECK(json_valid(state)),
 files TEXT NOT NULL CHECK(json_valid(files))
);
INSERT OR IGNORE INTO orbit_v2_preview_data(scope,revision,state,files) VALUES
 ('Submissions','1000000000000000000000000000000000000000','{"records":{},"done":{},"sync":{}}','{}'),
 ('Mail','2000000000000000000000000000000000000000','{"keys":{},"threads":{},"done":{}}','{}');
CREATE TABLE IF NOT EXISTS orbit_v2_preview_mail_limits (
 actor TEXT PRIMARY KEY,
 win INTEGER NOT NULL,
 count INTEGER NOT NULL CHECK(count >= 1)
);
