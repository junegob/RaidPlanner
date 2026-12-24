-- An account is optional. It works in Raid Planner and in Greed Sheet.
CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
-- Who someone is at Discord or Google. One account can have both.
CREATE TABLE identities (
  provider text NOT NULL CHECK (provider IN ('discord', 'google')),
  subject text NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  name text,
  PRIMARY KEY (provider, subject),
  UNIQUE (account_id, provider)
);

-- Each account has one session of its own, called 'account:<id>', which holds its groups.
-- The browsers logged in to it point there. No cookie fits it, because those are hex hashes.
ALTER TABLE sessions ADD COLUMN account_id uuid REFERENCES accounts ON DELETE CASCADE;
CREATE INDEX sessions_account ON sessions (account_id);

-- The save of Greed Sheet, exactly as Greed Sheet wrote it, so not jsonb. The version finds changes made on two devices.
CREATE TABLE sheets (
  account_id uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  data json NOT NULL,
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Set when a player shares their gear with the group.
ALTER TABLE players ADD COLUMN gear_account uuid REFERENCES accounts ON DELETE SET NULL;
CREATE INDEX players_gear_account ON players (gear_account);
ALTER TABLE players ADD COLUMN loot_position integer;
ALTER TABLE groups ADD COLUMN loot_rule text NOT NULL DEFAULT 'even' CHECK (loot_rule IN ('even', 'order'));
