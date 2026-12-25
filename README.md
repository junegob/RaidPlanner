# Raid Planner

Finds raid times and a party for a FINAL FANTASY XIV group. Everyone enters the jobs they can play, favourite first, and when they are free every week. The planner suggests raid nights and who plays what, for groups of 4 or 8.

It runs at `junegob.eu/raid-tools/raid-planner`. People join a group with a password or with an invite link that works once, leaders have their own password, and so does each player.

A group also has a calendar with the real dates of its raids, notices, and a list of links to strats. Leaders can let single players manage the lineup, the calendar, the notices or the strats.

An account is optional. It uses Discord or Google, and also works in [Greed Sheet](https://github.com/junegob/greed-sheet): the groups and the sheet are then the same on every device.

## Discord

A group can have a channel in Discord. There the bot posts a reminder before each raid, which pings only the players in the lineup who connected Discord, and tells about changes to the schedule and new notices.

| Command | What it does |
| --- | --- |
| `/raid-setup create`, `connect` | Make a group for this channel, or use one you lead. Safe to repeat. |
| `/raid-setup reset` | Remove all players and raids, only for leaders |
| `/raid-setup close` | Stop using this channel |
| `/raid join` | Join with a character name and jobs, without a password |
| `/raid jobs`, `free`, `busy`, `hours` | Your jobs, weekly times and time zone |
| `/raid dates` | The next raids and lineup |

`/raid-setup` needs the Manage Channels permission. It posts one message about the group, with its players and next raids, and the bot keeps editing that message, also after changes on the website. All answers to commands are visible only to whoever used them, except `close`.

The Join button in that message gives a link to the website that works once. Whoever can see the channel can join the group.

Discord sends commands to `/discord`, signed; there is no permanent connection, and the bot cannot read messages. The code is in `src/lib/server/discord`. When it starts, the app registers the commands and its own address, so the token is all it needs.

## Gear

Players with an account can share their Greed Sheet with a group. The Gear page then shows who gets each drop, for the job they play in that group. By default it goes to whoever has the fewest raid pieces and upgrades; a leader can set an order instead. Raid Planner never changes a sheet: players tick off what they got in Greed Sheet.

`src/lib/greed-sheet` has Greed Sheet's own rules, items and icons, so both always agree. Copy them again after every change there, such as a new raid tier:

    node scripts/copy-greed-sheet.js

## How a party is picked

Each rule outweighs everything below it.

1. The right number of tanks and healers. This never changes.
2. Players the leader marked as always in.
3. For 8 players: 2 melee, 1 physical ranged, 1 caster. For 4: two different kinds of DPS. If a time only works with another split, it is offered but marked.
4. No duplicate jobs.
5. Everyone's favourite jobs, with bench time shared between raids.

The code is in `src/lib/planner.ts`. To add a job, add one line to `src/lib/jobs.ts`.

A group sets a minimum and a maximum number of raids per week. Up to the minimum, any party that follows rule 1 will do. Raids beyond it are optional and need a standard split, no duplicate jobs and everyone marked as always in.

## Dates

A confirmed raid repeats every week at the group's local time. `src/lib/calendar.ts` turns it into dates. Cancelling or moving one date is stored for that week only.

The calendar file (`raids.ics`) is a copy made when it is downloaded. There is no live feed, because its address would have to contain a secret.

## Look

`src/lib/formal` is an unedited copy of the shared stylesheet in `skills/ui/formal` of June's agent-config repository. Change it there, then copy it again. This app's own styles are in `src/app.css` and the components.

## Development

Needs Node 22.17 or later and pnpm. The database for development runs inside Node, so Postgres is not needed.

```bash
pnpm install
node scripts/dev-db.js 54329 .data      # keep this running
export DATABASE_URL=postgres://postgres@127.0.0.1:54329/postgres DB_POOL_MAX=1
node scripts/migrate.js
pnpm dev                                # http://localhost:5173/raid-tools/raid-planner
```

```bash
pnpm check
pnpm test
pnpm exec playwright install chromium-headless-shell
pnpm build && pnpm test:e2e
```

CI runs the browser tests against a real Postgres 17.

## Settings

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection. The app needs no right to change tables. |
| `ORIGIN` | Public address, for example `https://junegob.eu` |
| `DATA_KEY` | Encrypts Discord and Google user IDs, Discord names and picture references, and the Discord channels. Make it once with `openssl rand -hex 32` and never change it: without it those are lost. Without a key there are no accounts and no bot. |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Login with Discord. Without them it is hidden. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The same for Google. Without either, there are no accounts and no gear page. |
| `DISCORD_BOT_TOKEN` | The Discord bot. Without it the bot is hidden. It needs the login with Discord too. |
| `BODY_SIZE_LIMIT` | `11M`, so that a logo and a picture fit in one upload |
| `ADDRESS_HEADER` | Header with the visitor's address, used only in memory to limit password guesses |
| `DB_POOL_MAX` | Database connections, 5 by default |

Run one copy only: limits on password guesses and commands are counted in memory.

## Release

Push a tag such as `v0.1.0`. CI tests it and publishes `ghcr.io/junegob/raid-planner:v0.1.0`. Then set that version in `apps/raid-planner` in the `k8s-gitops` repository.

## Moderation

Inside the app's pod:

```bash
node scripts/admin.js list
node scripts/admin.js delete-images <code>
node scripts/admin.js delete-group <code>
```

## License

The code is licensed under [AGPL-3.0](LICENSE). This does not cover the images in `src/lib/icons` or the game's names, which are © SQUARE ENIX and used here non-commercially. The font is Hanken Grotesk, licensed under the [SIL Open Font License](static/OFL.txt).

This is an unofficial fan project, not affiliated with or endorsed by Square Enix.
