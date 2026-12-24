-- What leaders let a player do. Leaders themselves can always do everything.
ALTER TABLE players ADD COLUMN permissions text[] NOT NULL DEFAULT '{}'
  CHECK (permissions <@ ARRAY['strats', 'notices', 'calendar', 'lineup']);

CREATE TABLE notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups ON DELETE CASCADE,
  author_id uuid REFERENCES players ON DELETE SET NULL,
  body text NOT NULL,
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notices_group ON notices (group_id, created_at);
CREATE INDEX notices_author ON notices (author_id);
CREATE UNIQUE INDEX notices_one_pin ON notices (group_id) WHERE pinned;
ALTER TABLE memberships ADD COLUMN notices_seen_at timestamptz NOT NULL DEFAULT now();

-- `week` is the Monday, in the group's time zone, of the week a raid was planned in.
CREATE TABLE raid_changes (
  raid_id uuid NOT NULL REFERENCES raids ON DELETE CASCADE,
  week date NOT NULL,
  moved_to timestamptz, -- empty means cancelled
  PRIMARY KEY (raid_id, week)
);
CREATE TABLE strats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups ON DELETE CASCADE,
  position integer NOT NULL,
  title text NOT NULL,
  url text NOT NULL
);
CREATE INDEX strats_group ON strats (group_id, position);
