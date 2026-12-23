-- A group without a join password can only be entered with an invite link.
ALTER TABLE groups ALTER COLUMN join_hash DROP NOT NULL;

-- Each link works once: using it deletes the row.
CREATE TABLE invites (
  token_hash text PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES groups ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX invites_group ON invites (group_id);
