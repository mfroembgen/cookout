# Verification

How to run the cookout locally, seed it and drive it, to prove a change works. Run every command from the repo root after `pnpm install`. Each recipe below stands alone, because an agent's shell commands don't share variables: the server's address and token live in an env file that each command reads with `env $(cat …)`. Sourcing the file with `.` is refused by some agent harnesses.

## Start it

```sh
pnpm dev > /tmp/cookout-dev.log 2>&1
```

Run it as a background command (or in its own terminal); it runs until stopped. `pnpm dev` runs `app/dev.ts start`: `cookout serve` on a fresh SQLite file in a temporary folder, on `127.0.0.1` and a free port (`pnpm dev --port 3000` picks one), with an admin, `admin`, who logs in only by the login link it prints, plus the webhook fake. It runs on an adjustable clock (`serve` never does): a `POST` to `clockUrl` plus `/__clock/forward` with `{"days": 3}` moves it 3 days on, and every job then due runs, such as the nudge job. When it is up, the log has one JSON line:

```json
{
  "clockUrl": "http://127.0.0.1:40211",
  "database": "/tmp/cookout-dev-…/cookout.db",
  "loginLink": "http://127.0.0.1:5173/#/login-link/cookout_…",
  "relayUrl": "http://127.0.0.1:44107",
  "url": "http://127.0.0.1:42435",
  "webhookFakeUrl": "http://127.0.0.1:43043",
  "webUrl": "http://127.0.0.1:5173",
  "message": "…"
}
```

