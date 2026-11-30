# The runner reads the registrations again on a watch and every 5 seconds

2026-11-29 (mattpocock/cookout#1023, approved by Matt in board msg 8971). Builds on ADR 0135 and ADR 0154, and replaces ADR 0154's "Watch, not poll".

## Context

ADR 0154 had the running runner notice a new registration, and ADR 0135 an unregistration, only through a watch on the agent-sessions folder. Some file systems drop watch events, WSL2's `/mnt/c` among them, so there a registration made after the runner started wasn't woken, and an unregistered one wasn't let go, until someone restarted the runner by hand, which kills any wake run going. A half-written or unreadable registration file also made the whole read fail: `cookout runner start` refused to start, and the running runner stopped picking up any new registration while that file was there. And `cookout runner status` showed a registration the runner hadn't taken up yet as `not-connected`, the same state as one it had stopped waking on a refusal.

## Decision

- **A watch, and a re-read every 5 seconds.** The runner keeps ADR 0154's watch on the agent-sessions folder and also reads the folder again every 5 seconds, whatever the watch says. A change is noticed within moments where the watch works, and within 5 seconds where it misses events. The same applies to the watch that ends an agent's connection once its registration is gone. A re-read lists one folder and reads a few small files, so its cost is nothing beside a connection, and the runner needs no setting to tell which kind of file system it is on.
- **A changed registration** is still read at each wake run (ADR 0154), and **a removed one** still closes that agent's connection and lets a wake run in progress finish (ADR 0135). Neither restarts anything.
- **An unreadable registration is skipped, said once.** A registration file that can't be read or decoded (one still being written, say) is left out of the read, and the runner prints one stderr line, `{"error":{"code":"agent_session_state_damaged",…},"skipped":"<file>"}`, the first time a read finds it so, not on every read. Once it reads whole, the runner takes it up as a new registration. The other agents carry on. A file deleted between listing the folder and reading it is gone, not unreadable, and says nothing. `cookout runner status` lists the readable registrations.
- **Status.** A registration with no runner file while a runner is running is `connecting`: the runner will take it up at its next read. One the runner stopped waking on a refusal that left the registration in place now keeps its runner file, in the new state `not-connected`, with the refusal as its `error`, until the runner exits.

## Consequences

- No step after joining or registering needs a restart of the runner, on any file system.
- Where watches miss events, a new mention can wait up to 5 seconds longer for its connection to open than a watch would take.
- `not-connected` now always means the runner gave up on that registration, and names why; `connecting` covers both a connection being opened and a registration about to be taken up.
