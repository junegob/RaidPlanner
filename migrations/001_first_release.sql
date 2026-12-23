CREATE TABLE groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  fflogs_url text,
  size smallint NOT NULL CHECK (size IN (4, 8)),
  raid_minutes smallint NOT NULL CHECK (raid_minutes BETWEEN 30 AND 720),
  raids_per_week smallint NOT NULL CHECK (raids_per_week BETWEEN 1 AND 7),
  timezone text NOT NULL,
  join_hash text NOT NULL,
  leader_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX groups_last_used ON groups (last_used_at);

CREATE TABLE players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups ON DELETE CASCADE,
  name text NOT NULL,
  password_hash text NOT NULL,
  timezone text NOT NULL,
  jobs text[] NOT NULL,
  free text NOT NULL CHECK (length(free) = 336 AND free !~ '[^01]'),
  locked_job text,
  always_in boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX players_name ON players (group_id, lower(name));

CREATE TABLE raids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups ON DELETE CASCADE,
  start_minute integer NOT NULL CHECK (start_minute BETWEEN 0 AND 10079),
  minutes smallint NOT NULL,
  picks jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX raids_group ON raids (group_id);

CREATE TABLE images (
  group_id uuid NOT NULL REFERENCES groups ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('logo', 'picture')),
  data bytea NOT NULL,
  bytes integer NOT NULL,
  version text NOT NULL,
  PRIMARY KEY (group_id, kind)
);

-- Browser logins are separate from players, so that accounts can be added later.
CREATE TABLE sessions (
  id_hash text PRIMARY KEY,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE memberships (
  session_hash text NOT NULL REFERENCES sessions ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES groups ON DELETE CASCADE,
  is_leader boolean NOT NULL DEFAULT false,
  player_id uuid REFERENCES players ON DELETE SET NULL,
  PRIMARY KEY (session_hash, group_id)
);
CREATE INDEX memberships_group ON memberships (group_id);
CREATE INDEX memberships_player ON memberships (player_id);
