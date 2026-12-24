-- What Discord calls someone's picture. The picture itself is never stored.
ALTER TABLE identities ADD COLUMN avatar text;
