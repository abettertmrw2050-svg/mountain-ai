-- People sign in with GitHub. GitHub's number for the account decides who they are, because a name can be changed; the name is only shown.
-- The column email is no longer used. None of these three columns goes into the public backup.
ALTER TABLE editor ADD COLUMN github INTEGER;
ALTER TABLE editor ADD COLUMN login TEXT;
CREATE UNIQUE INDEX editor_github ON editor (github);
