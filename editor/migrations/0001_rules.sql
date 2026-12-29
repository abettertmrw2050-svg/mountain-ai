-- The master copy of everything people write or approve. The rules are in the database itself,
-- so no page, script or person can publish around them. Versions and reviews can be added, never changed.

CREATE TABLE editor (
  id TEXT PRIMARY KEY,                          -- appears in the public backup, so never a name or an email
  email TEXT UNIQUE,                            -- never leaves the database
  role TEXT NOT NULL CHECK (role IN ('owner', 'approver', 'editor', 'import')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE TABLE source (
  url TEXT PRIMARY KEY CHECK (url LIKE 'https://%' OR url LIKE 'http://%'),
  licence TEXT NOT NULL CHECK (licence IN ('Not checked', 'Facts only, own words', 'ODbL 1.0', 'Creative Commons', 'Written permission')),
  credit TEXT
);
CREATE TABLE peak (id TEXT PRIMARY KEY, name TEXT NOT NULL, height_m INTEGER);
CREATE TABLE item (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('text', 'trail', 'limit', 'hut', 'activity', 'note')),
  peak TEXT REFERENCES peak(id),                -- empty for a limit, which can apply to several peaks and trails
  sort INTEGER NOT NULL DEFAULT 0,
  CHECK (kind = 'limit' OR peak IS NOT NULL)
);
CREATE TABLE version (
  id INTEGER PRIMARY KEY,
  item TEXT NOT NULL REFERENCES item(id),
  body TEXT NOT NULL CHECK (json_valid(body)),
  author TEXT NOT NULL REFERENCES editor(id),
  at TEXT NOT NULL,
  note TEXT
);
CREATE TABLE version_source (
  version INTEGER NOT NULL REFERENCES version(id), url TEXT NOT NULL REFERENCES source(url), pos INTEGER NOT NULL,
  PRIMARY KEY (version, url)
);
CREATE TABLE review (
  id INTEGER PRIMARY KEY,
  version INTEGER NOT NULL REFERENCES version(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'withdrawn', 'carried over', 'language checked')),
  lang TEXT CHECK (lang IN ('en', 'fr', 'es', 'de', 'sv')),
  reviewer TEXT NOT NULL REFERENCES editor(id),
  at TEXT NOT NULL,
  note TEXT,
  CHECK ((decision = 'language checked') = (lang IS NOT NULL))
);
CREATE INDEX version_item ON version(item);
CREATE INDEX review_version ON review(version);

-- What the app shows: per item, the version last approved, unless it was withdrawn since. Worked out from the reviews, so it can't be set by hand.
CREATE VIEW live AS
  SELECT v.*, r.decision, r.reviewer, r.at AS approved_at FROM review r JOIN version v ON v.id = r.version
  WHERE r.decision IN ('approved', 'carried over')
    AND r.id = (SELECT max(r2.id) FROM review r2 JOIN version v2 ON v2.id = r2.version WHERE v2.item = v.item AND r2.decision IN ('approved', 'carried over', 'withdrawn'));

CREATE TRIGGER publish_rules BEFORE INSERT ON review WHEN NEW.decision IN ('approved', 'carried over') BEGIN
  SELECT RAISE(ABORT, 'It needs at least one source') WHERE NOT EXISTS (SELECT 1 FROM version_source WHERE version = NEW.version);
  SELECT RAISE(ABORT, 'A source has no licence recorded') WHERE EXISTS (SELECT 1 FROM version_source s JOIN source o ON o.url = s.url WHERE s.version = NEW.version AND o.licence = 'Not checked');
  SELECT RAISE(ABORT, 'The Italian text is missing') WHERE EXISTS (SELECT 1 FROM version v JOIN item i ON i.id = v.item WHERE v.id = NEW.version AND i.kind IN ('text', 'limit', 'activity', 'note') AND trim(coalesce(json_extract(v.body, '$.text.it'), '')) = '');
  SELECT RAISE(ABORT, 'An access limit needs the date it was checked, a later date to check it again, and a park link') WHERE EXISTS (
    SELECT 1 FROM version v JOIN item i ON i.id = v.item WHERE v.id = NEW.version AND i.kind = 'limit' AND NOT (
      coalesce(date(json_extract(v.body, '$.checked')) = json_extract(v.body, '$.checked'), 0)
      AND coalesce(date(json_extract(v.body, '$.review_by')) = json_extract(v.body, '$.review_by'), 0)
      AND json_extract(v.body, '$.review_by') > json_extract(v.body, '$.checked')
      AND coalesce(json_extract(v.body, '$.park_url'), '') LIKE 'https://%'));
  SELECT RAISE(ABORT, 'Only the newest version can be approved') WHERE EXISTS (SELECT 1 FROM version n JOIN version v ON v.item = n.item WHERE v.id = NEW.version AND n.id > v.id);
END;
CREATE TRIGGER reviewer_rules BEFORE INSERT ON review BEGIN
  SELECT RAISE(ABORT, 'Only an approver can do this') WHERE NEW.decision IN ('approved', 'rejected', 'withdrawn') AND NOT EXISTS (SELECT 1 FROM editor WHERE id = NEW.reviewer AND active = 1 AND role IN ('owner', 'approver'));
  SELECT RAISE(ABORT, 'Only the first import can carry content over') WHERE NEW.decision = 'carried over' AND NOT EXISTS (SELECT 1 FROM editor WHERE id = NEW.reviewer AND role = 'import');
  SELECT RAISE(ABORT, 'This editor is not active') WHERE NOT EXISTS (SELECT 1 FROM editor WHERE id = NEW.reviewer AND active = 1);
END;
CREATE TRIGGER author_rules BEFORE INSERT ON version BEGIN
  SELECT RAISE(ABORT, 'This editor is not active') WHERE NOT EXISTS (SELECT 1 FROM editor WHERE id = NEW.author AND active = 1);
END;
CREATE TRIGGER licence_rules BEFORE UPDATE ON source WHEN NEW.url <> OLD.url OR (NEW.licence = 'Not checked' AND OLD.licence <> 'Not checked') BEGIN SELECT RAISE(ABORT, 'A recorded licence can be corrected, not removed'); END;

CREATE TRIGGER version_kept BEFORE UPDATE ON version BEGIN SELECT RAISE(ABORT, 'Versions are never changed'); END;
CREATE TRIGGER version_kept2 BEFORE DELETE ON version BEGIN SELECT RAISE(ABORT, 'Versions are never deleted'); END;
CREATE TRIGGER review_kept BEFORE UPDATE ON review BEGIN SELECT RAISE(ABORT, 'Reviews are never changed'); END;
CREATE TRIGGER review_kept2 BEFORE DELETE ON review BEGIN SELECT RAISE(ABORT, 'Reviews are never deleted'); END;
CREATE TRIGGER sources_fixed BEFORE INSERT ON version_source WHEN EXISTS (SELECT 1 FROM review WHERE version = NEW.version) BEGIN SELECT RAISE(ABORT, 'A reviewed version keeps its sources'); END;
CREATE TRIGGER sources_kept BEFORE UPDATE ON version_source BEGIN SELECT RAISE(ABORT, 'Sources of a version are never changed'); END;
CREATE TRIGGER sources_kept2 BEFORE DELETE ON version_source BEGIN SELECT RAISE(ABORT, 'Sources of a version are never deleted'); END;