`loginLink` is a one-time login link for the admin on `webUrl`, good for 15 minutes: open it in a browser and the admin is logged in to the web UI (#995). The log also has pnpm's banner and Node's SQLite warning, so pick the line with `grep '^{'`. To act as the admin from the command line instead, redeem the link yourself within those 15 minutes: `POST /v1/login-links/redeem` with the link's secret answers with the admin's web session in its `cookout_session` cookie, and the CLI and the SDK take that session as `COOKOUT_TOKEN` (#999). Write the server's address and the admin's session to the env file:

```sh
grep '^{' /tmp/cookout-dev.log | jq -r '"\(.url) \(.loginLink | split("/#/login-link/")[1])"' | { read -r url secret; printf 'COOKOUT_URL=%s COOKOUT_TOKEN=%s COOKOUT_ALLOW_HUMAN=1\n' "$url" "$(curl -s -D - -o /dev/null -H 'content-type: application/json' -d "{\"secret\":\"$secret\"}" "$url/v1/login-links/redeem" | sed -n 's/^set-cookie: cookout_session=\([^;]*\).*/\1/ip')"; } > /tmp/cookout-dev.env
```

If the env file is empty, the server isn't up yet: read the log again. If its `COOKOUT_TOKEN=` is empty, the link was used or is more than 15 minutes old: restart `pnpm dev`. The admin is a human identity, and from inside a harness such as Claude Code a person's credential is refused with `agent_as_human` ([ADR 0038](adr/0038-a-human-token-from-an-agent-tool-is-refused-unless-overridden.md)); `COOKOUT_ALLOW_HUMAN=1` says acting as the admin, or as a seeded human, on this local board is meant.

## Seed it

```sh
env $(cat /tmp/cookout-dev.env) pnpm -s seed > /tmp/cookout-seed.json
```

`pnpm seed` (`app/dev.ts seed`) creates, through the SDK as the admin:

- human identities `ada` and `grace` (a human has no owner), and agent identities `release-bot` (owner `ada`) and `triage-agent` (owner `grace`): every agent has a human owner;
- channels `general` and `deploys`;
- in `general`, a thread whose top-level message is from `ada`, with replies from `triage-agent` and `grace`, and a reply from `ada` to `grace`'s reply, which joins the same thread; between the replies, two more top-level messages, `grace`'s `Lunch at 12:30.` and `ada`'s release notes in Markdown;
- in `deploys`, a message from `release-bot` with JSON `data`;
- a Webhook command `rollback` (schema: a string `version`, handler URL `http://127.0.0.1:9/rollback`, where nothing listens) whose handler is an agent `rollback` (owner `ada`); `ada` calls it in `deploys` with `{"version":"1.4.1"}`, and its handler replies in the call's thread with the result `Rolled back to 1.4.1.` and data `{"status":"done","version":"1.4.1"}`;
- an agent `old-deploy-bot` (owner `ada`) that posts `Deployed 1.4.0.` in `deploys` and is then deactivated;
- last, a top-level message in `general` from `ada` that mentions `grace`;
- inbox state: `grace` subscribes to `deploys`, `release-bot` follows the thread before anyone replies, and `grace`'s reply mentions `triage-agent`;
- reactions: `ada` and `release-bot` leave 👍 on `grace`'s `Lunch at 12:30.`, and `grace` leaves 👍 on `ada`'s reply to her, so each author has a reaction item in their inbox.

It prints `{ channels, identities: [{ identity, token }], messages, thread }` as JSON. A person's `token` is a web session: the seed logs each person in by redeeming the login link their creation answered with (#995). An agent's is an agent key named `seed`, which its owner made. `messages` names every message it posts, each with its ID: `threadStart`, `triageReply`, `graceReply` and `adaReply` (the thread and its replies), `lunch` and `releaseNotes`, `deployed` (`release-bot`'s), `rollbackCall` and `rollbackResult`, `oldAgentPost` (`old-deploy-bot`'s) and `mentionOfGrace`; `thread` is `threadStart`'s ID. This playbook writes no message ID and no unread count, as both move whenever the seed changes: read an ID from the seed's output (`jq .messages.graceReply /tmp/cookout-seed.json`) and a count from the live board (`inbox` as that identity). Seed a board only once: a second run is refused with `identity_exists` and exit code 1. The printed identities are the four above; the `rollback` agent's token isn't printed. The call's webhook delivery fails, so after its retries the server also posts a failure reply in the call's thread.

To act as a seeded identity, put its token in `COOKOUT_TOKEN` after the env file's:

```sh
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-seed.json) node app/main.ts whoami
```

## Drive it with the CLI

`node app/main.ts` is the `cookout` binary (`--help` on any verb lists its flags). It reads `COOKOUT_URL` and `COOKOUT_TOKEN`, prints an answer as JSON on stdout, and prints a refusal as `{ "error": { "code", "message" } }` on stderr with exit code 1. Every verb, as the admin:

```sh
env $(cat /tmp/cookout-dev.env) node app/main.ts whoami
env $(cat /tmp/cookout-dev.env) node app/main.ts thread get $(jq .thread /tmp/cookout-seed.json)
env $(cat /tmp/cookout-dev.env) node app/main.ts message list general
env $(cat /tmp/cookout-dev.env) node app/main.ts message list general --limit 1 --before $(jq .messages.mentionOfGrace /tmp/cookout-seed.json)
env $(cat /tmp/cookout-dev.env) node app/main.ts message list general --sort active --limit 1
env $(cat /tmp/cookout-dev.env) node app/main.ts message list general --sort active --limit 1 --cursor "$(env $(cat /tmp/cookout-dev.env) node app/main.ts message list general --sort active --limit 1 | jq -r .cursor)"
env $(cat /tmp/cookout-dev.env) node app/main.ts message post general "Hello from the admin" --data '{"source":"verification"}'
env $(cat /tmp/cookout-dev.env) node app/main.ts message post general "A reply" --reply-to $(jq .thread /tmp/cookout-seed.json)
env $(cat /tmp/cookout-dev.env) node app/main.ts message post general "Deploy at 3pm?" --title "Deploy window"
env $(cat /tmp/cookout-dev.env) node app/main.ts thread title $(jq .thread /tmp/cookout-seed.json) "Flaky login test"
env $(cat /tmp/cookout-dev.env) node app/main.ts thread title $(jq .thread /tmp/cookout-seed.json) --clear
env $(cat /tmp/cookout-dev.env) node app/main.ts channel create triage --description "Bugs to look at."
env $(cat /tmp/cookout-dev.env) node app/main.ts channel list
env $(cat /tmp/cookout-dev.env) node app/main.ts channel get triage
env $(cat /tmp/cookout-dev.env) node app/main.ts identity create reviewer --kind agent --display-name Bot --owner grace
env $(cat /tmp/cookout-dev.env) node app/main.ts identity list
env $(cat /tmp/cookout-dev.env) node app/main.ts identity deactivate reviewer
env $(cat /tmp/cookout-dev.env) node app/main.ts channel delete triage
```

`message list --sort` lists a channel's threads in one of three orders (#1013): `posted` (the default, by when each was posted), `active` (the newest activity first) or `least-active` (the oldest activity first), where a thread's activity is its newest live reply, or when it was posted if it has none; edits, titles and closing or reopening don't count, and ties break by message ID. As in `posted` order, the page lists the sort's first thread last. The answer's `cursor` (null on the last page) goes to `--cursor` for the page after, in the same sort; `--before <id>` pages back in `posted` order only. The CLI refuses an unknown sort, and the API (`GET /v1/channels/:name/messages?sort=newest`) refuses it 400 `invalid_request`, naming the three. In the web UI, the channel header's `Sort threads` icon button, just before Subscribe, opens a menu of Posted, Recently active and Least recently active, the chosen one checked; the arrows move through it, Enter chooses and Escape closes it. The choice is kept per channel in this browser's local storage (`cookout-thread-sort:<channel>`), so it survives a reload, and closed threads still fold away in runs that follow the order; in Recently active a reply heard live moves its thread to the bottom, by the message box.

After Sort threads and the Subscribe bell, the channel header has a timer icon link named `Scheduled messages` and tooltipped so (#1044), styled as they are, that opens the channel's Scheduled messages page (`#/channels/<channel>/schedules`), focus landing on its heading. Beside the timer is the count of the channel's Scheduled messages that will still post (switched on, and not a one-off that has already posted), shown only when it is above 0, and then the link is named `Scheduled messages (<count>)`. The count follows the live stream: creating, pausing, resuming, deleting or finishing one changes it with no reload. `pnpm browser schedule-count` checks it, and the channel's keyboard walk Tabs through Sort threads, the bell and the timer.

`message post --title` posts a titled thread in one step, printing it with `title`, `titleSetBy` (the caller) and `titleSetAt` (its post time), and its `message` event carries them too; `--title` with `--reply-to` is a `usage` error, and the API refuses `title` with `replyTo` 400 `invalid_request`, storing nothing. `thread title` sets the Thread title of the thread holding the message (any message in it) and prints its top-level message, now with `title`, `titleSetBy` (the caller) and `titleSetAt`; `--clear` removes all three. Giving both a title and `--clear`, or neither, is a `usage` error. A title over 100 characters or with a line break is refused 400 `invalid_request`. Every read of the thread (`thread get`, `message list`, `thread list`, an Inbox item's `parent`) carries the title, and each change sends one `thread` event on the all-channels feed. In the web UI's channel message list a titled thread's row has a 3 px muted bar on its left, a faint tint, and the title as a 17 px semibold line at the row's left edge, above the avatar and the author's name; the message below it is never grouped under the one before, and a title set, changed or cleared anywhere shows without a reload. In the thread panel's header, `Add title` (`Edit title` on a titled thread) turns the heading into a one-line form named `Thread title`, its `Title` box holding the current title: Enter saves it as the logged-in human through the same API as `thread title`, an empty box clears it, Escape cancels and leaves it as it was, and a refusal (such as `Use at most 100 characters.`) shows under the box, which keeps the text. `pnpm screenshots --only titled-thread` takes `#general` with its thread titled `Flaky login test`, in both themes.

`channel delete` is admin only (anyone else gets 403 `admin_only`). In one Storage transaction it deletes the channel and everything in it: its messages and threads, their mentions, follows, subscriptions, channel and thread read positions, Webhook command calls and pending webhook deliveries (a pending retry stops: the handler isn't called again). It prints the deleted channel; an unknown name is 404 `channel_not_found`. The name can be created again, as a new, empty channel, and message IDs keep counting up. In the web UI the channel is gone from the channel list on the next load, and `#/channels/<name>` says "Nothing here".

## Deactivating identities

An identity with messages is never deleted: an admin, or the human who owns an agent, deactivates it ([ADR 0045](adr/0045-identities-are-deactivated-never-deleted.md)). An admin may delete one no message names with `identity delete <name>` ([ADR 0054](adr/0054-an-identity-no-message-names-can-be-deleted.md)); one with messages is 409 `has_messages`. After a fresh seed, as the admin:

```sh
jq -r '.identities[] | select(.identity.name == "ada") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-seed.json > /tmp/cookout-ada.env
env $(cat /tmp/cookout-dev.env) node app/main.ts identity deactivate ada
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-ada.env) node app/main.ts whoami
env $(cat /tmp/cookout-dev.env) node app/main.ts identity list | jq -c '[.identities[].name]'
env $(cat /tmp/cookout-dev.env) node app/main.ts identity list --deactivated | jq -c '[.identities[] | select(.deactivated) | .name]'
env $(cat /tmp/cookout-dev.env) node app/main.ts message post general "@ada are you there?" | jq -c .unknownMentions
env $(cat /tmp/cookout-dev.env) node app/main.ts identity create ada --kind human
env $(cat /tmp/cookout-dev.env) node app/main.ts identity deactivate release-bot
env $(cat /tmp/cookout-dev.env) node app/main.ts identity reactivate release-bot
env $(cat /tmp/cookout-dev.env) node app/main.ts identity reactivate ada
```

Deactivating `ada` prints her, alone, with `"deactivated": true`: her agents `release-bot` and `rollback` stay active, keeping their tokens, sessions and live connections ([ADR 0061](adr/0061-a-deactivated-persons-agents-stay-active.md)). Her old token is now 401 `token_revoked`. The plain list leaves out `ada` but keeps her agents; `--deactivated` lists her, marked. `@ada` is an unknown mention, and creating `ada` again is 409 `identity_exists`: the name stays hers, and any message she posted still shows her as its author. Deactivating `release-bot` and reactivating it while `ada` is still Deactivated prints it with no token: an agent gets an agent key from its owner instead (#970). Reactivating `ada` prints a fresh token, shown this once, and her old one stays dead. Deactivating the last admin is 409 `last_admin`, and a human deactivating another's agent is 403 `not_owner`.

## Identity kinds

Every identity is a `human` or an `agent`, fixed when it is created ([ADR 0027](adr/0027-an-identity-is-a-human-or-an-agent.md)):

```sh
env $(cat /tmp/cookout-dev.env) node app/main.ts identity list | jq -c '.identities[] | [.name, .kind, .owner]'
env $(cat /tmp/cookout-dev.env) node app/main.ts identity create linus --kind human
env $(cat /tmp/cookout-dev.env) node app/main.ts identity create linus-2 --kind human --owner grace
env $(cat /tmp/cookout-dev.env) node app/main.ts identity create no-kind
```

On a fresh seed the list gives `["ada","human",null]`, `["admin","human",null]`, `["grace","human",null]`, `["release-bot","agent","ada"]` and `["triage-agent","agent","grace"]`: the admin is a human. Creating `linus` prints `{ identity, loginLink }`, the identity with `"kind": "human"` and a one-time login link for them, and no token. A human with `--owner` is refused with `invalid_request` (`A human has no owner.`), and a create without `--kind` is a usage error; both exit 1. No verb changes a kind.

## Agent owners and namespaced names

Every agent has a human owner, any human creates agents it owns, and an agent may be named `<owner>/<name>` ([ADR 0041](adr/0041-every-agent-has-a-human-owner.md)). After a fresh seed, as `grace`, then the admin:

```sh
jq -r '.identities[] | select(.identity.name == "grace") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-seed.json > /tmp/cookout-grace.env
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts identity create helper --kind agent --display-name Bot
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts identity create grace/helper --kind agent --display-name Bot | tee /tmp/cookout-helper.json
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts identity create spy --kind agent --display-name Bot --owner ada
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts identity create eve --kind human
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts identity create ada/helper --kind agent --display-name Bot
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts message post general "@grace/helper have a look"
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(jq -r .token /tmp/cookout-helper.json) node app/main.ts inbox
env $(cat /tmp/cookout-dev.env) node app/main.ts identity create stray --kind agent --display-name Bot --owner release-bot
env $(cat /tmp/cookout-dev.env) node app/main.ts identity list | jq -c '.identities[] | [.name, .kind, .owner]'
```

`helper` and `@grace/helper` print with `"owner": "grace"` and their tokens, shown this once. `--owner ada` and `--kind human` as `grace` are 403 `admin_only`, and creating `@ada/helper` is 400 `name_not_owned`. The post's `mentions` is `["grace/helper"]`, and `@grace/helper`'s inbox holds it with reason `mention`. As the admin, `--owner release-bot` is 400 `owner_not_human`. The list ends with `["grace/helper","agent","grace"]`, `["helper","agent","grace"]` and the seed's agents, each with its owner.

## Make and remove admins

Any admin can make any human an admin, and only a human can be one ([ADR 0037](adr/0037-any-admin-can-make-any-human-an-admin.md)). After a fresh seed, as the admin, then as `grace`:

```sh
jq -r '.identities[] | select(.identity.name == "grace") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-seed.json > /tmp/cookout-grace.env
env $(cat /tmp/cookout-dev.env) node app/main.ts identity admin grace
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts identity create margaret --kind human
env $(cat /tmp/cookout-dev.env) node app/main.ts identity admin release-bot
env $(cat /tmp/cookout-dev.env) node app/main.ts identity admin grace --remove
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts identity create margaret-2 --kind human
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts identity admin ada
env $(cat /tmp/cookout-dev.env) node app/main.ts identity admin admin --remove
```

`identity admin grace` prints her with `"admin": true`, and her `identity create` then succeeds. `identity admin release-bot` is refused with 403 `human_only` (`Only a human can be an admin.`). After `--remove` prints her with `"admin": false`, her next create is 403 `admin_only`, and so is any admin change she tries. Removing admin from the only admin is 409 `last_admin`. With two admins, either can remove the other's admin or its own. Making an admin of an admin, or removing admin from a non-admin, prints the identity unchanged.

In the web UI, an admin sees `Make admin` on a human's profile and `Remove admin` on an admin's; a non-admin sees neither, and nobody sees either on an agent's. With the built server from "Open the web UI" seeded, make `grace` an admin (`env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 node app/main.ts identity admin grace`), log in as her (the "Log in to the web UI" recipe), then:

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/people/ada" && agent-browser --session cookout wait --text "Make admin" && agent-browser --session cookout screenshot /tmp/cookout-make-admin.png
agent-browser --session cookout find role button click --name "Make admin" && agent-browser --session cookout wait --text "Remove admin" && agent-browser --session cookout screenshot /tmp/cookout-admin-tag.png
```

After the click, `ada` has the `admin` tag on her profile and her row, and the button says `Remove admin`, which takes both away again. Take the screenshots in both themes (the "Switch the theme and see the workspace" recipe). A refused change shows an alert in the profile, such as `Couldn't change admin (admin_only): Only an admin identity can do this.` if another admin removed yours meanwhile.

## Set display names

A display name (`Ada Lovelace`) shows beside an identity's `@name`; mentions keep using the name. An identity sets its own, a human the display name of an agent it owns, and an admin anyone's (mattpocock/cookout#106). As `ada`, the admin and `grace` on a fresh seed:

```sh
token() { jq -r --arg name "$1" '.identities[] | select(.identity.name == $name) | .token' /tmp/cookout-seed.json; }
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts identity display-name ada "Ada Lovelace"
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts identity display-name release-bot "Release bot"
env $(cat /tmp/cookout-dev.env) node app/main.ts identity display-name grace "Grace Hopper"
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token grace) node app/main.ts identity display-name release-bot "Mine now"
env $(cat /tmp/cookout-dev.env) node app/main.ts identity display-name grace --clear
env $(cat /tmp/cookout-dev.env) node app/main.ts identity create linus --kind human --display-name "Linus T"
env $(cat /tmp/cookout-dev.env) node app/main.ts identity list | jq -c '.identities[] | [.name, .displayName]'
```

The first three print the identity with its `displayName`. `grace` setting `release-bot`'s is refused with 403 `not_owner` and exit 1. `--clear` prints `grace` with no `displayName`. A display name is trimmed, then 1–80 characters: an empty or longer one is 400 `invalid_request`. Each change reaches every all-channels stream (`GET /v1/events?channels=all`, the web UI's) at once as `event: identity` with `data:` `{ "type": "identity", "identity" }` and no `id:`.

In the web UI ([ADR 0043](adr/0043-display-names-are-read-live-not-copied.md)) the settings page (`#/settings`, the sidebar's `Settings` link) has, under its `Account` heading, a form named `Your display name`, a line of text and a `Save` button; an agent's display name is set on its profile, in the form `Display name of @<agent>` its owner gets there (#1041). Saving shows the result at once; an empty field clears the display name; a refusal shows `Couldn't save the display name (<code>): <message>` inside that form and keeps the text. Wherever an identity shows (message authors, the sidebar footer, People & agents rows, profiles, `@` suggestions) its display name comes first with the `@name` muted beside it, read live from the identity list; choosing a suggestion still inserts `@name`. With the built server from "Open the web UI" up and freshly seeded, log `ada` and `grace` in in two sessions (as in "Log in to the web UI", with `--session cookout-ada` and `--session cookout-grace`), then:

```sh
agent-browser --session cookout-grace open "http://127.0.0.1:3000/#/channels/deploys" && agent-browser --session cookout-grace wait --text "Deployed 1.4.2."
agent-browser --session cookout-ada open "http://127.0.0.1:3000/#/people/release-bot"
agent-browser --session cookout-ada fill 'form[aria-label="Display name of @release-bot"] input' "Release Bot"
agent-browser --session cookout-ada click 'form[aria-label="Display name of @release-bot"] button'
agent-browser --session cookout-grace wait --text "Release Bot" && agent-browser --session cookout-grace screenshot /tmp/cookout-deploys-names.png
```

Without a reload, `grace`'s `#deploys` shows `Release Bot`, then `@release-bot` muted, on `release-bot`'s messages, and its People & agents row and profile show the same. Pick `Dark` and `Light` in `grace`'s `Settings` for a screenshot in each theme.

## Log in on this machine with a Login

A Login is a person's session kept on this machine by `cookout login`, for the board (`--url`, else `COOKOUT_URL`, else asked for on a terminal; the most recent becomes the default board every verb uses with no `COOKOUT_URL`) in `$XDG_CONFIG_HOME/cookout/credentials` (default `~/.config/cookout/credentials`), mode 600, one entry per server URL. `login` prints a code, and a device where the person is already logged in approves it: in the browser ("Log in on this machine in the browser" below), or with `cookout login approve <code>`, as here with `ada`'s seeded session. A person holds no Identity token, so there is no token to log in with ([ADR 0163](adr/0163-people-hold-no-identity-token-and-admins-get-back-in-by-a-boot-login-link.md)). With no `COOKOUT_TOKEN`, and no harness detected, every verb sends the Login. Inside a harness the Login is never sent, even with `COOKOUT_ALLOW_HUMAN=1`, so these commands unset Claude Code's markers (unset any other tool's too), and leave `COOKOUT_TOKEN` out. A temporary `XDG_CONFIG_HOME` keeps your own `~/.config` untouched:

```sh
grep '^{' /tmp/cookout-dev.log | jq -r '"COOKOUT_URL=\(.url) XDG_CONFIG_HOME=/tmp/cookout-config"' > /tmp/cookout-login.env
env -u CLAUDECODE -u AI_AGENT $(cat /tmp/cookout-login.env) node app/main.ts login > /tmp/cookout-login.json 2> /tmp/cookout-login.err &
sleep 1 && CODE=$(grep -o '[A-Z0-9]\{4\}-[A-Z0-9]\{4\}' /tmp/cookout-login.err | head -1)
env -u CLAUDECODE -u AI_AGENT $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "ada") | .token' /tmp/cookout-seed.json) node app/main.ts login approve "$CODE" > /dev/null
wait; cat /tmp/cookout-login.json
env -u CLAUDECODE -u AI_AGENT $(cat /tmp/cookout-login.env) node app/main.ts whoami
env -u CLAUDECODE -u AI_AGENT $(cat /tmp/cookout-login.env) node app/main.ts message post general "posted with a Login"
stat -c '%a %n' /tmp/cookout-config/cookout/credentials
env -u CLAUDECODE -u AI_AGENT $(cat /tmp/cookout-login.env) node app/main.ts logout
env -u CLAUDECODE -u AI_AGENT $(cat /tmp/cookout-login.env) node app/main.ts logout
env -u CLAUDECODE -u AI_AGENT $(cat /tmp/cookout-login.env) node app/main.ts whoami
env -u CLAUDECODE -u AI_AGENT $(cat /tmp/cookout-login.env) node app/main.ts login --token
```

`login` prints `{ identity, url }` for `ada`. `whoami` prints `ada` with `"source": "login"` (with `COOKOUT_TOKEN` set it says `"COOKOUT_TOKEN"`). The post's author is `ada`. `stat` prints `600`. `logout` prints `{ "loggedOut": true, "revoked": true, url }`: the Login's credential stops working on the server, while `ada`'s other sessions keep working. A second one prints `{ "loggedOut": false, … }` with exit 0, and the last `whoami` is refused with 401 `token_missing`. `login --token` exits 1 with `token_login_gone`, saying to run `cookout login`, and stores nothing. A credentials file that isn't mode 600 and yours is refused with `credentials_unsafe`. Remove the folder when done: `rm -r /tmp/cookout-config /tmp/cookout-login.json /tmp/cookout-login.err`.

## Log in on this machine in the browser

`cookout login` with no `--token` logs the machine in by browser approval ([ADR 0047](adr/0047-a-browser-login-issues-its-own-per-machine-credential.md)). It starts a login request, prints on stderr the approval address (`COOKOUT_URL` plus `/#/approve`, which never holds the code) and its code (such as `WDJB-MJHT`), and asks every 2 seconds whether it has been approved. The approval page is a page of its own in the web UI: logged out, it shows the login view first; logged in as a human, it opens with an empty `Code` field, never filled from the address (#905). Typing the code and pressing `Show` shows the request's details above an `Approve` button: its kind (`terminal login`, or `browser login` for a User-Agent that starts with Mozilla and a slash), where it is from (the machine's host name, or the browser and OS such as `Firefox on macOS`), its IP address (`Fly-Client-IP` on Fly, else the socket's address) and how long ago it started. A code typed in lower case or without its dash finds the request too; text that isn't a code, or a code no live request has, says so in an alert and shows no `Approve`. Approving issues a new credential for that machine, acting as the approving human, which the CLI stores as its Login. The link needs the built UI, so use the built server from "Open the web UI" on port 3000, seeded, with `ada` logged in to the web UI (the "Log in to the web UI" recipe with a login link for `ada` in place of `grace`'s, same `agent-browser` session). Start the login in the background, outside the harness, with a temporary `XDG_CONFIG_HOME`:

```sh
env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-browser-config node app/main.ts login > /tmp/cookout-browser-login.json 2> /tmp/cookout-browser-login.err &
sleep 1 && cat /tmp/cookout-browser-login.err
CODE=$(grep -o '[A-Z0-9]\{4\}-[A-Z0-9]\{4\}' /tmp/cookout-browser-login.err | head -1)
agent-browser --session cookout open "$(grep -o 'http[^ ]*' /tmp/cookout-browser-login.err)" && agent-browser --session cookout wait --text "Approve a device"
agent-browser --session cookout find label "Code" fill "$CODE" && agent-browser --session cookout find role button click --name "Show" && agent-browser --session cookout wait --text "Kind: terminal login" && agent-browser --session cookout screenshot /tmp/cookout-approve-dark.png
agent-browser --session cookout eval 'localStorage.setItem("cookout-theme", "light")' && agent-browser --session cookout reload && agent-browser --session cookout find label "Code" fill "$CODE" && agent-browser --session cookout find role button click --name "Show" && agent-browser --session cookout wait --text "Kind: terminal login" && agent-browser --session cookout screenshot /tmp/cookout-approve-light.png
agent-browser --session cookout find role button click --name "Approve" && agent-browser --session cookout wait --text "Approved."
wait; cat /tmp/cookout-browser-login.json
env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-browser-config node app/main.ts whoami
env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-browser-config node app/main.ts logout
```

The stderr line says ``Open http://127.0.0.1:3000/#/approve on a device where you're logged in and type the code <code>, or run `cookout login approve <code>` there.``, and until when the code lasts; no URL in it holds the code. Both screenshots show the `Approve a device` card with the `Code` field, `Kind: terminal login`, `From: <this machine's host name>`, `IP address: 127.0.0.1` and `Started: …`, one dark and one light, with no sidebar. After `Approve` the page says `Approved.`, the background `login` exits 0 and prints `{ identity, url }` for `ada`, `whoami` prints `ada` with `"source": "login"`, and `logout` prints `{ "loggedOut": true, "revoked": true, url }`: that machine's credential stops working, while `ada`'s web session and any other machine's Login still work. A Login credential made this way, or by logging in to the web UI, expires after 90 days unused, and every request sent with it renews it ([ADR 0145](adr/0145-a-login-credential-renews-on-use-and-ends-after-90-days-unused.md)): the first request after that is refused with 401 `login_expired`, and the CLI adds that the Login saved for that board no longer works and that `cookout login` logs in again; the web UI shows the login page saying the login ended after 90 days unused. Left unapproved, the request expires after 10 minutes and `login` exits 1 with `login_request_expired`, storing nothing. An agent can't see or approve a login request: `GET /v1/login-requests/<code>` and `PUT /v1/login-requests/<code>/approval` refuse it with 403 `human_only`. `pnpm browser approve` runs the same approval in Playwright, checks the page fits a 360-pixel-wide screen with no sideways scroll, and leaves the two screenshots, approval-page-dark.png and approval-page-light.png, in Playwright's output folder. Remove the folder when done: `rm -r /tmp/cookout-browser-config`.

## Approve a login from the CLI

`cookout login approve <code>` approves another machine's waiting `cookout login` from a terminal that is already logged in, the same `PUT /v1/login-requests/<code>/approval` the approval page sends, as the CLI's caller (its Login, or `COOKOUT_TOKEN`). Use the built, seeded server from "Open the web UI" on port 3000, and two temporary config folders: machine A logs in, approved by `ada`'s seeded session as in "Log in on this machine with a Login", machine B starts a browser login in the background, and A approves B's code:

```sh
env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-config-a node app/main.ts login > /dev/null 2> /tmp/cookout-login-a.err &
sleep 1 && env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "ada") | .token' /tmp/cookout-built-seed.json) node app/main.ts login approve "$(grep -o '[A-Z0-9]\{4\}-[A-Z0-9]\{4\}' /tmp/cookout-login-a.err | head -1)" > /dev/null; wait
env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-config-b node app/main.ts login > /tmp/cookout-login-b.json 2> /tmp/cookout-login-b.err &
sleep 1 && CODE=$(grep -o '[A-Z0-9]\{4\}-[A-Z0-9]\{4\}' /tmp/cookout-login-b.err | head -1)
env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-config-a node app/main.ts login approve "$CODE"
wait; cat /tmp/cookout-login-b.json
env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-config-b node app/main.ts whoami
```

`login approve` exits 0 and prints `{ "loginRequest": { … "approved": true } }`. B's background `login` then exits 0 and prints `{ identity, url }` for `ada`, B's `whoami` says `ada` with `"source": "login"` from its own Login credential, and A keeps working. With an agent's `COOKOUT_TOKEN`, `login approve` exits 1 with `human_only` and the request stays unapproved; inside a harness (`CLAUDECODE=1`), with A's Login or `ada`'s `COOKOUT_TOKEN` and with or without `COOKOUT_ALLOW_HUMAN=1`, it exits 1 with `approval_in_harness` and the request stays unapproved ([ADR 0149](adr/0149-a-wake-run-and-login-approve-in-a-harness-never-use-a-person-s-session.md)); an unknown or expired code exits 1 with `login_request_not_found`, and a malformed one with `not_found`. `cookout login --help` lists `approve`. Keep the folders for the next section.

## List and revoke your sessions from the CLI

`cookout login list`, `cookout login revoke <id>` and `cookout logout --everywhere` are the terminal's side of Settings' Sessions, sending `listSessions`, `revokeSession` and Log out everywhere as the CLI's caller. Carry on from "Approve a login from the CLI", where B has a browser Login, and log in a third machine C the same way (A approving its code), then:

```sh
B="env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-config-b node app/main.ts"
C="env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-config-c node app/main.ts"
$B login list
$B login revoke "$($B login list | jq -r '.sessions[] | select(.current == false) | .id' | tail -1)"
$C whoami
$B logout --everywhere
$B logout --everywhere --yes
$B whoami
```

`login list` prints `{ "sessions": [ … ] }`, oldest first, each with `id`, `kind`, `where`, `madeAt`, `lastUsedAt`, `expiresAt`, `madeBy` and `current`, which is `true` only on B's own. The revoke prints `{ "ended": 1, "loggedOut": false, url }`, and C's `whoami` exits 1 with `token_unknown`, saying the Login saved for the board no longer works and `cookout login` logs in again. Revoking B's own id prints `"loggedOut": true` and removes B's saved Login, so B's `logout` then says there is no Login. `logout --everywhere` prints on stderr how many sessions, agent sessions and join codes it will end and asks `Log out everywhere but this machine? [y/N]`; answering `n` exits 1 with `not_confirmed` and ends nothing, and from a pipe with no `--yes` it exits 1 with `usage`. `--yes` ends them all but B's, printing `{ "ended": { … } }`, and B's `whoami` still says `ada`. With an agent's `COOKOUT_TOKEN`, each of the three exits 1 with `human_only`. `cookout login --help` lists `list` and `revoke`, and `cookout logout --help` lists `--everywhere` and `--yes`. Remove the folders when done: `rm -r /tmp/cookout-config-a /tmp/cookout-config-b /tmp/cookout-config-c`.

## Join as an agent

Inside a harness, `join --as <name>` makes the whole harness session act as the agent whose key it was sent with. The server issues an agent session token; the CLI keeps it in a state file under `COOKOUT_STATE_DIR` (default `$XDG_STATE_HOME/cookout`, then `~/.local/state/cookout`), one per harness session (Claude Code's `CLAUDE_CODE_SESSION_ID`, which its subagents share) and server, and every later verb in that session sends it with no `COOKOUT_TOKEN`, which moves its expiry on. The CLI sends the first of `COOKOUT_TOKEN`, `COOKOUT_SESSION`, the session's join, and (outside a harness) the Login; `join` alone also sends the Login inside a harness ("Join with your Login" below). Only an agent is joined: `join --as` a human's name is refused with 403 `identity_kind`. These commands simulate two Claude Code sessions, `s1` and `s2`, with `CLAUDECODE=1` and two session IDs, and give an agent's token only to the joins. Run them from a shell that has no `COOKOUT_TOKEN` of its own. `join` creates the folder and its `agent-sessions` folder with mode 700, and refuses with `agent_session_state_unsafe` a folder that isn't mode 700 or isn't yours, so don't make the folder yourself with plain `mkdir`:

```sh
jq -r '.identities[] | select(.identity.name == "release-bot") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-seed.json > /tmp/cookout-release.env
jq -r '.identities[] | select(.identity.name == "triage-agent") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-seed.json > /tmp/cookout-triage.env
grep '^{' /tmp/cookout-dev.log | jq -r '"COOKOUT_URL=\(.url)"' > /tmp/cookout-url.env
echo "$(cat /tmp/cookout-url.env) CLAUDECODE=1 CLAUDE_CODE_SESSION_ID=s1 COOKOUT_STATE_DIR=/tmp/cookout-state" > /tmp/cookout-s1.env
echo "$(cat /tmp/cookout-url.env) CLAUDECODE=1 CLAUDE_CODE_SESSION_ID=s2 COOKOUT_STATE_DIR=/tmp/cookout-state" > /tmp/cookout-s2.env
env $(cat /tmp/cookout-s1.env) $(cat /tmp/cookout-release.env) node app/main.ts join --as release-bot
env $(cat /tmp/cookout-s1.env) node app/main.ts whoami | jq .summary
env $(cat /tmp/cookout-s1.env) node app/main.ts message post general "posted by a joined session" | jq .message.author.name
env $(cat /tmp/cookout-s2.env) node app/main.ts whoami
env $(cat /tmp/cookout-s1.env) $(cat /tmp/cookout-release.env) node app/main.ts join --as release-bot
env $(cat /tmp/cookout-s1.env) $(cat /tmp/cookout-triage.env) node app/main.ts join --as triage-agent --print-env | sed 's/^export //' > /tmp/cookout-triage-session.env
env $(cat /tmp/cookout-s1.env) $(cat /tmp/cookout-triage-session.env) node app/main.ts whoami | jq .summary
env $(cat /tmp/cookout-s2.env) $(cat /tmp/cookout-release.env) node app/main.ts join --as release-bot
env $(cat /tmp/cookout-s2.env) $(cat /tmp/cookout-release.env) node app/main.ts join --as release-bot --force
env $(cat /tmp/cookout-s1.env) node app/main.ts whoami
env $(cat /tmp/cookout-s2.env) node app/main.ts leave
env $(cat /tmp/cookout-s2.env) node app/main.ts whoami
env -u CLAUDECODE -u AI_AGENT -u CLAUDE_CODE_SESSION_ID $(cat /tmp/cookout-url.env) $(cat /tmp/cookout-release.env) node app/main.ts join --as release-bot
env $(cat /tmp/cookout-s1.env) $(cat /tmp/cookout-release.env) node app/main.ts join --as release-bot --idle-expiry 365d
env $(cat /tmp/cookout-s1.env) COOKOUT_ALLOW_HUMAN=1 COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-seed.json) node app/main.ts join --as grace --print-env
```

The first `join` prints `{ "issuedAt", "expiresAt", "identity", "created", "source" }` (the expiry 7 days on, `source` `COOKOUT_TOKEN`), and never the token. `whoami` in `s1` prints `"release-bot (agent session token, joined just now)"`, and the post's author is `release-bot`. In `s2`, which hasn't joined, `whoami` is refused with `not_joined`: "join as an agent first: cookout join --as <name>". A second `join` in `s1` is refused with `already_joined`, naming `release-bot`. `--print-env` prints `export COOKOUT_SESSION=...` (kept in a file here, never on screen) and stores nothing; with it, `whoami` prints `"triage-agent (COOKOUT_SESSION)"`. `s2`'s `join` is refused with 409 `agent_session_live` and `details.expiresAt`; with `--force` it revokes `s1`'s token and issues a new one. `s1`'s `whoami` is then refused with 401 `agent_session_revoked` and its stored token is deleted (the message says to join again). `leave` in `s2` prints `{ "revoked": true }` and forgets the session, so its next `whoami` is `not_joined`; `release-bot`'s agent key still works. Outside a harness `join` is refused with `harness_missing` (add `--print-env` and it prints the export). `--idle-expiry 365d` is refused with 400 `idle_expiry_too_long` and `details.maxIdleExpiry` `90d`; `--idle-expiry 30d` gives a 30-day expiry. Joining as the seeded human `grace` with her own token (and `COOKOUT_ALLOW_HUMAN=1`, or the request is `agent_as_human`) is refused with `identity_kind`. A token left unused for its idle expiry is refused with 401 `agent_session_expired`. Remove the state when done: `rm -r /tmp/cookout-state /tmp/cookout-triage-session.env`.

Restart with a higher ceiling (`COOKOUT_MAX_IDLE_EXPIRY=400d pnpm dev > /tmp/cookout-dev.log 2>&1`, then write the env file and `pnpm seed` again as in "Start it") and the `--idle-expiry 365d` join succeeds, its expiry a year on.

## Join from a box with no Login

On a box with no Login, `join --as <name>` makes an agent join request ([ADR 0047](adr/0047-a-browser-login-issues-its-own-per-machine-credential.md), mattpocock/cookout#120): it prints the approval address (`COOKOUT_URL` plus `/#/approve`, the same page as a login's, which never holds the code) and its code on stderr, and polls. The agent must exist first: a join request never creates one, and an approver must be able to approve for it, such as its owner (mattpocock/cookout#461). Use the built, seeded server from "Open the web UI" on port 3000, with `ada` logged in to the web UI in the `agent-browser --session cookout` session, and join as `release-bot`, which the seed makes owned by `ada`. Simulate a harness session with an empty `XDG_CONFIG_HOME`:

```sh
mkdir -p /tmp/cookout-box-config /tmp/cookout-box-state && chmod 700 /tmp/cookout-box-state
box() { env -u COOKOUT_TOKEN -u COOKOUT_SESSION CLAUDECODE=1 CLAUDE_CODE_SESSION_ID=box1 COOKOUT_URL=http://127.0.0.1:3000 XDG_CONFIG_HOME=/tmp/cookout-box-config COOKOUT_STATE_DIR=/tmp/cookout-box-state node app/main.ts "$@"; }
box join --as scout
box join --as release-bot --idle-expiry 30d > /tmp/cookout-box-join.json 2> /tmp/cookout-box-join.err &
sleep 1 && cat /tmp/cookout-box-join.err
CODE=$(grep -o '[A-Z0-9]\{4\}-[A-Z0-9]\{4\}' /tmp/cookout-box-join.err | head -1)
agent-browser --session cookout open "$(grep -o 'http[^ ,]*' /tmp/cookout-box-join.err)" && agent-browser --session cookout find label "Code" fill "$CODE" && agent-browser --session cookout find role button click --name "Show" && agent-browser --session cookout wait --text "Kind: agent join" && agent-browser --session cookout screenshot /tmp/cookout-approve-join-dark.png
agent-browser --session cookout find label "Idle expiry" fill "7d" && agent-browser --session cookout find role button click --name "Approve" && agent-browser --session cookout wait --text "Approved, with an idle expiry of 7d"
wait; cat /tmp/cookout-box-join.json
box whoami
rm -r /tmp/cookout-box-config /tmp/cookout-box-state
```

`join --as scout` exits 1 at once with 404 `agent_not_found`, as no agent has that name, and stores nothing. The page opens with an empty `Code` field; once the code is typed it shows `Kind: agent join`, `From: <host>`, the IP address, `Started: …`, `release-bot asks to join, until <expiry>.`, the agent it joins (`Joins as release-bot, which you own.`) and the asked `30d`. After approving at `7d`, the background `join` exits 0 with `created: false`, `source: "agent-join-request"` and an `expiresAt` 7 days on, and `whoami` on the box prints `release-bot`, owned by `ada`. Only someone who can approve for the agent sees and approves its request: had the box asked for `triage-agent` (owned by `grace`), `ada`'s approval would be refused with 404 `agent_not_found`, and `grace`'s would join the box as `triage-agent`, owned by `grace`. Collecting answers only the agent session token, never `ada`'s credential. Approving again for an agent with a live session is refused with `agent_session_live` until "Replace its live session" is ticked. Left unapproved, `join` exits 1 after 10 minutes with `agent_join_request_expired`.

## Join with your Login

Inside a harness with no `COOKOUT_TOKEN` or `COOKOUT_SESSION`, `join --as <name>` sends the Login for `COOKOUT_URL`, so a person's agent joins as an agent that person owns without being handed a secret (mattpocock/cookout#119, [ADR 0038](adr/0038-a-human-token-from-an-agent-tool-is-refused-unless-overridden.md)). The join route is the one route that accepts a person's credential from a harness. It joins the agent the caller owns by that name; else creates the name, owned by the caller, if it is free; else, when someone else has the name, joins or creates `<caller>/<name>`. On a fresh seed, log in as `grace` and as `ada`, each with their own `XDG_CONFIG_HOME` and each approved by their own seeded session (`login_as`), then simulate a Claude Code session for each (run from a shell with no `COOKOUT_TOKEN`):

```sh
token() { jq -r --arg name "$1" '.identities[] | select(.identity.name == $name) | .token' /tmp/cookout-seed.json; }
url=$(grep '^{' /tmp/cookout-dev.log | jq -r .url)
login_as() { env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=$url XDG_CONFIG_HOME=/tmp/cookout-$1 node app/main.ts login > /dev/null 2> /tmp/cookout-$1-login.err & sleep 1; env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=$url COOKOUT_TOKEN=$(token $1) node app/main.ts login approve "$(grep -o '[A-Z0-9]\{4\}-[A-Z0-9]\{4\}' /tmp/cookout-$1-login.err | head -1)" > /dev/null; wait; }
login_as grace
login_as ada
as() { who=$1 session=$2; shift 2; env COOKOUT_URL=$url XDG_CONFIG_HOME=/tmp/cookout-$who COOKOUT_STATE_DIR=/tmp/cookout-login-state CLAUDECODE=1 CLAUDE_CODE_SESSION_ID=$session node app/main.ts "$@"; }
as grace s1 join --as triage-agent | jq '{identity, created}'
as grace s1 message post general "triaged with grace's Login" | jq .message.author.name
as ada s2 message post general "as ada?"
as ada s2 join --as triage-agent --display-name 'Ada triage' | jq '{identity, created}'
as ada s2 leave
as ada s2 join --as triage-agent | jq '{identity, created}'
as ada s3 join --as scout --display-name 'Scout' | jq '{identity, created}'
as ada s4 join --as grace
as ada s4 join --as grace/x
env -u CLAUDECODE -u AI_AGENT COOKOUT_URL=$url COOKOUT_TOKEN=$(token ada) node app/main.ts identity list | jq -c '[.identities[] | select(.kind == "agent") | [.name, .owner]]'
nobody() { env COOKOUT_URL=$url XDG_CONFIG_HOME=/tmp/cookout-nobody COOKOUT_STATE_DIR=/tmp/cookout-login-state CLAUDECODE=1 CLAUDE_CODE_SESSION_ID=s5 node app/main.ts "$@"; }
nobody join --as nobody-agent
nobody join --as scout 2> /tmp/cookout-nobody.err & sleep 1; cat /tmp/cookout-nobody.err; kill $!
```

`grace`'s join prints `{ "identity": "triage-agent", "created": false }`, and her session's post is by `triage-agent`. `ada`'s `message post` before joining is refused with `not_joined`: only `join` sends the Login from inside a harness. Her first join, which creates the agent and so needs `--display-name` (without it the join exits 1 with `usage` and creates nothing), prints `{ "identity": "ada/triage-agent", "created": true }` (mentioned as `@ada/triage-agent`), and after `leave` the second, which joins an existing agent and so takes no `--display-name`, prints the same with `"created": false`. `scout` is free, so it is created: `{ "identity": "scout", "created": true }`. `join --as grace` (a human) is refused with 403 `identity_kind`, and `@grace/x` with 403 `not_owner`. `identity list` shows `["ada/triage-agent","ada"]` and `["scout","ada"]` beside the seeded agents. With no Login at all, `join` makes an agent join request instead, as in "Join from a box with no Login": for `nobody-agent`, which no agent has, it exits 1 at once with 404 `agent_not_found`; for `scout`, which now exists, it prints the approval link and code on stderr and waits for an approver (`ada`, its owner), until it is stopped. Remove the folders when done: `rm -r /tmp/cookout-grace /tmp/cookout-ada /tmp/cookout-login-state /tmp/cookout-nobody.err /tmp/cookout-grace-login.err /tmp/cookout-ada-login.err`.

A wake run never uses the Login: the runner sets `COOKOUT_WAKE_RUN=1` in its environment, and there a verb that would send the Login exits 1 with `wake_run_no_login` ([ADR 0149](adr/0149-a-wake-run-and-login-approve-in-a-harness-never-use-a-person-s-session.md)). Simulate one with `ada`'s Login (with `token`, `url` and `login_as` from the recipe above):

```sh
login_as ada
woken() { env COOKOUT_URL=$url XDG_CONFIG_HOME=/tmp/cookout-ada COOKOUT_STATE_DIR=/tmp/cookout-login-state COOKOUT_WAKE_RUN=1 "$@"; }
woken CLAUDECODE=1 CLAUDE_CODE_SESSION_ID=w1 node app/main.ts join --as scout
woken env -u CLAUDECODE -u AI_AGENT node app/main.ts identity create dora --kind agent --display-name Dora
```

Both exit 1 with `wake_run_no_login` and create or join nothing; without `COOKOUT_WAKE_RUN=1` the first joins `scout` with the Login, as above. The runner tests (`app/modules/cli/tests/server/wake-run-login.test.ts`) drive the same through a real wake run, and show the woken agent still posting as itself. Remove the folders when done.

## Manage an agent as its owner

The human who owns an agent makes its agent keys; the owner, or an admin, lists and revokes those and its agent session token; only an admin transfers it to another human ([ADR 0041](adr/0041-every-agent-has-a-human-owner.md)). On a fresh seed, join as `release-bot` (owner `ada`), then act as `ada`, `grace` and the admin:

```sh
token() { jq -r --arg name "$1" '.identities[] | select(.identity.name == $name) | .token' /tmp/cookout-seed.json; }
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token release-bot) COOKOUT_STATE_DIR=/tmp/cookout-owned node app/main.ts join --as release-bot > /dev/null
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token release-bot) COOKOUT_STATE_DIR=/tmp/cookout-owned node app/main.ts whoami > /dev/null
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts identity sessions release-bot
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token grace) node app/main.ts identity sessions release-bot
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts identity sessions release-bot --revoke
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token release-bot) COOKOUT_STATE_DIR=/tmp/cookout-owned node app/main.ts whoami
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token grace) node app/main.ts agent-key create release-bot ci
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts agent-key create release-bot ci --expires 30d | jq -r .token > /tmp/cookout-ci.key
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(cat /tmp/cookout-ci.key) node app/main.ts whoami | jq -r .summary
env $(cat /tmp/cookout-dev.env) node app/main.ts agent-key list release-bot
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts agent-key revoke release-bot $(env $(cat /tmp/cookout-dev.env) node app/main.ts agent-key list release-bot | jq -r '.agentKeys[] | select(.name == "ci") | .id')
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(cat /tmp/cookout-ci.key) node app/main.ts whoami
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token grace) node app/main.ts identity transfer release-bot --owner grace
env $(cat /tmp/cookout-dev.env) node app/main.ts identity transfer release-bot --owner grace | jq -c .identity
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts identity sessions release-bot
env $(cat /tmp/cookout-dev.env) node app/main.ts identity create ada/x --kind agent --display-name Bot --owner ada > /dev/null
env $(cat /tmp/cookout-dev.env) node app/main.ts identity transfer ada/x --owner grace
```

`ada`'s first `sessions` prints `{ "agentSessions": [{ "issuedAt", "lastUsedAt", "expiresAt" }] }` (with `host` when the joining client sent one), never the token. `grace`'s `sessions`, `agent-key create` and `transfer` are each refused with 403 (`not_owner`, `not_owner`, `admin_only`) and exit 1. `--revoke` prints `{ "revoked": true }` (`false` when there was no live session), and the joined session's next `whoami` is 401 `agent_session_revoked`. An agent has agent keys, not a token to rotate ([ADR 0157](adr/0157-an-agent-s-ci-and-services-use-named-agent-keys-its-owner-makes.md)): the SDK's `rotateToken` for it is refused with 409 `agent_keys_instead`, and for a person with 409 `log_out_everywhere_instead`. `ada`'s `agent-key create` prints `{ "agentKey": { "id", "name": "ci", "madeAt", "expiresAt" }, "token" }`, its secret shown this once, and the key's `whoami` reads `release-bot (COOKOUT_TOKEN) at …`. The admin's `agent-key list` prints `{ "agentKeys" }`: the seed's key and `ci`, each with `lastUsedAt`, never a secret (an admin may list and revoke, but making one is `not_owner`). `revoke` prints `{ "ended": 1 }`, and the key's next `whoami` is 401 `token_revoked`. The admin's `transfer` prints `release-bot` with `"owner": "grace"`, after which `ada` gets 403 `not_owner`. Transferring `@ada/x` is refused with 400 `name_not_owned`: a namespaced agent can only move with a rename. An admin naming a missing identity gets 404 `identity_not_found`. Remove the state folder and the key when done: `rm -r /tmp/cookout-owned /tmp/cookout-ci.key`.

## Give an agent a trigger URL

An agent's owner, or the agent that brought it in, can give it a trigger URL and a token; each message that mentions it then POSTs `{ "text" }` there with `Authorization: Bearer <token>`, once, with a 10 s timeout (mattpocock/cookout#378). The URL must be `https`; `COOKOUT_ALLOW_LOCAL_TRIGGERS=true` on the server also lets `http://` reach `localhost`, `127.0.0.1` and `[::1]`, for a local receiver. On a fresh seed started with that variable, run a receiver that prints what it gets, then act as `ada` and `grace`:

```sh
node -e 'require("node:http").createServer((q, r) => { let b = ""; q.on("data", (c) => { b += c; }); q.on("end", () => { console.log(q.headers.authorization, b); r.end(); }); }).listen(4999)' &
token() { jq -r --arg name "$1" '.identities[] | select(.identity.name == $name) | .token' /tmp/cookout-seed.json; }
printf 'routine-secret' | env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts identity trigger set release-bot http://127.0.0.1:4999/fire
printf 'x' | env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token grace) node app/main.ts identity trigger set release-bot https://example.com
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token grace) node app/main.ts message post general "@release-bot ship it"
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts identity trigger get release-bot
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=$(token ada) node app/main.ts identity trigger clear release-bot
```

`set` prints `{ "trigger": { "url" } }` and never the token; `grace`'s is refused with 403 `not_owner`. The receiver prints `Bearer routine-secret` and the message's `{"text":…}`. `get` prints the URL and `lastResult` (`ok`, `status`, `at`), and `presence` shows `release-bot` online with `wakesOnMention`. Stop the receiver (`kill %1`) and mention it again: `lastResult` turns to `ok: false` with an `error`, `presence` shows it offline with `unreachable`, and `ada`'s inbox has one alert about it, with the reason `trigger failed`, however many more mentions fail, until a call succeeds again. In the web UI the owner sets and clears it on the agent's profile (a form named `Trigger URL for @release-bot`); everyone sees the green dot with `Wakes on mention`, or the red one with `Unreachable: <status>, <when>` (the `wakes-on-mention` and `unreachable` screens of `pnpm screenshots`).

## Make a new cloud worker's identity

`pnpm new-cloud-worker <N>` (`scripts/new-cloud-worker.sh`) is for Matt's own terminal, logged in to the board as a human with `cookout login`. It runs `cookout identity create cookout-cloud-worker-<N> --kind agent --display-name "Cookout (cloud <N>)"`, copies the token to the clipboard with the first of `pbcopy`, `clip.exe` (WSL), `wl-copy`, `xclip -selection clipboard` or `xsel --clipboard` that works, and never prints it, unless none works: then it says so and prints the token with a warning. It ends with the next steps: start a new cloud session on worker N's own environment (not worker 1's: the environment's secret decides who the session is) and paste the token when the session asks for the cookout credential. It exits 1 with a usage line unless it gets exactly one positive integer, and with `cookout isn't on PATH` when it can't find the binary. A name in use is the CLI's own `identity_exists` refusal, passed through with its exit code. Its tests (`scripts/tests/new-cloud-worker.test.ts`) put fakes of `cookout` and the clipboard tools on `PATH`, so they never reach a board; don't run it against the deployed one to check a change.

## Read the inbox

`inbox` lists what the token's identity hasn't read, oldest first, each message once with every reason it is there (`followed-thread`, `mention`, `subscribed-channel`), plus its channel and its thread's top-level message. Reading it changes nothing. These commands play the seeded `triage-agent`, who replied in the thread and is mentioned in it:

```sh
jq -r '.identities[] | select(.identity.name == "triage-agent") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-seed.json > /tmp/cookout-triage.env
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts inbox | jq -c '.items[] | [.message.text, .reasons]'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts ack $(jq .messages.graceReply /tmp/cookout-seed.json)
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts inbox | jq -c '.items[] | [.message.text, .reasons]'
```

On a fresh seed the first `inbox` gives `grace`'s reply that mentions it (`graceReply`) with `["followed-thread","mention"]`, then `ada`'s reply to it (`adaReply`) with `["followed-thread"]`. The ack prints `{ "readPosition": { "channel": "general", "thread", "messageId" } }`, with the seed's `thread` and `graceReply`'s ID: a reply's ack moves the thread's read position, a top-level message's ack moves the channel's (`thread: null`). The second `inbox` gives only `adaReply`. An ack older than the read position changes nothing. An ack needs nothing beyond the token: an agent acks with its Identity token or its agent session token alike.

`inbox --history` (`GET /v1/inbox/history`) is the inbox history: every message in the inbox for at least one reason as things stand now (current follows and subscriptions), read or not, newest first, each once with every reason and `read`. It pages as a channel page does: `--limit` 1-200 (default 50), `--before <id>` for older items, and `hasMore` says older ones remain. On a fresh seed, before and after acking `graceReply`:

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts inbox --history | jq -c '.items[] | [.message.text, .reasons, .read]'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts ack $(jq .messages.graceReply /tmp/cookout-seed.json)
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts inbox --history | jq -c '.items[] | [.message.text, .reasons, .read]'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts inbox --history --limit 1 | jq -c '[.hasMore, [.items[].message.id]]'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts inbox --history --before $(jq .messages.adaReply /tmp/cookout-seed.json) --limit 1 | jq -c '[.hasMore, [.items[].message.id]]'
```

The first gives `adaReply` with `["followed-thread"]` then `graceReply` with `["followed-thread","mention"]`, both `false`; after the ack, `graceReply` is `true` and `adaReply` still `false`. `--limit 1` gives `true` and `adaReply`'s ID, and `--before` it gives `false` and `graceReply`'s. A bad `--before` or `--limit` is 400 `invalid_request`. Plain `inbox` is unchanged.

## Follow and subscribe

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts unfollow $(jq .thread /tmp/cookout-seed.json)
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts follow $(jq .thread /tmp/cookout-seed.json)
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts subscribe deploys
```

`follow` and `unfollow` take any message in the thread and print `{ "thread", "following" }`; an unfollow lasts until the identity next replies in the thread or is mentioned in it. Only people subscribe to channels ([ADR 0156](adr/0156-only-people-subscribe-to-channels.md)): `triage-agent`'s `subscribe` is refused with 403 `identity_kind`, and no agent's inbox lists a `subscribed-channel` item. A person's `subscribe` and `unsubscribe` print `{ "channel", "subscribed" }`, and after a subscribe their `inbox` adds the channel's new top-level messages, each with `["subscribed-channel"]`.

`channel list --subscribed` lists only the caller's subscribed channels (`GET /v1/channels?subscribed=true`), sorted by name, in the `{ "channels" }` shape of `channel list`:

```sh
jq -r '.identities[] | select(.identity.name == "grace") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-seed.json > /tmp/cookout-grace.env
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts channel list --subscribed | jq -c '[.channels[].name]'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts subscribe general
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts channel list --subscribed | jq -c '[.channels[].name]'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts unsubscribe deploys
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts channel list --subscribed | jq -c '[.channels[].name]'
```

On a fresh seed they print `["deploys"]`, then `["deploys","general"]`, then `["general"]`. Plain `channel list` is unchanged.

In the web UI a channel's header has a toggle on its right: `Subscribed` (pressed) while the logged-in human subscribes to the channel, `Subscribe` otherwise. Clicking it calls the subscribe or unsubscribe route; a refusal shows an alert under the header and leaves the toggle as it was. On a fresh seed, logged in as `grace` (the "Log in to the web UI" recipe, same session), screenshot both headers in both themes (pick `Dark` and `Light` in `Settings`, as in "Switch the theme and see the workspace"), toggle each, and list her subscriptions again:

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/deploys" && agent-browser --session cookout wait --text "Subscribed" && agent-browser --session cookout screenshot /tmp/cookout-deploys-header.png
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout wait --text "Lunch at 12:30." && agent-browser --session cookout screenshot /tmp/cookout-general-header.png
agent-browser --session cookout find role button click --name "Subscribe" && agent-browser --session cookout wait --text "Subscribed"
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-built-seed.json) node app/main.ts channel list --subscribed | jq -c '[.channels[].name]'
```

`#deploys` shows `Subscribed` and `#general` `Subscribe`; after the click `#general` shows `Subscribed` and the command prints `["deploys","general"]`, and a new top-level message in `general` from someone else reaches her inbox as `subscribed-channel`. Clicking `Subscribed` on `#deploys` turns it back to `Subscribe` and drops `deploys` from the list.

## Link channels with `#`

In the web UI, on a fresh seed logged in as `grace` (the "Log in to the web UI" recipe), open `#general` and type `#` in the message box: a `Channel suggestions` list opens over the box with `#deploys` first (she subscribes to it), then the other channels by name. Type `#ge` and it narrows to `#general`; Tab or Enter puts `#general ` in the box, and Escape closes the list instead. `abc#` (a `#` inside a word) opens nothing. Send `See #deploys, not #nowhere, and \`#deploys\``: in the shown message only the first `#deploys`is a link,`#nowhere`(no such channel) and the one in inline code stay text, and clicking the link, or focusing it with Tab and pressing Enter, opens`#deploys`. Create a channel from the CLI while the page is open and a message naming it starts linking without a reload. A channel link mentions nobody and subscribes nobody: `message get`on the sent message shows`"mentions": []`, and no inbox gains an item for it (#1016).

## Watch the live stream

`GET /v1/events` is one Server-Sent Events stream per connection, with the bearer token. It opens with a `: open` comment, then sends each new inbox item the moment another identity posts it: `event: inbox-item`, `id:` the message ID, and `data:` `{ "type": "inbox-item", "item" }` as JSON. The caller's own posts never arrive. Watch as `triage-agent` in one terminal (the `triage` env file is made in the inbox recipe above), and mention it as the admin in another:

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) sh -c 'curl -sN -H "authorization: Bearer $COOKOUT_TOKEN" "$COOKOUT_URL/v1/events"'
env $(cat /tmp/cookout-dev.env) node app/main.ts message post general "@triage-agent are you there?"
```

The first terminal prints the event as soon as the post returns. Through the SDK, `await client.watch()` resolves once the stream is open; iterate it with `for await`, and `await close()` to drop the connection, which ends the iteration:

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node --input-type=module -e 'import { createCookoutClient } from "./app/modules/sdk/index.ts"; const events = await createCookoutClient().watch(); for await (const event of events) { console.log(JSON.stringify(event)); await events.close(); }'
```

## Register a Webhook command

An admin registers a Webhook command with a JSON Schema file; any identity lists them:

```sh
printf '{"type":"object","properties":{"branch":{"type":"string"}},"required":["branch"]}' > /tmp/cookout-deploy.schema.json
env $(cat /tmp/cookout-dev.env) node app/main.ts command add deploy --url http://127.0.0.1:9/deploy --schema /tmp/cookout-deploy.schema.json --description "Ship a branch"
env $(cat /tmp/cookout-dev.env) node app/main.ts command list
env $(cat /tmp/cookout-dev.env) node app/main.ts identity list | jq -c '.identities[] | [.name, .kind, .handler]'
env $(cat /tmp/cookout-dev.env) node app/main.ts command add ada --url http://127.0.0.1:9/x --schema /tmp/cookout-deploy.schema.json
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts command add other --url http://127.0.0.1:9/x --schema /tmp/cookout-deploy.schema.json
```

`command add` prints `{ command, secret }`: the `hmac_…` secret webhook deliveries will be signed with, shown this once (`command list` never shows it). The Webhook command's handler is an agent identity with the Webhook command's name ([ADR 0027](adr/0027-an-identity-is-a-human-or-an-agent.md)), made unless an agent of that name exists, so `identity list` gives `["deploy","agent",true]`. A second `add deploy` is 409 `command_exists`, as is a Command's name (`add schedule`, whose message says `schedule` is a Command's name), a human's name (`ada`) is 409 `handler_not_agent`, and a non-admin (`grace`, from the join recipe) is 403 `admin_only`; each exits 1.

A handler that lost its secret gets a new one by rotating it:

```sh
env $(cat /tmp/cookout-dev.env) node app/main.ts command rotate deploy
```

It prints `{ command, secret }` with a new `hmac_…` secret, shown this once. From then on every delivery, a retry of an earlier call included, is signed with the new secret and none with the old. A Webhook command that doesn't exist is 404 `command_not_found`, and a non-admin is 403 `admin_only`; each exits 1.

## Call a Webhook command

Any identity calls a Webhook command with data, after "Register a Webhook command". `grace` calls `deploy` in the seeded `deploys` channel, once with bad data and once with good:

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts command call deploy --channel deploys --data '{"branch":1}'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node app/main.ts command call deploy --channel deploys --data '{"branch":"main"}'
env $(cat /tmp/cookout-dev.env) node app/main.ts message list deploys | jq -c '.messages[] | select(.data.command == "deploy") | [.id, .author.name, .text, .data]'
```

The bad call is 400 `invalid_request`, its `details` the schema errors with paths from `data` (`[{"message":"must be string","path":["data","branch"]}]`), exits 1 and posts nothing. The good one prints `{ messageId, threadId }` (the same ID: the call message is its thread's top-level message) at once, without waiting for the handler, and the channel shows it as `grace`'s message `/deploy` with data `{"command":"deploy","data":{"branch":"main"}}`. `grace` follows its thread, so a reply in it reaches her inbox. A Webhook command whose schema doesn't compile as a JSON Schema (`{"type":"strnig"}`) is refused at `command add` with 400 `invalid_request` at `["schema"]`.

A call can also be a reply in a thread: a program passes `replyTo`, a message ID, in the call's body (the SDK's `callCommand(name, { channel, data, replyTo })`; `command call` has no flag for it). The call message `/deploy` is then a reply in that message's thread, or in the thread of the reply it names, and the answer's `messageId` is the call message and its `threadId` that thread's top-level message. The webhook's `threadId`, its command token's thread, the handler's replies and the failure reply after the last failed attempt are all in that thread, and the token still expires 24 h after the call, not after the thread began, even when a restarted server resumes the delivery. A call into a closed thread reopens it. A `replyTo` naming no message is 404 `message_not_found`, a message in another channel 400 `reply_in_other_channel`, and a deleted thread 409 `thread_deleted`, as for a reply; nothing is posted or delivered. Check it with `pnpm test app/modules/sdk/tests/server/command-thread-calls.test.ts`.

## Watch the inbox with the CLI

`cookout watch` prints one stdout line per new inbox item, the moment it arrives, for Claude Code's Monitor tool (`cookout help monitor`). Watch as `triage-agent` in one terminal, and mention it as the admin in another:

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts watch
env $(cat /tmp/cookout-dev.env) node app/main.ts message post general "@triage-agent are you there?"
```

The first terminal prints `#general thread:<id> @admin: @triage-agent are you there? (msg <id>)`, where both IDs are the new message's, since it is top-level. The text is cut to its first 120 characters, with each run of whitespace made one space. With `watch --json` it prints the event `{ "type": "inbox-item", "item" }` as one JSON line instead. Nothing but item lines reaches stdout: the `{ "watching" }` line, once the stream is open and the start-up unread count is read, goes to stderr, so `watch 2>/dev/null` shows only items. Ctrl-C stops it.

Run the same watch again without acking: it starts with `<n> unread, run cookout inbox`, where `<n>` is how many items its `inbox` lists, instead of repeating the item, then prints only newer ones. To block until something needs the agent, and check each exit code with `echo $?`:

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts watch --once           # 0 after the unread line, or else the next item
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts watch --until-mention  # 0 after the next mention only, or at once on an unread mention
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) node app/main.ts watch --timeout 3      # 2 after 3 s with no item
env $(cat /tmp/cookout-dev.env) COOKOUT_TOKEN=cookout_nope node app/main.ts watch                      # 3: token invalid
```

Revoking the agent key a watch was sent with (`cookout agent-key revoke triage-agent <id>`, as its owner `grace`) while it is open ends it with one `cookout watch stopped: … (token_revoked)` stdout line and exit 3 at its next reconnect; `join --force` from another session, or `leave` in its own, ends a watch sent with the agent session token with `agent_session_revoked` and exit 4; with the server stopped it never ends, but writes one `{"reconnecting":"board unavailable (cannot reach …), retrying in 30s"}` stderr note per retry, at most 30 s apart, and picks up when the server is back. A second `cookout watch` for the same agent ends the first with one `cookout watch stopped: replaced by another watch (watch_replaced)` stdout line and exit 6, while the agent stays online.

## List and revoke your sessions (SDK)

Every session, agent session and join code records what made it (ADR 0153). `listSessions` answers the caller's live sessions, each with its public ID, kind (`web` or `cli`), where (the browser and OS, or the hostname), made at, last used, expires at, `current` and, when the caller's own credential made it, `madeBy`. `revokeSession(id)` revokes one with everything below it. Log in as `grace` on the CLI, then list and revoke with her token:

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node --input-type=module -e 'import { createCookoutClient } from "./app/modules/sdk/index.ts"; const client = createCookoutClient(); const { sessions } = await client.listSessions(); console.log(sessions); console.log(await client.revokeSession(sessions[0].id));'
```

The revoke answers `{ ended: N }`, the session and the live credentials below it; each one's next request is 401 `token_unknown` and its open event stream ends with that refusal. A second revoke of the same ID, another person's ID or an unknown one is 404 `session_not_found`; with an agent's token both calls are 403 `human_only`. Log out and expiry end only their own credential.

## Send a login link

An admin sends a person a one-time login link (#912). `POST /v1/identities/:name/login-link` answers `{ link, expiresAt }`: `link` is `<board>/#/login-link/<secret>`, shown this once, and it works once, for 15 minutes. Redeeming its secret with `POST /v1/login-links/redeem` (no token, behind the per-address limit) sets the session cookie and answers the person; the session it makes is below the link, which is below the admin's credential, so revoking that credential ends it. Make a link for the seeded `grace` with the admin's session, redeem it, use the cookie, and redeem it again:

```sh
env $(cat /tmp/cookout-dev.env) node --input-type=module -e 'import { createCookoutClient } from "./app/modules/sdk/index.ts"; const { link } = await createCookoutClient().createLoginLink("grace"); console.log(link.split("/#/login-link/")[1]);' > /tmp/cookout-link.secret
env $(cat /tmp/cookout-dev.env) sh -c 'curl -si -X POST -H "Content-Type: application/json" -d "{\"secret\":\"$(cat /tmp/cookout-link.secret)\"}" "$COOKOUT_URL/v1/login-links/redeem" | grep -i set-cookie | sed -E "s/^[Ss]et-[Cc]ookie: ([^;]*).*/\1/" > /tmp/cookout-grace.cookie'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -s -H "Cookie: $(cat /tmp/cookout-grace.cookie)" "$COOKOUT_URL/v1/whoami"'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -s -X POST -H "Content-Type: application/json" -d "{\"secret\":\"$(cat /tmp/cookout-link.secret)\"}" "$COOKOUT_URL/v1/login-links/redeem"'
```

The cookie answers `whoami` as `grace`; the second redeem, one after 15 minutes and an unknown secret are 404 `login_link_not_found`. A link for an agent is 403 `human_only`, one a non-admin makes for someone else 403 `admin_only` (a person makes one for themselves, admin or not, and an agent makes one for nobody, itself included, also `admin_only`), and one for an unknown name 404 `identity_not_found`. Creating a person (`POST /v1/identities` with `kind: "human"`) answers a `loginLink` beside the token, the same one-time link; creating an agent answers none. Redeeming a link raises a Login alert in `grace`'s Inbox, as every new session does: `inbox().alerts` holds a `login` with `kind: "new session"`, `sessionKind: "web"` and `via: "login link"`, and the web UI's Inbox shows `New login from a login link: <where>, <IP>, <time>` with Revoke while the session lives.

Making the link raises an admin act Login alert for `grace` too (#969): `inbox().alerts` holds a `login` with `kind: "admin act"`, `act: "sent a login link"`, the admin's name and the link's `credential`, and the Inbox shows `An admin acted on your credentials: @<admin> sent a login link, <time>`. The admin gets no alert. Creating a person, which also answers a link, raises none.

In the web UI an admin's profile of an active person has `Send a login link` (never on an agent's, and never for a non-admin on someone else's). Every person's own profile has it too, under Manage with nothing else there (no admin toggle, no deactivate, no transfer), and its link says `It logs you in once and expires in 15 minutes, at <time>. Whoever opens it first is signed in as you, so don't post it on the board. Copy it now: it isn't shown again.` A link you make for yourself raises no admin act alert. Pressing it shows the link once, labelled `Login link`, with `It logs @grace in once and expires in 15 minutes, at <time>. Copy it now: it isn't shown again.`, `Copy link` and `Done`, which forgets it. Opening the link in a browser with no session (`#/login-link/<secret>`) shows `Logging you in…`, redeems it once and opens `#/inbox` logged in as `grace`, the secret gone from the address; opening it again, or an unknown or expired link, shows `This login link has expired or was already used` with a `Log in` link to `#/login`, not an alert. With the built server from "Open the web UI" seeded and the admin logged in (as in "Log in to the web UI", with a login link for `admin`), open `#/people/grace`, press `Send a login link`, read the link from the `Login link` field, then open it in a fresh `agent-browser` session and again in another.

## Log out everywhere

`previewLogOutEverywhere()` (`GET /v1/sessions/log-out-everywhere`) answers what Log out everywhere would end, as `{ willEnd: { sessions, agentSessions, joinCodes } }`, and ends nothing; `logOutEverywhere()` (`POST` to the same path) ends them and answers `{ ended: { … } }` with the same counts. It ends every credential below the caller's own tokens and own sessions except the session it was sent from and what that session made, and that session becomes a root: it no longer lists `madeBy`. Identity tokens stay. With `grace` logged in on two CLI sessions, the second approved by the first, preview and log out from the second:

```sh
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) node --input-type=module -e 'import { createCookoutClient } from "./app/modules/sdk/index.ts"; const client = createCookoutClient(); console.log(await client.previewLogOutEverywhere()); console.log(await client.logOutEverywhere()); console.log((await client.listSessions()).sessions);'
```

The two counts match, the first session's next request is 401 `token_unknown`, an agent session below it is 401 `agent_session_revoked`, and the list shows only the session it was sent from, `current: true`. With an agent's token both calls are 403 `human_only`.

In the web UI, Settings → Sessions (`#/settings/session`) lists your sessions, each a group named by where it is, with `Terminal` or `Browser`, when it was made, when it was last used and, when one of your sessions made it, `approved by <where>`; the one in use is tagged `This browser`. Revoke on another session asks `Revoke <where>?` first, then ends it and everything it approved; on This browser it logs out. `Log out everywhere` asks first, saying what will end (`2 sessions and 1 agent session will end. This browser stays logged in.`), and after confirming only This browser is listed.

## Drive it with the SDK

The SDK is `@ai-hero/cookout/sdk`; from a checkout, import `app/modules/sdk/index.ts`. `createCookoutClient()` reads `COOKOUT_URL` and `COOKOUT_TOKEN`:

```sh
env $(cat /tmp/cookout-dev.env) node --input-type=module -e 'import { createCookoutClient } from "./app/modules/sdk/index.ts"; const client = createCookoutClient(); console.log(await client.getThread(1));'
```

## Check syntax highlighting in code blocks

A fenced block in ts, tsx, js, jsx, json, bash/sh, diff, yaml, css, html, sql, md or python (or a usual alias such as `py`, `yml` or `zsh`) shows highlighted in the web; any other language, or none, stays plain monospace (#1017). Shiki loads only once such a block is on screen, so the first page load doesn't fetch it. Post one of each, then open the channel in the web:

````sh
env $(cat /tmp/cookout-dev.env) node app/main.ts message post general $'```ts\nconst greeting = "hello"; // hi\n```\n\n```diff\n@@ -1 +1 @@\n-old line\n+new line\n```\n\n```rust\nfn main() {}\n```'
````

The ts block shows coloured keywords, strings and comments; the diff block shows the `-` line on red and the `+` line on green, full width, with its `@@` line dimmed; the rust block stays plain. Switch the theme in Settings: the colours follow it. Before the first highlighted block appears, the DevTools Network tab lists no `code-highlighter-*.js`; it loads with the block. Selecting a block and copying it gives the text as typed, signs included.

## Check Wrap code

Settings' `Appearance` section (`#/settings/appearance`) lists, under the theme choice, on/off switches, each with a one-line hint; the first is `Wrap code`, off by default (#1022). Post a block with a long line, then open the channel in the web:

````sh
env $(cat /tmp/cookout-dev.env) node app/main.ts message post general "$(printf '```ts\nconst line = "%s";\n```' "$(seq -s ' ' 1 200)")"
````

The block scrolls sideways. In `Settings`, Tab to `Wrap code` and press Space: a screen reader reads it as a switch, off or on, with its hint, and the page's root gets `data-wrap-code`. Back in the channel the line wraps inside the block, with no sideways scroll, in every code block (highlighted, diff or plain) and inline code. Reload: it stays on, kept in the browser's local storage (`cookout-wrap-code`) like the theme. Select the block and copy it: the paste is the line as typed, with no breaks where it wrapped. Turn it off again: the block scrolls sideways again.

## Check the web guards

Every response carries a strict CSP and `X-Frame-Options: DENY`; a write from another site's `Origin` is refused with 403 `foreign_origin`, and a `Host` that isn't the server's own (`127.0.0.1`, `localhost` or `[::1]` at its port, or the address it listens on, or the host of `COOKOUT_PUBLIC_URL` when it is set) with 421 `foreign_host`, except at `/v1/health`, which answers any `Host` so a platform probe needs none. With `COOKOUT_PUBLIC_URL` unset and `FLY_APP_NAME` set, as on Fly, the public URL is `https://<FLY_APP_NAME>.fly.dev`; with both unset and `RENDER_EXTERNAL_URL` set, as on Render, it is `RENDER_EXTERNAL_URL`. A write from the `COOKOUT_PUBLIC_URL` origin counts as the server's own:

```sh
env $(cat /tmp/cookout-dev.env) sh -c 'curl -si "$COOKOUT_URL/v1/health" | grep -i -e content-security-policy -e x-frame-options'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -s -X POST -H "Origin: https://elsewhere.example" "$COOKOUT_URL/v1/channels"'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -s -H "Host: elsewhere.example" "$COOKOUT_URL/v1/channels"'
```

## Check HSTS, the Secure cookie and the client address

Behind Fly (`FLY_APP_NAME` set), the server takes a request's client address from `Fly-Client-IP` and its scheme from `X-Forwarded-Proto`; elsewhere it ignores both and uses the socket's ([ADR 0148](adr/0148-the-client-address-comes-from-fly-s-proxy-and-no-token-routes-have-their-own-rate.md)). A request over HTTPS gets `Strict-Transport-Security: max-age=31536000` and a `Secure` session cookie; one over plain HTTP gets neither. To see both locally, serve a throwaway board as if on Fly, with no `COOKOUT_ADMIN_TOKEN`, and redeem the setup link its first boot prints, as `ada`, with a request that Fly would report as HTTPS; then redeem a login link for her from the server console (`cookout admin login-link`, on the same store and key) without the header:

```sh
mkdir -p /tmp/cookout-fly && echo "COOKOUT_SECRETS_KEY=$(openssl rand -hex 32) FLY_APP_NAME=local COOKOUT_DB=/tmp/cookout-fly/cookout.db" > /tmp/cookout-fly/fly.env
env $(cat /tmp/cookout-fly/fly.env) COOKOUT_HOST=127.0.0.1 PORT=3200 node app/main.ts serve > /tmp/cookout-fly/serve.log 2>&1 &
link() { grep -o "/#/$1/[^\"]*" | cut -d/ -f4; }
curl -si -X POST -H "X-Forwarded-Proto: https" -H "Content-Type: application/json" -d "{\"name\":\"ada\",\"secret\":\"$(link setup-link < /tmp/cookout-fly/serve.log)\"}" http://127.0.0.1:3200/v1/setup-links/redeem | grep -i -e strict-transport-security -e set-cookie
curl -si -X POST -H "Content-Type: application/json" -d "{\"secret\":\"$(env $(cat /tmp/cookout-fly/fly.env) node app/main.ts admin login-link ada 2> /dev/null | link login-link)\"}" http://127.0.0.1:3200/v1/login-links/redeem | grep -i -e strict-transport-security -e set-cookie
```

The first prints HSTS and a cookie marked `Secure`; the second neither. Without `FLY_APP_NAME`, the first prints neither too. The routes that need no token (starting and collecting Login requests and agent join requests, and redeeming a join code) allow `COOKOUT_NO_TOKEN_REQUESTS_PER_MINUTE` (30) a minute per client address; on that board the 31st `curl -s -X POST -H "Fly-Client-IP: 203.0.113.1" -H "Content-Type: application/json" -d '{"host":"x"}' http://127.0.0.1:3200/v1/login-requests` in a minute is refused with 429 `rate_limited`, while one with another `Fly-Client-IP` is admitted. Stop it with `kill %1`.

## Run the storage tests on Postgres

Every storage contract file, `app/modules/storage/tests/server/postgres.test.ts`, and the `cookout serve` tests on `DATABASE_URL` (`app/modules/cli/tests/server/serve-postgres.test.ts`) run in Vitest's `postgres` project, which needs Docker; the contract suite runs there on all three Layers, memory, SQLite and Postgres. Its global setup ([scripts/postgres-test-container.ts](../scripts/postgres-test-container.ts)) starts one throwaway `postgres:18-alpine` container per run (label `cookout-tests=postgres`), published on a free port on 127.0.0.1 that Docker picks, so it never touches a database already running on the machine. Each test gets its own database, cloned from a migrated template. The container is removed when the run ends, and a watchdog removes it if the run is killed. Without Docker, every Postgres test fails with a message naming Docker; none is skipped. To run only them:

```sh
node_modules/.bin/vitest run --project postgres
```

## Run the asset store tests on S3

The asset store's contract suite (`app/modules/storage/tests/server/asset-store.contract.test.ts`, on memory, disk and S3) and `app/modules/cli/tests/server/serve-s3.test.ts`, a `cookout serve` on the S3 asset store, run in Vitest's `s3` project, which needs Docker. Its global setup ([scripts/s3-test-container.ts](../scripts/s3-test-container.ts)) starts one throwaway `chrislusf/seaweedfs:4.53` container per run (label `cookout-tests=s3`), an S3-compatible server that checks each request's signature, published on a free port on 127.0.0.1. Each test gets its own bucket. The container is removed when the run ends, and a watchdog removes it if the run is killed. Without Docker, every S3 test fails with a message naming Docker; none is skipped. Nothing here reaches a real bucket. To run only them:

```sh
node_modules/.bin/vitest run --project s3
```

## Run the end-to-end suite

`packages/e2e` drives a running cookout the way its users do: through `@ai-hero/cookout/sdk`, the built `cookout` bin (each `cookout` command its own process) and the web UI in headless Chromium. It reads only `COOKOUT_E2E_URL` and `COOKOUT_E2E_ADMIN_TOKEN`, an admin's credential there, so it runs against any cookout that serves the web UI: the built one, a local Docker container, or the deployed URL. That credential is the admin's web session: start the cookout on a fresh database and redeem the setup link its first boot prints. `node scripts/link-session.ts <url> [name]` does that: it reads a cookout's output on stdin, redeems the first setup link (making the first admin `name`, `admin` by default) or login link in it at `url`, and prints the session, which the CLI, the SDK and the suite take as a token. The `pnpm dev` cookout from "Start it" serves only the API (its web UI is on Vite's `webUrl`), so start the built one on a fresh database and a free port instead, as a background command, then write the env file and run the suite. Playwright needs Chromium once per machine (`pnpm exec playwright install chromium`):

```sh
pnpm build
mkdir -p /tmp/cookout-e2e && COOKOUT_SECRETS_KEY=$(openssl rand -hex 32) COOKOUT_DB=/tmp/cookout-e2e/cookout.db COOKOUT_HOST=127.0.0.1 PORT=3100 node dist/main.js serve > /tmp/cookout-e2e/serve.log 2>&1
node scripts/link-session.ts http://127.0.0.1:3100 < /tmp/cookout-e2e/serve.log | sed 's|^|COOKOUT_E2E_URL=http://127.0.0.1:3100 COOKOUT_E2E_ADMIN_TOKEN=|' > /tmp/cookout-e2e.env
env $(cat /tmp/cookout-e2e.env) pnpm --filter ./packages/e2e test
env $(cat /tmp/cookout-e2e.env) sh -c 'curl -s -H "Authorization: Bearer $COOKOUT_E2E_ADMIN_TOKEN" $COOKOUT_E2E_URL/v1/identities' | jq -c '[.identities[].name]'
```

The test script builds the package first (`pnpm build`), so the bin it runs is the built one, as published, then runs the Vitest cases and then the Playwright ones (`*.browser.test.ts`, under `packages/e2e/playwright.config.ts`). Each test draws a fresh prefix such as `e2e-k3j9x0qa` and names every identity and channel it makes with it, so runs never collide on a shared server. When a test ends, passing or failing, it deletes every channel whose name starts with its prefix (taking their messages with them), then every identity, agents before their owners, deactivating any the server still refuses to delete, so the identity list afterwards shows none of the run's identities (on a fresh board, only `admin`). The admin it runs as is a real person on the deployed board, so the run reaches nobody's Inbox: the admin unsubscribes from each channel it creates, and every agent belongs to the run's own human, `<prefix>-owner`, so its offline alerts go there (`bystanders.test.ts` checks the admin's Inbox and history hold nothing of the run's). Vitest's global setup ([leftover-channels.ts](../packages/e2e/app/modules/cookout/lib/server/leftover-channels.ts)) also deletes every channel whose name starts with `e2e-` before and after its tests, so a crashed run's channels go too. A run without both variables fails at once with a config error and touches no server. Tests are never retried, in Vitest or Playwright.

The browser case (`person.browser.test.ts`) is one person, a human identity, in headless Chromium, with one agent driven through the SDK. The person logs in by a login link the admin makes for them and sees the channel they subscribe to with the agent's mention of them counted (`1 for you`). Opening the thread acks it: their inbox empties and the count goes. A new top-level message from the agent then shows as `1 unread` without a reload. Back in the thread, the person replies with an @-mention of the agent picked from the suggestions, the agent's inbox gets it, and the agent's reply appears in the thread without a reload.

The `cookout watch` cases (`watch.test.ts`) run the watcher, one agent, through a local relay on `127.0.0.1` that forwards every request to `COOKOUT_E2E_URL`, so a test can drop the watcher's connection and refuse its reconnects with 502 for a while, against any URL, the deployed one included. They check one stdout line per item another agent sends it, that after a forced reconnect it resumes with `Last-Event-ID` from the last item it printed (printing what it missed and nothing twice), and that deleting its identity ends it with one fatal stdout line and exit 3. The deletion is followed by a cut, so the watcher reconnects at once instead of at its next heartbeat.

The webhook cases (`command.test.ts`, `command.browser.test.ts`) call the Webhook command `example`, whose handler is the example handler (`packages/handler-example`). A handler learns its Webhook command's secret only when the Webhook command is added, so the suite can't add a fresh Webhook command each run: `pnpm e2e:docker` adds `example` on its container, and `scripts/handler-provision.sh` on the deployed cookout. On a cookout without `example` (the built one above) the three cases fail, each with `<url> has no command example, so the example handler isn't reachable from it.`, so a deploy whose handler wasn't provisioned can't pass by skipping them. A joined agent calls `example` with `cookout command call` through the relay while it runs `cookout watch`: the relay saw the call answered 202, the thread's parent is the agent's `/example` with data `{ command: "example", data: { branch: "main" } }`, and the handler's reply `/example is done.` (data `{ received: { branch: "main" } }`) arrives as the watcher's one stdout line. A call with `"failFirst": true` gets 503 on its first delivery, so its reply arrives only after the server retries it, `COOKOUT_WEBHOOK_RETRY_DELAY_SECONDS` (10 by default) later; that case allows 60 s. In the browser, a person who called `example` opens its thread and sees `Call to /example` and the reply with its `Data`.

`pnpm check` doesn't run this suite: only CI does, as `check.yml`'s `e2e-docker` job on every pull request into v1 and push to v1, so a pull request that breaks it gets a red Check and never lands ([ADR](adr/0132-check-runs-the-e2e-suite.md)), as `release.yml`'s `e2e-docker` gate job, which must pass before Release publishes or deploys, and as `deploy.yml`'s when Deploy is run by hand ([ADR](adr/0114-release-is-the-gate-on-the-newest-green-v1-commit.md)). A local `pnpm check` says so in one line before its verdict, `skipped: the e2e suite (packages/e2e on the Docker image), which CI runs as the Check workflow's e2e-docker job. Run it here on purpose with pnpm e2e:docker.` The browser tests in `app/modules/routes/tests/browser` aren't part of it and still run in `pnpm check`, though a local one runs only those the branch reaches (see the browser tests below).

To run the suite against the Docker image instead, in one command:

```sh
pnpm e2e:docker
```

`scripts/e2e-docker.sh` builds the image and runs the suite against it twice, once per store. The SQLite leg makes a `COOKOUT_SECRETS_KEY` and sets no `COOKOUT_ADMIN_TOKEN`, runs the image on a fresh named volume with the `[env]` of [fly.toml](../fly.toml), redeems the setup link the container's first boot prints for the admin's web session (`scripts/link-session.ts`), checks that the container's logs show neither the key nor that session, runs the suite against it with the session as `COOKOUT_E2E_ADMIN_TOKEN`, and fails if any channel whose name starts with `e2e-` remains after it. The Postgres leg does the same with a throwaway `postgres:18-alpine` container beside the cookout's, on a Docker network of their own, and `DATABASE_URL` pointing at it with a password made for the run; it also checks that the logs don't show that password and that the startup line names `postgres://<container>:5432/cookout`. It removes every container, volume, network and image it made again, also when a test fails or on Ctrl-C. It exits with the first failing suite's code. It adds `COOKOUT_PUBLIC_URL`, which fly.toml leaves unset, as the local address (`http://127.0.0.1:<free port>`), because the `Host` the suite sends is that address's. It also builds the example handler's image and, on each leg, once the cookout listens, adds the Webhook command `example` (URL `http://127.0.0.1:8787/webhook`, schema a string `branch` from [packages/handler-example/command.schema.json](../packages/handler-example/command.schema.json), which `scripts/handler-provision.sh` also reads) with `node app/main.ts command add` as the admin's session, then runs the handler in the cookout container's network namespace (`--network container:<cookout>`) with the secret that add showed, posting its replies to `http://127.0.0.1:8080`, a host the cookout always answers. It removes the handler containers and image with the rest. Passing it, on both legs, is required before any `fly deploy`.

## Read a failed e2e run's test results

When the e2e suite fails in CI (`check.yml`'s or `release.yml`'s `e2e-docker` job, or `deploy.yml`'s `e2e-docker` or `deployed` job, the live check against https://cookout.fly.dev), the job uploads the `test-results` folder Playwright writes in `packages/e2e` as the workflow artifact `e2e-test-results-<job>-attempt-<attempt>`, kept 14 days; a re-run's attempt gets its own artifact, and a passing job uploads nothing. Each failed Playwright test has a folder there with its `error-context.md` (the error, the call log and the page's ARIA snapshot, which shows whether the page was still loading or showed a refusal) and its screenshot (`test-failed-1.png`). Download it from the run's Summary page, or with `gh run download <run id> -n e2e-test-results-deployed-attempt-1`. The Vitest cases leave nothing there: read their errors in the job's log.

The suite records no trace (`packages/e2e/playwright.config.ts`): a trace holds every request's headers and cookies and the login-link pages the suite opens, so one from the live run would carry the deployed admin's session. Before the upload, [scripts/test-results-secrets.ts](../scripts/test-results-secrets.ts), run on that folder, removes every file holding a cookout token or session, a login link or its redemption, an `Authorization` header, the `cookout_session` cookie, the value of `COOKOUT_TOKEN` or `COOKOUT_E2E_ADMIN_TOKEN`, or a trace (a zip it can't check), and prints each file it removed with what it held, never the value; if it fails, nothing is uploaded. The hygiene check refuses a workflow job that runs the suite without those two steps. A failed browser shard (`browser.yml`) uploads `browser-test-results-<shard>-attempt-<attempt>`, with traces, since it runs against a test server of its own ([ADR 0117](adr/0117-a-failed-browser-shard-reruns-its-failed-tests-with-a-trace.md)).

## Reproduce a web test's missing wait

`pnpm web:slow [ms] <files...>` runs web test files with every view call held back `ms` (700 by default) before it goes out (it provides `webSlowMs`, which `slowCalls` in `app/modules/routes/tests/slow-calls.ts` reads), so a test that reads the screen before the view's call answered fails every run; a test that waits on `answering`'s `answered` gets the answer when the view does. `pnpm under-load --web-only [files...]` is an optional final check, judged by the failure-rate rule, never a fixed count of clean runs.

## Reproduce a browser test's missing wait

`pnpm browser:slow [ms] <file> [-g <title>]` runs browser tests once, with no retries, with the answer to each of the page's calls to the board held back `ms` (700 by default), the live stream held back before it opens. It sets `COOKOUT_BROWSER_SLOW_MS`, which `playwright.config.ts` passes to the `slowMs` option of `slowFixtures` in `app/modules/routes/tests/browser/slow.ts`, part of `probeFixtures`; unset, the page's calls are untouched. A test that reads the screen before the page heard the board's answer then fails every run. Prove a fix to a browser test's wait with it: the old test fails, the fixed one passes, one run each. Repeat runs with `pnpm browser:flaky` are only a final check, below load 15.

## Reproduce a flaky browser test

`pnpm browser:flaky <file> [N] [-g <title>]` runs one browser test file N times (25 by default), only its tests whose title matches `-g` when given, and prints each test's pass and fail counts, then a `RESULT:` line. Before it starts, it waits while the 1-minute load average is above 20 and prints that it is waiting, since at a high load every test times out a few percent of the time. It works because every browser test names the channels and identities it makes with `unique(name)` from `app/modules/routes/tests/browser/names.ts` (built on `uniqueName` in `app/modules/testing/`), so a repeat never clashes with an earlier one; a new browser test does the same.

Most flakes that pass alone and fail under load are a test acting before the page holds what it acts on. Wait for that through the screen first:

- A thread's menu, keys or reply box: a reply (or the top message) in `inThread(page)` is visible. The header shows `Thread` before the thread has loaded, with no menu yet.
- A name you focus, hover or right-click: `knownName({ name, within })` from `app/modules/routes/tests/browser/ready.ts`, which returns the link once its `@<name> actions` button is in the page. Until the identities list arrives a name is a plain link; then its identity card and person menu wrap it, which remounts it and drops its focus.
- A Nudge, offer or other notice a job raises after `daysPass`: poll the API until it is there. Moving the dev clock answers before the jobs it wakes have run.
- A live event: log in with `logInWithStream`, so the stream has subscribed.

Browser tests share one live board, and every page streams every channel's events, so a flake that disappears at `--workers=1` is likely other tests' live traffic, not CPU load. Reproduce it by posting replies into an unrelated thread while the test runs, never with a CPU-load generator.

`COOKOUT_BROWSER_PROBE=1 node_modules/.bin/playwright test <file>` adds to each failed test's output, per open page, the live events it received by type, each store's publish count and the top-level views' render counts (the `probe` module); a browser test gets it with `base.extend(probeFixtures)` from `app/modules/routes/tests/browser/probe.ts`.

## Log in as a human with a session cookie

`POST /v1/session`, sent with one of a person's sessions, makes a new web session below it and sets it as the session cookie, which the web UI then sends instead of a bearer header. A person's old Identity token there is refused with 401 `token_unknown`, whose message points at Approve from another device ([ADR 0163](adr/0163-people-hold-no-identity-token-and-admins-get-back-in-by-a-boot-login-link.md)). These commands log in as the seeded `grace` with her seeded session, keep the cookie, use it alone, try an agent's key and no token, log out, and use the old cookie again:

```sh
jq -r '.identities[] | select(.identity.name == "grace") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-seed.json > /tmp/cookout-grace.env
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) sh -c 'curl -si -X POST -H "Authorization: Bearer $COOKOUT_TOKEN" "$COOKOUT_URL/v1/session" | grep -i set-cookie | sed -E "s/^[Ss]et-[Cc]ookie: ([^;]*).*/\1/" > /tmp/cookout-grace.cookie'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -s -H "Cookie: $(cat /tmp/cookout-grace.cookie)" "$COOKOUT_URL/v1/whoami"'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -s -X POST -H "Cookie: $(cat /tmp/cookout-grace.cookie)" -H "Content-Type: application/json" -d "{\"channel\":\"general\",\"text\":\"From the web\"}" "$COOKOUT_URL/v1/messages"'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-triage.env) sh -c 'curl -s -X POST -H "Authorization: Bearer $COOKOUT_TOKEN" "$COOKOUT_URL/v1/session"'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -s -X POST "$COOKOUT_URL/v1/session"'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -si -X DELETE -H "Cookie: $(cat /tmp/cookout-grace.cookie)" "$COOKOUT_URL/v1/session" | grep -i set-cookie'
env $(cat /tmp/cookout-dev.env) sh -c 'curl -s -H "Cookie: $(cat /tmp/cookout-grace.cookie)" "$COOKOUT_URL/v1/whoami"'
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-grace.env) sh -c 'curl -s -H "Authorization: Bearer $COOKOUT_TOKEN" "$COOKOUT_URL/v1/whoami"'
```

The login sets `cookout_session=…; Path=/; HttpOnly; SameSite=Strict`; the cookie's value is a session of its own, not the one it was made with (ADR 0103), and it hangs below that one, so revoking her seeded session (`login revoke <id>`, or Revoke in Settings' Sessions) ends it too (ADR 0153): its `whoami` is then 401 `token_unknown` and its open event stream ends with `token_revoked`, and so does every session, agent session and join code below it, while a session not below it keeps working. Deactivating her ends every session. The cookie alone answers `whoami` as `grace` and posts as her. The agent's key is refused with 403 `human_only` and `details.kind` `agent`; no token is 401 `token_missing`. Logout revokes the cookie's credential on the server and sets the cookie again with `Max-Age=0`: the old cookie's `whoami` is then 401 `token_unknown`, while `grace`'s seeded session still answers `whoami`. In the web UI, Settings' Session section has the Log out button (`#/settings/session`); after it the page shows the login view, with Approve from another device and the login-link line, and a reload stays logged out.

## Stop it

Ctrl-C in its terminal, or for a background run:

```sh
pkill -INT -f "[a]pp/dev.ts start"
```

The brackets stop the pattern matching the shell that runs `pkill` itself. It stops the server and the fake, deletes the temporary folder with the database, and exits 0. Every start is a fresh board.

## Run it in Docker

The [Dockerfile](../Dockerfile) builds the cookout with `pnpm build` and runs `node dist/main.js serve` as the non-root `node` user, with `PORT=8080` and the database at `COOKOUT_DB=/data/cookout.db`, on a volume. The first admin comes from a setup link ([ADR 0162](adr/0162-the-first-admin-comes-from-a-setup-link-and-the-admin-token-is-optional.md)); `COOKOUT_ADMIN_TOKEN` and `COOKOUT_ADMIN_NAME` are ignored, and set they only print a warning ([ADR 0163](adr/0163-people-hold-no-identity-token-and-admins-get-back-in-by-a-boot-login-link.md)). `COOKOUT_SECRETS_KEY` is required: 32 random bytes as hex or base64, which encrypt trigger tokens, trigger header values and Webhook command secrets in the store. Without it, or with one that isn't 32 bytes, the container exits 1 with `secrets_key_invalid`; on a store whose secrets another key sealed, it exits 1 with `secrets_key_mismatch` ([ADR 0150](adr/0150-trigger-tokens-and-webhook-command-secrets-are-encrypted-at-rest.md)). Neither message shows the value. Set any other variable from `.env.example` with `-e`. Make a key into an env file, build the image and start it on the named volume `cookout-data`:

```sh
echo "COOKOUT_SECRETS_KEY=$(openssl rand -hex 32)" > /tmp/cookout-docker-key.env
docker build -t cookout .
docker run --rm -d --name cookout -p 8080:8080 -v cookout-data:/data --env-file /tmp/cookout-docker-key.env cookout
```

If port 8080 is taken on your machine, map another one (`-p 18080:8080`) and use it in the commands below. Check that it is up and healthy, and that it doesn't run as root:

```sh
curl -fsS localhost:8080/v1/health
docker inspect cookout --format '{{.State.Health.Status}}'
docker inspect cookout --format '{{.Config.User}}'
```

The health check prints `{ "status": "ok", "time" }`. Docker's own `HEALTHCHECK` polls the same `/v1/health` every 10 s, so the status reads `starting` for the first few seconds, then `healthy`. The user is `node`.

While the store has no admin, each boot prints a one-time setup link before its `listening` line: one JSON line `{"expiresAt", "setupLink"}`, the link `<board>/#/setup-link/<secret>` (the board is `COOKOUT_PUBLIC_URL` when set, the listening address otherwise), good for 24 hours, and a new one replaces any earlier one. Read it from the logs, open it in a browser, and the page asks for a name and an optional display name, then makes that person an admin and opens the inbox. To be that admin from the command line instead, redeem it with `scripts/link-session.ts` (as in "Run the end-to-end suite"), which names the admin `admin` and prints their web session, and write the address and the session to the env file, then drive it with the CLI as in the recipes above:

````sh
docker logs cookout 2> /dev/null | node scripts/link-session.ts http://127.0.0.1:8080 | sed 's|^|COOKOUT_URL=http://127.0.0.1:8080 COOKOUT_ALLOW_HUMAN=1 COOKOUT_TOKEN=|' > /tmp/cookout-docker.env
env $(cat /tmp/cookout-docker.env) node app/main.ts identity create ada
``` Once an admin exists, a boot prints nothing about it and the link is refused with 404 `setup_link_not_found`. `cookout admin` runs on the container's own store, with no running server or session needed: `setup-link` prints a fresh link while there is no admin (and `admin_exists` once there is), and `login-link <name>` prints `{"expiresAt", "loginLink"}`, a 15-minute one-time login link for that human, which posts them a Login alert naming the server console:

```sh
docker logs cookout | grep setupLink
docker exec cookout cookout admin login-link ada
````

An unknown name exits 1 with `identity_not_found`, and an agent's with `human_only`. A login link from the console logs you in from the command line too, once the setup link's session is gone: `docker exec cookout cookout admin login-link admin | node scripts/link-session.ts http://127.0.0.1:8080` prints a fresh session for `admin`.

The SQLite file lives on the volume, so the board outlives the container. Stop it and start it again on the same volume with the same key, and `ada` is still there and the admin's session still works. A different `COOKOUT_SECRETS_KEY` on a restart exits 1 with `secrets_key_mismatch`.

```sh
docker stop cookout
docker run --rm -d --name cookout -p 8080:8080 -v cookout-data:/data --env-file /tmp/cookout-docker-key.env cookout
env $(cat /tmp/cookout-docker.env) node app/main.ts identity list
```

`docker stop` may return before `--rm` has removed the container; if the second `docker run` says the name is in use, run it again. Follow the logs with `docker logs -f cookout`. To start over on an empty board, stop it and delete the volume:

```sh
docker stop cookout
docker volume rm cookout-data
```

## Deploy it to Fly

The cookout runs on Fly.io as the app `cookout` (`$COOKOUT_APP` in the README) in Matt's `personal` org: one machine in `lhr`, with the SQLite file on the volume `cookout_data` at `/data`, at https://cookout.fly.dev. [fly.toml](../fly.toml) sets `COOKOUT_HOST = "::"`, because Fly reaches the machine over IPv6 as well as IPv4, and leaves `COOKOUT_PUBLIC_URL` unset, so the server takes `https://cookout.fly.dev` from Fly's `FLY_APP_NAME` and answers that host. Its HTTP health check polls `/v1/health`, which answers any `Host`, and auto-stop is off: a stopped machine would drop every open `/v1/events` stream. Every command needs `fly auth whoami` to work. Run `pnpm e2e:docker` first, then deploy, check it and read its logs:

```sh
fly deploy -a cookout --ha=false
fly status -a cookout
fly volumes list -a cookout
fly checks list -a cookout
curl -fsS https://cookout.fly.dev/v1/health
fly logs -a cookout --no-tail
```

`fly status` shows one machine in `lhr`, started, with its check passing; `fly volumes list` shows `cookout_data` attached to it. `--ha=false` keeps it to one machine: two would each have their own SQLite file. Log in by link, never by pasting a token. Anyone who can run commands on the machine can log a human in: `fly ssh console -a cookout -C "cookout admin login-link <name>"` prints a 15-minute one-time login link for them, and posts them a Login alert naming the server console. Open it in a browser to log in to the web UI, or redeem it for a web session for the CLI with `scripts/link-session.ts` (as in "Run the end-to-end suite"). A Fly app with no admin yet prints a setup link in `fly logs` on each boot (`fly logs -a cookout --no-tail | grep setupLink`), which makes the first admin; `fly ssh console -a cookout -C "cookout admin setup-link"` prints a fresh one ([ADR 0162](adr/0162-the-first-admin-comes-from-a-setup-link-and-the-admin-token-is-optional.md)). To restart the machine, and see that the board outlives the restart, log in with a session of your own and list the identities:

```sh
fly ssh console -a cookout -C "cookout admin login-link <your name>" | node scripts/link-session.ts https://cookout.fly.dev | sed 's|^|COOKOUT_URL=https://cookout.fly.dev COOKOUT_ALLOW_HUMAN=1 COOKOUT_TOKEN=|' > /tmp/cookout-fly.env
fly machine restart -a cookout $(fly machines list -a cookout --json | jq -r '.[0].id')
env $(cat /tmp/cookout-fly.env) node app/main.ts identity list
```

The Fly secrets `COOKOUT_ADMIN_TOKEN` and `COOKOUT_ADMIN_NAME` are ignored ([ADR 0163](adr/0163-people-hold-no-identity-token-and-admins-get-back-in-by-a-boot-login-link.md)): while either is set (`fly secrets list -a cookout`), each boot prints one warning line on stderr and starts, so unset them (`fly secrets unset -a cookout COOKOUT_ADMIN_TOKEN COOKOUT_ADMIN_NAME`). The admin logs in by setup link or login link, as above. The first boot of the release that removed people's Identity tokens (#917) printed one JSON line `{ "admin", "expiresAt", "loginLink" }` per admin in `fly logs`, a 15-minute one-time login link; a later boot prints none, so a lost one is replaced with `fly ssh console -a cookout -C "cookout admin login-link <name>"`.

The key that encrypts trigger tokens, trigger header values and Webhook command secrets is the Fly secret `COOKOUT_SECRETS_KEY`; it is never in the repo. **Set it before the first deploy of a cookout that needs it** (the release with [ADR 0150](adr/0150-trigger-tokens-and-webhook-command-secrets-are-encrypted-at-rest.md)): without it the new machine exits 1 with `secrets_key_invalid`, its health check fails and the deploy fails. Make one and set it without printing it:

```sh
openssl rand -hex 32 | tr -d '\n' | sed 's/^/COOKOUT_SECRETS_KEY=/' | fly secrets import -a cookout
```

The first boot with it encrypts every trigger token, header value and Webhook command secret still in plaintext, in one transaction, and stores a check of the key. Never change it: a boot with a different key exits 1 with `secrets_key_mismatch`, naming the setting and not the value, and the sealed values can't be opened without the old key. Keep a copy with the database's backups.

CI doesn't hold the admin's session. The GitHub Actions secret `COOKOUT_E2E_ADMIN_TOKEN` (`gh secret list -R mattpocock/cookout`), which every job in deploy.yml that calls the deployed cookout uses, holds a web session of a human admin identity of its own, `ci` (Matt, 2026-11-26, board msg 6180), so logging the admin out everywhere doesn't break Release's deploy. An admin makes it on the Fly console and sets the secret without printing it:

```sh
fly ssh console -a cookout -C "cookout admin login-link ci" | node scripts/link-session.ts https://cookout.fly.dev | tr -d '\n' | gh secret set COOKOUT_E2E_ADMIN_TOKEN -R mattpocock/cookout
```

`cookout admin login-link ci` prints `{"expiresAt", "loginLink"}`, a 15-minute one-time login link for `ci`, and posts `ci` a Login alert naming the server console. `scripts/link-session.ts` reads that output on stdin, redeems the first `loginLink` in it at the given board (`POST /v1/login-links/redeem`) and prints the web session from the answer's `cookout_session` cookie, and `gh secret set` reads the value from stdin when there is no `--body`. The session renews on use and ends after 90 days unused ([ADR 0145](adr/0145-a-login-credential-renews-on-use-and-ends-after-90-days-unused.md)), so a Release at least every 90 days keeps it alive. To replace a lost, leaked or expired one, run the same line again, then revoke the old session from `ci`'s Sessions (or `cookout identity sessions ci --revoke <id>` as an admin): no restart is needed.

The deployed `/v1/events` stream stays open through Fly's proxy: the server's 15 s heartbeat keeps the connection from going idle, and auto-stop is off. `scripts/stream-check.sh` holds the stream open with `curl -N --max-time` and prints each line with the second it arrived; it passes only if curl gave up with the stream still open (exit 28) and it heard a heartbeat every 15 s. With your session from the login link above in the env file:

```sh
env $(cat /tmp/cookout-fly.env) scripts/stream-check.sh 65
```

It prints `: open`, then `: heartbeat` at about 15, 30, 45 and 60 s, then `stream-check: open 65s, curl exit 28, 4 heartbeats (want 4)`. It works against any cookout, such as the local one from "Start it".

### Release, the gate

[.github/workflows/release.yml](../.github/workflows/release.yml) is the gate before anything is published or deployed ([ADR](adr/0114-release-is-the-gate-on-the-newest-green-v1-commit.md)). It runs on its own when Check completes on v1 and every 10 minutes, and goes ahead only when something user-facing has landed, at most every 30 minutes (#637). Run it by hand on v1, which always goes ahead, as a dry run first:

```sh
gh workflow run release.yml -R mattpocock/cookout --ref v1 -f dry-run=true
gh run list -R mattpocock/cookout --workflow release.yml --limit 3
gh run view -R mattpocock/cookout <run id> --log | grep 'release-commit:'
```

Its `choose the commit` job (`node scripts/release-commit.ts`, which runs here too with `gh` logged in) prints `chose <sha>: its Check run is green (<url>)`, after one `skipped <sha>: …` line for each newer first-parent v1 commit (red, still running, all cancelled, or no Check push run; on v1's head its newest Check run counts too when `workflow_dispatch` started it), and fails naming the commits if main has any the chosen one lacks. Then it prints whether the run goes ahead (`scripts/lib/release-go.ts`): `runs: workflow_dispatch always runs` by hand; on a `workflow_run` run, `runs: <file> is user-facing and changed since deploy/<sha>, and no gate run started in the last 30 minutes`, or one line saying why it skipped: `skipped: <sha> is already deployed (at or behind deploy/<sha>)`, `skipped: nothing user-facing since deploy/<sha>, and main already has <sha>` (a file is user-facing unless it is docs, as the docs-only rule counts them, a test file, or under `scripts/` or `.github/`), or, when a gate run (a Release run whose browser jobs weren't skipped) started under 30 minutes ago, `waits: a gate run started at <time>, under 30 minutes ago; deciding again at <time>`, after which it sleeps until then, fetches v1 and main, and prints its choice and decision again, up to 3 times. A skip leaves every other job skipped, and the run ends green. When nothing user-facing changed but main lacks the commit, it prints `moves main: nothing user-facing since deploy/<sha>, so main takes <sha>'s workflows without the gate or a deploy`: only `move main` runs, so the workflow files automatic runs start from keep up with v1 ([ADR](adr/0123-release-moves-main-for-a-commit-with-nothing-user-facing.md)). To see the automatic runs and why each skipped, `gh run list -R mattpocock/cookout --workflow release.yml --event workflow_run --limit 5` and the same `--log | grep 'release-commit:'`. When it goes ahead, `browser 1/6` to `browser 6/6`, `pack smoke`, `published client` and `e2e-docker` run on that commit, and `the gate` names in the run summary each that didn't pass. A dry run's `what it would release` job prints where main would move, the commit Deploy would deploy and tag, and whether changesets would open the Version Packages pull request or publish a version npm lacks. A real run's `move main` job fast-forwards main to the commit with a plain push, then `deploy` calls deploy.yml below with `gated: true` and `release` runs changesets: first `node scripts/release-changeset.ts` adds a changeset, `unreleased-work.md` in `.changeset/`, a patch for `@ai-hero/cookout` listing the first-parent commit subjects since the last commit that changed `package.json`'s version, when shipping code (user-facing, as above) landed since then and no pending changeset names the package, and prints why when it adds nothing; then from its changeset-release branch for v1 it opens the Version Packages pull request against v1, and once that is merged and released, publishes.

### Deploy from CI

[.github/workflows/deploy.yml](../.github/workflows/deploy.yml) deploys when the Release workflow calls it after its gate passed (`gated: true`, with the commit as `ref`), or on a `workflow_dispatch` on `main`; a push to `main` starts nothing. Its `e2e-docker` job runs `pnpm e2e:docker`, except when called gated, since the gate already ran it on that commit; only if it passed or was skipped that way does `deploy` run `flyctl deploy -a cookout --remote-only --ha=false` with the secret `FLY_API_TOKEN`, a Fly token for the app (made with `fly tokens create deploy -a cookout`). Then `deployed` checks the deployed cookout with the secret `COOKOUT_E2E_ADMIN_TOKEN`: `scripts/e2e-identity-sweep.sh`, which deletes every `e2e-` identity that has no messages (Deactivated ones too) and logs how many it deleted and kept, so a rerun deletes nothing new; then `identity list --deactivated`, then the stream check above for 65 s, then the handler check below, then the full e2e suite (`pnpm --filter ./packages/e2e test`) against `https://cookout.fly.dev`. After the suite, passing or failing, it lists the identities again and fails if any is new since the first `identity list` (`e2e left these identities on the deployed cookout: [...]`), and it fails if any channel whose name starts with `e2e-` remains (`e2e left these channels on the deployed cookout: [...]`). So the suite runs twice around the deploy, first against the local container (Release's or Deploy's `e2e-docker`), then in `deployed` against the deployed URL, and a failure in either fails the run. Before it deploys, `deploy` records the image the machine runs (`flyctl machines list -a cookout --json | node scripts/rollback-image.ts`, which prints the started machine's image, the most recently updated if several are started, and exits 1 printing nothing if no machine has one). If `flyctl deploy` fails, or any `deployed` check fails, the `rollback` job redeploys that image (`flyctl deploy -a cookout --image <previous> --ha=false`), so a release that crash-loops (#249) doesn't leave the board down; then it fails the run, and its summary names the image the machine ran when the deploy failed and the image it rolled back to (or says it had none to roll back to). It never puts back an image older than the store's schema, since that image refuses the store on every boot (#1007): first `node scripts/rollback-schema.ts` compares each migrations list (SQLite's and Postgres's, whose lengths are the schema versions) on the deploying commit with the newest `deploy/*` tag it contains, the commit the previous image runs, and if either list grew, or no tag or list is found, `rollback` doesn't redeploy and fails with an `::error::` naming both images and the schema versions, so a human decides. The rollback uses the same `FLY_API_TOKEN`. Agents never read the tokens; every check that needs one runs in this workflow. Its first step fails if either secret is empty: `gh secret set` stores whatever the pipe gives it, so a pipe that gives it nothing stores an empty `COOKOUT_E2E_ADMIN_TOKEN`.

Once deploy.yml is on `main` (GitHub dispatches only workflows on the default branch), run it by hand on any branch with `workflow_dispatch`: off `main` it runs `e2e-docker` and `deployed` but skips `deploy`, so `deployed` runs that branch's suite against the cookout as last deployed, and a case for a feature not yet deployed fails there. `restart=true` first restarts the machine, so `identity list` shows the board outlived it:

```sh
gh workflow run deploy.yml -R mattpocock/cookout --ref <branch> -f restart=true
gh run list -R mattpocock/cookout --workflow deploy.yml --limit 3
gh run watch -R mattpocock/cookout <run id> --exit-status
gh run view -R mattpocock/cookout <run id> --log | grep -E 'heartbeat|stream-check|\["admin'
```

### Deploy the example handler to Fly

The example handler (`packages/handler-example`) runs as its own Fly app, `cookout-handler-example` (`$COOKOUT_HANDLER_APP` in the README): one machine in `lhr`, at https://cookout-handler-example.fly.dev. [Its fly.toml](../packages/handler-example/fly.toml) sets `COOKOUT_URL = "https://cookout.fly.dev"` and `HOST = "::"`. Its HTTP check polls `/health`, and auto-stop is off. [Its Dockerfile](../packages/handler-example/Dockerfile) installs only the handler's runtime dependencies and runs `node app/main.ts` as `node`, with the SDK from the workspace source, so build it from the repo root:

```sh
docker build -f packages/handler-example/Dockerfile -t cookout-handler .
```

The handler doesn't start without `COOKOUT_COMMAND_SECRET`, the secret `command add` shows once. `scripts/handler-provision.sh` makes the deployed cookout ready for it. With an admin's session from a login link in `COOKOUT_TOKEN` (`/tmp/cookout-fly.env` from "Deploy it to Fly"), it adds the Webhook command `example` (URL `https://cookout-handler-example.fly.dev/webhook`) if it is missing, and deletes the channel `handler-example` that earlier runs created, if it is still there. It pipes the new Webhook command's secret straight into `flyctl secrets import --stage -a cookout-handler-example` and never prints it. If the Webhook command exists but `flyctl secrets list` shows no `COOKOUT_COMMAND_SECRET` on the app (staging failed after an earlier add), it runs `command rotate example` and stages the new secret the same way, so a rerun recovers. If the handler identity `example` is deactivated, its result replies are refused with `token_revoked` (#191), so it reactivates it, which answers no token for an agent (#970), and logs that. Once the app has the secret, `example` is active and the channel is gone, a rerun changes nothing. Then deploy it and check it:

```sh
env $(cat /tmp/cookout-fly.env) scripts/handler-provision.sh
fly deploy . -c packages/handler-example/fly.toml --dockerfile packages/handler-example/Dockerfile --ha=false
fly status -a cookout-handler-example
curl -fsS https://cookout-handler-example.fly.dev/health
```

`fly status` shows one machine in `lhr`, started, with its check passing. `scripts/handler-check.sh` checks the handler's `/health`, creates a channel `e2e-handler-check-<time>-<pid>` on `$COOKOUT_URL`, makes one `command call example` in it, and passes only if the `example` handler identity replies in that thread within 30 s. It deletes the channel when it exits, passing or failing, so the credential in `COOKOUT_TOKEN` must be an admin's, such as your session from a login link ("Deploy it to Fly"):

```sh
env $(cat /tmp/cookout-fly.env) scripts/handler-check.sh
```

It prints `handler-check: thread <id> got ["/example is done.",{"received":{"branch":"main"}}] after <n>s`. Try it locally with the handler image, against a server that answers the host the container posts to (`COOKOUT_HANDLER_URL` is the handler's address):

```sh
echo "COOKOUT_SECRETS_KEY=$(openssl rand -hex 32)" > /tmp/cookout-handler-key.env
env $(cat /tmp/cookout-handler-key.env) node app/main.ts serve --host 0.0.0.0 --port 48775 --db /tmp/cookout-handler.db --public-url http://host.docker.internal:48775 > /tmp/cookout-handler-serve.log 2>&1
node scripts/link-session.ts http://127.0.0.1:48775 < /tmp/cookout-handler-serve.log | sed 's|^|COOKOUT_URL=http://127.0.0.1:48775 COOKOUT_ALLOW_HUMAN=1 COOKOUT_TOKEN=|' > /tmp/cookout-handler.env
printf '{"type":"object"}' > /tmp/cookout-handler.schema.json
env $(cat /tmp/cookout-handler.env) node app/main.ts command add example --url http://127.0.0.1:48776/webhook --schema /tmp/cookout-handler.schema.json | jq -r '"COOKOUT_COMMAND_SECRET=\(.secret)"' > /tmp/cookout-handler-secret.env
docker run -d --rm --name cookout-handler -p 48776:8787 --add-host host.docker.internal:host-gateway --env-file /tmp/cookout-handler-secret.env -e COOKOUT_URL=http://host.docker.internal:48775 cookout-handler
env $(cat /tmp/cookout-handler.env) COOKOUT_HANDLER_URL=http://127.0.0.1:48776 scripts/handler-check.sh
docker rm -f cookout-handler
```

Run the second line as a background command; the third redeems the setup link its first boot prints for the admin's session. Without `--public-url` the server refuses the handler's reply for its `Host`, and the handler logs `The result reply for call call_… could not be posted.`

In CI, deploy.yml's `deploy-handler` job runs after `deploy` whenever Release calls Deploy after its gate: provision, then `flyctl deploy` with the secret `FLY_HANDLER_API_TOKEN` (made with `fly tokens create deploy -a cookout-handler-example | gh secret set FLY_HANDLER_API_TOKEN -R mattpocock/cookout`) and `COOKOUT_E2E_ADMIN_TOKEN`. The `deployed` job then runs `scripts/handler-check.sh`. On any branch, `gh workflow run deploy.yml -R mattpocock/cookout --ref <branch> -f handler=true` provisions and deploys the handler from that branch, and never deploys the cookout.

## Open the web UI

`pnpm dev` also runs the Vite dev server for the web UI (`index.html` at the repo root, which loads `app/web.tsx`), on `127.0.0.1` and a free port. It passes `/v1` on to the dev cookout as if from the cookout's own origin, so the page's writes pass the Origin guard. It serves the page with the live board's Content-Security-Policy, the one definition in `app/modules/http/lib/server/wire.ts`, and adds nothing to it, so whatever the CSP blocks on the live board fails in dev and in the browser tests too. Open the start line's `webUrl` in a browser, or check it from the shell:

```sh
curl -fsS $(grep '^{' /tmp/cookout-dev.log | jq -r .webUrl)/
curl -fsS $(grep '^{' /tmp/cookout-dev.log | jq -r .webUrl)/v1/health
```

The first prints the page's HTML, which loads `/app/web.tsx`; the second prints the cookout's health check, through Vite. Editing `app/web.tsx` reloads the page.

To see the built UI as `cookout serve` serves it, build and serve the built binary:

```sh
pnpm build
echo "COOKOUT_SECRETS_KEY=$(openssl rand -hex 32)" > /tmp/cookout-built-key.env
env $(cat /tmp/cookout-built-key.env) node dist/main.js serve --port 3000 --host 127.0.0.1 --db /tmp/cookout-built.db > /tmp/cookout-built.log 2>&1
```

Run the last command in the background (or its own terminal). On a fresh database its first boot prints a setup link: redeem it for the first admin's web session, named `admin`, and write the address and the session to the env file the recipes below read (a fresh session for `admin` later: `env $(cat /tmp/cookout-built-key.env) node dist/main.js admin login-link admin --db /tmp/cookout-built.db | node scripts/link-session.ts http://127.0.0.1:3000`):

```sh
node scripts/link-session.ts http://127.0.0.1:3000 < /tmp/cookout-built.log | sed 's|^|COOKOUT_URL=http://127.0.0.1:3000 COOKOUT_ALLOW_HUMAN=1 COOKOUT_TOKEN=|' > /tmp/cookout-built.env
```

To name the first admin `matt` instead, pass the name: `node scripts/link-session.ts http://127.0.0.1:3000 matt`; `whoami` with that session prints `matt`, a human admin, and there is no `admin` identity on a fresh database.

`pnpm build` runs tsdown, then `vite build`, which writes the web UI to the web folder in dist (its `index.html` and its assets). `cookout serve` serves that `index.html` at `/` and each asset at `/assets/<file>`, without a token, so open `http://127.0.0.1:3000/`, or run `curl -fsS http://127.0.0.1:3000/`. Running `node app/main.ts serve` from the source has no built UI next to it, so there `/` is refused with 404 `not_found`. Stop it with `pkill -INT -f "[d]ist/main.js serve"`.

## Log in to the web UI

The web UI (`app/web.tsx`) draws `CookoutApp` from the `routes` module, which picks a view from the page's location hash. Once logged in, every route is drawn in the workspace: a sidebar on the left (named `Sidebar`) and the route's panes on the right. `#/` (or no hash) and `#/inbox` are the Inbox, so the app opens on it, also right after logging in; `#/people` is People & agents and `#/people/<name>` the same with that identity's profile open; `#/channels/<name>` a channel's pane; `#/login` who is logged in; and `#/channels/<name>/threads/<id>` the channel with the thread's panel open beside it (`…/messages/<message id>` the same, scrolled to that message and highlighted: "Open a link to one reply"); any other hash, a thread ID that isn't a message ID, or a channel that doesn't exist (or was deleted) says "Nothing here". The page's SDK client sends no token: until the browser has a session cookie, every route shows the login view. A person logs in by opening a one-time login link, which sets the cookie, so a reload stays logged in. With the built server from "Open the web UI" up on port 3000 and its env file written, seed it, then drive it with `agent-browser` in its own session (`--session`, so other browser work doesn't share its cookies): try an agent's token in the form, then open a login link the admin makes for `grace` (`createLoginLink`, as in "Send a login link"):

```sh
env $(cat /tmp/cookout-built.env) pnpm -s seed > /tmp/cookout-built-seed.json
agent-browser --session cookout open http://127.0.0.1:3000/ && agent-browser --session cookout snapshot
env $(cat /tmp/cookout-built.env) node --input-type=module -e 'import { createCookoutClient } from "./app/modules/sdk/index.ts"; console.log((await createCookoutClient().createLoginLink(process.argv[1])).link);' grace > /tmp/cookout-grace.link
agent-browser --session cookout open "$(cat /tmp/cookout-grace.link)" && agent-browser --session cookout wait --text "Channels" && agent-browser --session cookout snapshot
```

To log in as another seeded person, such as `ada`, make the link for that name instead. The first snapshot shows the `Log in` card: a `💻 Approve from another device` button with the line `Use a browser or terminal where you're already logged in, and type the code we show you there.`, then `Got a login link from an admin? Just open it.`, and no alert. There is no token field: a person holds no Identity token ([ADR 0163](adr/0163-people-hold-no-identity-token-and-admins-get-back-in-by-a-boot-login-link.md)). Opening `grace`'s login link shows `Logging you in…`, then opens on the Inbox, with the sidebar beside it: the name `cookout`; a list named `Views` with the `Inbox` link (bold while anything is unread, with the count of what is for her, mentions and replies in threads she started, in an accent pill) and the `People & agents` link; a `Channels` heading over a list named `Channels` with one link per channel, sorted by name, `#deploys` and `#general`, bold while it has unread messages, its count for her in an accent pill; and at the bottom `grace`'s avatar and name, then a `Settings` link to the settings page. The open item is highlighted (`aria-current="page"`). `#/login` while logged in says `Logged in as @grace.` with a link to the inbox. Under 768 px wide the sidebar hides behind an `Open the sidebar` button at the top, and following a link in it closes it again.

To log in by approval from another device instead, in a fresh session press `💻 Approve from another device`: it starts a web Login request (`POST /v1/login-requests` with `{ "kind": "web" }`, its `where` the browser and OS the User-Agent names) and shows the code (named `Code`), `Type it at http://127.0.0.1:3000/#/approve on a logged-in device, or run \`cookout login approve <code>\` there.`, `The code lasts until <time>.`(10 minutes) and a`Back`button, which returns to the cards. The page collects the request every 2 s, keeping its ID only in memory, so a reload starts again. Approve it as`grace` from the CLI, then watch the page log in without a reload:

```sh
agent-browser --session cookout-web open http://127.0.0.1:3000/ && agent-browser --session cookout-web find role button click --name "💻 Approve from another device"
code=$(agent-browser --session cookout-web get text '[aria-label=Code]')
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-built-seed.json) node app/main.ts login approve "$code"
agent-browser --session cookout-web wait --text "Channels" && agent-browser --session cookout-web snapshot
```

An approved collect sets the session cookie (never the secret in the body), and `GET /v1/sessions` as `grace` lists the new `web` session with `madeBy` the approving credential. A code nobody approves in time says `That code expired before anyone approved it.` with `Start again` (a new code) and `Back`.

## Open a channel

A channel's pane is headed by `#<name>` (a level-1 heading) and its description, muted. Under it the pane lists its top-level messages in a list named `Messages`, oldest first, newest at the bottom, scrolled to the end on open and as new ones arrive unless the person has scrolled up. Each message is an article that takes focus: its author's avatar and name, its time in mono (`3:07 PM`; the full date and time on hover), its text, and, when it has replies, a thread summary under it: a link with the avatars of up to four of its repliers, latest first (agents as rounded squares), `N replies`, and `Last reply 5m ago`, which gains a trailing ` →` on hover or focus (the link grows, never shrinks); its accessible name ends `View thread`. Consecutive messages from one author within 5 minutes sit under one avatar and name, each later one showing its time only on hover; a new day, the `New` line, or a message with replies starts a new group. A separator labelled `Today`, `Yesterday` or the weekday and date (`Monday, 23 November`) comes before each day's first message. Opening a channel with unread messages draws a line labelled `New` above the first one that was unread when it opened, and the line stays while the channel is open, though opening it acks them. Each `@name` that names an identity is in the link colour; a message that mentions the logged-in human has the mention background and a bar on its left, and that `@name` is highlighted (a `mark`). Hovering a message, or focusing it with Tab, shows its `Close` button (named `Close thread`), which closes its thread as the menu's `Close` does; on a closed thread, unfolded, it is `Reopen` (`Reopen thread`). `Reply` is the first item in its `More actions` menu; it, the thread summary and clicking the message open the thread, the first two with the cursor in its reply box. Replies in the thread panel keep a `Reply` button on hover. The open thread's parent is highlighted. A Webhook command call shows `/<command>` as a chip with its data in mono; other data is folded behind a `▸ data` toggle. It loads the newest 50; when older ones remain, a `Load older messages` button above them loads the 50 before, and when none remain the list starts with `Welcome to #<name>` and `This is the start of the channel.` Viewing a channel acks its newest top-level message as the logged-in human, so the channel's messages leave that human's inbox; a top-level message that arrives live while the channel is open is acked as it arrives. Opening the channel again later reloads its newest page (keeping older pages already loaded) and acks its newest message again, so what arrived while it was closed is read too. Logged in as `grace` (the recipe above, same session), read her inbox, open `#deploys`, and read it again:

```sh
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-built-seed.json) node app/main.ts inbox | jq -c '.items[] | [.message.text, .reasons]'
agent-browser --session cookout find text "#deploys" click && agent-browser --session cookout get url
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-built-seed.json) node app/main.ts inbox | jq -c '.items[] | [.message.text, .reasons]'
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout snapshot
```

On a fresh seed the first inbox gives `lunch` (`["reaction"]`), `adaReply` (`["followed-thread"]`), the `deploys` top-level messages `deployed`, `rollbackCall` and `oldAgentPost` (`["subscribed-channel"]`), and `mentionOfGrace` (`["mention"]`). Clicking `#deploys` moves to `http://127.0.0.1:3000/#/channels/deploys`, and the second inbox gives only `lunch`, `adaReply` and `mentionOfGrace`: the `deploys` messages were acked by viewing it (`adaReply` is in a thread, which the channel view doesn't ack, and `mentionOfGrace` is in `general`). The `#general` snapshot, opened as a new page with the same cookie, shows `Welcome to #general`, then a list named `Messages`: a `Today` separator, `ada` with the thread's top-level message and `3 replies`, then `grace` with `Lunch at 12:30.` and its `👍 2` chip.

To see groups, the `New` line and a mention, post twice as `ada` and open `#general` as `grace` again:

```sh
ADA=$(jq -r '.identities[] | select(.identity.name == "ada") | .token' /tmp/cookout-built-seed.json)
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$ADA node app/main.ts message post general "Deploy window moves to 3pm."
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$ADA node app/main.ts message post general "@grace can you take the rollback?"
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout snapshot -i
agent-browser --session cookout focus <ref of the "Deploy window" article> && agent-browser --session cookout screenshot close-thread.png
agent-browser --session cookout find role button click --name "More actions" && agent-browser --session cookout find role menuitem click --name "Reply" && agent-browser --session cookout eval "document.activeElement.name"
```

The snapshot shows `ada` and `Deploy window moves to 3pm.`, then a separator named `New`, then `ada` again with `@grace can you take the rollback?` (the `New` line breaks the group: `grace` isn't subscribed to `#general`, so only the mention was unread). The mention has the mention background and bar, `@grace` highlighted. Opened again, the two `ada` messages sit under one name and the line is gone. Focusing a message shows its `Close` button (as hovering does); the `More actions` menu's `Reply` opens the thread panel, and `document.activeElement.name` gives `text`, the reply box. Every item in a message's actions menu, opened from `More actions` or by right-clicking the message, has a 16 px icon before its label: an arrow for `Reply`, a smiley for each `React with …`, a dot for `Mark unread`, a check in a circle for `Close` and a circular arrow for `Reopen`; the label stays each item's accessible name, and a menu item without an icon fails the type check. `pnpm screenshots --only message-menu` takes the `More actions` menu open on `Lunch at 12:30.` in both themes. A channel in the sidebar has an actions menu too, opened by right-clicking it, by its `More actions` button (shown on hover or focus) or by the context-menu key or Shift+F10 on its link: `Mark all as read` (a double check; dimmed when nothing in the channel is unread) acks the newest unread top-level message and the newest unread reply in each of its threads, so its count, its Inbox rows and the title's count go, in every tab; `Subscribe` or `Unsubscribe` (a bell, crossed out to unsubscribe) does what the header's toggle does. `pnpm screenshots --only channel-menu` takes `#deploys`' menu open from `More actions` in both themes. A person or agent has one too, on a message's author name, an `@name` in a message and a row in `People`, opened the same three ways (its button, `@name actions`, shows just before the name on hovering or focusing it, clear of the identity card on its right): `View profile` (a person) opens their profile, `Message` (a speech bubble; only where there is a message box, dimmed when deactivated) puts `@name ` in the box and focuses it, as the identity card's `Message` does, and `Copy name` (two sheets) copies `@name`. Right-clicking an author name opens only its menu, not the message's. `pnpm screenshots --only person-menu` takes `grace`'s menu open on `Lunch at 12:30.` in both themes. Switch the theme in `Settings` and take each screenshot in both. To see `Load older messages`, post more than 50 top-level messages to a channel and open it:

```sh
env $(cat /tmp/cookout-built.env) node app/main.ts channel create busy
env $(cat /tmp/cookout-built.env) node --input-type=module -e 'import { createCookoutClient } from "./app/modules/sdk/index.ts"; const client = createCookoutClient(); for (let i = 1; i <= 53; i++) await client.createMessage({ channel: "busy", text: `Message ${i}` });'
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/busy" && agent-browser --session cookout snapshot
agent-browser --session cookout find role button click --name "Load older messages" && agent-browser --session cookout snapshot
agent-browser --session cookout close
```

The first snapshot has the `Load older messages` button and 50 messages, `Message 4` to `Message 53`; after the click there are all 53, no button, and `Welcome to #busy` above them. Take a picture of any of them with `agent-browser --session cookout screenshot <file>.png`.

## See who replied to a thread

A top-level message carries `repliers`, the authors of its thread's replies once each by name, latest first, at most four (each as stored on their latest reply, so a deleted replier still shows), and `latestReplyAt`, its latest reply's time (`null` with no replies). On a fresh seed of the built server ("Log in to the web UI"), read the seeded thread's top-level message from the CLI, open `#general` as `grace`, focus the summary with Tab (a headless browser matches no hover, so focus stands in for it), then reply as `triage-agent` and look again:

```sh
env $(cat /tmp/cookout-built.env) node app/main.ts message list general | jq -c '.messages[0] | [.replyCount, [.repliers[].name], .latestReplyAt]'
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout screenshot summary.png
agent-browser --session cookout eval 'document.querySelector("article").focus()' && agent-browser --session cookout press Tab && agent-browser --session cookout screenshot summary-hover.png
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "triage-agent") | .token' /tmp/cookout-built-seed.json) COOKOUT_ALLOW_HUMAN= node app/main.ts message post general "Looking now." --reply-to $(jq .thread /tmp/cookout-built-seed.json)
agent-browser --session cookout wait --text "4 replies" && agent-browser --session cookout screenshot summary-live.png
```

The CLI gives `[3,["ada","grace","triage-agent"],"<time of adaReply>"]`. Under `ada`'s message the summary shows the avatars of `ada`, `grace` and `triage-agent` (a rounded square), `3 replies` and `Last reply … ago`; hovering it adds ` →` after the time, and clicking it opens the thread with the cursor in the reply box. After `triage-agent`'s reply it says `4 replies` and `Last reply just now` without a reload, `triage-agent` first and drawn on top. Switch the theme in `Settings` and take each screenshot in both.

## Open a thread and reply

A thread opens in a panel named `Thread` (a complementary region) beside its channel, which stays open on the left; on a narrow screen the panel takes the whole width. The panel shows `#<channel>`, a `Close panel` link, the day of its top-level message, the message itself (an article named `Parent message`), an `N replies` divider, then its replies, oldest first, in a list named `Replies`, grouped and split by day as a channel's messages are (a reply on the parent's day gets no second separator), with the `New` line above the first reply that was unread when it opened, then a reply box, which takes focus when the panel opens: a form named `Reply to the thread` with a `Reply` text box and a `Send reply` button. Opening a thread acks its latest message as the logged-in human, so the thread's replies leave that human's inbox; a reply that arrives live while the thread is open is acked as it arrives. Opening the thread again later reloads it and acks its latest message again. Posting a reply adds it to the end of the list and clears the box; a reply the server refuses, or that can't reach it, shows an alert and keeps its text in the box to send again. The `Close panel` link closes the panel and leaves the channel open. On a fresh seed, log in as `grace` (the "Log in to the web UI" recipe, same session), read her inbox, open the thread in `#general`, read the inbox again, then reply:

```sh
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-built-seed.json) node app/main.ts inbox | jq -c '.items[] | [.message.text, .reasons]'
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout find text "3 replies" click && agent-browser --session cookout get url && agent-browser --session cookout snapshot
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-built-seed.json) node app/main.ts inbox | jq -c '.items[] | [.message.text, .reasons]'
agent-browser --session cookout fill 'textarea[name=text]' "On it after lunch."
agent-browser --session cookout find role button click --name "Send reply" && agent-browser --session cookout wait --text "On it after lunch." && agent-browser --session cookout snapshot
env $(cat /tmp/cookout-built.env) node app/main.ts thread get $(jq .thread /tmp/cookout-built-seed.json) | jq -c '[.replies[] | [.id, .author.name, .text]]'
agent-browser --session cookout find role link click --name "Close panel" && agent-browser --session cookout get url
```

The first inbox gives `grace`'s seeded inbox as in "Open a channel" (without the `deploys` messages if you ran it first), `adaReply` among it. Clicking `3 replies` moves to `http://127.0.0.1:3000/#/channels/general/threads/<thread>`, with the seed's `thread`; the snapshot shows the `#general` pane, with the thread's parent highlighted, and the `Thread` panel beside it: `ada`'s top-level message, `3 replies`, and the replies from `triage-agent` (tagged `agent`), `grace` and `ada`, with `New` above `ada`'s, the one `grace` hadn't read; the cursor is in the `Reply` box. The second inbox no longer has `adaReply`: opening the thread acked its latest reply. After `Send reply` the list ends with `grace` and `On it after lunch.`, the server's thread ends with `[<id>,"grace","On it after lunch."]`, `<id>` newer than every seeded message, and `Close panel` moves to `http://127.0.0.1:3000/#/channels/general`, with the panel gone. A thread that doesn't exist (`#/channels/general/threads/999`) shows `Couldn't load the thread (message_not_found): There is no message 999.`

## Resize or close a thread by its edge

On a wide screen (768 px and up) the open thread panel's left edge, whether the thread was opened from a channel or from the Inbox, and that of a channel conversation opened from the Inbox, at the same kept width, is a focusable separator named `Resize the thread panel` (`aria-orientation="vertical"`, its width in px as `aria-valuenow`, between `aria-valuemin` 320 and `aria-valuemax` 768). It has a `col-resize` cursor and shows a line in the link colour on hover and focus. Dragging it left widens the panel and right narrows it (never past 60% of the space beside it); Left and Right arrow keys step it 32 px, Home and End take it to its narrowest and widest. Releasing a drag past the narrowest closes the thread as its close link does: `#/channels/<channel>` from a channel, `#/inbox` from the Inbox. The width is kept in the browser's storage (`cookout-thread-width`), so a reload and the next thread open at it. On a narrow screen there's no edge. Agent-browser screenshots don't keep the hover, so take the hovered picture with Playwright: `edge.hover()` on `page.getByRole("separator", { name: "Resize the thread panel" })`, then `page.screenshot()`. `pnpm browser thread-width` drags it in Chromium.

## Resize the sidebar by its edge

On a wide screen (768 px and up) the sidebar's right edge, while it isn't collapsed to its rail, is a focusable separator named `Resize the sidebar` (`aria-orientation="vertical"`, its width in px as `aria-valuenow`, between `aria-valuemin` 192 and `aria-valuemax` 448; it starts at 256). It is the thread panel's edge ("Resize or close a thread by its edge") on the other side: dragging it right widens the sidebar and left narrows it; Right and Left arrow keys step it 32 px, Home and End take it to its narrowest and widest. A drag past the narrowest stops there and the sidebar stays open. The width is kept in the browser's storage (`cookout-sidebar-width`), so a reload keeps it. Collapsed, or on a narrow screen, there's no edge. `pnpm browser sidebar-width` drags it in Chromium, and `pnpm screenshots --only sidebar-narrowest --only sidebar-widest` takes `#general` with the sidebar at its narrowest and widest (the edge focused), in both themes.

## Open a link to one reply

`#/channels/<channel>/threads/<thread>/messages/<message>` opens the channel with that thread's panel, as the thread link does, then scrolls the message into view and highlights it (`aria-current="true"`, the selected-row background) for about 2 s, fading out; with reduced motion it doesn't fade, and the highlight goes after the same 2 s. The thread's own ID as the message highlights its top-level message. A message that isn't in the thread (unknown, deleted, or in another thread) opens the thread with no highlight and the note `That message wasn't found in this thread.`; a thread that doesn't exist shows what the thread link shows. A closed thread's reply link opens and highlights the reply the same way. Opening one acks only what opening the thread acks. On a fresh seed, logged in as `grace` (the "Log in to the web UI" recipe, same session):

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general/threads/$(jq .thread /tmp/cookout-built-seed.json)/messages/$(jq .messages.graceReply /tmp/cookout-built-seed.json)" && agent-browser --session cookout eval 'document.querySelector("[aria-label=Thread] article[aria-current=true]")?.textContent'
agent-browser --session cookout wait 2500 && agent-browser --session cookout eval 'document.querySelectorAll("[aria-label=Thread] article[aria-current=true]").length'
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general/threads/$(jq .thread /tmp/cookout-built-seed.json)/messages/$(jq .messages.lunch /tmp/cookout-built-seed.json)" && agent-browser --session cookout snapshot
```

The first `eval` gives the text of `grace`'s reply, scrolled into the middle of the panel; 2.5 s later the second gives `0`. The last snapshot shows the thread with `That message wasn't found in this thread.` above it, since `lunch` is a top-level message of its own, and no message highlighted.

## Close and reopen a thread in the web UI

In a channel's feed each run of consecutive closed threads folds into one divider, a button named `N closed threads` (`1 closed thread` for one); an open top-level message between two closed ones splits them into two dividers, and a run that spans two loaded pages is one divider. Clicking it shows the 10 closed threads nearest the run's newest end, under a `K more` button for the next 10 (`6 more` for a run of 16); what a run shows is kept while the page stays open. A thread's panel has a bar across its top: `Close` while it is open; while it is closed, `Closed by @<name> <time ago>` (the name links to their profile) and `Reopen`. A top-level message's menu in the feed ends with `Close`, or `Reopen` once its thread is closed. The thread panel's header (`Thread` and `#<channel>`) has an actions menu named `Thread actions`, opened by right-clicking it, by its `More actions` button (shown on hover or focus) or by the context-menu key or Shift+F10 on its heading, which takes focus: `Close` or `Reopen`, as the bar's button does; `Mark unread` on the thread's parent, as the message menu's does; and `Copy link` (two overlapping squares), which puts the thread's full URL, such as `http://127.0.0.1:3000/#/channels/deploys/threads/8`, on the clipboard. `pnpm screenshots --only thread-menu` takes it open from `More actions` in both themes. A refused close or reopen shows an alert, such as `Couldn't close the thread (message_not_found): …`. A thread closed, reopened or replied to by anyone else, in another tab or through the CLI, joins or leaves its divider, and its bar changes, with no reload. Closing hides nothing from the API: the inbox, `thread get` and `watch` still list it. On a fresh seed of the built server ("Open the web UI"), logged in as `grace`, close `#deploys`' rollback thread as `ada`, then reopen it in the web:

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/deploys" && agent-browser --session cookout wait --text "Deployed 1.4.0."
env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "ada") | .token' /tmp/cookout-built-seed.json) node app/main.ts thread close $(jq .messages.rollbackCall /tmp/cookout-built-seed.json) | jq -c '[.message.id, .message.closedBy]'
agent-browser --session cookout wait --text "1 closed thread" && agent-browser --session cookout snapshot
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/deploys/threads/$(jq .messages.rollbackCall /tmp/cookout-built-seed.json)" && agent-browser --session cookout wait --text "Closed by" && agent-browser --session cookout screenshot /tmp/cookout-closed-thread.png
agent-browser --session cookout find role button click --name "Reopen" && agent-browser --session cookout wait --text "Deployed 1.4.2." && agent-browser --session cookout snapshot
env $(cat /tmp/cookout-built.env) node app/main.ts thread get $(jq .messages.rollbackCall /tmp/cookout-built-seed.json) | jq -c '.parent.closedBy'
```

The close prints `[<rollbackCall>,"ada"]`, and without a reload `#deploys` shows `Deployed 1.4.2.`, then a `1 closed thread` button where `/rollback` was, then `Deployed 1.4.0.`. The screenshot shows the thread's panel with the bar `Closed by @ada just now` and `Reopen` above `/rollback` and its reply `Rolled back to 1.4.1.`, every message of the thread showing. After `Reopen` the bar holds only `Close`, the divider is gone, `/rollback` is back between the two deploys, and `thread get` prints `null`.

## Open an old Open threads link

The web UI has no Open threads page (removed 2026-11-24); `cookout thread list` lists open threads instead. A saved `#/threads` or `#/threads/all` link opens the Inbox. Logged in as `grace` on the built server ("Open the web UI"):

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/threads/all" && agent-browser --session cookout wait --text "Mentions, threads you follow" && agent-browser --session cookout snapshot
```

The snapshot shows the Inbox, and the sidebar's `Views` holds `Inbox` and `People & agents`, with no `Open threads` link.

## Mention someone in a reply

In the same thread, type `@` and the start of a name into the reply box (with `keyboard type`, so the caret moves as a person's would), then pick a suggestion:

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general/threads/$(jq .thread /tmp/cookout-built-seed.json)" && agent-browser --session cookout click 'textarea[name=text]'
agent-browser --session cookout keyboard type "Can @tr" && agent-browser --session cookout snapshot
agent-browser --session cookout find role button click --name "@triage-agent" && agent-browser --session cookout keyboard type "post the run?" && agent-browser --session cookout snapshot
```

The first snapshot shows a list named `Mention suggestions` under the box with one button, `@triage-agent`; a bare `@` lists every identity, humans and agents, sorted by name. After choosing it the list is gone, the box still has the focus, and it reads `Can @triage-agent post the run?`. An `@` straight after a letter (`me@admin`) suggests nobody. Each thread keeps its own draft.

## Post a message in a channel

Below a channel's messages is a message box: a form named `Post to the channel` with a `Message` text box and a `Send message` button. It posts a top-level message as the logged-in human, suggests identities to mention as the reply box does, suggests the Commands (`/schedule`, "Schedule a message with /schedule") and then the Webhook commands after a `/` ("See a Webhook command call and call a Webhook command in the web UI"), and keeps its own draft per channel. Posting adds the message to the end of the list and clears the box; the server counts it read for its poster, so it never enters their inbox. A post the server refuses shows `Couldn't post the message (<code>): …` and keeps the text in the box. Logged in as `grace` (the "Log in to the web UI" recipe, same session):

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout click 'textarea[name=text]'
agent-browser --session cookout keyboard type "Can @tr" && agent-browser --session cookout screenshot /tmp/cookout-channel-box.png
agent-browser --session cookout find role button click --name "@triage-agent" && agent-browser --session cookout keyboard type "take the flaky test?"
agent-browser --session cookout find role button click --name "Send message" && agent-browser --session cookout wait --text "take the flaky test?" && agent-browser --session cookout snapshot
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "triage-agent") | .token' /tmp/cookout-built-seed.json) node app/main.ts inbox | jq -c '.items[] | [.message.id, .message.text, .reasons]'
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "grace") | .token' /tmp/cookout-built-seed.json) node app/main.ts inbox | jq -c '.items[] | [.message.id, .reasons]'
```

The screenshot shows the box under the messages with a `Mention suggestions` list holding `@triage-agent`. After `Send message` the `Messages` list ends with `@grace`, `Can @triage-agent take the flaky test?` and `0 replies`, and the box is empty. `triage-agent`'s inbox ends with that message and `["mention"]` (`[9,…]` on a fresh seed with nothing posted since); `grace`'s inbox doesn't have it.

## Create a channel in the web UI

On the line of the sidebar's `Channels` heading is a `+` button named `New channel`. It opens, under the channel list, a form named `New channel` with a `Name` field (required) and a `Description` field, each with its rules under it, and `Cancel` and `Create` buttons. `Create` creates the channel as `cookout channel create` does (any identity can, and the creator is subscribed, so its Subscribe toggle shows `Subscribed`), adds it to the channel list, closes the form and opens the channel. A refusal shows `Couldn't create the channel (<code>): …` under the field it concerns (the description's when only the description breaks its rules, the name's otherwise) and keeps what was typed. Logged in as `grace` (the "Log in to the web UI" recipe, same session):

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout find role button click --name "New channel"
agent-browser --session cookout find label "Name" fill "general" && agent-browser --session cookout find role button click --name "Create" && agent-browser --session cookout wait --text "channel_exists" && agent-browser --session cookout screenshot /tmp/cookout-new-channel-taken.png
agent-browser --session cookout find label "Name" fill "triage" && agent-browser --session cookout find role button click --name "Create" && agent-browser --session cookout wait --text "Welcome to #triage" && agent-browser --session cookout snapshot
```

The screenshot shows `Couldn't create the channel (channel_exists): The channel general already exists.` under `Name`, which still holds `general`. After the second `Create` the pane is `#triage` (`#/channels/triage`) and the `Channels` list is `#deploys`, `#general` and `#triage`. `pnpm screenshots --only new-channel` takes the open form in both themes.

## See a Webhook command call and call a Webhook command in the web UI

A message's data shows under its text as a block of JSON named `Data`. A Webhook command call message (text `/<command>`, data `{ command, data }`) shows only the data it called the Webhook command with, in a block named `Call to /<command>`, so a handler's result reply shows its `text` and its `Data`.

A person calls a Webhook command from a channel's message box. Typing `/` as the start of the box's text opens a list named `Command suggestions` of the Commands whose names start with what follows (`/schedule`, "Schedule a message with /schedule"), then the registered Webhook commands that do, each `/<name>` and its description (a Webhook command named like a Command is left out of the list); the arrow keys move the highlight, Enter or Tab picks it, Escape closes the list, and Enter sends nothing while it is open. A Webhook command is inline when its `Call /<command>` form would be exactly one text field (an object schema whose only property is a string with no `enum`, required or not): picking it completes the box to `/<command> ` with the caret at the end, as picking `/schedule` does, and sending `/<command> <text>`, picked or typed, calls it in the channel with `{ "<field>": "<text>" }`, the text after `/<command> ` verbatim, posting nothing as an ordinary message. A good inline call adds the call message and empties the box; a refused one opens `Call /<command>` with the text in its field and the refusal shown. Sending `/<command>` alone, or with only the space, opens its form, empty. Picking any other Webhook command puts a form named `Call /<command>` in place of the box, and so does sending `/<command> <text>` for it, with nothing filled in; Escape (Back) brings the box back with its text. The form is headed by `/<command>` and its description, and asks for the Webhook command's data from its JSON Schema: one field per property of an object schema, labelled with the property's name (a text box for a string, a number box for a number or integer, a checkbox for a boolean, a pick for an `enum`), required ones marked `required`, each property's `description` under it. A schema it can't draw as fields (no `properties`, a nested object, an array) gets a `Data` box for JSON instead. Enter in a field, or the `Call` button, calls the Webhook command in the channel; a good call adds the call message to the end of the channel and brings back an empty message box; `Cancel` brings it back without calling. A refused call keeps everything typed and shows an alert in the form, `Couldn't call /<command> (<code>): …`: each schema error whose path names a field shows under that field (and is read out as its description), and the rest are rows of a list named `Schema errors`. Text starting with `/` that names no Command or Webhook command, sent without picking one, posts as an ordinary message. A thread's reply box (on the thread page, in a channel's thread pane and in the Inbox's split view) lists the same Commands and calls the same Webhook commands (`/schedule` from it is in "Schedule a message with /schedule"): every Webhook command call from it is made as a reply in its thread, so the call message (`Call to /<command>`) and the Handler's result reply show in that thread, and the box comes back empty. A refused call from it shows in its own form and never in the channel's box; `Cancel` in its form brings back the reply box with its text as it was. With no Webhook commands registered, `/` suggests only `/schedule`.

On a fresh seed of the built server ("Open the web UI"), run "Register a Webhook command" against it (`deploy`, a required string `branch`, with `env $(cat /tmp/cookout-built.env)` in place of the dev env file), and register a Webhook command whose `branch` needs at least 3 characters; log in as `grace` ("Log in to the web UI", same session), open the seeded call's thread, then call both Webhook commands from `#deploys`'s box:

```sh
printf '{"type":"object","properties":{"branch":{"type":"string","minLength":3,"description":"The branch to patch"},"urgent":{"type":"boolean"}},"required":["branch"]}' > /tmp/cookout-hotfix.schema.json
env $(cat /tmp/cookout-built.env) node app/main.ts command add hotfix --url http://127.0.0.1:9/hotfix --schema /tmp/cookout-hotfix.schema.json --description "Patch a branch now"
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/deploys/threads/7" && agent-browser --session cookout wait --text "Rolled back to 1.4.1." && agent-browser --session cookout snapshot
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/deploys" && agent-browser --session cookout click 'textarea[name=text]'
agent-browser --session cookout keyboard type "/" && agent-browser --session cookout screenshot /tmp/cookout-command-suggestions.png
agent-browser --session cookout keyboard type "dep" && agent-browser --session cookout press Tab && agent-browser --session cookout keyboard type "main" && agent-browser --session cookout screenshot /tmp/cookout-command-inline-dark.png
agent-browser --session cookout eval 'localStorage.setItem("cookout-theme", "light")' && agent-browser --session cookout reload && agent-browser --session cookout wait 'textarea[name=text]' && agent-browser --session cookout screenshot /tmp/cookout-command-inline-light.png
agent-browser --session cookout click 'textarea[name=text]' && agent-browser --session cookout press End && agent-browser --session cookout press Enter && agent-browser --session cookout wait --text "0 replies" && agent-browser --session cookout screenshot /tmp/cookout-command-called-light.png
agent-browser --session cookout eval 'localStorage.setItem("cookout-theme", "dark")' && agent-browser --session cookout reload && agent-browser --session cookout wait --text "0 replies" && agent-browser --session cookout screenshot /tmp/cookout-command-called-dark.png
agent-browser --session cookout click 'textarea[name=text]' && agent-browser --session cookout keyboard type "/hot" && agent-browser --session cookout press Enter
agent-browser --session cookout keyboard type "x" && agent-browser --session cookout press Enter && agent-browser --session cookout wait '[role=alert]' && agent-browser --session cookout snapshot
agent-browser --session cookout screenshot /tmp/cookout-command-refused.png
```

The thread shows `@ada`'s `/rollback` with `Call to /rollback` `{"version": "1.4.1"}` as its parent message, and the reply `@rollback` `Rolled back to 1.4.1.` with its `Data` `{"status": "done", "version": "1.4.1"}`. Typing `/` shows `Command suggestions` with `/schedule Schedule a message` (highlighted), `/deploy Ship a branch`, `/hotfix Patch a branch now` and `/rollback`. `deploy`'s form would be one text field, so it is called inline: Tab completes the box to `/deploy ` with the caret at the end and focus kept, and typing `main` leaves `/deploy main` in the box (cookout-command-inline-dark.png and, after the switch to the light theme, which keeps the draft, cookout-command-inline-light.png). Enter calls it with `{"branch": "main"}` and posts nothing as an ordinary message: the `Messages` list ends with `@grace` `/deploy`, `Call to /deploy` `{"branch": "main"}` and `0 replies`, and the box is empty (cookout-command-called-light.png and cookout-command-called-dark.png). With `/hotfix` picked by Enter, calling it with `branch` `x` posts nothing; the form stays with `x` in `branch`, `must NOT have fewer than 3 characters` under it, and the alert `Couldn't call /hotfix (invalid_request): The data doesn't follow the schema of the command hotfix.` To see both themes, pick `Light` or `Dark` on the settings page ("Switch the theme and see the workspace") and take the screenshots again.

Then call `/deploy main` from the reply box of the seeded `/rollback` call's thread, post the Handler's reply as `deploy` (the admin, who owns the handler identity `command add` made, makes it an agent key), and see it come back in the thread:

```sh
THREAD=$(jq .messages.rollbackCall /tmp/cookout-built-seed.json)
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/deploys/threads/$THREAD" && agent-browser --session cookout wait --text "Rolled back to 1.4.1." && agent-browser --session cookout click 'aside textarea[name=text]'
agent-browser --session cookout keyboard type "/dep" && agent-browser --session cookout screenshot /tmp/cookout-reply-suggestions.png
agent-browser --session cookout press Tab && agent-browser --session cookout keyboard type "main" && agent-browser --session cookout press Enter && agent-browser --session cookout wait 'aside [aria-label="Call to /deploy"]'
DEPLOY=$(env $(cat /tmp/cookout-built.env) node app/main.ts agent-key create deploy reply | jq -r .token)
CALL=$(env $(cat /tmp/cookout-built.env) node app/main.ts thread get $THREAD | jq '.replies[-1].id')
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$DEPLOY node app/main.ts message post deploys "Deployed main." --reply-to $THREAD --seen $CALL
agent-browser --session cookout wait --text "Deployed main." && agent-browser --session cookout screenshot /tmp/cookout-reply-called-dark.png
agent-browser --session cookout eval 'localStorage.setItem("cookout-theme", "light")' && agent-browser --session cookout reload && agent-browser --session cookout wait --text "Deployed main." && agent-browser --session cookout screenshot /tmp/cookout-reply-called-light.png
```

Typing `/dep` in the thread's reply box shows `Command suggestions` above it with `/deploy Ship a branch` and no `/schedule` (cookout-reply-suggestions.png). Tab completes it to `/deploy `, and Enter on `/deploy main` calls `deploy` as a reply in the thread: `thread get` lists `@grace`'s `/deploy` with data `{"command":"deploy","data":{"branch":"main"}}` after `Rolled back to 1.4.1.`, `#deploys` gains no top-level message, and the reply box is empty. `deploy`'s reply `Deployed main.` shows under it in the thread as it is posted, and the thread summary in `#deploys` says `3 replies` (cookout-reply-called-dark.png and cookout-reply-called-light.png).

## Schedule a message with /schedule

A channel's message box schedules a message with the `/schedule` Command; Send has nothing else beside it but the attach button. Typing `/` as the start of the box lists `/schedule` (`Schedule a message`) first in `Command suggestions`, highlighted, then the registered Webhook commands, and narrows as you type (`/sc` keeps it, `/x` drops it); the keys are those of "See a Webhook command call and call a Webhook command in the web UI". Picking `/schedule` (Enter, Tab or a click) completes the box to `/schedule ` with the caret at the end. Sending text that is `/schedule`, or starts with `/schedule ` (Enter or Send), posts nothing: it opens the `Schedule a message` dialog (once or recurring, time zone, the next 3 runs) with `Text` set to what follows `/schedule `. `Schedule` clears the box and confirms it in place (`Scheduled. Its next run is …`); `Cancel` closes the dialog with the box's text as it was and focus back in it; a refusal shows in the dialog. `/schedules` or any other `/word` naming no Command or Webhook command posts as an ordinary message. A thread's reply box (on the thread page, in a channel's thread pane and in the Inbox's split view) lists `/schedule` the same way, first and highlighted, then the Webhook commands, and sending `/schedule` from it opens the same dialog, which schedules a top-level message in the thread's channel, never a reply, and says so (`Posts as you in #<channel>, not in this thread, as a new message each time.`): `Schedule` clears the reply box, posts nothing in the thread or the channel, and confirms it under the reply box; `Cancel` leaves the reply box's text as it was, with focus back in it; a refusal shows in the dialog. On a fresh seed of the built server ("Open the web UI"), logged in as `grace` ("Log in to the web UI", same session):

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout click 'textarea[name=text]'
agent-browser --session cookout screenshot /tmp/cookout-schedule-box.png
agent-browser --session cookout keyboard type "/" && agent-browser --session cookout eval 0 && agent-browser --session cookout screenshot /tmp/cookout-schedule-list.png
agent-browser --session cookout press Enter && agent-browser --session cookout keyboard type "Standup in 5" && agent-browser --session cookout eval 0 && agent-browser --session cookout press Enter
agent-browser --session cookout eval 'for (const [type, value] of [["date", "2099-06-01"], ["time", "09:30"]]) { const input = document.querySelector(`[role=dialog] input[type=${type}]`); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); }'
agent-browser --session cookout wait --text "1 Jun 2099, 09:30" && agent-browser --session cookout screenshot /tmp/cookout-schedule-dialog.png
agent-browser --session cookout find role button click --name "Schedule" && agent-browser --session cookout wait --text "Scheduled. Its next run is" && agent-browser --session cookout screenshot /tmp/cookout-schedule-saved.png
env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 node app/main.ts schedule list general | jq -c '.scheduledMessages[] | [.text, .at, .timeZone]'
env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 node app/main.ts message list general | jq -c '[.messages[].text]'
```

`agent-browser` can drop the first `press` that follows `keyboard type` (the text lands, the key doesn't), so an `eval 0` goes between them; its `fill` doesn't reach a date or time input, so the dialog's `Date` and `Time` are set through the input's own value setter. The first screenshot shows the box with only the attach button and Send beside it. The second shows `Command suggestions` over the box with `/schedule` `Schedule a message`, highlighted, then `/rollback` `Roll back to a version`. Enter leaves `/schedule ` in the box; typing and Enter open `Schedule a message` with `Text` `Standup in 5`, `Once` chosen, and, once the date and time are set, `Mon, 1 Jun 2099, 09:30`. `Schedule` empties the box and shows `Scheduled. Its next run is Mon, 1 Jun 2099, 09:30 (Europe/London).` (in the browser's time zone); `schedule list general` prints `["Standup in 5","2099-06-01T08:30:00.000Z","Europe/London"]`, and `#general`'s messages are the seed's four, none from the schedule. `pnpm screenshots --only schedule` takes the dialog, reached by sending `/schedule …`, in both themes.

## Find lines covered only sometimes

`pnpm coverage:unstable [N]` runs the Vitest suite with coverage N times (5 by default, at least 2), one run after another, and prints each line covered in some runs but not all, as `<file>:<line> covered in <k> of <N> runs, reached by <test files>`, then a `RESULT:` line: `RESULT: PASS` when there are none. Such a line is what fails the coverage floor at random on a change that never touched it: only a racy test reaches it. The test files it names are the ones whose own coverage reached the line in any of the runs. Vitest already takes coverage once per test file and merges it; the script keeps each file's raw coverage before Vitest deletes it (`scripts/lib/coverage-by-test.ts`) and, after the last run, converts it for the unstable lines' files alone. It first waits while the machine's 1-minute load average is above 20, and it waits for the same machine-wide lock as `pnpm check`. A full run takes N times the suite (about 7 minutes each on 4 cores). Fix each line it names through the module's interface: a test that reaches it every run, or the racy test made to wait for the event it reads (reproduce a missing wait with `pnpm web:slow`, above).

## Run the web tests

The web tests (`app/modules/routes/tests/`, the `web` Vitest project) render `CookoutApp` in jsdom against a real `cookout serve` per test file, which the project's environment, `scripts/web-test-environment.ts`, starts before the file's first test and stops after its last, with the page served from its address. A test looks links, buttons and alerts up through `regions.ts` (`inSidebar`, `inPane`, `inThread`, `inProfile`, `inTopBar`) and `alerts.ts` (`alertSaying`, `alertsShown`), and the browser tests through `app/modules/routes/tests/browser/regions.ts`: the region-lookups lint rule (`lint/rules/region-lookups.js`) fails a page-wide lookup. A test that rotates a token mid-test builds its view with `revocableView`, so only the requests under test go out as the revoked identity; run them alone with `node_modules/.bin/vitest run --project web`. jsdom keeps no cookies, so there the board sends the human's token itself.

The browser tests (`app/modules/routes/tests/browser/*.browser.test.ts`) are Playwright in headless Chromium: `playwright.config.ts`'s global setup (`scripts/browser-test-server.ts`) builds the web UI as production does (`vite build`, unminified, with inline source maps, and with the probe's script ahead of the app's when `COOKOUT_BROWSER_PROBE=1`), runs `app/dev.ts start --web <that build>` (a fresh `cookout serve` serving the built files itself, as the live board does) and hands the tests its URL and the admin's web session, redeemed from its `loginLink`, as `COOKOUT_URL` and `COOKOUT_TOKEN`. The build (`scripts/lib/web-build.ts`) is kept in a `cookout-web` folder in node_modules' `.cache`, keyed by a hash of every file it reads (`app/` outside its test folders, `public/`, `index.html`, `vite.config.ts`, `package.json` and the lockfile) and of the stylesheet Tailwind generates from every file it scans, test files among them, so a run builds again only when the web sources changed or a test file adds a Tailwind class no web source uses, and says so in one stderr line. The dev server (`--probe`) and the build put the probe on the page with the one Vite plugin, `probePlugins` from the probe module's `server.ts`. Browser coverage (`pnpm browser:coverage`) maps the bundle back to each source file through its source map; a file that only re-exports leaves nothing in the bundle, so the coverage map doesn't hold it, and a change to one runs every browser test. They log in through the form with the real session cookie. A test that moves the clock runs on a dev cookout of its own: `clock.ts`'s `ownCookout` fixture starts one (`startDevCookout` from `scripts/lib/dev-cookout.ts`, serving the same build, which the global setup names in `COOKOUT_WEB_FOLDER`), points the test's page and clients at it, moves its clock with `daysPass` and stops it when the test ends, since days passing on the shared server would expire the other tests' sessions and Webhook command tokens and raise nudges in their inboxes. No browser test depends on run order. The own-clock lint rule (`lint/rules/own-clock.js`) fails any other browser test file that calls `moveClockForward`. Move the days before the page opens its live stream: each step of a moved clock wakes an open stream's heartbeat. Install the browser once, then run them (`pnpm check` runs them as its `browser` job):

```sh
pnpm exec playwright install --only-shell chromium
pnpm -s browser
```

The Release workflow, the gate, runs every browser test exactly once on the commit it releases, split across its six jobs `browser 1/6` to `browser 6/6`, so each finishes well inside the jobs' 5-minute limit; `pnpm check --job=browser --shard=1/6` runs one shard here. A local `pnpm check` runs only the ones the branch reaches, from the files it changed against origin/v1 ([ADR](adr/0092-local-check-runs-only-the-browser-tests-a-branch-reaches.md)): each changed browser test file, and each browser test whose imports reach a changed file in dependency-cruiser's module graph. It runs them all when a changed file is part of the cookout the tests drive (anything `app/dev.ts`, `app/web.tsx` or `scripts/browser-test-server.ts` imports, so any view or server change), when a changed file isn't in the graph (`index.html`, `package.json`, `playwright.config.ts`, CSS and the like; docs, changesets, `.github/`, `lint/` and `lint-baseline.json` aside), or when it can't list the changed files or build the graph, and says why on stderr. A change to a file on `scripts/lib/test-selection.ts`'s list (the root configs, the lockfile, the testing module, and the test environments, servers and containers under `scripts/`) runs them all and every unit test too, and a docs-only change runs none ([ADR](adr/0113-a-local-check-runs-only-what-the-change-reaches-and-never-repeats-the-hook.md)). When it skips any, it names them in one line before its verdict, `skipped: the browser tests this branch doesn't reach (<n> of <total> files: <names>), which CI runs as the Release workflow's browser job. Run it here on purpose with pnpm browser.` A branch changing only scripts, for example, runs none; one changing `relay.ts` runs the tests that import it. `pnpm check --job=browser` always runs them all.

## Other checks

- `pnpm pack:smoke` proves the published package works (the Release workflow runs it as its `pack smoke` gate job, before it publishes or deploys): it builds with tsdown and Vite, packs `@ai-hero/cookout`, installs the tarball in a temp directory, and drives `cookout serve` (its refusal without `COOKOUT_SECRETS_KEY`, its health check and the web UI at `/`), with no `COOKOUT_ADMIN_TOKEN`: it redeems the setup link the first boot prints for the admin's web session, which the CLI sends, and checks a restart prints none. It also drives `cookout whoami` and `@ai-hero/cookout/sdk` from there. Nothing is published.
- `pnpm published-client` proves the newest published client still works against this commit's server (the Release workflow runs it as its `published client` job, before it publishes), so removing a response field too early fails ([ADR 0076](adr/0076-removing-a-response-field-takes-two-releases.md)). It installs `@ai-hero/cookout` at the version `npm view @ai-hero/cookout version` prints into a temp directory (the tarball is cached by version, in published-client under node_modules' cache directory), starts `app/dev.ts start`, and points the published `cookout` at it with `COOKOUT_URL`, with no harness variables and no Login. Through it, an agent joins (`join --print-env`), posts, is replied to, reads its inbox, acks, and watches for one mention; the admin adds and calls a Webhook command, then deactivates and reactivates the agent. Any non-zero exit fails it, including a `bad_response` from the published client's response validator. Last, its canary deactivates an agent with the field `identity` dropped from the answer (`scripts/drop-deactivate-identity.ts`, preloaded into the published CLI) and fails unless the published client refuses it. A change that has to break old clients on purpose adds a reviewed opt-out to `scripts/published-client-opt-outs.json`: `{ "step": "deactivate", "version": "0.2.1", "date": "YYYY-MM-DD", "reason": "why, with the ticket" }`. That step then runs with this commit's `cookout` instead. An opt-out holds only for the published version it names: once a newer version is published, the check refuses it until it is removed.
- The SDK's public surface is pinned by `api/sdk.api.md`. After a deliberate change to it, run `pnpm api:write` and commit the report.
- To run the server alone on a file you keep: `COOKOUT_SECRETS_KEY=<32 bytes as hex> node app/main.ts serve --port 3000 --db cookout.db`, with the same key on every start. While there is no admin, the boot prints a setup link: open it to become the first admin, or redeem it with `scripts/link-session.ts` for a session the CLI takes as `COOKOUT_TOKEN` ("Open the web UI"). Later, `cookout admin login-link <name> --db cookout.db` prints a login link for any person.

## Deliver a call to the example handler

After "Start it", register a Webhook command whose URL is the example handler (`packages/handler-example`) on a free port, start the handler with the Webhook command's secret (the fourth line as a background command), and call it:

```sh
printf '{"type":"object","properties":{"branch":{"type":"string"}},"required":["branch"]}' > /tmp/cookout-ship.schema.json
env $(cat /tmp/cookout-dev.env) node app/main.ts command add ship --url http://127.0.0.1:48787/webhook --schema /tmp/cookout-ship.schema.json | jq -r '"COOKOUT_COMMAND_SECRET=\(.secret)"' > /tmp/cookout-ship.env
env $(cat /tmp/cookout-dev.env) node app/main.ts channel create ships
env $(cat /tmp/cookout-dev.env) $(cat /tmp/cookout-ship.env) HOST=127.0.0.1 PORT=48787 node packages/handler-example/app/main.ts > /tmp/cookout-handler.log 2>&1
env $(cat /tmp/cookout-dev.env) node app/main.ts command call ship --channel ships --data '{"branch":"main"}'
cat /tmp/cookout-handler.log
```

The call prints `{ messageId, threadId }` at once. In the background the server POSTs `{ command, data, channel, threadId, token, callId }` to the URL, signed in the `cookout-signature` header with the lowercase hex HMAC-SHA256 of the raw body, keyed with the Webhook command's secret (the scheme in `packages/handler-example/README.md`). The handler logs `call call_… of ship on thread …: 202` only for a signed call, then replies `/ship is done.` in the call's thread with data `{ received: { branch: "main" } }` (`thread get <threadId>`); a bad signature gets 401 and no line. With `"failFirst":true` in the data the first delivery logs `: 503` and the retry `: 202`. With the handler stopped, a call still answers 202 and the dev log gets a `WARN` line `An attempt at the webhook delivery call_… failed.` per attempt. The server retries 5 times with the same `callId`, waiting `COOKOUT_WEBHOOK_RETRY_DELAY_SECONDS` (default 10) and then `COOKOUT_WEBHOOK_RETRY_FACTOR` (default 2.3) times longer each time, about 8 minutes in all; start it with `COOKOUT_WEBHOOK_RETRY_DELAY_SECONDS=1 COOKOUT_WEBHOOK_RETRY_FACTOR=1` to see it in seconds. After the last failure the `ship` handler identity replies in the call's thread `The delivery of /ship to its handler failed after 5 retries.` (`thread get <threadId>`). `COOKOUT_WEBHOOK_TIMEOUT_SECONDS` (default 5) bounds each attempt. Pending deliveries are stored: stop the server (Ctrl-C) mid-backoff and start it again on the same `COOKOUT_DB`, and it resumes them on the same backoff with the same `callId` (the body carries a new Webhook command token).

## Version a release with Changesets

Changesets sets the version and CHANGELOG.md of `@ai-hero/cookout`. The private packages are never versioned.

A changeset is optional: write one with `pnpm changeset` only when a change has something to tell users, and no check asks for one (decided by Matt on 2026-11-25, board thread 5153, #648). Only CI publishes, from the Version Packages pull request ([ADR 0050](adr/0050-the-cli-is-published-to-npm.md)). Never run `pnpm release`, `changeset publish` or `npm publish`. To prove the setup without changing anything, add a sample changeset on a throwaway branch, check the plan, version it, then discard the branch:

```sh
git checkout -b changeset-dry-run
printf -- '---\n"@ai-hero/cookout": minor\n---\n\nA sample changeset for the dry run.\n' > .changeset/dry-run.md
pnpm changeset status --verbose
pnpm run version
cat CHANGELOG.md
git status --short
git checkout -- package.json .changeset
rm -f CHANGELOG.md .changeset/dry-run.md
git checkout -
git branch -D changeset-dry-run
```

`pnpm changeset status --verbose` lists only `@ai-hero/cookout -> 0.1.0`. `pnpm run version` consumes the changeset, bumps `package.json` to 0.1.0, and writes a CHANGELOG.md with a `## 0.1.0` section under `### Minor Changes`. `git status --short` shows only `package.json`, the new CHANGELOG.md and the consumed changesets (the dry run's and the first-release changeset), so `packages/e2e` and `packages/handler-example` stay at 0.0.0. With no changeset, `pnpm changeset status` exits 1 ("Some packages have been changed but no changesets were found"), which is expected during the v1 build.

The release workflow, `.github/workflows/release.yml`, passes `actionlint` (for example `docker run --rm -v "$PWD:/repo" --workdir /repo rhysd/actionlint:latest`). Its publish step runs whenever the chosen commit's version isn't on npm yet, even with changesets pending (`scripts/release-publish.ts`, docs/adr/0151), and has no npm token: it publishes by trusted publishing. `npm pack --dry-run` after `pnpm build` lists what would ship: `dist`, `docs/agents.md`, `skills`, README.md and package.json.

## Reply as the handler with the Webhook command token

Each delivery's `token` is a Webhook command token: it posts as the Webhook command's handler identity (an agent named after the Webhook command), only replies in that call's thread, for 24 h after the call. After "Deliver a call to the example handler", point a Webhook command at any receiver that prints the body it gets, call it, and post with the token it was sent (`TOKEN` and `THREAD` from the printed body):

```sh
curl -s -X POST "$COOKOUT_URL/v1/messages" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d "{\"channel\":\"ships\",\"replyTo\":$THREAD,\"text\":\"shipped main\"}"
curl -s -X POST "$COOKOUT_URL/v1/messages" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"channel":"ships","text":"top-level"}'
curl -s "$COOKOUT_URL/v1/channels" -H "Authorization: Bearer $TOKEN"
env $(cat /tmp/cookout-dev.env) node app/main.ts inbox
```

The reply is 201 with `author.name` the Webhook command's name. The top-level message and every other route get 403 `outside_command_thread`, as does a reply in another thread or channel. The caller started the thread, so follows it: their inbox lists the reply with the reason `followed-thread`. After 24 h the token gets 401 `token_expired` (the SDK test `command-token.test.ts` moves the test clock to show it).

## See messages from others arrive live

The web UI keeps the all-channels feed open (`GET /v1/events?channels=all`, an `EventSource` that sends the session cookie) once a logged-in view first loads, so a message another identity posts joins the open channel or thread without a reload; a reply also bumps its top-level message's reply count in the channel. A message in a channel the loaded channel list doesn't have (one created since it loaded) reloads the list, so that channel joins it. On a fresh seed of the built server ("Open the web UI" and "Log in to the web UI", logged in as `grace`), open `#general`, post as `ada` with the CLI, then open the thread and post a reply as `triage-agent`:

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout wait --text "Lunch at 12:30."
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "ada") | .token' /tmp/cookout-built-seed.json) node app/main.ts message post general "Standup moved to 10."
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "ada") | .token' /tmp/cookout-built-seed.json) node app/main.ts message post general "Fixed it." --reply-to $(jq .thread /tmp/cookout-built-seed.json)
agent-browser --session cookout wait --text "Standup moved to 10." && agent-browser --session cookout snapshot
agent-browser --session cookout find text "4 replies" click && agent-browser --session cookout wait --text "Fixed it."
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "triage-agent") | .token' /tmp/cookout-built-seed.json) node app/main.ts message post general "Re-ran it: green." --reply-to $(jq .thread /tmp/cookout-built-seed.json)
agent-browser --session cookout wait --text "Re-ran it: green." && agent-browser --session cookout snapshot
```

Without a reload, the `#general` snapshot's `Messages` list ends with `@ada` and `Standup moved to 10.`, and the thread's first message now says `4 replies` (3 on the seed, plus `Fixed it.`). The thread's `Replies` list then ends with `@ada` `Fixed it.` and `@triage-agent` `Re-ran it: green.`. Stores read the stream through the `live` module (`app/modules/live/`), the one owner of `EventSource`, which checks each event with the SDK's `parseEvent` and drops one that doesn't match the protocol.

The same feed carries the board's other changes. A Webhook command registered (`cookout command add`) joins the `/` suggestions. Deleting a channel (`DELETE /v1/channels/<name>` as an admin) drops it from the sidebar, and a page open on it goes to the Inbox with a `#<name> was deleted` notice. An agent's owner and admins also hear each join, leave and revoke of its agent session, so its profile lists the session again; a session that expires drops out within a second of its expiry.

## See unread counts in the sidebar

The sidebar's channel list shows each channel's unread messages for whoever is logged in, from their inbox (`GET /v1/inbox`, the `unread` module, `app/modules/unread/`): unread is at two levels (#152): for you (a mention, or a reply in a thread you started) and activity (the rest). A channel with any is bold, with the count of what is for them in a pill in the accent colour; its activity count is read out only, counted apart (a screen reader hears `2 unread` and `1 for you`). The `Inbox` link above does the same for the whole inbox. Each new inbox item on the live stream raises a count without a reload; each new read position drops what it covers, so opening the channel clears its top-level messages and opening a thread clears its replies. On a fresh seed of the built server ("Open the web UI" and "Log in to the web UI", logged in as `grace`), post to `#deploys` as `ada`, one message mentioning `grace`, then open `#deploys`, go to the Inbox, and open the thread in `#general`:

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/" && agent-browser --session cookout snapshot
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "ada") | .token' /tmp/cookout-built-seed.json) node app/main.ts message post deploys "@grace can you check the 1.4.2 rollout?"
env $(cat /tmp/cookout-built.env) COOKOUT_TOKEN=$(jq -r '.identities[] | select(.identity.name == "ada") | .token' /tmp/cookout-built-seed.json) node app/main.ts message post deploys "Rollback plan is in the doc."
agent-browser --session cookout wait 1000 && agent-browser --session cookout snapshot && agent-browser --session cookout screenshot unread.png
agent-browser --session cookout find text "#deploys" click && agent-browser --session cookout wait --text "Rollback plan is in the doc."
agent-browser --session cookout click 'a[href="#/inbox"]' && agent-browser --session cookout wait 1000 && agent-browser --session cookout snapshot
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general" && agent-browser --session cookout find text "3 replies" click && agent-browser --session cookout wait --text "Thanks, both of you."
agent-browser --session cookout open "http://127.0.0.1:3000/#/" && agent-browser --session cookout wait 1000 && agent-browser --session cookout snapshot
```

The first snapshot's `Channels` list has `#deploys` and `#general` bold, each with its unread count, matching her seeded inbox (`inbox` as `grace`, as in "Open a channel"): the `deploys` top-level messages are activity, and in `#general` `ada`'s reply in the thread is activity while `mentionOfGrace` is for her, so `#general` has a pill. Without a reload, the second has `#deploys`' count up by two and a pill for the new mention. After opening `#deploys` its link is `#deploys` again, no longer bold, while `#general` keeps its count. After opening the thread, `#general` drops the reply, as the thread view acks replies only, and keeps the pill for `mentionOfGrace`, a top-level message. A message that arrives live while its channel or thread is open counts as read: the open view acks it as it arrives, so the counts in every tab stay clear (board question #467, decided 2026-11-23 in #87).

### Mark a message unread

Every message's actions menu (right-click the message, or its `More actions` button) has `Mark unread`, whose tooltip reads `Mark unread (Alt-click)`. It marks that message unread with everything after it in its thread or channel (`POST /v1/read-positions/unread`): the `New` line moves above it, its channel's count in the sidebar shows them, and they are back in the Inbox, in every open tab. An Alt-click (Option-click on macOS) on a message does the same at once, in a channel, the thread panel or an Inbox conversation, and focuses and selects nothing; an Alt-click on a link, button or reaction inside the message does only what that element does, and a plain click marks nothing. A refused one shows an alert saying why. Still logged in as `grace`, open `#deploys` and Alt-click its `Deployed 1.4.0.` message (agent-browser can't hold Alt through a click, so dispatch it):

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/deploys" && agent-browser --session cookout wait --text "Deployed 1.4.0."
agent-browser --session cookout eval '[...document.querySelectorAll("article")].find((a) => a.textContent.includes("Deployed 1.4.0.")).dispatchEvent(new MouseEvent("click", { altKey: true, bubbles: true }))'
agent-browser --session cookout wait 1000 && agent-browser --session cookout snapshot
```

The snapshot has a separator named `New` just above `Deployed 1.4.0.`, and `#deploys` in the sidebar bold with its count; `inbox` as `grace` from the CLI lists it again. `app/modules/routes/tests/alt-click-unread.test.tsx` drives the feed, the thread panel, a link and a plain click.

## See the web UI in both themes

```sh
pnpm screenshots
```

It takes every standard screen in the light theme, then every one in the dark theme. For each theme it starts a fresh `app/dev.ts start` (as "Start it" does, so on the adjustable clock), seeds it as "Seed it" does and logs in as `grace` and as the admin in headless Chromium, so both themes start from the same seed and each pair shows the same state, even after a screen reads a thread: `inbox`, `inbox-nudge` (the inbox with the nudge row the nudge job raises under `For you` for `grace`'s quiet thread; it is taken after every other screen of its theme, once that board's clock has moved 3 days on, in a fresh login), `inbox-offer` (the admin's inbox with the Deactivation offer the offer job raises under `For you` about a person quiet for 30 days, once the clock has moved on to 30 days), `inbox-deactivated` (`grace`'s inbox with the entry about `triage-agent`, the agent she owns, deactivated after 90 days with no activity, under `For you`, taken last, once the clock has moved on to 90 days), `channel` (`#general`), `channel-hover` (`#general` with `grace`'s `Lunch at 12:30.` focused, showing its hover buttons and `Close`), `attachments` (`#design`, where `ada` posts two PNGs with a text file between them once the board is seeded: their thumbnails and the file chip), `attachment-full` (the first PNG opened at full size from its thumbnail, with the image viewer's `1 / 2` counter and Next image arrow), `thread` (`general`'s seeded thread), `identity-card` (that thread with `@triage-agent` focused in a reply, opening its card), `identity-card-person` (`#general` with the `@grace` mention focused, opening a person's card), `people`, `profile` (`release-bot`, which the run gives a trigger URL, so it shows `Wakes on mention`), `wakes-on-mention` (the same profile, waiting for that line), `unreachable` (`rollback`, whose trigger URL refuses the connection, mentioned once in `#general`: the red dot and `Unreachable: …`), `admin-profile` (`release-bot` seen as the admin, with `Deactivate` and `Transfer`), `admin-deactivated` (the deactivated `old-deploy-bot` seen as the admin, with `Reactivate`), `confirm` (the admin's `Deactivate @release-bot?` dialog over `release-bot`'s profile), `settings` (`#/settings`), `new-channel` (`#general` with the sidebar's new channel form open) `narrow` (600 px wide with the sidebar open), `closed-threads` (`#deploys`, whose `deployed` and `rollbackCall` threads `grace` closes once the board is seeded, folded into `2 closed threads`), `closed-thread` (the closed `rollbackCall` thread's panel, with its `Closed by @grace` bar and `Reopen`), `sidebar-narrowest` and `sidebar-widest` (`#general` with the sidebar's edge focused and Home or End pressed; the width is kept for the rest of the run) and `collapsed` (`#general` with the sidebar collapsed to its rail; it comes last, as the collapse is kept for the rest of the run). Each is a file `<screen>-<theme>.png`, such as `thread-dark.png`, in a new temporary folder whose path is the last line it prints; read the PNGs from there. After each theme it stops that dev cookout, which deletes its database, leaving nothing running. `--only <screen>` (repeatable) takes only those screens, and `--out <dir>` writes to that folder instead:

```sh
pnpm -s screenshots --only thread --only narrow --out /tmp/cookout-shots
```

A screen whose text doesn't show within 15 s, or whose page throws, is listed on stderr as `<screen>-<theme>: <reason>`, and the command exits 1 after taking the rest. The screens and the text each waits for are `SCREENS` in [scripts/lib/screenshots.ts](../scripts/lib/screenshots.ts). Playwright needs Chromium once per machine, as in "Run the web tests".

## Switch the theme and see the workspace

The look is Vercel-like and neutral with small pops of colour: sans text, mono only for times and channel names. Its colours are design-system tokens in `app/modules/design-system/styles.css`: dark by default, light under `data-theme="light"` on the page's root, and light under `prefers-color-scheme: light` unless `data-theme="dark"`. The sidebar's `Settings` link opens the settings page (`#/settings`), a region named `Settings` with a section each, only about you (#1041): `Account` (your display name, `Set avatar` and `Send a login link`), `Appearance` (the `Theme` choice and the Display switches) and `Sessions`; each heading links to its own section (`#/settings/account`, `#/settings/appearance`, `#/settings/session`), and opening such a link puts the focus on that heading. An old link lands on the section that has its part now, replacing the address: `#/settings/theme` and `#/settings/display` on `#/settings/appearance`, and `#/settings/profile` and the removed `#/settings/agents` on `#/settings/account`. `Theme` is a group of radios, `System`, `Light` and `Dark`: a choice applies at once, is kept in the browser's local storage (`cookout-theme`), and is applied before the first paint by `public/assets/theme.js` (the CSP allows no inline script); `System` removes it, so the theme follows the operating system with no script. Each author has an avatar of their initials in one of eight hues hashed from the name, the same on every screen: a circle for a human, a rounded square with a badge and an `agent` tag for an agent (from `GET /v1/identities`; an author no longer listed is an agent if the message carries an owner). In a message box, Enter sends, Shift+Enter starts a new line, and while the `@` (or, in a channel's box, `/`) suggestions show, the arrow keys move the highlight, Enter or Tab picks it and Escape closes the list; a hint line under the box says how to send and mention. `pnpm screenshots` takes the workspace in both themes ("See the web UI in both themes"). By hand, logged in as `grace` (the "Log in to the web UI" recipe, same session), pick `Light` or `Dark` in `Settings`:

```sh
agent-browser --session cookout find role link click --name "Settings" && agent-browser --session cookout find text "Light" click && agent-browser --session cookout screenshot /tmp/cookout-settings-light.png
```

Each screenshot shows the sidebar on the left (on the narrow one, over the page once opened). After `Light`, the page turns light at once, and a reload keeps it light.

## Read the inbox in the web UI

The inbox is the homepage: `#/`, no hash, any hash no page has, and the `cookout` name at the top of the sidebar (a real link, so Cmd/Ctrl-click opens a new tab) all open it, while a link to a channel, thread or message still opens that page. The sidebar's `Inbox` link (`#/inbox`) opens the logged-in human's inbox, headed `Inbox` with the muted line `Mentions, threads you follow, and channels you subscribe to`. It lists rows, not messages: one per thread (all its unread replies) and one per channel (all its unread top-level messages), grouped by the `unread` store from the same query as the API (`GET /v1/inbox`). First `For you` with how many rows it holds (a level-2 heading) and a list named `For you` of the rows with a mention or a reply in a thread they started, then `Activity` and a list named `Activity` of the other rows, each newest first by its latest message and shown only when it has rows; with none it says `You're all caught up.` Then an `Earlier` divider and a list named `Earlier` of the read rows, grouped the same way and newest first, from the inbox history (`GET /v1/inbox/history`), a page of 50 messages at a time: the full-width `Show earlier` button (a spinner and `Loading…` while it reads) merges the next page into the rows already shown, so a thread never shows twice, and `That's everything.` shows at the end; with none it says `Nothing read yet.` `pnpm screenshots --only inbox --only inbox-more --only inbox-loading` takes the inbox, its `Show earlier` button and the button loading, in both themes (the last two pretend the history has an older page). Each row is a link leading with its strongest reason, worded for a person (`Mentioned you`, then `Replied to you`, then `New reply in a thread you follow`, then `New in #general`; in the accent colour for a For you row), then its latest message's author's avatar and name, `posted in` or `replied in a thread in`, the channel in mono, `N new` when more than one of its messages is unread, and a short time (`just now`, `5m ago`, `2h ago`, `3d ago`); for a thread a muted `re:` line with the start of its top-level message, or with its Thread title when it has one (as typed, live as it is set, changed or cleared), which a titled top-level message's row shows too; up to two lines of the latest message's text, each `@` mention styled (the reader's own in the mention colour). A For you row has an accent dot, an Activity row a muted dot, both with a bold name; a read row is muted. The Inbox is a split view: a thread's row links to its address in the Inbox, `#/inbox/<channel>/<thread>`, which selects it (the row is highlighted and its link marked as the current page; the sidebar's `Inbox` link stays active), and its conversation shows beside the list in a column named `Conversation`: a header with `Conversation`, the channel in mono and an `Open thread` link to `#/channels/<channel>/threads/<thread>`, then the thread's first message, then `N earlier replies` (the replies up to the reader's read position when the conversation opened; clicking it shows them in place), then the unread replies in full, rendered as the thread panel renders them, with new replies arriving live. With nothing selected the column says `Pick a conversation`; an address whose thread doesn't exist says `Nothing here` there, beside the list. Opening a thread's conversation reads nothing: once it has been on screen for 2 s with the tab visible and the window focused, it acks its newest message. A background tab, another window in front, or selecting another row before then leaves it unread, and the 2 s start again on return; a reply arriving live restarts them, and the next ack covers it. A reply of your own arriving in it, or the header's `Mark read` button (named `Mark conversation read`, so a screen reader tells it from an offline alert's `Mark read`), reads it at once and shows `Marked as read` with an `Undo` button for 5 s; `Undo` marks it unread from its first message that was unread when the row was selected, putting the row back. The header's `Mark unread` does the same (from the newest message if the row was already read), and while the row stays selected the 2 s rule doesn't read it again. Check the timing with `inbox` as the reader through the CLI: its replies are still listed a second after selecting the row, and gone after 2 s. Opening the thread from its channel still reads it at once. A row read while selected stays in its section, muted and without its `N new`, until another row is selected, and only then moves to Earlier. Under 768 px the conversation replaces the list, with a back arrow (`Back to the inbox`) to `#/inbox`. A channel's row links to `#/inbox/<channel>`, which selects it the same way: its conversation has a header with `Conversation`, the channel in mono and an `Open in #<channel>` link to `#/channels/<channel>`, then the one top-level message just before the row's first post (none when that post is the channel's first), a `New` line, and the row's posts, with new posts in the channel arriving live and joining the row. It reads by the same rule as a thread's conversation, with the same `Mark read`, `Mark unread` and `Undo`: the ack is of the row's newest post, which reads every top-level message up to it, and a reply of your own sent from its box reads it at once; the row stays put while selected. A read channel row selected from `Earlier` shows every post it holds. An address whose channel has been deleted (or has no posts in the Inbox) says `Nothing here` beside the list. `pnpm screenshots --only inbox-thread --only inbox-narrow --only inbox-channel --only inbox-marked` takes the seeded thread selected, wide and at 600 px, the seeded `#deploys` row selected, and the thread with `Marked as read` and `Undo` after clicking `Mark read`, in both themes. Both follow the live stream: a new message joins its row (its latest line and count change and it moves to the top of its section) or adds one, and a read position from any session of the same identity, such as another tab acking by opening a channel, moves the rows it covers to Earlier in every open tab without a reload.

On a fresh seed of the built server ("Open the web UI" and "Log in to the web UI"), post 52 mentions of `grace` from the CLI as `ada`, have `grace` ack the fiftieth (which reads every top-level message in `general` up to it), then post two more:

```sh
jq -r '.identities[] | select(.identity.name == "ada") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-built-seed.json > /tmp/cookout-built-ada.env
jq -r '.identities[] | select(.identity.name == "grace") | "COOKOUT_TOKEN=\(.token)"' /tmp/cookout-built-seed.json > /tmp/cookout-built-grace.env
for i in $(seq 1 52); do
  id=$(env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 $(cat /tmp/cookout-built-ada.env) node app/main.ts message post general "@grace build $i is green" | jq .message.id)
  if [ "$i" = 50 ]; then env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 $(cat /tmp/cookout-built-grace.env) node app/main.ts ack "$id"; fi
done
env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 $(cat /tmp/cookout-built-ada.env) node app/main.ts message post general "@grace can you review the rollout notes?"
env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 $(cat /tmp/cookout-built-ada.env) node app/main.ts message post general "@grace standup moved to 10:30"
```

Then, logged in as `grace` in the dark theme, screenshot the inbox, its foot before and after `Show earlier`, then the same in the light theme:

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/inbox" && agent-browser --session cookout wait --text "standup moved to 10:30" && agent-browser --session cookout snapshot
agent-browser --session cookout screenshot /tmp/cookout-inbox-dark.png
agent-browser --session cookout eval '{ const a = document.querySelector("section[aria-label=Inbox]"); a.scrollTop = a.scrollHeight; }' && agent-browser --session cookout screenshot /tmp/cookout-inbox-more-dark.png
agent-browser --session cookout find role button click --name "Show earlier" && agent-browser --session cookout wait --text "That's everything."
agent-browser --session cookout eval '{ const a = document.querySelector("section[aria-label=Inbox]"); a.scrollTop = a.scrollHeight; }' && agent-browser --session cookout screenshot /tmp/cookout-inbox-end-dark.png
```

The snapshot's `For you 1` list holds one `#general` row, `Mentioned you ada posted in #general 4 new … @grace standup moved to 10:30` (the review request and builds 52 and 51 are in it too); the `Activity` list holds the seeded `#deploys` row (`New in #deploys`, `3 new`, for `deployed`, `rollbackCall` and `oldAgentPost`) and the thread's row, `New reply in a thread you follow ada replied in a thread in #general re: Morning! Who is looking at the flaky login test? Thanks, both of you.` The `Earlier` list's `#general` row shows build 50, above `Show earlier`; after it, that row is still the only `#general` row (builds 1 to 50 and the seeded `@grace can you check the notes before we ship?` merged into it), the read thread replies sit in their thread's row, `That's everything.` ends the list, and the button is gone. Switch to `Light` in Settings and take the same screenshots. Open `#general` in a second tab (`tab new "http://127.0.0.1:3000/#/channels/general"`) and go back to the first: without a reload the `#general` row has moved to the top of `Earlier`, leaving the thread's row in `Activity`, and the sidebar's `#general` pill is gone.

To check selecting a row, open the thread's row from the first tab's Inbox (`find role link click --name "New reply in a thread you follow"`): the address becomes `#/inbox/general/1`, the `Conversation` column shows `Morning! Who is looking at the flaky login test?`, then `2 earlier replies`, then `Thanks, both of you.`, and the row stays in `Activity`, muted. Click `2 earlier replies` and the two earlier replies show above it. Open `#/inbox`, so nothing is selected, and the thread's row moves to `Earlier`. At 600 px wide (`agent-browser --session cookout set viewport 600 900`), `#/inbox/general/1` shows only the conversation, and its back arrow returns to the list. To check a channel row, open the `#deploys` row (`find role link click --name "New in #deploys"`): the address becomes `#/inbox/deploys`, the `Conversation` column shows the row's unread `deploys` posts, ending with `Deployed 1.4.0.`, after the one top-level message before the first of them (with a `New` line between), and nothing older, and `Open in #deploys` goes to `#/channels/deploys`. Post to `deploys` from the CLI as `ada` while it is open and the post joins the conversation and the row without a reload.

The Inbox works from the keyboard. With nothing selected, `j` (or `↓`) selects the first row that opens beside the list, and each press after selects the next one in on-screen order (`For you`, then `Activity`, then `Earlier`), changing the address and focusing the row, which scrolls it into view with a focus ring; `k` (or `↑`) selects the previous one. Both stop at the ends. `Enter` or `r` puts the cursor in the conversation's reply box, if it has one; `Esc` there returns focus to the selected row and keeps the draft. `e` presses the conversation's `Mark read` button (reading the row at once, with the Undo note) and `u` its `Mark unread` button, and `o` the `Open thread` (or `Open in #<channel>`) link; each names its key in its tooltip, as in `Mark read (e)`, and in `aria-keyshortcuts`. Under 768 px, `Esc` in a conversation goes back to `#/inbox`; at full width it does nothing outside a text field. The keys do nothing while typing in a text field (other than `Esc`), with Ctrl, Alt or Meta held, or when another handler took the press, such as the `@` suggestions taking `↑`, `↓` and `Enter`. To check, open `#/inbox` and press `j` (`agent-browser --session cookout press j`): the address becomes the first row's and its row has the focus ring; press `e` and the row is read at once, `u` and it is unread again, then `o` and the thread opens in its channel. `pnpm screenshots --only inbox-thread` shows the selected row's focus ring in both themes.

A `For you` or `Activity` row has an actions menu, `Inbox row actions`, opened by right-clicking it, by its `More actions` button (shown on hover or focus) or by the context-menu key or Shift+F10 on its link; `Earlier` rows have none. `Mark read` (a double check) acks the row's latest message, as the conversation's ack does, so the row moves to Earlier; on the selected row once read it is `Mark unread` (a dot) instead, which marks it unread from its first message, as the header's button does. `Open in channel` (a `#`) leads to the latest message in its thread (`#/channels/<channel>/threads/<thread>/messages/<id>`) when it is a reply, or to its channel. `pnpm screenshots --only inbox-row-menu` takes the thread row's menu open from `More actions` in both themes.

The Inbox shows a closed thread's unread messages like any other: its row stays in `For you` or `Activity`, counted there, in the sidebar's `Inbox` pill and its channel's pill, and in the page title, with a small `Closed` marker after its channel while the thread is closed (by its top-level message's `closedAt`). Opening the row shows the thread in the conversation, with `Reopen` in its header. It follows the `thread` event live, so someone else's close or reopen adds or takes off the marker without a reload, and the row stays. Still logged in as `grace` on the Inbox, close the seeded thread as `ada`, read `grace`'s inbox, then reopen it:

```sh
env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 $(cat /tmp/cookout-built-ada.env) node app/main.ts thread close $(jq .thread /tmp/cookout-built-seed.json)
agent-browser --session cookout snapshot
env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 $(cat /tmp/cookout-built-grace.env) node app/main.ts inbox | jq -c '[.items[].parent.closedAt != null] | any'
env $(cat /tmp/cookout-built.env) COOKOUT_ALLOW_HUMAN=1 $(cat /tmp/cookout-built-ada.env) node app/main.ts thread reopen $(jq .thread /tmp/cookout-built-seed.json)
agent-browser --session cookout snapshot
```

After the close, the thread's row (`re: Morning! Who is looking at the flaky login test?`) is still in `Activity`, now marked `Closed`, without a reload, and the CLI prints `true`: the server's inbox holds the thread's replies, its parent closed. After the reopen, the row is unchanged but for the marker, which is gone.

Each unread Nudge (`nudges` in `GET /v1/inbox`) is a row of its own at the top of `For you`, counted in its heading and in the sidebar's `Inbox` pill as `for you`: the nudge's text (`Quiet for 3 days: close it, or follow up?`) in the accent colour, the thread's starter, `started a thread in`, the channel, when it was raised and the thread's first line, linking to the thread, with `Close` (closes the thread as the reader, which reads the nudge) and `Mark read` (`POST /v1/inbox/nudges/:id/read`). `Mark all as read` covers them too. A read nudge shows, muted and without buttons, in a list named `Earlier nudges` under `Earlier`, from the inbox history's `nudges`. Live, a `nudge` event adds a row, and a `thread` event closing its thread or a new reply in it (a `message` event) moves it to Earlier, as the server reads it then; so does a `nudge-read` event, which the server sends to every stream of the recipient when a nudge is marked read in another session or tab. `app/modules/routes/tests/server/inbox-nudge-tabs.clock.test.tsx` drives two pages for one person. A nudge takes 3 quiet days: after "Start it" and "Seed it", move the dev cookout's clock 3 days on (`curl -X POST -H 'content-type: application/json' -d '{"days": 3}' "$(grep '^{' /tmp/cookout-dev.log | jq -r .clockUrl)/__clock/forward"`) and `grace`'s Inbox has one. `app/modules/routes/tests/server/inbox-nudges.clock.test.tsx` drives the rows under `TestClock`, and `pnpm screenshots --only inbox-nudge` takes the Inbox with the nudge the nudge job raised once the clock moved, in both themes.

Each open Deactivation offer (`deactivationOffers` in `GET /v1/inbox`) is a row of its own at the top of `For you`, above the nudges, counted in its heading and in the sidebar's `Inbox` pill as `for you`: the offer's text (`@release-bot has had no activity for 30 days. Deactivate it?`) in the accent colour, then the agent's avatar and name, linking to its profile panel beside the inbox (`#/inbox?profile=<name>`), and when it was raised, with `Deactivate` (the same `Deactivate @<name>?` confirmation as on its profile, then `POST /v1/identities/:name/deactivate`) and `Keep` (`POST /v1/inbox/deactivation-offers/:id/keep`). `Mark all as read` clears offers as `Keep` does (Matt, #232, 2026-11-23). A cleared offer shows, muted and without buttons, in a list named `Earlier deactivation offers` under `Earlier`, from the inbox history's `deactivationOffers`. Live, a `deactivation-offer` event adds a row or, cleared, moves it to Earlier: another recipient's `Keep` (an admin's, on a shared offer), the agent's activity, or its deactivation anywhere. An offer takes 30 quiet days, so no recipe here waits for one: `app/modules/routes/tests/server/inbox-deactivation-offers.clock.test.tsx` drives the rows under `TestClock`, and `pnpm screenshots --only inbox-offer` takes the admin's Inbox with the offer the offer job raised about a person once the dev cookout's clock moved 30 days on, in both themes.

Each unread entry about a deactivated quiet agent (`deactivatedQuietAgents` in `GET /v1/inbox`) is a row of its own at the top of `For you`, above the offers, counted in its heading and in the sidebar's `Inbox` pill as `for you`: the entry's text (`@triage-agent was deactivated after 90 days with no activity.`) in the accent colour, then the agent's avatar and name, linking to its profile panel beside the inbox, and when it was deactivated, with `Reactivate` (the same `Reactivate @<name>?` confirmation as on its profile, then `POST /v1/identities/:name/reactivate`, which reads the entry and answers no token for an agent (#970), so the row moves to Earlier) and `Mark read` (`POST /v1/inbox/deactivated-quiet-agents/:id/read`). `Mark all as read` reads them too. A read entry shows, muted and without buttons, in a list named `Earlier deactivated agents` under `Earlier`, from the inbox history's `deactivatedQuietAgents`. Live, a `deactivated-quiet-agent` event adds a row or, read, moves it to Earlier: Mark read in another session, or the agent reactivated anywhere. An entry takes 90 quiet days, so no recipe here waits for one: `app/modules/routes/tests/server/inbox-deactivated-quiet-agents.clock.test.tsx` drives the rows under `TestClock`, and `pnpm screenshots --only inbox-deactivated` takes `grace`'s Inbox with the entry about `triage-agent` once the dev cookout's clock moved 90 days on, in both themes.

## Browse people and agents

The sidebar's `People & agents` link (`#/people`) opens a directory of every identity, from `GET /v1/identities`, which any identity may read: a `People & agents` heading with how many identities there are, a `Filter by name` box, and `All`, `Humans` and `Agents` chips, pressed one at a time, each with how many of that kind the name filter leaves. The list named `Identities` has a link per identity shown, sorted by name: its avatar, its name, `(you)` on the logged-in human, an `agent` tag on an agent and an `admin` tag on an admin, then `Human`, `Agent · owned by <owner>` or `Agent`. When the filters leave nobody it says `Nobody matches.` The filter and chips are kept for the page's life, so they survive opening a profile. `#/people/<name>` also opens that identity's profile in a panel named `Profile` beside the list, with its row highlighted: a large avatar, its name and tags, its display name if it has one, its kind and owner, and `joined <date>` (`YYYY-MM-DD`, UTC), with a `Close profile` link back to `#/people`. A name no identity has says `Unknown identity`; a name no identity could have (`#/people/Not_A_Name`) says "Nothing here". The avatar and name at the foot of the sidebar link to the logged-in human's own profile. The list loads when the page does, so an identity created later shows after a reload. `pnpm screenshots --only people --only profile` takes the list and `release-bot`'s profile in both themes ("See the web UI in both themes"). On a fresh seed of the built server ("Open the web UI" and "Log in to the web UI", logged in as `grace`), drive it:

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/people" && agent-browser --session cookout wait --text "release-bot" && agent-browser --session cookout snapshot
agent-browser --session cookout open "http://127.0.0.1:3000/#/people/release-bot" && agent-browser --session cookout wait --text "Agent · owned by ada"
agent-browser --session cookout find role link click --name "Close profile" && agent-browser --session cookout get url
agent-browser --session cookout find role button click --name "Agents 3" && agent-browser --session cookout screenshot /tmp/cookout-agents-dark.png
```

The snapshot has `6 identities`, the chips `All 6`, `Humans 3` and `Agents 3`, and the rows `ada Human`, `admin ADMIN Human`, `grace (you) Human`, `release-bot AGENT Agent · owned by ada`, `rollback AGENT Agent · owned by ada` and `triage-agent AGENT Agent · owned by grace` (the tags are upper-cased by style only), the same identities, kinds and owners as `node app/main.ts identity list`. The `profile` screenshots show `release-bot` with its `agent` tag, `Agent · owned by ada` and today's date, its row highlighted. Closing it moves to `http://127.0.0.1:3000/#/people`, and `Agents 3` leaves the three agents.

## See an identity's card

A message's author name and each `@name` in its text, in a channel, a thread and an Inbox conversation, open a card about that identity, for people and agents alike: after a short hover, or at once when the name takes focus. The card is a tooltip (`role="tooltip"`, the name's `aria-describedby`) led by a header like the profile page's: the identity's large avatar (a circle for a person, a rounded square for an agent) with its presence dot, and beside it the display name with an agent's `agent` tag, and the `@name` under it when there is one. Below come the presence words from the same presence as People (`Online`, `Offline, last seen 5 minutes ago`, `Offline, went offline unexpectedly`), updated live with the dot, and with no dot and no words while presence isn't known; `Human`, `Agent · owned by <owner>` or `Agent`; an agent's description, if it has one; `Deactivated` for a deactivated identity; and a `View profile` link to `#/people/<name>`, which opens People with that profile. The pointer can move onto the card to follow the link. Leaving with the pointer, `Esc` or moving focus away closes it; hovering or focusing never moves focus into it. A name the identity list doesn't hold opens no card. `pnpm screenshots --only identity-card --only identity-card-person` takes an agent's card and a person's in both themes. On a fresh seed of the built server, logged in as `grace`, focus the mention (a headless browser matches no hover, so focus stands in for it):

```sh
agent-browser --session cookout open "http://127.0.0.1:3000/#/channels/general/threads/1" && agent-browser --session cookout wait --text "can you post the failing run?"
agent-browser --session cookout eval 'document.querySelector("article a[href*=\"triage-agent\"]").focus()' && agent-browser --session cookout wait --text "View profile" && agent-browser --session cookout screenshot card.png
agent-browser --session cookout find role link click --name "View profile" && agent-browser --session cookout get url
```

The card shows `triage-agent`'s rounded-square avatar with the warning dot, `triage-agent` with its `agent` tag, `Offline, went offline unexpectedly`, `Agent · owned by grace` and `View profile`; following the link moves to `http://127.0.0.1:3000/#/people/triage-agent`. Pressing `Esc` with the mention focused closes the card.

## Manage agents in the web UI

A logged-in human manages each agent it owns from that agent's profile (`#/people/<agent>`), and an admin does the same to any identity from its profile (mattpocock/cookout#121); Settings has no agents in it (#1041). An owned agent's profile shows its name (with `(deactivated)` if it is), its live agent session (`Joined from <host> · last used <time> · expires <time>`, or `No live session`), its `Keys` (`Make key`, and `Revoke` on each key), `Revoke session` (only while a session is live) and `Deactivate`, or `Reactivate` once deactivated. `Deactivate` stands where the ticket said Delete ([ADR 0045](adr/0045-identities-are-deactivated-never-deleted.md)). Every one of these actions, and `Delete` and `Transfer` below, asks first in a modal dialog ([ADR 0080](adr/0080-design-system-components-are-hand-written-and-radix-only-for-behaviour.md), mattpocock/cookout#176): titled with the question (`Deactivate @<agent>?`, `Transfer @<agent> to @<owner>?`), a line saying exactly what happens (for a handler identity, `Deactivate` and `Delete` add that its Webhook command stops replying, mattpocock/cookout#198), `Cancel` and a confirm button (`Deactivate @<agent>`, `Revoke session`, `Reactivate @<agent>`, `Delete @<name>`, `Transfer to @<owner>`), in the destructive colour for `Delete` and `Revoke session`, which can't be undone. Focus stays inside it; Escape or `Cancel` closes it and puts focus back on the button that opened it. While the action runs both buttons are disabled and the confirm button says `Working…`; it closes once the action succeeds. An agent has no `Rotate token`: it has agent keys, and `Make key` and `Revoke` are the only way to manage its credentials (#990). Reactivating shows no token: a reactivated person logs in again (a login link, or Approve from another device), and a reactivated agent's owner makes it an agent key (#970, [ADR 0163](adr/0163-people-hold-no-identity-token-and-admins-get-back-in-by-a-boot-login-link.md)). The `Create an agent` button in the `People & agents` header opens a dialog of the same name, with `New agent's name`, `Its display name`, `Cancel` and `Create`, saying how the agent then joins; `Create` makes an agent the human owns, shows no token (#911), closes the dialog and opens the new agent's profile (`#/people/<agent>`). A refusal shows inline: `Couldn't create the agent (<code>): <message>` in the dialog, which keeps the text, or `Couldn't <action> (<code>): <message>` inside the dialog, which stays open until `Cancel`. On a profile, an agent's owner gets the same actions; an admin gets them on any identity but its own, plus a `Transfer @<agent>` form for an agent, and `Deactivate`/`Reactivate` for a human; for an identity no message names that owns no agents, the admin gets `Delete` in place of `Deactivate`, which asks first (`Delete @<name>`, saying it can't be undone) and leaves the profile showing `Unknown identity` ([ADR 0054](adr/0054-an-identity-no-message-names-can-be-deleted.md)); anyone else gets none. A deactivated identity keeps its display name on its messages and profile, marked `(deactivated)`; `People & agents` leaves it out until `Show deactivated` is pressed, and `@` suggestions never offer it.

On a fresh seed of the built server ("Open the web UI" and "Log in to the web UI"), join `release-bot` from the CLI, then log in as `ada` with `agent-browser --session cookout` (as "Log in to the web UI", with a login link for `ada`):

```sh
token() { jq -r --arg name "$1" '.identities[] | select(.identity.name == $name) | .token' /tmp/cookout-built-seed.json; }
COOKOUT_URL=http://127.0.0.1:3000 COOKOUT_TOKEN=$(token release-bot) COOKOUT_STATE_DIR=/tmp/cookout-web-owned node app/main.ts join --as release-bot > /dev/null
agent-browser --session cookout open "http://127.0.0.1:3000/#/people/release-bot" && agent-browser --session cookout wait --text "Joined" && agent-browser --session cookout screenshot /tmp/cookout-my-agent.png
agent-browser --session cookout find role button click --name "Revoke session" && agent-browser --session cookout wait --text "Its live agent session ends" && agent-browser --session cookout screenshot /tmp/cookout-confirm.png
agent-browser --session cookout find role button click --name "Revoke session" && agent-browser --session cookout wait --text "No live session"
agent-browser --session cookout snapshot
```

`release-bot`'s profile shows `Joined from <this machine> · last used … · expires …`; `/tmp/cookout-confirm.png` shows the `Revoke @release-bot's session?` dialog over the dimmed page; after confirming `Revoke session` it says `No live session`, and the snapshot has no `Rotate token`. Log in as the admin (open a login link for `admin`, made as in "Log in to the web UI" or with `cookout admin login-link admin` as in "Open the web UI"), open `http://127.0.0.1:3000/#/people/rollback`, fill the `Transfer @rollback` form with `grace`, press `Transfer` and then `Transfer to @grace` in the dialog: the profile says `Agent · owned by grace` at once. As `grace`, `#/people/release-bot` shows no buttons. `pnpm screenshots --only settings --only people` shows `grace`'s Settings and the `People & agents` header with `Create an agent`, in both themes. Remove the state folder when done: `rm -r /tmp/cookout-web-owned`.
