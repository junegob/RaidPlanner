-- The Discord channel of a group. The bot posts there, and its commands are about that group.
CREATE TABLE discord_channels (
  group_id uuid PRIMARY KEY REFERENCES groups ON DELETE CASCADE,
  channel_id text NOT NULL UNIQUE,
  channel_name text NOT NULL,
  remind_minutes smallint DEFAULT 60 CHECK (remind_minutes BETWEEN 15 AND 2880), -- empty means no reminders
  message_id text, -- the message about the group, which the bot keeps up to date
  message_hash text, -- what it said the last time
  blocked boolean NOT NULL DEFAULT false -- the bot was not allowed to write the last time
);

-- Whether the bot pings this player before a raid, if their account is connected to Discord.
ALTER TABLE players ADD COLUMN ping boolean NOT NULL DEFAULT true;

-- Which dates already had their reminder, so that a restart does not send it again.
CREATE TABLE reminders (
  raid_id uuid NOT NULL REFERENCES raids ON DELETE CASCADE,
  instant timestamptz NOT NULL,
  PRIMARY KEY (raid_id, instant)
);
